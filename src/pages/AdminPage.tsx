import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../services/apiClient.ts';
import {
  AuditLog,
  CollectionArrangement,
  RecoveryRoom,
  VerificationEvidence,
  VerificationSessionPublic,
  VerificationState,
} from '../types/domain.ts';
import { StatusIndicator } from '../components/StatusBadge.tsx';

interface AdminOverview {
  rooms: RecoveryRoom[];
  roomsNeedingReview: RecoveryRoom[];
  suspiciousRooms: RecoveryRoom[];
  pendingEvidence: VerificationEvidence[];
  collections: CollectionArrangement[];
  stats: {
    totalRooms: number;
    recoveredRooms: number;
    flaggedCount: number;
    pendingEvidenceCount: number;
  };
}

export function AdminPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [verifications, setVerifications] = useState<VerificationSessionPublic[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiRequest<{ logs: AuditLog[] }>('/audit-logs'),
      apiRequest<{ sessions: VerificationSessionPublic[] }>('/verifications'),
      apiRequest<AdminOverview>('/admin/overview'),
    ])
      .then(([logRes, verRes, overRes]) => {
        setLogs(logRes.logs);
        setVerifications(verRes.sessions);
        setOverview(overRes);
      })
      .finally(() => setLoading(false));
  }, []);

  const pendingReviews = verifications.filter(
    (v) =>
      v.status === VerificationState.RECOMMENDED_FOR_REVIEW ||
      v.status === VerificationState.IN_PROGRESS ||
      v.status === VerificationState.ADDITIONAL_EVIDENCE_REQUIRED
  );

  if (loading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
          Administration &amp; Security Audit
        </h1>
        <p className="text-sm text-[#64748B] mt-1">
          Organization oversight across Recovery Hubs, ownership proof review, safety flags, collection schedules, and audit logs.
        </p>
      </div>

      {overview && (
        <section aria-label="Administration metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <p className="text-xs text-[#64748B]">Recovery Rooms</p>
            <p className="font-mono-tabular text-2xl font-bold text-[#0F172A] mt-1">{overview.stats.totalRooms}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <p className="text-xs text-[#64748B]">Pending Proof Reviews</p>
            <p className="font-mono-tabular text-2xl font-bold text-amber-600 mt-1">{overview.stats.pendingEvidenceCount}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <p className="text-xs text-[#64748B]">Safety Flagged</p>
            <p className="font-mono-tabular text-2xl font-bold text-red-600 mt-1">{overview.stats.flaggedCount}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <p className="text-xs text-[#64748B]">Recovered Rooms</p>
            <p className="font-mono-tabular text-2xl font-bold text-emerald-600 mt-1">{overview.stats.recoveredRooms}</p>
          </div>
        </section>
      )}

      {overview && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
          <h2 className="font-display text-lg font-semibold text-[#0F172A]">
            Recovery Hubs Requiring Review &amp; Flagged Cases ({overview.roomsNeedingReview.length})
          </h2>
          {overview.roomsNeedingReview.length === 0 ? (
            <p className="text-sm text-[#64748B]">No Recovery Rooms currently flagged or pending proof approval.</p>
          ) : (
            <div className="space-y-3">
              {overview.roomsNeedingReview.map((room) => (
                <div
                  key={room.id}
                  className="p-4 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <p className="font-mono-tabular text-sm font-semibold text-[#0F172A]">
                      {room.id} · {room.itemName} ({room.matchScore}% similarity)
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Owner: {room.ownerDisplayName} · Finder: {room.finderDisplayName}
                      {room.suspiciousFlagged ? ' · FLAGGED SAFETY REVIEW' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <StatusIndicator label={room.status} />
                    <Link
                      to={`/app/recovery-rooms/${room.id}`}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white"
                    >
                      Inspect Hub
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
        <h2 className="font-display text-lg font-semibold text-[#0F172A]">
          Verification Review Queue ({pendingReviews.length})
        </h2>
        {pendingReviews.length === 0 ? (
          <p className="text-sm text-[#64748B]">No claims awaiting administrator review.</p>
        ) : (
          <div className="space-y-3">
            {pendingReviews.map((v) => (
              <div
                key={v.id}
                className="p-4 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <p className="font-mono-tabular text-sm font-semibold text-[#0F172A]">
                    {v.id} · {v.investigationId}
                  </p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Consistency Score: {v.aiConsistencyScore ?? 'Pending'}/100 · {v.lostItemId} ↔ {v.foundItemId}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <StatusIndicator label={v.status} />
                  <Link
                    to={v.recoveryRoomId ? `/app/recovery-rooms/${v.recoveryRoomId}` : `/app/verifications?session=${v.id}`}
                    className="px-3.5 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
                  >
                    Review
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
        <h2 className="font-display text-lg font-semibold text-[#0F172A]">
          Audit Log ({logs.length})
        </h2>
        {logs.length === 0 ? (
          <p className="text-sm text-[#64748B]">No audit entries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Organization security and recovery audit log</caption>
              <thead>
                <tr className="border-b border-slate-200 text-[#64748B]">
                  <th scope="col" className="py-2 pr-3 font-medium">Timestamp</th>
                  <th scope="col" className="py-2 px-3 font-medium">Action</th>
                  <th scope="col" className="py-2 px-3 font-medium">Actor Role</th>
                  <th scope="col" className="py-2 px-3 font-medium">Target</th>
                  <th scope="col" className="py-2 pl-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 font-mono-tabular text-[#64748B] whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-[#0F172A] font-medium">{log.action}</td>
                    <td className="py-2.5 px-3 text-[#4F46E5] font-medium">{log.actorRole}</td>
                    <td className="py-2.5 px-3 font-mono-tabular text-[#64748B]">
                      {log.targetType}:{log.targetId}
                    </td>
                    <td className="py-2.5 pl-3 text-[#64748B]">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
