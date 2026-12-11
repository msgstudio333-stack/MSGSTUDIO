import { randomUUID } from 'node:crypto';
import { hash } from './security.mjs';
import { inquiryEmail, inquiryMailer } from './inquiry-mail.mjs';

const inquiryError = (status, message) => Object.assign(new Error(message), { status });
const inquiryServices = ['BX', 'UX', 'Web', 'CIP', 'Video', 'Package', '상담 필요'];
const inquiryBudgets = ['300만 원 미만', '300–500만 원', '500–1,000만 원', '1,000–3,000만 원', '3,000만 원 이상', '협의 필요'];
const inquiryTimings = ['1개월 이내', '1–3개월', '3개월 이후', '일정 협의'];
export function validateInquiry(input) {
  const text = (key, min, max) => {
    if (typeof input[key] !== 'string') throw inquiryError(422, '입력한 문의 내용을 확인해 주세요.');
    const value = input[key].trim();
    if (value.length < min || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw inquiryError(422, '입력한 문의 내용의 길이와 형식을 확인해 주세요.');
    return value;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw inquiryError(422, '문의 내용을 확인해 주세요.');
  if (!Array.isArray(input.services) || !input.services.length || input.services.length > 7 || new Set(input.services).size !== input.services.length || input.services.some(item => !inquiryServices.includes(item))) throw inquiryError(422, '필요한 서비스를 선택해 주세요.');
  if (!inquiryBudgets.includes(input.budget) || !inquiryTimings.includes(input.timing)) throw inquiryError(422, '일정과 예산을 선택해 주세요.');
  if (input.consent !== true || input.consentVersion !== '2026-11') throw inquiryError(422, '문의 접수를 위한 개인정보 수집·이용에 동의해 주세요.');
  const value = { services: [...input.services].sort(), project: text('project', 2, 120), brand: text('brand', 0, 120), brief: text('brief', 10, 5000), budget: input.budget, timing: input.timing, name: text('name', 1, 80), company: text('company', 0, 120), email: text('email', 3, 254).toLowerCase(), phone: text('phone', 0, 40), consent: true, consentVersion: '2026-11' };
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.email) || /[\r\n]/.test(value.email) || (value.phone && !/^[0-9+() .-]{6,40}$/.test(value.phone))) throw inquiryError(422, '회신받을 이메일 또는 전화번호를 확인해 주세요.');
  return value;
}

export function inquiryStore(store, env = {}) {
  const mailer=inquiryMailer(store,env);
  const retention = 180 * 86400000;
  const purge = async () => { await store.run('DELETE FROM inquiries WHERE expires<=?', Date.now()); await store.run("DELETE FROM settings WHERE key LIKE 'inquiry-mail:%' AND json_extract(data,'$.expiresAt')<=?",Date.now()); };
  const map = row => ({ id: row.id, reference: row.reference, ...JSON.parse(row.data), status: row.status, createdAt: row.created, expiresAt: row.expires, notification: mailer.summary(row.mail_data ? JSON.parse(row.mail_data) : null) });
  async function submit(input, request, env, security) {
    if (typeof input.submissionId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.submissionId) || (input.website !== undefined && input.website !== '')) throw inquiryError(422, '문의 양식을 다시 확인해 주세요.');
    const value = validateInquiry(input), data = JSON.stringify(value);
    await purge();
    const prior = await store.one('SELECT * FROM inquiries WHERE id=?', input.submissionId);
    if (prior) {
      if (prior.data !== data) throw inquiryError(409, '이미 접수된 문의입니다. 새 문의를 작성해 주세요.');
      return { status: 200, receipt: { reference: prior.reference } };
    }
    const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
    const limitKey = 'inquiry:' + hash(address + env.MSG_AUTH_KEY);
    if (!await security.reserve(limitKey)) throw inquiryError(429, '문의 요청이 많습니다. 10분 후 다시 시도해 주세요.');
    await store.run("DELETE FROM auth_limits WHERE key LIKE 'inquiry:%' AND until<=?", Date.now());
    const created = Date.now(), reference = `MSG-${new Date(created).toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const result = await store.run("INSERT INTO inquiries(id,reference,data,status,created,expires) VALUES(?,?,?,'new',?,?) ON CONFLICT(id) DO NOTHING", input.submissionId, reference, data, created, created + retention);
    if (!result.meta.changes) {
      const saved = await store.one('SELECT * FROM inquiries WHERE id=?', input.submissionId);
      if (saved?.data !== data) throw inquiryError(409, '이미 접수된 문의입니다. 새 문의를 작성해 주세요.');
      return { status: 200, receipt: { reference: saved.reference } };
    }
    // A notification failure must never turn an already-stored inquiry into an error.
    try { await mailer.deliver(input.submissionId); } catch { /* Saved inquiries remain available to the admin. */ }
    return { status: 201, receipt: { reference } };
  }
  async function list(before) {
    await purge();
    if (before !== null && !/^\d{1,16}:[a-f0-9-]{36}$/.test(before)) throw inquiryError(422, '목록 주소를 확인해 주세요.');
    const [stamp, id] = before === null ? [Number.MAX_SAFE_INTEGER, '~'] : before.split(':');
    const cursor = Number(stamp);
    if (!Number.isSafeInteger(cursor) || cursor < 0) throw inquiryError(422, '목록 주소를 확인해 주세요.');
    const rows = await store.all("SELECT inquiries.*,mail.data AS mail_data FROM inquiries LEFT JOIN settings mail ON mail.key='inquiry-mail:'||inquiries.id WHERE (created<? OR (created=? AND id<?)) AND expires>? ORDER BY created DESC,id DESC LIMIT 51", cursor, cursor, id, Date.now());
    return { inquiries: rows.slice(0, 50).map(map), email: {configured:mailer.configured,recipient:mailer.recipient}, next: rows.length > 50 ? `${rows[49].created}:${rows[49].id}` : null };
  }
  async function counts() {
    return await store.one("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status='new' THEN 1 ELSE 0 END),0) AS unread FROM inquiries WHERE expires>?", Date.now());
  }
  async function update(id, status) {
    if (!['new', 'reviewing', 'replied'].includes(status)) throw inquiryError(422, '문의 상태를 확인해 주세요.');
    const result = await store.run('UPDATE inquiries SET status=? WHERE id=? AND expires>?', status, id, Date.now());
    if (!result.meta.changes) throw inquiryError(404, '문의를 찾을 수 없습니다.');
    return { ok: true };
  }
  async function emailPreview(id) {
    const row=await store.one('SELECT * FROM inquiries WHERE id=? AND expires>?',id,Date.now());
    if(!row)throw inquiryError(404,'문의를 찾을 수 없습니다.');
    return {...inquiryEmail(map(row),env.MSG_PUBLIC_ORIGIN),recipient:mailer.recipient};
  }
  return { submit, list, counts, update, emailPreview, sendEmail: mailer.deliver };
}
