'use client';

import { ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, type CampaignCategoryId } from '@/lib/api-client';
import type { FieldId, PersonId } from '@/lib/types';
import { Button, Dropzone } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { Cover } from './Cover';

/** What the form sends as `coverUrl` / `coverSource`; null means none (the server may make one). */
export interface CoverValue { coverUrl: string; coverSource: 'upload' | 'ai' }

/** Who is uploading: a brand (advertiserId + token) or a member (viewer + token). */
export type CoverIdentity = { advertiserId: string; token?: string } | { viewer: PersonId; token?: string };

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

// Whether the server makes an AI cover when none is uploaded; asked once per page load.
let aiOnce: Promise<boolean> | null = null;
function aiCovers(): Promise<boolean> {
  aiOnce ??= api.coverStatus().then((s) => s.ai === true).catch(() => { aiOnce = null; return false; });
  return aiOnce;
}

function uploadMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 413) return 'That image is over 5 MB. Try a smaller one.';
    if (err.status === 415) return 'Use a JPG, PNG or WebP image.';
    if (err.status === 401 || err.status === 403) return 'We could not tell who you are. Sign in again, then try once more.';
  }
  return err instanceof Error && err.message ? err.message : 'The upload did not go through. Try again.';
}

/**
 * Optional campaign cover: upload an image, see the card as it will look (the real Cover), or remove it.
 * With no image the server may make one with AI after the campaign is created (`newCampaign`).
 */
export function CoverPicker({ value, onChange, identity, brand, category, niche, newCampaign = true, disabled = false, onBusyChange, className }: {
  value: CoverValue | null;
  onChange: (v: CoverValue | null) => void;
  /** null when we do not know who is posting yet (uploads need it). */
  identity: CoverIdentity | null;
  brand: string;
  category?: CampaignCategoryId;
  niche: FieldId;
  /** True while creating: shows "No image? We'll make one for you." when the server can. */
  newCampaign?: boolean;
  /** No uploads (e.g. demo campaigns that can't be changed). */
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  className?: string;
}) {
  const [ai, setAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);   // blob preview while uploading
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (newCampaign) aiCovers().then((v) => { if (alive.current) setAi(v); });
    return () => { alive.current = false; };
  }, [newCampaign]);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  const onFiles = async (files: File[]) => {
    const file = files[0];
    if (!file || busy || disabled) return;
    setError(null);
    if (!TYPES.includes(file.type)) return setError('Use a JPG, PNG or WebP image.');
    if (file.size > MAX_BYTES) return setError(`That image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`);
    if (!identity) return setError('Pick who you are first, then add a cover.');
    setLocal(URL.createObjectURL(file));
    setBusy(true);
    try {
      const res = await api.uploadCampaignCover(file, identity);
      if (alive.current) onChange({ coverUrl: res.url, coverSource: 'upload' });
    } catch (err) {
      if (alive.current) setError(uploadMessage(err));
    } finally {
      if (alive.current) { setBusy(false); setLocal(null); }
    }
  };

  const shown = local ?? value?.coverUrl;
  const look = { id: 'cover-preview', brand: brand.trim() || 'Your brand', niche, category, coverUrl: shown };

  return (
    <div className={cn('@container', className)}>
    <div className="grid gap-4 @[520px]:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
      {/* live preview: the card as creators will see it */}
      <div className="flex min-w-0 flex-col gap-2">
        <div className="relative overflow-hidden rounded-[14px] border border-border shadow-sm">
          <Cover campaign={look} className="aspect-[16/9]" />
          {busy && (
            <div className="absolute inset-0 grid place-items-center bg-black/35">
              <span role="status" className="rounded-full bg-black/45 px-3 py-1.5 text-[12px] font-medium text-white">Uploading…</span>
            </div>
          )}
        </div>
        <div className="flex min-h-8 items-center justify-between gap-2">
          <p className="truncate text-[12px] leading-[17px] text-muted">
            {value ? (value.coverSource === 'ai' ? 'AI-made image' : 'Your image') : 'Preview'}
          </p>
          {value && !busy && !disabled && (
            <Button variant="quiet" size="sm" onClick={() => { setError(null); onChange(null); }} className="px-1.5">
              <Trash2 size={14} strokeWidth={1.75} aria-hidden />Remove
            </Button>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2.5">
        <Dropzone
          onFiles={onFiles}
          multiple={false}
          accept="image/jpeg,image/png,image/webp"
          disabled={busy || disabled}
          label="Add a cover image"
          className="p-1.5 shadow-none"
          areaClassName="min-h-[132px] py-5"
          tone={error ? 'error' : 'idle'}
        >
          {({ over }) => (
            <>
              <ImagePlus size={24} strokeWidth={1.5} aria-hidden className="text-muted" />
              <span className="mt-1 text-[14px] font-semibold leading-5 text-text">
                {over ? 'Drop to use it' : value ? 'Replace the image' : newCampaign ? 'Add a cover image (optional)' : 'Add a cover image'}
              </span>
              <span className="text-[12px] leading-[17px] text-muted">Drop it here or click to choose. JPG, PNG or WebP, up to 5 MB.</span>
            </>
          )}
        </Dropzone>
        {newCampaign && ai && !value && !busy && (
          <p className="text-[12px] leading-[17px] text-muted">No image? We&apos;ll make one for you.</p>
        )}
        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-[10px] bg-danger/10 px-3 py-2 text-[13px] leading-[18px] text-danger">
            <AlertIcon className="mt-px shrink-0" />{error}
          </p>
        )}
      </div>
    </div>
    </div>
  );
}
