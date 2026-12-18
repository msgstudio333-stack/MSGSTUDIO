import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './cloud-fixture.mjs';
import {readFileSync} from 'node:fs';

test('GitHub editor requires a live session, keeps the login local and never forwards credentials',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';
  const c=f.client(),base='https://msgstudio333-stack.github.io/MSGSTUDIO/';
  const upstream=t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'omit');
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
  assert.equal((await c.call(root+'admin/app.js')).status,503);
  await c.call('/api/auth/logout','POST',{});
  assert.equal((await c.call(root+'admin/app.js')).status,401);
});
