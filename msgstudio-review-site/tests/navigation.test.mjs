import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {fixture} from './cloud-fixture.mjs';
import {publicNavigation,renderNavigation} from '../worker/navigation.mjs';

const labels=html=>[...html.match(/<nav class="menu-nav"[^>]*>([\s\S]*?)<\/nav>/)[1].matchAll(/class="menu-label">([^<]*)/g)].map(m=>m[1]);

test('saved menu renames, additions, order and visibility reach all public pages and version polling',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';
  const owner=f.client();await f.login(owner);
  const visitor=f.client(),before=(await visitor.call('/api/site-version')).data;
  const current=(await owner.call('/api/admin/state')).data.menus;
  const items=[
    {id:'contact',label:'문의하기',kind:'section',target:'contact',visible:true},
    {id:'design',label:'디자인 <새 이름>',kind:'page',target:'tasty-design',visible:true},
    {id:'new-link',label:'새 외부 메뉴',kind:'external',target:'https://example.com/?a=1&b=2',visible:true},
    {id:'hidden',label:'숨긴 메뉴',kind:'section',target:'goods',visible:false},
    {id:'design-copy',label:'디자인 두 번째',kind:'section',target:'design',visible:true}
  ];
  const saved=await owner.call('/api/admin/menus','PUT',{version:current.version,items});assert.equal(saved.status,200);
  const api=(await visitor.call('/api/site')).data;
  assert.deepEqual(api.menus.map(m=>m.label),['문의하기','디자인 <새 이름>','새 외부 메뉴','디자인 두 번째']);
  const next=(await visitor.call('/api/site-version')).data;
  assert.equal(next.revision,before.revision,'menu changes do not rewrite the HTML/CSS publication');
  assert.equal(next.menuVersion,saved.data.menus.version);assert.notEqual(next.menuVersion,before.menuVersion);
  for(const route of ['/','/index.html','/about/','/content/','/goods/','/news/','/contact/','/contact/inquiry/']){
    const page=await visitor.call(route);assert.equal(page.status,200);
    assert.deepEqual(labels(page.text),['문의하기','디자인 &lt;새 이름&gt;','새 외부 메뉴','디자인 두 번째'],route);
    assert.ok(page.text.includes('href="/p/tasty-design"'));
    assert.ok(page.text.includes('href="https://example.com/?a=1&amp;b=2"'));
    assert.ok(page.text.includes('submenu-design-cms-1'));
    assert.ok(page.text.includes('submenu-design-cms-3'));
    assert.ok(page.text.includes('data-menu-version="'+next.menuVersion+'"'));
    const ids=[...page.text.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(ids.length,new Set(ids).size,'cloned submenus must have unique IDs');
  }
  f.restart();assert.deepEqual(labels((await visitor.call('/')).text),['문의하기','디자인 &lt;새 이름&gt;','새 외부 메뉴','디자인 두 번째']);
  const empty=await owner.call('/api/admin/menus','PUT',{version:saved.data.menus.version,items:[]});
  assert.equal(empty.status,200);assert.deepEqual(labels((await visitor.call('/')).text),[]);
});

test('unpublished page links stay hidden; unsafe links and label markup cannot become executable HTML',async()=>{
  const data=await publicNavigation({
    publicDocuments:async()=>[{id:'published',kind:'page',slug:'published',blocks:[]}],
    menus:async()=>({version:7,items:[
      {id:'draft',label:'Draft',kind:'page',target:'unpublished',visible:true},
      {id:'public',label:'Public',kind:'page',target:'published',visible:true}
    ]})
  });
  assert.equal(data.menus.length,1);assert.equal(data.menus[0].href,'/p/published');
  const html='<nav class="menu-nav"></nav>';
  const result=renderNavigation(html,[{label:'<img src=x onerror=alert(1)>',href:'/about/'},{label:'Bad',href:'javascript:alert(1)'}]);
  assert.ok(result.includes('&lt;img'));assert.ok(!result.includes('<img'));assert.ok(!result.includes('javascript:'));
});

test('an already open visitor reloads when the saved menu version changes',async()=>{
  let reloads=0;const timers=[],events={};
  const context={
    document:{currentScript:{dataset:{siteRevision:'base',menuVersion:'1'}},hidden:false,addEventListener:(name,fn)=>events[name]=fn,querySelectorAll:()=>[]},
    location:{protocol:'https:',reload:()=>reloads++},
    fetch:async()=>({ok:true,json:async()=>({revision:'base',menuVersion:2,changedPaths:[]})}),
    AbortSignal:{timeout:()=>undefined},
    setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout:()=>{},URL,Promise
  };
  vm.runInNewContext(await readFile(new URL('../../site-sync.js',import.meta.url),'utf8'),context);
  await timers.shift()();assert.equal(reloads,1);
});
