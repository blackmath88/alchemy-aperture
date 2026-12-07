"""Audit the publication set without inspecting ignored runtime or dependencies."""
from pathlib import Path
import hashlib
import json
import re

root = Path(__file__).resolve().parent.parent
ignored = {"node_modules", "dist", ".aperture-scratch", ".aperture-runtime"}
def publication_files(directory):
    for path in directory.iterdir():
        if path == root / ".git" and not path.is_symlink():
            continue
        if path.name in ignored:
            continue
        if path.is_symlink() or path.is_file():
            yield path
        elif path.is_dir():
            yield from publication_files(path)

files = sorted(publication_files(root))
patterns = {
    "local-account-path": r"/(?:Users|home)/[A-Za-z0-9_-]+/",
    "private-key": r"-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----",
    "github-token": r"gh[pousr]_[A-Za-z0-9]{30,}",
    "api-key": r"sk-proj-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}",
    "filesystem-dependency": r'"(?:file:|link:|workspace:)|git\+ssh',
}
findings = []
for path in files:
    relative = str(path.relative_to(root))
    if path.is_symlink() or ".git" in path.relative_to(root).parts:
        findings.append({"file": relative, "rule": "symlink-or-history"})
        continue
    if path.suffix == ".png" or path.name == "audit-publication.py":
        continue
    text = path.read_text()
    for name, pattern in patterns.items():
        if re.search(pattern, text):
            findings.append({"file": relative, "rule": name})

mapping = json.loads((root / "docs/extraction.json").read_text())
preserved = 0
for item in mapping["files"]:
    target = root / item["export"]
    if not target.exists():
        findings.append({"file": item["export"], "rule": "missing-export"})
    elif item["historical"]:
        if hashlib.sha256(target.read_bytes()).hexdigest() != item["sourceSha256"]:
            findings.append({"file": item["export"], "rule": "historical-bytes-changed"})
        preserved += 1

schema = json.loads((root / "evidence/v1/schema.json").read_text())
for name in ["parallax", "aperture"]:
    fixture = json.loads((root / f"evidence/v1/{name}.fixture.json").read_text())
    assert set(schema["required"]).issubset(fixture)
    assert fixture["version"] == schema["properties"]["version"]["const"]
    for key, definition in schema["properties"].items():
        if "required" in definition:
            assert set(definition["required"]).issubset(fixture[key])

print(json.dumps({"publicationFiles": len(files), "immutableHistoricalFiles": preserved, "fixtureRequiredFields": "pass", "findings": findings}, indent=2))
raise SystemExit(bool(findings))
