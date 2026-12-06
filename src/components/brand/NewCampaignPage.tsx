'use client';

import { ChevronDown, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { CAMPAIGN_CATEGORIES, ApiError, api, type AdvertiserSession, type BusinessProfile, type Campaign, type CampaignCategoryId, type CampaignPlatform } from '@/lib/api-client';
import { Button, Card, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { CopyButton } from '@/components/campaigns/bits';
import { BrandFrame, BrandTitle, useBrandResource } from './analytics';
import { CampaignStep, type CampaignPrefill } from './CampaignStep';
import { FailureState, areaClass } from './bits';
import type { Failure } from './session';

/** The prompt a brand pastes into Claude about the product this campaign is for. */
const PROMPT = `I'm creating a creator campaign on Stan Campaigns for one of my products. Using what you know about this product (and our past chats or files), write a short campaign brief with these sections:

1. Product name and what it is (one line)
2. Campaign title (under 10 words)
3. What creators should make: the video idea and the hook in the first 3 seconds
4. Who it's for (audience)
5. What to show and what to avoid
6. Best platforms (TikTok, Instagram, YouTube, X)
7. Niche (e.g. gaming, food, beauty, fitness, tech, finance)
8. Deadline, if there is one (YYYY-MM-DD)
9. A rough rate per 1,000 views you'd pay, if you know it

Only include the sections above. Leave out anything private. Write it as plain text I can copy and paste.`;

type Draft = CampaignPrefill & { source?: 'ai' | 'keywords' | 'local'; numbered?: boolean; numberedBrief?: string };

/** Without the server draft endpoint: a simple read of the pasted text. */
function localDraft(text: string): Draft {
  const t = text.trim();
  const lower = t.toLowerCase();
  const line = (n: number) => {
    const m = t.match(new RegExp(`(?:^|\\n)[ \\t]*${n}[.)][ \\t]*(?:[^\\n:]*:)?[ \\t]*([^\\n]+)`, 'i'));
    return m?.[1]?.trim();
  };
  const title = (line(2) ?? t.split('\n').find((l) => l.trim().length > 3) ?? '').replace(/^["“]|["”]$/g, '').slice(0, 120);
  const category = (CAMPAIGN_CATEGORIES.find((c) => lower.includes(c.id) || lower.includes(c.label.toLowerCase().split(' ')[0]))?.id ?? undefined) as CampaignCategoryId | undefined;
  const platforms = (['tiktok', 'instagram', 'youtube', 'x'] as CampaignPlatform[]).filter((p) => p === 'x' ? /\bx\b|twitter/.test(lower) : lower.includes(p));
  const deadline = t.match(/\b(20\d\d-\d\d-\d\d)\b/)?.[1] ?? null;
  const rate = Number(t.match(/\$\s?(\d+(?:\.\d+)?)\s*(?:per|\/)\s*(?:1,?000|1k)/i)?.[1]);
  const brand = line(1)?.split(/\s[-–—:(]|,/)[0]?.replace(/\*/g, '').trim().slice(0, 80) || undefined;
  // Numbered answers: the brief is what to make, who it's for and what to avoid (sections 3-5), without the labels.
  const parts = [line(3), line(4) && `Who it’s for: ${line(4)}`, line(5)].filter(Boolean) as string[];
  const numberedBrief = parts.length >= 2 ? parts.join('\n') : undefined;
  return { numbered: !!line(2), numberedBrief, brand, title, brief: (numberedBrief ?? t).slice(0, 1500), category, platforms: platforms.length ? platforms : undefined, deadline, ratePer1k: rate > 0 ? rate : undefined, source: 'local' };
}

export function NewCampaignPage() {
  return <BrandFrame active="new" title="New campaign">{(s) => <NewCampaign session={s} />}</BrandFrame>;
}

function NewCampaign({ session }: { session: AdvertiserSession }) {
  const dash = useBrandResource('dashboard', session.advertiserId, session.token);
  const profile = dash.res.state === 'ready' ? dash.res.data.profile : null;
  return (
    <>
      <BrandTitle title="New campaign" sub="Each campaign stands on its own. It can be for any brand or product, and you can make as many as you like." />
      <CampaignComposer session={session} profile={profile} />
    </>
  );
}

/** "Fill it in from Claude" plus the campaign form. Used on New campaign and in brand onboarding. */
export function CampaignComposer({ session, profile = null, onCreated }: {
  session: AdvertiserSession;
  profile?: BusinessProfile | null;
  onCreated?: (campaign: Campaign) => void;
}) {
  const [failure, setFailure] = useState<Failure | null>(null);
  const [open, setOpen] = useState(true);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [version, setVersion] = useState(0);

  const fill = async () => {
    const t = text.trim();
    if (t.length < 40) { setNote('Paste a few lines about the product first.'); return; }
    setBusy(true);
    setNote(null);
    let d: Draft;
    let msg = 'Filled in from your brief. Check and change anything below.';
    try {
      const r = await api.draftCampaign(session.advertiserId, session.token, { text: t.slice(0, 12000) });
      d = {
        brand: r.brand ?? localDraft(t).brand,
        title: r.title, brief: r.brief, category: r.category, platforms: r.platforms, deadline: r.deadline ?? null,
        ratePer1k: r.suggestedRatePer1k ?? undefined, source: r.source,
      };
      // The quick keyword read misses the numbered answer our prompt asks for; read those lines here.
      if (r.source === 'keywords') {
        const l = localDraft(t);
        d = { ...d, title: l.numbered ? l.title : d.title, brief: l.numberedBrief ?? d.brief, ratePer1k: l.ratePer1k ?? d.ratePer1k, platforms: l.platforms ?? d.platforms, deadline: l.deadline ?? d.deadline };
      }
    } catch (err) {
      d = localDraft(t);
      if (!(err instanceof ApiError && err.status === 404)) msg = 'We filled in what we could. Check the form below.';
    }
    setDraft(d);
    setVersion((v) => v + 1);
    setOpen(false);
    setBusy(false);
    if (d.source === 'keywords' || d.source === 'local') msg = 'Filled from your text with a quick read (AI isn’t switched on yet). Check the title and brief below.';
    setNote(msg);
  };

  if (failure) return <FailureState failure={failure} onRetry={() => setFailure(null)} />;

  return (
    <>
      <Card className="mt-8 overflow-hidden p-0">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="flex w-full items-center gap-3 px-5 py-4 text-left sm:px-7">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"><Sparkles size={17} aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold">Fill it in from Claude</span>
            <span className="block text-[13px] text-muted">Ask Claude about this product, paste the answer, and we fill the form for you.</span>
          </span>
          <ChevronDown size={18} aria-hidden className={cn('shrink-0 text-muted transition-transform', open && 'rotate-180')} />
        </button>
        {open && (
          <div className="grid gap-4 border-t border-border px-5 pb-6 pt-5 sm:px-7 md:grid-cols-2">
            <div className="rounded-[14px] bg-surface-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[14px] font-semibold">1. Copy this into Claude</p>
                <div className="flex items-center gap-2">
                  <a href="https://claude.ai/new" target="_blank" rel="noreferrer noopener" className="text-[13px] font-medium text-accent hover:underline">Open Claude ↗</a>
                  <CopyButton text={PROMPT} label="Copy prompt" />
                </div>
              </div>
              <p className="mt-3 line-clamp-6 whitespace-pre-line text-[13px] leading-[1.5] text-muted">{PROMPT}</p>
            </div>
            <div className="flex flex-col gap-3">
              <p className="text-[14px] font-semibold">2. Paste the answer</p>
              <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 12000))} rows={7} className={`${areaClass} resize-y`} placeholder="Paste Claude's answer about this product…" />
              <Button onClick={fill} disabled={busy || text.trim().length < 40} className="self-start">
                {busy ? <Spinner size={14} /> : <Sparkles size={15} aria-hidden />}{busy ? 'Reading…' : 'Fill the form'}
              </Button>
            </div>
          </div>
        )}
      </Card>
      {note && <p className="mt-3 text-[13px] text-muted">{note}</p>}

      <CampaignStep key={version} session={session} profile={profile} features={[]} onFailure={setFailure} prefill={draft ?? undefined} onCreated={onCreated} />
    </>
  );
}
