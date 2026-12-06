'use client';

import { Check, ExternalLink, Lightbulb, Mic, Sparkles, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError, type VideoAnalysis, type ViralVideo } from '@/lib/api-client';
import { Button, Chip, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { cardClass, errorText } from './bits';

type State =
  | { kind: 'loading' }
  | { kind: 'off' }
  | { kind: 'long'; message: string }
  | { kind: 'none' }
  | { kind: 'running' }
  | { kind: 'limit' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; analysis: VideoAnalysis };

const STEPS = [
  'Watching the first 10 seconds…',
  'Listening to the voices…',
  'Finding the moments…',
  'Spotting what made people share it…',
  'Writing tips for your video…',
];

/** "M:SS" or "H:MM:SS" to seconds; undefined when it does not parse. */
export function toSeconds(stamp?: string): number | undefined {
  if (!stamp) return undefined;
  const parts = stamp.trim().split(':').map((p) => Number(p));
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return undefined;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function youtubeId(video: ViralVideo): string | undefined {
  if (video.platform !== 'youtube') return undefined;
  return video.id.startsWith('youtube:') ? video.id.slice('youtube:'.length) : undefined;
}

/** A M:SS stamp that opens the YouTube video at that second (plain text on other platforms). */
function Stamp({ at, ytId, className }: { at?: string; ytId?: string; className?: string }) {
  if (!at) return null;
  const s = toSeconds(at);
  const base = cn('shrink-0 font-mono text-[12px] tabular-nums', className);
  if (!ytId || s === undefined) return <span className={cn(base, 'text-muted')}>{at}</span>;
  return (
    <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}&t=${s}s`} target="_blank" rel="noopener noreferrer"
      className={cn(base, 'rounded-[6px] bg-surface-3/70 px-1.5 py-0.5 text-text underline-offset-2 hover:bg-surface-3 hover:underline')}
      title={`Watch from ${at}`}>
      {at}
    </a>
  );
}

function SubHead({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-text">{children}</h3>;
}

function Running() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setStep((n) => Math.min(n + 1, STEPS.length - 1)), 9000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="mt-5 rounded-[12px] bg-surface-2 px-4 py-4" aria-live="polite">
      <ul className="flex flex-col gap-2.5">
        {STEPS.map((s, i) => (
          <li key={s} className={cn('flex items-center gap-2.5 text-[14px]', i > step ? 'text-faint' : i === step ? 'text-text' : 'text-muted')}>
            <span className="grid size-4 place-items-center">
              {i < step ? <Check size={14} aria-hidden className="text-success" /> : i === step ? <Spinner size={14} label="Working" /> : <span className="size-1.5 rounded-full bg-surface-3" />}
            </span>
            {s}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] text-muted">This takes about a minute. You can stay on this page.</p>
    </div>
  );
}

function AnalysisBody({ a, ytId }: { a: VideoAnalysis; ytId?: string }) {
  const { hook } = a;
  return (
    <div className="mt-5 flex flex-col gap-8">
      <p className="text-[15px] leading-[23px] text-text">{a.summary}</p>

      {/* First 10 seconds */}
      <div className="rounded-[14px] border border-border bg-surface-2/50 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Zap size={16} aria-hidden className="text-accent" />
          <SubHead>First 10 seconds</SubHead>
          <span className="ml-auto text-[12px] text-muted">{hook.technique}</span>
        </div>
        {hook.firstWords ? (
          <blockquote className="mt-3 border-l-2 border-text pl-3 text-[17px] font-medium leading-[25px] text-text">
            “{hook.firstWords}”
          </blockquote>
        ) : (
          <p className="mt-3 text-[14px] italic text-muted">Nobody speaks in the first 10 seconds.</p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Chip className="h-7 text-[12px]"><span className="text-muted">Tone</span> {hook.delivery.tone}</Chip>
          <Chip className="h-7 text-[12px]"><span className="text-muted">Pace</span> {hook.delivery.pace}</Chip>
          <Chip className="h-7 text-[12px]"><span className="text-muted">Energy</span> {hook.delivery.energy}</Chip>
        </div>
        {hook.delivery.notes && <p className="mt-2 text-[13px] leading-[19px] text-muted">{hook.delivery.notes}</p>}
        <dl className="mt-4 grid gap-3 text-[14px] leading-[21px] sm:grid-cols-2">
          <div><dt className="text-[12px] text-muted">On screen</dt><dd className="mt-0.5 text-text">{hook.onScreen}</dd></div>
          <div><dt className="text-[12px] text-muted">Why it hooks</dt><dd className="mt-0.5 text-text">{hook.whyItHooks}</dd></div>
        </dl>
      </div>

      {/* Voices */}
      {a.speakers.length > 0 && (
        <div>
          <div className="flex items-baseline gap-2">
            <SubHead>Voices</SubHead>
            <span className="text-[13px] text-muted">{a.speakerCount} {a.speakerCount === 1 ? 'voice' : 'voices'}</span>
          </div>
          <ul className="mt-3 flex flex-col gap-4">
            {a.speakers.map((sp) => (
              <li key={sp.id} className="rounded-[12px] bg-surface-2 p-4">
                <div className="flex items-start gap-2.5">
                  <Mic size={15} aria-hidden className="mt-0.5 shrink-0 text-muted" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[14px] font-medium text-text">{sp.label}</span>
                      {sp.speakingSharePct !== undefined && (
                        <span className="shrink-0 font-mono text-[12px] text-muted">{Math.round(sp.speakingSharePct)}% of talking</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-[19px] text-muted">{sp.voice}</p>
                    {sp.speakingSharePct !== undefined && (
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label={`${sp.label} speaking share`}
                        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(sp.speakingSharePct)}>
                        <span className="block h-full rounded-full bg-text" style={{ width: `${Math.max(0, Math.min(100, sp.speakingSharePct))}%` }} />
                      </div>
                    )}
                  </div>
                </div>
                {sp.lines.length > 0 && (
                  <ul className="mt-3 flex max-h-48 flex-col gap-1.5 overflow-y-auto border-t border-border pt-3">
                    {sp.lines.map((l, i) => (
                      <li key={`${l.start}-${i}`} className="flex items-baseline gap-2.5 text-[13px] leading-[19px]">
                        <Stamp at={l.start} ytId={ytId} />
                        <span className="min-w-0 text-text">{l.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Moments */}
      {a.moments.length > 0 && (
        <div>
          <SubHead>Key moments</SubHead>
          <ol className="relative mt-3 flex flex-col gap-4 border-l border-border pl-5">
            {a.moments.map((m, i) => (
              <li key={`${m.start}-${i}`} className="relative">
                <span aria-hidden className="absolute -left-[25px] top-1.5 size-2 rounded-full bg-text" />
                <div className="flex flex-wrap items-center gap-2">
                  <Stamp at={m.start} ytId={ytId} />
                  {m.end && <><span className="text-[12px] text-faint">to</span><Stamp at={m.end} ytId={ytId} /></>}
                  <span className="text-[12px] font-medium text-muted">{m.type}</span>
                </div>
                <p className="mt-1 text-[14px] leading-[21px] text-text">{m.description}</p>
                <p className="mt-0.5 text-[13px] leading-[19px] text-muted">{m.whyItWorks}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Structure */}
      <div>
        <SubHead>Structure</SubHead>
        {a.structure.beats.length > 0 && (
          <ol className="mt-3 flex flex-wrap gap-1.5">
            {a.structure.beats.map((b, i) => (
              <li key={`${b.start}-${i}`} className="inline-flex items-center gap-1.5 rounded-pill bg-surface-2 py-1 pl-1.5 pr-3 text-[13px]">
                <Stamp at={b.start} ytId={ytId} />{b.label}
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-[14px] leading-[21px] text-text">{a.structure.pacing}</p>
        {a.structure.cutsPerMinuteEstimate !== undefined && (
          <p className="mt-1 text-[13px] text-muted">About <span className="font-mono text-text">{Math.round(a.structure.cutsPerMinuteEstimate)}</span> cuts a minute</p>
        )}
      </div>

      {/* Editing style */}
      {a.editing && (
        <div>
          <SubHead>Editing style</SubHead>
          <p className="mt-3 text-[15px] font-medium">{a.editing.templateLabel}</p>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
            {([
              ['Layout', a.editing.layout],
              ['Captions', a.editing.captions],
              ['Sound', a.editing.sound],
              ['Cuts per minute', typeof a.editing.cutsPerMinute === 'number' ? String(Math.round(a.editing.cutsPerMinute)) : undefined],
              ['Zooms / punch-ins', typeof a.editing.zoomsOrPunchIns === 'boolean' ? (a.editing.zoomsOrPunchIns ? 'Yes' : 'No') : undefined],
              ['Text on screen', a.editing.textOnScreen],
              ['Loops back to the start', typeof a.editing.loops === 'boolean' ? (a.editing.loops ? 'Yes' : 'No') : undefined],
            ] as const).filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex gap-2"><dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 text-text">{v}</dd></div>
            ))}
          </dl>
          {a.editing.editingNotes && <p className="mt-3 text-[14px] leading-[21px] text-text">{a.editing.editingNotes}</p>}
        </div>
      )}

      {/* Triggers */}
      {a.viralityTriggers.length > 0 && (
        <div>
          <SubHead>What triggered it</SubHead>
          <ul className="mt-3 flex flex-col gap-3">
            {a.viralityTriggers.map((t, i) => (
              <li key={`${t.trigger}-${i}`} className="rounded-[12px] bg-surface-2 px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] font-medium text-text">{t.trigger}</span>
                  <Stamp at={t.at} ytId={ytId} />
                </div>
                <p className="mt-1 text-[13px] leading-[19px] text-muted">{t.evidence}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Takeaways */}
      {a.scriptTakeaways.length > 0 && (
        <div className="rounded-[14px] border border-border p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Lightbulb size={16} aria-hidden className="text-warning" />
            <SubHead>Use this in your video</SubHead>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {a.scriptTakeaways.map((t, i) => (
              <li key={i} className="flex gap-2.5 text-[14px] leading-[21px] text-text">
                <Check size={15} aria-hidden className="mt-[3px] shrink-0 text-success" />{t}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const TOO_LONG = 'We don’t know that right now: we only analyse videos up to 5 minutes for now.';

/** "Why it went viral": our AI analysis of the video, or a button to run one. */
export function VideoAnalysisPanel({ video }: { video: ViralVideo }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const ytId = youtubeId(video);

  useEffect(() => {
    let alive = true;
    api.videoAnalysis(video.id)
      .then((r) => {
        if (!alive) return;
        if (r.analysis) setState({ kind: 'ready', analysis: r.analysis });
        else if (r.tooLong) setState({ kind: 'long', message: r.message || TOO_LONG });
        else setState({ kind: r.configured ? 'none' : 'off' });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 503) setState({ kind: 'off' });
        else setState({ kind: 'error', message: errorText(err, 'Could not load the analysis.') });
      });
    return () => { alive = false; };
  }, [video.id]);

  const analyse = async () => {
    setState({ kind: 'running' });
    try {
      setState({ kind: 'ready', analysis: await api.analyzeVideo(video.id) });
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) setState({ kind: 'off' });
      else if (err instanceof ApiError && err.status === 429) setState({ kind: 'limit' });
      else if (err instanceof ApiError && err.status === 422) setState({ kind: 'long', message: err.message || TOO_LONG });
      else setState({ kind: 'error', message: errorText(err, 'The analysis did not work this time.') });
    }
  };

  const note = (text: string) => <p className="mt-4 rounded-[12px] bg-surface-2 px-4 py-3 text-[14px] leading-[21px] text-muted">{text}</p>;

  return (
    <section className={cn(cardClass, 'mt-4 min-w-0 p-5 sm:p-6')} aria-labelledby="why-h">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="why-h" className="text-[17px] font-semibold tracking-[-0.01em]">Why it went viral</h2>
          <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-medium text-accent">
            <Sparkles size={13} aria-hidden /> AI analysis by Stan
          </p>
        </div>
        {state.kind === 'ready' && (
          <a href={state.analysis.url || video.url} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-text">
            Watch <ExternalLink size={13} aria-hidden />
          </a>
        )}
      </div>

      {state.kind === 'loading' && <div className="mt-5 flex items-center gap-2 text-[14px] text-muted"><Spinner size={14} /> Checking for an analysis…</div>}
      {state.kind === 'off' && note('Video analysis isn’t switched on yet.')}
      {state.kind === 'limit' && note('Daily analysis limit reached, try tomorrow.')}
      {state.kind === 'long' && note(state.message)}
      {(state.kind === 'none' || state.kind === 'error') && (
        <div className="mt-4">
          <p className="text-[14px] leading-[21px] text-muted">
            Stan watches and listens to the video, then breaks down the hook, the voices, the key moments and what you can reuse.
          </p>
          {state.kind === 'error' && <p role="alert" className="mt-2 text-[13px] text-danger">{state.message}</p>}
          <Button variant="primary" size="md" className="mt-4" onClick={analyse}>
            <Sparkles size={15} aria-hidden /> {state.kind === 'error' ? 'Try again' : 'Analyse this video'}
          </Button>
        </div>
      )}
      {state.kind === 'running' && <Running />}
      {state.kind === 'ready' && <AnalysisBody a={state.analysis} ytId={ytId} />}
    </section>
  );
}
