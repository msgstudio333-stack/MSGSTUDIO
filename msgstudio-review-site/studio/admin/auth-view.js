import { escapeHTML as e } from '../shared/render.js';

export function authView(auth,{message='',secret='',recoveryCodes=[]}={}) {
  const stage=auth.stage??'login';
  let title='다시 오신 것을 환영해요.',description='관리자 계정으로 로그인해 주세요.',form='';
  const otp=`<label class="field">인증 앱의 6자리 번호<input name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" required minlength="6" maxlength="6" autocomplete="one-time-code" placeholder="000000"></label>`;
  if(stage==='login'){
    if(!auth.configured){title='관리자 접속이 잠겨 있어요.';description='계정 정보를 복원한 뒤 다시 접속해 주세요.';}
    else form=`<form id="auth-form" class="auth-form"><label class="field">이메일<input name="email" type="email" required maxlength="254" autocomplete="username" placeholder="관리자 이메일"></label><label class="field">비밀번호<input name="password" type="password" required maxlength="128" autocomplete="current-password" placeholder="비밀번호를 입력해 주세요"></label><button class="button primary" type="submit" data-busy>Login</button></form>`;
  }else if(stage==='enroll'){
    title='2단계 인증을 설정해요.';description='인증 앱에 MSGSTUDIO 계정을 추가한 뒤, 표시되는 번호를 입력해 주세요.';
    form=`<ol class="auth-steps"><li>사용 중인 인증 앱에서 ‘설정 키 직접 입력’을 선택하세요.</li><li>계정 이름은 MSGSTUDIO, 종류는 시간 기반으로 선택하세요.</li><li>아래 설정 키를 입력하세요. 6자리 · 30초 · SHA1 방식입니다.</li></ol><label class="field">설정 키<input class="otp-secret" value="${e(secret)}" readonly aria-label="OTP 설정 키" spellcheck="false" autocomplete="off"></label><p class="auth-warning">설정 키는 비밀번호처럼 보관하고 다른 사람에게 공유하지 마세요.</p><form id="mfa-enroll-form" class="auth-form">${otp}<button class="button primary" type="submit" data-busy>인증하고 설정 완료 ↗</button></form>`;
  }else if(stage==='verify'){
    title='한 번 더 확인할게요.';description='인증 앱에 표시되는 번호를 입력해 주세요.';
    form=`<form id="mfa-verify-form" class="auth-form">${otp}<button class="button primary" type="submit" data-busy>스튜디오 로그인 ↗</button></form><details class="auth-recovery"><summary>인증 앱을 사용할 수 없나요?</summary><p>보관한 복구 코드 하나를 입력하세요. 각 코드는 한 번만 사용할 수 있습니다.</p><form id="mfa-recovery-form" class="auth-form"><label class="field">복구 코드<input name="code" required maxlength="23" autocomplete="off" spellcheck="false" placeholder="xxxxx-xxxxx-xxxxx-xxxxx"></label><button class="button" data-busy>복구 코드로 로그인</button></form></details>`;
  }else if(stage==='recovery'){
    title='복구 코드를 보관해 주세요.';description='인증 앱을 잃어버렸을 때 필요합니다. 이 화면을 떠나면 다시 표시되지 않습니다.';
    form=`<ul class="recovery-codes" aria-label="일회용 복구 코드">${recoveryCodes.map(code=>`<li><code>${e(code)}</code></li>`).join('')}</ul><p class="auth-warning">암호 관리자나 안전한 별도 장소에 저장해 주세요. 각 코드는 한 번만 사용할 수 있으며, 로그인 비밀번호도 함께 필요합니다.</p><form id="recovery-saved-form" class="auth-form"><label class="checkbox-label"><input type="checkbox" name="saved" required>복구 코드를 안전한 곳에 보관했습니다.</label><button class="button primary" data-busy>스튜디오로 이동 ↗</button></form>`;
  }
  return `<main class="auth-screen"><section class="auth-brand-panel"><a class="auth-wordmark" href="/">MSGSTUDIO<small>TASTY EVERYTHING</small></a><h2 class="auth-title">Tasty things<br>start <span>here.</span></h2><div class="auth-brand-bottom"><p>당신의 감각으로 채워가는 공간.<br>DESIGN. CONTENT. GOODS.</p><span class="auth-asterisk" aria-hidden="true">✳</span></div></section><section class="auth-form-panel"><div class="auth-form-wrap"><span class="eyebrow">MSGSTUDIO / STUDIO ACCESS</span><h1>${e(title)}</h1><p class="auth-description">${e(description)}</p>${message?`<p class="error-message" role="alert">${e(message)}</p>`:''}${form}<p class="auth-footnote">승인된 관리자 전용 공간입니다.<br>일반 회원가입은 제공하지 않습니다.</p>${['enroll','verify'].includes(stage)?'<button class="auth-back" data-action="cancel-auth">로그인부터 다시 시작</button><br>':''}<a class="auth-back" href="/">웹사이트로 돌아가기 ↗</a></div></section></main>`;
}
