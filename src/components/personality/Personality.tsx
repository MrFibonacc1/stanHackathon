'use client';

import { useEffect, useState } from 'react';
import { api, type BigFive, type PersonalityFit, type PersonalityProfile } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';

/* ---------- small caches so lists don't refetch the same person ---------- */

const profiles = new Map<string, Promise<PersonalityProfile | null>>();
const fits = new Map<string, Promise<PersonalityFit | null>>();

function loadProfile(id: PersonId) {
  let p = profiles.get(id);
  if (!p) {
    p = api.personality(id).then((r) => r.profile).catch(() => null);
    profiles.set(id, p);
  }
  return p;
}

function loadFit(a: PersonId, b: PersonId) {
  const key = `${a}|${b}`;
  let p = fits.get(key);
  if (!p) {
    p = api.personalityFit(a, b).then((r) => r.fit).catch(() => null);
    fits.set(key, p);
  }
  return p;
}

/** Forget a cached profile, e.g. right after someone saves their own. */
export function forgetPersonality(id: PersonId) { profiles.delete(id); }

/** The person's personality profile, or null when they have none (errors stay quiet). */
export function usePersonality(id: PersonId | null | undefined): PersonalityProfile | null {
  const [state, setState] = useState<{ id: string; profile: PersonalityProfile | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    loadProfile(id).then((profile) => { if (alive) setState({ id, profile }); });
    return () => { alive = false; };
  }, [id]);
  return id && state?.id === id ? state.profile : null;
}

/** Small pill like "The Planner". Renders nothing without a profile. */
export function ArchetypePill({ person, className = '' }: { person: PersonId | null | undefined; className?: string }) {
  const p = usePersonality(person);
  if (!p) return null;
  return (
    <span
      title={p.summary}
      className={`inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full bg-[color-mix(in_oklab,#8B5CF6_14%,transparent)] px-2 text-[11px] font-medium leading-none text-[#6D3FD8] dark:text-[#C4B0FF] ${className}`}
    >
      {p.archetype}
    </span>
  );
}

/** One short line on how two people's personalities fit. Nothing when either has no profile. */
export function FitLine({ a, b, className = '' }: { a: PersonId; b: PersonId; className?: string }) {
  const [state, setState] = useState<{ key: string; fit: PersonalityFit | null } | null>(null);
  const key = `${a}|${b}`;
  useEffect(() => {
    if (a === b) return;
    let alive = true;
    loadFit(a, b).then((fit) => { if (alive) setState({ key, fit }); });
    return () => { alive = false; };
  }, [a, b, key]);
  const fit = state?.key === key ? state.fit : null;
  if (!fit?.reason) return null;
  return <p className={`text-[12px] leading-[17px] text-muted ${className}`}>{fit.reason}</p>;
}

/* ---------- trait bars ---------- */

export const TRAITS: { key: keyof BigFive | 'stability'; label: string }[] = [
  { key: 'openness', label: 'Openness' },
  { key: 'conscientiousness', label: 'Conscientiousness' },
  { key: 'extraversion', label: 'Extraversion' },
  { key: 'agreeableness', label: 'Agreeableness' },
  { key: 'stability', label: 'Emotional stability' },
];

export function traitValue(b: BigFive, key: (typeof TRAITS)[number]['key']): number {
  const v = key === 'stability' ? 100 - b.neuroticism : b[key];
  return Math.max(0, Math.min(100, Math.round(v)));
}

/** Five horizontal bars, 0-100. Colour comes from the surrounding --tone-deep (falls back to the accent). */
export function TraitBars({ bigFive, className = '' }: { bigFive: BigFive; className?: string }) {
  return (
    <dl className={`flex flex-col gap-2.5 ${className}`}>
      {TRAITS.map((t) => {
        const v = traitValue(bigFive, t.key);
        return (
          <div key={t.key}>
            <div className="flex items-baseline justify-between text-[13px]">
              <dt className="font-medium">{t.label}</dt>
              <dd className="font-mono text-[12px] tabular-nums opacity-70">{v}</dd>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/10" aria-hidden>
              <div className="h-full rounded-full bg-[var(--tone-deep,var(--accent))]" style={{ width: `${v}%` }} />
            </div>
          </div>
        );
      })}
    </dl>
  );
}
