#!/usr/bin/env python3
"""R12: preserve translations when safe, then validate real Lingui catalogs.

Run after official extraction and before official compile (repair), and again
after compile (verify). The committed input is read-only. Never assigns Lingui IDs.
"""
import argparse
import ast
import json
import re
import subprocess
from pathlib import Path

APP_LOCALES = set("en pseudo-en af-ZA ar-SA ca-ES cs-CZ da-DK de-DE el-GR es-ES fa-IR fi-FI fr-FR he-IL hu-HU hy-AM it-IT ja-JP ko-KR nl-NL no-NO pl-PL pt-BR pt-PT ro-RO ru-RU sr-Cyrl sr-Latn sv-SE tr-TR uk-UA uz-UZ vi-VN zh-CN zh-TW".split())
WEB_LOCALES = set("en fr ar cs de es it ja ko pt ro ru tr zh".split())
ROOTS = {
    "front": (Path("packages/twenty-front/src/locales"), APP_LOCALES),
    "server": (Path("packages/twenty-server/src/engine/core-modules/i18n/locales"), APP_LOCALES),
    "emails": (Path("packages/twenty-emails/src/locales"), APP_LOCALES),
    "website": (Path("packages/twenty-website/src/locales"), WEB_LOCALES),
}
# Brand spellings only. Do not match the number twenty, generic Persian بیست,
# source paths, comments, internal IDs, or legitimate upstream source references.
NAME = re.compile(r"(?<!\w)(?:Twenty|TWENTY|توئنتی|توینتی|توينتي|تونتی|تونیتی|تُوِنتی|Твенти|Твэнти|טוונטי|トゥエンティ|트웬티)(?!\w)")
DEST = re.compile(r"(?:\b(?:[a-z0-9-]+\.)*twenty\.(?:com|crm|dev|io|sh)\b|github\.com/twentyhq\b|@twentyhq/)", re.I)
FIELD = re.compile(r'^(msgctxt|msgid|msgid_plural|msgstr(?:\[\d+\])?)\s+(".*")$')
PERSIAN = {
    "Read the in-app user guide": "راهنمای کاربری داخل برنامه را بخوانید",
    "Open the in-app help centre": "مرکز راهنمای داخل برنامه را باز کنید",
    "We received a request to change the email address associated with your CRM account. Click below to confirm this change.": "درخواستی برای تغییر نشانی ایمیل مرتبط با حساب CRM شما دریافت کردیم. برای تأیید این تغییر، روی دکمهٔ زیر کلیک کنید.",
    "Thanks for registering for an account on CRM! Before we get started, we just need to confirm that this is you. Click below to verify your email address.": "از ثبت‌نام شما در CRM سپاسگزاریم! پیش از شروع، باید هویت شما را تأیید کنیم. برای تأیید نشانی ایمیل خود، روی دکمهٔ زیر کلیک کنید.",
    "The PDF contains the provider signature specified in the agreement and is executed with your legal entity and authorized signatory.": "فایل PDF حاوی امضای ارائه‌دهندهٔ مشخص‌شده در توافق‌نامه است و با شخصیت حقوقی و امضاکنندهٔ مجاز شما منعقد می‌شود.",
    "What is CRM?": "CRM چیست؟",
    "It's a CRM, a software to help businesses manage their customer data and relationships efficiently.": "CRM نرم‌افزاری است که به کسب‌وکارها کمک می‌کند داده‌ها و ارتباطات مشتریان خود را به‌صورت کارآمد مدیریت کنند.",
}
PERSIAN_STANDARD = """مدل دادهٔ پایه‌ای که هر فضای کاری CRM بر آن استوار است.

#### مفهوم «ساختار پایه»

هر فضای کاری CRM با این مجموعه موجودیت‌ها آغاز می‌شود. این موجودیت‌ها ساختار CRM شما، از جمله روابط، فعالیت‌ها و گزارش‌دهی را تعریف می‌کنند. سایر امکانات، از جمله برنامه‌های بازارچه، دستیارهای هوش مصنوعی و موجودیت‌های سفارشی، به آن‌ها متصل می‌شوند.

#### موجودیت‌های شامل‌شده
- **اشخاص و شرکت‌ها**: رکوردهای مخاطبان و حساب‌ها
- **فرصت‌ها**: خط لولهٔ فروش شما
- **یادداشت‌ها و وظایف**: فعالیت‌ها و پیگیری‌ها
- **گردش‌های کاری و داشبوردها**: خودکارسازی و گزارش‌دهی

CRM به این موجودیت‌ها نیاز دارد.

برای راهنمایی، به راهنمای داخلی برنامه مراجعه کنید."""
PERSIAN_CUSTOM = """سفارشی‌سازی‌ها و تنظیمات جایگزین فضای کاری شما را میزبانی می‌کند.

#### شامل چه چیزهایی است
هر افزونه‌ای که بر برنامهٔ استاندارد ایجاد می‌کنید زیر مجموعهٔ برنامهٔ سفارشی قرار می‌گیرد. تغییرات طرح داده‌ها، رابط کاربری و منطق ویژهٔ فضای کاری را در یک جا نگه می‌دارد.

- موجودیت‌ها و فیلدهای سفارشی برای مدل دادهٔ خودتان
- نماها، گزینه‌های ناوبری و چیدمان رکوردها که شیوهٔ کار تیم شما را شکل می‌دهند
- توابع منطقی، کامپوننت‌های فرانت و دستیارهایی که فضای کاری را خودکار یا گسترش می‌دهند

#### چرا وجود دارد
از این برنامه برای سفارشی‌سازی ویژهٔ فضای کاری که باید محلی بماند استفاده کنید.

اگر یک فضای کاری را برای یک کسب‌وکار شکل می‌دهید، تنظیمات را اینجا نگه دارید. اگر برنامه‌ای قابل استفادهٔ مجدد با مدل داده، رابط کاربری و خودکارسازی مستقل می‌سازید که باید نسخه‌بندی یا به اشتراک گذاشته یا در چند فضای کاری نصب شود، یک برنامهٔ اختصاصی ایجاد کنید.

برای راهنمایی، به راهنمای داخلی برنامه مراجعه کنید."""

