import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ShieldAlert, Trash2, UserCheck, UserX, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import type { AccessRequestOut, AuditLogOut, MemberOut } from "../types/platform";
import { Badge, Button, Card, ErrorState, Input, Select, Skeleton } from "../components/ui/Primitives";

const ROLES = ["Administrator", "Analyst", "Data Engineer", "Executive/Viewer"] as const;
type AssignableRole = (typeof ROLES)[number];

const ROLE_DETAILS: Record<string, string> = {
  Owner: "Full platform access, billing/org governance, member approvals, and all workspaces.",
  Administrator: "Full operational access, member approvals, workspaces, and audit logs.",
  Analyst: "Analytics, AI & ML (train/predict), AI Copilot, Investigations, Simulations & Reports.",
  "Data Engineer": "Data Sources, Data Engineering (ETL/cleaning/mapping), Monitoring & Governance.",
  "Executive/Viewer": "Read-only Overview, Analytics, Reports, Monitoring & Recommendation approvals.",
};

export function AdministrationPage() {
  const { auth, refresh } = useAuth();
  const [members, setMembers] = useState<MemberOut[]>([]);
  const [requests, setRequests] = useState<AccessRequestOut[]>([]);
  const [logs, setLogs] = useState<AuditLogOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Access request action state
  const [roleOverrides, setRoleOverrides] = useState<Record<string, AssignableRole>>({});
  const [reqMsg, setReqMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [showReqHistory, setShowReqHistory] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ name: string; src: string } | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<MemberOut | null>(null);
  const [removing, setRemoving] = useState(false);
  const [reqToReject, setReqToReject] = useState<AccessRequestOut | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [invitePassword, setInvitePassword] = useState("");
  const [inviteRole, setInviteRole] = useState("Analyst");
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  // Workspace form state
  const [wsName, setWsName] = useState("");
  const [wsIndustry, setWsIndustry] = useState("Retail & E-commerce");
  const [wsMsg, setWsMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [m, r, l] = await Promise.all([
        api.listMembers(),
        api.listAccessRequests(),
        api.listAuditLogs(25),
      ]);
      setMembers(m);
      setRequests(r);
      setLogs(l);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load administration data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const onSync = () => void loadData();
    window.addEventListener("nexora:sync", onSync);
    return () => window.removeEventListener("nexora:sync", onSync);
  }, [loadData]);

  useEffect(() => {
    if (!reqMsg) return;
    const t = window.setTimeout(() => setReqMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [reqMsg]);

  // Lock background scroll & support Escape key when any modal is open
  const anyModalOpen = Boolean(memberToRemove || reqToReject || previewPhoto);
  useEffect(() => {
    if (!anyModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !removing && !rejecting) {
        setMemberToRemove(null);
        setReqToReject(null);
        setPreviewPhoto(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [anyModalOpen, removing, rejecting]);

  const handleDecision = async (req: AccessRequestOut, decision: "approved" | "rejected", reviewNote?: string) => {
    setReqMsg(null);
    try {
      const chosenRole = roleOverrides[req.id] ?? (req.requested_role as AssignableRole);
      await api.decideAccessRequest(req.id, {
        decision,
        approved_role: decision === "approved" ? chosenRole : undefined,
        review_note: reviewNote?.trim() || undefined,
      });
      setReqMsg({
        tone: "success",
        text:
          decision === "approved"
            ? `${req.full_name} approved as ${chosenRole}. They can now sign in.`
            : `${req.full_name}'s access request was rejected.`,
      });
      await loadData();
    } catch (err) {
      setReqMsg({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Failed to process access request",
      });
    }
  };

  const confirmRejectRequest = async () => {
    if (!reqToReject) return;
    setRejecting(true);
    try {
      await handleDecision(reqToReject, "rejected", rejectReason);
      setReqToReject(null);
      setRejectReason("");
    } finally {
      setRejecting(false);
    }
  };

  const confirmRemoveMember = async () => {
    if (!memberToRemove) return;
    setRemoving(true);
    setReqMsg(null);
    try {
      await api.removeMember(memberToRemove.user_id);
      setReqMsg({
        tone: "success",
        text: `${memberToRemove.full_name} has been removed and can no longer sign in.`,
      });
      setMemberToRemove(null);
      await loadData();
    } catch (err) {
      setReqMsg({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Failed to remove member",
      });
    } finally {
      setRemoving(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteMsg(null);
    try {
      await api.inviteMember({
        email: inviteEmail,
        full_name: inviteName,
        password: invitePassword,
        role: inviteRole,
      });
      setInviteEmail("");
      setInviteName("");
      setInvitePassword("");
      setInviteMsg("Member added successfully.");
      await loadData();
    } catch (err) {
      setInviteMsg(err instanceof ApiError ? err.message : "Failed to add member");
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setWsMsg(null);
    try {
      await api.createWorkspace({ name: wsName, industry: wsIndustry });
      setWsName("");
      setWsMsg("Workspace created.");
      await refresh();
      await loadData();
    } catch (err) {
      setWsMsg(err instanceof ApiError ? err.message : "Failed to create workspace");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadData} />;
  }

  const pendingRequests = requests.filter((r) => r.status === "pending");
  const visibleRequests = showReqHistory ? requests : pendingRequests;
  const pendingCount = pendingRequests.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Platform Security
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Organization
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Approve employee requests, manage workspaces, RBAC roles, and review audit logs for{" "}
            <span className="font-medium text-[var(--text-primary)]">{auth?.organization.name}</span>.
          </p>
        </div>
        {auth?.organization.slug && (
          <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-[11px]">
            <span className="text-[var(--text-muted)]">Org Join Code: </span>
            <span className="font-mono-tech font-medium text-[var(--accent-primary)]">
              {auth.organization.slug}
            </span>
          </div>
        )}
      </div>

      {/* Employee Access Requests Approval Queue */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-medium">Employee Access Requests</h3>
          </div>
          <div className="flex items-center gap-2">
            {requests.length > pendingCount && (
              <button
                type="button"
                onClick={() => setShowReqHistory((s) => !s)}
                className="cursor-pointer text-[11px] text-[var(--text-muted)] underline hover:text-[var(--text-primary)]"
              >
                {showReqHistory ? "Pending only" : `History (${requests.length - pendingCount})`}
              </button>
            )}
            <Badge tone={pendingCount > 0 ? "warning" : "success"}>
              {pendingCount > 0 ? `${pendingCount} pending approval` : "All caught up"}
            </Badge>
          </div>
        </div>

        {reqMsg && (
          <div
            className={`mx-5 mt-4 flex items-center justify-between gap-2 rounded-sm border px-3.5 py-2.5 text-xs ${
              reqMsg.tone === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                : "border-red-500/30 bg-red-500/10 text-red-400"
            }`}
          >
            <span>{reqMsg.text}</span>
            <button
              type="button"
              onClick={() => setReqMsg(null)}
              aria-label="Dismiss message"
              className="cursor-pointer opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {visibleRequests.length === 0 ? (
          <p className="p-6 text-center text-xs text-[var(--text-muted)]">
            No pending employee join requests. Staff can request access from the <strong>Employee join</strong> tab on the Sign-in page.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {visibleRequests.map((req) => {
              const isPending = req.status === "pending";
              const selectedRole = roleOverrides[req.id] ?? (req.requested_role as AssignableRole);
              return (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--bg-surface-muted)]/40"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    {req.avatar_data ? (
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto({ name: req.full_name, src: req.avatar_data! })}
                        className="shrink-0 cursor-pointer"
                        title="Click to enlarge verification photo"
                      >
                        <img
                          src={req.avatar_data}
                          alt={req.full_name}
                          className="aspect-square h-12 w-12 rounded-lg border border-[var(--border-strong)] object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex aspect-square h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-sm font-medium text-[var(--accent-primary)]">
                        {req.full_name.charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-[var(--text-primary)]">{req.full_name}</span>
                        <Badge
                          tone={
                            req.status === "approved"
                              ? "success"
                              : req.status === "rejected"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {req.status}
                        </Badge>
                        <Badge tone="info">{req.requested_role}</Badge>
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{req.email}</div>
                      {req.department_note && (
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Note: {req.department_note}
                        </div>
                      )}
                      {req.review_note && req.status === "rejected" && (
                        <div className="mt-0.5 text-[11px] text-red-400">
                          Decline reason: {req.review_note}
                        </div>
                      )}
                      <div className="mt-0.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
                        Requested {new Date(req.created_at).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {isPending && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Assign role for ${req.full_name}`}
                        value={selectedRole}
                        onChange={(e) =>
                          setRoleOverrides((prev) => ({
                            ...prev,
                            [req.id]: e.target.value as AssignableRole,
                          }))
                        }
                        className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <Button onClick={() => void handleDecision(req, "approved")}>
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => {
                          setReqToReject(req);
                          setRejectReason("");
                        }}
                      >
                        <UserX className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-sm font-medium">Add Organization Member Directly</h3>
          <form onSubmit={handleInvite} className="mt-4 space-y-3">
            <Input
              label="Full Name"
              name="inviteName"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
            />
            <Input
              label="Work Email"
              name="inviteEmail"
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <Input
              label="Temporary Password"
              name="invitePassword"
              type="password"
              required
              minLength={8}
              value={invitePassword}
              onChange={(e) => setInvitePassword(e.target.value)}
            />
            <Select label="Role" name="inviteRole" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
            {inviteMsg && <p className="text-xs text-[var(--text-secondary)]">{inviteMsg}</p>}
            <Button type="submit">Add Member</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-medium">Create Workspace</h3>
          <form onSubmit={handleCreateWorkspace} className="mt-4 space-y-3">
            <Input
              label="Workspace Name"
              name="wsName"
              required
              placeholder="South India Retail"
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
            />
            <Input
              label="Industry Focus"
              name="wsIndustry"
              required
              value={wsIndustry}
              onChange={(e) => setWsIndustry(e.target.value)}
            />
            {wsMsg && <p className="text-xs text-[var(--text-secondary)]">{wsMsg}</p>}
            <Button type="submit" variant="secondary">
              Create Workspace
            </Button>
          </form>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h3 className="text-sm font-medium">Organization Members ({members.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--bg-surface-muted)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="px-5 py-2.5 font-medium">Name</th>
                <th className="px-5 py-2.5 font-medium">Email</th>
                <th className="px-5 py-2.5 font-medium">Role &amp; Access Scope</th>
                <th className="px-5 py-2.5 font-medium">Joined</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {members.map((m) => (
                <tr key={m.user_id}>
                  <td className="px-5 py-3 font-medium">
                    <div className="flex items-center gap-2.5">
                      {m.avatar_data ? (
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto({ name: m.full_name, src: m.avatar_data! })}
                          className="shrink-0 cursor-pointer"
                        >
                          <img
                            src={m.avatar_data}
                            alt={m.full_name}
                            className="aspect-square h-7 w-7 rounded-lg border border-[var(--border-subtle)] object-cover"
                          />
                        </button>
                      ) : (
                        <span className="flex aspect-square h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface-muted)] text-xs font-medium text-[var(--accent-primary)]">
                          {m.full_name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span>{m.full_name}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-[var(--text-secondary)]">{m.email}</td>
                  <td className="px-5 py-3">
                    <div className="space-y-1">
                      <Badge tone="info">{m.role}</Badge>
                      <div className="max-w-xs text-[11px] leading-snug text-[var(--text-muted)]">
                        {ROLE_DETAILS[m.role] ?? "Workspace member access."}
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 font-mono-tech text-[11px] text-[var(--text-muted)]">
                    {new Date(m.joined_at).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={m.is_active ? "success" : "danger"}>
                      {m.is_active ? "Active" : "Disabled"}
                    </Badge>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {m.role !== "Owner" && m.user_id !== auth?.user.id ? (
                      <Button variant="danger" onClick={() => setMemberToRemove(m)}>
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    ) : (
                      <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">Protected</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h3 className="text-sm font-medium">Recent Audit Events ({logs.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--bg-surface-muted)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="px-5 py-2.5 font-medium">Action</th>
                <th className="px-5 py-2.5 font-medium">Resource</th>
                <th className="px-5 py-2.5 font-medium">Request ID</th>
                <th className="px-5 py-2.5 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-5 py-2.5 font-mono text-xs">{log.action}</td>
                  <td className="px-5 py-2.5 text-xs text-[var(--text-secondary)]">{log.resource_type}</td>
                  <td className="px-5 py-2.5 font-mono text-xs text-[var(--text-muted)]">
                    {log.request_id ?? "-"}
                  </td>
                  <td className="px-5 py-2.5 text-xs text-[var(--text-muted)]">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Custom Remove Member Confirmation Modal (Portaled to document.body so it stays 100% fixed) */}
      {memberToRemove &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => !removing && setMemberToRemove(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 lg:backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-panel-in w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/12 text-red-400">
                    <ShieldAlert className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Remove Organization Member</h3>
                    <p className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      {auth?.organization.name} · Permanent Action
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={removing}
                  onClick={() => setMemberToRemove(null)}
                  className="cursor-pointer rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="space-y-4 p-6">
                {/* Employee Identity Card */}
                <div className="flex items-center gap-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 p-3.5">
                  {memberToRemove.avatar_data ? (
                    <img
                      src={memberToRemove.avatar_data}
                      alt={memberToRemove.full_name}
                      className="aspect-square h-12 w-12 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-sm font-semibold text-[var(--accent-primary)]">
                      {memberToRemove.full_name.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {memberToRemove.full_name}
                      </span>
                      <Badge tone="info">{memberToRemove.role}</Badge>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {memberToRemove.email}
                    </div>
                    <div className="mt-0.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
                      Joined {new Date(memberToRemove.joined_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                {/* Clear Impact Checklist */}
                <div className="space-y-2 rounded-xl border border-red-500/25 bg-red-500/5 p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-medium text-red-400">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>What happens immediately:</span>
                  </div>
                  <ul className="space-y-1.5 pl-5 text-[11px] leading-relaxed text-[var(--text-secondary)] list-disc">
                    <li>
                      <strong className="text-[var(--text-primary)]">Active sessions revoked</strong> — signed out across all devices.
                    </li>
                    <li>
                      <strong className="text-[var(--text-primary)]">Organization access blocked</strong> — cannot sign in again.
                    </li>
                    <li>
                      <strong className="text-[var(--text-primary)]">Profile &amp; photo erased</strong> — user details removed (audit log kept).
                    </li>
                  </ul>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 px-6 py-4">
                <Button variant="secondary" disabled={removing} onClick={() => setMemberToRemove(null)}>
                  Cancel
                </Button>
                <Button variant="danger" disabled={removing} onClick={() => void confirmRemoveMember()}>
                  <Trash2 className="h-3.5 w-3.5" />
                  {removing ? "Removing..." : "Confirm Remove"}
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Custom Reject Access Request Modal */}
      {reqToReject &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => !rejecting && setReqToReject(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 lg:backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-panel-in w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Decline Access Request</h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {reqToReject.full_name} · {reqToReject.email}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={rejecting}
                  onClick={() => setReqToReject(null)}
                  className="cursor-pointer rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-6">
                <Input
                  label="Reason (Optional)"
                  placeholder="e.g. Verified employee not found in HR directory"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 px-6 py-4">
                <Button variant="secondary" disabled={rejecting} onClick={() => setReqToReject(null)}>
                  Cancel
                </Button>
                <Button variant="danger" disabled={rejecting} onClick={() => void confirmRejectRequest()}>
                  <UserX className="h-3.5 w-3.5" />
                  {rejecting ? "Declining..." : "Decline Request"}
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Photo Preview Modal */}
      {previewPhoto &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setPreviewPhoto(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 lg:backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-md rounded-2xl border border-white/15 bg-[var(--bg-surface)] p-4 shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between gap-4">
                <span className="text-sm font-medium">{previewPhoto.name}</span>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  className="cursor-pointer rounded-full p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <img
                src={previewPhoto.src}
                alt={previewPhoto.name}
                className="aspect-square max-h-96 w-full rounded-lg object-cover"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
