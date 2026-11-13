import { Amplify } from 'aws-amplify';
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito';
import { sessionStorage } from 'aws-amplify/utils';
import * as auth from 'aws-amplify/auth';
import { createAccountController } from './components/account.js';

// Public identifiers only. Never add a client secret or AWS access key here.
Amplify.configure({ Auth: { Cognito: {
  userPoolId: 'us-east-2_vIVsbw3Wy',
  userPoolClientId: '1fno7cq38bkb7ruf28844afd3u',
} } });
cognitoUserPoolsTokenProvider.setKeyValueStorage(sessionStorage);

export const account = createAccountController(auth);

export const getAuthSession = () => auth.fetchAuthSession();
