import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Eye,
  GitCompareArrows,
  HeartHandshake,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  Workflow,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import {
  AppreciationMessage,
  CommunityLostFeedItem,
  ItemCategory,
  RecoveryWorkflowStatus,
} from '../types/domain.ts';
import { FoundResponseModal } from '../components/FoundResponseModal.tsx';
import { Modal } from '../components/Modal.tsx';
import { ImageFallbackFrame, StatusIndicator } from '../components/StatusBadge.tsx';

interface PublicResponseSummary {
  id: string;
  finderDisplayName: string;
  foundLocation: string;
  dateFound: string;
  approximateTime: string;
  itemCondition?: string;
  observations?: string;
  imageUrls?: string[];
  status: RecoveryWorkflowStatus;
  createdAt: string;
}

const AGENTS = [
  {
    num: '01.',
    name: 'Vision Detective',
    icon: Eye,
    summary:
      'Extracts structured object category, brand, color, shape, and visible traits from uploaded item photos using Gemini multimodal reasoning.',
  },
  {
    num: '02.',
    name: 'Match Intelligence',
    icon: GitCompareArrows,
    summary:
      'Computes transparent similarity breakdowns across visual traits (30%), descriptions (25%), category (15%), location (15%), time (10%), and brand/color (5%).',
  },
  {
    num: '03.',
    name: 'Location Detective',
    icon: MapPin,
    summary:
      'Evaluates real Haversine coordinates, campus building proximity, and chronological windows without fabricating location data.',
  },
  {
    num: '04.',
    name: 'Ownership Verifier',
    icon: ShieldCheck,
    summary:
      'Runs private non-leading verification questions and proof checks inside scoped Recovery Hubs, requiring human review before handover.',
  },
  {
    num: '05.',
    name: 'Chief Detective',
    icon: Workflow,
    summary:
      'Orchestrates every report pipeline, logs agent telemetry, opens investigations, and coordinates dual-party recovery confirmation.',
  },
];

const TARGET_ORGS = [
  'Universities & Colleges',
  'Schools & Campuses',
  'Corporate Campuses',
  'Hospitals & Clinics',
  'Airports & Transit Hubs',
  'Shopping Malls',
  'Event Organizations',
  'Community Networks',
];

