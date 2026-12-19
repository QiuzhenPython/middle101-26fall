// Only fetch public course data. The user's notebooks never leave JupyterLite.
const root = new URL('.', import.meta.url);
const revisionKey = 'middle101_revision';
const lecture = /^lecture-\d{2,}\.ipynb$/;
const hex = bytes => [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));

async function download(file) {
  const url = new URL(file,root);
  url.searchParams.set('check',Date.now());
  const response = await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
  if(!response.ok) throw new Error('无法获取网站讲义。');
  return response;
}
async function latest(item) {
  const bytes = await (await download('files/'+item.path)).arrayBuffer();
  if(hex(await crypto.subtle.digest('SHA-256',bytes))!==item.digest) throw new Error('网站正在更新，请稍后重新打开讲义。');
  const data = JSON.parse(new TextDecoder().decode(bytes));
  const v = data?.metadata?.[revisionKey];
  if(data.nbformat!==4 || !data.cells?.length || v?.path!=='source/'+item.path || v?.sha!==item.sha)
    throw new Error('网站版本不一致，请稍后重新打开讲义。');
  return data;
}
function notebook(file) {
  if(file.type!=='notebook' || file.format!=='json' || !Array.isArray(file.content?.cells))
    throw new Error('无法读取浏览器副本。');
  return file.content;
}
function lessonText(nb) {
  return JSON.stringify(nb.cells.map(c=>[c.cell_type,[].concat(c.source).join('').replaceAll('\r\n','\n')]));
}
export async function compare(fs,path,entry) {
  if(!lecture.test(path) || !/^[a-f0-9]{40}$/.test(entry?.sha) || !/^[a-f0-9]{64}$/.test(entry?.digest))return;
  const file=await fs.get(path,{content:true});
  const nb=notebook(file);
  const v=nb.metadata?.[revisionKey];
  const known=v?.path==='source/'+path && /^[a-f0-9]{40}$/.test(v.sha);
  if(known && v.sha===entry.sha)return;
  // A teacher can reopen a notebook before Pages finishes deploying the commit.
  if(known && v.previous===entry.sha && Date.now()-v.submittedAt<1800000)return;
  const item={path,sha:entry.sha,digest:entry.digest,known,original:JSON.stringify(nb)};
  if(!known && lessonText(nb)===lessonText(await latest(item)))return;
  return item;
}
function copyName(path) {
  const now=new Date();
  const time=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,19).replace(/[-:]/g,'').replace('T','-');
  return path.slice(0,-6)+'（本地副本 '+time+'）.ipynb';
}
function save(fs,path,content) {
  return fs.save(path,{type:'notebook',format:'json',content});
}

// Retain a byte-for-byte JSON copy of the *stored* notebook, including outputs,
// cell metadata and attachments. Only switch after reading back the backup.
export async function replaceLocal(app,widget,ctx,item,backup) {
  if(!lecture.test(item.path) || !backup.startsWith(item.path.slice(0,-6)+'（本地副本 ') ||
     backup.includes('/') || !backup.endsWith('）.ipynb'))throw new Error('请检查备份文件名。');
  const fs=app.serviceManager.contents;
  const updated=await latest(item);
  if(!ctx && Array.from(app.shell.widgets('main')).some(w=>w.context?.path===item.path))
    throw new Error('这份讲义已在其他标签中打开，请切换到它再更新。');
  const verify=async()=>{
    const current=notebook(await fs.get(item.path,{content:true}));
    if(JSON.stringify(current)!==item.original)throw new Error('另一窗口已修改文件，请重新打开后核对。');
    if(app.shell.currentWidget!==widget || (ctx && (ctx.isDisposed || ctx.path!==item.path || ctx.model.readOnly)))
      throw new Error('当前讲义已切换或关闭，请重新打开。');
    if(ctx?.model.dirty)throw new Error('还有未保存的修改。请先点工具栏保存，再重新打开。');
    return current;
  };
  const original=await verify();
  const list=await fs.get('',{content:true});
  if(list.content.some(row=>row.path===backup))throw new Error('副本重名，请重新打开讲义。');
  try {
    await save(fs,backup,original);
  } catch {
    throw new Error('备份失败，原文件未替换。请检查浏览器存储空间。');
  }
  const stored=notebook(await fs.get(backup,{content:true}));
  if(JSON.stringify(stored)!==item.original)throw new Error('备份校验失败。');
  await verify();
  try {
    await save(fs,item.path,updated);
  } catch {
    throw new Error('写入新版失败。你的原练习已另存为备份。');
  }
  const result=notebook(await fs.get(item.path,{content:true}));
  if(JSON.stringify(result)!==JSON.stringify(updated))throw new Error('请在文件列表里检查新版和备份。');
}

