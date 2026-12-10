import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageSquare, Search, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../services/apiClient.ts';
import { RecoveryConfirmation, RecoveryRoom, RecoveryWorkflowStatus } from '../types/domain.ts';
import { ImageFallbackFrame, StatusIndicator } from '../components/StatusBadge.tsx';

interface EnrichedRecoveryRoom extends RecoveryRoom {
  organizationName: string;
  confirmation: RecoveryConfirmation | null;
  evidenceCount: number;
  unreadCount: number;
}

export function RecoveryRoomsListPage() {
  const [rooms, setRooms] = useState<EnrichedRecoveryRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'ACTIVE' | 'RECOVERED'>('ALL');

  useEffect(() => {
    setLoading(true);
    apiRequest<{ rooms: EnrichedRecoveryRoom[] }>('/recovery-rooms')
      .then((res) => setRooms(res.rooms))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load Recovery Hub rooms.'))
      .finally(() => setLoading(false));
  }, []);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      const isRec =
        r.status === RecoveryWorkflowStatus.RECOVERED ||
        r.status === RecoveryWorkflowStatus.FEEDBACK_PENDING ||
        r.status === RecoveryWorkflowStatus.CLOSED ||
        Boolean(r.confirmation?.completed);

      if (filterMode === 'RECOVERED' && !isRec) return false;
      if (filterMode === 'ACTIVE' && isRec) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          r.itemName.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q) ||
          r.ownerDisplayName.toLowerCase().includes(q) ||
          r.finderDisplayName.toLowerCase().includes(q) ||
          r.organizationName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rooms, filterMode, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
            Recovery Hub
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Private two-party workspaces connecting owners, finders, AI verification, live video checks, and safe handover scheduling.
          </p>
        </div>
        <Link
          to="/"
          className="px-4 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-[#0F172A] shadow-xs"
        >
          Browse Lost Around You
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search recovery rooms"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, room ID, participant, or organization..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A] placeholder:text-[#64748B]"
          />
        </div>
        <div
          role="group"
          aria-label="Filter recovery rooms"
          className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg"
        >
          {(['ALL', 'ACTIVE', 'RECOVERED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={filterMode === tab}
              onClick={() => setFilterMode(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                filterMode === tab
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {tab === 'ALL' ? `All (${rooms.length})` : tab === 'ACTIVE' ? 'Active' : 'Recovered'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-52 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-[#64748B]">
            {rooms.length === 0
              ? 'You do not have any active Recovery Rooms yet. Respond to a listing in "LOST AROUND YOU" or report a lost/found item.'
              : 'No Recovery Rooms match your current filter.'}
          </p>
          <div className="flex justify-center gap-3">
            <Link
              to="/"
              className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
            >
              Open Community Feed
            </Link>
            <Link
              to="/app/report-lost"
              className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-[#0F172A]"
            >
              Report Lost Item
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredRooms.map((room) => (
            <article
              key={room.id}
              className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 flex flex-col justify-between gap-4 shadow-xs transition-colors"
            >
              <div className="flex gap-4">
                <ImageFallbackFrame
                  src={room.itemImageUrl || undefined}
                  alt={room.itemName}
                  title={room.itemName}
                  className="w-24 h-24 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-[#4F46E5]">
                      {room.id} · {room.matchScore}% Similarity
                    </span>
                    {room.unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 font-mono-tabular font-semibold text-[#4F46E5]">
                        {room.unreadCount} unread
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-lg font-semibold text-[#0F172A] truncate">
                    {room.itemName}
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Owner: <span className="text-[#0F172A] font-medium">{room.ownerDisplayName}</span> · Finder:{' '}
                    <span className="text-[#0F172A] font-medium">{room.finderDisplayName}</span>
                  </p>
                  <StatusIndicator label={room.status} />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#64748B] space-y-1">
                <p className="flex items-center gap-1.5 text-[#0F172A]">
                  <MessageSquare className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" aria-hidden="true" />
                  <span className="truncate">{room.lastMessagePreview}</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>
                    {room.evidenceCount} proof(s) ·{' '}
                    {room.confirmation?.completed
                      ? 'Dual handover confirmed'
                      : room.confirmation?.ownerConfirmed || room.confirmation?.finderConfirmed
                        ? 'Awaiting counterpart confirmation'
                        : 'Pending verification & handover'}
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-[#64748B] truncate">{room.organizationName}</span>
                <Link
                  to={`/app/recovery-rooms/${room.id}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white whitespace-nowrap transition-colors"
                >
                  <span>Open Recovery Hub</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
