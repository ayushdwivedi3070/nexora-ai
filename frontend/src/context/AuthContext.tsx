import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "../services/api";
import type { AuthContextData, Workspace } from "../types/platform";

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
  const [loading, setLoading] = useState(true);
  const [auth, setAuth] = useState<AuthContextData | null>(null);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>("");

  const applyContext = useCallback((ctx: AuthContextData) => {
    setAuth(ctx);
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
      setLoading(false);
      return;
    }
    try {
      const ctx = await api.me();
      applyContext(ctx);
    } catch {
      setStoredToken(null);
      setAuth(null);
    } finally {
      setLoading(false);
    }
  }, [applyContext]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setStoredToken(res.access_token);
    applyContext(res.context);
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
    } finally {
      setStoredToken(null);
      setAuth(null);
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
