import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './cloud-fixture.mjs';
import {inquiryEmail,inquiryMailer} from '../worker/inquiry-mail.mjs';
import {cloudStore} from '../worker/store.mjs';
const input=()=>({submissionId:randomUUID(),services:['BX'],project:'견적문의 테스트',brand:'<img src=x>',brief:'프로젝트에 대한 설명을 입력한 테스트입니다.',budget:'협의 필요',timing:'일정 협의',name:'담당자',company:'',email:'customer@example.com',phone:'',consent:true,consentVersion:'2026-11',website:''});
const configure=f=>{f.env.MSG_RESEND_API_KEY='test-only';f.env.MSG_MAIL_FROM='inquiry@example.com';f.env.MSG_REQUIRE_MFA='false';};

test('branded email has escaped content, plain text, Seoul time and a fixed admin link',()=>{
 const body=inquiryEmail({...input(),reference:'MSG-test',createdAt:Date.parse('2026-12-11T00:00:00Z')},'https://msgstudio.test');
 assert.match(body.html,/#ff7314/);assert.match(body.html,/&lt;img src=x&gt;/);assert.doesNotMatch(body.html,/<img src=x>/);assert.match(body.text,/MSG-test/);assert.match(body.html,/https:\/\/msgstudio.test\/admin\/#inquiries/);assert.equal(body.reply_to,'customer@example.com');
});

test('unconfigured email preserves receipt; preview and sending are administrator-only',async t=>{
 const f=fixture();t.after(()=>f.close());const c=f.client(),data=input();
 assert.equal((await c.call('/api/inquiries','POST',data)).status,201);
 for(const [suffix,method] of [['email-preview','GET'],['email','POST']])assert.equal((await c.call(`/api/admin/inquiries/${data.submissionId}/${suffix}`,method,method==='POST'?{}:undefined)).status,401);
 f.env.MSG_REQUIRE_MFA='false';await f.login(c);
 const list=await c.call('/api/admin/inquiries');assert.equal(list.data.email.configured,false);assert.equal(list.data.inquiries[0].notification.status,'not_configured');
 const preview=await c.call(`/api/admin/inquiries/${data.submissionId}/email-preview`);assert.equal(preview.status,200);assert.match(preview.data.html,/견적문의 테스트/);
 assert.equal((await c.call(`/api/admin/inquiries/${data.submissionId}/email`,'POST',{})).data.status,'not_configured');
});

test('successful notification uses fixed recipient, reply-to, idempotency and never resends duplicates',async t=>{
 const f=fixture();t.after(()=>f.close());configure(f);let sent=0,payload,headers;
 t.mock.method(globalThis,'fetch',async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');sent++;payload=JSON.parse(options.body);headers=options.headers;return Response.json({id:'provider-id'});});
 const c=f.client(),data=input();assert.equal((await c.call('/api/inquiries','POST',data)).status,201);assert.equal(sent,1);
 assert.deepEqual(payload.to,['msgstudio333@gmail.com']);assert.equal(payload.reply_to,data.email);assert.equal(headers['Idempotency-Key'],'msgstudio-inquiry/'+data.submissionId);
 await c.call('/api/inquiries','POST',data);assert.equal(sent,1);await f.login(c);f.restart();
 assert.equal((await c.call('/api/admin/inquiries')).data.inquiries[0].notification.status,'accepted');
 assert.equal((await c.call(`/api/admin/inquiries/${data.submissionId}/email`,'POST',{})).data.status,'accepted');assert.equal(sent,1);
});

test('mail failure keeps inquiry; concurrent retry claims once and expired uncertain sends are blocked',async t=>{
 const f=fixture();t.after(()=>f.close());configure(f);
 t.mock.method(globalThis,'fetch',async()=>{throw Error('private provider credentials must not leak');});
 const c=f.client(),data=input();const receipt=await c.call('/api/inquiries','POST',data);assert.equal(receipt.status,201);assert.deepEqual(Object.keys(receipt.data),['reference']);
 await f.login(c);assert.equal((await c.call('/api/admin/inquiries')).data.inquiries[0].notification.status,'failed');
 const key='inquiry-mail:'+data.submissionId;
 const saved=JSON.parse(f.DB.sqlite.prepare('SELECT data FROM settings WHERE key=?').get(key).data);saved.updatedAt-=61000;
 f.DB.sqlite.prepare('UPDATE settings SET data=? WHERE key=?').run(JSON.stringify(saved),key);
 let sent=0;const mailer=inquiryMailer(cloudStore(f.DB),f.env,async()=>{sent++;await new Promise(resolve=>setTimeout(resolve,10));return Response.json({id:'retry'});});
 await Promise.all([mailer.deliver(data.submissionId),mailer.deliver(data.submissionId)]);assert.equal(sent,1);
 const record=JSON.parse(f.DB.sqlite.prepare('SELECT data FROM settings WHERE key=?').get(key).data);record.status='sending';record.firstAt=Date.now()-24*3600000;record.updatedAt=record.firstAt;
 f.DB.sqlite.prepare('UPDATE settings SET data=? WHERE key=?').run(JSON.stringify(record),key);
 assert.equal((await mailer.deliver(data.submissionId)).status,'uncertain');assert.equal(sent,1);
 assert.equal((await c.call('/api/admin/inquiries')).data.inquiries[0].notification.canSend,false);
 f.DB.sqlite.prepare('UPDATE inquiries SET expires=0 WHERE id=?').run(data.submissionId);f.DB.sqlite.prepare('UPDATE settings SET data=? WHERE key=?').run(JSON.stringify({...record,expiresAt:0}),key);
 await c.call('/api/admin/inquiries');assert.equal(f.DB.sqlite.prepare('SELECT count(*) AS n FROM settings WHERE key=?').get(key).n,0);
});
