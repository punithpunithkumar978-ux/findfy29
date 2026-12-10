import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Flag, ShieldCheck, ThumbsDown } from 'lucide-react';
import { apiRequest } from '../services/apiClient.ts';
import {
  FoundItemPublic,
  LostItemPublic,
  MatchCandidate,
} from '../types/domain.ts';
import { ImageFallbackFrame, StatusIndicator } from '../components/StatusBadge.tsx';

interface EnrichedMatch extends MatchCandidate {
  investigationId: string | null;
  investigationStatus: string | null;
  lostItem: LostItemPublic | null;
  foundItem: FoundItemPublic | null;
}

const BREAKDOWN_LABELS: Array<{ key: keyof MatchCandidate['breakdown']; label: string; weight: string }> = [
  { key: 'imageSimilarity', label: 'Image Feature Similarity', weight: '30%' },
  { key: 'descriptionSimilarity', label: 'Description Similarity', weight: '25%' },
  { key: 'categoryMatch', label: 'Category Match', weight: '15%' },
  { key: 'locationRelevance', label: 'Location Relevance', weight: '15%' },
  { key: 'timestampRelevance', label: 'Timestamp Relevance', weight: '10%' },
  { key: 'brandAndColor', label: 'Brand & Color', weight: '5%' },
];

