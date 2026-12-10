import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { AppShell } from './components/AppShell.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { UserRole } from './types/domain.ts';

const AuthPage = lazy(() => import('./pages/AuthPage.tsx').then((m) => ({ default: m.AuthPage })));
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage }))
);
const ReportLostPage = lazy(() =>
  import('./pages/ReportLostPage.tsx').then((m) => ({ default: m.ReportLostPage }))
);
const ReportFoundPage = lazy(() =>
  import('./pages/ReportFoundPage.tsx').then((m) => ({ default: m.ReportFoundPage }))
);
const MatchesPage = lazy(() =>
  import('./pages/MatchesPage.tsx').then((m) => ({ default: m.MatchesPage }))
);
const InvestigationsPage = lazy(() =>
  import('./pages/InvestigationsPage.tsx').then((m) => ({ default: m.InvestigationsPage }))
);
const VerificationsPage = lazy(() =>
  import('./pages/VerificationsPage.tsx').then((m) => ({ default: m.VerificationsPage }))
);
const RecoveriesPage = lazy(() =>
  import('./pages/RecoveriesPage.tsx').then((m) => ({ default: m.RecoveriesPage }))
);
const RecoveryRoomsListPage = lazy(() =>
  import('./pages/RecoveryRoomsListPage.tsx').then((m) => ({ default: m.RecoveryRoomsListPage }))
);
const RecoveryRoomPage = lazy(() =>
  import('./pages/RecoveryRoomPage.tsx').then((m) => ({ default: m.RecoveryRoomPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage.tsx').then((m) => ({ default: m.NotificationsPage }))
);
const OrganizationsPage = lazy(() =>
  import('./pages/OrganizationsPage.tsx').then((m) => ({ default: m.OrganizationsPage }))
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage.tsx').then((m) => ({ default: m.AdminPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading workspace view"
      className="p-8 max-w-5xl mx-auto space-y-4"
    >
      <div className="h-8 w-48 bg-slate-200/80 rounded-lg animate-pulse" />
      <div className="h-56 bg-white border border-slate-200 rounded-xl animate-pulse" />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactElement }) {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return children;
}

function RequireAdmin({ children }: { children: React.ReactElement }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/auth" replace />;
  if (user.role !== UserRole.ORG_ADMIN && user.role !== UserRole.PLATFORM_ADMIN) {
    return <Navigate to="/app" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route
              path="/app"
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="report-lost" element={<ReportLostPage />} />
              <Route path="report-found" element={<ReportFoundPage />} />
              <Route path="matches" element={<MatchesPage />} />
              <Route path="investigations" element={<InvestigationsPage />} />
              <Route path="investigations/:id" element={<InvestigationsPage />} />
              <Route path="verifications" element={<VerificationsPage />} />
              <Route path="recoveries" element={<RecoveriesPage />} />
              <Route path="recovery-rooms" element={<RecoveryRoomsListPage />} />
              <Route path="recovery-rooms/:id" element={<RecoveryRoomPage />} />
              <Route path="recovery-hub" element={<RecoveryRoomsListPage />} />
              <Route path="recovery-hub/:id" element={<RecoveryRoomPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="organizations" element={<OrganizationsPage />} />
              <Route
                path="admin"
                element={
                  <RequireAdmin>
                    <AdminPage />
                  </RequireAdmin>
                }
              />
              <Route path="profile" element={<SettingsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
