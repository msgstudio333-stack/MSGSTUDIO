import { createHmac, createHash, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv, scryptSync } from 'node:crypto';
import { Buffer } from 'node:buffer';
export const ADMIN_EMAIL='msgstudio333@gmail.com';
export const hash=value=>createHash('sha256').update(value).digest('hex');
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes){let bits=0,value=0,result='';for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){result+=alphabet[(value>>>(bits-5))&31];bits-=5;}}if(bits)result+=alphabet[(value<<(5-bits))&31];return result;}
function decode32(secret){let bits=0,value=0;const result=[];for(const char of secret){const n=alphabet.indexOf(char);if(n<0)throw Error('Invalid OTP secret');value=(value<<5)|n;bits+=5;if(bits>=8){result.push((value>>>(bits-8))&255);bits-=8;}}return Buffer.from(result);}
export function totp(secret,step,digits=6){const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));const mac=createHmac('sha1',decode32(secret)).update(counter).digest();return String((mac.readUInt32BE(mac.at(-1)&15)&0x7fffffff)%(10**digits)).padStart(digits,'0');}
export function verifyTotp(secret,code,lastStep=-1,now=Date.now()){if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;const step=Math.floor(now/30000);for(const n of [step,step-1,step+1])if(n>lastStep&&timingSafeEqual(Buffer.from(totp(secret,n)),Buffer.from(code)))return n;return null;}
export function cloudSecurity(store,env){
  const {one,run,query,db}=store;
  let record;try{record=JSON.parse(env.MSG_ADMIN_RECORD??'null');}catch{}
  const key=Buffer.from(env.MSG_AUTH_KEY??'','base64');
  const allowed=()=>record?.email===ADMIN_EMAIL&&typeof record.name==='string'&&/^[a-f0-9]{128}$/.test(record.hash)&&/^[a-f0-9]{32}$/.test(record.salt)&&key.length===32;
  const admin=()=>allowed()?{name:record.name,email:record.email}:null;
  function password(value){if(!allowed())return false;const derived=scryptSync(value,record.salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});return timingSafeEqual(derived,Buffer.from(record.hash,'hex'));}
  // Sessions issued without OTP must not survive re-enabling the MFA policy.
  const sessionHash=token=>hash(token+record.hash+env.MSG_AUTH_KEY+(env.MSG_REQUIRE_MFA==='false'?':password-only':':mfa'));
  const encrypt=secret=>{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');};
  const decrypt=value=>{const bytes=Buffer.from(value,'base64'),cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(12,28));return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8');};
  const mfa=()=>one('SELECT * FROM admin_mfa WHERE id=1');
  async function event(name,address='unknown'){await db.batch([query('INSERT INTO auth_events(event,created,address) VALUES(?,?,?)',name,Date.now(),address),query('DELETE FROM auth_events WHERE id NOT IN (SELECT id FROM auth_events ORDER BY id DESC LIMIT 1000)')]);}
  async function limited(id){const row=await one('SELECT * FROM auth_limits WHERE key=?',id);return !!(row&&row.count>=8&&row.until>Date.now());}
  async function fail(id){const now=Date.now();return run('INSERT INTO auth_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until>? THEN count+1 ELSE 1 END, until=CASE WHEN until>? THEN until ELSE excluded.until END',id,now+600000,now,now);}
  async function reserve(id){const now=Date.now();return !!(await run('INSERT INTO auth_limits(key,count,until) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END, until=CASE WHEN until<=? THEN excluded.until ELSE until END WHERE count<8 OR until<=?',id,now+600000,now,now,now)).meta.changes;}
  const clear=id=>run('DELETE FROM auth_limits WHERE key=?',id);
  const challenge=token=>allowed()&&token?one('SELECT * FROM auth_challenges WHERE hash=? AND expires>?',hash(token),Date.now()):null;
  async function issueChallenge(){const token=randomBytes(32).toString('hex'),purpose=await mfa()?'verify':'enroll';await db.batch([query('DELETE FROM auth_challenges WHERE expires<?',Date.now()),query('INSERT INTO auth_challenges VALUES(?,?,NULL,?)',hash(token),purpose,Date.now()+300000),query('DELETE FROM auth_challenges WHERE hash NOT IN (SELECT hash FROM auth_challenges ORDER BY expires DESC LIMIT 20)')]);return {token,purpose};}
  async function enrollment(row){if(row.purpose!=='enroll'||await mfa())return null;if(!row.secret){await run('UPDATE auth_challenges SET secret=? WHERE hash=? AND secret IS NULL',encrypt(base32(randomBytes(20))),row.hash);row=await one('SELECT * FROM auth_challenges WHERE hash=?',row.hash);}return row?decrypt(row.secret):null;}
  async function confirm(row,code){
    if(row.purpose!=='enroll'||!row.secret||await mfa())return null;
    const step=verifyTotp(decrypt(row.secret),code);if(step===null)return null;
    const codes=Array.from({length:10},()=>randomBytes(10).toString('hex').match(/.{5}/g).join('-'));
    const result=await run('INSERT INTO admin_mfa(id,secret,last_step,recovery_hashes) VALUES(1,?,?,?) ON CONFLICT(id) DO NOTHING',row.secret,step,JSON.stringify(codes.map(hash)));
    if(!result.meta.changes)return null;
    await db.batch([query('DELETE FROM sessions'),query('DELETE FROM auth_challenges')]);return codes;
  }
  async function verify(row,code){
    const saved=await mfa();if(row.purpose!=='verify'||!saved)return false;
    const step=verifyTotp(decrypt(saved.secret),code,saved.last_step);
    if(step!==null)return !!(await run('UPDATE admin_mfa SET last_step=? WHERE id=1 AND last_step<?',step,step)).meta.changes;
    if(typeof code!=='string'||!/^([a-f0-9]{5}-){3}[a-f0-9]{5}$/.test(code))return false;
    const codes=JSON.parse(saved.recovery_hashes),candidate=hash(code),found=codes.findIndex(item=>timingSafeEqual(Buffer.from(item),Buffer.from(candidate)));
    if(found<0)return false;codes.splice(found,1);
    const result=await run('UPDATE admin_mfa SET recovery_hashes=? WHERE id=1 AND recovery_hashes=?',JSON.stringify(codes),saved.recovery_hashes);
    if(result.meta.changes){await run('DELETE FROM sessions');await event('recovery_code_used');}return !!result.meta.changes;
  }
  return {allowed,admin,password,sessionHash,mfa,event,limited,fail,reserve,clear,challenge,issueChallenge,enrollment,confirm,verify};
}
