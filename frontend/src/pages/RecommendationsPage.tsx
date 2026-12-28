import React, { useCallback, useEffect, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import type { RecommendationOut } from "../types/platform";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Select, Skeleton } from "../components/ui/Primitives";

export function RecommendationsPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const canWrite = hasPermission("recommendations:write");
  const canApprove = hasPermission("recommendations:approve");

  const [items, setItems] = useState<RecommendationOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [area, setArea] = useState("Sales & Revenue");
  const [priority, setPriority] = useState("high");
  const [impact, setImpact] = useState("");
  const [assumptions, setAssumptions] = useState("");
  const [owner, setOwner] = useState("");

  const loadAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      setItems(await api.listRecommendations(activeWorkspace.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load recommendations");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await api.createRecommendation({
      workspace_id: activeWorkspace.id,
      title,
      description: desc,
      business_area: area,
      priority,
      expected_impact_text: impact,
      assumptions_text: assumptions,
      owner_name: owner || "Unassigned",
    });
    setTitle("");
    setDesc("");
    setImpact("");
    setAssumptions("");
    await loadAll();
  };

  const handleDecision = async (id: string, decision: "approved" | "rejected") => {
    await api.decideRecommendation(id, decision);
    await loadAll();
  };

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-subtle)] pb-5">
        <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
          Decision Queue
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
          Recommendations &amp; <span className="font-editorial font-normal italic gradient-text">actions</span>
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Convert evidence-backed insights into trackable actions with human approval controls.
        </p>
      </div>

      {canWrite && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold">Propose Recommendation</h3>
          <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Input label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input label="Business Area" required value={area} onChange={(e) => setArea(e.target.value)} />
            <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
            <Input label="Description" required value={desc} onChange={(e) => setDesc(e.target.value)} />
            <Input label="Expected Impact Estimate" required value={impact} onChange={(e) => setImpact(e.target.value)} />
            <Input label="Assumptions" required value={assumptions} onChange={(e) => setAssumptions(e.target.value)} />
            <Input label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
            <div className="flex items-end">
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Submit Recommendation
              </Button>
            </div>
          </form>
        </Card>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No Recommendations Yet"
          description="Submit an evidence-backed recommendation to begin the approval and tracking workflow."
        />
      ) : (
        <div className="space-y-3">
          {items.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold">{r.title}</h4>
                    <Badge tone={r.priority === "high" ? "danger" : "info"}>{r.priority}</Badge>
                    <Badge
                      tone={
                        r.approval_status === "approved"
                          ? "success"
                          : r.approval_status === "rejected"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {r.approval_status}
                    </Badge>
                    <Badge tone="neutral">{r.execution_status}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{r.description}</p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Impact: {r.expected_impact_text} • Assumptions: {r.assumptions_text} • Owner: {r.owner_name}
                  </p>
                </div>
                {canApprove && r.approval_status === "suggested" && (
                  <div className="flex gap-2">
                    <Button onClick={() => void handleDecision(r.id, "approved")}>
                      <Check className="h-4 w-4" />
                      Approve
                    </Button>
                    <Button variant="danger" onClick={() => void handleDecision(r.id, "rejected")}>
                      <X className="h-4 w-4" />
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
