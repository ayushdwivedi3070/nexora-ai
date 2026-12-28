import React from "react";
import { AlertCircle, Inbox } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  const base =
    "inline-flex cursor-pointer items-center justify-center gap-2 px-4 py-2 text-xs font-semibold tracking-wide transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/50 disabled:pointer-events-none disabled:opacity-50";
  const variants: Record<ButtonVariant, string> = {
    primary: "text-[var(--accent-fg,#071316)] shadow-sm hover:brightness-110",
    secondary:
      "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-muted)]",
    ghost:
      "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]",
    danger:
      "border border-red-500/30 bg-red-500/12 text-red-500 dark:text-red-400 hover:bg-red-500/20",
  };
  const style: React.CSSProperties = {
    borderRadius: "var(--ui-radius, 0.625rem)",
    ...(variant === "primary"
      ? { backgroundImage: "var(--accent-gradient, linear-gradient(135deg, #2dd4bf, #38bdf8))" }
      : {}),
    ...props.style,
  };
  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...props} style={style}>
      {children}
    </button>
  );
}

export function Card({
  children,
  className = "",
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{ borderRadius: "var(--ui-radius, 0.625rem)", ...style }}
      className={`border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md transition-colors duration-150 hover:border-[var(--border-strong)] ${className}`}
    >
      {children}
    </div>
  );
}

type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
}) {
  const tones: Record<BadgeTone, string> = {
    neutral: "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]",
    info: "border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] text-[var(--accent-primary)]",
    success: "border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    warning: "border-amber-500/30 bg-amber-500/12 text-amber-600 dark:text-amber-400",
    danger: "border-red-500/30 bg-red-500/12 text-red-600 dark:text-red-400",
  };
  return (
    <span
      className={`font-mono-tech inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Input({
  label,
  error,
  id,
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  const inputId = id || props.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        style={{ borderRadius: "var(--ui-radius, 0.625rem)" }}
        className={`w-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20 ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

export function Select({
  label,
  id,
  className = "",
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  const selectId = id || props.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className="font-mono-tech block text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]"
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        style={{ borderRadius: "var(--ui-radius, 0.625rem)" }}
        className={`w-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2 text-sm text-[var(--text-primary)] transition-colors focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20 ${className}`}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-[var(--bg-surface-muted)] ${className}`} />;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      style={{ borderRadius: "var(--ui-radius, 0.625rem)" }}
      className="flex flex-col items-center justify-center border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/80 px-6 py-12 text-center"
    >
      <Inbox className="mb-3 h-8 w-8 text-[var(--text-muted)]" />
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      style={{ borderRadius: "var(--ui-radius, 0.625rem)" }}
      className="flex flex-col items-center justify-center border border-red-500/30 bg-red-500/5 px-6 py-10 text-center"
    >
      <AlertCircle className="mb-3 h-7 w-7 text-red-500" />
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">{message}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