export function MatchesPage() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState<EnrichedMatch[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ matches: EnrichedMatch[] }>('/matches');
      setMatches(res.matches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load match candidates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  const handleRequestVerification = async (matchId: string) => {
    setActionMsg(null);
    setError(null);
    try {
      const res = await apiRequest<{ session: { id: string } }>('/verifications/request', {
        method: 'POST',
        body: JSON.stringify({ matchCandidateId: matchId }),
      });
      navigate(`/app/verifications?session=${res.session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate verification.');
    }
  };

  const handleReject = async (matchId: string) => {
    setActionMsg(null);
    try {
      await apiRequest(`/matches/${matchId}/reject`, { method: 'POST' });
      setActionMsg(`Match ${matchId} marked as Rejected.`);
      await loadMatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject candidate.');
    }
  };

  const handleFlag = async (matchId: string) => {
    setActionMsg(null);
    try {
      await apiRequest(`/matches/${matchId}/flag`, { method: 'POST' });
      setActionMsg(`Match ${matchId} flagged for administrator inspection.`);
      await loadMatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not flag candidate.');
    }
  };

  const filtered = matches.filter((m) =>
    filterStatus === 'ALL' ? true : m.status === filterStatus
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
            Intelligent Match Candidates
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Transparent 6-signal similarity scoring across visual traits, descriptions, distance, and timestamps.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter matches by status"
          className="flex flex-wrap gap-1 p-1 bg-white border border-slate-200 rounded-lg"
        >
          {['ALL', 'Potential Match', 'Verification Requested', 'Verified', 'Rejected'].map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={filterStatus === st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                filterStatus === st
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {st === 'ALL' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      {actionMsg && (
        <div role="status" aria-live="polite" className="p-3.5 rounded-lg bg-indigo-50 border border-indigo-200 text-sm text-indigo-950">
          {actionMsg}
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3 shadow-xs">
          <p className="text-sm text-[#64748B]">
            {matches.length === 0
              ? "No matches found yet. We'll keep looking as new items are reported."
              : 'No match candidates found under this filter.'}
          </p>
          <Link
            to="/app/report-lost"
            className="inline-block px-4 py-2 rounded-lg bg-[#4F46E5] text-xs font-semibold text-white"
          >
            Submit New Report
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {filtered.map((m) => (
            <article
              key={m.id}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-[#64748B]">
                    <span className="font-mono-tabular">{m.id}</span>
                    {m.investigationId ? ` · ${m.investigationId}` : ''} ·{' '}
                    {m.scoringSource === 'gemini_hybrid' ? 'Gemini Hybrid' : 'Deterministic Scoring'}
                  </p>
                  <h2 className="font-display text-lg font-semibold text-[#0F172A] mt-1">
                    {m.lostItem?.itemName || m.lostItemId} ↔ {m.foundItem?.itemName || m.foundItemId}
                  </h2>
                </div>

                <div className="flex items-center gap-5">
                  <div className="text-right">
                    <p className="text-xs text-[#64748B]">Similarity Score</p>
                    <p className="font-mono-tabular text-2xl font-bold text-[#4F46E5]">
                      {m.weightedScore}/100
                    </p>
                  </div>
                  <StatusIndicator label={m.status} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-[#64748B]">
                    Lost Report · <span className="font-mono-tabular">{m.lostItemId}</span>
                  </p>
                  {m.lostItem?.imageUrls[0] && (
                    <ImageFallbackFrame
                      src={m.lostItem.imageUrls[0]}
                      alt={m.lostItem.itemName}
                      title={m.lostItem.itemName}
                      className="w-full h-40"
                    />
                  )}
                  <p className="text-sm text-[#0F172A]">{m.lostItem?.description}</p>
                  <p className="text-xs text-[#64748B]">
                    {m.lostItem?.location} · {m.lostItem?.dateLost} {m.lostItem?.approximateTime}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-[#64748B]">
                    Public Found Report · <span className="font-mono-tabular">{m.foundItemId}</span>
                  </p>
                  {m.foundItem?.imageUrls[0] && (
                    <ImageFallbackFrame
                      src={m.foundItem.imageUrls[0]}
                      alt={m.foundItem.itemName}
                      title={m.foundItem.itemName}
                      className="w-full h-40"
                    />
                  )}
                  <p className="text-sm text-[#0F172A]">{m.foundItem?.publicDescription}</p>
                  <p className="text-xs text-[#64748B]">
                    {m.foundItem?.foundLocation} · Custody: {m.foundItem?.custodyLocation}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-slate-100">
                <div className="lg:col-span-5 space-y-2">
                  <h3 className="text-xs font-semibold text-[#0F172A]">Match &amp; Location Reasoning</h3>
                  <p className="text-sm text-[#64748B] leading-relaxed">{m.matchExplanation}</p>
                  <p className="text-xs text-[#4F46E5] font-mono-tabular font-medium">
                    {m.distanceKm !== null ? `${m.distanceKm} km distance` : 'Distance N/A'} ·{' '}
                    {m.hoursApart !== null ? `${m.hoursApart} hrs delta` : 'Time N/A'}
                  </p>
                </div>

                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {BREAKDOWN_LABELS.map((item) => (
                    <div key={item.key} className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                      <div className="flex items-center justify-between text-xs text-[#64748B]">
                        <span className="truncate pr-2">{item.label}</span>
                        <span className="font-mono-tabular">{item.weight}</span>
                      </div>
                      <p className="font-mono-tabular text-base font-semibold text-[#0F172A] mt-1">
                        {m.breakdown[item.key]}/100
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2.5">
                  {m.status !== 'Rejected' && m.status !== 'Verified' && (
                    <button
                      type="button"
                      onClick={() => handleRequestVerification(m.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white whitespace-nowrap transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {m.status === 'Verification Requested'
                          ? 'Open Verification Session'
                          : 'Request Ownership Verification'}
                      </span>
                    </button>
                  )}

                  {m.investigationId && (
                    <Link
                      to={`/app/investigations/${m.investigationId}`}
                      className="px-4 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-[#0F172A] whitespace-nowrap"
                    >
                      Open Investigation
                    </Link>
                  )}
                </div>

                {m.status !== 'Rejected' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReject(m.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-red-300 text-xs font-medium text-[#64748B] hover:text-red-700 whitespace-nowrap"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFlag(m.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-amber-300 text-xs font-medium text-[#64748B] hover:text-amber-700 whitespace-nowrap"
                    >
                      <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Flag Suspicious</span>
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
