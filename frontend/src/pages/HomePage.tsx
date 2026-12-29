import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Database,
  GitBranch,
  Layers,
  Lock,
  Minus,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Terminal,
  UserCheck,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";

function useReveal() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return { ref, visible };
}

function Reveal({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const { ref, visible } = useReveal();
  return (
    <div ref={ref} className={`reveal-section ${visible ? "is-visible" : ""} ${className}`}>
      {children}
    </div>
  );
}

interface StageItem {
  code: string;
  label: string;
  title: string;
  description: string;
  endpoint: string;
  specs: string[];
  trace: { label: string; value: string }[];
}

const WORKFLOW_STAGES: StageItem[] = [
  {
    code: "01",
    label: "Connect",
    title: "Unified data ingestion",
    description:
      "Multi-sheet Excel workbooks, CSVs, PostgreSQL databases, and SSRF-hardened REST APIs land in immutable Bronze storage with SHA-256 tracking.",
    endpoint: "POST /api/v1/uploads/inspect",
    specs: [
      "Fernet-encrypted credentials at rest",
      "SSRF blocks private & link-local networks",
      "Bounded previews before commit",
    ],
    trace: [
      { label: "SOURCE_TYPES", value: "CSV · XLSX · POSTGRES · REST" },
      { label: "STORAGE_LAYER", value: "bronze_rows (immutable)" },
      { label: "UPLOAD_LIMIT", value: "25 MB / 50,000 rows" },
      { label: "CREDENTIAL_MASK", value: "ENFORCED" },
    ],
  },
  {
    code: "02",
    label: "Prepare",
    title: "Profiling & DAG cleaning",
    description:
      "Catch duplicates, nulls, and outliers before analysis. Map raw columns to canonical metrics and run AST-validated pipeline graphs.",
    endpoint: "POST /api/v1/data-engineering/pipelines/{id}/execute",
    specs: [
      "Cycle-detected topological DAG runner",
      "AST expression parser (zero eval())",
      "Quarantine routing preserves rejected rows",
    ],
    trace: [
      { label: "PIPELINE_NODES", value: "10 node types" },
      { label: "DATA_LAYERS", value: "Bronze → Silver → Gold" },
      { label: "NET_REV_RULE", value: "EXPLICIT_CONFIRMATION" },
      { label: "LINEAGE_MODE", value: "Dataset-level tracked" },
    ],
  },
  {
    code: "03",
    label: "Analyze",
    title: "Governed KPI analytics",
    description:
      "Explore Executive, Sales, Financial, Customer, and Product metrics with dimension filters, drill-downs, and live FX conversion.",
    endpoint: "GET /api/v1/analytics/dashboard",
    specs: [
      "Missing inputs marked Unavailable, never 0",
      "Live spot exchange rates with cache",
      "Permission-gated CSV & XLSX exports",
    ],
    trace: [
      { label: "SEMANTIC_LAYER", value: "10 governed KPIs" },
      { label: "FILTER_ENGINE", value: "Dynamic dimension scan" },
      { label: "EXPORT_AUDIT", value: "LOGGED" },
      { label: "FABRICATED_VALS", value: "0 (BLOCKED)" },
    ],
  },
  {
    code: "04",
    label: "Predict",
    title: "Built-in ML forecasting",
    description:
      "Dedicated Sales, Demand, Segments, Anomaly, and Churn views with chronological 80/20 splits and RMSE/MAE/R² diagnostics.",
    endpoint: "POST /api/v1/ml/experiments/train",
    specs: [
      "Automated target leakage checks",
      "Chronological time-series splits",
      "Versioned registry with approval gates",
    ],
    trace: [
      { label: "ALGORITHMS", value: "Ridge · RF · KMeans · IForest" },
      { label: "SPLIT_STRATEGY", value: "Chronological 80/20" },
      { label: "INFERENCE_TAG", value: "is_estimate = true" },
      { label: "ARTIFACTS", value: "Private org-scoped disk" },
    ],
  },
  {
    code: "05",
    label: "Decide",
    title: "Copilot & approvals",
    description:
      "Ask questions in English, Hindi, or Hinglish via a read-only SQL sandbox, run Welch's t-tests, and manage staff approvals.",
    endpoint: "POST /api/v1/copilot/conversations/{id}/messages",
    specs: [
      "SELECT-only SQL sandbox (query_only = ON)",
      "Owner approval gate for new employees",
      "What-if scenarios never alter live rows",
    ],
    trace: [
      { label: "COPILOT_LANGS", value: "EN · HI · Hinglish" },
      { label: "STAT_TEST", value: "Welch t-test (n ≥ 5)" },
      { label: "SQL_ROW_LIMIT", value: "100 rows max" },
      { label: "AUDIT_EVENTS", value: "ALL SENSITIVE OPS" },
    ],
  },
];

const CAPABILITIES = [
  {
    index: "01",
    icon: Database,
    title: "Medallion Architecture",
    tag: "DATA ENGINEERING",
    body: "Separate raw Bronze ingestion, cleaned Silver tables, and Gold analytics outputs with explicit dataset lineage and quarantined rejected rows.",
  },
  {
    index: "02",
    icon: Layers,
    title: "Semantic Metrics & FX",
    tag: "ANALYTICS",
    body: "Standardize gross revenue, net revenue, AOV, and gross margin across teams with live spot currency conversion and honest Unavailable states.",
  },
  {
    index: "03",
    icon: Terminal,
    title: "Read-Only SQL Copilot",
    tag: "AI COPILOT",
    body: "Ask business questions in English, Hindi, or Hinglish. Queries execute inside a SELECT-only tenant sandbox with inline tables and charts.",
  },
  {
    index: "04",
    icon: GitBranch,
    title: "5 ML Dashboards",
    tag: "PREDICTIVE ML",
    body: "Sales Forecasting, Product Demand, Customer Segments, Anomaly Detection, and Churn Readiness with embedded trainers and plain backtests.",
  },
  {
    index: "05",
    icon: UserCheck,
    title: "Staff Access Approvals",
    tag: "ACCESS CONTROL",
    body: "Employees request access with optional photo verification. Accounts stay pending until an Owner or Admin reviews and approves their role.",
  },
  {
    index: "06",
    icon: ShieldCheck,
    title: "Tenant Security & Audits",
    tag: "GOVERNANCE",
    body: "PBKDF2-SHA256 (600K) password hashing, Fernet-encrypted secrets, SSRF connector protection, session revocation, and immutable audit logs.",
  },
];

export function NexoraLogoMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" strokeWidth="1.5" opacity="0.9" />
      <path d="M7.5 16.5V7.5L16.5 16.5V7.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16.5" cy="7.5" r="2" fill="var(--accent-primary)" />
    </svg>
  );
}

