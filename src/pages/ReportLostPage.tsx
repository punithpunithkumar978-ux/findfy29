import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Loader2, Lock, Sparkles, Upload, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ApiError, apiRequest } from '../services/apiClient.ts';
import { uploadImageFiles } from '../services/uploadClient.ts';
import {
  Coordinates,
  ItemCategory,
  LostItemPublic,
  Organization,
  VisionPreviewResult,
} from '../types/domain.ts';
import { ImageFallbackFrame, StatusIndicator } from '../components/StatusBadge.tsx';

export function ReportLostPage() {
  const { user } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [items, setItems] = useState<LostItemPublic[]>([]);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>(ItemCategory.ELECTRONICS);
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [color, setColor] = useState('');
  const [shape, setShape] = useState('');
  const [distinguishingFeatures, setDistinguishingFeatures] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [description, setDescription] = useState('');
  const [dateLost, setDateLost] = useState(new Date().toISOString().slice(0, 10));
  const [approximateTime, setApproximateTime] = useState('14:15');
  const [organizationId, setOrganizationId] = useState('');
  const [location, setLocation] = useState('');
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [privateDetails, setPrivateDetails] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [privateImageUrls, setPrivateImageUrls] = useState<string[]>([]);

  const [uploading, setUploading] = useState(false);
  const [uploadingPrivate, setUploadingPrivate] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [visionPreview, setVisionPreview] = useState<VisionPreviewResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ id: string; matchesFound: number } | null>(null);

  const loadData = async () => {
    try {
      const [orgRes, lostRes] = await Promise.all([
        apiRequest<{ organizations: Organization[] }>('/organizations'),
        apiRequest<{ items: LostItemPublic[] }>('/lost-items?limit=25'),
      ]);
      setOrganizations(orgRes.organizations);
      if (!organizationId && orgRes.organizations[0]) {
        setOrganizationId(user?.organizationId || orgRes.organizations[0].id);
      }
      setItems(lostRes.items);
    } catch {
      // handled silently on init
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedOrg = organizations.find((o) => o.id === organizationId) || null;

  const handlePrivateFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setUploadingPrivate(true);
    try {
      const uploaded = await uploadImageFiles(files, {
        maxFiles: 5 - privateImageUrls.length,
        visibility: 'private',
      });
      setPrivateImageUrls((prev) => [...prev, ...uploaded.map((u) => u.url)].slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Private proof upload failed.');
    } finally {
      setUploadingPrivate(false);
      e.target.value = '';
    }
  };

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
          notes: description || undefined,
        }),
      });
      const a = res.analysis;
      setVisionPreview(a);
      if (!itemName.trim()) setItemName(a.objectType);
      setCategory(a.category);
      if (!brand.trim() && a.brand !== 'Unknown') setBrand(a.brand);
      if (!color.trim()) setColor(a.color);
      setShape(a.shape);
      if (a.distinguishingCharacteristics.length > 0) {
        setDistinguishingFeatures(a.distinguishingCharacteristics.join('; '));
      }
      if (!description.trim()) setDescription(a.suggestedDescription);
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
      const res = await apiRequest<{ item: LostItemPublic; matchesFound: number }>('/lost-items', {
        method: 'POST',
        body: JSON.stringify({
          itemName,
          category,
          brand: brand || 'Unknown',
          model: model || undefined,
          color,
          shape: shape || undefined,
          distinguishingFeatures: distinguishingFeatures || undefined,
          additionalInfo: additionalInfo || undefined,
          description,
          dateLost,
          approximateTime,
          location,
          organizationId: organizationId || undefined,
          coordinates,
          imageUrls,
          privateImageUrls,
          privateIdentifyingCharacteristics: privateDetails,
        }),
      });
      setSuccessInfo({ id: res.item.id, matchesFound: res.matchesFound });
      setItemName('');
      setBrand('');
      setModel('');
      setColor('');
      setShape('');
      setDistinguishingFeatures('');
      setAdditionalInfo('');
      setDescription('');
      setLocation('');
      setPrivateDetails('');
      setImageUrls([]);
      setPrivateImageUrls([]);
      setVisionPreview(null);
      setCoordinates(null);
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.details?.[0] ? `${err.details[0].path}: ${err.details[0].message}` : '';
        setError(detail ? `${err.message} (${detail})` : err.message);
      } else {
        setError('Unable to submit lost item report.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Report Lost Item</h1>
        <p className="text-sm text-slate-600 mt-1">
          Upload photos to let Vision Detective extract item attributes before publishing, then verify ownership inside a private Recovery Hub.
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
            Report <strong className="font-mono-tabular">{successInfo.id}</strong> published to the community feed. Chief Detective identified{' '}
            <strong className="font-mono-tabular">{successInfo.matchesFound}</strong> candidate match(es).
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
          {/* Step 1: Upload Photos + AI Vision Autofill */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                  <span>1. Upload Item Photos (AI Vision Assisted)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Attach up to 5 JPEG, PNG, or WebP photos and click Analyze to prefill editable fields.
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono-tabular">
                {imageUrls.length}/5 attached
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="lost-images"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-900 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
                <span>{uploading ? 'Uploading...' : 'Upload Photos'}</span>
              </label>
              <input
                id="lost-images"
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
                <span>{analyzingAi ? 'Analyzing Photos...' : 'Analyze Photos with Vision Detective'}</span>
              </button>
            </div>

            {imageUrls.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                {imageUrls.map((url) => (
                  <div key={url} className="relative">
                    <ImageFallbackFrame src={url} alt="Uploaded lost item" title="Attachment" className="w-full h-24" />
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
              <div className="p-3.5 rounded-lg bg-indigo-50/70 border border-indigo-200 space-y-1.5 text-xs">
                <p className="font-semibold text-indigo-950">
                  Vision Detective Suggestions ({visionPreview.source === 'gemini' ? 'Gemini Multimodal' : 'Structured Inspection'})
                </p>
                <p className="text-indigo-900">
                  Detected: <strong>{visionPreview.objectType}</strong> · {visionPreview.color} · {visionPreview.shape}
                </p>
                <p className="text-indigo-800">
                  Visible traits: {visionPreview.visibleFeatures.join(', ')}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lost-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Item Name *
              </label>
              <input
                id="lost-name"
                type="text"
                required
                minLength={2}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Black HP Pavilion Laptop"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="lost-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Category *
              </label>
              <select
                id="lost-category"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="lost-brand" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Brand
              </label>
              <input
                id="lost-brand"
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g., HP, Apple"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="lost-model" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Model
              </label>
              <input
                id="lost-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g., Pavilion 15, M2"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="lost-color" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Primary Color *
              </label>
              <input
                id="lost-color"
                type="text"
                required
                minLength={2}
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g., Matte Black"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="lost-shape" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shape / Size
              </label>
              <input
                id="lost-shape"
                type="text"
                value={shape}
                onChange={(e) => setShape(e.target.value)}
                placeholder="e.g., 15-inch clamshell"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="lost-features" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Visible Exterior Features (Editable)
            </label>
            <input
              id="lost-features"
              type="text"
              value={distinguishingFeatures}
              onChange={(e) => setDistinguishingFeatures(e.target.value)}
              placeholder="e.g., Textured stitched leather border, silver zipper pull"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="lost-description" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Public Description *
            </label>
            <textarea
              id="lost-description"
              required
              minLength={10}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe visible exterior details, general size, and context where it was misplaced."
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="lost-additional" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Additional Information (Optional)
            </label>
            <input
              id="lost-additional"
              type="text"
              value={additionalInfo}
              onChange={(e) => setAdditionalInfo(e.target.value)}
              placeholder="Any non-sensitive context such as case color, carry sleeve, or general timeline notes"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="lost-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Date Lost *
              </label>
              <input
                id="lost-date"
                type="date"
                required
                value={dateLost}
                onChange={(e) => setDateLost(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="lost-time" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Approx. Time *
              </label>
              <input
                id="lost-time"
                type="time"
                required
                value={approximateTime}
                onChange={(e) => setApproximateTime(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="lost-org" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Organization / College (Optional)
              </label>
              <select
                id="lost-org"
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
            <label htmlFor="lost-location" className="block text-xs font-semibold text-slate-700">
              Location Lost *
            </label>
            <input
              id="lost-location"
              type="text"
              required
              minLength={2}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Building, floor, room, or area"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
            {selectedOrg && selectedOrg.locations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Organization quick locations">
                {selectedOrg.locations.map((loc) => (
                  <button
                    key={loc.buildingCode}
                    type="button"
                    aria-pressed={location === loc.name}
                    onClick={() => {
                      setLocation(loc.name);
                      setCoordinates(loc.coordinates);
                    }}
                    className={`px-2.5 py-1 rounded-md border text-xs transition-colors ${
                      location === loc.name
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

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
              <Lock className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
              <span>Unique Identification Features &amp; Private Proof (Never Shown Publicly)</span>
            </div>
            <label htmlFor="lost-private" className="block text-xs text-slate-600">
              Describe unique stickers, serial snippets, hidden pocket contents, or wear used exclusively by Ownership Verifier.
            </label>
            <textarea
              id="lost-private"
              required
              minLength={5}
              rows={2}
              value={privateDetails}
              onChange={(e) => setPrivateDetails(e.target.value)}
              placeholder="e.g., Silver circular robotics sticker on bottom-left corner, scuff near left USB-C port"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />

            <div className="pt-2 border-t border-slate-200/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Private Ownership Proof Photos (Sealed for AI &amp; Admin Verification Only)
                </span>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {privateImageUrls.length}/5 attached
                </span>
              </div>
              <label
                htmlFor="lost-private-images"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-900 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
                <span>{uploadingPrivate ? 'Uploading Private Photos...' : 'Upload Private Proof Photos'}</span>
              </label>
              <input
                id="lost-private-images"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePrivateFileChange}
                className="sr-only"
              />
              {privateImageUrls.length > 0 && (
                <div className="grid grid-cols-3 gap-3 pt-1">
                  {privateImageUrls.map((url) => (
                    <div key={url} className="relative">
                      <ImageFallbackFrame src={url} alt="Private ownership proof" title="Sealed Proof" className="w-full h-20" />
                      <button
                        type="button"
                        onClick={() => setPrivateImageUrls((prev) => prev.filter((u) => u !== url))}
                        aria-label="Remove private proof image"
                        className="absolute top-1 right-1 p-1 rounded-md bg-slate-900/80 text-white hover:bg-rose-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || uploading || uploadingPrivate}
            className="w-full py-3 px-4 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-sm font-semibold text-white transition-colors shadow-xs"
          >
            {submitting ? 'Publishing & Running AI Agents...' : 'Publish Lost Item Report'}
          </button>
        </form>

        {/* Active Lost Reports */}
        <section aria-label="Recent lost reports" className="lg:col-span-5 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Active Lost Reports ({items.length})
          </h2>
          {items.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
              No lost items reported in your organization yet.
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
                  <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                  <p className="text-xs text-slate-500">
                    {item.location} · {item.dateLost} {item.approximateTime}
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