function makeDialog(items) {
  const box=document.createElement('dialog');
  box.id='m101-update';
  box.lang='zh-CN';
  box.setAttribute('aria-labelledby','m101-title');
  box.setAttribute('aria-describedby','m101-explain');
  box.innerHTML='<div class="m101-label">101 怀柔示范班 · 讲义更新</div>'+
    '<h2 id="m101-title"></h2><select aria-label="选择讲义"></select>'+
    '<p id="m101-explain"></p><div class="m101-copy">原来的练习将保留在当前浏览器的文件列表中。<code></code></div>'+
    '<p class="m101-result" role="status" hidden></p>'+
    '<div class="m101-actions"><button type="button" class="keep" autofocus>继续使用本地副本</button>'+
    '<button type="button" class="update">打开最新版</button></div>';
  const get=s=>box.querySelector(s);
  const select=get('select');
  for(const item of items)select.add(new Option(item.path,item.path));
  select.hidden=items.length===1;
  function render(){
    const item=items[select.selectedIndex];
    const number=item.path.match(/\d+/)[0];
    get('h2').textContent='第 '+number+' 讲'+(item.known?'有新版本':'与网站版本不同');
    get('#m101-explain').textContent=(item.known?'':'本地副本缺少版本记录，无法判断新旧。')+
      '打开最新版前，会先自动备份你的修改。笔记和练习不会合并到新版。';
    get('code').textContent=item.backup;
  }
  select.onchange=render;
  render();
  return {box,select,keep:get('.keep'),update:get('.update'),status:get('.m101-result')};
}

async function refreshView(app,widget,ctx,reset) {
  const presenting=document.querySelector('.rise-lite-overlay .rise-lite-close');
  if(presenting){
    presenting.click();
    for(let i=0;presenting.isConnected && i<60;i++)await delay(40);
  }
  if(ctx.isDisposed || ctx.model.dirty)throw new Error('请重新打开讲义。');
  await ctx.revert();
  reset(ctx);
  if(widget.content?.widgets){
    widget.content.activeCellIndex=0;
    await widget.content.scrollToItem?.(0,'start');
  }
  if(presenting && app.commands.isEnabled('rise-lite:start'))await app.commands.execute('rise-lite:start');
}

