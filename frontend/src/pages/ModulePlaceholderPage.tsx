import { Badge, Card } from "../components/ui/Primitives";
import type { NavItem } from "../layouts/navigation";

export function ModulePlaceholderPage({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <Card className="p-8">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{item.label}</h2>
            <p className="text-sm text-[var(--text-secondary)]">{item.summary}</p>
          </div>
        </div>
        <Badge tone="warning">Coming in Phase {item.phase}</Badge>
      </div>

      <div className="mt-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 text-xs text-[var(--text-secondary)]">
        This module is intentionally gated during Phase 1 (Project Audit, Architecture, Foundation &amp;
        Application Shell). No placeholder charts or fabricated metrics are shown. It will be wired to real
        backend services in Phase {item.phase}.
      </div>
    </Card>
  );
}
