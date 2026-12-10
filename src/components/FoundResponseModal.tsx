import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import { uploadImageFiles } from '../services/uploadClient.ts';
import { CommunityLostFeedItem, ItemCondition } from '../types/domain.ts';
import { Modal } from './Modal.tsx';

interface UploadedImagePreview {
  url: string;
  fileName: string;
}

export function FoundResponseModal({
  item,
  open,
  onClose,
}: {
  item: CommunityLostFeedItem | null;
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [foundLocation, setFoundLocation] = useState('');
  const [dateFound, setDateFound] = useState(new Date().toISOString().slice(0, 10));
  const [approximateTime, setApproximateTime] = useState('15:00');
  const [brandObserved, setBrandObserved] = useState('');
  const [colorObserved, setColorObserved] = useState('');
  const [itemCondition, setItemCondition] = useState<ItemCondition>('Good');
  const [observations, setObservations] = useState('');
  const [supportingNotes, setSupportingNotes] = useState('');
  const [custodyLocation, setCustodyLocation] = useState('');
  const [initialMessage, setInitialMessage] = useState('');
  const [uploads, setUploads] = useState<UploadedImagePreview[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!item) return null;

  const isSameReporter = Boolean(user && user.id === item.reporterId);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const next = await uploadImageFiles(files, {
        maxFiles: 5 - uploads.length,
        visibility: 'public',
      });
      setUploads((prev) => [...prev, ...next].slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        recoveryRoom: { id: string };
      }>(`/lost-items/${encodeURIComponent(item.id)}/found-responses`, {
        method: 'POST',
        body: JSON.stringify({
          foundLocation,
          dateFound,
          approximateTime,
          observations,
          supportingNotes,
          initialMessage,
          imageUrls: uploads.map((u) => u.url),
          brandObserved: brandObserved || item.brand || 'Unknown',
          colorObserved: colorObserved || item.color,
          itemCondition,
          custodyLocation,
        }),
      });
      onClose();
      navigate(`/app/recovery-rooms/${res.recoveryRoom.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit found response.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`I Found This Item — ${item.itemName}`}
      description={`Lost at ${item.location} · ${item.organizationName}`}
    >
      {!user ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in with your FINDLY account to attach found photographs, trigger multi-agent verification, and open a private AI Recovery Hub with the owner.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/auth');
              }}
              className="px-4 py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white transition-colors"
            >
              Sign In / Register
            </button>
          </div>
          {error && (
            <p role="alert" className="text-xs text-rose-600">
              {error}
            </p>
          )}
        </div>
      ) : isSameReporter ? (
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            You are signed in as the original reporter of this lost item. To respond as a finder, sign in with a separate finder account.
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Upload Photographs of Found Item (JPEG, PNG, WebP · up to 5)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="fr-photos"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-900 cursor-pointer transition-colors"
              >
                <ImagePlus className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                <span>{uploading ? 'Uploading...' : 'Add Found Photos'}</span>
              </label>
              <input
                id="fr-photos"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleImageSelect}
                disabled={uploading || uploads.length >= 5}
                className="sr-only"
              />
              <span className="text-xs text-slate-500 font-mono-tabular">
                {uploads.length}/5 attached
              </span>
            </div>
            {uploads.length > 0 && (
              <div className="grid grid-cols-3 gap-2.5 mt-3">
                {uploads.map((u, idx) => (
                  <div key={u.url} className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                    <img src={u.url} alt={`Found preview ${idx + 1}`} className="w-full h-20 object-cover" />
                    <button
                      type="button"
                      aria-label={`Remove ${u.fileName}`}
                      onClick={() => setUploads((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 p-1 rounded bg-slate-900/75 text-white hover:bg-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3">
              <label htmlFor="fr-location" className="block text-xs font-medium text-slate-700 mb-1">
                Where did you find it? *
              </label>
              <input
                id="fr-location"
                type="text"
                required
                minLength={2}
                value={foundLocation}
                onChange={(e) => setFoundLocation(e.target.value)}
                placeholder="e.g. University Canteen (Main Counter)"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="fr-date" className="block text-xs font-medium text-slate-700 mb-1">
                Date Found *
              </label>
              <input
                id="fr-date"
                type="date"
                required
                value={dateFound}
                onChange={(e) => setDateFound(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="fr-time" className="block text-xs font-medium text-slate-700 mb-1">
                Approx. Time *
              </label>
              <input
                id="fr-time"
                type="time"
                required
                value={approximateTime}
                onChange={(e) => setApproximateTime(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="fr-color" className="block text-xs font-medium text-slate-700 mb-1">
                Observed Color
              </label>
              <input
                id="fr-color"
                type="text"
                value={colorObserved}
                onChange={(e) => setColorObserved(e.target.value)}
                placeholder={item.color}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="fr-brand" className="block text-xs font-medium text-slate-700 mb-1">
                Observed Brand
              </label>
              <input
                id="fr-brand"
                type="text"
                value={brandObserved}
                onChange={(e) => setBrandObserved(e.target.value)}
                placeholder={item.brand}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="fr-condition" className="block text-xs font-medium text-slate-700 mb-1">
                Item Condition
              </label>
              <select
                id="fr-condition"
                value={itemCondition}
                onChange={(e) => setItemCondition(e.target.value as ItemCondition)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              >
                <option value="Mint">Mint</option>
                <option value="Good">Good</option>
                <option value="Fair">Fair</option>
                <option value="Damaged">Damaged</option>
                <option value="Unknown">Unknown</option>
              </select>
            </div>
            <div>
              <label htmlFor="fr-custody" className="block text-xs font-medium text-slate-700 mb-1">
                Current Custody Desk / Location
              </label>
              <input
                id="fr-custody"
                type="text"
                value={custodyLocation}
                onChange={(e) => setCustodyLocation(e.target.value)}
                placeholder="e.g., Security Desk or Reception"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="fr-observations" className="block text-xs font-medium text-slate-700 mb-1">
              Observations &amp; Item Condition *
            </label>
            <textarea
              id="fr-observations"
              required
              minLength={8}
              rows={2}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Describe how and where the item was found..."
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="fr-supporting" className="block text-xs font-medium text-slate-700 mb-1">
              Private Supporting Details (sealed for AI verification only)
            </label>
            <input
              id="fr-supporting"
              type="text"
              value={supportingNotes}
              onChange={(e) => setSupportingNotes(e.target.value)}
              placeholder="Optional serial snippet, sticker detail, or hidden pocket contents"
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="fr-message" className="block text-xs font-medium text-slate-700 mb-1">
              Initial Message to {item.reporterName} *
            </label>
            <textarea
              id="fr-message"
              required
              minLength={4}
              rows={2}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              placeholder="e.g. I found a laptop that looks similar near the university canteen."
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
              Opens private AI Recovery Hub
            </span>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-xs font-semibold text-white transition-colors"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>{submitting ? 'Running AI Match...' : 'Submit Found Response'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