def branded(value):
    return bool(NAME.search(value) or DEST.search(value))

def blocks(text):
    return re.split(r'(\n[ \t]*\n)', text)

def po_string(value):
    # Legacy PO files can contain literal control characters and gettext
    # escapes that strict JSON rejects. Decode only a quoted string literal.
    try:
        return json.loads(value, strict=False)
    except json.JSONDecodeError:
        decoded = ast.literal_eval(value)
        if not isinstance(decoded, str):
            raise ValueError("expected a PO string literal")
        return decoded

def fields(block):
    result, key = {}, None
    for line in block.split("\n"):
        match = FIELD.match(line)
        if match:
            key = match[1]
            result[key] = po_string(match[2])
        elif key and line.startswith('"'):
            result[key] += po_string(line)
        else:
            key = None
    return result

def entries(text):
    result = {}
    for block in blocks(text):
        f = fields(block)
        if f.get("msgid"):
            key = (f.get("msgctxt", ""), f["msgid"])
            if key in result:
                raise ValueError(f"duplicate PO entry: {key}")
            result[key] = (f, block)
    return result

def set_translation(block, value):
    # Do not rewrite comments, msgid, plural rules, or generated hashes.
    result, count = re.subn(r'^msgstr "[^\n]*"(?:\n"[^\n]*")*',
                            lambda _: "msgstr " + json.dumps(value, ensure_ascii=False),
                            block, flags=re.M)
    if count != 1:
        raise ValueError("expected one singular msgstr")
    return result

def original(path):
    proc = subprocess.run(["git", "show", f"HEAD:{path}"], capture_output=True, text=True)
    return proc.stdout if proc.returncode == 0 else ""

def check_locales(root, locales):
    found = {p.stem for p in root.glob("*.po")}
    if found != locales:
        raise ValueError(f"{root}: locale drift: missing={locales-found}, extra={found-locales}")

def repair():
    for area, (root, locales) in ROOTS.items():
        check_locales(root, locales)
        for path in sorted(root.glob("*.po")):
            locale = path.stem
            if locale in {"en", "pseudo-en"}:
                continue
            old = entries(original(path))
            # Only reuse translations for an exact source substitution, never by fuzzy similarity.
            migrated = {}
            for (context, msgid), (entry, _) in old.items():
                if "msgid_plural" in entry or DEST.search(msgid) or not NAME.search(msgid):
                    continue
                old_value = entry.get("msgstr", "")
                if not old_value or DEST.search(old_value):
                    continue
                new_key = (context, NAME.sub("CRM", msgid))
                migrated.setdefault(new_key, set()).add(NAME.sub("CRM", old_value))
            parts = blocks(path.read_text(encoding="utf-8"))
            reused = neutralized = fallback = fa = 0
            for index, block in enumerate(parts):
                f = fields(block)
                msgid = f.get("msgid", "")
                if not msgid:
                    continue
                values = {k:v for k,v in f.items() if k.startswith("msgstr")}
                key = (f.get("msgctxt", ""), msgid)
                if "msgid_plural" in f:
                    if not branded(msgid + f["msgid_plural"]) and any(branded(v) for v in values.values()):
                        raise ValueError(f"{path}: plural requires human review: {msgid}")
                    continue
                value = f.get("msgstr", "")
                new = value
                candidates = migrated.get(key, set())
                if not value and len(candidates) == 1 and not branded(msgid):
                    new = next(iter(candidates))
                    reused += 1
                # If a neutral source still has a legacy URL in translation, use
                # the valid source fallback rather than invent an operator URL.
                if not branded(msgid):
                    if DEST.search(new):
                        new = ""
                        fallback += 1
                    elif NAME.search(new):
                        new = NAME.sub("CRM", new)
                        neutralized += 1
                if locale == "fa-IR":
                    if msgid in PERSIAN and area in {"front", "emails", "server"}:
                        new = PERSIAN[msgid]
                    elif area == "front" and msgid.startswith("The base data model every CRM workspace runs on."):
                        new = PERSIAN_STANDARD
                    elif area == "front" and msgid.startswith("Host your workspace's customizations and overrides.") and msgid.endswith("See the in-app Help for guidance."):
                        new = PERSIAN_CUSTOM
                    if new != value:
                        fa += 1
                if new != value:
                    parts[index] = set_translation(block, new)
            output = "".join(parts)
            if output != path.read_text(encoding="utf-8"):
                path.write_text(output, encoding="utf-8")
            if reused or neutralized or fallback or fa:
                print(f"{path}: exact reuse={reused}; neutralized={neutralized}; source fallback={fallback}; FA updated={fa}")

