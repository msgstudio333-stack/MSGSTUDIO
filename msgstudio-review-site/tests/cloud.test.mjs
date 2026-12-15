import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, testEmail, testPassword } from './cloud-fixture.mjs';
import { totp } from '../worker/security.mjs';

test('packaged Worker serves its embedded homepage and enforces the same API boundary',async t=>{
  const f=fixture();t.after(()=>f.close());const {default:worker}=await import('../dist/server/index.js');
  const home=await worker.fetch(new Request('https://msgstudio.test/'),f.env);assert.equal(home.status,200);assert.ok((await home.text()).includes('class="footer-admin" href="https://msgstudio.workspace-478582.chatgpt.site/admin/"'));
  for(const path of ['/about','/about/','/about.html']){
    const about=await worker.fetch(new Request(`https://msgstudio.test${path}`),f.env);assert.equal(about.status,200);assert.match(await about.text(),/<title>[^<]+<\/title>/);
  }
  for(const path of ['/content','/content/','/tasty-content.html']){
    const content=await worker.fetch(new Request(`https://msgstudio.test${path}`),f.env);assert.equal(content.status,200);assert.match(await content.text(),/<title>Tasty Content — MSGSTUDIO<\/title>/);
  }
  for(const path of ['/goods','/goods/','/tasty-goods.html']){
    const goods=await worker.fetch(new Request(`https://msgstudio.test${path}`),f.env);assert.equal(goods.status,200);assert.match(await goods.text(),/<title>Tasty Goods — MSGSTUDIO<\/title>/);
  }
  const head=await worker.fetch(new Request('https://msgstudio.test/about/',{method:'HEAD'}),f.env);assert.equal(head.status,200);assert.equal(await head.text(),'');
  const site=await worker.fetch(new Request('https://msgstudio.test/api/site'),f.env);assert.equal((await site.json()).menus.find(menu=>menu.id==='about').href,'/about/');
  const contentSite=await worker.fetch(new Request('https://msgstudio.test/api/site'),f.env);assert.equal((await contentSite.json()).menus.find(menu=>menu.id==='business').children.find(menu=>menu.id==='content').href,'/content/');
  const goodsSite=await worker.fetch(new Request('https://msgstudio.test/api/site'),f.env);assert.equal((await goodsSite.json()).menus.find(menu=>menu.id==='business').children.find(menu=>menu.id==='goods').href,'/goods/');
  const status=await worker.fetch(new Request('https://msgstudio.test/api/auth/status'),f.env);assert.equal(status.status,200);assert.equal((await status.json()).configured,true);
  assert.equal((await worker.fetch(new Request('https://msgstudio.test/api/admin/state'),f.env)).status,401);
});

test('hosted routes keep homepage public, close registration and reject unauthenticated writes',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();
  assert.equal((await c.call('/')).status,200);assert.ok((await c.call('/')).text.includes('href="https://msgstudio.workspace-478582.chatgpt.site/admin/"'));
  assert.equal((await c.call('/admin/')).status,200);
  assert.deepEqual((await c.call('/api/auth/status')).data,{configured:true,registrationOpen:false,authenticated:false,stage:'login',admin:null});
  assert.equal((await c.call('/api/auth/setup','POST',{})).status,403);
  assert.equal((await c.call('/api/admin/state')).status,401);
  assert.equal((await c.call('/api/admin/documents','POST',{})).status,401);
  assert.equal((await c.call('/preview/project/sweat-box')).status,401);
  for(const path of ['/.data/studio.sqlite','/.env','/server/index.js','/worker/security.mjs','/.openai/hosting.json','/drizzle/0000.sql'])assert.equal((await c.call(path)).status,404);
  assert.equal((await c.call('/api/auth/status','GET',undefined,{origin:'https://evil.test'})).status,403);
  assert.equal((await c.call('/api/auth/login','POST',{}, {headers:{Origin:'https://evil.test'}})).status,403);
  assert.equal((await c.call('/api/auth/login','POST',{}, {headers:{'X-MSGSTUDIO':null}})).status,403);
});

