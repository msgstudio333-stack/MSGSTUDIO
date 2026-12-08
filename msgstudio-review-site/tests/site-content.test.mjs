import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixture, testEmail, testPassword } from './cloud-fixture.mjs';
import { createHandler } from '../worker/app.mjs';
import { createShareSync } from '../scripts/share-sync.mjs';
import vm from 'node:vm';

const assets=JSON.parse(await readFile(new URL('../.generated/assets.json',import.meta.url),'utf8'));
const payload=info=>({baseRevision:info.baseRevision,version:info.version,files:info.allowedPaths.map(path=>({path,content:Buffer.from(assets[path][1],'base64').toString()}))});
function marked(input,value){
  const copy=structuredClone(input);
  copy.files.find(file=>file.path==='/about.html').content=copy.files.find(file=>file.path==='/about.html').content.replace('</body>',`<p id="sync-check">${value}</p></body>`);
  copy.files.find(file=>file.path==='/about.css').content+=`\nbody{--sync-check:${value}}`;
  return copy;
}
async function owner(f){f.env.MSG_REQUIRE_MFA='false';const c=f.client();await f.login(c);return c;}

test('site content requires the approved session and only accepts complete public HTML/CSS',async t=>{
  const f=fixture();t.after(()=>f.close());const visitor=f.client();
  assert.equal((await visitor.call('/api/admin/site-content')).status,401);
  assert.equal((await visitor.call('/api/admin/site-content','PUT',{})).status,401);
  await f.login(visitor);assert.equal((await visitor.call('/api/admin/site-content')).status,401,'MFA is required until explicitly disabled');
  const c=await owner(f),info=(await c.call('/api/admin/site-content')).data;
  assert.ok(info.allowedPaths.includes('/about.html'));
  assert.ok(info.allowedPaths.every(path=>/\.(html|css)$/.test(path)&&!path.startsWith('/admin/')));
  const valid=payload(info);
  for(const path of ['/admin/index.html','/worker/app.mjs','/.env','/site-sync.js','/../about.html']){
    const bad=structuredClone(valid);bad.files[0].path=path;
    assert.equal((await c.call('/api/admin/site-content','PUT',bad)).status,422);
  }
  assert.equal((await c.call('/api/admin/site-content','PUT',{...valid,files:valid.files.slice(1)})).status,422);
  const development=structuredClone(valid);development.files.find(file=>file.path==='/about.html').content+='<script src="/__dev/live.js"></script>';
  assert.equal((await c.call('/api/admin/site-content','PUT',development)).status,422);
  const oversized=structuredClone(valid);oversized.files.find(file=>file.path==='/about.css').content='x'.repeat(260*1024);
  assert.equal((await c.call('/api/admin/site-content','PUT',oversized)).status,413);
  assert.equal((await c.call('/api/admin/site-content','PUT',valid,{headers:{Origin:'https://outside.test'}})).status,403);
  assert.equal((await c.call('/api/admin/site-content','PUT',valid,{headers:{'X-MSGSTUDIO':null}})).status,403);
  assert.equal(f.BUCKET.values.size,0);
});

