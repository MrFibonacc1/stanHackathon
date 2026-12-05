'use client';

import { BadgeCheck, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError, type Vouch } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Spinner, cn } from '@/components/ui';
import { errMessage, firstName, tokenFor } from './shared';

/** "Vouched for by Maya, Priya" plus N more. */
export function vouchLine(about: Vouch[], viewerId?: PersonId | null): string | null {
  if (about.length === 0) return null;
  const names = about.map((v) => (v.from.id === viewerId ? 'you' : firstName(v.from.name)));
  const shown = names.slice(0, 3).join(', ');
  return `Vouched for by ${shown}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`;
}

/**
 * Who vouches for `person`, and (when `canVouch`, i.e. the viewer knows them directly) a button
 * to vouch or take it back. The server checks the tie and answers 403 otherwise; we show its words.
 */
export function VouchedBy({ person, personName, viewerId, canVouch = false, className, buttonClassName }: {
  person: PersonId;
  personName: string;
  viewerId?: PersonId | null;
  canVouch?: boolean;
  className?: string;
  /** Replaces the button styling (the explorer resets buttons, so it passes its own class). */
  buttonClassName?: string;
}) {
  const [about, setAbout] = useState<Vouch[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; notYet: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    api.vouches(person)
      .then((r) => { if (alive) setAbout(r.about); })
      .catch(() => { if (alive) setAbout([]); });
    return () => { alive = false; };
  }, [person, attempt]);

  const self = !!viewerId && viewerId === person;
  const mine = !!viewerId && !!about?.some((v) => v.from.id === viewerId);
  const showButton = canVouch && !!viewerId && !self && about !== null;
  const line = about ? vouchLine(about, viewerId) : null;
  if (!line && !showButton) return null;

  const toggle = async () => {
    if (!viewerId) return;
    setBusy(true);
    setError(null);
    try {
      const body = { viewer: viewerId, token: tokenFor(viewerId), about: person };
      if (mine) await api.unvouch(body);
      else await api.vouch(body);
      setAttempt((n) => n + 1);
    } catch (e) {
      // 403: the tie is not confirmed by their own data yet. The server explains; show it calmly.
      const notYet = e instanceof ApiError && e.status === 403;
      setError({ message: errMessage(e, notYet ? 'You can vouch once they confirm the connection in their own data.' : 'Could not save that. Try again.'), notYet });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {line && (
          <span className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] text-text/90">
            <BadgeCheck size={15} strokeWidth={1.9} className="shrink-0 text-success" aria-hidden />
            {line}
          </span>
        )}
        {showButton && (
          <button
            type="button"
            onClick={toggle}
            disabled={busy}
            title={mine ? `Take back your vouch for ${firstName(personName)}` : `Say ${firstName(personName)} is reliable and good to work with`}
            className={buttonClassName ?? cn(
              'inline-flex h-7 items-center gap-1.5 rounded-pill border px-2.5 text-[12.5px] font-medium transition-colors duration-150 disabled:opacity-60',
              mine ? 'border-transparent bg-success/10 text-success hover:bg-success/15' : 'border-border bg-surface text-text hover:bg-surface-2',
            )}
          >
            {busy ? <Spinner size={12} label="Saving" /> : <ShieldCheck size={14} strokeWidth={1.9} aria-hidden />}
            {mine ? 'You vouched · undo' : `Vouch for ${firstName(personName)}`}
          </button>
        )}
      </div>
      {error && (
        <p role={error.notYet ? 'status' : 'alert'} className={cn('text-[12.5px] leading-[18px]', error.notYet ? 'text-muted' : 'text-danger')}>
          {error.message}
        </p>
      )}
    </div>
  );
}
