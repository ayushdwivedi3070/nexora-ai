import React, { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { AppShell } from "./layouts/AppShell";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage, UnauthorizedPage } from "./pages/StatusPages";
import { Skeleton } from "./components/ui/Primitives";
import { isNativeMobileApp } from "./utils/platform";

// Code-split all authenticated routes (keeps 446 kB Recharts off initial / and /login load!)
const OverviewPage = lazy(() =>
  import("./pages/OverviewPage").then((m) => ({ default: m.OverviewPage }))
);
const AdministrationPage = lazy(() =>
  import("./pages/AdministrationPage").then((m) => ({ default: m.AdministrationPage }))
);
const AnalyticsPage = lazy(() =>
  import("./pages/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage }))
);
const AppearancePage = lazy(() =>
  import("./pages/AppearancePage").then((m) => ({ default: m.AppearancePage }))
);
const CopilotPage = lazy(() =>
  import("./pages/CopilotPage").then((m) => ({ default: m.CopilotPage }))
);
const DataEngineeringPage = lazy(() =>
  import("./pages/DataEngineeringPage").then((m) => ({ default: m.DataEngineeringPage }))
);
const DataSourcesPage = lazy(() =>
  import("./pages/DataSourcesPage").then((m) => ({ default: m.DataSourcesPage }))
);
const GovernancePage = lazy(() =>
  import("./pages/GovernancePage").then((m) => ({ default: m.GovernancePage }))
);
const InvestigationsPage = lazy(() =>
  import("./pages/InvestigationsPage").then((m) => ({ default: m.InvestigationsPage }))
);
const MlCenterPage = lazy(() =>
  import("./pages/MlCenterPage").then((m) => ({ default: m.MlCenterPage }))
);
const MonitoringPage = lazy(() =>
  import("./pages/MonitoringPage").then((m) => ({ default: m.MonitoringPage }))
);
const RecommendationsPage = lazy(() =>
  import("./pages/RecommendationsPage").then((m) => ({ default: m.RecommendationsPage }))
);
const ReportsPage = lazy(() =>
  import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage }))
);
const SimulationsPage = lazy(() =>
  import("./pages/SimulationsPage").then((m) => ({ default: m.SimulationsPage }))
);

function PageFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-7 w-40" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-60 w-full" />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, auth } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] p-8">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }
  if (!auth) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  const { hasPermission } = useAuth();
  if (!hasPermission(permission)) {
    return <UnauthorizedPage />;
  }
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>;
}

function PublicLanding() {
  const { loading, auth } = useAuth();
  if (loading) {
    return <div className="min-h-screen bg-[var(--bg-app)]" />;
  }
  if (auth) {
    return <Navigate to="/overview" replace />;
  }
  // Native mobile app skips the marketing landing page and opens straight to Sign in
  if (isNativeMobileApp()) {
    return <Navigate to="/login" replace />;
  }
  return <HomePage />;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PublicLanding />} />
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route
            path="overview"
            element={
              <RequirePermission permission="overview:read">
                <OverviewPage />
              </RequirePermission>
            }
          />
          <Route
            path="data-sources"
            element={
              <RequirePermission permission="data_sources:read">
                <DataSourcesPage />
              </RequirePermission>
            }
          />
          <Route
            path="data-engineering"
            element={
              <RequirePermission permission="data_engineering:read">
                <DataEngineeringPage />
              </RequirePermission>
            }
          />
          <Route
            path="analytics"
            element={
              <RequirePermission permission="analytics:read">
                <AnalyticsPage />
              </RequirePermission>
            }
          />
          <Route
            path="ai-ml"
            element={
              <RequirePermission permission="ml:read">
                <MlCenterPage />
              </RequirePermission>
            }
          />
          <Route
            path="copilot"
            element={
              <RequirePermission permission="copilot:use">
                <CopilotPage />
              </RequirePermission>
            }
          />
          <Route
            path="investigations"
            element={
              <RequirePermission permission="investigations:read">
                <InvestigationsPage />
              </RequirePermission>
            }
          />
          <Route
            path="recommendations"
            element={
              <RequirePermission permission="recommendations:read">
                <RecommendationsPage />
              </RequirePermission>
            }
          />
          <Route
            path="simulations"
            element={
              <RequirePermission permission="simulations:read">
                <SimulationsPage />
              </RequirePermission>
            }
          />
          <Route
            path="monitoring"
            element={
              <RequirePermission permission="monitoring:read">
                <MonitoringPage />
              </RequirePermission>
            }
          />
          <Route
            path="reports"
            element={
              <RequirePermission permission="reports:read">
                <ReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="governance"
            element={
              <RequirePermission permission="governance:read">
                <GovernancePage />
              </RequirePermission>
            }
          />
          <Route
            path="appearance"
            element={
              isNativeMobileApp() ? (
                <Navigate to="/overview" replace />
              ) : (
                <RequirePermission permission="admin:manage">
                  <AppearancePage />
                </RequirePermission>
              )
            }
          />
          <Route
            path="administration"
            element={
              <RequirePermission permission="admin:manage">
                <AdministrationPage />
              </RequirePermission>
            }
          />
          <Route path="unauthorized" element={<UnauthorizedPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
