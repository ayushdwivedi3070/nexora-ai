import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api } from "../services/api";
import type { AccessRequestOut } from "../types/platform";
import { NAV_ITEMS } from "./navigation";
import { Badge } from "../components/ui/Primitives";
import { NexoraLogoMark } from "../pages/HomePage";

export function AppShell() {
  const { auth, activeWorkspace, setActiveWorkspaceId, hasPermission, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [alerts, setAlerts] = useState<Record<string, any>[]>([]);
  const [pendingReqs, setPendingReqs] = useState<AccessRequestOut[]>([]);

  useEffect(() => {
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
  }, [activeWorkspace, hasPermission, notifOpen]);

  const openAlerts = alerts.filter((a) => a.status === "open");
  const totalNotifCount = openAlerts.length + pendingReqs.length;
  const visibleNav = NAV_ITEMS.filter((item) => hasPermission(item.permission));
  const currentNav = NAV_ITEMS.find((item) => location.pathname.startsWith(item.path));

  const handleLogout = async () => {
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
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="rounded-full p-1.5 text-white/45 hover:bg-white/[0.06] hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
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
              onClick={() => setMobileOpen(false)}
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
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[var(--accent-primary)]"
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
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-xs font-semibold text-[var(--accent-primary)]"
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
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-semibold text-[var(--accent-primary)]">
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
    <div className="font-display flex min-h-screen text-[var(--text-primary)]">
      {/* Desktop Fixed Sidebar — always pinned, never scrolls with page */}
      <aside
        className={`hidden transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:block ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-60 max-w-[80vw]">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Column — offset by sidebar width on desktop, min-w-0 prevents clipping */}
      <div
        className={`flex min-w-0 flex-1 flex-col transition-[padding-left] duration-200 ${
          collapsed ? "lg:pl-16" : "lg:pl-60"
        }`}
      >
        {/* Floating Glassmorphic Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-4 backdrop-blur-xl sm:px-6">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="font-mono-tech flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                  <span>NEXORA</span>
                  <span>/</span>
                  <span className="truncate text-[var(--accent-primary)]">
                    {currentNav?.label ?? "Workspace"}
                  </span>
                </div>
                <h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                  {currentNav?.label ?? "Platform"}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {auth && auth.workspaces.length > 0 && (
                <select
                  aria-label="Select workspace"
                  value={activeWorkspace?.id ?? ""}
                  onChange={(e) => setActiveWorkspaceId(e.target.value)}
                  className="font-mono-tech hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none sm:block"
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
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  <Bell className="h-4 w-4" />
                  {totalNotifCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {totalNotifCount}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xl">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tech text-[11px] uppercase tracking-[0.14em]">Notifications</span>
                      <Badge tone={totalNotifCount > 0 ? "warning" : "success"}>
                        {totalNotifCount} pending
                      </Badge>
                    </div>

                    {pendingReqs.length > 0 && (
                      <div className="mt-3 space-y-2 border-b border-[var(--border-subtle)] pb-3">
                        <div className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-amber-500">
                          Employee Access Requests ({pendingReqs.length})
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
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500/20 text-[11px] font-semibold text-amber-500">
                                {r.full_name.charAt(0).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium text-[var(--text-primary)]">{r.full_name}</div>
                              <div className="truncate text-[10px] text-[var(--text-muted)]">
                                Requested: {r.requested_role}
                              </div>
                            </div>
                          </div>
                        ))}
                        <Link
                          to="/administration"
                          onClick={() => setNotifOpen(false)}
                          className="block text-xs font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          Review &amp; Approve Requests →
                        </Link>
                      </div>
                    )}

                    {alerts.length === 0 ? (
                      <p className="mt-2.5 text-xs text-[var(--text-muted)]">
                        No active system alerts in {activeWorkspace?.name ?? "this workspace"}.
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
                      Open Monitoring &amp; Alerts →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main key={location.pathname} className="animate-page-enter mx-auto w-full min-w-0 max-w-7xl flex-1 p-5 sm:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
