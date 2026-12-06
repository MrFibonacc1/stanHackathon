'use client';

import { ExternalLink, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, api, type PlaybookVideo, type VideoAnalysis } from '@/lib/api-client';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { CopyButton } from '../bits';
import { KIND_LABEL, cap, duration, quotedText, short, ytAt, ytIdOf } from './data';

type Section = 'hook' | 'voices' | 'moments' | 'editing';
const SECTIONS: { id: Section; label: string }[] = [
  { id: 'hook', label: 'Hook' },
  { id: 'voices', label: 'Voices' },
  { id: 'moments', label: 'Moments' },
  { id: 'editing', label: 'Editing' },
];

/** One video, opened from the grid: the numbers on top, then what our AI saw, one section at a time. */
export function VideoDrawer({ item, onClose, onAnalysed }: {
  item: PlaybookVideo;
  onClose: () => void;
  onAnalysed: (videoId: string, a: VideoAnalysis) => void;
}) {
  const v = item.video;
  const a = item.analysis;
  const ytId = ytIdOf(v.id);
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<Section>('hook');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; before?.focus?.(); };
  }, [onClose]);

  const analyse = async () => {
    setBusy(true);
    setErr(null);
    try { onAnalysed(v.id, await api.analyzeVideo(v.id)); }
    catch (e) { setErr(e instanceof ApiError && e.status === 503 ? 'Video analysis isn’t switched on yet.' : e instanceof Error ? e.message : 'Could not analyse this video.'); }
    finally { setBusy(false); }
  };

  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className="flex h-full w-full max-w-[600px] flex-col overflow-hidden border-l border-border bg-bg shadow-2xl outline-none">
        {/* top: thumbnail + numbers */}
        <div className="shrink-0 border-b border-border p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[12px] text-muted">{item.match ? KIND_LABEL[item.match.kind] : 'Video'}{v.creator?.displayName ? ` · ${v.creator.displayName}` : ''}{item.match?.watched ? ' · Verified by watching' : ''}</p>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"><X size={18} /></button>
          </div>
          <div className="mt-2 flex gap-4">
            {v.thumbnailUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.thumbnailUrl} alt="" className="aspect-video w-[168px] shrink-0 rounded-[10px] object-cover" />
            )}
            <div className="min-w-0">
              <h2 id={titleId} className="line-clamp-3 text-[16px] font-semibold leading-[22px]">{v.title ?? 'Untitled video'}</h2>
              <a href={v.url} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex items-center gap-1 text-[13px] text-accent hover:underline">Watch on {v.platform === 'tiktok' ? 'TikTok' : v.platform === 'instagram' ? 'Instagram' : 'YouTube'} <ExternalLink size={12} aria-hidden /></a>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-4 gap-3">
            <Num label="Views" value={short(v.latestViews)} />
            <Num label="Per day" value={short(item.viewsPerDay)} />
            <Num label="Likes" value={short(v.latestLikes)} />
            <Num label="Length" value={duration(v.durationSec) ?? '–'} />
          </dl>
        </div>

        {item.match?.reason && <p className="shrink-0 border-b border-border px-5 py-3 text-[13px] text-muted"><span className="font-medium text-success">Verified by watching.</span> {item.match.reason}</p>}
        {!a ? (
          <div className="flex flex-1 flex-col items-start gap-3 overflow-y-auto p-5">
            <p className="text-[15px] font-medium">Not analysed yet</p>
            <p className="max-w-[420px] text-[14px] leading-[21px] text-muted">Our AI watches the video and breaks down the hook, who says what, the key moments and how it’s edited.</p>
            <Button onClick={analyse} disabled={busy}>{busy && <Spinner size={14} />}{busy ? 'Watching… about a minute' : 'Analyse this video'}</Button>
            {err && <p role="alert" className="text-[13px] text-danger">{err}</p>}
          </div>
        ) : (
          <>
            <div role="tablist" aria-label="Analysis" className="flex shrink-0 gap-1 border-b border-border px-3">
              {SECTIONS.map((s) => (
                <button key={s.id} type="button" role="tab" aria-selected={section === s.id} onClick={() => setSection(s.id)}
                  className={cn('relative h-11 px-3 text-[14px] font-medium transition-colors', section === s.id ? 'text-text' : 'text-muted hover:text-text')}>
                  {s.label}
                  {section === s.id && <span aria-hidden className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-text" />}
                </button>
              ))}
            </div>
            <div role="tabpanel" className="flex-1 overflow-y-auto p-5">
              {section === 'hook' && <HookSection a={a} />}
              {section === 'voices' && <VoicesSection a={a} ytId={ytId} />}
              {section === 'moments' && <MomentsSection a={a} ytId={ytId} />}
              {section === 'editing' && <EditingSection a={a} ytId={ytId} />}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Num({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.06em] text-faint">{label}</dt>
      <dd className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex h-6 items-center rounded-full border border-border px-2.5 text-[12px] text-muted">{children}</span>;
}

function Label({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{children}</h3>;
}

function HookSection({ a }: { a: VideoAnalysis }) {
  const h = a.hook;
  const onScreenText = h.firstWords ? null : (h.onScreenText || a.editing?.textOnScreen || quotedText(h.onScreen));
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Label>First 10 seconds</Label>
        {h.firstWords ? (
          <blockquote className="mt-2 text-[19px] font-medium leading-[27px] tracking-[-0.01em]">“{h.firstWords}”</blockquote>
        ) : onScreenText ? (
          <>
            <p className="mt-2 text-[13px] text-muted">No talking. The hook is the text on screen:</p>
            <blockquote className="mt-1 text-[19px] font-medium leading-[27px] tracking-[-0.01em]">“{onScreenText}”</blockquote>
          </>
        ) : <p className="mt-2 text-[15px] text-muted">No talking. It opens on the picture alone.</p>}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {h.technique && <Chip>{cap(h.technique)}</Chip>}
          {h.delivery.tone && <Chip>Tone: {h.delivery.tone}</Chip>}
          {h.delivery.pace && <Chip>Pace: {h.delivery.pace}</Chip>}
          {h.delivery.energy && <Chip>Energy: {h.delivery.energy}</Chip>}
        </div>
        {(h.firstWords || onScreenText) && <div className="mt-3"><CopyButton text={h.firstWords || onScreenText || ''} label="Copy hook" /></div>}
      </div>
      {h.onScreen && <div><Label>On screen</Label><p className="mt-2 text-[14px] leading-[21px]">{h.onScreen}</p></div>}
      {h.whyItHooks && <div><Label>Why it stops the scroll</Label><p className="mt-2 text-[14px] leading-[21px]">{h.whyItHooks}</p></div>}
    </div>
  );
}

function VoicesSection({ a, ytId }: { a: VideoAnalysis; ytId?: string }) {
  if (a.speakers.length === 0) {
    return <p className="text-[14px] text-muted">No talking. {a.editing?.sound ? `The sound is ${a.editing.sound}.` : 'The footage and on-screen text carry it.'}</p>;
  }
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[13px] text-muted"><span className="font-mono text-text">{a.speakers.length}</span> {a.speakers.length === 1 ? 'person talking' : 'people talking'}</p>
      {a.speakers.map((s) => (
        <div key={s.id}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[15px] font-semibold">{s.label}</p>
            {typeof s.speakingSharePct === 'number' && <span className="font-mono text-[12px] text-muted">{Math.round(s.speakingSharePct)}% of talking</span>}
          </div>
          <p className="text-[13px] text-muted">{s.voice}</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {s.lines.slice(0, 6).map((l, i) => (
              <li key={i} className="flex gap-3 text-[14px] leading-[20px]">
                <Stamp at={l.start} ytId={ytId} />
                <span>{l.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function MomentsSection({ a, ytId }: { a: VideoAnalysis; ytId?: string }) {
  return (
    <div className="flex flex-col gap-6">
      {a.moments.length > 0 && (
        <ol className="relative flex flex-col gap-4 border-l border-border pl-4">
          {a.moments.map((m, i) => (
            <li key={i} className="relative">
              <span aria-hidden className="absolute -left-[21px] top-[6px] size-2 rounded-full bg-text" />
              <div className="flex flex-wrap items-center gap-2">
                <Stamp at={m.start} ytId={ytId} />
                <span className="text-[13px] font-medium capitalize">{m.type}</span>
              </div>
              <p className="mt-1 text-[14px] leading-[20px]">{m.description}</p>
              <p className="mt-0.5 text-[13px] leading-[19px] text-muted">{m.whyItWorks}</p>
            </li>
          ))}
        </ol>
      )}
      {a.viralityTriggers.length > 0 && (
        <div>
          <Label>Why people share it</Label>
          <ul className="mt-2 flex flex-col gap-2">
            {a.viralityTriggers.map((t, i) => (
              <li key={i} className="text-[14px] leading-[20px]"><span className="font-medium">{t.trigger}.</span> <span className="text-muted">{t.evidence}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function EditingSection({ a, ytId }: { a: VideoAnalysis; ytId?: string }) {
  const e = a.editing;
  const rows: [string, string | undefined][] = e ? [
    ['Template', e.templateLabel],
    ['Layout', e.layout],
    ['Captions', e.captions],
    ['Sound', e.sound],
    ['Cuts per minute', typeof e.cutsPerMinute === 'number' ? String(Math.round(e.cutsPerMinute)) : undefined],
    ['Zooms', typeof e.zoomsOrPunchIns === 'boolean' ? (e.zoomsOrPunchIns ? 'Yes' : 'No') : undefined],
    ['Text on screen', e.textOnScreen],
    ['Loops', typeof e.loops === 'boolean' ? (e.loops ? 'Yes' : 'No') : undefined],
    ['Talking speed', e.voiceSpeed ? (e.voiceSpeed === 'none' ? 'No talking' : `${e.voiceSpeed}${typeof e.wordsPerMinute === 'number' ? `, ${Math.round(e.wordsPerMinute)} words a minute` : ''}`) : undefined],
    ['Picture speed', e.speedEffects ? (e.speedEffects.length === 0 ? 'Normal speed throughout' : `${e.speedEffects.length} speed ${e.speedEffects.length === 1 ? 'change' : 'changes'}`) : undefined],
  ] : [
    ['Pacing', a.structure.pacing],
    ['Cuts per minute', typeof a.structure.cutsPerMinuteEstimate === 'number' ? String(Math.round(a.structure.cutsPerMinuteEstimate)) : undefined],
  ];
  return (
    <div className="flex flex-col gap-5">
      <dl className="divide-y divide-border rounded-[12px] border border-border">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="grid grid-cols-[130px_1fr] gap-3 px-4 py-2.5 text-[14px]">
            <dt className="text-muted">{k}</dt><dd className="min-w-0">{cap(v)}</dd>
          </div>
        ))}
      </dl>
      {e?.speedEffects && e.speedEffects.length > 0 && (
        <div>
          <Label>Speed changes</Label>
          <ul className="mt-2 flex flex-col gap-1.5">
            {e.speedEffects.map((x, i) => (
              <li key={i} className="flex gap-3 text-[14px] leading-[20px]"><Stamp at={x.start} ytId={ytId} /><span><span className="font-medium">{cap(x.kind)}.</span> <span className="text-muted">{x.note}</span></span></li>
            ))}
          </ul>
        </div>
      )}
      {e?.editingNotes && <p className="text-[14px] leading-[21px]">{e.editingNotes}</p>}
      {a.structure.beats.length > 0 && (
        <div>
          <Label>Beats</Label>
          <ol className="mt-2 flex flex-wrap gap-1.5">
            {a.structure.beats.map((b, i) => <li key={i}><Chip>{b.start} {b.label}</Chip></li>)}
          </ol>
        </div>
      )}
    </div>
  );
}

function Stamp({ at, ytId }: { at?: string; ytId?: string }) {
  if (!at) return null;
  const href = ytAt(ytId, at);
  const cls = 'shrink-0 font-mono text-[12px] tabular-nums';
  return href
    ? <a href={href} target="_blank" rel="noreferrer noopener" className={cn(cls, 'text-accent hover:underline')}>{at}</a>
    : <span className={cn(cls, 'text-muted')}>{at}</span>;
}
