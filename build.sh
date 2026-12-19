#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
export PATH="$PWD/.venv/bin:$PATH"

python scripts/prepare_notebook.py
cp myst.yml.in myst.yml
jupyter book build --site
python scripts/prepare_heading_navigation.py
jupyter book build --html
python scripts/localize_book_styles.py
cp -R coursework _build/html/
python scripts/prepare_coursework.py
python scripts/install_github_save.py --stamp
jupyter lite build --contents _build/lite-content --output-dir _build/html/lite
python scripts/configure_lite_kernel.py
python scripts/install_github_save.py

# Publish the static course homepage, guide, and Lecture 01 files.
cp index.html teacher-login.html style.css .nojekyll _build/html/
cp -R jupyterlite-guide lectures _build/html/
