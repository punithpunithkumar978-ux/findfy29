import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import {
  RecoveryRecord,
  RecoveryRequest,
  RecoveryStage,
  UserRole,
} from '../types/domain.ts';
import { Modal } from '../components/Modal.tsx';
import { StatusIndicator } from '../components/StatusBadge.tsx';

const STAGES: RecoveryStage[] = [
  RecoveryStage.MATCH_IDENTIFIED,
  RecoveryStage.VERIFICATION,
  RecoveryStage.HUMAN_REVIEW,
  RecoveryStage.HANDOVER_SCHEDULED,
  RecoveryStage.RECOVERED,
];

export function RecoveriesPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RecoveryRequest[]>([]);
  const [records, setRecords] = useState<RecoveryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [scheduleTarget, setScheduleTarget] = useState<RecoveryRequest | null>(null);
  const [handoverLocation, setHandoverLocation] = useState('Central Security Desk — Student Hub');
  const [handoverScheduledAt, setHandoverScheduledAt] = useState('2026-12-10 16:00');

  const loadRecoveries = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ requests: RecoveryRequest[]; records: RecoveryRecord[] }>('/recoveries');
      setRequests(res.requests);
      setRecords(res.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recovery records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecoveries();
  }, [loadRecoveries]);

  const isAdmin = user?.role === UserRole.ORG_ADMIN || user?.role === UserRole.PLATFORM_ADMIN;

  const handleScheduleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget) return;
    setError(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/recoveries/${scheduleTarget.id}/schedule-handover`, {
        method: 'POST',
        body: JSON.stringify({ handoverLocation, handoverScheduledAt }),
      });
      setStatusMsg(`Handover scheduled for ${scheduleTarget.investigationId}.`);
      setScheduleTarget(null);
      await loadRecoveries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule handover.');
    }
  };

  const handleConfirmRecovery = async (recId: string) => {
    setError(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/recoveries/${recId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ notes: 'Handover PIN verified and item returned to owner.' }),
      });
      setStatusMsg('Recovery confirmed and archived.');
      await loadRecoveries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm recovery.');
    }
  };

  if (loading && requests.length === 0) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
          Recovery Management
        </h1>
        <p className="text-sm text-[#64748B] mt-1">
          Track verified cases through human review, handover scheduling, and final recovery confirmation.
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

      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#0F172A]">
          Active Recovery Pipelines ({requests.length})
        </h2>
        {requests.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-[#64748B] shadow-xs">
            No active recovery requests yet.
          </div>
        ) : (
          requests.map((req) => {
            const currentIdx = STAGES.indexOf(req.stage);
            return (
              <article
                key={req.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#64748B] font-mono-tabular">
                      {req.id} · {req.investigationId} · {req.lostItemId} ↔ {req.foundItemId}
                    </p>
                    <h3 className="font-display text-base font-semibold text-[#0F172A] mt-1">
                      Verification Session {req.verificationSessionId}
                    </h3>
                  </div>
                  <StatusIndicator label={req.stage} />
                </div>

                <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {STAGES.map((stage, idx) => {
                    const reached = idx <= currentIdx;
                    return (
                      <li
                        key={stage}
                        className={`p-3 rounded-lg border text-xs ${
                          reached
                            ? 'bg-indigo-50/70 border-indigo-200 text-[#0F172A]'
                            : 'bg-[#F8FAFC] border-slate-200 text-[#64748B]'
                        }`}
                      >
                        <span className="font-mono-tabular text-[11px] font-semibold text-[#4F46E5]">0{idx + 1}.</span>
                        <p className="font-medium mt-0.5">{stage.replace(/_/g, ' ')}</p>
                      </li>
                    );
                  })}
                </ol>

                {req.handoverLocation && (
                  <div className="p-4 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs space-y-1">
                    <p className="text-[#0F172A] font-medium">
                      Handover Location: {req.handoverLocation} · {req.handoverScheduledAt}
                    </p>
                    <p className="text-emerald-700 font-mono-tabular font-semibold">
                      Collection PIN: {req.handoverCode}
                    </p>
                  </div>
                )}

                {isAdmin && req.stage !== RecoveryStage.RECOVERED && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {req.stage !== RecoveryStage.HANDOVER_SCHEDULED && (
                      <button
                        type="button"
                        onClick={() => setScheduleTarget(req)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
                      >
                        <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Schedule Handover</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleConfirmRecovery(req.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Confirm Final Recovery</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
        <h2 className="font-display text-lg font-semibold text-[#0F172A] mb-4">
          Confirmed Recovery Records ({records.length})
        </h2>
        {records.length === 0 ? (
          <p className="text-sm text-[#64748B]">No completed recoveries archived yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Confirmed recovery records</caption>
              <thead>
                <tr className="border-b border-slate-200 text-xs text-[#64748B]">
                  <th scope="col" className="py-2 pr-4 font-medium">Record ID</th>
                  <th scope="col" className="py-2 px-3 font-medium">Case</th>
                  <th scope="col" className="py-2 px-3 font-medium">Notes</th>
                  <th scope="col" className="py-2 pl-3 font-medium text-right">Recovered At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((rec) => (
                  <tr key={rec.id}>
                    <td className="py-2.5 pr-4 font-mono-tabular font-semibold text-emerald-700">{rec.id}</td>
                    <td className="py-2.5 px-3 font-mono-tabular text-xs text-[#0F172A]">
                      {rec.investigationId}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[#64748B]">{rec.notes}</td>
                    <td className="py-2.5 pl-3 text-right font-mono-tabular text-xs text-[#64748B]">
                      {new Date(rec.recoveredAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title="Schedule Item Handover"
        description="Assign pickup location and time after ownership verification approval."
      >
        <form onSubmit={handleScheduleHandover} className="space-y-4">
          <div>
            <label htmlFor="handover-loc" className="block text-sm font-medium text-[#0F172A] mb-1.5">
              Custody Handover Location
            </label>
            <input
              id="handover-loc"
              type="text"
              required
              value={handoverLocation}
              onChange={(e) => setHandoverLocation(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
            />
          </div>
          <div>
            <label htmlFor="handover-time" className="block text-sm font-medium text-[#0F172A] mb-1.5">
              Scheduled Date &amp; Time
            </label>
            <input
              id="handover-time"
              type="text"
              required
              value={handoverScheduledAt}
              onChange={(e) => setHandoverScheduledAt(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setScheduleTarget(null)}
              className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-[#0F172A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
            >
              Confirm Handover Slot
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
