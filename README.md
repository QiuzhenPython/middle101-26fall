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

## 在 JupyterLite 更新讲义

在可编辑的文件中按 ⌘S 或 Ctrl+S，先在浏览器保存并创建检查点。工具栏、文件菜单和自动保存仍只在本机生效。控制台有代码时，快捷键会将会话整理成可下载的 Notebook。

教师选择「下载并打开 GitHub」，用有仓库写入权限的账号在新页面上传刚下载的文件。请先去掉浏览器添加的 (1) 等文件名后缀，检查差异和代码输出，再向 main 提交。GitHub Actions 随后重新部署网站。新建文件需另行配置课程入口。学生请选择「仅本地保存」或「下载备份」。

脚本只查询公开的 main 文件列表，不接收 GitHub 凭据，也不自动上传文件。发布时会将讲义中引用的课程配图重新嵌入 Notebook。若当前网页构建后远端文件又有变动，先下载备份、对照合并。旧的浏览器副本可能早于当前网页版本，请始终核对差异。
