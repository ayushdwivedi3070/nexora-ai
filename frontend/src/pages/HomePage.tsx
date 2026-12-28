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
      { threshold: 0.12 }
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
    title: "Ingest spreadsheets, databases, and APIs without exposing credentials.",
    description:
      "Multi-sheet Excel workbooks, CSVs, PostgreSQL connections, and SSRF-hardened REST connectors flow into immutable Bronze storage with SHA-256 tracking and schema inference.",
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
    title: "Profile quality, map canonical fields, and run DAG pipelines safely.",
    description:
      "Catch duplicates, nulls, and IQR outliers before analysis. Map raw columns to approved business definitions and transform records through an AST-validated pipeline graph.",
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
    title: "Every KPI traces directly to a documented formula and source.",
    description:
      "Explore Executive, Sales, Financial, Customer, and Product analytics with dynamic dimension filters, period comparisons, drill-down tables, and live FX display conversion.",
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
    title: "Validate data readiness first. Compare candidates against baselines.",
    description:
      "Dedicated Sales, Demand, Segmentation, Anomaly, and Churn views backed by chronological 80/20 splits, RMSE/MAE/R² diagnostics, and explicit non-causal notes.",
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
    title: "Investigate variance, approve employee access, and track actions.",
    description:
      "Combine a multilingual Copilot backed by read-only SQL, Welch's t-test investigations, RBAC-gated approvals, staff onboarding with photo verification, and scenario simulations.",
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

const ACCORDION_CAPABILITIES = [
  {
    index: "01",
    icon: Database,
    title: "Medallion Data Architecture",
    tag: "DATA ENGINEERING",
    body: "Separate raw Bronze ingestion, cleaned Silver tables, and business-ready Gold outputs with explicit dataset lineage and quarantined rejected rows.",
  },
  {
    index: "02",
    icon: Layers,
    title: "Governed Semantic Metrics & Live FX",
    tag: "ANALYTICS",
    body: "Standardize gross revenue, net revenue, AOV, and gross margin across every team. Convert currencies live on demand while keeping missing inputs honestly marked Unavailable.",
  },
  {
    index: "03",
    icon: Terminal,
    title: "Multilingual Read-Only SQL Copilot",
    tag: "AI COPILOT",
    body: "Ask business questions in English, Hindi, or Hinglish. Queries execute strictly inside a validated SELECT-only tenant sandbox with inline evidence tables and charts.",
  },
  {
    index: "04",
    icon: GitBranch,
    title: "5 Dedicated ML & Forecasting Dashboards",
    tag: "PREDICTIVE ML",
    body: "Sales & Revenue Forecasting, Product Demand, Customer Segments, Anomaly Detection, and Churn Readiness—each with its own embedded model trainer and plain-English backtests.",
  },
  {
    index: "05",
    icon: UserCheck,
    title: "Employee Join & Owner Approval Workflow",
    tag: "ACCESS CONTROL",
    body: "Staff can request access with optional photo verification. Accounts stay pending until an Organization Owner or Administrator explicitly reviews and approves their RBAC role.",
  },
  {
    index: "06",
    icon: ShieldCheck,
    title: "Tenant-Isolated Security & Audit Trails",
    tag: "GOVERNANCE",
    body: "PBKDF2-SHA256 (600K) password hashing, Fernet-encrypted credentials, SSRF connector defenses, server-side session revocation, and immutable audit logs.",
  },
];

