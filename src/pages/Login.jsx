// Registration + login screens (Amplify Authenticator). Redirects back after sign-in.
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';

export default function Login() {
  const { authStatus } = useAuthenticator((c) => [c.authStatus]);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (authStatus === 'authenticated') {
      navigate(location.state?.from?.pathname || '/dashboard', { replace: true });
    }
  }, [authStatus, navigate, location.state]);

  return (
    <div className="container auth-wrap">
      <Authenticator />
    </div>
  );
}
