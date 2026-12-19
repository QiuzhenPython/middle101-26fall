// The installer prepends "course", a manifest of the public build. No GitHub
// credentials or write requests are handled in a shared notebook environment.
const repo = 'QiuzhenPython/middle101-26fall';
const github = 'https://github.com/' + repo;
const root = new URL('.', import.meta.url);
const lines = value => Array.isArray(value) ? value.join('') : value;
let saving = false;

function dialogForSave() {
  const box = document.createElement('dialog');
  box.id = 'course-save';
  box.lang = 'zh-CN';
  box.setAttribute('aria-labelledby', 'course-save-title');
  box.innerHTML = [
    '<h2 id="course-save-title">保存到 GitHub <code>main</code></h2>',
    '<p class="cs-status" role="status">正在保存到当前浏览器…</p>',
    '<section hidden><div>QiuzhenPython / middle101-26fall</div><strong></strong></section>',
    '<p class="cs-info"></p>',
    '<p class="cs-warning" role="alert" hidden></p>',
    '<p class="cs-help" hidden>仅供教师发布。文件会下载到本机，请在打开的 GitHub 页面上传同名文件，检查内容后选择 <b>Commit changes</b>。提交后全班可见。</p>',
    '<footer><button type="button" autofocus>关闭</button>',
    '<a class="cs-download" hidden>下载备份</a>',
    '<a class="cs-github" target="_blank" rel="noopener noreferrer" hidden>下载并打开 GitHub</a></footer>'
  ].join('');
  const find = selector => box.querySelector(selector);
  const close = find('button'), download = find('.cs-download'), publish = find('.cs-github');
  const status = find('.cs-status'), info = find('.cs-info'), warning = find('.cs-warning');
  close.onclick = () => box.close();
  box.onclose = () => {
    if (download.href) URL.revokeObjectURL(download.href);
    box.remove();
  };
  document.body.append(box);
  box.showModal();
  return {box, close, download, publish, status, info, warning,
    target(path) {
      find('section').hidden = false;
      find('strong').textContent = path;
    },
    warn(message) {
      warning.textContent = message;
      warning.hidden = false;
    },
    help: find('.cs-help')
  };
}

async function getImage(name, spec) {
  const url = new URL('files/assets/' + name, root);
  const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error('未能下载配图 ' + name);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(sum, n => n.toString(16).padStart(2, '0')).join('') !== spec.digest) {
    throw new Error('网站配图已变更，请先核对当前版本。');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  }
  return {[spec.mime]: btoa(binary)};
}

// Reverse the transformations used by prepare_notebook.py on a private copy.
// Match links rather than cell positions so moved or duplicated figures survive.
async function restoreNotebook(notebook, entry) {
  if (entry?.kernel) Object.assign(notebook.metadata, entry.kernel);
  const assets = new Map();
  await Promise.all(notebook.cells.map(async cell => {
    if (cell.cell_type !== 'markdown') return;
    let text = lines(cell.source);
    const matches = text.matchAll(/\]\((?:\/middle101-26fall)?\/lite\/files\/assets\/([^)\s]+)\)/g);
    for (const [link, name] of matches) {
      if (!Object.hasOwn(course.images, name)) throw new Error('无法核对配图 ' + name);
      const spec = course.images[name];
      if (!assets.has(name)) assets.set(name, getImage(name, spec));
      const image = await assets.get(name);
      const attachments = cell.attachments ??= {};
      let key = spec.key;
      if (Object.hasOwn(attachments, key) && attachments[key][spec.mime] !== image[spec.mime]) {
        key = name;
        if (Object.hasOwn(attachments, key)) throw new Error('图片附件重名，请检查 ' + name);
      }
      attachments[key] = image;
      text = text.replaceAll(link, '](attachment:' + key + ')');
    }
    cell.source = text;
  }));
  return assets.size;
}

// Compare the public Git tree with the version used to build this page.
// Only a constant URL is requested; local filenames and contents stay private.
async function checkMain(path, entry) {
  try {
    const response = await fetch('https://api.github.com/repos/' + repo + '/git/trees/main?recursive=1', {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(5500)
    });
    if (!response.ok) return 'unknown';
    const tree = await response.json();
    if (tree.truncated) return 'unknown';
    const file = tree.tree.find(item => item.path === path);
    if (entry) return file?.sha === entry.sha ? 'current' : 'changed';
    return file ? 'changed' : 'new';
  } catch {
    return 'unknown';
  }
}

// Match the source files' multiline nbformat representation for readable reviews.
function sourceFormat(nb) {
  const split = value => typeof value === 'string' ? value.match(/[^\n]*\n|[^\n]+$/g) || [] : value;
  const cells = nb.cells.map(cell => {
    for (const output of cell.outputs || []) {
      if (output.output_type === 'stream') output.text = split(output.text);
      for (const mime of Object.keys(output.data || {})) {
        if (mime.startsWith('text/')) output.data[mime] = split(output.data[mime]);
      }
    }
    const {attachments, cell_type, execution_count, id, metadata, outputs, source, ...extra} = cell;
    return {attachments, cell_type, execution_count, id, metadata, outputs, source: split(source), ...extra};
  });
  const {metadata, nbformat, nbformat_minor} = nb;
  return {cells, metadata, nbformat, nbformat_minor};
}

function saveLink(ui, blob, name) {
  if (!ui.box.open) return;
  if (ui.download.href) URL.revokeObjectURL(ui.download.href);
  ui.download.href = URL.createObjectURL(blob);
  ui.download.download = name;
  ui.download.hidden = false;
}