export function NexoraLogoMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" strokeWidth="1.5" opacity="0.85" />
      <path d="M7.5 16.5V7.5L16.5 16.5V7.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16.5" cy="7.5" r="1.9" fill="#2dd4bf" />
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
    <div className="font-display relative min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] selection:bg-[#2dd4bf]/30">
      {/* Binaery-inspired Top Scroll Progress Hairline */}
      <div className="fixed left-0 top-0 z-50 h-[2px] w-full bg-transparent">
        <div
          className="h-full transition-[width] duration-75"
          style={{
            width: `${scrollPct}%`,
            backgroundImage: "linear-gradient(90deg, #2dd4bf 0%, #38bdf8 60%, #60a5fa 100%)",
          }}
        />
      </div>

      {/* Ombrel-inspired Calibrated Right-Edge Telemetry Ruler (Desktop only) */}
      <aside
        aria-hidden="true"
        className="pointer-events-none fixed right-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-end gap-2.5 xl:flex"
      >
        <div className="font-mono-tech rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-2 py-0.5 text-[9px] font-medium text-[var(--accent-primary)] backdrop-blur-md">
          {Math.round(scrollPct).toString().padStart(2, "0")}%
        </div>
        {[0, 20, 40, 60, 80, 100].map((tick) => {
          const active = scrollPct >= tick - 8;
          return (
            <div key={tick} className="flex items-center gap-1.5">
              <span className="font-mono-tech text-[8px] text-[var(--text-muted)]">{tick}</span>
              <span
                className={`h-px transition-all ${
                  active ? "w-5 bg-[var(--accent-primary)]" : "w-2.5 bg-[var(--border-strong)]"
                }`}
              />
            </div>
          );
        })}
      </aside>

      {/* Cody Brown + Binaery Floating Translucent Glass Pill Header */}
      <header className="sticky top-0 z-40 px-4 pt-4 sm:px-6">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-4 shadow-sm backdrop-blur-xl sm:px-5">
          <Link to="/" className="flex items-center gap-2.5 text-[var(--text-primary)]">
            <NexoraLogoMark className="h-5 w-5" />
            <span className="font-mono-tech text-xs font-semibold tracking-[0.2em]">NEXORA</span>
          </Link>

          <nav aria-label="Landing navigation" className="hidden items-center gap-7 text-xs font-medium text-[var(--text-secondary)] md:flex">
            <a href="#workflow" className="transition-colors hover:text-[var(--text-primary)]">
              Workflow
            </a>
            <a href="#capabilities" className="transition-colors hover:text-[var(--text-primary)]">
              Capabilities
            </a>
            <a href="#security" className="transition-colors hover:text-[var(--text-primary)]">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
            <Link
              to="/login"
              className="hidden px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:inline-block"
            >
              Sign in
            </Link>
            <Link
              to="/login?mode=register"
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-[var(--accent-fg)] shadow-sm transition-all hover:brightness-110"
              style={{ backgroundImage: "var(--accent-gradient)" }}
            >
              <span>Get started</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Editorial Hero (Ombrel mist/ink authority + Binaery gradient focus) */}
      <section className="bg-architectural-grid bg-ambient-radial relative border-b border-[var(--border-subtle)]">
        <div className="mx-auto max-w-6xl px-5 pb-20 pt-20 sm:px-8 sm:pb-24 sm:pt-28">
          <div className="animate-panel-in max-w-4xl">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-3.5 py-1.5 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
              <span className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--text-secondary)]">
                Enterprise Intelligence &amp; Decision Platform
              </span>
            </div>

            <h1 className="mt-7 text-4xl font-semibold leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] sm:text-6xl lg:text-[68px]">
              Turn raw business data into{" "}
              <span className="font-editorial font-normal italic gradient-text">governed</span>{" "}
              decisions.
            </h1>

            <p className="mt-6 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
              One trustworthy workspace uniting data ingestion, ETL quality pipelines, live analytics,
              5 dedicated ML forecasting dashboards, and a read-only AI Copilot—with strict tenant isolation.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link
                to="/login?mode=register"
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-[var(--accent-fg)] shadow-md transition-all hover:brightness-110"
                style={{ backgroundImage: "var(--accent-gradient)" }}
              >
                <span>Create organization</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login?mode=employee"
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/80 px-5 py-3 text-sm font-medium text-[var(--text-primary)] backdrop-blur-md transition-colors hover:border-[var(--accent-primary)]"
              >
                <UserCheck className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>Employee join</span>
              </Link>
            </div>
          </div>

          {/* Cody Brown-inspired Rounded Bento Trust & Architecture Rail */}
          <div className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["01 / ARCHITECTURE", "Bronze → Silver → Gold", "Immutable raw ingestion & tracked lineage."],
              ["02 / ACCESS CONTROL", "5 RBAC Roles + Approvals", "Owner verifies every employee join request."],
              ["03 / PREDICTIVE ML", "5 Dedicated Dashboards", "Revenue, demand, segments, anomalies & churn."],
              ["04 / DATA INTEGRITY", "Zero Fabricated KPIs", "Missing inputs marked Unavailable transparently."],
            ].map(([code, title, sub]) => (
              <div
                key={code}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 p-5 backdrop-blur-md transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="font-mono-tech text-[10px] font-medium tracking-[0.14em] text-[var(--accent-primary)]">
                  {code}
                </div>
                <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">{title}</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive 5-Stage Pipeline Command Center (Ombrel spec table + Kestrel rhythm) */}
      <section id="workflow" className="border-b border-[var(--border-subtle)] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.2em] text-[var(--accent-primary)]">
                  01 / System Journey
                </p>
                <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
                  From raw file to approved{" "}
                  <span className="font-editorial font-normal italic text-[var(--accent-primary)]">decision.</span>
                </h2>
              </div>
              <span className="font-mono-tech rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-[10px] text-[var(--text-muted)]">
                STAGE {stage.code} / 05
              </span>
            </div>

            {/* Pill Stage Switcher */}
            <div className="mt-10 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {WORKFLOW_STAGES.map((item, idx) => {
                const isActive = idx === activeStage;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setActiveStage(idx)}
                    className={`cursor-pointer rounded-xl border px-4 py-3.5 text-left transition-all ${
                      isActive
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <div
                      className={`font-mono-tech text-[10px] tracking-[0.16em] ${
                        isActive ? "text-[var(--accent-primary)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {item.code}
                    </div>
                    <div className="mt-1 text-sm font-semibold">{item.label}</div>
                  </button>
                );
              })}
            </div>

            {/* Spec Card Panel */}
            <div
              key={stage.code}
              className="animate-panel-in mt-4 grid overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm lg:grid-cols-12"
            >
              <div className="p-7 sm:p-9 lg:col-span-7">
                <div className="font-mono-tech inline-flex rounded-full border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] px-3 py-1 text-[10px] text-[var(--accent-primary)]">
                  {stage.endpoint}
                </div>
                <h3 className="mt-5 text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                  {stage.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">{stage.description}</p>
                <ul className="mt-6 space-y-2.5">
                  {stage.specs.map((spec) => (
                    <li key={spec} className="flex items-center gap-2.5 text-sm text-[var(--text-primary)]">
                      <Check className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-7 sm:p-9 lg:col-span-5 lg:border-l lg:border-t-0">
                <div className="font-mono-tech mb-5 text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--text-muted)]">
                  Runtime Specification
                </div>
                <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
                  {stage.trace.map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-4 py-3.5 text-xs">
                      <span className="font-mono-tech text-[var(--text-muted)]">{row.label}</span>
                      <span className="font-mono-tech text-right font-medium text-[var(--text-primary)]">
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-7 flex gap-1.5">
                  {WORKFLOW_STAGES.map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 flex-1 rounded-full transition-colors ${
                        i <= activeStage ? "bg-[var(--accent-primary)]" : "bg-[var(--border-strong)]"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Cody Brown-inspired Expandable Hairline Accordion Capabilities */}
      <section id="capabilities" className="border-b border-[var(--border-subtle)] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.2em] text-[var(--accent-primary)]">
                  02 / Capabilities
                </p>
                <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
                  Engineered for real teams &amp; executive trust.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Every layer—from raw ingestion to employee approvals—works as one unified, auditable platform.
                </p>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] lg:col-span-8">
                {ACCORDION_CAPABILITIES.map((item, idx) => {
                  const Icon = item.icon;
                  const isOpen = openAcc === idx;
                  return (
                    <div key={item.index} className="transition-colors">
                      <button
                        type="button"
                        onClick={() => setOpenAcc(isOpen ? -1 : idx)}
                        className="flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left"
                      >
                        <div className="flex items-center gap-4">
                          <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">{item.index}</span>
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              isOpen
                                ? "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div>
                            <div className="text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                              {item.title}
                            </div>
                            <div className="font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                              {item.tag}
                            </div>
                          </div>
                        </div>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                          {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="animate-panel-in pb-5 pl-[3.75rem] pr-10 text-sm leading-relaxed text-[var(--text-secondary)]">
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

      {/* Ombrel-inspired Deep Ink-Navy Security Authority Band */}
      <section
        id="security"
        className="border-b border-white/10 bg-[#0b1218] py-20 text-[#f1f5f9] sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="grid gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.2em] text-[#2dd4bf]">
                  03 / Security &amp; Integrity
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-white sm:text-4xl">
                  Built on{" "}
                  <span className="font-editorial font-normal italic text-[#2dd4bf]">verifiable</span>{" "}
                  controls.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[#9fb0c0]">
                  Every request is authenticated, tenant-scoped, and authorized on the backend.
                  UI visibility is never relied upon as a security boundary.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
                {[
                  [Lock, "PBKDF2-SHA256 (600K)", "Salted password hashing with server-side JWT session revocation."],
                  [ShieldCheck, "Fernet Encryption", "External database and API credentials are encrypted at rest and masked."],
                  [Database, "SSRF Defense", "REST connectors block loopback, private, and cloud metadata IP ranges."],
                  [Terminal, "Read-Only SQL Sandbox", "Copilot queries validate SELECT-only syntax inside an isolated tenant scope."],
                ].map(([IconComp, title, desc]) => {
                  const Icon = IconComp as React.ComponentType<{ className?: string }>;
                  return (
                    <div
                      key={String(title)}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm transition-colors hover:border-[#2dd4bf]/40"
                    >
                      <Icon className="h-4 w-4 text-[#2dd4bf]" />
                      <div className="mt-3 font-mono-tech text-xs font-semibold text-white">{String(title)}</div>
                      <p className="mt-2 text-xs leading-relaxed text-[#9fb0c0]">{String(desc)}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Final CTA & Minimal Footer */}
      <footer className="py-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 sm:flex-row sm:items-center sm:p-10">
            <div>
              <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-3xl">
                Ready to govern your data?
              </h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Create an isolated organization workspace or request employee access with admin approval.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/login"
                className="rounded-full border border-[var(--border-strong)] px-5 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
              >
                Sign in
              </Link>
              <Link
                to="/login?mode=register"
                className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-[var(--accent-fg)] shadow-sm transition-all hover:brightness-110"
                style={{ backgroundImage: "var(--accent-gradient)" }}
              >
                <span>Create organization</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6 text-xs text-[var(--text-muted)]">
            <div className="flex items-center gap-2.5">
              <NexoraLogoMark className="h-4 w-4 text-[var(--text-primary)]" />
              <span className="font-mono-tech font-semibold tracking-[0.16em] text-[var(--text-primary)]">
                NEXORA AI
              </span>
            </div>
            <span className="font-mono-tech text-[10px] tracking-[0.12em]">
              ENTERPRISE INTELLIGENCE &amp; DECISION PLATFORM
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
