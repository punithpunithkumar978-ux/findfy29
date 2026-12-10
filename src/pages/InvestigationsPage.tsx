import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bot, Eye, MapPin, MessageSquare } from 'lucide-react';
import { apiRequest } from '../services/apiClient.ts';
import {
  AgentExecutionRecord,
  AgentMessage,
  FoundItemPublic,
  Investigation,
  LostItemPublic,
  MatchCandidate,
  RecoveryRequest,
  VerificationSessionPublic,
} from '../types/domain.ts';
import { StatusIndicator } from '../components/StatusBadge.tsx';

interface InvestigationDetail {
  investigation: Investigation;
  match: MatchCandidate | null;
  lostItem: LostItemPublic | null;
  foundItem: FoundItemPublic | null;
  verification: VerificationSessionPublic | null;
  recovery: RecoveryRequest | null;
  executions: AgentExecutionRecord[];
  messages: AgentMessage[];
}

export function InvestigationsPage() {
  const { id } = useParams<{ id?: string }>();
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(id || null);
  const [detail, setDetail] = useState<InvestigationDetail | null>(null);
  const [telemetry, setTelemetry] = useState<{
    geminiConfigured: boolean;
    executions: AgentExecutionRecord[];
    messages: AgentMessage[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) setSelectedId(id);
  }, [id]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiRequest<{ investigations: Investigation[] }>('/investigations'),
      apiRequest<{
        geminiConfigured: boolean;
        executions: AgentExecutionRecord[];
        messages: AgentMessage[];
      }>('/agents/telemetry'),
    ])
      .then(([invRes, telRes]) => {
        setInvestigations(invRes.investigations);
        setTelemetry(telRes);
        if (!selectedId && invRes.investigations[0]) {
          setSelectedId(invRes.investigations[0].id);
        }
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    apiRequest<InvestigationDetail>(`/investigations/${selectedId}`)
      .then(setDetail)
      .catch(() => setDetail(null));
  }, [selectedId]);

  if (loading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
            AI Investigation Center
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Inspect Chief Detective case dossiers, Vision Detective extraction, and multi-agent execution logs.
          </p>
        </div>
        <div className="text-xs text-[#64748B]">
          AI Engine:{' '}
          <span className="font-semibold text-[#4F46E5]">
            {telemetry?.geminiConfigured ? 'Google Gemini API Active' : 'Deterministic Fallback Active'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Case List */}
        <aside aria-label="Investigations list" className="lg:col-span-4 space-y-2.5">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-2">
            Cases ({investigations.length})
          </h2>
          {investigations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-[#64748B]">
              No investigations opened yet.
            </div>
          ) : (
            investigations.map((inv) => {
              const active = inv.id === selectedId;
              return (
                <button
                  key={inv.id}
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => setSelectedId(inv.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors shadow-xs ${
                    active
                      ? 'bg-white border-[#4F46E5] ring-1 ring-[#4F46E5]'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-sm font-semibold text-[#0F172A]">
                      {inv.id}
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-[#4F46E5]">
                      {inv.matchScore}/100
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-1 font-mono-tabular">
                    {inv.lostItemId} / {inv.foundItemId}
                  </p>
                  <div className="mt-2">
                    <StatusIndicator label={inv.status} />
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Investigation Dossier */}
        <section aria-label="Investigation dossier" className="lg:col-span-8 space-y-6">
          {!detail ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-[#64748B] shadow-xs">
              Select an investigation case to review agent outputs and verification progress.
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#64748B]">
                      Chief Detective Summary · {detail.investigation.summarySource === 'gemini' ? 'Gemini Generated' : 'Deterministic Summary'}
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#0F172A] mt-1">
                      Case <span className="font-mono-tabular">{detail.investigation.id}</span>
                    </h2>
                  </div>
                  <StatusIndicator label={detail.investigation.status} />
                </div>
                <p className="text-sm text-[#0F172A] leading-relaxed">
                  {detail.investigation.summary}
                </p>

                <div className="flex flex-wrap gap-3 pt-2">
                  {detail.verification && (
                    <Link
                      to={`/app/verifications?session=${detail.verification.id}`}
                      className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
                    >
                      Open Verification ({detail.verification.status.replace(/_/g, ' ')})
                    </Link>
                  )}
                  {detail.recovery && (
                    <Link
                      to="/app/recoveries"
                      className="px-4 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-[#0F172A]"
                    >
                      Recovery Stage: {detail.recovery.stage.replace(/_/g, ' ')}
                    </Link>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                      <Eye className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                      <span>Vision Detective — Lost</span>
                    </h3>
                    <span className="text-[11px] text-[#64748B] font-mono-tabular">
                      {detail.lostItem?.visionAnalysis?.source || 'pending'}
                    </span>
                  </div>
                  {detail.lostItem?.visionAnalysis ? (
                    <div className="text-xs text-[#64748B] space-y-1.5">
                      <p className="text-[#0F172A]">{detail.lostItem.visionAnalysis.structuredSummary}</p>
                      <p>
                        Object: {detail.lostItem.visionAnalysis.object} · Brand: {detail.lostItem.visionAnalysis.brand} · Color: {detail.lostItem.visionAnalysis.color}
                      </p>
                      <p>Features: {detail.lostItem.visionAnalysis.features.join(', ')}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B]">No vision features extracted.</p>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                      <span>Location Detective</span>
                    </h3>
                    <span className="text-[11px] text-[#64748B] font-mono-tabular">deterministic</span>
                  </div>
                  {detail.match ? (
                    <div className="text-xs text-[#64748B] space-y-1.5">
                      <p className="text-[#0F172A]">{detail.match.locationReasoning}</p>
                      <p className="font-mono-tabular">
                        Distance: {detail.match.distanceKm !== null ? `${detail.match.distanceKm} km` : 'N/A'} · Time Delta: {detail.match.hoursApart !== null ? `${detail.match.hoursApart} hrs` : 'N/A'}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B]">Location analysis pending.</p>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
                <h3 className="font-display text-base font-semibold text-[#0F172A] flex items-center gap-2">
                  <Bot className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                  <span>Agent Execution Log ({detail.executions.length})</span>
                </h3>
                {detail.executions.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No agent activity yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.executions.map((exec) => (
                      <div
                        key={exec.id}
                        className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-semibold text-[#0F172A]">
                            {exec.agentName} · <span className="font-normal text-[#64748B]">{exec.source}</span>
                          </p>
                          <p className="text-xs text-[#64748B] mt-0.5">{exec.outputSummary}</p>
                        </div>
                        <div className="flex items-center gap-4 shrink-0">
                          <span className="font-mono-tabular text-xs text-[#64748B]">{exec.durationMs} ms</span>
                          <StatusIndicator label={exec.state} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
                <h3 className="font-display text-base font-semibold text-[#0F172A] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                  <span>Agent-to-Agent Messages ({detail.messages.length})</span>
                </h3>
                <div className="space-y-2">
                  {detail.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[#64748B]">
                        <span>
                          <strong className="text-[#0F172A]">{msg.fromAgent}</strong> →{' '}
                          <strong className="text-[#4F46E5]">{msg.toAgent}</strong> · {msg.messageType}
                        </span>
                        <span className="font-mono-tabular">
                          {new Date(msg.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-[#0F172A] mt-1">{msg.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* System Activity Log */}
      <section aria-label="Agent activity log" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
        <h2 className="font-display text-base font-semibold text-[#0F172A] flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
          <span>Activity Log ({telemetry?.executions?.length ?? 0})</span>
        </h2>
        {(telemetry?.executions?.length ?? 0) === 0 ? (
          <p className="text-sm text-[#64748B]">No agent activity yet.</p>
        ) : (
          <div className="space-y-2.5">
            {telemetry!.executions.slice(0, 20).map((exec) => (
              <div
                key={exec.id}
                className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="text-xs font-semibold text-[#0F172A]">
                    {exec.agentName} · <span className="font-normal text-[#64748B]">{exec.reportId}</span>
                  </p>
                  <p className="text-xs text-[#64748B] mt-0.5">{exec.outputSummary}</p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className="font-mono-tabular text-xs text-[#64748B]">{exec.durationMs} ms</span>
                  <StatusIndicator label={exec.state} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
