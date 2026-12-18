import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './cloud-fixture.mjs';
import { readFile } from 'node:fs/promises';

const submission=()=>({submissionId:randomUUID(),services:['BX','Web'],project:'새로운 로컬 브랜드',brand:'샘플 브랜드',brief:'로컬 브랜드를 위한 새로운 시각 정체성과 웹사이트를 만들고 싶습니다.',budget:'협의 필요',timing:'일정 협의',name:'문의 테스트',company:'검증용 스튜디오',email:'inquiry@example.com',phone:'',consent:true,consentVersion:'2026-11',website:''});

test('Contact is separate from Home, all inquiry pages and managed menu links resolve',async t=>{
  const f=fixture();t.after(()=>f.close());const visitor=f.client();
  const home=await visitor.call('/');assert.doesNotMatch(home.text,/id="contact"/);assert.match(home.text,/href="\/about\/"/);
  const about=await visitor.call('/about/');assert.match(about.text,/href="\/contact\/"/);
  for(const path of ['/contact','/contact/','/contact/inquiry','/contact/inquiry/'])assert.equal((await visitor.call(path)).status,200,path);
  const inquiry=await visitor.call('/contact/inquiry/');assert.equal((inquiry.text.match(/data-inquiry-step="/g)||[]).length,5);assert.match(inquiry.text,/name="consent"[^>]*required/);
  assert.equal((await visitor.call('/api/site')).data.menus.find(item=>item.id==='contact').href,'/contact/');
});

test('visitor submission persists, only the approved admin can read or change it, retries are idempotent',async t=>{
  const f=fixture();t.after(()=>f.close());const visitor=f.client(),admin=f.client(),input=submission();
  const accepted=await visitor.call('/api/inquiries','POST',input);assert.equal(accepted.status,201);assert.match(accepted.data.reference,/^MSG-\d{8}-[A-F0-9]{8}$/);
  assert.deepEqual(Object.keys(accepted.data),['reference']);
  const retry=await visitor.call('/api/inquiries','POST',input);assert.equal(retry.status,200);assert.equal(retry.data.reference,accepted.data.reference);
  assert.equal((await visitor.call('/api/inquiries','POST',{...input,project:'다른 프로젝트'})).status,409);
  assert.equal((await visitor.call('/api/inquiries')).status,404);
  assert.equal((await visitor.call('/api/admin/inquiries')).status,401);
  assert.equal((await visitor.call(`/api/admin/inquiries/${input.submissionId}`,'PUT',{status:'replied'})).status,401);
  const publicState=await visitor.call('/api/site');assert.doesNotMatch(JSON.stringify(publicState.data),/inquiry@example.com|새로운 로컬 브랜드/);
  await f.login(admin);assert.equal((await admin.call('/api/admin/inquiries')).status,401,'MFA policy still applies');
  await f.enroll(admin);
  const list=await admin.call('/api/admin/inquiries');assert.equal(list.status,200);assert.equal(list.data.inquiries.length,1);assert.equal(list.data.inquiries[0].email,input.email);
  assert.equal((await admin.call(`/api/admin/inquiries/${input.submissionId}`,'PUT',{status:'reviewing'})).status,200);
  assert.equal((await admin.call(`/api/admin/inquiries/${input.submissionId}`,'PUT',{status:'bad'})).status,422);
  f.restart();assert.equal((await admin.call('/api/admin/inquiries')).data.inquiries[0].status,'reviewing');
  assert.deepEqual((await admin.call('/api/admin/state')).data.inquiryCounts,{total:1,unread:0});
});

test('server rejects missing consent, invalid fields, overlarge requests, bots and cross-origin writes',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();
  for(const patch of [{consent:false},{consentVersion:'old'},{services:[]},{services:['Unknown']},{services:['BX','BX']},{brief:'short'},{project:'x'},{email:'not-an-email'},{phone:'javascript:evil'},{budget:'unknown'},{timing:'unknown'},{website:'spam'},{name:'\u0000abc'}])assert.equal((await c.call('/api/inquiries','POST',{...submission(),...patch})).status,422,JSON.stringify(patch));
  assert.equal((await c.call('/api/inquiries','POST',submission(),{headers:{origin:'https://unrelated.test'}})).status,403);
  assert.equal((await c.call('/api/inquiries','POST',submission(),{headers:{'x-msgstudio':null}})).status,403);
  assert.equal((await c.call('/api/inquiries','POST',{...submission(),extra:'x'.repeat(25000)})).status,413);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS count FROM inquiries').get().count,0);
});

test('concurrent duplicate submissions create one record and persistent limits survive restart',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client(),input=submission();
  const results=await Promise.all([c.call('/api/inquiries','POST',input),c.call('/api/inquiries','POST',input)]);
  assert.ok(results.every(result=>[200,201].includes(result.status)));assert.equal(results[0].data.reference,results[1].data.reference);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS count FROM inquiries').get().count,1);
  for(let i=0;i<8;i++)await c.call('/api/inquiries','POST',submission());
  f.restart();assert.equal((await c.call('/api/inquiries','POST',submission())).status,429);
});

test('admin pagination keeps equal timestamps and expiry removes old private records',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';const c=f.client();await f.login(c);
  const now=Date.now(),body=JSON.stringify(submission());
  for(let i=0;i<55;i++)f.DB.sqlite.prepare("INSERT INTO inquiries VALUES(?,?,?,'new',?,?)").run(randomUUID(),'test-'+i,body,now,now+100000);
  const first=await c.call('/api/admin/inquiries');assert.equal(first.data.inquiries.length,50);assert.ok(first.data.next);
  const second=await c.call('/api/admin/inquiries?before='+encodeURIComponent(first.data.next));assert.equal(second.data.inquiries.length,5);
  assert.equal(new Set([...first.data.inquiries,...second.data.inquiries].map(row=>row.id)).size,55);
  f.DB.sqlite.prepare("INSERT INTO inquiries VALUES(?,?,?,'new',?,?)").run(randomUUID(),'expired',body,now-200000,now-1000);
  const all=await c.call('/api/admin/inquiries');assert.ok(all.data.inquiries.every(row=>row.reference!=='expired'));
  assert.equal(f.DB.sqlite.prepare("SELECT COUNT(*) AS count FROM inquiries WHERE reference='expired'").get().count,0);
});

