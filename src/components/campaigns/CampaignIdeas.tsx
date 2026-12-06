'use client';

import { Check, Lightbulb, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type CampaignIdeas as Ideas } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { memberToken } from './teamUtil';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: Ideas };

/**
 * After joining: video ideas for this campaign (solo ideas for one person on camera, team ideas with roles
 * for the matched teammates). Pick one to make; the pick is saved for the creator.
 */
export function CampaignIdeas({ campaignId, viewerId, mode }: { campaignId: string; viewerId: PersonId; mode: 'solo' | 'team' }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [picking, setPicking] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.campaignIdeas(campaignId, viewerId, mode, attempt > 0)
      .then((data) => { if (alive) { setLoad({ state: 'ready', data }); setOpen(data.picked ?? data.ideas[0]?.id ?? null); } })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load ideas.' }); });
    return () => { alive = false; };
  }, [campaignId, viewerId, mode, attempt]);

  const pick = async (ideaId: string) => {
    setPicking(ideaId);
    setPickError(null);
    try {
      const data = await api.pickCampaignIdea(campaignId, { viewer: viewerId, token: memberToken(viewerId), mode, ideaId });
      setLoad({ state: 'ready', data });
    } catch (err) {
      setPickError(err instanceof Error ? err.message : 'Could not save your pick.');
    } finally {
      setPicking(null);
    }
  };

  return (
    <div className="mt-5 border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[17px] font-semibold"><Lightbulb size={17} className="text-accent" aria-hidden />{mode === 'solo' ? 'Ideas for you' : 'Ideas for your team'}</h3>
        {load.state === 'ready' && (
          <button type="button" onClick={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }}
            className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-text">
            <RefreshCw size={13} aria-hidden />New ideas
          </button>
        )}
      </div>
      <p className="mt-1 text-[13px] text-muted">Pick the one you want to make, then upload your video below.</p>

      {load.state === 'loading' && (
        <div className="mt-4 flex flex-col gap-2">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-[12px] bg-surface-2" />)}</div>
      )}
      {load.state === 'error' && (
        <div className="mt-3">
          <p role="alert" className="text-[13px] text-danger">{load.message}</p>
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }}>Try again</Button>
        </div>
      )}
      {load.state === 'ready' && (
        load.data.ideas.length === 0 ? <p className="mt-3 text-[14px] text-muted">No ideas yet for this campaign.</p> : (
          <ul className="mt-4 flex flex-col gap-2">
            {load.data.ideas.map((idea) => {
              const picked = load.data.picked === idea.id;
              const isOpen = open === idea.id;
              return (
                <li key={idea.id} className={cn('rounded-[14px] border p-4 transition-colors', picked ? 'border-accent bg-accent/5' : 'border-border')}>
                  <button type="button" onClick={() => setOpen(isOpen ? null : idea.id)} aria-expanded={isOpen} className="flex w-full items-start gap-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold">{idea.title}</span>
                        {idea.format && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">{idea.format}</span>}
                        {picked && <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white"><Check size={11} aria-hidden />Your pick</span>}
                      </span>
                      <span className="mt-1 block text-[13px] leading-[19px] text-muted">Hook: {idea.hook}</span>
                    </span>
                  </button>
                  {isOpen && (
                    <div className="mt-3">
                      <ol className="flex list-decimal flex-col gap-1 pl-5 text-[13px] leading-[19px]">
                        {idea.beats.map((b, i) => <li key={i}>{b}</li>)}
                      </ol>
                      <p className="mt-3 text-[13px] leading-[19px] text-muted"><span className="font-medium text-text">Why it works: </span>{idea.why}</p>
                      {idea.basedOn && idea.basedOn.length > 0 && (
                        <p className="mt-2 text-[12px] text-muted">
                          Based on:{' '}
                          {idea.basedOn.map((v, i) => (
                            <span key={v.videoId}>{i > 0 && ', '}<a href={v.url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">{v.title}</a></span>
                          ))}
                        </p>
                      )}
                      {!picked && (
                        <Button size="sm" className="mt-3" onClick={() => pick(idea.id)} disabled={!!picking}>
                          {picking === idea.id ? <Spinner size={13} /> : <Check size={14} aria-hidden />}Make this one
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}
      {pickError && <p role="alert" className="mt-2 text-[13px] text-danger">{pickError}</p>}
    </div>
  );
}
