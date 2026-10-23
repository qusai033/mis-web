const escape = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function signInView(result) {
  if (result.isSignedIn) return 'account';
  const step = result.nextStep?.signInStep;
  if (step === 'CONFIRM_SIGN_UP') return 'confirm';
  if (step === 'RESET_PASSWORD') return 'reset';
  if (['CONFIRM_SIGN_IN_WITH_SMS_CODE', 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE', 'CONFIRM_SIGN_IN_WITH_TOTP_CODE'].includes(step)) return 'mfa';
  if (step === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') {
    if (result.nextStep.missingAttributes?.length) throw new Error('Your account requires additional profile attributes. Contact the project administrator.');
    return 'newPassword';
  }
  throw new Error('This account requires an additional sign-in method that this page does not support yet. Contact the project administrator.');
}

export function createAccountController(api) {
  let view = 'login', username = '', user = null, busy = false, message = '', root;
  let checked = false;
  const titles = {login:'Welcome back',signup:'Create an account',confirm:'Confirm your email',reset:'Reset your password',resetConfirm:'Choose a new password',mfa:'Verify your sign-in',newPassword:'Choose a new password',account:'Your account'};
  const buttons = {login:'Sign in',signup:'Create account',confirm:'Confirm account',reset:'Send reset code',resetConfirm:'Save password',mfa:'Verify code',newPassword:'Save password'};
  function notify() { document.dispatchEvent(new CustomEvent('accountchange', { detail: { signedIn: Boolean(user) } })); }
  async function refresh() {
    // fetchAuthSession refreshes expired tokens; getCurrentUser alone can be cached.
    const session = await api.fetchAuthSession();
    user = session.tokens?.accessToken ? await api.getCurrentUser() : null;
    notify();
  }
  function field(name,label,type='text',autocomplete='off',value='') {
    return `<label class="account-field">${label}<input name="${name}" type="${type}" autocomplete="${autocomplete}" value="${escape(value)}" required ${name==='code'?'inputmode="numeric"':''}></label>`;
  }
  function render(focus=false) {
    if (!root?.isConnected) return;
    const current = user ? 'account' : view;
    let inputs = '';
    if (['login','signup','confirm','reset','resetConfirm'].includes(current)) inputs += field('username', current==='signup'?'Email (used to sign in)':'Username or email',current==='signup'?'email':'text','username',username);
    if (['login','signup','resetConfirm','newPassword'].includes(current)) inputs += field('password',current==='resetConfirm'||current==='newPassword'?'New password':'Password','password',current==='login'?'current-password':'new-password');
    if (['confirm','resetConfirm','mfa'].includes(current)) inputs += field('code','Verification code','text','one-time-code');
    root.innerHTML = `<h2 tabindex="-1">${titles[current]}</h2><p>Account access uses Amazon Cognito. Device data and controls remain simulated while the API is being connected.</p>
      <p class="account-message" role="status" aria-live="polite">${escape(message)}</p>
      ${user ? `<p>Signed in as <strong>${escape(user.signInDetails?.loginId || user.username)}</strong>.</p><button class="button button-primary" data-action="logout" ${busy?'disabled':''}>Sign out</button>` : `<form><fieldset ${busy?'disabled':''}>${inputs}<button class="button button-primary" type="submit">${busy?'Please wait…':buttons[current]}</button></fieldset></form>
      <div class="account-actions">${current==='login'?'<button data-view="signup">Create account</button><button data-view="reset">Forgot password?</button><button data-view="confirm">Confirm an account</button>':'<button data-view="login">Back to sign in</button>'}${current==='confirm'?'<button data-action="resend">Resend code</button>':''}</div>`}
      <a class="account-demo" href="#/dashboard">Explore the demo dashboard ↗</a>`;
    root.querySelectorAll('button').forEach(b => { b.disabled = busy; });
    root.querySelector('form')?.addEventListener('submit', submit);
    root.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
      username = root.querySelector('[name="username"]')?.value.trim() || username;
      view = b.dataset.view; message = ''; render(true);
    }));
    root.querySelector('[data-action="logout"]')?.addEventListener('click', () => run(async () => {
      await api.signOut(); user = null; view = 'login'; username = ''; message = 'You have signed out.'; notify();
    }));
    root.querySelector('[data-action="resend"]')?.addEventListener('click', () => {
      username = root.querySelector('[name="username"]').value.trim();
      run(async () => { await api.resendSignUpCode({ username }); message = 'Confirmation code requested. Check your email.'; });
    });
    if (focus) root.querySelector('h2')?.focus();
  }
  async function run(fn) {
    if (busy) return;
    busy = true; message = ''; render();
    try { await fn(); }
    catch (e) {
      message = e.name === 'NotAuthorizedException' || e.name === 'UserNotFoundException'
        ? 'Unable to sign in. Check your details or reset your password.'
        : e.name === 'NetworkError' ? 'Connection failed. Check your network and try again.'
        : (e.message || 'The request failed. Please try again.');
    } finally { busy = false; render(true); }
  }
  async function finishSignIn(result) {
    view = signInView(result);
    if (view === 'account') { view = 'login'; await refresh(); if (!user) throw new Error('No valid session was returned. Please sign in again.'); view = 'account'; message = 'Signed in. Live device access is still pending.'; }
    else if (view === 'confirm') message = 'Confirm your account using the code sent to your email, or request a new code.';
    else if (view === 'reset') message = 'A password reset is required. Request a reset code below.';
    else message = 'Complete the additional verification below.';
  }
  function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    username = values.get('username')?.trim() || username;
    const password = values.get('password'), code = values.get('code')?.trim();
    const action = view;
    return run(async () => {
      if (action === 'login') await finishSignIn(await api.signIn({ username, password, options: { authFlowType: 'USER_SRP_AUTH' } }));
      else if (action === 'signup') {
        const result = await api.signUp({ username, password, options: { userAttributes: { email: username } } });
        view = result.isSignUpComplete ? 'login' : 'confirm';
        message = result.isSignUpComplete ? 'Account created. Sign in to continue.' : 'Check your email for the confirmation code.';
      } else if (action === 'confirm') {
        const result = await api.confirmSignUp({ username, confirmationCode: code });
        if (!result.isSignUpComplete) throw new Error('Account confirmation requires another step. Contact the project administrator.');
        view = 'login'; message = 'Account confirmed. You can sign in now.';
      } else if (action === 'reset') {
        const result = await api.resetPassword({ username });
        view = result.nextStep.resetPasswordStep === 'DONE' ? 'login' : 'resetConfirm';
        message = 'If your account is eligible, check your verified email or phone for a reset code.';
      } else if (action === 'resetConfirm') {
        await api.confirmResetPassword({ username, confirmationCode: code, newPassword: password });
        view = 'login'; message = 'Password reset. Sign in with your new password.';
      } else if (action === 'mfa' || action === 'newPassword') await finishSignIn(await api.confirmSignIn({ challengeResponse: action === 'mfa' ? code : password }));
    });
  }
  return {
    async mount(element) {
      root = element; render();
      if (!checked && !busy) {
        checked = true;
        await run(async () => { await refresh(); });
      }
    },
    async checkSession() {
      if (busy) return;
      const wasSignedIn = Boolean(user);
      try { await refresh(); } catch { user = null; notify(); }
      if (!user && view === 'account') { view = 'login'; message = 'Please sign in to continue.'; }
      if (wasSignedIn !== Boolean(user)) render();
    },
  };
}
