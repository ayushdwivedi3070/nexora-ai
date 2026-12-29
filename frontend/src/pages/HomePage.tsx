import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Database,
  GitBranch,
  Layers,
  Lock,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Terminal,
  UserCheck,
  X,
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
  shortDesc: string;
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
    shortDesc: "CSV, XLSX, Postgres & REST",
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
    shortDesc: "Profiling, mapping & DAG ETL",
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
    shortDesc: "Governed KPIs & live FX",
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
    shortDesc: "5 embedded ML dashboards",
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
    shortDesc: "Copilot, stats & approvals",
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
    bullets: [
      "Immutable raw upload hashing (SHA-256)",
      "Cascade source cleanup keeps workspaces clean",
      "Zero eval() AST transform expressions",
    ],
  },
  {
    index: "02",
    icon: Layers,
    title: "Governed Semantic Metrics & Live FX",
    tag: "ANALYTICS",
    body: "Standardize gross revenue, net revenue, AOV, and gross margin across every team. Convert currencies live on demand while keeping missing inputs honestly marked Unavailable.",
    bullets: [
      "10 formula-backed semantic KPIs",
      "Cached live spot FX conversion",
      "Dimension filtering & drill-down exports",
    ],
  },
  {
    index: "03",
    icon: Terminal,
    title: "Multilingual Read-Only SQL Copilot",
    tag: "AI COPILOT",
    body: "Ask business questions in English, Hindi, or Hinglish. Queries execute strictly inside a validated SELECT-only tenant sandbox with inline evidence tables and charts.",
    bullets: [
      "SELECT-only sandbox (max 100 rows)",
      "English, Hindi & Hinglish prompt support",
      "Strict tenant & workspace query isolation",
    ],
  },
  {
    index: "04",
    icon: GitBranch,
    title: "5 Dedicated ML & Forecasting Dashboards",
    tag: "PREDICTIVE ML",
    body: "Sales & Revenue Forecasting, Product Demand, Customer Segments, Anomaly Detection, and Churn Readiness—each with its own embedded model trainer and plain-English backtests.",
    bullets: [
      "Actual vs AI Forecast backtest charts",
      "No-JSON Quick Prediction calculators",
      "Role-aware Analyst & Owner access",
    ],
  },
  {
    index: "05",
    icon: UserCheck,
    title: "Employee Join & Owner Approval Workflow",
    tag: "ACCESS CONTROL",
    body: "Staff can request access with optional photo verification. Accounts stay pending until an Organization Owner or Administrator explicitly reviews, approves, or removes them.",
    bullets: [
      "Optional PNG/JPG/WEBP photo verification",
      "Pending queue with history toggle & alerts",
      "One-click member removal & session revocation",
    ],
  },
  {
    index: "06",
    icon: ShieldCheck,
    title: "Tenant-Isolated Security & Audit Trails",
    tag: "GOVERNANCE",
    body: "PBKDF2-SHA256 (600K) password hashing, Fernet-encrypted credentials, SSRF connector defenses, server-side session revocation, and immutable audit logs.",
    bullets: [
      "Backend-enforced RBAC on every endpoint",
      "Encrypted connector secrets at rest",
      "Immutable audit history for sensitive ops",
    ],
  },
];

