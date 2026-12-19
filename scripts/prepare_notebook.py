"""Generate the reading and JupyterLite copies of the course notebook."""

import base64
from copy import deepcopy
import json
import os
from pathlib import Path
import re
from shutil import copyfile, copytree


ROOT = Path(__file__).resolve().parents[1]
LECTURES = {
    "lecture-02": "第 02 讲 · Python 初体验与变量、数据类型",
    "lecture-03": "第 03 讲 · 输入输出与常见报错",
    "lecture-04": "第 04 讲 · 控制结构",
    "lecture-05": "第 05 讲 · 布尔逻辑与迭代模式",
    "lecture-06": "第 06 讲 · 数据结构基础",
    "lecture-07": "第 07 讲 · 列表进阶",
    "lecture-08": "第 08 讲 · 文件操作",
    "lecture-09": "第 09 讲 · 定义和调用函数",
    "lecture-10": "第 10 讲 · 异常处理",
    "lecture-11": "第 11 讲 · 编写整洁易读的代码",
}
ANCHOR = re.compile(
    r"""(?:<a id=(?:"[a-z][\w-]*"|'[a-z][\w-]*')></a>)*"""
    r"""<a id=(?P<name_quote>["'])(?P<name>[a-z][\w-]*)(?P=name_quote)></a>"""
    r"""<a id=(?P<number_quote>["'])(?P<number>/\d+)(?P=number_quote)></a>"""
)
IMAGE_TYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif"}


def write_notebook(path, notebook):
    path.write_text(json.dumps(notebook, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def extract_attachments(notebook, assets, slug):
    assets.mkdir(parents=True, exist_ok=True)
    for number, cell in enumerate(notebook["cells"], 1):
        attachments = cell.get("attachments")
        if not attachments:
            continue
        source = "".join(cell["source"])
        for index, (key, bundle) in enumerate(attachments.items(), 1):
            mime = next(mime for mime in IMAGE_TYPES if mime in bundle)
            name = f"{slug}-{number}-{index}{IMAGE_TYPES[mime]}"
            (assets / name).write_bytes(base64.b64decode(bundle[mime]))
            source = source.replace(f"attachment:{key}", f"assets/{name}")
        cell["source"] = source
        del cell["attachments"]


def reading_markdown(notebook, slug):
    cells = notebook["cells"]
    # MyST supplies the reading page's title. In JupyterLite the cover is the opening slide.
    cells.pop(0)
    aliases = {}
    for cell in cells:
        if cell["cell_type"] != "markdown":
            continue
        for match in ANCHOR.finditer("".join(cell["source"])):
            aliases[match["number"]] = f"{slug}-{match['name']}"

    for cell in cells:
        if cell["cell_type"] != "markdown":
            continue
        source = "".join(cell["source"])
        lines = []
        for line in source.splitlines(keepends=True):
            match = ANCHOR.search(line)
            if match:
                lines.append(f"({aliases[match['number']]})=\n")
                line = ANCHOR.sub("", line).rstrip() + "\n"
            lines.append(line)
        source = "".join(lines)
        for number, label in aliases.items():
            source = source.replace(f"](#{number})", f"](#{label})")
        cell["source"] = source

    cells[:] = [cell for cell in cells if cell["cell_type"] != "markdown" or cell["source"].strip()]


def markdown_cell(cell_id, markdown):
    return {"cell_type": "markdown", "id": cell_id, "metadata": {}, "source": markdown}


def normalize_output_text(output):
    # nbformat text fragments already contain their line breaks. JupyterLite
    # renders arrays with extra commas, so join only text, never JSON or tracebacks.
    if output.get("output_type") == "stream" and isinstance(output.get("text"), list):
        output["text"] = "".join(output["text"])

    data = output.get("data", {})
    for mime, parts in data.items():
        if mime.startswith("text/") and isinstance(parts, list):
            data[mime] = "".join(parts)


def prepare_lecture(slug, title, archive, interactive, base_path, web_root):
    filename = f"{slug}.ipynb"
    notebook = json.loads((ROOT / "source" / filename).read_text(encoding="utf-8"))
    notebook["metadata"]["kernelspec"] = {
        "display_name": "Python (Pyodide)",
        "language": "python",
        "name": "python",
    }
    extract_attachments(notebook, archive / "assets", slug)

    browser_notebook = deepcopy(notebook)
    for cell in browser_notebook["cells"]:
        if cell["cell_type"] == "markdown":
            cell["source"] = "".join(cell["source"]).replace("](assets/", f"]({base_path}/lite/files/assets/")
        for output in cell.get("outputs", []):
            normalize_output_text(output)
    write_notebook(interactive / filename, browser_notebook)

    reading_markdown(notebook, slug)
    run = f"{web_root}/lite/lab/index.html?path={filename}"
    notebook["cells"][:0] = [
        markdown_cell(f"{slug}-page-title", f"---\ntitle: {json.dumps(title, ensure_ascii=False)}\n---\n"),
        markdown_cell(f"{slug}-actions",
                      f"[在 JupyterLite 中运行]({run}) · [幻灯片放映]({run}&presentation=1)\n"),
    ]
    write_notebook(archive / filename, notebook)


def main():
    base_path = os.environ.get("BASE_URL", "").rstrip("/")
    web_root = os.environ.get("PUBLIC_SITE_URL", "").rstrip("/") or base_path
    archive = ROOT / "book"
    interactive = ROOT / "_build" / "lite-content"
    archive.mkdir(exist_ok=True)
    interactive.mkdir(parents=True, exist_ok=True)
    for slug, title in LECTURES.items():
        prepare_lecture(slug, title, archive, interactive, base_path, web_root)
    copytree(archive / "assets", interactive / "assets", dirs_exist_ok=True)
    copyfile(ROOT / "assets" / "lecture.css", interactive / "lecture.css")


if __name__ == "__main__":
    main()
