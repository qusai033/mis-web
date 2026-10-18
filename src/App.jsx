// Routes. Pages other than Home load on demand (React.lazy) to shrink the first download.
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import RequireAuth from './components/RequireAuth';
import Home from './pages/Home';

const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Admin = lazy(() => import('./pages/Admin'));
const Assistant = lazy(() => import('./pages/Assistant'));
const References = lazy(() => import('./pages/References'));
const NotFound = lazy(() => import('./pages/NotFound'));

// Shows a short message while a page's code downloads.
const page = (el) => (
  <Suspense fallback={<div className="container"><p className="meta">Loading…</p></div>}>{el}</Suspense>
);

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="login" element={page(<Login />)} />
        <Route path="references" element={page(<References />)} />
        <Route path="dashboard" element={page(<RequireAuth><Dashboard /></RequireAuth>)} />
        <Route path="assistant" element={page(<RequireAuth><Assistant /></RequireAuth>)} />
        <Route path="admin" element={page(<RequireAuth role="admin"><Admin /></RequireAuth>)} />
        <Route path="*" element={page(<NotFound />)} />
      </Route>
    </Routes>
  );
}
