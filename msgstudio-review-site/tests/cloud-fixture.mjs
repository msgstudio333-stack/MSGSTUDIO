import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
import { createHandler } from '../worker/app.mjs';
import { totp } from '../worker/security.mjs';
export const testPassword='Local-test-only!2026';
export const testEmail='msgstudio333@gmail.com';
export function sqliteBinding(filename=':memory:'){
  const sqlite=new DatabaseSync(filename);
  const directory=new URL('../drizzle/',import.meta.url);
  for(const name of readdirSync(directory).filter(name=>name.endsWith('.sql')).sort())sqlite.exec(readFileSync(new URL(name,directory),'utf8'));
  function prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){return sqlite.prepare(sql).get(...args)??null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},execute(){const value=sqlite.prepare(sql).run(...args);return {meta:{changes:Number(value.changes),last_row_id:Number(value.lastInsertRowid)}};},async run(){return this.execute();}};}
  return {prepare,async batch(statements){sqlite.exec('BEGIN');try{const results=statements.map(statement=>statement.execute());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}},sqlite};
}
export function memoryBucket(){const values=new Map();return {values,async put(key,body,options){const bytes=new Uint8Array(await new Response(body).arrayBuffer());values.set(key,{bytes,...options});return {size:bytes.length};},async get(key,options){const value=values.get(key);if(!value)return null;const range=options?.range,bytes=range?value.bytes.slice(range.offset,range.offset+range.length):value.bytes;return {body:bytes,size:value.bytes.length,httpMetadata:value.httpMetadata,async arrayBuffer(){return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);}};},async delete(key){values.delete(key);}};}
export function fixture(assetOverrides){
  const DB=sqliteBinding(),BUCKET=memoryBucket(),salt=randomBytes(16).toString('hex');
  const env={DB,BUCKET,MSG_PUBLIC_ORIGIN:'https://msgstudio.test',MSG_AUTH_KEY:randomBytes(32).toString('base64'),MSG_ADMIN_RECORD:JSON.stringify({name:'Test administrator',email:testEmail,salt,hash:scryptSync(testPassword,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex')})};
  const assets=assetOverrides??JSON.parse(readFileSync(new URL('../.generated/assets.json',import.meta.url),'utf8'));
  let handler=createHandler(assets);
  function client(){const jar=new Map();return {jar,async call(path,method='GET',body,options={}){
    const headers=new Headers({'CF-Connecting-IP':'192.0.2.1'});if(jar.size)headers.set('Cookie',[...jar].map(([key,value])=>`${key}=${value}`).join('; '));
    if(!['GET','HEAD'].includes(method)){headers.set('Origin',env.MSG_PUBLIC_ORIGIN);headers.set('X-MSGSTUDIO','studio');headers.set('Content-Type','application/json');}
    for(const [key,value] of Object.entries(options.headers??{})){if(value===null)headers.delete(key);else headers.set(key,value);}
    if(options.raw&&!headers.has('content-length'))headers.set('content-length',String(options.raw.byteLength));
    const request=new Request((options.origin??env.MSG_PUBLIC_ORIGIN)+path,{method,headers,...(options.raw?{body:options.raw}:body===undefined?{}:{body:JSON.stringify(body)})});
    const response=await handler.fetch(request,env);
    for(const cookie of response.headers.getSetCookie()){const [pair]=cookie.split(';'),at=pair.indexOf('='),key=pair.slice(0,at),value=pair.slice(at+1);if(value)jar.set(key,value);else jar.delete(key);}
    const bytes=Buffer.from(await response.arrayBuffer()),text=bytes.toString();let data;try{data=JSON.parse(text);}catch{}
    return {status:response.status,headers:response.headers,text,data,bytes};
  }};}
  async function login(client){return client.call('/api/auth/login','POST',{email:testEmail,password:testPassword});}
  async function enroll(client){await login(client);const enrollment=await client.call('/api/auth/mfa/enroll','POST',{});const confirmation=await client.call('/api/auth/mfa/confirm','POST',{code:totp(enrollment.data.secret,Math.floor(Date.now()/30000))});return {secret:enrollment.data.secret,codes:confirmation.data.recoveryCodes,response:confirmation};}
  return {env,DB,BUCKET,client,login,enroll,restart(){handler=createHandler(assets);},close(){DB.sqlite.close();}};
}
