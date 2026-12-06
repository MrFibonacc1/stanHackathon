'use client';

import { Check, ChevronDown, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { isDemo } from './useAccount';
import { ApiError, api, readIdentity, writeIdentity } from '@/lib/api-client';
import { finalizeUpload, parseFiles, type ParseSummary, type PartialUpload } from '@/lib/parsers';
import { Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import type { UploadFound } from '@/components/upload/UploadFlow';
import { ErrorLine, ToneButton, inputClass } from './OnboardingShell';

type Platform = 'linkedin' | 'instagram';

const INFO: Record<Platform, { label: string; color: string; steps: string[]; accept: string }> = {
  linkedin: {
    label: 'LinkedIn',
    color: '#0A66C2',
    accept: '.zip,.csv',
    steps: ['Settings → Data privacy → Get a copy of your data', 'Pick "Connections" (and Profile)', 'Drop the .zip from the email here'],
  },
  instagram: {
    label: 'Instagram',
    color: '#E1306C',
    accept: '.zip,.json',
    steps: ['Accounts Center → Your information → Download your information', 'Choose JSON format, "All available"', 'Drop the .zip here when it arrives'],
  },
};

function Mark({ p }: { p: Platform }) {
  return p === 'linkedin' ? (
    <span className="grid size-12 place-items-center rounded-2xl bg-[#0A66C2] text-[20px] font-bold text-white">in</span>
  ) : (
    <span className="grid size-12 place-items-center rounded-2xl bg-[linear-gradient(45deg,#FFB34D,#FF3D7F_55%,#8B5CF6)]">
      <span className="grid size-6 place-items-center rounded-[8px] border-[3px] border-white"><span className="size-2 rounded-full border-[3px] border-white" /></span>
    </span>
  );
}

type Parsed = { partial: PartialUpload; summary: ParseSummary };

/**
 * Creator connect without a form: drop the exports, we read name, links and counts, then build the web.
 * Only asks for something when the files cannot tell us (no profile link or handle).
 */
export function QuickConnect({ defaultName, onDone }: {
  defaultName?: string;
  onDone: (identity: { uploaderId: string; deleteToken: string; name: string }, found: UploadFound) => Promise<void>;
}) {
  const [demo] = useState(isDemo);
  const [files, setFiles] = useState<Record<Platform, File[]>>({ linkedin: [], instagram: [] });
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handle, setHandle] = useState('');
  const [open, setOpen] = useState<Platform | null>(null);
  const runId = useRef(0);

  const read = async (next: Record<Platform, File[]>) => {
    const all = [...next.linkedin, ...next.instagram];
    const id = ++runId.current;
    if (!all.length) { setParsed(null); return; }
    setReading('Opening your files');
    setError(null);
    try {
      const r = await parseFiles(all, (_pct, label) => { if (runId.current === id) setReading(label); });
      if (runId.current === id) setParsed(r);
    } catch (err) {
      if (runId.current === id) setError(err instanceof Error ? err.message : 'Those files could not be read.');
    } finally {
      if (runId.current === id) setReading(null);
    }
  };

  const add = (p: Platform, list: FileList | null) => {
    if (!list?.length) return;
    const next = { ...files, [p]: Array.from(list) };
    setFiles(next);
    void read(next);
  };
  const clear = (p: Platform) => { const next = { ...files, [p]: [] }; setFiles(next); void read(next); };

  const g = parsed?.summary.guess ?? {};
  const liSlug = g.linkedin;
  const igUser = g.instagram;
  const needHandle = !!parsed && !liSlug && !igUser;
  const typed = handle.trim().replace(/^@/, '');
  const typedLi = /linkedin\.com\/in\//i.test(typed);
  const name = (g.name || defaultName || '').trim();
  const ready = !!parsed && (parsed.summary.linkedin || parsed.summary.instagram) && (!needHandle || typed.length > 1) && name.length > 0;

  const build = async () => {
    if (!parsed || !ready) return;
    setBusy(true);
    setError(null);
    try {
      if (demo) {
        // Demo login: show what we found, but upload nothing.
        const linkedin = liSlug ? `https://www.linkedin.com/in/${liSlug}` : typedLi ? typed : undefined;
        const sm = parsed.summary;
        await onDone({ uploaderId: 'demo', deleteToken: '', name }, {
          headline: sm.guess.headline, location: sm.guess.location, linkedin, instagram: igUser ?? (!typedLi && typed ? typed : undefined),
          connections: sm.linkedin?.connections, followers: sm.instagram?.followers, following: sm.instagram?.following,
          topics: sm.igTopics, instagramFiles: [],
        });
        return;
      }
      const linkedin = liSlug ? `https://www.linkedin.com/in/${liSlug}` : typedLi ? typed : undefined;
      const instagram = igUser ?? (!typedLi && typed ? typed : undefined);
      const payload = finalizeUpload(parsed.partial, { name, linkedin, instagram, headline: g.headline, location: g.location });
      const res = await api.upload(payload, readIdentity()?.deleteToken || undefined);
      writeIdentity({ uploaderId: res.uploaderId, deleteToken: res.deleteToken, name });
      const sm = parsed.summary;
      await onDone(
        { uploaderId: res.uploaderId, deleteToken: res.deleteToken, name },
        {
          headline: sm.guess.headline, location: sm.guess.location, linkedin, instagram,
          connections: sm.linkedin?.connections, followers: sm.instagram?.followers, following: sm.instagram?.following,
          topics: sm.igTopics, instagramFiles: files.instagram,
        },
      );
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409
        ? 'This profile is already on Stan Match. Sign in to the account that added it to update it.'
        : err instanceof Error ? err.message : 'We could not build your web. Try again.');
      setBusy(false);
    }
  };

  const count = (p: Platform) =>
    p === 'linkedin'
      ? parsed?.summary.linkedin && `${parsed.summary.linkedin.connections.toLocaleString()} connections`
      : parsed?.summary.instagram && `${parsed.summary.instagram.followers.toLocaleString()} followers`;

  if (busy) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <Spinner size={22} />
        <p className="text-[16px] font-semibold">Building your web…</p>
        <p className="text-[14px] text-muted">Mapping your people and reading your posts.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {(['linkedin', 'instagram'] as Platform[]).map((p) => {
        const f = files[p];
        const c = count(p);
        return (
          <div key={p} className={cn('rounded-[22px] border-2 transition-colors', f.length ? 'border-[var(--tone-deep)] bg-[var(--tone-bg)]/40' : 'border-dashed border-border-strong/60')}>
            <label
              className="flex cursor-pointer items-center gap-4 p-4"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); add(p, e.dataTransfer.files); }}
            >
              <Mark p={p} />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold">{INFO[p].label}</span>
                <span className="block truncate text-[13px] text-muted">
                  {f.length ? (c || (reading ? 'Reading…' : f.map((x) => x.name).join(', '))) : 'Drop your export, or tap to choose'}
                </span>
              </span>
              {f.length ? (
                <span className="flex items-center gap-2">
                  <span className="grid size-8 place-items-center rounded-full bg-[var(--tone-deep)] text-white"><Check size={16} strokeWidth={3} aria-hidden /></span>
                  <button type="button" onClick={(e) => { e.preventDefault(); clear(p); }} className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2" aria-label={`Remove ${INFO[p].label} file`}><X size={16} /></button>
                </span>
              ) : (
                <span className="grid size-9 place-items-center rounded-full bg-surface-2 text-muted"><Upload size={16} aria-hidden /></span>
              )}
              <input type="file" className="sr-only" accept={INFO[p].accept} multiple={p === 'instagram'} onChange={(e) => add(p, e.target.files)} />
            </label>
            {!f.length && (
              <div className="px-4 pb-3">
                <button type="button" onClick={() => setOpen(open === p ? null : p)} className="inline-flex items-center gap-1 text-[12px] font-medium text-muted hover:text-text" aria-expanded={open === p}>
                  How do I get this? <ChevronDown size={13} className={cn('transition-transform', open === p && 'rotate-180')} aria-hidden />
                </button>
                {open === p && (
                  <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-[12px] leading-[1.5] text-muted">
                    {INFO[p].steps.map((s) => <li key={s}>{s}</li>)}
                  </ol>
                )}
              </div>
            )}
          </div>
        );
      })}

      {reading && <p className="flex items-center justify-center gap-2 text-[13px] text-muted"><Spinner size={13} />{reading}…</p>}

      {parsed && !reading && (
        <div className="rounded-[18px] bg-surface-2/70 px-4 py-3 text-center text-[14px]">
          {name ? <>Hi <span className="font-semibold">{name.split(/\s+/)[0]}</span>! </> : null}
          {liSlug || igUser ? <>We found your {[liSlug && 'LinkedIn', igUser && `Instagram @${igUser}`].filter(Boolean).join(' and ')}.</> : 'One last thing below.'}
        </div>
      )}

      {needHandle && (
        <input
          aria-label="Your Instagram handle or LinkedIn link"
          className={inputClass}
          placeholder="Your @instagram or linkedin.com/in/you"
          value={handle}
          onChange={(e) => setHandle(e.target.value.slice(0, 120))}
        />
      )}

      {error && <ErrorLine>{error}</ErrorLine>}

      <div className="mt-4 flex flex-col items-center gap-2">
        <ToneButton onClick={build} disabled={!ready || !!reading} className="w-full max-w-[280px]">Build my profile</ToneButton>
        <p className="max-w-[360px] text-center text-[12px] leading-[1.5] text-faint">
          Files are read in your browser. We keep names and links to build your web, never your messages.
        </p>
      </div>
    </div>
  );
}
