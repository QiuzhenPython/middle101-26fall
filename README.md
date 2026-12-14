# 101 怀柔示范班 · 2026 年秋季

《计算机编程基础》课程网站由 GitHub Actions 构建并发布到 GitHub Pages。

- `index.html` 和 `style.css` 是课程主页。
- `lectures/` 保存第 01 讲的 PPTX、PDF 和封面图。
- `source/` 保存用于发布的 Notebook。构建时会生成左侧目录、在线运行和放映入口。
- `assets/lecture.css` 是 RISE Lite 共用的放映样式。
- `coursework/catalog.json` 配置课后作业、考试和坚果云收件链接，已批准公开的作业 Notebook 放在 `source/coursework/`。
- `coursework/student.html` 和 `coursework/teacher.html` 分别介绍学生提交和教师收件。

本地构建使用 Python 3.13 和 Node.js 24。

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/install_rise_lite.py
.venv/bin/python scripts/fetch_pyodide.py
bash build.sh
python3 -m http.server --directory _build/html 8000
```