def compiled(path):
    # Generated TS contains JavaScript string escapes which are not JSON
    # escapes. Evaluate the actual generated module with Node 24, not a
    # reverse-engineered Python decoder. Only known Lingui output is loaded.
    output = subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {pathToFileURL} from 'node:url'; const {messages} = await import(pathToFileURL(process.argv[1]).href); process.stdout.write(JSON.stringify(messages));",
        str(path.resolve()),
    ], text=True)
    return json.loads(output)

def message_id(f, block):
    match = re.search(r"^#\. js-lingui-id: (.+)$", block, flags=re.M)
    if match:
        return match[1]
    if "#. js-lingui-explicit-id" in block:
        return f["msgid"]
    raise ValueError(f"unidentified Lingui key: {f['msgid'][:100]}")

def text_leaves(node):
    if isinstance(node, str):
        return node
    if isinstance(node, list):
        return " ".join(text_leaves(item) for item in node)
    if isinstance(node, dict):
        return " ".join(text_leaves(value) for value in node.values())
    return ""

def verify():
    for area, (root, locales) in ROOTS.items():
        check_locales(root, locales)
        source = entries((root / "en.po").read_text(encoding="utf-8"))
        source_ids = {message_id(f, block): f["msgid"] for f, block in source.values()}
        source_artifact = compiled(root / "generated" / "en.ts")
        missing_total = 0
        historical = sum(branded(msg) for msg in source_ids.values())
        for locale in sorted(locales):
            path = root / f"{locale}.po"
            active = entries(path.read_text(encoding="utf-8")) if locale != "pseudo-en" else {}
            artifact = compiled(root / "generated" / f"{locale}.ts")
            if set(artifact) != set(source_ids):
                raise ValueError(f"{path}: compiled key mismatch ({len(set(source_ids)-set(artifact))} missing, {len(set(artifact)-set(source_ids))} extra)")
            if locale != "pseudo-en" and set(active) != set(source):
                raise ValueError(f"{path}: PO keys differ from source")
            if locale not in {"en", "pseudo-en"}:
                missing = sum(not any(v for k,v in f.items() if k.startswith("msgstr")) for f,_ in active.values())
                missing_total += missing
                for f, block in active.values():
                    if not any(v for k,v in f.items() if k.startswith("msgstr")):
                        key = message_id(f, block)
                        if artifact[key] != source_artifact[key]:
                            raise ValueError(f"{path}: incorrect English fallback for {key}")
                if missing and locale == "fa-IR":
                    raise ValueError(f"{path}: {missing} untranslated Persian entries; R12 acceptance requires zero")
                if missing:
                    print(f"{area}/{locale}: {missing} untranslated entries (configured source fallback)")
                elif locale == "fa-IR":
                    print(f"PASS {area}/fa-IR: zero untranslated entries")
            for key, value in artifact.items():
                if not branded(source_ids[key]) and branded(text_leaves(value)):
                    raise ValueError(f"{path}: obsolete brand in compiled message {key}")
            if locale == "fa-IR":
                for key, expected in PERSIAN.items():
                    if key in source_ids.values():
                        item = next(f for f,_ in active.values() if f["msgid"] == key)
                        if item["msgstr"] != expected:
                            raise ValueError(f"{path}: missing reviewed FA translation: {key}")
        print(f"{area}: locales={len(locales)}, active keys={len(source_ids)}, source brand/reference candidates={historical}, untranslated locale entries={missing_total}")
        for key, msg in source_ids.items():
            if branded(msg):
                print(f"{area}: SOURCE-REFERENCE {key} {msg[:150].replace(chr(10), ' ')}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["repair", "verify"])
    args = parser.parse_args()
    (repair if args.mode == "repair" else verify)()
