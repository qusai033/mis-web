// Route guard: redirects anonymous users to /login; blocks users missing a required role.
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthenticator } from '@aws-amplify/ui-react';
import { useAuth } from '../auth/AuthProvider';

export default function RequireAuth({ children, role }) {
  const { authStatus } = useAuthenticator((c) => [c.authStatus]);
  const { groups, loading } = useAuth();
  const location = useLocation();

  if (authStatus === 'configuring' || (authStatus === 'authenticated' && loading)) {
    return <div className="container"><p className="meta">Loading…</p></div>;
  }
  if (authStatus !== 'authenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (role && !groups.includes(role)) {
    return (
      <div className="container">
        <div className="alert error" role="alert">You do not have permission to view this page.</div>
      </div>
    );
  }
  return children;
}
