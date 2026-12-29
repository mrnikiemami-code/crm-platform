"""Structural fixtures for credential-bearing GitHub workflow steps (no API calls)."""
from pathlib import Path
import os
import re
import subprocess
import unittest

import yaml

ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS = ROOT / ".github/workflows"


def workflows():
    for path in WORKFLOWS.iterdir():
        if path.suffix in (".yml", ".yaml"):
            yield path, yaml.safe_load(path.read_text())


class CrmDestinations(unittest.TestCase):
    def test_dispatch_scopes(self):
        count = 0
        for path, workflow in workflows():
            for job in workflow.get("jobs", {}).values():
                steps = job.get("steps", [])
                for index, step in enumerate(steps):
                    if "create-github-app-token" not in step.get("uses", ""):
                        continue
                    with self.subTest(workflow=path.name, step=step["name"]):
                        count += 1
                        validation = steps[index - 1]
                        dispatch = steps[index + 1]
                        self.assertEqual(validation["id"], "crm-destination")
                        self.assertIn("CRM_AUTOMATION_ENABLED == 'true'", validation["if"])
                        self.assertIn("github.repository_owner != 'twentyhq'", validation["if"])
                        self.assertIn("steps.crm-destination.outcome == 'success'", step["if"])
                        self.assertEqual(step["with"]["owner"], "${{ github.repository_owner }}")
                        repo = step["with"]["repositories"]
                        self.assertRegex(repo, r"^\$\{\{ vars.CRM_(INFRA|FACTORY|PREVIEW)_REPOSITORY \}\}$")
                        self.assertEqual(validation["env"]["CRM_REPOSITORY"], repo)
                        self.assertEqual(step["with"]["private-key"], "${{ secrets.CRM_WORKFLOW_DISPATCHER_PRIVATE_KEY }}")
                        self.assertIn("steps.app-token.outcome == 'success'", dispatch["if"])
                        self.assertIn("steps.app-token.outputs.token != ''", dispatch["if"])
                        self.assertEqual(dispatch["env"]["CRM_DESTINATION"], "${{ github.repository_owner }}/" + repo)
                        self.assertIn('--repo "$CRM_DESTINATION"', dispatch["run"])
                        for value, ok in [("crm-infra", True), ("twentyhq/twenty-infra", False), ("a\nb", False), ("", False), ("https://example.invalid", False), ("repo,other", False)]:
                            result = subprocess.run(["bash", "-c", validation["run"]], env={**os.environ, "CRM_REPOSITORY": value}, capture_output=True)
                            self.assertEqual(result.returncode == 0, ok)
        self.assertGreaterEqual(count, 19)

    def test_all_cloud_translation_credentials_are_gated(self):
        count = 0
        for path, workflow in workflows():
            for job in workflow.get("jobs", {}).values():
                steps = job.get("steps", [])
                for index, step in enumerate(steps):
                    env = step.get("env", {})
                    if "CROWDIN_PERSONAL_TOKEN" not in env:
                        continue
                    with self.subTest(workflow=path.name, step=step["name"]):
                        count += 1
                        preflight = next(item for item in steps[:index] if item.get("id") == "crowdin-config")
                        self.assertIn("CRM_CROWDIN_ENABLED == 'true'", preflight["if"])
                        self.assertIn("github.ref == 'refs/heads/main'", preflight["if"])
                        self.assertIn("steps.crowdin-config.outcome == 'success'", step["if"])
                        self.assertEqual(preflight["env"]["CROWDIN_BASE_URL"], env["CROWDIN_BASE_URL"])
                        self.assertEqual(preflight["env"]["CROWDIN_PROJECT_ID"], env["CROWDIN_PROJECT_ID"])
                        self.assertRegex(env["CROWDIN_PERSONAL_TOKEN"], r"^\$\{\{ secrets.CRM_CROWDIN_(APP|DOCS|WEBSITE)_TOKEN \}\}$")
                        self.assertNotIn("twenty.api.crowdin.com", str(step))
        self.assertGreaterEqual(count, 7)
        for path in (ROOT / ".github").glob("crowdin-*.yml"):
            config = yaml.safe_load(path.read_text())
            self.assertEqual(config["base_url_env"], "CROWDIN_BASE_URL")
            self.assertEqual(config["project_id_env"], "CROWDIN_PROJECT_ID")
            self.assertNotIn("base_url", config)
            self.assertNotIn("project_id", config)

    def test_no_fixed_vendor_remote_dispatch_and_ci_stays_present(self):
        for path, workflow in workflows():
            self.assertNotRegex(path.read_text(), r"--repo twentyhq/|owner: twentyhq|TWENTY_WORKFLOW_DISPATCHER|--base-url https://twenty\.api\.crowdin\.com")
        for file in ("ci-server.yaml", "ci-front.yaml", "ci-website.yaml", "ci-e2e-main.yaml"):
            self.assertTrue((WORKFLOWS / file).is_file())
        with (WORKFLOWS / "ci-dpa-subprocessors-sync.yaml").open() as f:
            job = yaml.safe_load(f)["jobs"]["sync-subprocessors"]
            self.assertIn("CRM_DPA_SYNC_ENABLED == 'true'", job["if"])
            self.assertIn("refs/heads/main", job["if"])


if __name__ == "__main__":
    unittest.main()
