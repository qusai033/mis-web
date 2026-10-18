// Exposes the signed-in user's email and Cognito groups to the whole app.
// UI-only gating: the backend API must still enforce roles on every request.
import { createContext, useContext, useEffect, useState } from 'react';
import { useAuthenticator } from '@aws-amplify/ui-react';
import { fetchAuthSession } from 'aws-amplify/auth';

const AuthCtx = createContext({ groups: [], email: null, loading: true, isAdmin: false });

export function AuthProvider({ children }) {
  const { authStatus } = useAuthenticator((c) => [c.authStatus]);
  const [info, setInfo] = useState({ groups: [], email: null, loading: true });

  useEffect(() => {
    let alive = true;
    if (authStatus !== 'authenticated') {
      setInfo({ groups: [], email: null, loading: authStatus === 'configuring' });
      return undefined;
    }
    // forceRefresh picks up group changes made after the token was issued
    fetchAuthSession({ forceRefresh: true })
      .then((s) => {
        const p = s.tokens?.idToken?.payload ?? {};
        if (alive) setInfo({ groups: p['cognito:groups'] ?? [], email: p.email ?? null, loading: false });
      })
      .catch(() => alive && setInfo({ groups: [], email: null, loading: false }));
    return () => { alive = false; };
  }, [authStatus]);

  return (
    <AuthCtx.Provider value={{ ...info, isAdmin: info.groups.includes('admin') }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
