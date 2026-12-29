import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError, clearReadCache, getStoredToken, setStoredToken } from "../services/api";
import { useTheme, type UiPreferences } from "./ThemeContext";
import type { AuthContextData, Workspace } from "../types/platform";

const AUTH_CACHE_KEY = "nexora_auth_cache_v1";

function readCachedAuth(): AuthContextData | null {
  try {
    if (!getStoredToken()) return null;
    const raw = localStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthContextData;
    if (parsed?.user?.id && parsed?.organization?.id && Array.isArray(parsed.workspaces)) {
      return parsed;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function writeCachedAuth(ctx: AuthContextData | null): void {
  try {
    if (ctx) {
      localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(ctx));
    } else {
      localStorage.removeItem(AUTH_CACHE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

function clearDashboardCaches(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith("nexora_dash_cache_")) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage errors
  }
}

interface AuthState {
  loading: boolean;
  auth: AuthContextData | null;
  activeWorkspace: Workspace | null;
  setActiveWorkspaceId: (id: string) => void;
  hasPermission: (permission: string) => boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    organization_name: string;
    workspace_name: string;
    full_name: string;
    email: string;
    password: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { applyRemoteAppearance, setCanPersistRemote } = useTheme();
  const initialCached = readCachedAuth();
  const hasToken = Boolean(getStoredToken());
  const lastSyncRef = useRef<number>(0);

  // 0ms instant launch: never block UI if we have a cached session OR no token
  const [auth, setAuth] = useState<AuthContextData | null>(initialCached);
  const [loading, setLoading] = useState<boolean>(hasToken && !initialCached);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(
    initialCached?.workspaces[0]?.id ?? ""
  );

  const syncAppearance = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const remote = await api.getAppearance();
      if (remote.preferences || remote.wallpaper_url !== null) {
        applyRemoteAppearance(
          remote.preferences as Partial<UiPreferences> | null,
          remote.wallpaper_url
        );
      }
    } catch {
      // ignore transient errors; local cache keeps UI styled
    }
  }, [applyRemoteAppearance]);

  const applyContext = useCallback((ctx: AuthContextData) => {
    setAuth(ctx);
    writeCachedAuth(ctx);
    setActiveWorkspaceId((prev) => {
      if (prev && ctx.workspaces.some((w) => w.id === prev)) {
        return prev;
      }
      return ctx.workspaces[0]?.id ?? "";
    });
  }, []);

  const refresh = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setAuth(null);
      writeCachedAuth(null);
      setLoading(false);
      return;
    }
    try {
      const ctx = await api.me();
      applyContext(ctx);
    } catch (err) {
      // Only sign out if the backend explicitly rejected the session token
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setStoredToken(null);
        setAuth(null);
        writeCachedAuth(null);
        clearDashboardCaches();
      }
    } finally {
      setLoading(false);
    }
  }, [applyContext]);

  useEffect(() => {
    const canPersist = Boolean(auth?.permissions.includes("admin:manage"));
    setCanPersistRemote(canPersist);
  }, [auth, setCanPersistRemote]);

  useEffect(() => {
    void refresh().then(() => syncAppearance());
  }, [refresh, syncAppearance]);

  // Cross-device live sync across Website, Windows Desktop App, and Android App
  useEffect(() => {
    const runSync = () => {
      if (document.visibilityState === "hidden") return;
      if (!getStoredToken()) return;
      const now = Date.now();
      if (now - lastSyncRef.current < 10_000) return;
      lastSyncRef.current = now;
      clearReadCache();
      void refresh();
      void syncAppearance();
      window.dispatchEvent(new CustomEvent("nexora:sync"));
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") runSync();
    };

    window.addEventListener("focus", runSync);
    document.addEventListener("visibilitychange", onVisibility);
    const interval = window.setInterval(runSync, 30_000);

    return () => {
      window.removeEventListener("focus", runSync);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
    };
  }, [refresh, syncAppearance]);

  const login = async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setStoredToken(res.access_token);
    applyContext(res.context);
    void syncAppearance();
  };

  const register = async (payload: {
    organization_name: string;
    workspace_name: string;
    full_name: string;
    email: string;
    password: string;
  }) => {
    const res = await api.register(payload);
    setStoredToken(res.access_token);
    applyContext(res.context);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // still clear local session cleanly if offline
    } finally {
      setStoredToken(null);
      setAuth(null);
      writeCachedAuth(null);
      clearDashboardCaches();
      setActiveWorkspaceId("");
    }
  };

  const hasPermission = useCallback(
    (permission: string) => Boolean(auth?.permissions.includes(permission)),
    [auth]
  );

  const activeWorkspace =
    auth?.workspaces.find((w) => w.id === activeWorkspaceId) ?? auth?.workspaces[0] ?? null;

  return (
    <AuthContext.Provider
      value={{
        loading,
        auth,
        activeWorkspace,
        setActiveWorkspaceId,
        hasPermission,
        login,
        register,
        logout,
        refresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
