import { escapeHTML as e } from '/shared/render.js';
const statusLabels={new:'새 문의',reviewing:'검토 중',replied:'답변 완료'};
export async function mountInquiries(root, api, onChange) {
  let rows=[],next=null,busy=false;
  const date=value=>new Date(value).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'});
  function paint(message=''){
    if(!root.isConnected)return;
    root.innerHTML=`<div class="page-heading"><div><span class="eyebrow">LET’S MAKE IT TASTY</span><h1>프로젝트 문의</h1><p>Contact 문의서로 접수한 이야기입니다. 회신 후 상태를 변경해 주세요.</p></div><button class="button" type="button" data-inquiry-refresh ${busy?'disabled':''}>새로고침 ↻</button></div><p class="inbox-note">문의는 접수일부터 180일 동안 확인할 수 있습니다. 이메일 발송은 사용 중인 메일에서 진행하세요.</p>${message?`<p class="error-message" role="alert">${e(message)}</p>`:''}<div class="inbox-list">${rows.map(row=>`<details class="inbox-item"><summary><span class="badge ${row.status==='new'?'published':'draft'}">${e(statusLabels[row.status])}</span><span class="inbox-subject"><strong>${e(row.project)}</strong><span>${e(row.name)}${row.company?' · '+e(row.company):''} / ${e(row.services.join(' · '))}</span></span><time datetime="${new Date(row.createdAt).toISOString()}">${e(date(row.createdAt))}</time><span aria-hidden="true">＋</span></summary><div class="inbox-body"><dl>${[['접수번호',row.reference],['이름',row.name],['회사·단체',row.company||'—'],['이메일',row.email],['전화번호',row.phone||'—'],['브랜드',row.brand||'—'],['서비스',row.services.join(' · ')],['희망 일정',row.timing],['예상 예산',row.budget],['프로젝트 소개',row.brief],['수집·이용 동의',`${date(row.createdAt)} · 안내 버전 ${row.consentVersion}`],['확인 기한',date(row.expiresAt)]].map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl><div class="inbox-actions"><a class="button primary" href="mailto:${encodeURIComponent(row.email)}?subject=${encodeURIComponent('[MSGSTUDIO] '+row.project)}">이메일로 답변 ↗</a><label class="field">문의 상태<select data-inquiry-status="${e(row.id)}">${Object.entries(statusLabels).map(([value,label])=>`<option value="${value}" ${row.status===value?'selected':''}>${label}</option>`).join('')}</select></label></div></div></details>`).join('')||'<div class="empty-panel"><h3>아직 접수된 문의가 없습니다.</h3><p>새로운 이야기가 도착하면 이곳에서 확인할 수 있어요.</p><a class="button" href="/contact/" target="_blank" rel="noopener">Contact 페이지 보기 ↗</a></div>'}</div>${next?'<button type="button" class="button" data-inquiry-more>이전 문의 더 보기 ↓</button>':''}`;
  }
  async function load(more=false){
    if(busy)return;busy=true;
    try{
      const result=await api('/api/admin/inquiries'+(more&&next?'?before='+encodeURIComponent(next):''));
      if(!root.isConnected)return;
      rows=more?[...rows,...result.inquiries]:result.inquiries;next=result.next;paint();
    }catch(error){paint(error.message);}finally{busy=false;root.querySelector('[data-inquiry-refresh]')?.removeAttribute('disabled');}
  }
  root.addEventListener('click',event=>{
    if(event.target.closest('[data-inquiry-refresh]'))load();
    if(event.target.closest('[data-inquiry-more]'))load(true);
  });
  root.addEventListener('change',async event=>{
    const select=event.target.closest('[data-inquiry-status]');if(!select||busy)return;
    const row=rows.find(item=>item.id===select.dataset.inquiryStatus),previous=row.status;busy=true;select.disabled=true;
    try{await api(`/api/admin/inquiries/${row.id}`,'PUT',{status:select.value});row.status=select.value;const badge=select.closest('details').querySelector('.badge');badge.textContent=statusLabels[row.status];await onChange();}
    catch(error){select.value=previous;const message=document.createElement('p');message.className='error-message';message.setAttribute('role','alert');message.textContent=error.message;select.closest('.inbox-actions').append(message);}
    finally{busy=false;select.disabled=false;}
  });
  paint();await load();
}
