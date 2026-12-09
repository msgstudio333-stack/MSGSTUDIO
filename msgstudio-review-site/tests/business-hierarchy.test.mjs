import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './cloud-fixture.mjs';
import {validateMenus} from '../worker/model.mjs';

test('Business hierarchy exposes exactly the requested headings and destinations on every public route',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();
  const data=(await c.call('/api/site')).data;
  assert.deepEqual(data.menus.map(m=>m.label),['About','Business','Contact','Hiring','News']);
  const business=data.menus[1];
  assert.equal(business.kind,'group');
  assert.deepEqual(business.children.map(m=>[m.label,m.href]),[
    ['Desing Consulting','/#design'],['Content Creating','/content/'],['small branding','/goods/']
  ]);
  for(const path of ['/','/about/','/contact/','/content/','/goods/','/news/']){
    const result=await c.call(path);assert.equal(result.status,200);
    const nav=result.text.match(/<nav class="menu-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
    assert.deepEqual([...nav.matchAll(/class="menu-label">([^<]*)/g)].map(m=>m[1]),['About','Business','Contact','Hiring','News']);
    assert.match(nav,/<button[^>]*data-menu-disclosure/);
    for(const child of business.children)assert.ok(nav.includes('href="'+child.href+'">'+child.label+'</a>'));
  }
  const hiring=data.menus.find(item=>item.id==='hiring');
  assert.equal(hiring.kind,'external');assert.equal(hiring.newTab,true);
  assert.equal(hiring.href,'https://app.notion.com/p/msgstudio/Hiring-431687e1441f80099c59ef39e5a1fddc?source=copy_link');
  const home=(await c.call('/')).text;
  assert.match(home,/<a[^>]*href="https:\/\/app\.notion\.com[^"]*"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.equal((await c.call('/hiring/')).status,404);
});

test('legacy menus transition once, retain their previous data and preserve later admin child edits across restart',async t=>{
  const f=fixture();t.after(()=>f.close());f.env.MSG_REQUIRE_MFA='false';const c=f.client();
  await c.call('/api/site');
  const legacy=[{id:'old',label:'Previous menu',kind:'section',target:'about',visible:true}];
  f.DB.sqlite.prepare("UPDATE settings SET data=?,version=7 WHERE key='menus'").run(JSON.stringify(legacy));
  f.DB.sqlite.exec("DELETE FROM settings WHERE key IN ('business-menu-v1','menus-before-business-v1')");
  f.restart();
  assert.deepEqual((await c.call('/api/site')).data.menus.map(m=>m.label),['About','Business','Contact','Hiring','News']);
  assert.deepEqual(JSON.parse(f.DB.sqlite.prepare("SELECT data FROM settings WHERE key='menus-before-business-v1'").get().data),legacy);
  await f.login(c);
  const saved=(await c.call('/api/admin/state')).data.menus;
  assert.equal(saved.version,8);
  const children=saved.items.find(m=>m.id==='business').children;
  children[0].label='브랜드 컨설팅';children.reverse();
  children.push({id:'new-child',label:'새 서비스',kind:'section',target:'contact',visible:true});
  const result=await c.call('/api/admin/menus','PUT',{version:saved.version,items:saved.items});assert.equal(result.status,200);
  f.restart();
  const after=(await c.call('/api/site')).data.menus.find(m=>m.id==='business');
  assert.deepEqual(after.children.map(m=>m.label),['small branding','Content Creating','브랜드 컨설팅','새 서비스']);
});

test('nested menu validation rejects duplicate IDs, unsafe child URLs and unsupported extra depths',()=>{
  const group={id:'business',label:'Business',kind:'group',target:'',visible:true,children:[]};
  assert.throws(()=>validateMenus([{...group,children:[{id:'child',label:'Bad',kind:'external',target:'javascript:alert(1)'}]}],[]));
  assert.throws(()=>validateMenus([{...group,children:[{...group,id:'nested'}]}],[]));
  assert.throws(()=>validateMenus([{...group,children:[{id:'business',label:'Duplicate',kind:'section',target:'about'}]}],[]));
  assert.equal(validateMenus([group],[])[0].kind,'group');
});