export function HomePage() {
  const { theme, toggleTheme } = useTheme();
  const [activeStage, setActiveStage] = useState(0);
  const [openAcc, setOpenAcc] = useState<number>(0);
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const total = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      setScrollPct(Math.min(100, Math.max(0, (window.scrollY / total) * 100)));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const stage = WORKFLOW_STAGES[activeStage];

  return (
    <div className="font-display relative min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Top solid primary scroll progress hairline */}
      <div className="fixed left-0 top-0 z-50 h-[2px] w-full bg-transparent">
        <div
          className="h-full bg-[var(--accent-primary)] transition-[width] duration-75"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {/* Clean Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5 text-[var(--text-primary)]">
            <NexoraLogoMark className="h-5 w-5" />
            <span className="font-mono-tech text-xs font-semibold tracking-[0.18em]">NEXORA</span>
          </Link>

          <nav aria-label="Landing navigation" className="hidden items-center gap-8 text-xs font-medium text-[var(--text-secondary)] md:flex">
            <a href="#workflow" className="transition-colors hover:text-[var(--text-primary)]">
              Pipeline
            </a>
            <a href="#capabilities" className="transition-colors hover:text-[var(--text-primary)]">
              Capabilities
            </a>
            <a href="#security" className="transition-colors hover:text-[var(--text-primary)]">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              className="interactive-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <Link
              to="/login"
              className="interactive-press hidden rounded-lg px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              to="/login?mode=register"
              className="interactive-press inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)]"
            >
              <span>Get started</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Solid Matte Dark Hero */}
      <section className="bg-dot-matrix border-b border-white/10 bg-[#0e1014] text-white">
        <div className="mx-auto max-w-6xl px-5 pb-20 pt-20 sm:px-8 sm:pb-24 sm:pt-28">
          <div className="animate-panel-in grid items-end gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="font-mono-tech inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent-primary)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
                Enterprise Analytics Platform
              </div>
              <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-6xl">
                Clear data.{" "}
                <span className="text-[var(--accent-primary)]">Smarter decisions.</span>
              </h1>
            </div>

            <div className="lg:col-span-5 lg:pb-1">
              <p className="text-sm leading-relaxed text-white/70 sm:text-base">
                Connect sources, clean datasets, track governed KPIs, run 5 ML dashboards,
                and query safely with a read-only AI Copilot.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/login?mode=register"
                  className="interactive-press inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)]"
                >
                  <span>Create workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login?mode=employee"
                  className="interactive-press inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-2.5 text-sm font-medium text-white hover:border-white/40 hover:bg-white/[0.06]"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Employee join</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Flat Hairline Trust Strip (no heavy nested cards) */}
          <div className="mt-16 grid gap-8 border-t border-white/10 pt-8 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["01", "Medallion Layers", "Immutable Bronze, Silver, and Gold datasets."],
              ["02", "5 RBAC Roles", "Owner approval required for new staff."],
              ["03", "5 ML Dashboards", "Forecasting, demand, segments, anomalies, churn."],
              ["04", "Honest KPIs", "Missing fields stay Unavailable, never zero."],
            ].map(([num, title, desc]) => (
              <div key={num} className="space-y-1.5">
                <div className="font-mono-tech text-[11px] font-medium text-[var(--accent-primary)]">{num}</div>
                <div className="text-sm font-semibold text-white">{title}</div>
                <p className="text-xs leading-relaxed text-white/60">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 01 — How It Works (Flat Tabs + Single Spec Panel) */}
      <section id="workflow" className="border-b border-[var(--border-subtle)] bg-[var(--bg-app)] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent-primary)]">
                  01 / Pipeline
                </p>
                <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
                  How it works
                </h2>
              </div>
              <span className="font-mono-tech text-xs text-[var(--text-muted)]">
                Stage {stage.code} of 05
              </span>
            </div>

            {/* Clean Underline Tab Bar instead of 5 heavy cards */}
            <div className="mt-10 flex flex-wrap gap-1 border-b border-[var(--border-subtle)]">
              {WORKFLOW_STAGES.map((item, idx) => {
                const isActive = idx === activeStage;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setActiveStage(idx)}
                    className={`interactive-press -mb-px cursor-pointer border-b-2 px-4 py-3 text-xs font-medium transition-colors sm:px-5 sm:text-sm ${
                      isActive
                        ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                        : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="font-mono-tech mr-2 text-[11px] text-[var(--accent-primary)]">{item.code}</span>
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Single Clean Spec Surface */}
            <div
              key={stage.code}
              className="animate-panel-in mt-8 grid gap-10 lg:grid-cols-12"
            >
              <div className="lg:col-span-7">
                <code className="font-mono-tech inline-block rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] text-[var(--accent-primary)]">
                  {stage.endpoint}
                </code>
                <h3 className="mt-4 text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                  {stage.title}
                </h3>
                <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
                  {stage.description}
                </p>
                <ul className="mt-6 space-y-2.5">
                  {stage.specs.map((spec) => (
                    <li key={spec} className="flex items-center gap-2.5 text-sm text-[var(--text-primary)]">
                      <Check className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-5">
                <div className="font-mono-tech mb-3 text-[10px] font-medium uppercase tracking-[0.16em] text-[var(--text-muted)]">
                  Runtime Spec
                </div>
                <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
                  {stage.trace.map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-4 py-3 text-xs">
                      <span className="font-mono-tech text-[var(--text-muted)]">{row.label}</span>
                      <span className="font-mono-tech text-right font-medium text-[var(--text-primary)]">
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Section 02 — Core Capabilities (Open Hairline Accordion, Zero Box Soup) */}
      <section id="capabilities" className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="grid items-start gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4 lg:sticky lg:top-24">
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent-primary)]">
                  02 / Capabilities
                </p>
                <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
                  Core capabilities
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Every layer—ingestion, cleaning, analytics, ML, and approvals—runs in one auditable platform.
                </p>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] lg:col-span-8">
                {CAPABILITIES.map((item, idx) => {
                  const Icon = item.icon;
                  const isOpen = openAcc === idx;
                  return (
                    <div key={item.index}>
                      <button
                        type="button"
                        onClick={() => setOpenAcc(isOpen ? -1 : idx)}
                        className="interactive-press flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left"
                      >
                        <div className="flex items-center gap-4">
                          <span className="font-mono-tech w-6 text-xs text-[var(--text-muted)]">
                            {item.index}
                          </span>
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-colors ${
                              isOpen ? "text-[var(--accent-primary)]" : "text-[var(--text-secondary)]"
                            }`}
                          />
                          <div>
                            <div className="text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                              {item.title}
                            </div>
                            <div className="font-mono-tech text-[10px] tracking-[0.1em] text-[var(--text-muted)]">
                              {item.tag}
                            </div>
                          </div>
                        </div>
                        <span className="text-[var(--text-secondary)]">
                          {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="animate-panel-in pb-5 pl-14 pr-6 text-sm leading-relaxed text-[var(--text-secondary)]">
                          {item.body}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Section 03 — Security By Design (Clean Hairline Grid on Dark Surface) */}
      <section id="security" className="border-b border-white/10 bg-[#0e1014] py-20 text-white sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="grid gap-12 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent-primary)]">
                  03 / Security
                </p>
                <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-white">
                  Security by design
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-white/65">
                  Every API endpoint is authenticated, tenant-scoped, and authorized on the backend.
                </p>
              </div>

              <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:col-span-8">
                {[
                  [Lock, "PBKDF2-SHA256 (600K)", "Salted password hashing with server-side session revocation."],
                  [ShieldCheck, "Fernet Encryption", "External database and API credentials stay encrypted at rest."],
                  [Database, "SSRF Defense", "REST connectors block private, loopback, and metadata IPs."],
                  [Terminal, "Read-Only SQL", "Copilot runs SELECT-only queries inside an isolated sandbox."],
                ].map(([IconComp, title, desc]) => {
                  const Icon = IconComp as React.ComponentType<{ className?: string }>;
                  return (
                    <div key={String(title)} className="border-t border-white/12 pt-5">
                      <Icon className="h-4 w-4 text-[var(--accent-primary)]" />
                      <div className="mt-3 font-mono-tech text-xs font-semibold text-white">{String(title)}</div>
                      <p className="mt-1.5 text-xs leading-relaxed text-white/60">{String(desc)}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Clean Footer CTA & Links */}
      <footer className="bg-[var(--bg-app)] py-16 text-[var(--text-primary)]">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-6 border-b border-[var(--border-subtle)] pb-12 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
                Start with Nexora
              </h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Create an isolated workspace or request employee access.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/login"
                className="interactive-press rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
              >
                Sign in
              </Link>
              <Link
                to="/login?mode=register"
                className="interactive-press inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)]"
              >
                <span>Create workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="mt-10 grid gap-8 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2.5">
                <NexoraLogoMark className="h-4 w-4 text-[var(--text-primary)]" />
                <span className="font-mono-tech text-xs font-semibold tracking-[0.18em]">NEXORA AI</span>
              </div>
              <p className="mt-2.5 max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
                Enterprise Intelligence &amp; Decision Platform for analytics, ML forecasting, and governed AI.
              </p>
            </div>
            <div>
              <div className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Platform
              </div>
              <div className="mt-3 flex flex-col gap-2 text-xs text-[var(--text-secondary)]">
                <a href="#workflow" className="hover:text-[var(--text-primary)]">Pipeline</a>
                <a href="#capabilities" className="hover:text-[var(--text-primary)]">Capabilities</a>
                <a href="#security" className="hover:text-[var(--text-primary)]">Security</a>
              </div>
            </div>
            <div>
              <div className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Access
              </div>
              <div className="mt-3 flex flex-col gap-2 text-xs text-[var(--text-secondary)]">
                <Link to="/login" className="hover:text-[var(--text-primary)]">Sign in</Link>
                <Link to="/login?mode=employee" className="hover:text-[var(--text-primary)]">Employee join</Link>
                <Link to="/login?mode=register" className="hover:text-[var(--text-primary)]">Create workspace</Link>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
