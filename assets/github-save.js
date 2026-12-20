// "course" is supplied by the build. GitHub credentials never enter this page.
import { teacher, openPublisher } from './teacher-ui.js?v=40d0b1f2f57d';
const root = new URL('.', import.meta.url);
const lines = value => Array.isArray(value) ? value.join('') : value;
let saving = false;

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

const revisions = new WeakMap();
const revisionName = 'middle101_revision';
function notice(message) {
  document.getElementById('m101-notice')?.remove();
  const box = document.createElement('div');
  box.id = 'm101-notice';
  box.setAttribute('role','status');
  box.textContent = message;
  document.body.append(box);
  setTimeout(()=>box.remove(),5500);
}

function selected(widget) {
  const items = Array.from(widget?.currentWidget?.selectedItems?.() || []);
  if (items.length === 1 && ['notebook','file'].includes(items[0].type)) return items[0];
}
function validFile(path) {
  return !!path && !path.includes('..') &&
    /^(?:coursework\/)?[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,120}\.(?:ipynb|py|md|txt|csv)$/u.test(path);
}
async function documentData(widget) {
  const ctx = widget?.context;
  let path, text, note;
  if (ctx) {
    await ctx.ready;
    if (ctx.isDisposed || ctx.model.readOnly) throw new Error('文件已关闭或只读，请保留原页面。');
    await ctx.save();
    if (ctx.model.dirty) throw new Error('尚有未保存的修改，请重试。');
    path = ctx.path;
    text = ctx.model.toString();
    note = '已在当前浏览器保存。';
    try { await ctx.createCheckpoint(); } catch { note += '未能创建检查点。'; }
  } else if (selected(widget)) {
    const file = await window.jupyterapp.serviceManager.contents.get(selected(widget).path,{content:true});
    if (file.content == null || file.format === 'base64') throw new Error('请选择 Notebook 或文本文件。');
    path = file.path;
    text = typeof file.content === 'string' ? file.content : JSON.stringify(file.content);
    note = '使用文件列表中已保存的版本。';
  } else {
    const cells = widget?.console?.serialize?.();
    if (!cells?.some(c=>lines(c.source).trim())) throw new Error('请先打开讲义或文本文件，或在控制台输入代码。');
    const file = await window.jupyterapp.serviceManager.contents.newUntitled({type:'notebook'});
    const nb = {cells,metadata:{},nbformat:4,nbformat_minor:5};
    await window.jupyterapp.serviceManager.contents.save(file.path,{type:'notebook',format:'json',content:nb});
    path = file.path;
    text = JSON.stringify(nb);
    note = '会话已保存在浏览器中，文件名为 '+path+'。';
  }
  return {path,text,note};
}

async function proposal(widget, user) {
  saving = true;
  try {
    const {path,text,note} = await documentData(widget);
    const entry = Object.hasOwn(course.targets,path) ? course.targets[path] : null;
    if (!entry && !validFile(path)) throw new Error('已本地保存。发布仅支持根目录或 coursework 中的 Notebook、Python 和文本文件。');
    const target = entry?.path || 'source/'+path;
    const notebook = path.endsWith('.ipynb') ? JSON.parse(text) : null;
    const revision = revisions.get(widget.context)?.get(path) ?? notebook?.metadata?.[revisionName];
    const previous = revision?.path === target ? revision.sha : null;
    const sha = previous || entry?.sha || null;
    let content = text, info = note;
    if (notebook) {
      delete notebook.metadata[revisionName];
      const count = await restoreNotebook(notebook, entry);
      if (count) info += '已还原 '+count+' 张配图。';
      content = JSON.stringify(sourceFormat(notebook),null,1)+'\n';
    }
    if (!teacher() || teacher().login !== user.login) throw new Error('教师已退出。已在浏览器保存。');
    return {login:user.login, path:target, sha, note:info, content, unversioned:!!entry && !previous};
  } finally { saving = false; }
}
function publish(widget, user) {
  const ctx = widget?.context;
  const editing = ctx?.path;
  const opened = openPublisher(()=>proposal(widget,user), (sha,draft)=>{
    if (ctx && !ctx.isDisposed && ctx.path === editing) {
      const revision = {path:draft.path,sha,previous:draft.sha,submittedAt:Date.now()};
      if (!revisions.has(ctx)) revisions.set(ctx,new Map());
      revisions.get(ctx).set(editing,revision);
      if (ctx.path.endsWith('.ipynb') && typeof ctx.model.setMetadata === 'function') {
        ctx.model.setMetadata(revisionName,revision);
        // This metadata lets an offline copy detect subsequent edits by others.
        if (!ctx.isDisposed) ctx.save().catch(()=>notice('GitHub 提交成功。请另存浏览器里的最新修改。'));
      }
    }
    notice('已提交到 main，课程网站正在更新。');
  });
  if (!opened) documentData(widget).then(()=>notice('已本地保存。请允许弹窗后再按保存快捷键。')).catch(e=>notice(e.message));
}
window.addEventListener('keydown', event=>{
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey ||
      event.isComposing || (event.key.toLowerCase() !== 's' && event.code !== 'KeyS')) return;
  if (document.getElementById('m101-update')) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  const app=window.jupyterapp;
  const widget=app?.shell?.currentWidget;
  const user=teacher();
  // Let the native Jupyter command handle student documents, including
  // checkpoints and naming a new notebook. No call to GitHub or the Worker.
  if (!user && widget?.context) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat || saving) return;
  if (user && widget && (widget.context || selected(widget) || widget.console)) {
    publish(widget,user);
  } else if (widget?.console) {
    saving=true;
    documentData(widget).then(d=>notice(d.note)).catch(e=>notice(e.message)).finally(()=>{saving=false});
  } else {
    notice('请先打开需要保存的文件。');
  }
},true);

// Keep notebook opening and saving independent if an update check is offline.
import('./lecture-updates.js')
  .then(({watchLectures})=>watchLectures(notice,ctx=>revisions.delete(ctx)))
  .catch(()=>{});
