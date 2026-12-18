import { escapeHTML as e } from '../shared/render.js';
const statusLabels={new:'새 문의',reviewing:'검토 중',replied:'답변 완료'};
const emailLabels={not_configured:'메일 연결 필요',pending:'발송 대기',sending:'발송 요청 중',accepted:'발송 요청 완료',failed:'발송 확인 필요',uncertain:'발송 이력 확인 필요'};
export async function mountInquiries(root, api, onChange) {
  let rows=[],next=null,busy=false,filter='all',search='',email={configured:false},selected=null,opener=null;
  const date=value=>new Date(value).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'});
  const badge=row=>`<span class="inquiry-status inquiry-status-${e(row.status)}">${e(statusLabels[row.status]??row.status)}</span>`;
  const notification=row=>row.notification??{status:'not_configured',canSend:false};
  root.innerHTML=`<div class="page-heading"><div><span class="eyebrow">LET’S MAKE IT TASTY</span><h1>프로젝트 문의</h1><p>함께 만들 이야기를 확인하고, 다음 대화를 준비하세요.</p></div><button class="button" type="button" data-inquiry-refresh>새로고침 ↻</button></div><div class="inquiry-mail-note" data-mail-note></div><div class="inquiry-tools"><div class="inquiry-filters" role="group" aria-label="문의 상태 필터">${[['all','전체'],...Object.entries(statusLabels)].map(([value,label])=>`<button type="button" data-filter="${value}" aria-pressed="${value==='all'}">${label}</button>`).join('')}</div><label class="inquiry-search">문의 검색<input type="search" data-inquiry-search placeholder="프로젝트 · 회사 · 담당자" /></label></div><p class="inbox-note">문의는 접수일부터 180일 동안 보관됩니다. 필터와 검색은 현재 불러온 문의에 적용됩니다.</p><p class="inquiry-feedback" role="status" aria-live="polite" data-feedback></p><div class="inquiry-table-heading" aria-hidden="true"><span>상태</span><span>프로젝트 / 담당자</span><span>접수일</span><span></span></div><div class="inbox-list" data-inquiry-list></div><button type="button" class="button" data-inquiry-more hidden>이전 문의 더 보기 ↓</button><dialog class="inquiry-dialog" aria-labelledby="inquiry-dialog-title"><div class="dialog-header"><span class="eyebrow">MSGSTUDIO / PROJECT INQUIRY</span><button type="button" class="dialog-close" data-inquiry-close aria-label="문의 상세 닫기" autofocus>×</button></div><div data-inquiry-detail></div></dialog>`;
  const dialog=root.querySelector('.inquiry-dialog');
  const feedback=(message,error=false)=>{const node=root.querySelector('[data-feedback]');if(node){node.textContent=message;node.classList.toggle('is-error',error);}};
  function paint(){
    if(!root.isConnected)return;
    const query=search.trim().toLocaleLowerCase();
    const visible=rows.filter(row=>(filter==='all'||row.status===filter)&&(!query||[row.project,row.name,row.company,row.reference].join(' ').toLocaleLowerCase().includes(query)));
    root.querySelector('[data-mail-note]').innerHTML=email.configured?'<strong>이메일 알림 연결됨</strong><span>새 문의는 MSGSTUDIO 내부 양식으로 관리자 메일에 발송 요청됩니다. 수신 여부는 메일함에서 확인해 주세요.</span>':'<strong>문의는 저장되고 있습니다.</strong><span>이메일 발송 서비스 연결 전입니다. 아래 목록과 상세 모달에서 문의를 확인할 수 있으며, 메일 양식을 미리 볼 수 있습니다.</span>';
    root.querySelector('[data-inquiry-list]').innerHTML=visible.map(row=>`<button type="button" class="inquiry-row" data-inquiry-open="${e(row.id)}" aria-haspopup="dialog" aria-label="${e(row.project)} 문의 상세 보기">${badge(row)}<span class="inbox-subject"><strong>${e(row.project)}</strong><span>${e(row.company||row.name)}${row.company?' · '+e(row.name):''} / ${e(row.services.join(' · '))}</span><small>${e(row.reference)} · ${e(emailLabels[notification(row).status]??'발송 확인 필요')}</small></span><time datetime="${new Date(row.createdAt).toISOString()}">${e(date(row.createdAt))}</time><span class="inquiry-row-arrow" aria-hidden="true">↗</span></button>`).join('')||`<div class="empty-panel"><h3>${rows.length?'조건에 맞는 문의가 없습니다.':'아직 접수된 문의가 없습니다.'}</h3><p>${rows.length?'다른 검색어 또는 상태를 선택해 주세요.':'새로운 이야기가 도착하면 이곳에서 확인할 수 있어요.'}</p></div>`;
    const more=root.querySelector('[data-inquiry-more]');more.hidden=!next;more.disabled=busy;
    root.querySelector('[data-inquiry-refresh]').disabled=busy;
    for(const button of root.querySelectorAll('[data-filter]'))button.setAttribute('aria-pressed',String(button.dataset.filter===filter));
  }
  function detail(row){
    const fields=[['이름',row.name],['회사·단체',row.company||'—'],['이메일',row.email],['전화번호',row.phone||'—'],['브랜드',row.brand||'—'],['서비스',row.services.join(' · ')],['희망 일정',row.timing],['예상 예산',row.budget],['프로젝트 소개',row.brief],['수집·이용 동의',`${date(row.createdAt)} · 안내 버전 ${row.consentVersion}`],['보관 기한',date(row.expiresAt)]];
    root.querySelector('[data-inquiry-detail]').innerHTML=`<div class="inquiry-detail-heading">${badge(row)}<h2 id="inquiry-dialog-title">${e(row.project)}</h2><p>${e(row.reference)} · ${e(date(row.createdAt))}</p></div><div class="inquiry-dialog-body"><dl class="inquiry-fields">${fields.map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl><div class="inquiry-delivery"><span>관리자 이메일 알림</span><strong data-mail-status>${e(emailLabels[notification(row).status]??'발송 확인 필요')}</strong><small>수신: ${e(email.recipient||'관리자 메일')} · 발송 요청 완료는 받은편지함 도착을 보장하지 않습니다.</small><div><button type="button" class="button" data-email-preview>메일 양식 보기</button><button type="button" class="button" data-email-send ${notification(row).canSend?'':'disabled'}>알림 발송 요청</button></div><p role="status" aria-live="polite" data-inquiry-message></p></div><div class="inquiry-email-preview" data-email-preview-panel hidden><h3>MSGSTUDIO 메일 양식</h3><iframe title="MSGSTUDIO 견적문의 이메일 미리보기" sandbox="" referrerpolicy="no-referrer"></iframe></div></div><div class="inquiry-dialog-actions"><label class="field">문의 상태<select data-inquiry-status="${e(row.id)}">${Object.entries(statusLabels).map(([value,label])=>`<option value="${value}" ${row.status===value?'selected':''}>${label}</option>`).join('')}</select></label><a class="button primary" href="mailto:${encodeURIComponent(row.email)}?subject=${encodeURIComponent('[MSGSTUDIO] '+row.project)}">이메일로 답변 ↗</a></div>`;
  }
  async function load(more=false){
    if(busy)return;busy=true;paint();feedback('문의를 불러오는 중입니다.');
    try{const result=await api('/api/admin/inquiries'+(more&&next?'?before='+encodeURIComponent(next):''));if(!root.isConnected)return;rows=more?[...rows,...result.inquiries]:result.inquiries;next=result.next;email=result.email??email;feedback(`${rows.length}개의 문의를 불러왔습니다.`);}
    catch(error){feedback(error.message,true);}finally{busy=false;paint();}
  }
  const message=text=>{const node=root.querySelector('[data-inquiry-message]');if(node)node.textContent=text;};
  function restoreFocus(){ const id=opener?.dataset.inquiryOpen; (id ? root.querySelector(`[data-inquiry-open="${id}"]`) : null)?.focus(); }
  function close(){dialog.close();selected=null;restoreFocus();}
  dialog.addEventListener('close',()=>{selected=null;restoreFocus();});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const box=dialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)close();}});
  root.addEventListener('input',event=>{if(event.target.matches('[data-inquiry-search]')){search=event.target.value;paint();}});
  root.addEventListener('click',async event=>{
    const target=event.target.closest('button');if(!target)return;
    if(target.hasAttribute('data-inquiry-close')){close();return;}
    if(target.hasAttribute('data-filter')){filter=target.dataset.filter;paint();return;}
    if(target.hasAttribute('data-inquiry-refresh')){await load();return;}
    if(target.hasAttribute('data-inquiry-more')){await load(true);return;}
    if(target.hasAttribute('data-inquiry-open')){selected=rows.find(row=>row.id===target.dataset.inquiryOpen);if(selected){opener=target;detail(selected);dialog.showModal();}return;}
    if(!selected||busy)return;
    const row=selected;
    if(target.hasAttribute('data-email-preview')){
      target.disabled=true;message('메일 양식을 불러오는 중입니다.');
      try{const preview=await api(`/api/admin/inquiries/${row.id}/email-preview`);if(selected!==row||!root.isConnected)return;const panel=root.querySelector('[data-email-preview-panel]');panel.hidden=false;panel.querySelector('iframe').srcdoc=preview.html;message('미리보기입니다. 실제 메일은 발송하지 않았습니다.');}
      catch(error){message(error.message);}finally{target.disabled=false;}
    }
    if(target.hasAttribute('data-email-send')){
      busy=true;target.disabled=true;message('메일 발송을 요청하고 있습니다.');
      try{row.notification=await api(`/api/admin/inquiries/${row.id}/email`,'POST',{});if(selected===row&&root.isConnected){root.querySelector('[data-mail-status]').textContent=emailLabels[row.notification.status];message(row.notification.status==='accepted'?'발송 서비스가 요청을 접수했습니다. 메일함에서 수신 여부를 확인해 주세요.':'발송되지 않았거나 확인이 필요합니다. 잠시 후 새로고침하여 다시 확인해 주세요.');}}
      catch(error){message(error.message);}finally{busy=false;paint();target.disabled=true;}
    }
  });
  root.addEventListener('change',async event=>{
    const select=event.target.closest('[data-inquiry-status]');if(!select||busy||!selected)return;
    const row=selected,previous=row.status,value=select.value;busy=true;select.disabled=true;
    try{await api(`/api/admin/inquiries/${row.id}`,'PUT',{status:value});row.status=value;paint();if(selected===row){root.querySelector('.inquiry-detail-heading .inquiry-status').outerHTML=badge(row);message('문의 상태를 저장했습니다.');}await onChange();}
    catch(error){select.value=previous;message(error.message);}finally{busy=false;select.disabled=false;paint();}
  });
  await load();
}
