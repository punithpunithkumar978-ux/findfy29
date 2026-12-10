import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bell, CalendarClock, MapPin, RefreshCw } from 'lucide-react';
import { apiRequest } from '../services/apiClient.ts';
import {
  DashboardAnalytics,
  Investigation,
  RecoveryRoom,
  UserDashboardSummary,
} from '../types/domain.ts';
import { ImageFallbackFrame, StatusIndicator } from '../components/StatusBadge.tsx';

export function DashboardPage() {
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [summary, setSummary] = useState<UserDashboardSummary | null>(null);
  const [rooms, setRooms] = useState<RecoveryRoom[]>([]);
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, iRes, sRes, rRes] = await Promise.all([
        apiRequest<{ analytics: DashboardAnalytics }>('/analytics'),
        apiRequest<{ investigations: Investigation[] }>('/investigations'),
        apiRequest<{ summary: UserDashboardSummary }>('/dashboard/summary'),
        apiRequest<{ rooms: RecoveryRoom[] }>('/recovery-rooms'),
      ]);
      setAnalytics(aRes.analytics);
      setInvestigations(iRes.investigations);
      setSummary(sRes.summary);
      setRooms(rRes.rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !analytics) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
            Operational Overview
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Live figures computed from stored reports, Recovery Hub workspaces, and AI agent runs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-[#0F172A] whitespace-nowrap transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {analytics &&
        analytics.totals.lostReports === 0 &&
        analytics.totals.foundReports === 0 &&
        rooms.length === 0 &&
        investigations.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3 shadow-xs">
            <p className="text-sm font-medium text-[#0F172A]">
              No reports yet. Be the first to report a lost or found item.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/app/report-lost"
                className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white transition-colors"
              >
                Report Lost Item
              </Link>
              <Link
                to="/app/report-found"
                className="px-4 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-[#0F172A] transition-colors"
              >
                Report Found Item
              </Link>
            </div>
          </div>
        )}

      {/* Personal Recovery Metrics */}
      {summary && (
        <section aria-label="My Recovery Metrics" className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'MY LOST REPORTS', value: summary.myLostReports, color: 'text-[#0F172A]' },
            { label: 'MY FOUND RESPONSES', value: summary.myFoundResponses, color: 'text-[#0F172A]' },
            { label: 'POTENTIAL MATCHES', value: summary.potentialMatches, color: 'text-[#4F46E5]' },
            { label: 'ACTIVE RECOVERY ROOMS', value: summary.activeRecoveryRooms, color: 'text-[#4F46E5]' },
            { label: 'PENDING VERIFICATIONS', value: summary.pendingVerifications, color: 'text-amber-600' },
            { label: 'VIDEO CALLS', value: summary.videoCalls, color: 'text-[#0F172A]' },
            { label: 'ITEMS RECOVERED', value: summary.itemsRecovered, color: 'text-emerald-600' },
            { label: 'MY FEEDBACK', value: summary.myFeedback, color: 'text-[#0F172A]' },
          ].map((stat) => (
            <div key={stat.label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">{stat.label}</p>
              <p className={`font-mono-tabular text-2xl font-bold mt-1 ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </section>
      )}

      {/* Upcoming Collection Meetings & Notifications Snapshot */}
      {summary && ((summary.upcomingMeetings?.length ?? 0) > 0 || (summary.unreadNotifications ?? 0) > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                <span>Upcoming Collection Arrangements ({summary.upcomingMeetings?.length ?? 0})</span>
              </h2>
              <Link to="/app/recovery-rooms" className="text-xs font-medium text-[#4F46E5] hover:underline">
                Open Recovery Hub
              </Link>
            </div>
            {(summary.upcomingMeetings?.length ?? 0) === 0 ? (
              <p className="text-xs text-[#64748B]">No upcoming scheduled handovers right now.</p>
            ) : (
              <div className="space-y-2.5">
                {(summary.upcomingMeetings ?? []).map((m) => (
                  <div
                    key={m.roomId}
                    className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#0F172A]">{m.itemName}</p>
                      <p className="text-[#64748B] flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
                        <span>{m.collectionLocation} · {m.availableDates} ({m.availableTimeSlots})</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {m.pickupPin && (
                        <span className="font-mono-tabular font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                          {m.pickupPin}
                        </span>
                      )}
                      <Link
                        to={`/app/recovery-rooms/${m.roomId}`}
                        className="font-semibold text-[#4F46E5] hover:underline"
                      >
                        Open Hub
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 shadow-xs">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                  <span>Unread Alerts</span>
                </h2>
                <span className="font-mono-tabular text-lg font-bold text-[#4F46E5]">
                  {summary.unreadNotifications ?? 0}
                </span>
              </div>
              <p className="text-xs text-[#64748B]">
                Stay notified on new match candidates, verification requests, and handover confirmations.
              </p>
            </div>
            <Link
              to="/app/notifications"
              className="inline-flex justify-center px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white"
            >
              Review Notifications
            </Link>
          </div>
        </section>
      )}

      {/* Active Recovery Hub Cards */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Recovery Hub ({rooms.length})
          </h2>
          <Link to="/app/recovery-rooms" className="text-xs font-medium text-[#4F46E5] hover:underline">
            View All Recovery Rooms
          </Link>
        </div>
        {rooms.length === 0 ? (
          <p className="text-sm text-[#64748B]">
            No Recovery Rooms yet. Respond to a listing in LOST AROUND YOU or report a lost or found item.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rooms.slice(0, 4).map((room) => (
              <div
                key={room.id}
                className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ImageFallbackFrame
                    src={room.itemImageUrl || undefined}
                    alt={room.itemName}
                    title={room.itemName}
                    className="w-14 h-14 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-mono-tabular text-xs font-semibold text-[#4F46E5]">
                      {room.id} · {room.matchScore}% Similarity
                    </p>
                    <p className="text-sm font-semibold text-[#0F172A] truncate">{room.itemName}</p>
                    <div className="mt-1">
                      <StatusIndicator label={room.status} />
                    </div>
                  </div>
                </div>
                <Link
                  to={`/app/recovery-rooms/${room.id}`}
                  className="px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  Open Hub
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Organization / System Analytics */}
      {analytics && (
        <>
          <section aria-label="Organization metrics" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Lost Reports', value: analytics.totals.lostReports, color: 'text-[#0F172A]' },
              { label: 'Found Reports', value: analytics.totals.foundReports, color: 'text-[#0F172A]' },
              { label: 'Potential Matches', value: analytics.totals.potentialMatches, color: 'text-[#4F46E5]' },
              { label: 'Active Cases', value: analytics.totals.activeInvestigations, color: 'text-[#4F46E5]' },
              { label: 'Pending Verification', value: analytics.totals.pendingVerification, color: 'text-amber-600' },
              { label: 'Recoveries', value: analytics.totals.successfulRecoveries, color: 'text-emerald-600' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <p className="text-xs text-[#64748B]">{kpi.label}</p>
                <p className={`font-mono-tabular text-2xl font-bold mt-1 ${kpi.color}`}>{kpi.value}</p>
              </div>
            ))}
          </section>

          {/* Charts Grid */}
          <section aria-label="Analytics charts" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Reports by Category
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 mb-4">
                Comparison of lost and found reports across item categories
              </p>
              <div className="h-64 w-full">
                {analytics.reportsByCategory.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-[#64748B]">
                    No category data recorded yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.reportsByCategory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="category" stroke="#64748B" fontSize={12} />
                      <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E2E8F0',
                          color: '#0F172A',
                          borderRadius: '8px',
                        }}
                      />
                      <Bar dataKey="lost" name="Lost" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="found" name="Found" fill="#0F172A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Recovery Pipeline Distribution
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 mb-4">
                Active cases tracked across verification, review, handover, and completion
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.recoveryStats}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="stage" stroke="#64748B" fontSize={11} />
                    <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                        color: '#0F172A',
                        borderRadius: '8px',
                      }}
                    />
                    <Bar dataKey="count" name="Cases" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Organization Activity & Agent Execution Stats */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#0F172A] mb-4">
                Agent Execution Statistics
              </h2>
              {analytics.agentExecutionStats.length === 0 ? (
                <p className="text-sm text-[#64748B]">
                  No agent activity yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">Agent execution statistics</caption>
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-[#64748B]">
                        <th scope="col" className="py-2 pr-4 font-medium">Agent</th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">Runs</th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">Completed</th>
                        <th scope="col" className="py-2 pl-3 font-medium text-right">Avg Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.agentExecutionStats.map((row) => (
                        <tr key={row.agent}>
                          <td className="py-2.5 pr-4 font-medium text-[#0F172A]">{row.agent}</td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-[#64748B]">
                            {row.executions}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-emerald-600 font-semibold">
                            {row.completed}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-mono-tabular text-[#64748B]">
                            {row.avgDurationMs} ms
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#0F172A] mb-4">
                Organization Activity
              </h2>
              {analytics.organizationActivity.length === 0 ? (
                <p className="text-sm text-[#64748B]">No organizations registered yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">Organization activity summary</caption>
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-[#64748B]">
                        <th scope="col" className="py-2 pr-4 font-medium">Organization</th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">Total Reports</th>
                        <th scope="col" className="py-2 pl-3 font-medium text-right">Recoveries</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.organizationActivity.map((row) => (
                        <tr key={row.organization}>
                          <td className="py-2.5 pr-4 font-medium text-[#0F172A]">{row.organization}</td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-[#64748B]">
                            {row.reports}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-mono-tabular text-emerald-600 font-semibold">
                            {row.recoveries}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* Recent Investigations Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">
            Recent Investigations
          </h2>
          <Link
            to="/app/investigations"
            className="text-xs font-medium text-[#4F46E5] hover:underline"
          >
            Open Investigation Center
          </Link>
        </div>

        {investigations.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-sm text-[#64748B]">
              No active investigations yet. Report a lost or found item to trigger Chief Detective matching.
            </p>
            <div className="flex justify-center gap-3">
              <Link
                to="/app/report-lost"
                className="px-4 py-2 rounded-lg bg-[#4F46E5] text-xs font-semibold text-white"
              >
                Report Lost Item
              </Link>
              <Link
                to="/app/report-found"
                className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-[#0F172A]"
              >
                Report Found Item
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Recent investigations</caption>
              <thead>
                <tr className="border-b border-slate-200 text-xs text-[#64748B]">
                  <th scope="col" className="py-2.5 pr-4 font-medium">Case ID</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Items</th>
                  <th scope="col" className="py-2.5 px-3 font-medium text-right">Match Score</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Status</th>
                  <th scope="col" className="py-2.5 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {investigations.slice(0, 6).map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-mono-tabular font-semibold text-[#0F172A]">
                      {inv.id}
                    </td>
                    <td className="py-3 px-3 font-mono-tabular text-xs text-[#64748B]">
                      {inv.lostItemId} / {inv.foundItemId}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-[#4F46E5]">
                      {inv.matchScore}/100
                    </td>
                    <td className="py-3 px-3">
                      <StatusIndicator label={inv.status} />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <Link
                        to={`/app/investigations/${inv.id}`}
                        className="text-xs font-semibold text-[#4F46E5] hover:underline"
                      >
                        Inspect
                      </Link>
                    </td>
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
