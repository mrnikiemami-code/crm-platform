"""Offline deployment checks. Requires Python 3, PyYAML and Helm 3."""
from pathlib import Path
import os
import subprocess
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[1] / "packages/twenty-docker"
CHART = ROOT / "helm/twenty"
HELM = os.environ.get("HELM", "helm")


def check_compose():
    config = yaml.safe_load((ROOT / "docker-compose.yml").read_text())
    default = config["networks"]["default"]
    assert default["internal"] is True
    assert default["driver_opts"]["com.docker.network.bridge.gateway_mode_ipv4"] == "isolated"
    assert set(config["services"]) == {"inbound", "server", "worker", "db", "redis"}
    for name, service in config["services"].items():
        assert service["pull_policy"] == "never"
        assert service["dns"] == ["127.0.0.1"]
        assert not service.get("privileged") and not service.get("network_mode")
        if name == "inbound":
            assert service["ports"] == ["3000:3000"]
            assert "server api server:3000" in config["configs"]["inbound"]["content"]
        else:
            assert service.get("networks", ["default"]) == ["default"]
            assert not service.get("ports")
            assert {"NET_ADMIN", "NET_RAW"} <= set(service["cap_drop"])


def matches(selector, labels):
    if not selector.get("matchLabels", {}).items() <= labels.items():
        return False
    for expr in selector.get("matchExpressions", []):
        assert expr["operator"] == "In"
        if labels.get(expr["key"]) not in expr["values"]:
            return False
    return True


def check_hosts(command, prefix, namespace):
    with tempfile.TemporaryDirectory() as temp:
        script = command[-1].replace("/offline/hosts", temp + "/hosts")
        env = {"PATH": os.environ["PATH"]}
        for index, role in enumerate(["db", "redis", "server"], 1):
            key = f"{prefix}-{role}".upper().replace("-", "_") + "_SERVICE_HOST"
            env[key] = f"192.0.2.{index}"
        subprocess.run(["sh", "-ec", script], env=env, check=True)
        hosts = Path(temp, "hosts").read_text()
        for index, role in enumerate(["db", "redis", "server"], 1):
            name = f"{prefix}-{role}"
            assert f"192.0.2.{index} {name} {name}.{namespace}.svc.cluster.local" in hosts


def check_cluster(objects):
    deployments = {item["metadata"]["name"].rsplit("-", 1)[1]: item
                   for item in objects if item and item["kind"] == "Deployment"}
    assert set(deployments) == {"server", "worker", "db", "redis"}
    policies = [item for item in objects if item and item["kind"] == "NetworkPolicy"]
    assert len(policies) == 2
    for role, deployment in deployments.items():
        pod = deployment["spec"]["template"]
        spec = pod["spec"]
        assert spec["dnsPolicy"] == "None"
        assert spec["dnsConfig"]["nameservers"] == ["127.0.0.1"]
        assert spec["automountServiceAccountToken"] is False
        containers = spec.get("initContainers", []) + spec["containers"]
        assert all(c["imagePullPolicy"] == "Never" for c in containers)
        namespace = deployment["metadata"]["namespace"]
        policy, = [p["spec"] for p in policies if p["metadata"]["namespace"] == namespace
                   and matches(p["spec"]["podSelector"], pod["metadata"]["labels"])]
        assert policy["policyTypes"] == ["Egress"]
        if role in {"db", "redis"}:
            assert policy["egress"] == []
            continue
        assert spec["enableServiceLinks"] is True
        check_hosts(containers[0]["command"], deployment["metadata"]["name"].rsplit("-", 1)[0], namespace)
        for container in containers[1:]:
            assert any(m["mountPath"] == "/etc/hosts" and m["readOnly"]
                       for m in container["volumeMounts"])
        allowed = set()
        for rule in policy["egress"]:
            peer, = rule["to"]
            port, = rule["ports"]
            assert set(peer) == {"podSelector"}
            assert port["protocol"] == "TCP" and "endPort" not in port
            target, = [key for key, dep in deployments.items()
                       if matches(peer["podSelector"], dep["spec"]["template"]["metadata"]["labels"])]
            allowed.add((target, port["port"]))
        assert allowed == {("db", 5432), ("redis", 6379), ("server", 3000)}


if __name__ == "__main__":
    check_compose()
    check_cluster([obj for file in (ROOT / "k8s/manifests").glob("*.yaml")
                   for obj in yaml.safe_load_all(file.read_text())])
    subprocess.run([HELM, "lint", CHART], check=True)
    command = [HELM, "template", "crm", CHART, "--namespace", "offline"]
    check_cluster(list(yaml.safe_load_all(subprocess.check_output(command))))
    for key in ("db.enabled", "redisInternal.enabled"):
        result = subprocess.run(command + ["--set", key + "=false"], capture_output=True)
        assert result.returncode and b"Offline CRM requires" in result.stderr
    print("PASS: Compose, Kubernetes manifests, Helm, isolated service discovery")
