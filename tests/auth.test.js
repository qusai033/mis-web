import test from 'node:test';
import assert from 'node:assert/strict';
import { signInView } from '../src/components/account.js';
test('only completed sign-in returns an account view', () => {
  assert.equal(signInView({isSignedIn:true}), 'account');
  assert.equal(signInView({isSignedIn:false,nextStep:{signInStep:'CONFIRM_SIGN_UP'}}), 'confirm');
  assert.equal(signInView({isSignedIn:false,nextStep:{signInStep:'RESET_PASSWORD'}}), 'reset');
  assert.equal(signInView({isSignedIn:false,nextStep:{signInStep:'CONFIRM_SIGN_IN_WITH_TOTP_CODE'}}), 'mfa');
  assert.throws(()=>signInView({isSignedIn:false,nextStep:{signInStep:'CONTINUE_SIGN_IN_WITH_TOTP_SETUP'}}), /does not support/);
  assert.throws(()=>signInView({isSignedIn:false,nextStep:{signInStep:'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED',missingAttributes:['name']}}), /additional profile/);
});