async function prepare(ui, path, content, isNotebook) {
  if (!ui.box.open) return;
  const name = path.split('/').pop();
  const entry = Object.hasOwn(course.targets, path) ? course.targets[path] : null;
  const folder = path.startsWith('coursework/') ? 'source/coursework' : 'source';
  const target = entry?.path || folder + '/' + name;
  const directory = target.slice(0, target.lastIndexOf('/'));
  ui.target(target);
  ui.info.textContent = '正在准备文件并核对 main 版本…';
  const version = checkMain(target, entry);
  const asBlob = value => new Blob([isNotebook ? JSON.stringify(value, null, 1) + '\n' : value],
    {type: isNotebook ? 'application/x-ipynb+json' : 'text/plain;charset=utf-8'});
  const original = asBlob(content);
  let count = 0;
  try {
    if (isNotebook) count = await restoreNotebook(content, entry);
  } catch (error) {
    if (!ui.box.open) return;
    saveLink(ui, original, name);
    ui.download.textContent = '下载浏览器副本';
    ui.warn(error.message + ' 备份可能依赖网站配图，已暂停 GitHub 上传。');
    ui.info.textContent = '';
    return;
  }
  const blob = isNotebook ? asBlob(sourceFormat(content)) : original;
  saveLink(ui, blob, name);
  const result = await version;
  if (!ui.box.open) return;
  ui.info.textContent = (count ? '已嵌入 ' + count + ' 张配图。' : '') +
    (entry ? '请保持原文件名，避免生成带编号的副本。' : '新文件将放入上方目录，课程目录不会自动新增入口。');
  if (result === 'changed') {
    ui.warn('main 上的文件已更改或存在同名文件。请先下载备份，再对照仓库版本合并修改。');
    ui.publish.textContent = '查看仓库版本';
    ui.publish.href = github + '/tree/main/' + directory;
  } else {
    if (result === 'unknown') ui.warn('暂时无法核对 main 的最新版本，提交前请在 GitHub 检查改动。');
    ui.help.hidden = false;
    ui.publish.href = github + '/upload/main/' + directory;
    ui.publish.onclick = () => {
      ui.download.click();
      ui.publish.onclick = null;
      ui.publish.textContent = '重新打开 GitHub';
      ui.info.textContent = '请上传刚下载的 ' + name + '。如果下载文件名带有 (1) 等编号，请先改回原名。';
    };
  }
  ui.publish.hidden = false;
}

async function save() {
  const app = window.jupyterapp;
  const widget = app?.shell?.currentWidget;
  const context = widget?.context;
  const consoleCells = widget?.console?.serialize?.();
  if (consoleCells?.some(cell => lines(cell.source).trim())) {
    const ui = dialogForSave();
    ui.status.textContent = '已整理控制台代码。请下载备份以保留本次会话。';
    const name = 'console-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '.ipynb';
    const nb = {cells: consoleCells, metadata: {}, nbformat: 4, nbformat_minor: 5};
    return prepare(ui, name, nb, true);
  }
  const selected = widget?.currentWidget?.selectedItems?.();
  if (!context && selected) {
    const files = Array.from(selected);
    if (files.length === 1 && ['notebook', 'file'].includes(files[0].type)) {
      const ui = dialogForSave();
      try {
        const file = await app.serviceManager.contents.get(files[0].path, {content: true});
        if (!file.content && file.content !== '') throw new Error('未能读取文件。');
        if (file.format === 'base64') throw new Error('请选择 Notebook 或文本文件。');
        const nb = file.path.endsWith('.ipynb');
        const content = file.content;
        ui.status.textContent = '使用文件列表中已保存的副本。';
        return await prepare(ui, file.path, nb && typeof content === 'string' ? JSON.parse(content) : content, nb);
      } catch (error) {
        ui.status.textContent = '未能导出所选文件。';
        ui.warn(error.message);
      }
      return;
    }
  }
  if (!context) {
    const ui = dialogForSave();
    ui.status.textContent = '当前没有打开可保存的文件。';
    ui.info.textContent = '请先打开讲义、作业或文本文件，或在控制台中输入代码。';
    ui.publish.href = github + '/upload/main/source';
    ui.publish.textContent = '打开 GitHub 上传页';
    ui.publish.hidden = false;
    return;
  }
  let ui;
  saving = true;
  try {
    await context.ready;
    if (context.isDisposed || context.model.readOnly) throw new Error('当前文件已关闭或只读。');
    await context.save();
    if (context.model.dirty) throw new Error('文件仍在编辑，请稍后再试。');
    const path = context.path;
    const notebook = /\.ipynb$/i.test(path);
    const text = context.model.toString();
    if (context.contentsModel?.format === 'base64') throw new Error('请选择 Notebook 或文本文件。');
    let checkpoint = true;
    try { await context.createCheckpoint(); } catch { checkpoint = false; }
    ui = dialogForSave();
    saving = false;
    ui.close.textContent = '仅本地保存';
    ui.status.textContent = checkpoint ? '已保存到当前浏览器并创建检查点。' : '已保存到浏览器，未能创建检查点。';
    await prepare(ui, path, notebook ? JSON.parse(text) : text, notebook);
  } catch (error) {
    if (!ui) {
      saving = false;
      ui = dialogForSave();
      ui.status.textContent = '未能确认保存。请保留当前页面。';
    }
    ui.warn(error.message || '无法准备文件，请重试。');
  }
}

window.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey ||
      event.isComposing || (event.key.toLowerCase() !== 's' && event.code !== 'KeyS')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat || saving || document.getElementById('course-save')) return;
  save().catch(error => {
    saving = false;
    const box = document.getElementById('course-save');
    if (box) box.close();
    const ui = dialogForSave();
    ui.status.textContent = '未能准备文件。请保留当前页面。';
    ui.warn(error.message);
  });
}, true);
