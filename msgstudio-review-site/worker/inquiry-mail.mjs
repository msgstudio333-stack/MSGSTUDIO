const inquiryMailRecipient = 'msgstudio333@gmail.com';
const mailEscape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function inquiryEmail(row, origin) {
  const date = new Date(row.createdAt).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'});
  const link = `${new URL(origin).origin}/admin/#inquiries`;
  const fields = [['접수번호',row.reference],['접수일시',date],['프로젝트',row.project],['브랜드',row.brand || '—'],['서비스',row.services.join(' · ')],['예상 예산',row.budget],['희망 일정',row.timing],['담당자',row.name],['회사·단체',row.company || '—'],['이메일',row.email],['전화번호',row.phone || '—'],['프로젝트 소개',row.brief]];
  const subject = `[MSGSTUDIO 견적문의] ${row.project.replace(/[\r\n]/g,' ')} · ${row.reference}`;
  const text = `MSGSTUDIO / PROJECT INQUIRY\n\n${fields.map(([label,value])=>`${label}: ${value}`).join('\n\n')}\n\n관리자에서 확인: ${link}\n문의는 접수 후 180일 동안 관리자에서 확인할 수 있습니다.`;
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MSGSTUDIO 견적문의</title></head><body style="margin:0;background:#f6f6f2;color:#20211e;font-family:Arial,'Apple SD Gothic Neo',sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#fff;border:1px solid #e4e5de"><tr><td style="padding:32px;border-top:8px solid #ff7314"><p style="margin:0;color:#ff7314;font-size:22px;font-weight:900">MSGSTUDIO<span style="color:#d90088">.</span></p><p style="font-size:12px;letter-spacing:2px;margin:24px 0 8px">LET’S MAKE IT TASTY</p><h1 style="font-size:28px;line-height:1.3;margin:0 0 12px">새로운 프로젝트 문의</h1><p style="color:#666;font-size:14px;line-height:1.7">함께 만들 이야기가 도착했습니다.<br>프로젝트와 연락처를 아래에서 확인해 주세요.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed">${fields.map(([label,value])=>`<tr><td width="95" valign="top" style="border-bottom:1px solid #e4e5de;padding:15px 12px 15px 0;font-size:13px;color:#666">${mailEscape(label)}</td><td style="border-bottom:1px solid #e4e5de;padding:15px 0;font-size:14px;line-height:1.7;overflow-wrap:anywhere;word-break:break-word">${mailEscape(value).replace(/\n/g,'<br>')}</td></tr>`).join('')}</table><p style="margin:28px 0"><a href="${mailEscape(link)}" style="display:inline-block;background:#ff7314;color:#20211e;padding:16px 22px;font-size:14px;font-weight:bold;text-decoration:none">관리자에서 문의 확인 ↗</a></p><p style="font-size:12px;color:#666;line-height:1.7">MSGSTUDIO INTERNAL / PROJECT INQUIRY<br>문의는 접수 후 180일 동안 관리자에서 확인할 수 있습니다.</p></td></tr></table></td></tr></table></body></html>`;
  return {subject,html,text,reply_to:row.email};
}
export function inquiryMailer(store, env, transport = fetch) {
  const key = id => 'inquiry-mail:' + id;
  const configured = !!env.MSG_RESEND_API_KEY && /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(env.MSG_MAIL_FROM ?? '');
  const info = row => row ? JSON.parse(row.data) : null;
  const summary = record => {
    let status=record?.status ?? (configured?'pending':'not_configured');
    if(status!=='accepted' && record?.firstAt && Date.now()-record.firstAt>=23*3600000)status='uncertain';
    else if(status==='sending' && Date.now()-record.updatedAt>=60000)status='failed';
    return {status,attempts:record?.attempts??0,updatedAt:record?.updatedAt??null,canSend:configured && !['accepted','sending','uncertain'].includes(status) && (!record?.updatedAt || Date.now()-record.updatedAt>=60000)};
  };
  async function deliver(id) {
    const inquiry = await store.one('SELECT * FROM inquiries WHERE id=? AND expires>?',id,Date.now());
    if(!inquiry)throw Object.assign(new Error('문의를 찾을 수 없습니다.'),{status:404});
    if(!configured)return {status:'not_configured',canSend:false,attempts:0,updatedAt:null};
    const now=Date.now();
    let saved=await store.one('SELECT data FROM settings WHERE key=?',key(id)),record=info(saved);
    if(record?.status==='accepted')return summary(record);
    if(record?.status==='sending' && now-record.updatedAt<60000)return summary(record);
    // The provider deduplicates for 24h. Never blindly retry an ambiguous send after that window.
    if(record?.firstAt && now-record.firstAt>=23*3600000)return {...summary(record),status:'uncertain',canSend:false};
    if(record?.updatedAt && now-record.updatedAt<60000)return summary(record);
    const row={...JSON.parse(inquiry.data),reference:inquiry.reference,createdAt:inquiry.created};
    const payload=record?.payload ?? {from:`MSGSTUDIO <${env.MSG_MAIL_FROM}>`,to:[inquiryMailRecipient],...inquiryEmail(row,env.MSG_PUBLIC_ORIGIN)};
    const claimed={status:'sending',payload,attempts:(record?.attempts??0)+1,firstAt:record?.firstAt??now,updatedAt:now,expiresAt:inquiry.expires};
    const encoded=JSON.stringify(claimed);
    const claim=saved?await store.run('UPDATE settings SET data=?,version=version+1 WHERE key=? AND data=?',encoded,key(id),saved.data):await store.run('INSERT INTO settings(key,data) VALUES(?,?) ON CONFLICT(key) DO NOTHING',key(id),encoded);
    if(!claim.meta.changes)return summary(info(await store.one('SELECT data FROM settings WHERE key=?',key(id))));
    try {
      const response=await transport('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.MSG_RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`msgstudio-inquiry/${id}`},body:JSON.stringify(payload),signal:AbortSignal.timeout(5000)});
      const result=await response.json().catch(()=>null);
      claimed.status=response.ok&&typeof result?.id==='string'?'accepted':'failed';
    } catch {claimed.status='failed';}
    claimed.updatedAt=Date.now();
    await store.run('UPDATE settings SET data=?,version=version+1 WHERE key=? AND data=?',JSON.stringify(claimed),key(id),encoded);
    return summary(claimed);
  }
  return {configured,summary,deliver,recipient:inquiryMailRecipient};
}