test('existing password policy requires OTP before access and issues secure cookies',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();
  assert.equal((await c.call('/api/auth/login','POST',{email:'outsider@example.com',password:testPassword})).status,401);
  const pending=await f.login(c);assert.equal(pending.data.stage,'enroll');
  assert.equal((await c.call('/api/admin/state')).status,401);
  const enrollment=await c.call('/api/auth/mfa/enroll','POST',{});assert.equal(enrollment.data.account,testEmail);
  assert.equal((await c.call('/api/auth/mfa/enroll','POST',{})).data.secret,enrollment.data.secret);
  assert.equal((await c.call('/api/auth/mfa/confirm','POST',{code:'invalid'})).status,401);
  const confirmed=await c.call('/api/auth/mfa/confirm','POST',{code:totp(enrollment.data.secret,Math.floor(Date.now()/30000))});
  assert.equal(confirmed.status,200);assert.equal(confirmed.data.recoveryCodes.length,10);
  const sessionCookie=confirmed.headers.getSetCookie().find(value=>value.startsWith('msg_session='));
  assert.match(sessionCookie,/HttpOnly/);assert.match(sessionCookie,/Secure/);assert.match(sessionCookie,/SameSite=Strict/);assert.match(sessionCookie,/Path=\//);
  assert.equal((await c.call('/api/admin/state')).data.documents.length,8);
  assert.equal((await c.call('/api/auth/status')).data.authenticated,true);
  await c.call('/api/auth/logout','POST',{});assert.equal((await c.call('/api/admin/state')).status,401);
  assert.equal((await f.login(c)).data.stage,'verify');
  assert.equal((await c.call('/api/auth/mfa/verify','POST',{code:totp(enrollment.data.secret,Math.floor(Date.now()/30000))})).status,401,'OTP reuse must be rejected');
  assert.equal((await c.call('/api/auth/mfa/verify','POST',{code:confirmed.data.recoveryCodes[0]})).status,200);
  f.restart();assert.equal((await c.call('/api/admin/state')).status,200,'sessions and MFA persist across worker instances');
  await c.call('/api/auth/logout','POST',{});await f.login(c);
  assert.equal((await c.call('/api/auth/mfa/verify','POST',{code:confirmed.data.recoveryCodes[0]})).status,401,'recovery code is consumed permanently');
});

test('concurrent recovery-code requests grant exactly one session',async t=>{
  const f=fixture();t.after(()=>f.close());const owner=f.client(),{codes}=await f.enroll(owner),a=f.client(),b=f.client();
  await f.login(a);await f.login(b);
  const results=await Promise.all([a.call('/api/auth/mfa/verify','POST',{code:codes[0]}),b.call('/api/auth/mfa/verify','POST',{code:codes[0]})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);
});

test('password-only mode authenticates only the approved account without enrollment and supports logout',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';
  const c=f.client();
  assert.equal((await c.call('/api/admin/state')).status,401);
  assert.equal((await c.call('/api/auth/login','POST',{email:'outsider@example.com',password:testPassword})).status,401);
  assert.equal((await c.call('/api/auth/login','POST',{email:testEmail,password:'incorrect'})).status,401);
  assert.equal((await c.call('/api/admin/state')).status,401);
  const login=await f.login(c);assert.equal(login.status,200);assert.deepEqual(login.data,{authenticated:true,stage:'complete'});
  const cookie=login.headers.getSetCookie().find(value=>value.startsWith('msg_session='));
  assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Strict/);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM admin_mfa').get().n,0);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM auth_challenges').get().n,0);
  assert.equal((await c.call('/api/admin/state')).status,200);
  f.restart();assert.equal((await c.call('/api/auth/status')).data.stage,'complete');
  assert.equal((await c.call('/api/auth/mfa/enroll','POST',{})).status,403);
  await c.call('/api/auth/logout','POST',{});assert.equal((await c.call('/api/admin/state')).status,401);
});

test('temporarily disabling MFA preserves registration, ignores stale challenges and rejects password sessions after re-enabling',async t=>{
  const f=fixture();t.after(()=>f.close());const owner=f.client();const {codes}=await f.enroll(owner);
  await owner.call('/api/auth/logout','POST',{});assert.equal((await f.login(owner)).data.stage,'verify');
  const before=f.DB.sqlite.prepare('SELECT * FROM admin_mfa WHERE id=1').get();
  f.env.MSG_REQUIRE_MFA='false';f.restart();
  assert.equal((await owner.call('/api/auth/status')).data.stage,'login');
  assert.equal((await f.login(owner)).data.authenticated,true);
  assert.ok(!owner.jar.has('msg_challenge'));
  assert.equal((await owner.call('/api/admin/state')).status,200);
  assert.deepEqual(f.DB.sqlite.prepare('SELECT * FROM admin_mfa WHERE id=1').get(),before);
  assert.equal((await owner.call('/api/auth/mfa/verify','POST',{code:codes[0]})).status,403);
  f.env.MSG_REQUIRE_MFA='true';f.restart();
  assert.equal((await owner.call('/api/admin/state')).status,401);
  assert.equal((await f.login(owner)).data.stage,'verify');
  assert.equal((await owner.call('/api/auth/mfa/verify','POST',{code:codes[0]})).status,200);
});

