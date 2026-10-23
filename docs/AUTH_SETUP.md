# Cognito account integration

This branch connects the existing vanilla website to the public browser client in us-east-2:

- Pool: `us-east-2_vIVsbw3Wy`
- Client: `1fno7cq38bkb7ruf28844afd3u` (`mis-web-browser`, no secret)
- Direct SDK sign-in: `USER_SRP_AUTH`; refresh enabled

These identifiers are public. No client secret, AWS key, or identity-pool credentials belong in the frontend. The older confidential client is unchanged. No callback URL or Cognito hosted login domain is needed for these SDK forms.

## Deploy and accept

1. In the existing Amplify app, connect branch `codex/cognito-account-access` as a preview branch, using the existing build settings (`npm ci`, `npm run build`, artifacts `dist`). Alternatively review and merge the PR into the deployed UI branch when ready. No new environment variables are required for this fixed project configuration.
2. Open the deployed preview and select Log in. Create a test account with an email you own. The form collects first name, last name, email, password and password confirmation. Email is the username; names are sent as standard Cognito given_name/family_name attributes. The client must permit writes to these attributes. Confirmation stays in the browser and is not sent to Cognito. Each password field has an accessible show/hide control. The known symbol requirement is checked before submission; the pool remains authoritative for the complete password policy. Pool registration policy, required attributes and email delivery still govern success; report any mismatch rather than weakening the pool policy.
3. Confirm the emailed code, sign in, and verify My account appears. Refresh the page and verify the session remains. Tokens use Amplify's sessionStorage adapter; they are not placed in the URL, logs, or demo store.
4. Sign out and verify account access is cleared. Test a wrong password and an expired/incorrect confirmation code.
5. Test Forgot password with the verified account and sign in using the new password.
6. Verify mobile form layout and keyboard access. Confirm the dashboard still explicitly identifies its data as simulated.

Do not share passwords, verification codes or tokens in chat/screenshots. Cognito pool settings (self-registration, email sign-in, required attributes, password policy, MFA and recovery delivery) have not been independently inspected. The UI displays Cognito errors as escaped text and never treats an unfinished challenge as a successful login. SMS/email/TOTP verification and a new-password challenge without missing profile attributes are supported. MFA selection/setup, custom challenges and required profile collection are not yet implemented; these produce an explicit unsupported-step message.

## Scope

Real authentication does not authorize device access by itself. The dashboard remains a public simulation; ownership, administrator permissions, live state/history and commands need a JWT-validated API with server-side authorization. The assistant remains a local demo. No cloud resources or production branch were changed by this code update.

## Checks

- `npm run build`, `npm run lint`, `npm test`
- Optional mocked DOM flow checks: install `jsdom@26.1.0` in a temporary directory, then run `JSDOM_PATH=/absolute/path/to/node_modules/jsdom node tests/account-dom.mjs`. This does not contact Cognito.
- Actual signup, email delivery, session renewal and password-reset acceptance require the deployed preview and a team-controlled account.

References: [Amplify sign-in steps](https://docs.amplify.aws/javascript/frontend/auth/multi-step-sign-in/), [Cognito app clients](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-client-apps.html).
