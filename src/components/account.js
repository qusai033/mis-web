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
  let checked = false, firstName = '', lastName = '';
  const eye = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const titles = {login:'Welcome back',signup:'Create an account',confirm:'Confirm your email',reset:'Reset your password',resetConfirm:'Choose a new password',mfa:'Verify your sign-in',newPassword:'Choose a new password',account:'Your account'};
  const buttons = {login:'Sign in',signup:'Create account',confirm:'Confirm account',reset:'Send reset code',resetConfirm:'Save password',mfa:'Verify code',newPassword:'Save password'};
  const identity = profile => profile?.userId ?? profile?.username ?? null;
  function setUser(profile) {
    const identityChanged = identity(user) !== identity(profile);
    user = profile;
    document.dispatchEvent(new CustomEvent('accountchange', { detail: { signedIn: Boolean(user), identityChanged } }));
    return identityChanged;
  }
  async function refresh() {
    // fetchAuthSession refreshes expired tokens; getCurrentUser alone can be cached.
    const session = await api.fetchAuthSession();
    return setUser(session.tokens?.accessToken ? await api.getCurrentUser() : null);
  }
  function field(name,label,type='text',autocomplete='off',value='') {
    const id = `account-${name}`;
    const input = `<input id="${id}" name="${name}" type="${type}" autocomplete="${autocomplete}" value="${escape(value)}" required ${name==='code'?'inputmode="numeric"':''}>`;
    return `<div class="account-field"><label for="${id}">${label}</label>${type==='password' ? `<div class="password-input">${input}<button type="button" class="password-toggle" data-password="${name}" aria-controls="${id}" aria-label="Show ${label.toLowerCase()}" aria-pressed="false">${eye}<span>Show</span></button></div>` : input}</div>`;
  }
  function render(focus=false) {
    if (!root?.isConnected) return;
    const current = user ? 'account' : view;
    let inputs = '';
    if (current === 'signup') inputs += `<div class="account-name-row">${field('firstName','First name','text','given-name',firstName)}${field('lastName','Last name','text','family-name',lastName)}</div>`;
    if (['login','signup','confirm','reset','resetConfirm'].includes(current)) inputs += field('username', current==='signup'?'Email (used to sign in)':'Username or email',current==='signup'?'email':'text','username',username);
    if (['login','signup','resetConfirm','newPassword'].includes(current)) inputs += field('password',current==='resetConfirm'||current==='newPassword'?'New password':'Password','password',current==='login'?'current-password':'new-password');
    if (['signup','resetConfirm','newPassword'].includes(current)) inputs += '<p class="password-guidance" id="password-guidance">Include a symbol such as !, @, or #. Use a long, unique password with uppercase and lowercase letters and numbers. Additional account password rules may apply.</p>' + field('confirmPassword','Confirm password','password','new-password');
    if (['confirm','resetConfirm','mfa'].includes(current)) inputs += field('code','Verification code','text','one-time-code');
    root.innerHTML = `<h2 tabindex="-1">${titles[current]}</h2><p>Account access uses Amazon Cognito. Your assigned device readings are available on the dashboard.</p>
      <p class="account-message" role="status" aria-live="polite">${escape(message)}</p>
      ${user ? `<p>Signed in as <strong>${escape(user.signInDetails?.loginId || user.username)}</strong>.</p><a class="button button-primary" href="#/dashboard">Open dashboard ↗</a><button class="button button-subtle" data-action="logout" ${busy?'disabled':''}>Sign out</button>` : `<form><fieldset ${busy?'disabled':''}>${inputs}<button class="button button-primary" type="submit">${busy?'Please wait…':buttons[current]}</button></fieldset></form>
      <div class="account-actions">${current==='login'?'<button data-view="signup">Create account</button><button data-view="reset">Forgot password?</button><button data-view="confirm">Confirm an account</button>':'<button data-view="login">Back to sign in</button>'}${current==='confirm'?'<button data-action="resend">Resend code</button>':''}</div>`}
      <a class="account-demo" href="#/dashboard">Open your dashboard ↗</a>`;
    root.querySelectorAll('button').forEach(b => { b.disabled = busy; });
    root.querySelector('form')?.addEventListener('submit', submit);
    if (root.querySelector('#password-guidance')) root.querySelector('[name="password"]').setAttribute('aria-describedby','password-guidance');
    root.querySelectorAll('[data-password]').forEach(button => button.addEventListener('click', () => {
      const input = root.querySelector(`[name="${button.dataset.password}"]`);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(show));
      const label = button.dataset.password === 'confirmPassword' ? 'confirm password' : 'password';
      button.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${label}`);
      button.querySelector('span').textContent = show ? 'Hide' : 'Show';
    }));
    root.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
      username = root.querySelector('[name="username"]')?.value.trim() || username;
      view = b.dataset.view; message = ''; render(true);
    }));
    root.querySelector('[data-action="logout"]')?.addEventListener('click', () => run(async () => {
      await api.signOut(); view = 'login'; username = ''; firstName = ''; lastName = ''; message = 'You have signed out.'; setUser(null);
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
    if (view === 'account') { view = 'login'; await refresh(); if (!user) throw new Error('No valid session was returned. Please sign in again.'); view = 'account'; message = 'Signed in. Open the dashboard to view your assigned devices.'; }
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
    firstName = values.get('firstName')?.trim() ?? firstName;
    lastName = values.get('lastName')?.trim() ?? lastName;
    // Validate in place so users can correct a typo without losing their input.
    let invalidField, validationMessage;
    if (action === 'signup' && (!firstName || !lastName)) {
      invalidField = !firstName ? 'firstName' : 'lastName'; validationMessage = 'Enter your first and last name.';
    } else if (['signup','resetConfirm','newPassword'].includes(action) && password !== values.get('confirmPassword')) {
      invalidField = 'confirmPassword'; validationMessage = 'Passwords do not match. Please enter the same password in both fields.';
    } else if (['signup','resetConfirm','newPassword'].includes(action) && !/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password || '')) {
      invalidField = 'password'; validationMessage = 'Include at least one symbol, such as !, @, or #.';
    }
    root.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
    if (validationMessage) {
      message = validationMessage;
      const status = root.querySelector('.account-message'); status.textContent = message; status.id = 'account-validation';
      const input = root.querySelector(`[name="${invalidField}"]`);
      input.setAttribute('aria-invalid','true'); input.setAttribute('aria-describedby','account-validation'); input.focus();
      return;
    }
    return run(async () => {
      if (action === 'login') await finishSignIn(await api.signIn({ username, password, options: { authFlowType: 'USER_SRP_AUTH' } }));
      else if (action === 'signup') {
        const result = await api.signUp({ username, password, options: { userAttributes: { email: username, given_name: firstName, family_name: lastName } } });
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
      let changed;
      try { changed = await refresh(); } catch { changed = setUser(null); }
      if (!user && view === 'account') { view = 'login'; message = 'Please sign in to continue.'; }
      if (changed) render();
    },
  };
}

