// Shared shell: UA header, responsive nav (collapses to a menu on small screens), footer.
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuthenticator } from '@aws-amplify/ui-react';
import { useAuth } from '../auth/AuthProvider';
import { USE_MOCK } from '../api';

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { authStatus, signOut } = useAuthenticator((c) => [c.authStatus]);
  const { isAdmin, email } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const authed = authStatus === 'authenticated';

  useEffect(() => setOpen(false), [location.pathname]); // close menu after navigating

  function handleSignOut() {
    signOut();
    navigate('/');
  }

  return (
    <>
      <a href="#main" className="skip-link">Skip to main content</a>
      <header className="az-header">
        <div className="inner">
          <NavLink to="/" className="az-brand">Make It Smart</NavLink>
          <button className="nav-toggle" aria-expanded={open} aria-controls="main-nav"
            onClick={() => setOpen((o) => !o)}>Menu</button>
          <nav id="main-nav" className={`az-nav ${open ? 'open' : ''}`} aria-label="Main">
            <NavLink to="/" end>Project &amp; Team</NavLink>
            {authed && <NavLink to="/dashboard">Dashboard</NavLink>}
            {authed && <NavLink to="/assistant">Assistant</NavLink>}
            {isAdmin && <NavLink to="/admin">Admin</NavLink>}
            <NavLink to="/references">References</NavLink>
            {authed
              ? <button className="btn nav-btn" onClick={handleSignOut}>Log out</button>
              : <NavLink to="/login">Log in / Sign up</NavLink>}
          </nav>
        </div>
        {USE_MOCK && <div className="mock-banner">Mock API mode: data is simulated</div>}
      </header>
      <main id="main"><Outlet /></main>
      <footer className="az-footer">
        <div className="inner">
          <span>Make It Smart: Sense, Connect, Control</span>
          {email && <span className="meta-light">Signed in as {email}</span>}
        </div>
      </footer>
    </>
  );
}