test('inbox opens private details in a modal, escapes messages and previews mail only on demand',async()=>{
  const client=await readFile(new URL('../site/inquiry.js',import.meta.url),'utf8');
  assert.match(client,/text\.textContent = value/);assert.doesNotMatch(client,/\.innerHTML\s*=/);
  const source=await readFile(new URL('../studio/admin/inquiries.js',import.meta.url),'utf8');
  const {escapeHTML}=await import('../studio/shared/render.js');
  const row={...submission(),id:randomUUID(),reference:'test',project:'<img src=x onerror=alert(1)>',brief:'<script>bad()</script>',status:'new',createdAt:Date.now(),expiresAt:Date.now()+1000};
  const handlers={},nodes=new Map();let shown=false,focused=false,closed=false;
  const node=key=>{if(!nodes.has(key))nodes.set(key,{innerHTML:'',textContent:'',disabled:false,hidden:false,classList:{toggle(){}},addEventListener(name,fn){this.events??={};this.events[name]=fn;},querySelector(selector){return node(key+' '+selector);},focus(){focused=true;}});return nodes.get(key);};
  const dialog=node('.inquiry-dialog');dialog.showModal=()=>{shown=true;};dialog.close=()=>{closed=true;};
  const root={isConnected:true,innerHTML:'',addEventListener(name,fn){handlers[name]=fn;},querySelector:node,querySelectorAll(){return [];}};
  const moduleSource=source.replace("import { escapeHTML as e } from '../shared/render.js';",'const e=globalThis.escapeHTML;');
  const {runInNewContext}=await import('node:vm');const context={escapeHTML,Date,encodeURIComponent,console};
  runInNewContext(moduleSource.replace('export async function mountInquiries','async function mountInquiries')+'\nglobalThis.mount=mountInquiries;',context);
  const calls=[];
  await context.mount(root,async path=>{calls.push(path);return path.endsWith('email-preview')?{html:'<p>safe preview</p>'}:{inquiries:[row],next:null,email:{configured:false,recipient:'admin@example.com'}};},async()=>{});
  assert.match(node('[data-inquiry-list]').innerHTML,/&lt;img/);
  const click=async(dataset,attribute)=>handlers.click({target:{closest(){return {dataset,hasAttribute(name){return name===attribute;}};}}});
  await click({inquiryOpen:row.id},'data-inquiry-open');assert.ok(shown);assert.match(node('[data-inquiry-detail]').innerHTML,/&lt;script/);assert.doesNotMatch(node('[data-inquiry-detail]').innerHTML,/<script>/);
  assert.equal(calls.length,1);await click({},'data-email-preview');assert.equal(calls.at(-1),`/api/admin/inquiries/${row.id}/email-preview`);assert.equal(node('[data-email-preview-panel] iframe').srcdoc,'<p>safe preview</p>');
  assert.match(node('[data-inquiry-detail]').innerHTML,/sandbox=""/);
  await click({},'data-inquiry-close');assert.ok(closed);assert.ok(focused);
});
