import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './cloud-fixture.mjs';
import worker from '../dist/server/index.js';

test('GitHub Pages can read only the public CMS feeds without credentials', async t=>{
  const f=fixture();
  t.after(()=>f.close());
  const origin='https://msgstudio333-stack.github.io';
  const get=(path,from=origin,method='GET')=>worker.fetch(new Request('https://msgstudio.test'+path,{method,headers:{Origin:from}}),f.env);
  for(const path of ['/api/site','/api/news?q=studio','/api/news/example']){
    const response=await get(path);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);
    assert.equal(response.headers.get('Access-Control-Allow-Credentials'),null);
    if(path!='/api/news/example') assert.equal(response.status,200);
  }
  for(const response of [await get('/api/site','https://example.com'),await get('/api/admin/state'),await get('/api/auth/status'),await get('/api/inquiries',origin,'POST'),await get('/api/site',origin,'POST')]){
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),null);
  }
});
test('nested hosted routes use root assets and one wheel script',async t=>{
  const f=fixture();t.after(()=>f.close());
  for(const path of ['/about/','/contact/','/contact/inquiry/','/content/','/goods/','/news/']){
    const response=await worker.fetch(new Request('https://msgstudio.test'+path),f.env);
    const html=await response.text();
    assert.match(html,/src="\/menu.js"/);
    assert.doesNotMatch(html,/msgstudio-review-site\/studio/);
    assert.equal(html.split('wheel-scroll.js').length,2);
  }
});