const FEED_CATEGORIES = [
  'All Categories',
  ItemCategory.ELECTRONICS,
  ItemCategory.WALLETS,
  ItemCategory.DOCUMENTS,
  ItemCategory.BAGS,
  ItemCategory.ACCESSORIES,
  ItemCategory.KEYS,
];

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (Number.isNaN(diffSec) || diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function CardImageCarousel({
  imageUrls,
  itemName,
  listingType,
  isRecovered,
}: {
  imageUrls: string[];
  itemName: string;
  listingType: 'LOST' | 'FOUND';
  isRecovered: boolean;
}) {
  const [index, setIndex] = useState(0);
  const safeImages = imageUrls.length > 0 ? imageUrls : [];
  const activeSrc = safeImages[index];

  return (
    <div className="relative aspect-[4/3] w-full bg-slate-100 border-b border-slate-200 overflow-hidden group">
      <ImageFallbackFrame
        src={activeSrc}
        alt={`${itemName} photograph`}
        title={itemName}
        className="w-full h-full rounded-none border-0"
      />

      {/* Crisp Editorial Label Overlay */}
      <div className="absolute top-3 left-3 flex items-center gap-1.5">
        <span
          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide uppercase shadow-xs ${
            isRecovered
              ? 'bg-emerald-700 text-white'
              : listingType === 'FOUND'
                ? 'bg-[#4F46E5] text-white'
                : 'bg-[#0F172A] text-white'
          }`}
        >
          {isRecovered ? 'Recovered' : listingType === 'FOUND' ? 'Found Item' : 'Lost Item'}
        </span>
      </div>

      {safeImages.length > 1 && (
        <>
          <button
            type="button"
            aria-label={`Previous photo of ${itemName}`}
            onClick={() => setIndex((prev) => (prev - 1 + safeImages.length) % safeImages.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-sm flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Next photo of ${itemName}`}
            onClick={() => setIndex((prev) => (prev + 1) % safeImages.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-sm flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="absolute bottom-2.5 inset-x-0 flex items-center justify-center gap-1">
            {safeImages.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`View photo ${i + 1}`}
                aria-pressed={i === index}
                onClick={() => setIndex(i)}
                className={`h-1.5 rounded-full transition-all ${
                  i === index ? 'w-4 bg-white' : 'w-1.5 bg-white/60'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function LandingPage() {
  const { user } = useAuth();

  // Community feed state
  const [feedItems, setFeedItems] = useState<CommunityLostFeedItem[]>([]);
  const [appreciations, setAppreciations] = useState<AppreciationMessage[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [listingType, setListingType] = useState<'ALL' | 'LOST' | 'FOUND'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All Categories');
  const [sortMode, setSortMode] = useState<'recently_reported' | 'latest' | 'nearby'>('recently_reported');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  const [detailItem, setDetailItem] = useState<CommunityLostFeedItem | null>(null);
  const [detailPhotoIndex, setDetailPhotoIndex] = useState(0);
  const [detailResponses, setDetailResponses] = useState<PublicResponseSummary[]>([]);
  const [respondItem, setRespondItem] = useState<CommunityLostFeedItem | null>(null);

  const loadFeed = useCallback(async () => {
    setFeedLoading(true);
    try {
      const params = new URLSearchParams({
        limit: '15',
        sort: sortMode,
        listingType,
      });
      if (selectedCategory !== 'All Categories') {
        params.set('category', selectedCategory);
      }
      if (searchQuery.trim()) {
        params.set('search', searchQuery.trim());
      }
      if (locationFilter.trim()) {
        params.set('location', locationFilter.trim());
      }
      if (sortMode === 'nearby' && coords) {
        params.set('lat', String(coords.lat));
        params.set('lng', String(coords.lng));
      }
      const res = await apiRequest<{
        items: CommunityLostFeedItem[];
        appreciationMessages?: AppreciationMessage[];
      }>(`/community/feed?${params.toString()}`);
      setFeedItems(res.items || []);
      setAppreciations(res.appreciationMessages || []);
    } catch {
      // Safe fallback when offline / unit tests without mounted server
    } finally {
      setFeedLoading(false);
    }
  }, [listingType, selectedCategory, searchQuery, locationFilter, sortMode, coords]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const handleOpenDetails = async (item: CommunityLostFeedItem) => {
    setDetailItem(item);
    setDetailPhotoIndex(0);
    setDetailResponses([]);
    if (item.listingType !== 'FOUND') {
      try {
        const res = await apiRequest<{
          item: CommunityLostFeedItem;
          responses: PublicResponseSummary[];
        }>(`/lost-items/${encodeURIComponent(item.id)}/public`);
        setDetailItem(res.item);
        setDetailResponses(res.responses || []);
      } catch {
        // Keep feed card summary if offline
      }
    }
  };

  const handleNearbyToggle = () => {
    setGeoNotice(null);
    if (coords) {
      setSortMode('nearby');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoNotice('Browser geolocation is unavailable on this device. Filter by location name instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortMode('nearby');
        setGeoNotice(null);
      },
      () => {
        setGeoNotice(
          'Location permission is required for Nearby sorting. Please allow location access or use the location search filter.'
        );
      },
      { timeout: 5000 }
    );
  };

  const scrollToFeed = (mode: 'ALL' | 'LOST' | 'FOUND') => {
    setListingType(mode);
    const el = document.getElementById('lost-around-you');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#4F46E5] focus:text-white focus:rounded-lg"
      >
        Skip to main content
      </a>

      {/* Clean Single-Row Top Bar */}
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur-sm sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
          <Link
            to="/"
            className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-[#0F172A] text-white flex items-center justify-center text-xs font-extrabold">
              F
            </span>
            <span>FINDLY AI</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => scrollToFeed('ALL')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Explore
            </button>
            <button
              type="button"
              onClick={() => scrollToFeed('LOST')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Lost Items
            </button>
            <button
              type="button"
              onClick={() => scrollToFeed('FOUND')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Found Items
            </button>
            <a href="#agents" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              How It Works
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {user && (
              <Link
                to="/app/notifications"
                aria-label="Notifications"
                className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                <Bell className="w-4 h-4" />
              </Link>
            )}
            <Link
              to={user ? '/app' : '/auth'}
              className="inline-flex items-center px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-900 whitespace-nowrap transition-colors"
            >
              {user ? 'Workspace' : 'Sign In'}
            </Link>
            <Link
              to={user ? '/app/report-lost' : '/auth'}
              className="inline-flex items-center px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white whitespace-nowrap transition-colors shadow-xs"
            >
              Report Lost Item
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main">
        {/* Crisp Editorial Hero */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">
                  Lost something? Let AI find it.
                </p>
                <h1
                  className="font-display font-bold tracking-tight text-[#0F172A] leading-[1.12]"
                  style={{ fontSize: 'clamp(2rem, 3.6vw, 3.1rem)', textWrap: 'balance' }}
                >
                  Community Lost &amp; Found, verified inside private Recovery Hubs.
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  Browse real-time lost and found reports across campuses and institutions. AI vision analysis matches belongings while keeping private ownership proof locked inside two-person Recovery Hubs.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    to={user ? '/app/report-lost' : '/auth'}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-sm font-semibold text-white whitespace-nowrap transition-colors shadow-xs"
                  >
                    <span>Report Lost Item</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <a
                    href="#lost-around-you"
                    className="inline-flex items-center px-5 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-900 whitespace-nowrap transition-colors"
                  >
                    Explore Discovery Feed
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100">
                  <img
                    src="/src/assets/images/hero_campus_recovery_1796877868978.jpg"
                    alt="University library study tables where campus belongings are tracked and safely recovered"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent">
                    <p className="text-sm font-semibold text-white">
                      Private verification before every handover
                    </p>
                    <p className="text-xs text-slate-200 mt-0.5">
                      Real-time chat, proof assessment, live WebRTC checks, and safe public desk pickup codes.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* COMMUNITY LOST & FOUND DISCOVERY FEED */}
        <section id="lost-around-you" className="max-w-7xl mx-auto px-4 sm:px-8 py-12 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#4F46E5] uppercase">
                Community Discovery Feed
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1">
                LOST AROUND YOU
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Public lost and found listings across organizations. Private ownership characteristics remain sealed.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Listing Type Toggle */}
              <div className="inline-flex p-1 rounded-lg bg-slate-200/70 border border-slate-200" role="group" aria-label="Listing type">
                {(
                  [
                    { key: 'ALL', label: 'All Reports' },
                    { key: 'LOST', label: 'Lost Items' },
                    { key: 'FOUND', label: 'Found Items' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={listingType === tab.key}
                    onClick={() => setListingType(tab.key)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      listingType === tab.key
                        ? 'bg-[#0F172A] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

            </div>
          </div>

          {/* Search, Location Filter & Sort Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-5">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search lost or found items"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search item name, brand, color..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500"
                />
              </div>

              <div className="relative md:col-span-4">
                <MapPin className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Filter by location or campus"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  placeholder="Filter by location or organization..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500"
                />
              </div>

              <div className="md:col-span-3 flex items-center justify-end gap-1.5" role="group" aria-label="Sort filters">
                <button
                  type="button"
                  aria-pressed={sortMode === 'recently_reported' || sortMode === 'latest'}
                  onClick={() => {
                    setGeoNotice(null);
                    setSortMode('recently_reported');
                  }}
                  className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    sortMode === 'recently_reported' || sortMode === 'latest'
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-slate-100 text-slate-700 hover:text-slate-900'
                  }`}
                >
                  Recently Reported
                </button>
                <button
                  type="button"
                  aria-pressed={sortMode === 'nearby'}
                  onClick={handleNearbyToggle}
                  className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    sortMode === 'nearby'
                      ? 'bg-[#4F46E5] text-white'
                      : 'bg-slate-100 text-slate-700 hover:text-slate-900'
                  }`}
                >
                  Nearby
                </button>
              </div>
            </div>

            {geoNotice && (
              <p role="status" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {geoNotice}
              </p>
            )}

            {/* Category Tabs */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100" role="group" aria-label="Category filters">
              {FEED_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#4F46E5] text-white'
                      : 'bg-slate-100 hover:bg-slate-200/70 text-slate-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Discovery Grid */}
          {feedLoading && feedItems.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : feedItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {!searchQuery.trim() &&
                !locationFilter.trim() &&
                selectedCategory === 'All Categories' &&
                listingType === 'ALL'
                  ? 'No reports yet. Be the first to report a lost or found item.'
                  : 'No matching lost or found listings in this filter right now.'}
              </p>
              <Link
                to={user ? '/app/report-lost' : '/auth'}
                className="inline-flex items-center px-4 py-2 rounded-lg bg-[#4F46E5] text-xs font-semibold text-white"
              >
                Publish Lost Item Report
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {feedItems.map((item) => {
                const isRecovered = item.status === 'Recovered' || item.workflowStatus === RecoveryWorkflowStatus.RECOVERED;
                const isFound = item.listingType === 'FOUND';
                return (
                  <article
                    key={`${item.listingType || 'LOST'}-${item.id}`}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-md transition-shadow"
                  >
                    <div>
                      <CardImageCarousel
                        imageUrls={item.imageUrls}
                        itemName={item.itemName}
                        listingType={isFound ? 'FOUND' : 'LOST'}
                        isRecovered={isRecovered}
                      />

                      <div className="p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-medium text-slate-700">
                            {item.category} · {item.color}
                            {item.brand && item.brand !== 'Unknown' ? ` · ${item.brand}` : ''}
                            {item.model ? ` ${item.model}` : ''}
                          </span>
                          <span className="font-mono-tabular">{formatRelativeTime(item.createdAt)}</span>
                        </div>

                        <div>
                          <h3 className="font-display text-lg font-semibold text-[#0F172A] leading-snug">
                            {item.itemName}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {isFound ? 'Found by' : 'Reported by'} {item.reporterName}
                          </p>
                        </div>

                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                          {item.description}
                        </p>

                        <div className="space-y-1 text-xs text-slate-500 pt-1">
                          <p className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {item.location}
                              {typeof item.distanceKm === 'number' ? ` (${item.distanceKm} km)` : ''}
                            </span>
                          </p>
                          <p className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            <span>
                              {item.dateLost} · {item.approximateTime}
                            </span>
                          </p>
                          <p className="flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="truncate">{item.organizationName}</span>
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                          <StatusIndicator label={item.workflowStatus} />
                          {!isFound && (
                            <span className="text-xs text-slate-500 font-mono-tabular">
                              {item.responseCount} {item.responseCount === 1 ? 'response' : 'responses'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-1 flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenDetails(item)}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors"
                      >
                        View Report
                      </button>
                      {!isFound ? (
                        <button
                          type="button"
                          onClick={() => setRespondItem(item)}
                          disabled={isRecovered}
                          className="flex-1 px-3 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                        >
                          I Found This Item
                        </button>
                      ) : (
                        <Link
                          to={user ? '/app/matches' : '/auth'}
                          className="flex-1 text-center px-3 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white transition-colors"
                        >
                          Check AI Matches
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* COMMUNITY SUCCESS STORIES */}
          {appreciations.length > 0 && (
            <div className="pt-6 border-t border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <HeartHandshake className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                <h3 className="font-display text-base font-bold tracking-tight text-slate-900">
                  COMMUNITY SUCCESS STORIES
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {appreciations.slice(0, 3).map((app) => (
                  <article
                    key={app.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
                  >
                    {app.itemImageUrl && (
                      <ImageFallbackFrame
                        src={app.itemImageUrl}
                        alt={`Recovered ${app.itemName}`}
                        title={app.itemName}
                        className="w-full h-36 rounded-none border-b border-slate-200"
                      />
                    )}
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">{app.itemName}</span>
                        <span className="inline-flex items-center gap-1 text-amber-600 font-mono-tabular font-semibold">
                          <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                          {app.rating}/5
                        </span>
                      </div>
                      <p className="text-sm text-slate-800">&ldquo;{app.message}&rdquo;</p>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                        <span>
                          {app.authorDisplayName} → {app.counterpartDisplayName}
                        </span>
                        {app.recoveryDate && (
                          <span className="font-mono-tabular">
                            {new Date(app.recoveryDate).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* How It Works & Five Specialized Agents */}
        <section id="agents" className="bg-white border-y border-slate-200 py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">
                How It Works
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1">
                Five specialized agents, one verified recovery workflow
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Every report triggers modular AI agents that analyze images, evaluate spatial and temporal alignment, and protect ownership inside private Recovery Hubs.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              {AGENTS.map((agent) => {
                const Icon = agent.icon;
                return (
                  <article
                    key={agent.name}
                    className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <span className="font-mono-tabular text-xs font-semibold text-[#4F46E5]">
                          {agent.num}
                        </span>
                        <Icon className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#0F172A]">{agent.name}</h3>
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">{agent.summary}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Multi-Organization Architecture */}
        <section id="organizations" className="max-w-7xl mx-auto px-4 sm:px-8 py-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
                Built for campuses, hospitals, transit hubs &amp; communities
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Organization-scoped privacy by default, with authorized cross-campus matching.
              </p>
            </div>
            <Building2 className="w-5 h-5 text-[#4F46E5]" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {TARGET_ORGS.map((orgName) => (
              <div
                key={orgName}
                className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-medium text-slate-800"
              >
                {orgName}
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>FINDLY AI — Intelligent Lost &amp; Found Community Platform</span>
          <span>Private Verification · AI Recovery Hubs</span>
        </div>
      </footer>

      {/* Rich Public Item Detail Modal with Multi-Image Carousel & Found Responses */}
      <Modal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem ? detailItem.itemName : 'Report Details'}
        description={
          detailItem
            ? `${detailItem.listingType === 'FOUND' ? 'Found Item' : 'Lost Item'} · ${detailItem.category} · ${detailItem.color} · ${detailItem.organizationName}`
            : undefined
        }
      >
        {detailItem && (
          <div className="space-y-4">
            <div className="relative">
              <ImageFallbackFrame
                src={detailItem.imageUrls[detailPhotoIndex] || detailItem.imageUrls[0]}
                alt={`${detailItem.itemName} photograph`}
                title={detailItem.itemName}
                className="w-full h-56"
              />
              {detailItem.imageUrls.length > 1 && (
                <div className="flex items-center justify-between mt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDetailPhotoIndex(
                        (i) => (i - 1 + detailItem.imageUrls.length) % detailItem.imageUrls.length
                      )
                    }
                    className="px-2.5 py-1 rounded border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    Prev Photo
                  </button>
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {detailPhotoIndex + 1} / {detailItem.imageUrls.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDetailPhotoIndex((i) => (i + 1) % detailItem.imageUrls.length)
                    }
                    className="px-2.5 py-1 rounded border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    Next Photo
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2 text-sm text-slate-600">
              <p className="text-slate-900">{detailItem.description}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs">
                <p>
                  <strong className="text-slate-900">Location:</strong> {detailItem.location}
                </p>
                <p>
                  <strong className="text-slate-900">Date &amp; Time:</strong> {detailItem.dateLost} at{' '}
                  {detailItem.approximateTime}
                </p>
                <p>
                  <strong className="text-slate-900">Posted By:</strong> {detailItem.reporterName}
                </p>
                <p>
                  <strong className="text-slate-900">Status:</strong>{' '}
                  <StatusIndicator label={detailItem.workflowStatus} />
                </p>
              </div>
            </div>

            {/* Public Found Responses Section */}
            {detailItem.listingType !== 'FOUND' && (
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Community Found Responses ({detailResponses.length || detailItem.responseCount})
                </h3>
                {detailResponses.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No public found responses posted yet. If you spotted this item, submit a found response to open a private Recovery Hub.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detailResponses.map((resp) => (
                      <div key={resp.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-900">
                            {resp.finderDisplayName}
                            {resp.itemCondition ? ` · Condition: ${resp.itemCondition}` : ''}
                          </span>
                          <StatusIndicator label={resp.status} />
                        </div>
                        <p className="text-xs text-slate-600">
                          Found at {resp.foundLocation} · {resp.dateFound} {resp.approximateTime}
                        </p>
                        {resp.observations && (
                          <p className="text-xs text-slate-800">{resp.observations}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Private identifying characteristics and ownership verification answers are hidden from public view to protect rightful ownership.
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              {detailItem.listingType !== 'FOUND' && (
                <button
                  type="button"
                  disabled={detailItem.status === 'Recovered'}
                  onClick={() => {
                    const target = detailItem;
                    setDetailItem(null);
                    setRespondItem(target);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 text-xs font-semibold text-white"
                >
                  I Found This Item
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Found Item Response Modal */}
      <FoundResponseModal
        item={respondItem}
        open={Boolean(respondItem)}
        onClose={() => setRespondItem(null)}
      />
    </div>
  );
}
