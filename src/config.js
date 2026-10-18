// Configures Amplify against the existing (bring-your-own) Cognito user pool.
import { Amplify } from 'aws-amplify';

for (const k of ['VITE_USER_POOL_ID', 'VITE_USER_POOL_CLIENT_ID']) {
  if (!import.meta.env[k]) console.error(`Missing ${k} in .env.local`);
}

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: import.meta.env.VITE_USER_POOL_ID,
      userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID,
      loginWith: { email: true },
      signUpVerificationMethod: 'code',
      userAttributes: { email: { required: true } },
      passwordFormat: {
        minLength: 8, requireLowercase: true, requireUppercase: true,
        requireNumbers: true, requireSpecialCharacters: false,
      },
    },
  },
});