test('password-only mode keeps persistent attempt limits and unexpected settings require MFA',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';const c=f.client();
  const attempts=await Promise.all(Array.from({length:12},()=>c.call('/api/auth/login','POST',{email:testEmail,password:'incorrect'})));
  assert.equal(attempts.filter(result=>result.status===401).length,8);assert.equal(attempts.filter(result=>result.status===429).length,4);
  f.restart();assert.equal((await f.login(c)).status,429);
  const other=fixture();t.after(()=>other.close());other.env.MSG_REQUIRE_MFA='FALSE';
  assert.equal((await other.login(other.client())).data.stage,'enroll');
});

test('rate limits persist, concurrent password attempts are bounded and missing config fails closed',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();
  const results=await Promise.all(Array.from({length:12},()=>c.call('/api/auth/login','POST',{email:testEmail,password:'bad-password'})));
  assert.equal(results.filter(r=>r.status===401).length,8);assert.equal(results.filter(r=>r.status===429).length,4);
  f.restart();assert.equal((await f.login(c)).status,429);
  f.env.MSG_ADMIN_RECORD=JSON.stringify({email:'outsider@example.com'});
  assert.equal((await c.call('/api/auth/status')).data.configured,false);
});

test('drafts, publication, private uploads, menu visibility and optimistic writes survive migration',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();await f.enroll(c);const visitor=f.client();
  const body={kind:'project',title:'Hosted portfolio',slug:'hosted-portfolio',category:'UX',blocks:[{id:'intro',type:'text',heading:'Project story',text:'Test content'}]};
  let doc=(await c.call('/api/admin/documents','POST',body)).data.document;
  assert.equal((await visitor.call('/api/site')).data.documents.some(d=>d.id===doc.id),false);
  const invalid=await c.call('/api/admin/upload','POST',{name:'bad.svg',data:Buffer.from('<svg/>').toString('base64')});assert.equal(invalid.status,422);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5+9XcAAAAASUVORK5CYII=','base64');
  const upload=await c.call('/api/admin/upload','POST',{name:'cover.png',data:png.toString('base64')});assert.equal(upload.status,201);const path=upload.data.media.url;
  assert.equal((await visitor.call(path)).status,404);assert.equal((await c.call(path)).status,200);
  doc=(await c.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,cover:path})).data.document;
  const updated=await c.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,summary:'First update'});assert.equal(updated.status,200);
  assert.equal((await c.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,summary:'Stale update'})).status,409);doc=updated.data.document;
  doc=(await c.call(`/api/admin/documents/${doc.id}/publish`,'POST',{version:doc.version})).data.document;
  assert.equal((await visitor.call('/api/site')).data.documents.find(d=>d.id===doc.id).summary,'First update');assert.equal((await visitor.call(path)).status,200);
  assert.equal((await visitor.call('/work/hosted-portfolio')).status,200);
  const concurrent=await Promise.all([c.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,summary:'A'}),c.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,summary:'B'})]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);doc=concurrent.find(r=>r.status===200).data.document;
  doc=(await c.call(`/api/admin/documents/${doc.id}/unpublish`,'POST',{version:doc.version})).data.document;assert.equal((await visitor.call(path)).status,404);
  const page=(await c.call('/api/admin/documents','POST',{...body,kind:'page',title:'New page',slug:'new-page'})).data.document;
  const menus=(await c.call('/api/admin/state')).data.menus;
  const items=[...menus.items,{id:'new-page-menu',label:'New page',kind:'page',target:page.id,visible:true}];
  assert.equal((await c.call('/api/admin/menus','PUT',{version:menus.version,items})).status,200);
  assert.equal((await visitor.call('/api/site')).data.menus.some(m=>m.id==='new-page-menu'),false);
  await c.call(`/api/admin/documents/${page.id}/publish`,'POST',{version:page.version});
  assert.equal((await visitor.call('/api/site')).data.menus.find(m=>m.id==='new-page-menu').href,'/p/new-page');
  f.restart();assert.equal((await visitor.call('/api/site')).data.menus.find(m=>m.id==='new-page-menu').href,'/p/new-page');
});
