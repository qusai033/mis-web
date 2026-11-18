// Run with JSDOM_PATH pointing to an installed jsdom module (see docs/AUTH_SETUP.md).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createAccountController } from '../src/components/account.js';
const require = createRequire(import.meta.url);
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const dom = new JSDOM('<section id="root"></section>', {url:'https://example.test'});
for (const key of ['document','CustomEvent','FormData']) globalThis[key] = dom.window[key];
const calls=[];
const sessionChanges=[];
document.addEventListener('accountchange',e=>sessionChanges.push(e.detail));
let signedIn=false;
let userId='fixture-owner';
const api={
 fetchAuthSession: async()=>({tokens:signedIn?{accessToken:'mock'}:undefined}),
 getCurrentUser:async()=>({userId,username:'<script>unsafe</script>'}),
 signUp:async x=>{calls.push(['signup',x]);return {isSignUpComplete:false};},
 confirmSignUp:async x=>{calls.push(['confirm',x]);return {isSignUpComplete:true};},
 signIn:async x=>{calls.push(['signin',x]);signedIn=true;return {isSignedIn:true};},
 signOut:async()=>{signedIn=false;},
 resetPassword:async()=>({nextStep:{resetPasswordStep:'CONFIRM_RESET_PASSWORD_WITH_CODE'}}),
 confirmResetPassword:async x=>calls.push(['reset',x]),
};
const root=document.querySelector('#root');
const controller=createAccountController(api);
await controller.mount(root);
const tick=()=>new Promise(r=>setTimeout(r,0));
const fill=(name,value)=>{root.querySelector(`[name="${name}"]`).value=value;};
const submit=async()=>{root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();};
root.querySelector('[data-view="signup"]').click();
fill('firstName','  Qusai  ');fill('lastName','Almustafa');
fill('username','person@example.test');fill('password','Example123!');fill('confirmPassword','different');await submit();
assert.match(root.textContent,/Passwords do not match/);
assert.equal(calls.length,0);
assert.equal(root.querySelector('[name="password"]').value,'Example123!');
const eye = root.querySelector('[data-password="password"]');eye.click();
assert.equal(root.querySelector('[name="password"]').type,'text');
assert.equal(eye.getAttribute('aria-pressed'),'true');eye.click();
assert.equal(root.querySelector('[name="password"]').type,'password');
fill('password','Example123');fill('confirmPassword','Example123');await submit();
assert.match(root.textContent,/Include at least one symbol/);assert.equal(calls.length,0);
fill('password','Example123!');fill('confirmPassword','Example123!');await submit();
assert.deepEqual(calls[0][1].options.userAttributes,{email:'person@example.test',given_name:'Qusai',family_name:'Almustafa'});
assert.equal('confirmPassword' in calls[0][1],false);
assert.match(root.textContent,/Confirm your email/);
assert.equal(root.querySelector('[name="password"]'),null);
fill('code','123456');await submit();
assert.match(root.textContent,/Account confirmed/);
fill('password','Example123!');await submit();
assert.match(root.textContent,/Your account/);
assert.equal(root.querySelector('script'),null);
assert.equal(calls.find(c=>c[0]==='signin')[1].options.authFlowType,'USER_SRP_AUTH');
assert.deepEqual(sessionChanges.at(-1),{signedIn:true,identityChanged:true});
await controller.checkSession();
assert.deepEqual(sessionChanges.at(-1),{signedIn:true,identityChanged:false});
userId='fixture-other';
await controller.checkSession();
assert.deepEqual(sessionChanges.at(-1),{signedIn:true,identityChanged:true},
  'Account changes invalidate private pages even when the sign-in boolean is unchanged');
root.querySelector('[data-action="logout"]').click();await tick();
assert.match(root.textContent,/signed out/);
assert.deepEqual(sessionChanges.at(-1),{signedIn:false,identityChanged:true});
root.querySelector('[data-view="reset"]').click();fill('username','person@example.test');await submit();
fill('code','654321');fill('password','NewExample123!');fill('confirmPassword','NewExample123!');await submit();
assert.match(root.textContent,/Password reset/);
assert.equal(calls.find(c=>c[0]==='reset')[1].confirmationCode,'654321');
fill('password','preserve-on-focus');await controller.checkSession();
assert.equal(root.querySelector('[name="password"]').value,'preserve-on-focus');
console.log('PASS: mocked sign-up, confirmation, SRP login, escaped identity, logout, reset, focus preservation');