async function choose(app,widget,ctx,items,reset,notice,seen) {
  for(const item of items)item.backup=copyName(item.path);
  const {box,select,keep,update,status}=makeDialog(items);
  const current=()=>items[select.selectedIndex];
  let busy=false,failed=false;
  function close(){box.close();box.remove()}
  async function openFile(item,local) {
    if(ctx)return;
    if(location.pathname.includes('/tree/')){
      if(local)try{sessionStorage.setItem('middle101-26fall/open-local',JSON.stringify({path:item.path,sha:item.sha,expires:Date.now()+30000}))}catch{}
      const url=new URL('lab/index.html',root);
      url.searchParams.set('path',item.path);
      location.assign(url.href);
    }else{
      const opened=await app.commands.execute('docmanager:open',{path:item.path});
      if(opened?.context)seen.add(opened.context);
    }
  }
  box.oncancel=e=>{e.preventDefault();if(!busy)close()};
  keep.onclick=async()=>{
    if(busy)return;
    const item=current();
    close();
    if(!failed)await openFile(item,true).catch(()=>notice('请从文件列表打开 '+item.path));
  };
  update.onclick=async()=>{
    if(busy)return;
    busy=true;
    const item=current(), backup=item.backup;
    update.disabled=keep.disabled=select.disabled=true;
    update.textContent='正在备份并更新…';
    status.hidden=false;
    status.textContent='正在核对讲义和浏览器副本，请保留此窗口。';
    try{
      const task=()=>replaceLocal(app,widget,ctx,item,backup);
      if(navigator.locks)await navigator.locks.request('middle101-26fall/'+item.path,task);
      else await task();
      if(ctx)await refreshView(app,widget,ctx,reset);
      else await openFile(item,false);
      close();
      notice('已打开最新版。原练习已另存为 '+backup);
    }catch(error){
      failed=true;
      busy=false;
      keep.disabled=false;
      keep.textContent='关闭';
      update.hidden=true;
      status.classList.add('failed');
      const explanation=/[\u4e00-\u9fa5]/.test(error?.message)?error.message:'请检查网络或浏览器存储空间。';
      status.textContent='未能完成切换。'+explanation;
    }
  };
  document.body.append(box);
  box.showModal();
}

export async function watchLectures(notice,reset) {
  const seen=new WeakSet();
  for(let i=0;!window.jupyterapp?.shell && i<600;i++)await delay(100);
  const app=window.jupyterapp;
  if(!app?.shell)return;
  const fs=app.serviceManager.contents;
  let timer,generation=0,initial=true;
  const navigation=performance.getEntriesByType('navigation')[0]?.name || location.href;
  const requested=new URL(navigation).searchParams.get('path')?.replace(/^\/+/,'');
  // JupyterLab can put a restored document in front of the requested one.
  // Respect an explicit course link unless the user already picked another tab.
  let interacted=false;
  const touched=()=>{interacted=true};
  window.addEventListener('pointerdown',touched,true);
  window.addEventListener('keydown',touched,true);
  async function check(initial,token) {
    const widget=app.shell.currentWidget,ctx=widget?.context;
    const path=ctx?.path;
    const index=initial && !requested && !ctx && /\/(lab|tree)\/(?:index\.html)?$/.test(location.pathname);
    if(!index && (!ctx || !lecture.test(path) || seen.has(ctx)))return;
    if(ctx)await ctx.ready;
    const versions=await (await download('lecture-versions.json')).json();
    const paths=index?Object.keys(versions).filter(name=>lecture.test(name)).sort():[path];
    const results=await Promise.allSettled(paths.map(name=>compare(fs,name,versions[name])));
    if(token!==generation || widget!==app.shell.currentWidget || ctx?.isDisposed || document.getElementById('m101-update'))return;
    if(ctx)seen.add(ctx);
    const updates=results.map(r=>r.value).filter(Boolean);
    if(!updates.length)return;
    if(ctx)try{
      const key='middle101-26fall/open-local';
      const skip=JSON.parse(sessionStorage.getItem(key));
      if(skip?.path===path){
        sessionStorage.removeItem(key);
        if(skip.sha===updates[0].sha && skip.expires>Date.now())return;
      }
    }catch{}
    await choose(app,widget,ctx,updates,reset,notice,seen);
  }
  function schedule() {
    const token=++generation;
    clearTimeout(timer);
    timer=setTimeout(()=>{
      const first=initial;
      initial=false;
      check(first,token).catch(()=>{});
    },initial?300:180);
  }
  await app.restored;
  if(lecture.test(requested) && location.pathname.includes('/lab/')){
    for(let tries=0;tries<100 && !interacted;tries++){
      const panel=Array.from(app.shell.widgets('main')).find(w=>w.context?.path===requested);
      if(panel){
        if(panel!==app.shell.currentWidget)app.shell.activateById(panel.id);
        break;
      }
      await delay(100);
    }
  }
  window.removeEventListener('pointerdown',touched,true);
  window.removeEventListener('keydown',touched,true);
  app.shell.currentChanged?.connect(schedule);
  schedule();
}
