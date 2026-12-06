'use client';

import { Search, UserRoundPlus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { api, type PersonLite } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Avatar, Spinner, cn } from '@/components/ui';
import { fieldClass } from '@/components/campaigns/bits';

/** What the user is aiming at: a person in the web, or a description of someone outside it. */
/** `shared`: the one step is only a shared school, company or field, not a real connection. */
export type TargetChoice = { kind: 'person'; person: PersonLite; hop: number | null; shared?: boolean } | { kind: 'text'; text: string };

type Hit = { person: PersonLite; hop: number | null };

const roleLine = (p: { position?: string; company?: string }) => [p.position, p.company].filter(Boolean).join(' · ');
const hopText = (hop: number | null, shared = false) => (hop === null ? 'Not reachable yet' : hop <= 1 ? (shared ? 'Not connected yet' : 'Friend') : `${hop} steps`);

/**
 * Combobox: type a name to search the web, or keep the text as someone outside it
 * ("Ali Abdaal, productivity YouTuber").
 */
export function TargetPicker({
  viewerId,
  value,
  onChange,
}: {
  viewerId: PersonId | null;
  value: TargetChoice | null;
  onChange: (v: TargetChoice | null) => void;
}) {
  const [query, setQuery] = useState(value?.kind === 'text' ? value.text : '');
  const [open, setOpen] = useState(false);
  // Search results tagged with the query they answer, so stale ones never show.
  const [results, setResults] = useState<{ key: string; hits: Hit[] }>({ key: '', hits: [] });
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const q = query.trim();
  const key = viewerId && q.length >= 2 ? `${viewerId}|${q}` : '';
  useEffect(() => {
    if (!key || !viewerId) return;
    let alive = true;
    const t = setTimeout(() => {
      api.people(viewerId, { search: q, limit: 6 })
        .then((r) => {
          if (!alive) return;
          const hits = r.people
            .filter((p) => p.id !== viewerId)
            .map((p) => ({ person: { id: p.id, name: p.name, position: p.position, company: p.company, isUploader: p.isUploader }, hop: p.hop }));
          setResults({ key, hits });
        })
        .catch(() => { if (alive) setResults({ key, hits: [] }); });
    }, 220);
    return () => { alive = false; clearTimeout(t); };
  }, [key, viewerId, q]);
  const hits = key && results.key === key ? results.hits : [];
  const searching = !!key && results.key !== key;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // Options: matching people, then "someone not in my web" with the typed text.
  const options: ({ type: 'person'; hit: Hit } | { type: 'text' })[] = [
    ...hits.map((hit) => ({ type: 'person' as const, hit })),
    ...(q.length >= 2 ? [{ type: 'text' as const }] : []),
  ];

  const choose = (i: number) => {
    const o = options[i];
    if (!o) return;
    if (o.type === 'person') { onChange({ kind: 'person', person: o.hit.person, hop: o.hit.hop }); setQuery(''); }
    else onChange({ kind: 'text', text: q });
    setOpen(false);
  };

  if (value?.kind === 'person') {
    const p = value.person;
    return (
      <div className="flex min-h-[52px] items-center gap-3 rounded-[12px] border border-border bg-surface px-3 py-2 shadow-sm">
        <Avatar name={p.name} person={p} size={34} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold leading-5">{p.name}</div>
          <div className="truncate text-[13px] leading-[18px] text-muted">{[roleLine(p), hopText(value.hop, value.shared)].filter(Boolean).join(' · ')}</div>
        </div>
        <button
          type="button"
          onClick={() => { onChange(null); setTimeout(() => input.current?.focus(), 0); }}
          className="grid size-8 shrink-0 place-items-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-text"
          aria-label={`Clear ${p.name}`}
          title="Change person"
        >
          <X size={16} aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div ref={wrap} className="relative">
      <label htmlFor={inputId} className="sr-only">Who do you want to meet?</label>
      <div className="relative">
        <Search size={17} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
        <input
          id={inputId}
          ref={input}
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={query}
          placeholder='A name in your web, or "Ali Abdaal, productivity YouTuber"'
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
            const t = e.target.value.trim();
            onChange(t.length >= 2 ? { kind: 'text', text: t } : null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, options.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter' && open && options.length > 0) { e.preventDefault(); choose(active); }
            else if (e.key === 'Escape') setOpen(false);
          }}
          className={cn(fieldClass, 'h-[52px] pl-10 pr-10')}
        />
        {searching && <Spinner size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2" label="Searching" />}
      </div>

      {open && options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+6px)] z-20 max-h-[320px] overflow-y-auto rounded-[14px] border border-border bg-surface p-1.5 shadow-[var(--shadow-md)]"
        >
          {options.map((o, i) => (
            <li
              key={o.type === 'person' ? o.hit.person.id : 'text'}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
              onPointerEnter={() => setActive(i)}
              className={cn('flex cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-2', i === active && 'bg-surface-2')}
            >
              {o.type === 'person' ? (
                <>
                  <Avatar name={o.hit.person.name} person={o.hit.person} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium leading-5">{o.hit.person.name}</span>
                    {roleLine(o.hit.person) && <span className="block truncate text-[12px] leading-4 text-muted">{roleLine(o.hit.person)}</span>}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-faint">{hopText(o.hit.hop)}</span>
                </>
              ) : (
                <>
                  <span className="grid size-[30px] shrink-0 place-items-center rounded-full border border-dashed border-border-strong text-muted">
                    <UserRoundPlus size={15} strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium leading-5">&ldquo;{q}&rdquo;</span>
                    <span className="block truncate text-[12px] leading-4 text-muted">Someone not in your web yet</span>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