test('published snapshots are atomic, survive restart, reject stale writes and retain two versions',async t=>{
  const f=fixture();t.after(()=>f.close());const c=await owner(f);
  const original=(await c.call('/api/admin/site-content')).data;
  const first=marked(payload(original),'one');
  const result=await c.call('/api/admin/site-content','PUT',first);
  assert.equal(result.status,200);assert.equal(result.data.version,1);
  assert.deepEqual(new Set(result.data.changedPaths),new Set(['/about.html','/about.css']));
  assert.equal((await c.call('/api/admin/site-content','PUT',first)).data.unchanged,true,'uncertain retries are idempotent');
  assert.equal((await c.call('/api/admin/site-content','PUT',marked(payload(original),'stale'))).status,409);
  f.restart();const visitor=f.client();
  const about=await visitor.call('/about/');assert.match(about.text,/<p id="sync-check">one<\/p>/);
  assert.ok(about.text.includes(`data-site-revision="${result.data.revision}"`));
  assert.match((await visitor.call('/about.css')).text,/--sync-check:one/);
  assert.equal((await visitor.call('/api/site-version')).data.revision,result.data.revision);
  assert.equal((await visitor.call('/about/','HEAD')).text,'');
  assert.doesNotMatch((await visitor.call('/admin/')).text,/data-site-revision/);
  for(const value of ['two','three']){
    const info=(await c.call('/api/admin/site-content')).data;
    assert.equal((await c.call('/api/admin/site-content','PUT',marked(payload(info),value))).status,200);
  }
  assert.equal(f.BUCKET.values.size,2);
  const info=(await c.call('/api/admin/site-content')).data;
  const [a,b]=await Promise.all(['left','right'].map(value=>c.call('/api/admin/site-content','PUT',marked(payload(info),value))));
  assert.deepEqual([a.status,b.status].sort(),[200,409]);
  const winner=a.status===200?'left':'right';
  assert.ok((await visitor.call('/about/')).text.includes(`>${winner}</p>`));
  assert.ok((await visitor.call('/about.css')).text.includes(`--sync-check:${winner}`));
  assert.equal(f.BUCKET.values.size,2);
  const updatedAssets={...assets,'/about.css':[assets['/about.css'][0],Buffer.from('body{color:blue}').toString('base64')]};
  const nextWorker=createHandler(updatedAssets);
  const next=await nextWorker.fetch(new Request('https://msgstudio.test/about.css'),f.env);
  assert.equal(await next.text(),'body{color:blue}','a new code deployment invalidates old overrides');
  f.env.MSG_REQUIRE_MFA='true';
  assert.equal((await c.call('/api/admin/site-content')).status,401,'password-only sessions cannot bypass re-enabled MFA');
});

test('local share connection keeps credentials in memory and never sends failed validation',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';
  const worker=createHandler(assets);let invalid=true,puts=0;
  const sync=createShareSync({origin:'https://msgstudio.test',root:'unused',files:new Map(),delay:100000,
    fetcher:async(url,options)=>{if(options.method==='PUT')puts++;return worker.fetch(new Request(url,options),f.env);},
    prepare:async paths=>{if(invalid)throw Error('CSS 검증 실패');return payload({allowedPaths:paths}).files;}
  });
  t.after(()=>sync.close());
  await sync.connect(testEmail,testPassword);await sync.flush();
  assert.equal(sync.snapshot().connected,true);assert.match(sync.snapshot().error,/CSS 검증 실패/);assert.equal(puts,0);
  assert.doesNotMatch(JSON.stringify(sync.snapshot()),new RegExp(testPassword+'|msg_session'));
  invalid=false;sync.changed(['/about.css']);await sync.flush();
  assert.equal(puts,1);assert.ok(sync.snapshot().lastSyncedAt);
  assert.equal(sync.snapshot().error,null);
  f.DB.sqlite.exec('DELETE FROM sessions');sync.changed(['/about.css']);await sync.flush();
  assert.equal(sync.snapshot().connected,false);assert.equal(puts,1);
});

test('public visitor updates CSS without reloading and reloads for changed HTML',async()=>{
  const timers=[],replacements=[],listeners={};let reloads=0,hidden=false;
  let next={revision:'css',previousRevision:'initial',changedPaths:['/about.css']};
  const link={href:'https://msgstudio.test/about.css',cloneNode(){return {};},remove(){this.removed=true;},after(replacement){replacements.push(replacement);queueMicrotask(()=>replacement.onload());}};
  const context={location:{protocol:'https:',origin:'https://msgstudio.test',reload(){reloads++;}},
    document:{currentScript:{dataset:{siteRevision:'initial'}},get hidden(){return hidden;},querySelectorAll(){return [link];},addEventListener(name,fn){listeners[name]=fn;}},
    fetch:async()=>({ok:true,json:async()=>next}),URL,AbortSignal,Promise,
    setTimeout(fn){timers.push(fn);return timers.length;},clearTimeout(){}
  };
  vm.runInNewContext(await readFile(new URL('../../site-sync.js',import.meta.url),'utf8'),context);
  await timers.shift()();assert.equal(reloads,0);assert.equal(replacements.length,1);assert.equal(link.removed,true);
  next={revision:'html',previousRevision:'css',changedPaths:['/about.html']};
  await timers.shift()();assert.equal(reloads,1);
  hidden=true;listeners.visibilitychange();
  const count=timers.length;await timers.shift()();assert.equal(timers.length,count-1,'hidden tabs do not schedule more polling');
});
