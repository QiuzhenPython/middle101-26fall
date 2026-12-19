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

学生和教师打开相同的课程链接。默认是学生模式，无需登录。工具栏保存、文件菜单和自动保存都只更新当前浏览器中的副本。学生按 ⌘S 或 Ctrl+S 也只做本地保存。更换浏览器前请先下载备份。

1. 教师在课程首页或 JupyterLite 点「教师登录」，允许弹窗，通过 GitHub 授权 Middle101 Teacher。只有获授权且对本仓库有写入权限的账号才能发布。每台电脑独立登录，有效期最长 8 小时。
2. 确认页面显示「教师模式」和自己的 GitHub 用户名，打开讲义编辑。按 ⌘S 或 Ctrl+S，本地保存后核对弹窗中的分支、文件名和内容。讲义中的课程配图会自动还原。旧副本缺少版本信息，须先对照 GitHub 原稿。
3. 检查代码输出和附件，移除个人信息、答案或密钥。修改提交说明，点「提交到 GitHub」才会写入 main。选择「仅本地保存」或关闭确认窗口可取消发布。提交后可查看记录，GitHub Actions 随后重新构建课程网站。
4. 如果版本冲突，请先下载自己的副本，再从最新讲义合并修改。网站更新不会删除以前保存的练习。同名本地副本仍可能优先打开。离开共用电脑前点「退出」，并退出 GitHub 账号。

文件列表可选择单个已保存文件。控制台有代码时会将会话保存为新 Notebook。发布支持课程根目录及 coursework 中的 ipynb、py、txt、md、csv 文件和已有的 lecture.css，单个文件上限 5 MiB。新增文件的课程入口需另行配置。

## 维护教师授权服务

网站构建时由 scripts/install_github_save.py 为公开的讲义副本添加版本记录，并将保存脚本装入各个 JupyterLite 入口。原稿不写入构建信息。教师授权服务与 GitHub Pages 分开部署。

- 服务代码在 teacher/ 下。执行 node --test teacher/worker.test.mjs 可离线测试。更新服务时进入 teacher/ 目录，使用已授权的 Wrangler 执行 wrangler deploy。
- 私有 GitHub App 仅安装到 QiuzhenPython/middle101-26fall，权限限定为 Contents 读写和 Metadata 只读。回调为 https://middle101-teacher.qiuzhenpython.workers.dev/callback 。维护已有应用时无需重新注册。
- Worker 的 CLIENT_ID、CLIENT_SECRET、SESSION_KEY 使用加密配置。注册脚本仅供首次设置使用。请勿把密钥、用户令牌或注册回调链接存入仓库。站点只存储界面状态，发布服务独立校验登录会话、仓库权限、文件路径和版本。
