"use strict";

const homework = document.getElementById("homework");
const exams = document.getElementById("exams");
const uploads = document.getElementById("uploads");

function resetWithMessage(list, message, isError = false) {
  const paragraph = document.createElement("p");
  paragraph.className = "coursework-status";
  paragraph.textContent = message;
  if (isError) paragraph.setAttribute("role", "alert");
  list.replaceChildren(paragraph);
}

function button(label, href, primary = false) {
  const link = document.createElement("a");
  link.className = "button button-" + (primary ? "primary" : "secondary");
  link.textContent = label;
  link.href = href;
  return link;
}

function disabledButton(label) {
  const control = document.createElement("button");
  control.type = "button";
  control.className = "button button-primary button-disabled";
  control.textContent = label;
  control.disabled = true;
  control.setAttribute("aria-disabled", "true");
  control.title = "该作业已过期，收件箱入口已关闭";
  return control;
}

function releaseCard(entry) {
  const article = document.createElement("article");
  article.className = "coursework-item";

  const title = document.createElement("h3");
  title.textContent = entry.title;
  article.append(title);

  if (entry.description) {
    const detail = document.createElement("p");
    detail.textContent = entry.description;
    article.append(detail);
  }
  return article;
}

function actionsFor(article) {
  const actions = document.createElement("div");
  actions.className = "lesson-actions";
  article.append(actions);
  return actions;
}

function showReleases(list, entries, emptyMessage, sharedUpload) {
  if (entries.length === 0) {
    resetWithMessage(list, emptyMessage);
    return;
  }

  const cards = entries.map((entry) => {
    const card = releaseCard(entry);
    const actions = actionsFor(card);
    if (entry.notebook) {
      const download = button("下载题目", "materials/" + encodeURIComponent(entry.notebook), true);
      download.download = entry.notebook;
      actions.append(download);
      actions.append(button("用 JupyterLite 打开",
        "../lite/lab/index.html?path=" + encodeURIComponent("coursework/" + entry.notebook)));
    } else if (entry.downloadUrl) {
      actions.append(button("打开题目", entry.downloadUrl, true));
    }
    if (entry.uploadUrl || sharedUpload) {
      const target = entry.uploadUrl ? entry.id : "shared-upload";
      actions.append(button("前往上传页", "upload.html#" + encodeURIComponent(target)));
    }
    if (!actions.hasChildNodes()) actions.remove();
    return card;
  });
  list.replaceChildren(...cards);
}

function showUploads(list, catalog) {
  const entries = [...catalog.homework, ...catalog.exams].filter((entry) => entry.uploadUrl);
  if (catalog.uploadUrl) {
    entries.push({ id: "shared-upload", title: "统一收件箱", uploadUrl: catalog.uploadUrl });
  }
  if (entries.length === 0) {
    resetWithMessage(list, "暂未开放上传。收件箱开放后，入口会显示在这里。");
    return;
  }
  list.replaceChildren(...entries.map((entry) => {
    const card = releaseCard(entry);
    card.id = entry.id;
    actionsFor(card).append(entry.expired
      ? disabledButton("打开坚果云收件箱")
      : button("打开坚果云收件箱", entry.uploadUrl, true));
    return card;
  }));

  const current = entries.find((entry) => location.hash === "#" + entry.id);
  if (current) document.getElementById(current.id).scrollIntoView();
}

async function renderCoursework() {
  try {
    const response = await fetch("catalog.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("Catalog request failed");
    const catalog = await response.json();
    if (homework) showReleases(homework, catalog.homework, "暂无已发布的课后作业。", catalog.uploadUrl);
    if (exams) showReleases(exams, catalog.exams, "暂无已发布的考试。", catalog.uploadUrl);
    if (uploads) showUploads(uploads, catalog);
  } catch {
    for (const list of [homework, exams, uploads].filter(Boolean)) {
      resetWithMessage(list, "暂时无法读取发布目录。请刷新页面重试。", true);
    }
  }
}

renderCoursework();
