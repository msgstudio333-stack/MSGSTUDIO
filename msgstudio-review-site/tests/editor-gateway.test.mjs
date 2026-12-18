import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './cloud-fixture.mjs';
import {readFileSync} from 'node:fs';

test('GitHub editor requires a live session, keeps the login local and never forwards credentials',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';
  const c=f.client(),base='https://msgstudio333-stack.github.io/MSGSTUDIO/';
  const upstream=t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.redirect,'manual');
    assert.equal(init.credentials,undefined);
    assert.equal(init.headers,undefined);
    assert.ok(url.startsWith(base)&&!url.includes('?'));
    const file=url.slice(base.length).replace('msgstudio-review-site/','');
    const type=file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html';
    return new Response(readFileSync(new URL('../'+(file==='news.css'?'site/':'')+file,import.meta.url)),{headers:{'Content-Type':type,'Set-Cookie':'unsafe=1'}});
  });
  const root='/admin/ui/';
  assert.equal((await c.call(root)).headers.get('location'),'/admin/');
  assert.equal((await c.call(root+'admin/app.js')).status,401);
  assert.equal((await c.call('/admin/')).status,200);
  await f.login(c);assert.equal(upstream.mock.callCount(),0);
  const page=await c.call(root+'?ignored=yes');
  assert.equal(page.status,200);assert.equal(page.headers.get('set-cookie'),null);
  assert.match(page.text,/src="\/admin\/ui\/admin\/app.js"/);
  const queue=new Set([...page.text.matchAll(/(?:src|href)="(\/admin\/ui\/[^"]+)"/g)].map(m=>m[1]));
  for(const path of queue){
    const r=await c.call(path);
    assert.equal(r.status,200,path);assert.equal(r.headers.get('x-msgstudio-ui'),'github-pages');
    assert.equal(r.headers.get('access-control-allow-origin'),null);
    for(const [,name] of r.text.matchAll(/from '([^']+)'/g)){
      const dep=new URL(name,f.env.MSG_PUBLIC_ORIGIN+path).pathname;
      assert.ok(dep.startsWith(root),dep);queue.add(dep);
    }
  }
  assert.ok(queue.size>=13);
  assert.equal((await c.call(root+'worker/app.mjs')).status,404);
  upstream.mock.mockImplementation(async()=>new Response('bad',{headers:{'content-type':'text/html'}}));
  const warn=t.mock.method(console,'warn',()=>{});
  const script=await c.call(root+'admin/app.js');
  assert.equal(script.status,200);
  assert.equal(script.text,(await c.call('/admin/app.js')).text);
  assert.equal(script.headers.get('x-msgstudio-ui'),'embedded');
  assert.equal(warn.mock.calls[0].arguments[1].stage,'mime');
  await c.call('/api/auth/logout','POST',{});
  assert.equal((await c.call(root+'admin/app.js')).status,401);
});

test('editor fallback handles redirects, upstream errors, timeout and invalid HTML without leaking request data',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';
  const c=f.client(),root='/admin/ui/';
  const warn=t.mock.method(console,'warn',()=>{});
  const upstream=t.mock.method(globalThis,'fetch',async()=>{throw Error('private');});
  assert.equal((await c.call(root+'?source=embedded')).status,302);
  await f.login(c);
  const html=(await c.call('/admin/')).text;
  assert.equal((await c.call(root+'?source=embedded')).text,html);
  assert.equal(upstream.mock.callCount(),0);
  for(const [stage,status,handler] of [
    ['request',0,async()=>{throw Error('private');}],
    ['timeout',0,async()=>{throw new DOMException('private','TimeoutError');}],
    ['status',302,async()=>Response.redirect('https://example.org/')],
    ['status',503,async()=>new Response(null,{status:503})],
    ['body',200,async()=>new Response('',{headers:{'content-type':'text/html'}})],
    ['markup',200,async()=>new Response('private',{headers:{'content-type':'text/html'}})]
  ]){
    upstream.mock.mockImplementation(handler);
    const result=await c.call(root+'?ignored=private');
    assert.equal(result.status,200);
    assert.equal(result.headers.get('x-msgstudio-ui'),'embedded');
    assert.equal(result.headers.get('location'),null);
    assert.equal(result.text,html);
    assert.deepEqual(warn.mock.calls.at(-1).arguments,['editor_asset_fallback',{file:'admin/index.html',stage,status}]);
  }
  assert.equal(upstream.mock.callCount(),6);
  await c.call('/api/auth/logout','POST',{});
  assert.equal((await c.call(root+'?source=embedded')).status,302);
  assert.equal((await c.call('/api/admin/state')).status,401);
});
