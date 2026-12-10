import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { fetchAuthenticatedBlobUrl } from '../services/apiClient.ts';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_MAP: Record<Tone, { textClass: string; Icon: React.ComponentType<{ className?: string }> }> = {
  success: { textClass: 'text-emerald-700', Icon: CheckCircle2 },
  warning: { textClass: 'text-amber-700', Icon: Clock },
  danger: { textClass: 'text-rose-700', Icon: XCircle },
  info: { textClass: 'text-indigo-700', Icon: ShieldCheck },
  neutral: { textClass: 'text-slate-600', Icon: AlertTriangle },
};

export function inferStatusTone(status: string): Tone {
  const s = status.toUpperCase();
  if (
    s.includes('RECOVERED') ||
    s.includes('APPROVED') ||
    s.includes('COMPLETED') ||
    s.includes('VERIFIED')
  ) {
    return 'success';
  }
  if (
    s.includes('REJECTED') ||
    s.includes('FAILED') ||
    s.includes('FLAGGED') ||
    s.includes('DISPUTED')
  ) {
    return 'danger';
  }
  if (
    s.includes('WAITING') ||
    s.includes('PENDING') ||
    s.includes('EVIDENCE') ||
    s.includes('REVIEW')
  ) {
    return 'warning';
  }
  if (
    s.includes('POTENTIAL') ||
    s.includes('MATCH') ||
    s.includes('PROGRESS') ||
    s.includes('SCHEDULED') ||
    s.includes('ACTIVE')
  ) {
    return 'info';
  }
  return 'neutral';
}

export function StatusIndicator({
  label,
  tone,
}: {
  label: string;
  tone?: Tone;
}) {
  const resolvedTone = tone || inferStatusTone(label);
  const { textClass, Icon } = TONE_MAP[resolvedTone];
  const display = label.replace(/_/g, ' ');

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${textClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{display}</span>
    </span>
  );
}

export function ImageFallbackFrame({
  src,
  alt,
  title,
  className = 'w-full h-44',
}: {
  src?: string;
  alt: string;
  title: string;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(src);
  const isPrivateUpload = Boolean(src && src.includes('/api/uploads/PRV-'));

  useEffect(() => {
    setErrored(false);
    if (!src) {
      setResolvedSrc(undefined);
      return;
    }
    if (!isPrivateUpload) {
      setResolvedSrc(src);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    setResolvedSrc(undefined);

    fetchAuthenticatedBlobUrl(src)
      .then((url) => {
        if (active) {
          objectUrl = url;
          setResolvedSrc(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch(() => {
        if (active) setErrored(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, isPrivateUpload]);

  if (!src || errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 border border-slate-200 rounded-lg text-center p-4 ${className}`}
        role="img"
        aria-label={alt}
      >
        <ShieldAlert className="w-6 h-6 text-slate-400 mb-1.5" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-700 line-clamp-1">{title}</span>
        <span className="text-[11px] text-slate-500 mt-0.5">
          {isPrivateUpload ? 'Protected proof photo' : 'No photo attached'}
        </span>
      </div>
    );
  }

  if (isPrivateUpload && !resolvedSrc) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 border border-slate-200 rounded-lg text-xs text-slate-500 ${className}`}
        role="status"
        aria-label={`Loading ${alt}`}
      >
        Loading sealed proof...
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={`object-cover rounded-lg border border-slate-200 bg-slate-100 ${className}`}
    />
  );
}
