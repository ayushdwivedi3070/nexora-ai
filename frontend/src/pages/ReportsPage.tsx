import React, { useCallback, useEffect, useState } from "react";
import { Download, FileBarChart2, Plus } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Select, Skeleton } from "../components/ui/Primitives";

export function ReportsPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const canExport = hasPermission("reports:export");

  const [reports, setReports] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<"csv" | "xlsx">("csv");

  const loadAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      setReports(await api.listReports(activeWorkspace.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load reports");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await api.createReport({ workspace_id: activeWorkspace.id, title, format });
    setTitle("");
    await loadAll();
  };

  if (loading) return <Skeleton className="h-48 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-subtle)] pb-5">
        <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
          Deliverables
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
          Reports &amp; <span className="font-editorial font-normal italic gradient-text">exports</span>
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Generate and download permission-scoped workspace reports with freshness metadata.
        </p>
      </div>

      {canExport && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold">Generate Report</h3>
          <form onSubmit={handleGenerate} className="mt-4 grid gap-3 sm:grid-cols-3">
            <Input placeholder="Report title" required value={title} onChange={(e) => setTitle(e.target.value)} />
            <Select value={format} onChange={(e) => setFormat(e.target.value as "csv" | "xlsx")}>
              <option value="csv">CSV</option>
              <option value="xlsx">Excel (.xlsx)</option>
            </Select>
            <Button type="submit">
              <Plus className="h-4 w-4" />
              Generate Report
            </Button>
          </form>
        </Card>
      )}

      {reports.length === 0 ? (
        <EmptyState title="No Reports Generated" description="Generate a CSV or Excel report above." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--bg-surface-muted)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Title</th>
                  <th className="px-4 py-3 font-medium">Format</th>
                  <th className="px-4 py-3 font-medium">Rows</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 font-medium text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {reports.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium">
                      <span className="inline-flex items-center gap-2">
                        <FileBarChart2 className="h-4 w-4 text-blue-500" />
                        {r.title}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="info">{String(r.format).toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">{r.row_count}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        onClick={() => void api.downloadReport(r.id, r.title, r.format)}
                      >
                        <Download className="h-4 w-4" />
                        Download
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
