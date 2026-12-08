(() => {
  'use strict';
  const form = document.querySelector('#inquiry-form');
  if (!form) return;
  const steps = [...form.querySelectorAll('[data-inquiry-step]')];
  const links = [...document.querySelectorAll('[data-step-link]')];
  const previous = form.querySelector('[data-inquiry-prev]'), next = form.querySelector('[data-inquiry-next]'), submit = form.querySelector('[data-inquiry-submit]');
  const progress = document.querySelector('.inquiry-progress'), error = form.querySelector('#inquiry-error');
  const success = document.querySelector('[data-inquiry-success]');
  let index = 0, furthest = 0, busy = false, touched = false, complete = false;
  const submissionId = crypto.randomUUID();
  function values() {
    const data = new FormData(form);
    return { submissionId, services: data.getAll('services'), project: String(data.get('project') ?? '').trim(), brand: String(data.get('brand') ?? '').trim(), brief: String(data.get('brief') ?? '').trim(), timing: data.get('timing'), budget: data.get('budget'), name: String(data.get('name') ?? '').trim(), company: String(data.get('company') ?? '').trim(), email: String(data.get('email') ?? '').trim(), phone: String(data.get('phone') ?? '').trim(), consent: data.get('consent') === 'on', consentVersion: '2026-11', website: String(data.get('website') ?? '') };
  }
  function showError(message) { error.textContent = message; error.hidden = !message; }
  function review() {
    const data = values(), list = document.querySelector('[data-inquiry-review]');
    list.replaceChildren();
    for (const [label, value] of [['서비스', data.services.join(' · ')], ['프로젝트', data.project], ['브랜드', data.brand || '—'], ['소개', data.brief], ['일정', data.timing], ['예산', data.budget], ['이름', data.name], ['회사·단체', data.company || '—'], ['이메일', data.email], ['전화번호', data.phone || '—']]) {
      const row = document.createElement('div'), key = document.createElement('dt'), text = document.createElement('dd');
      key.textContent = label; text.textContent = value; row.append(key, text); list.append(row);
    }
  }
  function goTo(step, focus = true) {
    index = step; furthest = Math.max(furthest, step);
    steps.forEach((node, i) => node.hidden = i !== step);
    links.forEach((node, i) => { node.disabled = i > furthest; if (i === step) node.setAttribute('aria-current', 'step'); else node.removeAttribute('aria-current'); });
    previous.disabled = step === 0; next.hidden = step === 4; submit.hidden = step !== 4;
    document.querySelector('[data-step-count]').textContent = `${String(step + 1).padStart(2, '0')} / 05`;
    progress.setAttribute('aria-valuenow', String(step + 1));
    progress.firstElementChild.style.width = `${(step + 1) * 20}%`;
    if (step === 4) review();
    showError('');
    if (focus) {
      const legend = steps[step].querySelector('legend');
      legend.tabIndex = -1; legend.focus({ preventScroll: true });
      document.querySelector('.inquiry-workspace').scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }
  function valid(step) {
    if (step === 0 && !values().services.length) { showError('필요한 서비스를 하나 이상 선택해 주세요.'); steps[0].querySelector('input').focus(); return false; }
    for (const input of steps[step].querySelectorAll('input, textarea, select')) {
      input.setCustomValidity('');
      if (input.required && input.type !== 'checkbox' && input.type !== 'radio' && !input.value.trim()) input.setCustomValidity('내용을 입력해 주세요.');
      if (input.name === 'brief' && input.value.trim().length < 10) input.setCustomValidity('프로젝트 소개를 10자 이상 작성해 주세요.');
      if (!input.checkValidity()) { showError('표시된 항목을 확인해 주세요.'); input.reportValidity(); return false; }
    }
    return true;
  }
  form.addEventListener('input', event => {
    touched = true; event.target.setCustomValidity?.(''); showError('');
    if (event.target.name === 'brief') document.querySelector('[data-brief-count]').textContent = `${event.target.value.length.toLocaleString()} / 5,000`;
  });
  next.addEventListener('click', () => { if (!busy && valid(index)) goTo(index + 1); });
  previous.addEventListener('click', () => { if (!busy && index) goTo(index - 1); });
  links.forEach((button, step) => button.addEventListener('click', () => { if (!busy && step <= furthest) goTo(step); }));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || complete) return;
    if (index !== 4) { if (valid(index)) goTo(index + 1); return; }
    for (let step = 0; step < steps.length; step++) {
      // Reveal a step before native validation can focus any invalid input.
      goTo(step, false);
      if (!valid(step)) { goTo(step); valid(step); return; }
    }
    goTo(4, false);
    const payload = values(); busy = true;
    steps.forEach(node => node.disabled = true); links.forEach(node => node.disabled = true);
    form.querySelectorAll('button').forEach(node => node.disabled = true);
    submit.textContent = '접수 중…'; form.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('/api/inquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MSGSTUDIO': 'studio' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '문의 접수를 완료하지 못했습니다. 다시 시도해 주세요.');
      if (typeof result.reference !== 'string') throw new Error('접수 결과를 확인하지 못했습니다. 같은 내용으로 다시 시도해 주세요.');
      complete = true; form.hidden = true; success.hidden = false;
      document.querySelector('[data-inquiry-reference]').textContent = result.reference;
      success.focus({ preventScroll: true }); success.scrollIntoView({ block: 'start', behavior: 'instant' });
    } catch (exception) {
      showError(exception.name === 'TimeoutError' || exception.name === 'TypeError' ? '연결을 확인해 주세요. 작성한 내용은 유지되어 있으니 다시 접수해 주세요.' : exception.message);
      error.scrollIntoView({ block: 'center', behavior: 'instant' });
    } finally {
      busy = false; form.removeAttribute('aria-busy');
      steps.forEach(node => node.disabled = false);
      links.forEach((node, step) => node.disabled = complete || step > furthest);
      form.querySelectorAll('button').forEach(node => node.disabled = false);
      previous.disabled = index === 0;
      submit.textContent = '문의 접수하기 ↗';
    }
  });
  window.addEventListener('beforeunload', event => { if (touched && !complete) { event.preventDefault(); event.returnValue = ''; } });
  goTo(0, false);
})();
