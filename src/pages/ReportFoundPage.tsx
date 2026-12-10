import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Loader2, Lock, Sparkles, Upload, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ApiError, apiRequest } from '../services/apiClient.ts';
import { uploadImageFiles } from '../services/uploadClient.ts';
import {
  Coordinates,
  FoundItemPublic,
  ItemCategory,
  Organization,
  VisionPreviewResult,
} from '../types/domain.ts';
import { ImageFallbackFrame, StatusIndicator } from '../components/StatusBadge.tsx';

export function ReportFoundPage() {
  const { user } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [items, setItems] = useState<FoundItemPublic[]>([]);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>(ItemCategory.ELECTRONICS);
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [shape, setShape] = useState('');
  const [publicDescription, setPublicDescription] = useState('');
  const [foundLocation, setFoundLocation] = useState('');
  const [dateFound, setDateFound] = useState(new Date().toISOString().slice(0, 10));
  const [approximateTime, setApproximateTime] = useState('15:05');
  const [organizationId, setOrganizationId] = useState('');
  const [custodyLocation, setCustodyLocation] = useState('');
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [privateDetails, setPrivateDetails] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);

  const [uploading, setUploading] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [visionPreview, setVisionPreview] = useState<VisionPreviewResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ id: string; matchesFound: number } | null>(null);

  const loadData = async () => {
    try {
      const [orgRes, foundRes] = await Promise.all([
        apiRequest<{ organizations: Organization[] }>('/organizations'),
        apiRequest<{ items: FoundItemPublic[] }>('/found-items?limit=25'),
      ]);
      setOrganizations(orgRes.organizations);
      if (!organizationId && orgRes.organizations[0]) {
        setOrganizationId(user?.organizationId || orgRes.organizations[0].id);
      }
      setItems(foundRes.items);
    } catch {
      // handled silently on init
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedOrg = organizations.find((o) => o.id === organizationId) || null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadImageFiles(files, {
        maxFiles: 5 - imageUrls.length,
        visibility: 'public',
      });
      setImageUrls((prev) => [...prev, ...uploaded.map((u) => u.url)].slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAnalyzePhotos = async () => {
    if (imageUrls.length === 0) return;
    setError(null);
    setAnalyzingAi(true);
    try {
      const res = await apiRequest<{ analysis: VisionPreviewResult }>('/vision/analyze-preview', {
        method: 'POST',
        body: JSON.stringify({
          imageUrls,
          hintName: itemName || undefined,
          category,
          notes: publicDescription || undefined,
        }),
      });
      const a = res.analysis;
      setVisionPreview(a);
      if (!itemName.trim()) setItemName(a.objectType);
      setCategory(a.category);
      if (!brand.trim() && a.brand !== 'Unknown') setBrand(a.brand);
      if (!color.trim()) setColor(a.color);
      setShape(a.shape);
      if (!publicDescription.trim()) setPublicDescription(a.suggestedDescription);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessInfo(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ item: FoundItemPublic; matchesFound: number }>('/found-items', {
        method: 'POST',
        body: JSON.stringify({
          itemName,
          category,
          brand: brand || 'Unknown',
          color,
          shape: shape || undefined,
          publicDescription,
          foundLocation,
          dateFound,
          approximateTime,
          organizationId,
          coordinates,
          imageUrls,
          custodyLocation,
          privateDistinguishingCharacteristics: privateDetails,
        }),
      });
      setSuccessInfo({ id: res.item.id, matchesFound: res.matchesFound });
      setItemName('');
      setBrand('');
      setColor('');
      setShape('');
      setPublicDescription('');
      setFoundLocation('');
      setCustodyLocation('');
      setPrivateDetails('');
      setImageUrls([]);
      setVisionPreview(null);
      setCoordinates(null);
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.details?.[0] ? `${err.details[0].path}: ${err.details[0].message}` : '';
        setError(detail ? `${err.message} (${detail})` : err.message);
      } else {
        setError('Unable to submit found item report.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Report Found Item</h1>
        <p className="text-sm text-slate-600 mt-1">
          Log an item you found and where it is safely stored. Finder contact details and protected verification traits remain private.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {successInfo && (
        <div role="status" aria-live="polite" className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <span>
            Found report <strong className="font-mono-tabular">{successInfo.id}</strong> logged. Match Intelligence found{' '}
            <strong className="font-mono-tabular">{successInfo.matchesFound}</strong> potential owner match(es).
          </span>
          <Link to="/app/matches" className="text-xs font-semibold text-[#4F46E5] hover:underline">
            View Matches
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-2xs"
        >
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                  <span>1. Upload Found Item Photos (AI Vision Assisted)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Attach up to 5 photos and analyze with Vision Detective to autofill visible traits.
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono-tabular">
                {imageUrls.length}/5 attached
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="found-images"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-900 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
                <span>{uploading ? 'Uploading...' : 'Upload Photos'}</span>
              </label>
              <input
                id="found-images"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />
              <button
                type="button"
                disabled={imageUrls.length === 0 || analyzingAi || uploading}
                onClick={handleAnalyzePhotos}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 disabled:opacity-45 text-xs font-semibold text-white transition-colors"
              >
                {analyzingAi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{analyzingAi ? 'Analyzing...' : 'Analyze Photos with Vision Detective'}</span>
              </button>
            </div>

            {imageUrls.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                {imageUrls.map((url) => (
                  <div key={url} className="relative">
                    <ImageFallbackFrame src={url} alt="Uploaded found item" title="Attachment" className="w-full h-24" />
                    <button
                      type="button"
                      onClick={() => setImageUrls((prev) => prev.filter((u) => u !== url))}
                      aria-label="Remove image"
                      className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-white hover:bg-rose-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {visionPreview && (
              <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950">
                Prefilled from Vision Detective: <strong>{visionPreview.objectType}</strong> ({visionPreview.color} · {visionPreview.shape}).
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="found-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Item Name *
              </label>
              <input
                id="found-name"
                type="text"
                required
                minLength={2}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Matte Black HP Laptop"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="found-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Category *
              </label>
              <select
                id="found-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ItemCategory)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              >
                {Object.values(ItemCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="found-brand" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Brand (if visible)
              </label>
              <input
                id="found-brand"
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g., HP or Unknown"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="found-color" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Primary Color *
              </label>
              <input
                id="found-color"
                type="text"
                required
                minLength={2}
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g., Black"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="found-shape" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shape / Form
              </label>
              <input
                id="found-shape"
                type="text"
                value={shape}
                onChange={(e) => setShape(e.target.value)}
                placeholder="e.g., Clamshell laptop"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="found-description" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Public Description *
            </label>
            <textarea
              id="found-description"
              required
              minLength={10}
              rows={3}
              value={publicDescription}
              onChange={(e) => setPublicDescription(e.target.value)}
              placeholder="Summarize general appearance without giving away unique stickers, serial codes, or hidden traits."
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="found-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Date Found *
              </label>
              <input
                id="found-date"
                type="date"
                required
                value={dateFound}
                onChange={(e) => setDateFound(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="found-time" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Approx. Time *
              </label>
              <input
                id="found-time"
                type="time"
                required
                value={approximateTime}
                onChange={(e) => setApproximateTime(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="found-org" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Organization / College (Optional)
              </label>
              <select
                id="found-org"
                value={organizationId}
                onChange={(e) => {
                  setOrganizationId(e.target.value);
                  setCoordinates(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              >
                <option value="">Independent / Community</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="found-location" className="block text-xs font-semibold text-slate-700">
              Found Location *
            </label>
            <input
              id="found-location"
              type="text"
              required
              minLength={2}
              value={foundLocation}
              onChange={(e) => setFoundLocation(e.target.value)}
              placeholder="e.g., University Canteen Counter 3"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
            {selectedOrg && selectedOrg.locations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Organization quick locations">
                {selectedOrg.locations.map((loc) => (
                  <button
                    key={loc.buildingCode}
                    type="button"
                    aria-pressed={foundLocation === loc.name}
                    onClick={() => {
                      setFoundLocation(loc.name);
                      setCoordinates(loc.coordinates);
                    }}
                    className={`px-2.5 py-1 rounded-md border text-xs transition-colors ${
                      foundLocation === loc.name
                        ? 'bg-[#0F172A] border-[#0F172A] text-white'
                        : 'bg-slate-100 border-slate-200 hover:border-[#4F46E5] text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {loc.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="found-custody" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Safe Custody Location *
            </label>
            <input
              id="found-custody"
              type="text"
              required
              minLength={2}
              value={custodyLocation}
              onChange={(e) => setCustodyLocation(e.target.value)}
              placeholder="e.g., Central Security Desk — Student Hub (Locker B-12)"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
              <Lock className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
              <span>Private Distinguishing Characteristics (Protected Reference)</span>
            </div>
            <label htmlFor="found-private" className="block text-xs text-slate-600">
              Used by Ownership Verifier to confirm rightful ownership. Never exposed publicly.
            </label>
            <textarea
              id="found-private"
              required
              minLength={5}
              rows={2}
              value={privateDetails}
              onChange={(e) => setPrivateDetails(e.target.value)}
              placeholder="e.g., Silver circular sticker on bottom-left corner, Pavilion 15 label underneath, faint scratch by USB-C port"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || uploading}
            className="w-full py-3 px-4 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-sm font-semibold text-white transition-colors shadow-xs"
          >
            {submitting ? 'Publishing & Running AI Agents...' : 'Submit Found Item Report'}
          </button>
        </form>

        <section aria-label="Found item custody queue" className="lg:col-span-5 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Found Item Registry ({items.length})
          </h2>
          {items.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
              No found items logged in your organization yet.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono-tabular">{item.id}</span> · {item.category} · {item.color}
                      </p>
                      <h3 className="font-display font-semibold text-base text-slate-900 mt-0.5">
                        {item.itemName}
                      </h3>
                    </div>
                    <StatusIndicator label={item.status} />
                  </div>
                  {item.imageUrls[0] && (
                    <ImageFallbackFrame
                      src={item.imageUrls[0]}
                      alt={item.itemName}
                      title={item.itemName}
                      className="w-full h-36"
                    />
                  )}
                  <p className="text-xs text-slate-600 leading-relaxed">{item.publicDescription}</p>
                  <p className="text-xs text-slate-500">
                    Found: {item.foundLocation} · Custody: {item.custodyLocation}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
