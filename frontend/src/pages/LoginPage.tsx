import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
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
        className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]"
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

  // Employee access request fields
  const [orgs, setOrgs] = useState<PublicOrganizationOut[]>([]);
  const [orgSlug, setOrgSlug] = useState("");
  const [requestedRole, setRequestedRole] = useState<EmployeeRole>("Analyst");
  const [deptNote, setDeptNote] = useState("");
  const [avatarData, setAvatarData] = useState<string | null>(null);
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.warmup();
  }, []);

  useEffect(() => {
    if (!submitting) {
      setSlowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNotice(true), 4000);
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
      {/* Left Matte Obsidian Atmospheric Panel (Precision Horizon + Dot Matrix) */}
      <aside className="bg-horizon-hero cad-crosshair relative hidden flex-col justify-between overflow-hidden border-r border-white/10 p-10 text-[#f4f4f2] lg:col-span-5 lg:flex xl:p-14">
        <div className="bg-dot-matrix pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        <svg
          aria-hidden="true"
          viewBox="0 0 400 400"
          className="animate-orbit-slow pointer-events-none absolute -bottom-28 -right-24 h-[380px] w-[380px] opacity-[0.16]"
        >
          <circle cx="200" cy="200" r="160" fill="none" stroke="#ffffff" strokeWidth="1" strokeDasharray="4 10" />
          <circle cx="200" cy="200" r="115" fill="none" stroke="#f05537" strokeWidth="1" strokeDasharray="2 10" />
          <circle cx="360" cy="200" r="3" fill="#f05537" />
        </svg>

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 text-white">
            <NexoraLogoMark className="h-5 w-5" />
            <span className="font-mono-tech text-xs font-semibold tracking-[0.2em]">NEXORA</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs text-white/75 backdrop-blur-md transition-colors hover:border-white/30 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Home</span>
          </Link>
        </div>

        <div className="relative z-10 my-auto max-w-md py-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f05537]/40 bg-[#f05537]/12 px-3 py-1">
            <Lock className="h-3 w-3 text-[#f05537]" />
            <span className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.18em] text-[#ff866f]">
              Tenant-Isolated Access
            </span>
          </div>
          <h2 className="mt-5 text-4xl font-light leading-[1.08] tracking-[-0.03em] text-white">
            Every metric traced. Every decision{" "}
            <span className="font-medium gradient-text">auditable.</span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/65">
            Sign in to your organization&apos;s connected datasets, ETL quality studio, semantic KPIs,
            5 ML dashboards, and read-only AI Copilot.
          </p>
        </div>

        <div className="relative z-10 divide-y divide-white/10 border-t border-white/10 text-[11px]">
          {[
            ["HASHING", "PBKDF2-HMAC-SHA256 (600K)"],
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

      {/* Right Authentication Form Column */}
      <main className="relative flex flex-col justify-center px-6 py-10 sm:px-12 lg:col-span-7">
        <div className="absolute right-6 top-6 flex items-center gap-2">
          <Link
            to="/"
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
          >
            ← Home
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>

        <div className="animate-panel-in mx-auto w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-sm sm:p-8">
          <div className="mb-6 flex items-center gap-2 lg:hidden">
            <NexoraLogoMark className="h-5 w-5 text-[var(--text-primary)]" />
            <span className="font-mono-tech text-xs font-semibold tracking-[0.2em]">NEXORA</span>
          </div>

          <h1 className="text-2xl font-medium tracking-[-0.025em] text-[var(--text-primary)]">
            {mode === "login"
              ? "Sign in to your workspace"
              : mode === "employee"
                ? "Request employee access"
                : "Create your organization"}
          </h1>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            {mode === "login"
              ? "Enter your work credentials to continue."
              : mode === "employee"
                ? "Your Organization Owner/Admin must approve your request before sign-in."
                : "Provision an isolated organization and initial workspace."}
          </p>

          {/* Clean Pill Mode Switcher */}
          <div className="mt-6 grid grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-1 text-[11px] font-medium">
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
                className={`cursor-pointer rounded-lg px-2 py-2 transition-all ${
                  mode === m
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {requestSuccess ? (
            <div className="mt-6 space-y-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">Request Submitted</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{requestSuccess}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="inline-flex w-full cursor-pointer items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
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
                      placeholder="Acme Retail Group"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                    />
                    <AuthInput
                      label="Workspace"
                      name="workspaceName"
                      required
                      placeholder="Retail Analytics"
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                    />
                  </div>
                  <AuthInput
                    label="Full Name"
                    name="fullName"
                    required
                    placeholder="Jane Doe"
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
                        className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]"
                      >
                        Organization
                      </label>
                      {orgs.length > 0 ? (
                        <select
                          id="empOrg"
                          required
                          value={orgSlug}
                          onChange={(e) => setOrgSlug(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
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
                          placeholder="Company name or code"
                          value={orgSlug}
                          onChange={(e) => setOrgSlug(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                        />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="empRole"
                        className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]"
                      >
                        Requested Role
                      </label>
                      <select
                        id="empRole"
                        value={requestedRole}
                        onChange={(e) => setRequestedRole(e.target.value as EmployeeRole)}
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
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
                    placeholder="Rahul Sharma"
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
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <AuthInput
                label="Password"
                name="password"
                type="password"
                required
                minLength={mode === "login" ? 1 : 8}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              {mode === "employee" && (
                <>
                  <AuthInput
                    label="Employee ID / Department (Optional)"
                    name="deptNote"
                    placeholder="e.g. EMP-204 · BI & Analytics Team"
                    value={deptNote}
                    onChange={(e) => setDeptNote(e.target.value)}
                  />

                  <div className="space-y-1.5">
                    <span className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
                      Verification Photo (Optional, max 2 MB)
                    </span>
                    <div className="flex items-center gap-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-muted)] p-3">
                      {avatarData ? (
                        <>
                          <img
                            src={avatarData}
                            alt="Uploaded preview"
                            className="h-11 w-11 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                          />
                          <div className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                            Photo attached for approval.
                          </div>
                          <button
                            type="button"
                            onClick={() => setAvatarData(null)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </>
                      ) : (
                        <label className="flex w-full cursor-pointer items-center justify-center gap-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                          <Upload className="h-4 w-4 text-[var(--accent-primary)]" />
                          <span>Upload PNG, JPG, or WEBP photo</span>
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
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-600 dark:text-amber-300">
                  Server is waking up or restarting (Render free tier can take 50–60s). Please wait a moment…
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-110 disabled:pointer-events-none disabled:opacity-50"
                style={{ backgroundImage: "var(--accent-gradient)" }}
              >
                <span>
                  {submitting
                    ? mode === "employee"
                      ? "Submitting request..."
                      : "Authenticating..."
                    : mode === "login"
                      ? "Sign in"
                      : mode === "employee"
                        ? "Submit access request"
                        : "Create organization & sign in"}
                </span>
                <ArrowRight className="h-4 w-4" />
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
