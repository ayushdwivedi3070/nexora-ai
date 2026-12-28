import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import { Badge, Button, Card, ErrorState, Skeleton } from "../components/ui/Primitives";

export function GovernancePage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const canWrite = hasPermission("governance:write");
  const [data, setData] = useState<{
    catalog: Record<string, any>[];
    lineage: Record<string, any>[];
    glossary: Record<string, any>[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api.getGovernanceCatalog(activeWorkspace.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load governance catalog");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCertify = async (datasetId: string, currentStatus: string) => {
    await api.certifyDataset(datasetId, {
      owner_name: "Data Engineering",
      sensitivity: "internal",
      certification_status: currentStatus === "certified" ? "uncertified" : "certified",
      retention_days: 365,
      description: "Governed retail dataset",
    });
    await loadAll();
  };

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-subtle)] pb-5">
        <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
          Data Trust
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
          Governance &amp; <span className="font-editorial font-normal italic gradient-text">lineage</span>
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Dataset catalog, certification status, business glossary, and dataset-level pipeline lineage.
        </p>
      </div>

      {data && (
        <>
          <Card className="overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h3 className="text-sm font-semibold">Data Catalog ({data.catalog.length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-surface-muted)]">
                  <tr>
                    <th className="px-4 py-2.5">Dataset</th>
                    <th className="px-4 py-2.5">Layer</th>
                    <th className="px-4 py-2.5">Owner</th>
                    <th className="px-4 py-2.5">Sensitivity</th>
                    <th className="px-4 py-2.5">Certification</th>
                    {canWrite && <th className="px-4 py-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.catalog.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-medium">{c.name}</td>
                      <td className="px-4 py-2.5">{String(c.layer).toUpperCase()}</td>
                      <td className="px-4 py-2.5">{c.owner_name}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone="neutral">{c.sensitivity}</Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={c.certification_status === "certified" ? "success" : "warning"}>
                          {c.certification_status}
                        </Badge>
                      </td>
                      {canWrite && (
                        <td className="px-4 py-2.5 text-right">
                          <Button variant="secondary" onClick={() => void handleCertify(c.id, c.certification_status)}>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {c.certification_status === "certified" ? "Uncertify" : "Certify"}
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold">Dataset-Level Lineage ({data.lineage.length})</h3>
              <div className="space-y-2 text-xs">
                {data.lineage.map((l) => (
                  <div key={l.curated_id} className="rounded-lg border border-[var(--border-subtle)] p-3">
                    <div className="font-semibold">
                      {l.curated_name} ({String(l.layer).toUpperCase()})
                    </div>
                    <div className="mt-1 text-[var(--text-muted)]">
                      Granularity: {l.granularity} • Sources: {JSON.stringify(l.lineage.source_dataset_ids)}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold">Business Glossary ({data.glossary.length})</h3>
              <div className="space-y-2 text-xs">
                {data.glossary.map((g) => (
                  <div key={g.metric_key} className="rounded-lg border border-[var(--border-subtle)] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{g.name}</span>
                      <Badge tone="success">{g.approval_status}</Badge>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">{g.formula}</div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
