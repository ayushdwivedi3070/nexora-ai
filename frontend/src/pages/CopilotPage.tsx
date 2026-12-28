import React, { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bot, MessageSquarePlus, Send, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api, ApiError } from "../services/api";
import type { ConversationOut, CopilotMessageOut, CopilotStatusOut } from "../types/platform";
import { Badge, Button, Card, ErrorState, Skeleton } from "../components/ui/Primitives";

const STARTER_PROMPTS = [
  "Give me a full executive summary",
  "What was net revenue?",
  "Which category contributed most to revenue?",
  "Kitne orders aaye aur units sold kya hai?",
];

function FormattedText({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 leading-relaxed">
      {text.split("\n").map((line, i) => {
        const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <p key={i} className={line.trim() === "" ? "h-1" : ""}>
            {parts.map((part, j) => {
              if (part.startsWith("**") && part.endsWith("**")) {
                return (
                  <strong key={j} className="font-semibold">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              if (part.startsWith("`") && part.endsWith("`")) {
                return (
                  <code
                    key={j}
                    className="font-mono-tech rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--accent-primary)]"
                  >
                    {part.slice(1, -1)}
                  </code>
                );
              }
              return <span key={j}>{part}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function CopilotPage() {
  const { activeWorkspace } = useAuth();
  const { accentColors } = useTheme();
  const [status, setStatus] = useState<CopilotStatusOut | null>(null);
  const [conversations, setConversations] = useState<ConversationOut[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>("");
  const [messages, setMessages] = useState<CopilotMessageOut[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspaceConvs = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [st, convs] = await Promise.all([
        api.getCopilotStatus(),
        api.listConversations(activeWorkspace.id),
      ]);
      setStatus(st);
      setConversations(convs);
      if (convs.length > 0 && !convs.some((c) => c.id === activeConvId)) {
        setActiveConvId(convs[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load Copilot");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, activeConvId]);

  useEffect(() => {
    void loadWorkspaceConvs();
  }, [loadWorkspaceConvs]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    void api.listMessages(activeConvId).then(setMessages);
  }, [activeConvId]);

  const handleNewConversation = async () => {
    if (!activeWorkspace) return;
    const conv = await api.createConversation(
      activeWorkspace.id,
      `Session ${conversations.length + 1}`
    );
    setConversations((prev) => [conv, ...prev]);
    setActiveConvId(conv.id);
    setMessages([]);
  };

  const handleDelete = async (id: string) => {
    await api.deleteConversation(id);
    const next = conversations.filter((c) => c.id !== id);
    setConversations(next);
    if (activeConvId === id) {
      setActiveConvId(next[0]?.id ?? "");
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !activeWorkspace) return;
    setSending(true);
    try {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        const created = await api.createConversation(activeWorkspace.id, input.trim().slice(0, 40));
        setConversations((prev) => [created, ...prev]);
        targetConvId = created.id;
        setActiveConvId(created.id);
      }
      const userOptimistic: CopilotMessageOut = {
        id: `temp_${Date.now()}`,
        conversation_id: targetConvId,
        role: "user",
        content: input.trim(),
        evidence: null,
        tool_calls: [],
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userOptimistic]);
      const q = input.trim();
      setInput("");
      const reply = await api.sendMessage(targetConvId, q);
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  if (loading) return <Skeleton className="h-64 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadWorkspaceConvs} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Read-Only Intelligence
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            AI <span className="font-editorial font-normal italic gradient-text">copilot</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {status?.note ?? "Grounded in governed semantic metrics and validated read-only SQL."}
          </p>
        </div>
        {status && (
          <Badge tone={status.external_llm_configured ? "success" : "info"}>
            {status.external_llm_configured ? status.provider : "Semantic Tool Mode"}
          </Badge>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        {/* Conversation List */}
        <Card className="p-3 lg:col-span-1">
          <Button className="mb-3 w-full" variant="secondary" onClick={() => void handleNewConversation()}>
            <MessageSquarePlus className="h-4 w-4" />
            New Conversation
          </Button>
          <div className="space-y-1">
            {conversations.map((c) => (
              <div
                key={c.id}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs ${
                  activeConvId === c.id
                    ? "bg-[var(--accent-soft)] font-medium text-[var(--accent-primary)]"
                    : "hover:bg-[var(--bg-surface-muted)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveConvId(c.id)}
                  className="flex-1 truncate text-left"
                >
                  {c.title}
                </button>
                <button
                  type="button"
                  aria-label="Delete conversation"
                  onClick={() => void handleDelete(c.id)}
                  className="ml-2 text-[var(--text-muted)] hover:text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </Card>

        {/* Chat Area */}
        <Card className="flex flex-col justify-between p-4 lg:col-span-3">
          <div className="space-y-4">
            {messages.length === 0 ? (
              <div className="py-8 text-center">
                <Bot className="mx-auto mb-2 h-8 w-8 text-[var(--accent-primary)]" />
                <p className="text-sm font-medium">Ask a question about your workspace data</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {STARTER_PROMPTS.map((p) => (
                    <Button key={p} variant="secondary" onClick={() => setInput(p)}>
                      {p}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-sm p-4 text-sm ${
                    m.role === "user"
                      ? "ml-auto max-w-xl bg-[var(--accent-primary)] text-[var(--accent-fg,#0a0a0a)]"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]"
                  }`}
                >
                  <FormattedText text={m.content} />
                  {m.evidence && (
                    <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
                      {m.evidence.sql_executed && (
                        <div className="rounded bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-200">
                          {m.evidence.sql_executed}
                        </div>
                      )}
                      {m.evidence.chart_data && m.evidence.chart_data.length > 0 && (
                        <div className="h-44 w-full pt-2">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={m.evidence.chart_data}>
                              <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                              <XAxis dataKey="dimension" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                              <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "var(--bg-surface)",
                                  borderColor: "var(--border-strong)",
                                  color: "var(--text-primary)",
                                  borderRadius: "2px",
                                  fontSize: "11px",
                                }}
                              />
                              <Bar
                                dataKey={
                                  m.evidence.chart_data.every((pt) => pt.gross_revenue == null) &&
                                  m.evidence.chart_data.some((pt) => pt.net_revenue != null)
                                    ? "net_revenue"
                                    : "gross_revenue"
                                }
                                fill={accentColors.start}
                                radius={[2, 2, 0, 0]}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                      {m.evidence.table_rows && m.evidence.table_rows.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-[var(--bg-surface-muted)]">
                              <tr>
                                {Object.keys(m.evidence.table_rows[0]).map((col) => (
                                  <th key={col} className="px-2.5 py-1.5 font-semibold">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-subtle)]">
                              {m.evidence.table_rows.slice(0, 8).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {Object.keys(m.evidence!.table_rows![0]).map((col) => (
                                    <td key={col} className="px-2.5 py-1.5 whitespace-nowrap">
                                      {typeof row[col] === "object" ? JSON.stringify(row[col]) : String(row[col] ?? "")}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {m.evidence.suggested_followups && m.evidence.suggested_followups.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {m.evidence.suggested_followups.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => setInput(q)}
                              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      )}
                      {m.evidence.assumptions_limitations && (
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Note: {m.evidence.assumptions_limitations.join(" ")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSend} className="mt-4 flex gap-2 border-t border-[var(--border-subtle)] pt-3">
            <input
              type="text"
              placeholder="Ask about revenue, categories, data quality, or ML models..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <Button type="submit" disabled={sending || !input.trim()}>
              <Send className="h-4 w-4" />
              {sending ? "Running..." : "Ask"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
