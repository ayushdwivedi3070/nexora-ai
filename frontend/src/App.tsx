import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { AppShell } from "./layouts/AppShell";
import { AdministrationPage } from "./pages/AdministrationPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { AppearancePage } from "./pages/AppearancePage";
import { CopilotPage } from "./pages/CopilotPage";
import { DataEngineeringPage } from "./pages/DataEngineeringPage";
import { DataSourcesPage } from "./pages/DataSourcesPage";
import { GovernancePage } from "./pages/GovernancePage";
import { HomePage } from "./pages/HomePage";
import { InvestigationsPage } from "./pages/InvestigationsPage";
import { LoginPage } from "./pages/LoginPage";
import { MlCenterPage } from "./pages/MlCenterPage";
import { MonitoringPage } from "./pages/MonitoringPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RecommendationsPage } from "./pages/RecommendationsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SimulationsPage } from "./pages/SimulationsPage";
import { NotFoundPage, UnauthorizedPage } from "./pages/StatusPages";
import { Skeleton } from "./components/ui/Primitives";
import { isNativeMobileApp } from "./utils/platform";

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, auth } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8">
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
  return <>{children}</>;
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
              <RequirePermission permission="admin:manage">
                <AppearancePage />
              </RequirePermission>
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
