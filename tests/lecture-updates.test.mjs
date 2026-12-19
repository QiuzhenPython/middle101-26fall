// Run with node --test tests/lecture-updates.test.mjs. No network or real user files.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {compare,replaceLocal} from '../assets/lecture-updates.js';

const path='lecture-03.ipynb', backup='lecture-03（本地副本 20261219-090000）.ipynb';
const reference=sha=>({path:'source/'+path,sha});
const website={nbformat:4,metadata:{middle101_revision:reference('b'.repeat(40))},
  cells:[{cell_type:'markdown',source:'新版'}]};
const text=JSON.stringify(website);
const entry={sha:'b'.repeat(40),digest:createHash('sha256').update(text).digest('hex')};
const local={nbformat:4,metadata:{middle101_revision:reference('a'.repeat(40))},
  cells:[{cell_type:'markdown',source:'练习',attachments:{'image.png':{'image/png':'YWJj'}}},
    {cell_type:'code',source:'print(1)',outputs:[{output_type:'stream',name:'stdout',text:'1\n'}]}]};

function fixture(t){
  const files=new Map([[path,structuredClone(local)]]);
  const fs={
    async get(name){
      if(!name)return {content:[...files.keys()].map(path=>({path}))};
      return {type:'notebook',format:'json',content:structuredClone(files.get(name))};
    },
    async save(name,{content}){files.set(name,structuredClone(content))}
  };
  const ctx={path,model:{dirty:false}},widget={context:ctx};
  const app={shell:{currentWidget:widget},serviceManager:{contents:fs}};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options.credentials,'omit');
    assert.equal(options.body,undefined);
    assert(url.pathname.endsWith('/files/'+path));
    return new Response(text);
  });
  return {files,fs,ctx,change:item=>replaceLocal(app,widget,ctx,item,backup)};
}
test('the same revision, pending publication, and unchanged legacy sources are quiet',async t=>{
  const {files,fs}=fixture(t);
  const data=files.get(path);
  data.metadata.middle101_revision=reference(entry.sha);
  assert.equal(await compare(fs,path,entry),undefined);
  data.metadata.middle101_revision={...reference('c'.repeat(40)),previous:entry.sha,submittedAt:Date.now()};
  assert.equal(await compare(fs,path,entry),undefined);
  delete data.metadata.middle101_revision;
  assert.equal((await compare(fs,path,entry)).known,false);
  data.cells=[{cell_type:'markdown',source:['新版']}];
  assert.equal(await compare(fs,path,entry),undefined);
  assert.equal(await compare(fs,'coursework/homework-09.ipynb',entry),undefined);
});
test('checking never writes, switching retains edits, outputs, and attachments',async t=>{
  const {files,fs,change}=fixture(t);
  const item=await compare(fs,path,entry);
  assert.equal(item.known,true);
  assert.equal(files.size,1);
  assert.deepEqual(files.get(path),local);
  await change(item);
  assert.deepEqual(files.get(backup),local);
  assert.deepEqual(files.get(path),website);
  assert.equal(await compare(fs,path,entry),undefined);
});
for(const reason of ['dirty','concurrent save','backup name exists','quota','truncated copy','stale download']){
  test('no replacement on '+reason,async t=>{
    const {files,fs,ctx,change}=fixture(t);
    const item=await compare(fs,path,entry);
    if(reason==='dirty')ctx.model.dirty=true;
    if(reason==='concurrent save')files.get(path).cells[0].source='newer edit';
    if(reason==='backup name exists')files.set(backup,{});
    if(reason==='quota')fs.save=async()=>{throw new Error('quota')};
    if(reason==='truncated copy')fs.save=async name=>files.set(name,{cells:[]});
    if(reason==='stale download')item.digest='0'.repeat(64);
    const before=structuredClone(files.get(path));
    await assert.rejects(change(item));
    assert.deepEqual(files.get(path),before);
  });
}
