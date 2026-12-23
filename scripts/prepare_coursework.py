"""Validate the published coursework catalog and stage its Notebook files."""

import json
import re
from pathlib import Path
from shutil import copyfile
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "coursework" / "catalog.json"
SOURCE = ROOT / "source" / "coursework"
STATIC_DESTINATION = ROOT / "_build" / "html" / "coursework" / "materials"
LITE_DESTINATION = ROOT / "_build" / "lite-content" / "coursework"
ENTRY_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
NOTEBOOK_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*\.ipynb")
ENTRY_KEYS = {"id", "title", "description", "notebook", "downloadUrl", "uploadUrl", "expired"}


def fail(message):
    raise SystemExit(f"coursework/catalog.json: {message}")


def validate_url(url, label, *, nutstore=False):
    if not isinstance(url, str) or any(ch.isspace() or ord(ch) < 32 or ch == "\\" for ch in url):
        fail(f"{label} must be a complete HTTPS URL.")
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        fail(f"{label} must be a complete HTTPS URL without credentials.")
    if nutstore and not (
        parsed.hostname in {"jianguoyun.com", "send2me.cn"}
        or parsed.hostname.endswith(".jianguoyun.com")
    ):
        fail(f"{label} must link to a Jianguoyun collection page.")


def published_notebooks(catalog):
    if not isinstance(catalog, dict) or set(catalog) != {"uploadUrl", "homework", "exams"}:
        fail("expected uploadUrl, homework and exams.")
    if catalog["uploadUrl"] != "":
        validate_url(catalog["uploadUrl"], "uploadUrl", nutstore=True)
    ids = {"shared-upload"}
    notebooks = set()

    for section in ("homework", "exams"):
        entries = catalog[section]
        if not isinstance(entries, list):
            fail(f"{section} must be a list.")
        for number, entry in enumerate(entries, 1):
            label = f"{section}[{number}]"
            if not isinstance(entry, dict) or set(entry) - ENTRY_KEYS:
                fail(f"{label} has unknown fields.")
            item_id = entry.get("id")
            if not isinstance(item_id, str) or not ENTRY_ID.fullmatch(item_id) or item_id in ids:
                fail(f"{label} must have a unique lowercase id such as hw-01.")
            ids.add(item_id)
            if not isinstance(entry.get("title"), str) or not entry["title"].strip():
                fail(f"{label} must have a title.")
            if not isinstance(entry.get("description", ""), str):
                fail(f"{label}.description must be text.")
            if "notebook" in entry and "downloadUrl" in entry:
                fail(f"{label} may provide notebook or downloadUrl.")
            if "expired" in entry and not isinstance(entry["expired"], bool):
                fail(f"{label}.expired must be true or false.")
            if "uploadUrl" in entry:
                validate_url(entry["uploadUrl"], f"{label}.uploadUrl", nutstore=True)
            if "downloadUrl" in entry:
                validate_url(entry["downloadUrl"], f"{label}.downloadUrl")
            if "notebook" in entry:
                name = entry["notebook"]
                if not isinstance(name, str) or not NOTEBOOK_NAME.fullmatch(name):
                    fail(f"{label}.notebook must be an ASCII .ipynb filename.")
                source = SOURCE / name
                if not source.is_file() or source.is_symlink():
                    fail(f"{label}: missing regular file source/coursework/{name}.")
                notebooks.add(name)
    return notebooks


def main():
    notebooks = published_notebooks(json.loads(CATALOG.read_text(encoding="utf-8")))
    for destination in (STATIC_DESTINATION, LITE_DESTINATION):
        destination.mkdir(parents=True, exist_ok=True)
        for old_file in destination.glob("*.ipynb"):
            if old_file.name not in notebooks:
                old_file.unlink()
        for name in notebooks:
            copyfile(SOURCE / name, destination / name)


if __name__ == "__main__":
    main()
