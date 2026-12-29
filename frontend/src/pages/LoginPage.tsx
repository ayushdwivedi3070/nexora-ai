import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api, ApiError } from "../services/api";
import type { PublicOrganizationOut } from "../types/platform";
import { isNativeMobileApp } from "../utils/platform";
import { NexoraLogoMark } from "./HomePage";

type AuthMode = "login" | "employee" | "register";
type EmployeeRole = "Data Engineer" | "Analyst" | "Executive/Viewer";

function AuthInput({
  label,
  id,
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const inputId = id || props.name;
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]"
      >
        {label}
      </label>
      <input
        id={inputId}
        className={`w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20 ${className}`}
        {...props}
      />
    </div>
  );
}

export function LoginPage() {
  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = useState<AuthMode>(
    searchParams.get("mode") === "register"
      ? "register"
      : searchParams.get("mode") === "employee"
        ? "employee"
        : "login"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [orgName, setOrgName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("Retail Analytics");

  const [orgs, setOrgs] = useState<PublicOrganizationOut[]>([]);
  const [orgSlug, setOrgSlug] = useState("");
  const [requestedRole, setRequestedRole] = useState<EmployeeRole>("Analyst");
  const [deptNote, setDeptNote] = useState("");
  const [avatarData, setAvatarData] = useState<string | null>(null);
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isApp = isNativeMobileApp();

  useEffect(() => {
    api.warmup();
  }, []);

  useEffect(() => {
    if (!submitting) {
      setSlowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNotice(true), 8000);
    return () => window.clearTimeout(timer);
  }, [submitting]);

  useEffect(() => {
    if (mode !== "employee") return;
    void api
      .listPublicOrganizations()
      .then((list) => {
        setOrgs(list);
        if (list.length > 0 && !orgSlug) {
          setOrgSlug(list[0].slug);
        }
      })
      .catch(() => setOrgs([]));
  }, [mode, orgSlug]);

  const handlePhotoPick = (file: File) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Please upload a PNG, JPG, or WEBP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Profile image must be smaller than 2 MB.");
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAvatarData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRequestSuccess(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
        navigate("/overview", { replace: true });
      } else if (mode === "register") {
        await register({
          organization_name: orgName,
          workspace_name: workspaceName,
          full_name: fullName,
          email,
          password,
        });
        navigate("/overview", { replace: true });
      } else {
        const res = await api.requestEmployeeAccess({
          organization_slug: orgSlug.trim(),
          full_name: fullName,
          email,
          password,
          requested_role: requestedRole,
          department_note: deptNote.trim() || undefined,
          avatar_data: avatarData,
        });
        setRequestSuccess(res.message);
        setPassword("");
        setDeptNote("");
        setAvatarData(null);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to reach the authentication server.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setRequestSuccess(null);
  };

  return (
    <div className="font-display grid min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] lg:grid-cols-12">
      {/* Left Pure Black Authority Panel (HelloBonsai contrast) */}
      <aside className="bg-dot-matrix hidden flex-col justify-between border-r border-white/15 bg-[#000000] p-10 text-white lg:col-span-5 lg:flex xl:p-14">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 text-white">
            <NexoraLogoMark className="h-5 w-5" />
            <span className="font-mono-tech text-xs font-semibold tracking-[0.18em]">NEXORA</span>
          </Link>
          <Link
            to="/"
            className="interactive-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:border-white/35 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Home</span>
          </Link>
        </div>

        <div className="my-auto max-w-md py-12">
          <div className="font-mono-tech inline-flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.16em] text-[#22ad01]">
            <Lock className="h-3.5 w-3.5" />
            <span>Tenant-Isolated Access</span>
          </div>
          <h2 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-white">
            Governed data. <span className="text-[#22ad01]">Auditable</span> access.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/65">
            Sign in to connected datasets, cleaning pipelines, live KPIs, 5 ML dashboards, and read-only Copilot.
          </p>
        </div>

        <div className="divide-y divide-white/10 border-t border-white/10 text-[11px]">
          {[
            ["HASHING", "PBKDF2-SHA256 (600K)"],
            ["STAFF ACCESS", "Owner Approval Required"],
            ["ISOLATION", "Strict Org & RBAC Scope"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between py-3">
              <span className="font-mono-tech text-white/45">{k}</span>
              <span className="font-mono-tech text-white/90">{v}</span>
            </div>
          ))}
        </div>
      </aside>

      {/* Right Clean Auth Column (Native App Hero on mobile, clean form on desktop) */}
      <main className="safe-top safe-bottom relative flex min-h-screen flex-col justify-center bg-[var(--bg-surface)] px-6 py-10 sm:px-12 lg:col-span-7">
        <div className="absolute right-5 top-5 flex items-center gap-2 sm:right-6 sm:top-6">
          {!isApp && (
            <Link
              to="/"
              className="interactive-press rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
            >
              Home
            </Link>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            className="interactive-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>

        <div className="animate-panel-in mx-auto w-full max-w-md">
          {/* Bold Native Mobile App Brand Hero (replaces web Home link & top bar) */}
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#000000] shadow-md ring-1 ring-white/10">
              <NexoraLogoMark className="h-9 w-9 text-white" />
            </div>
            <div className="mt-4 text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)]">
              NEXORA <span className="text-[var(--accent-primary)]">AI</span>
            </div>
            <p className="mt-1 text-xs font-medium tracking-wide text-[var(--text-muted)]">
              Enterprise Intelligence Platform
            </p>
          </div>

          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl lg:text-left">
            {mode === "login"
              ? "Sign in"
              : mode === "employee"
                ? "Employee access"
                : "Create organization"}
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {mode === "login"
              ? "Enter your work credentials to continue."
              : mode === "employee"
                ? "Owner/Admin approval is required before first sign-in."
                : "Set up an isolated organization and initial workspace."}
          </p>

          {/* Underline Mode Switcher */}
          <div className="mt-6 grid grid-cols-3 border-b border-[var(--border-subtle)] text-xs font-medium">
            {(
              [
                ["login", "Sign in"],
                ["employee", "Employee join"],
                ["register", "New org"],
              ] as [AuthMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`interactive-press -mb-px cursor-pointer border-b-2 py-2.5 text-center transition-colors ${
                  mode === m
                    ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                    : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {requestSuccess ? (
            <div className="mt-6 space-y-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">Request submitted</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{requestSuccess}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="interactive-press inline-flex w-full cursor-pointer items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
              >
                Back to Sign in
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === "register" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <AuthInput
                      label="Organization"
                      name="orgName"
                      required
                      placeholder="Deccan Mart Retail"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                    />
                    <AuthInput
                      label="Workspace"
                      name="workspaceName"
                      required
                      placeholder="Retail Operations"
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                    />
                  </div>
                  <AuthInput
                    label="Full Name"
                    name="fullName"
                    required
                    placeholder="Priya Nair"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </>
              )}

              {mode === "employee" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="empOrg"
                        className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]"
                      >
                        Organization
                      </label>
                      {orgs.length > 0 ? (
                        <select
                          id="empOrg"
                          required
                          value={orgSlug}
                          onChange={(e) => setOrgSlug(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
                        >
                          {orgs.map((o) => (
                            <option key={o.slug} value={o.slug}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id="empOrg"
                          required
                          placeholder="Deccan Mart Retail"
                          value={orgSlug}
                          onChange={(e) => setOrgSlug(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
                        />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="empRole"
                        className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]"
                      >
                        Requested Role
                      </label>
                      <select
                        id="empRole"
                        value={requestedRole}
                        onChange={(e) => setRequestedRole(e.target.value as EmployeeRole)}
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
                      >
                        <option value="Data Engineer">Data Engineer</option>
                        <option value="Analyst">Analyst</option>
                        <option value="Executive/Viewer">Executive/Viewer</option>
                      </select>
                    </div>
                  </div>

                  <AuthInput
                    label="Full Name"
                    name="empFullName"
                    required
                    placeholder="Rohan Kulkarni"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </>
              )}

              <AuthInput
                label="Work Email"
                name="email"
                type="email"
                required
                placeholder="priya.nair@deccanmart.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <AuthInput
                label="Password"
                name="password"
                type="password"
                required
                minLength={mode === "login" ? 1 : 8}
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              {mode === "employee" && (
                <>
                  <AuthInput
                    label="Employee ID / Team (Optional)"
                    name="deptNote"
                    placeholder="EMP-204 · Finance Analytics"
                    value={deptNote}
                    onChange={(e) => setDeptNote(e.target.value)}
                  />

                  <div className="space-y-1.5">
                    <span className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Profile Photo (Optional, max 2 MB)
                    </span>
                    <div className="flex items-center gap-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-muted)] p-3">
                      {avatarData ? (
                        <>
                          <img
                            src={avatarData}
                            alt="Uploaded preview"
                            className="aspect-square h-11 w-11 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                          />
                          <div className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                            Photo ready for review.
                          </div>
                          <button
                            type="button"
                            onClick={() => setAvatarData(null)}
                            className="interactive-press inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </>
                      ) : (
                        <label className="flex w-full cursor-pointer items-center justify-center gap-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                          <Upload className="h-4 w-4 text-[var(--accent-primary)]" />
                          <span>Upload PNG, JPG, or WEBP</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handlePhotoPick(f);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </>
              )}

              {slowNotice && submitting && (
                <p className="text-center text-xs text-[var(--text-muted)]">
                  Still connecting to workspace. Please wait a moment…
                </p>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="interactive-press mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)] disabled:pointer-events-none disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {submitting
                    ? mode === "employee"
                      ? "Submitting…"
                      : "Signing in…"
                    : mode === "login"
                      ? "Sign in"
                      : mode === "employee"
                        ? "Submit request"
                        : "Create organization"}
                </span>
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>
          )}

          <div className="mt-6 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--text-muted)]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <span>Backend-enforced RBAC &amp; Owner approval workflow.</span>
          </div>
        </div>
      </main>
    </div>
  );
}
