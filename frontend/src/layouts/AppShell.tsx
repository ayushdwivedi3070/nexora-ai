import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  LogOut,
  Moon,
  Sun,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api } from "../services/api";
import type { AccessRequestOut } from "../types/platform";
import { NAV_ITEMS, type NavItem } from "./navigation";
import { Badge } from "../components/ui/Primitives";
import { isNativeMobileApp } from "../utils/platform";
import { NexoraLogoMark } from "../pages/HomePage";

const MOBILE_PRIMARY_ORDER = [
  "overview",
  "analytics",
  "ai-ml",
  "copilot",
  "data-sources",
  "data-engineering",
  "monitoring",
  "reports",
  "governance",
];

const SHORT_LABELS: Record<string, string> = {
  overview: "Home",
  analytics: "Analytics",
  "ai-ml": "AI & ML",
  copilot: "Copilot",
  "data-sources": "Sources",
  "data-engineering": "ETL",
  investigations: "Investigate",
  recommendations: "Actions",
  simulations: "Simulate",
  monitoring: "Monitor",
  reports: "Reports",
  governance: "Govern",
  appearance: "Theme",
  administration: "Admin",
};

export function AppShell() {
  const { auth, activeWorkspace, setActiveWorkspaceId, hasPermission, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [alerts, setAlerts] = useState<Record<string, any>[]>([]);
  const [pendingReqs, setPendingReqs] = useState<AccessRequestOut[]>([]);

  useEffect(() => {
    setMoreOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  useEffect(() => {
    const fetchBadges = () => {
      if (!activeWorkspace || !hasPermission("monitoring:read")) {
        setAlerts([]);
      } else {
        void api
          .listAlerts(activeWorkspace.id)
          .then(setAlerts)
          .catch(() => setAlerts([]));
      }
      if (hasPermission("admin:manage")) {
        void api
          .listAccessRequests()
          .then((rows) => setPendingReqs(rows.filter((r) => r.status === "pending")))
          .catch(() => setPendingReqs([]));
      } else {
        setPendingReqs([]);
      }
    };

    if (notifOpen) {
      fetchBadges();
      return;
    }
    // Stagger non-critical badge checks so primary page data loads first
    const timer = window.setTimeout(fetchBadges, 600);
    return () => window.clearTimeout(timer);
  }, [activeWorkspace, hasPermission, notifOpen]);

  const openAlerts = alerts.filter((a) => a.status === "open");
  const totalNotifCount = openAlerts.length + pendingReqs.length;
  const isMobileApp = isNativeMobileApp();
  const visibleNav = NAV_ITEMS.filter(
    (item) => hasPermission(item.permission) && !(isMobileApp && item.id === "appearance")
  );
  const currentNav = NAV_ITEMS.find((item) => location.pathname.startsWith(item.path));

  // Build smart 4-tab + "More" bottom navigation bar for mobile app experience
  const mobilePrimaryTabs: NavItem[] = [];
  for (const id of MOBILE_PRIMARY_ORDER) {
    if (mobilePrimaryTabs.length >= 4) break;
    const found = visibleNav.find((item) => item.id === id);
    if (found) mobilePrimaryTabs.push(found);
  }
  const activeInPrimary = mobilePrimaryTabs.some((t) => location.pathname.startsWith(t.path));

  const handleLogout = async () => {
    setMoreOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-white/10 bg-[var(--bg-sidebar)] text-white/65">
      <div
        className={`flex h-16 items-center border-b border-white/10 ${
          collapsed ? "justify-center px-2" : "justify-between px-4"
        }`}
      >
        <Link
          to="/overview"
          onClick={() => {
            if (collapsed) setCollapsed(false);
          }}
          title={collapsed ? "NEXORA — Click to expand" : undefined}
          className="flex items-center gap-2.5 overflow-hidden text-white"
        >
          <NexoraLogoMark className="h-5 w-5 shrink-0 text-white" />
          {!collapsed && (
            <div className="truncate">
              <div className="font-mono-tech text-xs font-semibold tracking-[0.2em] text-white">NEXORA</div>
              <div className="truncate text-[10px] text-white/45">{auth?.organization.name}</div>
            </div>
          )}
        </Link>
        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse sidebar"
            className="hidden cursor-pointer rounded-full p-1.5 text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white lg:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="hidden w-full cursor-pointer items-center justify-center border-b border-white/10 py-2 text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white lg:flex"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center rounded-lg py-2 text-xs font-medium tracking-wide transition-all duration-150 ${
                  collapsed ? "justify-center px-0" : "gap-3 px-3"
                } ${
                  isActive
                    ? "bg-[var(--accent-soft)] text-white"
                    : "text-white/65 hover:bg-[var(--bg-sidebar-hover)] hover:text-white"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-full bg-[var(--accent-primary)]"
                    />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-[var(--accent-primary)]" : "text-white/45 group-hover:text-white"
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        {collapsed ? (
          <div className="mb-2 flex justify-center">
            {auth?.user.avatar_data ? (
              <img
                src={auth.user.avatar_data}
                alt={auth.user.full_name}
                title={`${auth.user.full_name} (${auth.role})`}
                className="aspect-square h-7 w-7 rounded-lg border border-white/15 object-cover"
              />
            ) : (
              <span
                title={`${auth?.user.full_name} (${auth?.role})`}
                className="flex aspect-square h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-xs font-semibold text-[var(--accent-primary)]"
              >
                {auth?.user.full_name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
        ) : (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
            {auth?.user.avatar_data ? (
              <img
                src={auth.user.avatar_data}
                alt={auth.user.full_name}
                className="aspect-square h-7 w-7 shrink-0 rounded-lg border border-white/15 object-cover"
              />
            ) : (
              <span className="flex aspect-square h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-semibold text-[var(--accent-primary)]">
                {auth?.user.full_name.charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-white">{auth?.user.full_name}</div>
              <div className="font-mono-tech truncate text-[9px] uppercase tracking-[0.14em] text-[var(--accent-primary)]">
                {auth?.role}
              </div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed ? "Sign out" : undefined}
          className={`flex w-full cursor-pointer items-center rounded-lg py-2 text-xs text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white ${
            collapsed ? "justify-center px-0" : "gap-2.5 px-3"
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="font-display flex min-h-screen overscroll-y-contain text-[var(--text-primary)]">
      {/* Desktop Fixed Sidebar — always pinned, never scrolls with page */}
      <aside
        className={`hidden transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:block ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Main Content Column — offset by sidebar width on desktop */}
      <div
        className={`flex min-w-0 flex-1 flex-col transition-[padding-left] duration-200 ${
          collapsed ? "lg:pl-16" : "lg:pl-60"
        }`}
      >
        {/* Desktop Top Header ONLY — removed on mobile for a clean full-screen native app feel */}
        <header className="gpu-layer sticky top-0 z-30 hidden border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md lg:block">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="min-w-0">
                <div className="font-mono-tech flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                  <span>NEXORA</span>
                  <span>/</span>
                  <span className="truncate text-[var(--accent-primary)]">
                    {currentNav?.label ?? "Workspace"}
                  </span>
                </div>
                <h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                  {currentNav?.label ?? "NEXORA AI"}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {auth && auth.workspaces.length > 0 && (
                <select
                  aria-label="Select workspace"
                  value={activeWorkspace?.id ?? ""}
                  onChange={(e) => setActiveWorkspaceId(e.target.value)}
                  className="font-mono-tech hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none lg:block"
                >
                  {auth.workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
                className="interactive-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Notifications"
                  className="interactive-press relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  <Bell className="h-4 w-4" />
                  {totalNotifCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {totalNotifCount}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div className="fixed left-4 right-4 top-16 z-50 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-lg sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tech text-[11px] uppercase tracking-[0.14em]">Notifications</span>
                      <Badge tone={totalNotifCount > 0 ? "warning" : "success"}>
                        {totalNotifCount} pending
                      </Badge>
                    </div>

                    {pendingReqs.length > 0 && (
                      <div className="mt-3 space-y-2 border-b border-[var(--border-subtle)] pb-3">
                        <div className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-amber-500">
                          Employee Requests ({pendingReqs.length})
                        </div>
                        {pendingReqs.slice(0, 3).map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs"
                          >
                            {r.avatar_data ? (
                              <img
                                src={r.avatar_data}
                                alt={r.full_name}
                                className="aspect-square h-7 w-7 shrink-0 rounded-lg object-cover"
                              />
                            ) : (
                              <span className="flex aspect-square h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-[11px] font-semibold text-amber-500">
                                {r.full_name.charAt(0).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium text-[var(--text-primary)]">{r.full_name}</div>
                              <div className="truncate text-[10px] text-[var(--text-muted)]">
                                {r.requested_role}
                              </div>
                            </div>
                          </div>
                        ))}
                        <Link
                          to="/administration"
                          onClick={() => setNotifOpen(false)}
                          className="block text-xs font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          Review Requests →
                        </Link>
                      </div>
                    )}

                    {alerts.length === 0 ? (
                      <p className="mt-2.5 text-xs text-[var(--text-muted)]">
                        No active alerts in {activeWorkspace?.name ?? "this workspace"}.
                      </p>
                    ) : (
                      <div className="mt-2.5 max-h-48 space-y-2 overflow-y-auto">
                        {alerts.slice(0, 4).map((a) => (
                          <div
                            key={a.id}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <Badge tone={a.severity === "critical" ? "danger" : "warning"}>{a.severity}</Badge>
                              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">{a.status}</span>
                            </div>
                            <p className="mt-1 text-[var(--text-primary)]">{a.message}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    <Link
                      to="/monitoring"
                      onClick={() => setNotifOpen(false)}
                      className="mt-3 block text-xs font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      Open Monitoring →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Generous top & side spacing on Desktop/Website + safe-area clearance on Mobile */}
        <main
          key={location.pathname}
          className="animate-page-enter main-content-pad mx-auto w-full min-w-0 max-w-7xl flex-1 overflow-x-clip"
        >
          <Outlet />
        </main>
      </div>

      {/* Native Mobile Bottom Navigation Bar — crisp solid surface for 60fps Android WebView */}
      <nav
        aria-label="Mobile navigation"
        className="safe-bottom gpu-layer fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] lg:hidden"
      >
        <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-stretch px-1">
          {mobilePrimaryTabs.map((item) => {
            const Icon = item.icon;
            const shortLabel = SHORT_LABELS[item.id] ?? item.label;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-all duration-150 active:scale-95 ${
                    isActive
                      ? "text-[var(--accent-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 h-[2.5px] w-7 rounded-b-full transition-opacity ${
                        isActive ? "bg-[var(--accent-primary)] opacity-100" : "opacity-0"
                      }`}
                    />
                    <span
                      className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                        isActive ? "bg-[var(--accent-soft)]" : "bg-transparent"
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.2 : 1.8} />
                    </span>
                    <span className="truncate leading-none">{shortLabel}</span>
                  </>
                )}
              </NavLink>
            );
          })}

          {/* 5th Tab: More / All Sections Sheet */}
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            aria-label="All sections"
            className={`relative flex cursor-pointer flex-col items-center justify-center gap-1 text-[10px] font-medium transition-all duration-150 active:scale-95 ${
              moreOpen || !activeInPrimary
                ? "text-[var(--accent-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 h-[2.5px] w-7 rounded-b-full transition-opacity ${
                moreOpen || !activeInPrimary ? "bg-[var(--accent-primary)] opacity-100" : "opacity-0"
              }`}
            />
            <span
              className={`relative flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                moreOpen || !activeInPrimary ? "bg-[var(--accent-soft)]" : "bg-transparent"
              }`}
            >
              <LayoutGrid className="h-[18px] w-[18px]" strokeWidth={moreOpen || !activeInPrimary ? 2.2 : 1.8} />
              {totalNotifCount > 0 && (
                <span className="absolute right-1.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                  {totalNotifCount}
                </span>
              )}
            </span>
            <span className="leading-none">More</span>
          </button>
        </div>
      </nav>

      {/* Always-mounted GPU-composited Bottom Sheet (60/120fps open/close, zero reflow) */}
      <div
        className={`fixed inset-0 z-50 lg:hidden ${moreOpen ? "pointer-events-auto" : "pointer-events-none"}`}
        role="dialog"
        aria-modal={moreOpen}
        aria-hidden={!moreOpen}
        aria-label="All app sections"
      >
        <div
          onClick={() => setMoreOpen(false)}
          aria-hidden="true"
          className={`fixed inset-0 touch-none bg-black/55 transition-opacity duration-200 will-change-[opacity] ${
            moreOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <div
          style={{
            transform: moreOpen ? "translate3d(0, 0, 0)" : "translate3d(0, 100%, 0)",
          }}
          className="safe-bottom fixed bottom-0 left-0 right-0 z-10 max-h-[82vh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 pb-6 pt-3 transition-transform duration-200 ease-out will-change-transform"
        >
          {/* Drag Handle */}
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />

          {/* Profile Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex min-w-0 items-center gap-3">
              {auth?.user.avatar_data ? (
                <img
                  src={auth.user.avatar_data}
                  alt={auth.user.full_name}
                  className="aspect-square h-10 w-10 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                />
              ) : (
                <span className="flex aspect-square h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-sm font-semibold text-[var(--accent-primary)]">
                  {auth?.user.full_name.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {auth?.user.full_name}
                </div>
                <div className="font-mono-tech truncate text-[10px] uppercase tracking-[0.12em] text-[var(--accent-primary)]">
                  {auth?.role} · {auth?.organization.name}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              aria-label="Close menu"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Workspace Switcher */}
          {auth && auth.workspaces.length > 0 && (
            <div className="mt-4">
              <label className="font-mono-tech mb-1.5 block text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Active Workspace
              </label>
              <select
                aria-label="Select workspace"
                value={activeWorkspace?.id ?? ""}
                onChange={(e) => setActiveWorkspaceId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                {auth.workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Mobile Notifications Summary (replaces top-bar bell icon) */}
          {totalNotifCount > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                <Bell className="h-3.5 w-3.5 text-amber-500" />
                <span>
                  {pendingReqs.length > 0
                    ? `${pendingReqs.length} staff request${pendingReqs.length > 1 ? "s" : ""}`
                    : `${openAlerts.length} open alert${openAlerts.length > 1 ? "s" : ""}`}
                </span>
              </div>
              <Link
                to={pendingReqs.length > 0 ? "/administration" : "/monitoring"}
                onClick={() => setMoreOpen(false)}
                className="font-semibold text-[var(--accent-primary)]"
              >
                Open →
              </Link>
            </div>
          )}

          {/* All Sections Grid */}
          <div className="mt-5">
            <div className="font-mono-tech mb-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              All Sections
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const shortLabel = SHORT_LABELS[item.id] ?? item.label;
                const isActive = location.pathname.startsWith(item.path);
                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    onClick={() => setMoreOpen(false)}
                    className={`flex flex-col items-center justify-center gap-2 rounded-xl border px-2 py-3.5 text-center transition-transform duration-100 active:scale-95 ${
                      isActive
                        ? "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon className="h-5 w-5" strokeWidth={isActive ? 2.2 : 1.75} />
                    <span className="w-full truncate text-[11px] font-medium leading-tight">
                      {shortLabel}
                    </span>
                  </NavLink>
                );
              })}
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] py-2.5 text-xs font-medium text-[var(--text-primary)] active:scale-95"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 py-2.5 text-xs font-medium text-red-600 dark:text-red-400 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
