"""Add the course's explicit GitHub handoff to every generated JupyterLite app."""
import hashlib
import json
import re
import sys
from pathlib import Path
from shutil import copyfile

from prepare_notebook import IMAGE_TYPES, ROOT

LITE = ROOT / "_build/html/lite"


def git_blob(path):
    data = path.read_bytes()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def published_files():
    """Only describe files already staged for public use, never unpublished coursework."""
    targets, images = {}, {}
    staged = ROOT / "_build/lite-content"
    for path in sorted(staged.rglob("*.ipynb")):
        relative = path.relative_to(staged).as_posix()
        original = ROOT / "source" / relative
        entry = {"path": "source/" + relative, "sha": git_blob(original)}
        targets[relative] = entry
        if "/" in relative:
            continue  # Coursework is copied unchanged, without lecture transformations.
        notebook = json.loads(original.read_text(encoding="utf-8"))
        entry["kernel"] = {k: v for k, v in notebook["metadata"].items()
                           if k in ("kernelspec", "language_info")}
        for index, cell in enumerate(notebook["cells"], 1):
            for number, (key, bundle) in enumerate(cell.get("attachments", {}).items(), 1):
                mime = next(m for m in IMAGE_TYPES if m in bundle)
                filename = f"{path.stem}-{index}-{number}{IMAGE_TYPES[mime]}"
                image = staged / "assets" / filename
                images[filename] = {"key": key, "mime": mime,
                                    "digest": hashlib.sha256(image.read_bytes()).hexdigest()}
    targets["lecture.css"] = {"path": "assets/lecture.css", "sha": git_blob(ROOT / "assets/lecture.css")}
    return {"targets": targets, "images": images}


def stamp():
    # The browser saves this alongside the student's edits. Never infer that
    # a stored copy is current simply because a newer page was deployed.
    for path, entry in published_files()["targets"].items():
        if not path.endswith(".ipynb"):
            continue
        staged = ROOT / "_build/lite-content" / path
        data = json.loads(staged.read_text(encoding="utf-8"))
        data["metadata"]["middle101_revision"] = {"path": entry["path"], "sha": entry["sha"]}
        staged.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main():
    # The app exposes the active document, including unsaved editor changes.
    config_file = LITE / "jupyter-lite.json"
    config = json.loads(config_file.read_text(encoding="utf-8"))
    config["jupyter-config-data"]["exposeAppInBrowser"] = True
    config_file.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")

    assets = ROOT / "assets"
    for name in ("teacher-ui.js", "teacher-ui.css"):
        copyfile(assets / name, LITE / name)
    published = published_files()
    versions = {}
    for name, entry in published["targets"].items():
        if not re.fullmatch(r"lecture-\d{2,}\.ipynb", name):
            continue
        content = (LITE / "files" / name).read_bytes()
        revision = json.loads(content)["metadata"]["middle101_revision"]
        if revision != {"path": entry["path"], "sha": entry["sha"]}:
            raise ValueError(f"Stale JupyterLite notebook: {name}")
        versions[name] = {"sha": entry["sha"], "digest": hashlib.sha256(content).hexdigest()}
    (LITE / "lecture-versions.json").write_text(json.dumps(versions, indent=2) + "\n", encoding="utf-8")
    updates = (assets / "lecture-updates.js").read_bytes()
    updates_name = f"lecture-updates.{hashlib.sha256(updates).hexdigest()[:12]}.js"
    (LITE / updates_name).write_bytes(updates)
    data = json.dumps(published, ensure_ascii=False, separators=(",", ":"))
    script = "const course = " + data + ";\n" + (assets / "github-save.js").read_text(encoding="utf-8")
    script = script.replace("./lecture-updates.js", "./" + updates_name)
    style = (assets / "github-save.css").read_text(encoding="utf-8")
    style += "\n" + (assets / "lecture-updates.css").read_text(encoding="utf-8")
    version = hashlib.sha256((script + style).encode()).hexdigest()[:12]
    (LITE / "github-save.js").write_text(script, encoding="utf-8")
    (LITE / "github-save.css").write_text(style, encoding="utf-8")
    entries = []
    for page in sorted(LITE.glob("*/index.html")):
        html = page.read_text(encoding="utf-8")
        if 'id="jupyter-lite-main"' not in html:
            continue  # The root and compatibility redirects only navigate to an app.
        html = re.sub(r"<!-- course-save:start -->.*?<!-- course-save:end -->\n?", "", html, flags=re.S)
        tags = ('<!-- course-save:start -->\n'
                '<link rel="stylesheet" href="../teacher-ui.css?v=81cdb9d924ee">\n'
                f'<link rel="stylesheet" href="../github-save.css?v={version}">\n'
                f'<script type="module" src="../github-save.js?v={version}"></script>\n'
                '<!-- course-save:end -->\n')
        if "</head>" not in html:
            raise RuntimeError(f"No head in {page}")
        page.write_text(html.replace("</head>", tags + "</head>", 1), encoding="utf-8")
        entries.append(page.parent.name)
    if not {"lab", "notebooks", "edit", "tree", "repl", "consoles"}.issubset(entries):
        raise RuntimeError(f"Missing JupyterLite entry points: {entries}")
    print("GitHub save installed:", ", ".join(entries))


if __name__ == "__main__":
    stamp() if "--stamp" in sys.argv else main()
