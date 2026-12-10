import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import {
  UserRole,
  VerificationSessionPublic,
  VerificationState,
} from '../types/domain.ts';
import { StatusIndicator } from '../components/StatusBadge.tsx';

export function VerificationsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialSessionId = searchParams.get('session');

  const [sessions, setSessions] = useState<VerificationSessionPublic[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialSessionId);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState('Verified physical markers and campus identity.');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ sessions: VerificationSessionPublic[] }>('/verifications');
      setSessions(res.sessions);
      const target =
        res.sessions.find((s) => s.id === (selectedId || initialSessionId)) || res.sessions[0] || null;
      if (target) {
        setSelectedId(target.id);
        setAnswers(target.claimantAnswers || {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification sessions.');
    } finally {
      setLoading(false);
    }
  }, [selectedId, initialSessionId]);

  useEffect(() => {
    loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = sessions.find((s) => s.id === selectedId) || null;
  const isAdmin = user?.role === UserRole.ORG_ADMIN || user?.role === UserRole.PLATFORM_ADMIN;
  const isClaimant = selected && user?.id === selected.claimantUserId;

  const handleSelectSession = (s: VerificationSessionPublic) => {
    setSelectedId(s.id);
    setAnswers(s.claimantAnswers || {});
    setError(null);
    setStatusMsg(null);
  };

  const handleSubmitAnswers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ session: VerificationSessionPublic }>(
        `/verifications/${selected.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        }
      );
      setStatusMsg(
        `Verification responses evaluated (consistency score ${res.session.aiConsistencyScore ?? 0}/100). Forwarded for authorized administrator review.`
      );
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit verification answers.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminDecision = async (
    decision:
      | VerificationState.APPROVED
      | VerificationState.REJECTED
      | VerificationState.ADDITIONAL_EVIDENCE_REQUIRED
  ) => {
    if (!selected) return;
    setError(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      await apiRequest(`/verifications/${selected.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNotes }),
      });
      setStatusMsg(`Verification ${selected.id} updated to ${decision.replace(/_/g, ' ')}.`);
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && sessions.length === 0) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
          Ownership Verification
        </h1>
        <p className="text-sm text-[#64748B] mt-1">
          Private verification questions are generated from protected item traits. Reference answers are never sent to claimants, and final confirmation requires human admin approval.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {statusMsg && (
        <div role="status" aria-live="polite" className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {statusMsg}
        </div>
      )}

      {sessions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-[#64748B] shadow-xs">
          No verification sessions available for your account yet. Request verification from a match candidate first.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside aria-label="Verification sessions" className="lg:col-span-4 space-y-2.5">
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-current={s.id === selectedId ? 'true' : undefined}
                onClick={() => handleSelectSession(s)}
                className={`w-full text-left p-4 rounded-xl border transition-colors shadow-xs ${
                  s.id === selectedId
                    ? 'bg-white border-[#4F46E5] ring-1 ring-[#4F46E5]'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-sm font-semibold text-[#0F172A]">{s.id}</span>
                  <span className="font-mono-tabular text-xs text-[#64748B]">{s.investigationId}</span>
                </div>
                <p className="text-xs text-[#64748B] mt-1">
                  {s.lostItemId} ↔ {s.foundItemId}
                </p>
                <div className="mt-2">
                  <StatusIndicator label={s.status} />
                </div>
              </button>
            ))}
          </aside>

          {selected && (
            <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-[#64748B] font-mono-tabular">
                    {selected.id} · {selected.investigationId}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#0F172A] mt-0.5">
                    Claimant Verification Challenge
                  </h2>
                </div>
                <StatusIndicator label={selected.status} />
              </div>

              <form onSubmit={handleSubmitAnswers} className="space-y-4">
                {selected.questions.map((q, idx) => (
                  <div key={q.id} className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-2">
                    <label htmlFor={`ver-q-${q.id}`} className="block text-sm font-medium text-[#0F172A]">
                      {idx + 1}. {q.prompt}
                    </label>
                    <p className="text-xs text-[#64748B]">Hint: {q.hint}</p>
                    <input
                      id={`ver-q-${q.id}`}
                      type="text"
                      required
                      disabled={
                        !isClaimant ||
                        selected.status === VerificationState.APPROVED ||
                        selected.status === VerificationState.REJECTED
                      }
                      value={answers[q.id] || ''}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Enter your answer based on personal knowledge of the item"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-200 disabled:opacity-70 text-sm text-[#0F172A]"
                    />
                  </div>
                ))}

                {isClaimant &&
                  selected.status !== VerificationState.APPROVED &&
                  selected.status !== VerificationState.REJECTED && (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-sm font-semibold text-white transition-colors"
                    >
                      {submitting ? 'Evaluating Responses...' : 'Submit Verification Answers'}
                    </button>
                  )}
              </form>

              {selected.aiConsistencyScore !== null && (
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0F172A]">
                      Ownership Verifier Assessment
                    </span>
                    <span className="font-mono-tabular text-sm font-bold text-[#4F46E5]">
                      Consistency: {selected.aiConsistencyScore}/100
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B]">{selected.aiRecommendation}</p>
                  {selected.inconsistencies.length > 0 && (
                    <ul className="list-disc list-inside text-xs text-amber-700 space-y-1 pt-1">
                      {selected.inconsistencies.map((inc) => (
                        <li key={inc}>{inc}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {isAdmin &&
                selected.status !== VerificationState.APPROVED &&
                selected.status !== VerificationState.REJECTED && (
                  <div className="p-5 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      <span>Authorized Human Review Decision</span>
                    </div>

                    <div>
                      <label htmlFor="admin-review-notes" className="block text-xs text-[#64748B] mb-1.5">
                        Administrator Review Notes
                      </label>
                      <textarea
                        id="admin-review-notes"
                        rows={2}
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleAdminDecision(VerificationState.APPROVED)}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
                      >
                        Approve Ownership
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleAdminDecision(VerificationState.ADDITIONAL_EVIDENCE_REQUIRED)}
                        className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-xs font-semibold text-white"
                      >
                        Request Additional Evidence
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleAdminDecision(VerificationState.REJECTED)}
                        className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
                      >
                        Reject Claim
                      </button>
                    </div>
                  </div>
                )}

              {selected.reviewNotes && (
                <p className="text-xs text-[#64748B]">
                  Admin Review Note: <span className="text-[#0F172A] font-medium">{selected.reviewNotes}</span>
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