export function NexoraLogoMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" strokeWidth="1.5" opacity="0.88" />
      <path d="M7.5 16.5V7.5L16.5 16.5V7.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16.5" cy="7.5" r="2" fill="#f05537" />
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
    <div className="font-display relative min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] selection:bg-[#f05537]/25">
      {/* Top Signal Scroll Hairline */}
      <div className="fixed left-0 top-0 z-50 h-[2px] w-full bg-transparent">
        <div
          className="h-full transition-[width] duration-75"
          style={{
            width: `${scrollPct}%`,
            backgroundImage: "linear-gradient(90deg, #f05537 0%, #e59a24 100%)",
          }}
        />
      </div>

      {/* Floating Translucent Pill Dock Navbar (Pouya style) */}
      <header className="fixed left-0 right-0 top-0 z-40 px-4 pt-4 sm:px-6">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full border border-white/12 bg-[#111214]/78 px-4 text-white shadow-lg backdrop-blur-xl sm:px-5">
          <Link to="/" className="flex items-center gap-2.5 text-white">
            <NexoraLogoMark className="h-5 w-5" />
            <span className="font-mono-tech text-xs font-semibold tracking-[0.2em]">NEXORA</span>
          </Link>

          <nav aria-label="Landing navigation" className="hidden items-center gap-7 text-xs font-medium text-white/70 md:flex">
            <a href="#workflow" className="transition-colors hover:text-white">
              System
            </a>
            <a href="#capabilities" className="transition-colors hover:text-white">
              Capabilities
            </a>
            <a href="#security" className="transition-colors hover:text-white">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/14 bg-white/[0.06] text-white/80 transition-colors hover:border-white/30 hover:text-white"
            >
              {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
            <Link
              to="/login"
              className="hidden px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:text-white sm:inline-block"
            >
              Sign in
            </Link>
            <Link
              to="/login?mode=register"
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-110"
              style={{ backgroundImage: "var(--accent-gradient)" }}
            >
              <span>Get started</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Atmospheric Horizon Hero (FMI Industries + Light Origins orbital precision) */}
      <section className="bg-horizon-hero relative overflow-hidden border-b border-white/10 text-white">
        <div className="bg-dot-matrix pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        {/* Subtle Light Origins dashed orbital ring */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 600"
          className="animate-orbit-slow pointer-events-none absolute -right-44 -top-24 h-[580px] w-[580px] opacity-[0.16] sm:-right-28 sm:h-[720px] sm:w-[720px]"
        >
          <circle cx="300" cy="300" r="240" fill="none" stroke="#ffffff" strokeWidth="1" strokeDasharray="4 10" />
          <circle cx="300" cy="300" r="175" fill="none" stroke="#f05537" strokeWidth="1" strokeDasharray="2 12" />
          <circle cx="540" cy="300" r="3.5" fill="#f05537" />
          <circle cx="125" cy="300" r="2.5" fill="#e59a24" />
        </svg>

        <div className="relative z-10 mx-auto max-w-6xl px-5 pb-16 pt-32 sm:px-8 sm:pb-24 sm:pt-40">
          {/* Asymmetric Split Hero (FMI Industries rhythm) */}
          <div className="grid items-end gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="animate-panel-in lg:col-span-7">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-[#f05537]" />
                <span className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.2em] text-white/75">
                  Enterprise Intelligence &amp; Decision OS
                </span>
              </div>

              <h1 className="mt-7 text-4xl font-light leading-[1.04] tracking-[-0.035em] text-white sm:text-6xl lg:text-[66px]">
                Data clarity built for{" "}
                <span className="font-medium gradient-text">high-trust</span>{" "}
                decisions.
              </h1>
            </div>

            <div className="animate-panel-in lg:col-span-5 lg:pb-2">
              <p className="text-sm leading-relaxed text-white/72 sm:text-base">
                One disciplined platform unifying multi-source ingestion, DAG cleaning pipelines,
                governed KPIs, 5 predictive ML dashboards, and a read-only SQL Copilot—inside strict tenant isolation.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/login?mode=register"
                  className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-xs font-semibold text-white shadow-md transition-all hover:brightness-110 sm:text-sm"
                  style={{ backgroundImage: "var(--accent-gradient)" }}
                >
                  <span>Create organization</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login?mode=employee"
                  className="inline-flex items-center gap-2 rounded-full border border-white/22 bg-white/[0.05] px-5 py-3 text-xs font-medium text-white backdrop-blur-md transition-colors hover:border-white/45 hover:bg-white/[0.1] sm:text-sm"
                >
                  <UserCheck className="h-4 w-4 text-[#f05537]" />
                  <span>Employee join</span>
                </Link>
              </div>
            </div>
          </div>

          {/* 4 Matte Obsidian Precision Spec Tiles (Light Origins CAD crosshairs) */}
          <div className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["01 / ARCHITECTURE", "Bronze → Silver → Gold", "Immutable raw ingestion & lineage."],
              ["02 / ACCESS CONTROL", "5 RBAC Roles + Approvals", "Owner verifies every staff request."],
              ["03 / PREDICTIVE ML", "5 Dedicated Dashboards", "Revenue, demand, segments & churn."],
              ["04 / INTEGRITY", "Zero Fabricated KPIs", "Missing inputs marked Unavailable."],
            ].map(([code, title, sub]) => (
              <div
                key={code}
                className="cad-crosshair rounded-xl border border-white/12 bg-[#141518]/80 p-5 backdrop-blur-md transition-colors hover:border-[#f05537]/45"
              >
                <div className="font-mono-tech text-[10px] font-medium tracking-[0.16em] text-[#f05537]">
                  {code}
                </div>
                <div className="mt-2.5 text-sm font-semibold text-white">{title}</div>
                <p className="mt-1 text-xs leading-relaxed text-white/58">{sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 01 — Interactive 5-Stage Telemetry Console (Light Origins dark panel on warm canvas) */}
      <section id="workflow" className="border-b border-[var(--border-subtle)] bg-[var(--bg-app)] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.2em] text-[var(--accent-primary)]">
                  01 / Operational Pipeline
                </p>
                <h2 className="mt-2.5 text-3xl font-light tracking-[-0.03em] text-[var(--text-primary)] sm:text-5xl">
                  Five stages.{" "}
                  <span className="font-medium gradient-text">One source of truth.</span>
                </h2>
              </div>
              <span className="font-mono-tech w-fit rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-[10px] text-[var(--text-muted)]">
                STAGE {stage.code} / 05
              </span>
            </div>

            {/* Stage Selector Cards */}
            <div className="mt-10 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {WORKFLOW_STAGES.map((item, idx) => {
                const isActive = idx === activeStage;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setActiveStage(idx)}
                    className={`cursor-pointer rounded-xl border p-4 text-left transition-all ${
                      isActive
                        ? "border-[#f05537] bg-[#141518] text-white shadow-md"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-mono-tech text-[10px] tracking-[0.16em] ${
                          isActive ? "text-[#f05537]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {item.code}
                      </span>
                      <span
                        className={`h-1.5 w-1.5 rounded-full transition-colors ${
                          isActive ? "bg-[#f05537]" : "bg-[var(--border-strong)]"
                        }`}
                      />
                    </div>
                    <div className="mt-2 text-sm font-semibold">{item.label}</div>
                    <div
                      className={`mt-0.5 truncate text-[11px] ${
                        isActive ? "text-white/60" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {item.shortDesc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Matte Obsidian Dot-Matrix Telemetry Console */}
            <div
              key={stage.code}
              className="cad-crosshair bg-dot-matrix animate-panel-in mt-4 grid overflow-hidden rounded-2xl border border-white/12 bg-[#141518] text-white shadow-xl lg:grid-cols-12"
            >
              <div className="p-7 sm:p-10 lg:col-span-7">
                <div className="font-mono-tech inline-flex rounded-full border border-[#f05537]/40 bg-[#f05537]/12 px-3 py-1 text-[10px] text-[#ff866f]">
                  {stage.endpoint}
                </div>
                <h3 className="mt-5 text-2xl font-medium tracking-[-0.02em] text-white sm:text-3xl">
                  {stage.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-white/68">{stage.description}</p>

                <ul className="mt-6 space-y-2.5">
                  {stage.specs.map((spec) => (
                    <li key={spec} className="flex items-center gap-3 text-sm text-white/90">
                      <span className="h-1.5 w-1.5 shrink-0 rotate-45 bg-[#f05537]" aria-hidden="true" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-white/10 bg-[#0d0e11]/90 p-7 sm:p-10 lg:col-span-5 lg:border-l lg:border-t-0">
                <div className="font-mono-tech mb-5 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.2em] text-white/50">
                  <span>Runtime Specification</span>
                  <span className="text-[#f05537]">LIVE SPEC</span>
                </div>
                <div className="divide-y divide-white/10 border-y border-white/10">
                  {stage.trace.map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-4 py-3.5 text-xs">
                      <span className="font-mono-tech text-white/48">{row.label}</span>
                      <span className="font-mono-tech text-right font-medium text-white">
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-7 flex gap-1.5">
                  {WORKFLOW_STAGES.map((_, i) => (
                    <span
                      key={i}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        i <= activeStage ? "bg-[#f05537]" : "bg-white/12"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Section 02 — Clean Accordion Capabilities Card (FMI Industries diamond-bullet spec panel) */}
      <section id="capabilities" className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="grid items-start gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4 lg:sticky lg:top-24">
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.2em] text-[var(--accent-primary)]">
                  02 / Platform Capabilities
                </p>
                <h2 className="mt-2.5 text-3xl font-light tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
                  Built for real teams &amp;{" "}
                  <span className="font-medium">auditable</span> operations.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Every layer—from raw Excel uploads to employee approvals—runs inside one cohesive, verifiable architecture.
                </p>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm lg:col-span-8">
                <div className="divide-y divide-[var(--border-subtle)]">
                  {ACCORDION_CAPABILITIES.map((item, idx) => {
                    const Icon = item.icon;
                    const isOpen = openAcc === idx;
                    return (
                      <div key={item.index} className="transition-colors">
                        <button
                          type="button"
                          onClick={() => setOpenAcc(isOpen ? -1 : idx)}
                          className="flex w-full cursor-pointer items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-[var(--bg-surface-muted)]/60 sm:px-7"
                        >
                          <div className="flex items-center gap-4">
                            <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                              {item.index}
                            </span>
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                                isOpen
                                  ? "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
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
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              isOpen
                                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                                : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {isOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="animate-panel-in px-6 pb-6 pl-[4.5rem] pr-8 sm:px-7 sm:pl-[5.25rem]">
                            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                              {item.body}
                            </p>
                            <div className="mt-4 grid gap-2 sm:grid-cols-2">
                              {item.bullets.map((b) => (
                                <div key={b} className="flex items-center gap-2.5 text-xs text-[var(--text-primary)]">
                                  <span
                                    className="h-1.5 w-1.5 shrink-0 rotate-45 bg-[var(--accent-primary)]"
                                    aria-hidden="true"
                                  />
                                  <span>{b}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Section 03 — Matte Obsidian Security Authority Band */}
      <section
        id="security"
        className="bg-dot-matrix relative border-b border-white/10 bg-[#111214] py-20 text-[#f4f4f2] sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal>
            <div className="grid gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="font-mono-tech text-[11px] font-medium uppercase tracking-[0.2em] text-[#f05537]">
                  03 / Security &amp; Governance
                </p>
                <h2 className="mt-3 text-3xl font-light tracking-[-0.03em] text-white sm:text-4xl">
                  Engineered on{" "}
                  <span className="font-medium gradient-text">verifiable</span>{" "}
                  controls.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-white/62">
                  Every API call is authenticated, tenant-scoped, and authorized on the backend.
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
                      className="cad-crosshair rounded-xl border border-white/10 bg-[#18191c]/90 p-6 transition-colors hover:border-[#f05537]/45"
                    >
                      <Icon className="h-4 w-4 text-[#f05537]" />
                      <div className="mt-3 font-mono-tech text-xs font-semibold text-white">{String(title)}</div>
                      <p className="mt-2 text-xs leading-relaxed text-white/58">{String(desc)}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Atmospheric Pre-Footer CTA + Structured 3-Column Dark Footer (FMI Industries style) */}
      <footer className="bg-[#0d0e11] text-white">
        <div className="bg-horizon-prefooter border-b border-white/10 py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <p className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.2em] text-[#e59a24]">
                  Ready to deploy
                </p>
                <h2 className="mt-3 text-3xl font-light tracking-[-0.03em] text-white sm:text-5xl">
                  Bring precision to every{" "}
                  <span className="font-medium gradient-text">business decision.</span>
                </h2>
                <p className="mt-3 text-sm text-white/65">
                  Provision an isolated organization workspace or request employee access with owner approval.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/login"
                  className="rounded-full border border-white/22 bg-white/[0.04] px-6 py-3 text-xs font-semibold text-white transition-colors hover:border-white/45"
                >
                  Sign in
                </Link>
                <Link
                  to="/login?mode=register"
                  className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-xs font-semibold text-white shadow-md transition-all hover:brightness-110"
                  style={{ backgroundImage: "var(--accent-gradient)" }}
                >
                  <span>Create organization</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
          <div className="grid gap-8 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2.5">
                <NexoraLogoMark className="h-5 w-5 text-white" />
                <span className="font-mono-tech text-xs font-semibold tracking-[0.2em]">NEXORA AI</span>
              </div>
              <p className="mt-3 max-w-xs text-xs leading-relaxed text-white/50">
                Multi-tenant Enterprise Intelligence &amp; Decision Platform uniting ETL, analytics, ML forecasting, and governed AI.
              </p>
            </div>
            <div>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-white/45">
                Navigation
              </div>
              <div className="mt-3 flex flex-col gap-2 text-xs text-white/70">
                <a href="#workflow" className="hover:text-white">System Pipeline</a>
                <a href="#capabilities" className="hover:text-white">Capabilities</a>
                <a href="#security" className="hover:text-white">Security &amp; Governance</a>
              </div>
            </div>
            <div>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-white/45">
                Access
              </div>
              <div className="mt-3 flex flex-col gap-2 text-xs text-white/70">
                <Link to="/login" className="hover:text-white">Sign in to workspace</Link>
                <Link to="/login?mode=employee" className="hover:text-white">Request employee access</Link>
                <Link to="/login?mode=register" className="hover:text-white">Create organization</Link>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 font-mono-tech text-[10px] tracking-[0.12em] text-white/40">
            <span>NEXORA AI — PRECISION INTELLIGENCE</span>
            <span>POSTGRESQL · FASTAPI · REACT</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
