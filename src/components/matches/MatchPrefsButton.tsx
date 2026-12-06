'use client';

import { Check, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CAMPAIGN_CATEGORIES, api, type CampaignCategoryId, type MatchPrefs, type MatchPrefsOptions } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { memberToken } from '@/components/campaigns/teamUtil';

const count = (p: MatchPrefs) => (p.near ? 1 : 0) + (p.sameSchool ? 1 : 0) + (p.sameCompany ? 1 : 0) + (p.niches?.length ? 1 : 0);

/**
 * "Preferences": who you would rather be matched with (near you, same school, same company, niches).
 * Saved for you and used by Find match, team matching, growth matches and People to meet.
 */
export function MatchPrefsButton({ viewerId, onSaved, className }: { viewerId: PersonId; onSaved?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<MatchPrefs | null>(null);
  const [options, setOptions] = useState<MatchPrefsOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    api.matchPrefs(viewerId, memberToken(viewerId))
      .then((r) => { if (alive) { setPrefs(r.prefs); setOptions(r.options); } })
      .catch(() => { if (alive) { setPrefs({}); setOptions({ schools: [], companies: [] }); } });
    return () => { alive = false; };
  }, [viewerId]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const set = (p: Partial<MatchPrefs>) => setPrefs((cur) => ({ ...(cur ?? {}), ...p }));
  const toggleIn = <T extends string>(list: T[] | undefined, v: T) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v]);

  const save = async () => {
    if (!prefs) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api.saveMatchPrefs({ viewer: viewerId, token: memberToken(viewerId), prefs });
      setPrefs(r.prefs);
      setOpen(false);
      onSaved?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const n = prefs ? count(prefs) : 0;
  return (
    <div ref={box} className={cn('relative', className)}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        className={cn('inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors',
          n ? 'border-accent/60 bg-accent/10 text-accent' : 'border-border text-text hover:bg-surface-2')}>
        <SlidersHorizontal size={14} aria-hidden />Preferences{n ? <span className="num">· {n}</span> : null}
      </button>
      {open && prefs && options && (
        <div role="dialog" aria-label="Match preferences"
          className="absolute right-0 top-11 z-50 w-[min(360px,calc(100vw-32px))] rounded-[16px] border border-border bg-surface p-4 shadow-md max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-4 max-sm:w-auto">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[15px] font-semibold">Who you would like to match with</p>
              <p className="text-[12.5px] text-muted">Used for Find match, teams, growth matches and People to meet.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"><X size={16} /></button>
          </div>

          <div className="mt-4 flex flex-col gap-4">
            <Toggle on={!!prefs.near} onChange={(v) => set({ near: v })} label="Near me" hint={options.city ? `People in or around ${options.city}` : 'Add a location to your profile to use this'} disabled={!options.city} />

            <div>
              <Toggle on={!!prefs.sameSchool} onChange={(v) => set({ sameSchool: v })} label="Same school" hint={options.schools.length ? undefined : 'No school on your profile yet'} disabled={!options.schools.length} />
              {prefs.sameSchool && options.schools.length > 1 && (
                <Chips values={options.schools} picked={prefs.schools ?? []} onToggle={(v) => set({ schools: toggleIn(prefs.schools, v) })} allLabel="Any of mine" />
              )}
            </div>

            <div>
              <Toggle on={!!prefs.sameCompany} onChange={(v) => set({ sameCompany: v })} label="Same company" hint={options.companies.length ? 'Where you work or worked' : 'No company on your profile yet'} disabled={!options.companies.length} />
              {prefs.sameCompany && options.companies.length > 1 && (
                <Chips values={options.companies} picked={prefs.companies ?? []} onToggle={(v) => set({ companies: toggleIn(prefs.companies, v) })} allLabel="Any of mine" />
              )}
            </div>

            <div>
              <p className="text-[14px] font-medium">Niches</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CAMPAIGN_CATEGORIES.map((c) => {
                  const on = prefs.niches?.includes(c.id) ?? false;
                  return (
                    <button key={c.id} type="button" aria-pressed={on} onClick={() => set({ niches: toggleIn<CampaignCategoryId>(prefs.niches, c.id) })}
                      className={cn('h-8 rounded-full border px-3 text-[12.5px]', on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:text-text')}>
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[12px] bg-surface-2/70 p-3">
              <Toggle on={!!prefs.strict} onChange={(v) => set({ strict: v })} label="Only show people who match"
                hint={prefs.strict ? 'Others are hidden.' : 'Off: people who match rank higher, others still show.'} />
            </div>
          </div>

          {err && <p role="alert" className="mt-3 text-[13px] text-danger">{err}</p>}
          <div className="mt-4 flex items-center justify-between gap-2">
            <button type="button" onClick={() => setPrefs({})} className="text-[13px] text-muted hover:text-text">Clear all</button>
            <Button size="sm" onClick={save} disabled={busy}>{busy ? <Spinner size={13} /> : <Check size={14} aria-hidden />}Save</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Toggle({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={cn('flex cursor-pointer items-start justify-between gap-3', disabled && 'cursor-not-allowed opacity-55')}>
      <span className="min-w-0">
        <span className="block text-[14px] font-medium">{label}</span>
        {hint && <span className="block text-[12px] text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-full bg-surface-3 transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
        <span className={cn('absolute left-[3px] top-[3px] size-4 rounded-full bg-white shadow transition-transform', on && 'translate-x-4')} />
      </span>
    </label>
  );
}

function Chips({ values, picked, onToggle, allLabel }: { values: string[]; picked: string[]; onToggle: (v: string) => void; allLabel: string }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      <span className={cn('h-7 rounded-full px-2.5 text-[12px] leading-7', picked.length === 0 ? 'bg-accent/10 text-accent' : 'text-faint')}>{allLabel}</span>
      {values.map((v) => {
        const on = picked.includes(v);
        return (
          <button key={v} type="button" aria-pressed={on} onClick={() => onToggle(v)}
            className={cn('h-7 max-w-full truncate rounded-full border px-2.5 text-[12px]', on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted hover:text-text')}>
            {v}
          </button>
        );
      })}
    </div>
  );
}

/** "Near you · Carleton University" chips showing which preferences a person meets. */
export function PrefHits({ hits, className }: { hits?: string[]; className?: string }) {
  if (!hits?.length) return null;
  return (
    <span className={cn('inline-flex flex-wrap gap-1', className)}>
      {hits.map((h) => <span key={h} className="rounded-full bg-accent/10 px-2 py-0.5 text-[11.5px] font-medium text-accent">{h}</span>)}
    </span>
  );
}
