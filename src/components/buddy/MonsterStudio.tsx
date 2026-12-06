'use client';

import { Check, Lock, RotateCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { cn } from '@/components/ui/cn';
import { useViewer } from '@/components/campaigns/useViewer';
import { Monster } from './Monster';
import { ACCESSORIES, COLORS, LEVELS, saveLook, unlocked, useMyMonster, type Eyes, type Horns, type MonsterLook, type Pattern, type Slot } from './look';

const HORNS: { id: Horns; label: string }[] = [{ id: 'classic', label: 'Horns' }, { id: 'antenna', label: 'Antennae' }, { id: 'bunny', label: 'Ears' }, { id: 'none', label: 'None' }];
const EYES: { id: Eyes; label: string }[] = [{ id: 'round', label: 'Bright' }, { id: 'star', label: 'Starry' }, { id: 'sleepy', label: 'Chill' }];
const PATTERNS: { id: Pattern; label: string }[] = [{ id: 'spots', label: 'Spots' }, { id: 'stripes', label: 'Stripes' }, { id: 'none', label: 'Plain' }];
const SLOTS: { id: Slot; label: string }[] = [{ id: 'hat', label: 'Head' }, { id: 'face', label: 'Face' }, { id: 'neck', label: 'Neck' }];

/** "Your monster": made from your personality, stronger with your trust score, dressed up with what you unlocked. */
export function MonsterStudio() {
  const { viewerId, viewerName } = useViewer();
  const mine = useMyMonster(viewerId);
  const [draft, setDraft] = useState<{ id: string | null; look: MonsterLook } | null>(null);
  const look = draft && draft.id === viewerId ? draft.look : mine.look;
  const dirty = !!draft && draft.id === viewerId;
  const set = (p: Partial<MonsterLook>) => setDraft({ id: viewerId, look: { ...look, ...p } });
  const lv = mine.level;
  const [saved, setSaved] = useState(false);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!viewerId) return;
    setBusy(true);
    setErr(null);
    try {
      await saveLook(viewerId, look);
      setDraft(null);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell active="settings" title="Your monster">
      <div className="mx-auto w-full max-w-[980px] min-[900px]:pt-4">
        <h1 className="text-[32px] font-bold tracking-[-0.035em] sm:text-[40px]">Your monster</h1>
        <p className="mt-2 text-[15px] text-muted">Made from your personality. It grows stronger as people trust you more.</p>

        <div className="mt-8 grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* preview */}
          <section className="flex flex-col items-center rounded-[20px] border border-border bg-surface p-6 md:sticky md:top-6 md:self-start">
            <div className="relative grid size-[240px] place-items-center rounded-full" style={{ background: `radial-gradient(circle at 50% 60%, color-mix(in oklab, ${look.color} 18%, transparent), transparent 70%)` }}>
              <Monster me={look} level={lv.level} size={220} className="animate-[momo-bob_3.2s_ease-in-out_infinite] motion-reduce:animate-none" />
            </div>
            <p className="mt-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Level {lv.level} · {lv.name}</p>
            <p className="mt-1 text-[18px] font-semibold">{viewerName ? `${viewerName.split(' ')[0]}’s monster` : 'Your monster'}</p>
            {mine.personality && <p className="mt-1 text-[13px] text-muted">{mine.personality.archetype}</p>}

            <div className="mt-5 w-full">
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-muted">Strength</span>
                <span className="font-mono">{mine.credit ? mine.credit.score : '…'}</span>
              </div>
              <div className="mt-2 flex gap-1">
                {LEVELS.map((l) => (
                  <span key={l.level} className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <span className="block h-full rounded-full" style={{ background: look.color, width: l.level < lv.level ? '100%' : l.level === lv.level ? `${Math.max(8, lv.progress * 100)}%` : '0%' }} />
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[12.5px] text-muted">
                {lv.next ? `${lv.toNext} more trust points to reach ${lv.next.name}.` : 'Max level. Legendary!'}
              </p>
            </div>

            <div className="mt-5 w-full rounded-[14px] bg-surface-2/70 p-3.5 text-[13px] leading-[1.5]">
              <p className="font-semibold">Make it stronger</p>
              <ul className="mt-1.5 flex flex-col gap-1 text-muted">
                <li>Finish campaigns, on time</li>
                <li>Get good reviews from teammates</li>
                <li>Invite friends who join</li>
              </ul>
            </div>
          </section>

          {/* controls */}
          <section className="flex flex-col gap-5 rounded-[20px] border border-border bg-surface p-5 sm:p-6">
            <Group label="Colour">
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button key={c.id} type="button" onClick={() => set({ color: c.value })} aria-label={c.label} aria-pressed={look.color === c.value} title={c.label}
                    className={cn('size-9 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110', look.color === c.value && 'ring-2 ring-text')}
                    style={{ background: c.value }} />
                ))}
              </div>
            </Group>
            <Group label="On top"><Pills items={HORNS} value={look.horns} onPick={(v) => set({ horns: v })} /></Group>
            <Group label="Eyes"><Pills items={EYES} value={look.eyes} onPick={(v) => set({ eyes: v })} /></Group>
            <Group label="Pattern"><Pills items={PATTERNS} value={look.pattern} onPick={(v) => set({ pattern: v })} /></Group>

            {SLOTS.map((slot) => (
              <Group key={slot.id} label={slot.label}>
                <div className="flex flex-wrap gap-2">
                  <Tile on={!look.wear[slot.id]} onClick={() => set({ wear: { ...look.wear, [slot.id]: undefined } })}>
                    <span className="text-[13px] text-muted">Nothing</span>
                  </Tile>
                  {ACCESSORIES.filter((a) => a.slot === slot.id).map((a) => {
                    const open = unlocked(a, lv.level);
                    const on = look.wear[slot.id] === a.id;
                    return (
                      <Tile key={a.id} on={on} locked={!open} onClick={() => open && set({ wear: { ...look.wear, [slot.id]: a.id } })}
                        title={open ? a.label : `Unlocks at level ${a.level}`}>
                        <Monster me={{ ...look, wear: { [slot.id]: a.id } }} size={52} />
                        <span className="text-[12px] font-medium">{a.label}</span>
                        {!open && <span className="absolute inset-0 grid place-items-center rounded-[14px] bg-surface/70 text-[11px] font-semibold text-muted backdrop-blur-[1px]"><span className="flex items-center gap-1"><Lock size={12} aria-hidden />Level {a.level}</span></span>}
                      </Tile>
                    );
                  })}
                </div>
              </Group>
            ))}

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <button type="button" onClick={save} disabled={busy || !viewerId || (!dirty && mine.saved)}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-semibold text-white disabled:opacity-50">
                <Check size={15} aria-hidden />{busy ? 'Saving…' : saved ? 'Saved' : 'Save'}
              </button>
              <button type="button" onClick={() => setDraft({ id: viewerId, look: mine.suggested })}
                className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-medium text-muted hover:bg-surface-2 hover:text-text">
                {mine.personality ? <Sparkles size={15} aria-hidden /> : <RotateCcw size={15} aria-hidden />}
                {mine.personality ? 'Start from my personality' : 'Start over'}
              </button>
              {err && <p role="alert" className="w-full text-[13px] text-danger">{err}</p>}
              {!mine.personality && <a href="/onboarding/creator" className="text-[13px] text-muted underline-offset-4 hover:underline">Take the personality test to shape it</a>}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-[13px] font-semibold">{label}</p>
      {children}
    </div>
  );
}

function Pills<T extends string>({ items, value, onPick }: { items: { id: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <button key={i.id} type="button" aria-pressed={value === i.id} onClick={() => onPick(i.id)}
          className={cn('h-9 rounded-full border px-3.5 text-[13px] font-medium', value === i.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:text-text')}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

function Tile({ on, locked, onClick, title, children }: { on: boolean; locked?: boolean; onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-disabled={locked} title={title}
      className={cn('relative flex h-[92px] w-[84px] flex-col items-center justify-center gap-0.5 rounded-[14px] border', on ? 'border-accent bg-accent/10' : 'border-border hover:bg-surface-2', locked && 'cursor-not-allowed')}>
      {children}
    </button>
  );
}
