'use client';

import { ArrowRight, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, type AdvertiserSession, type BusinessProfile, type LearnRequest } from '@/lib/api-client';
import { Button, Card, Input } from '@/components/ui';
import { CalmSteps, Field, InlineError, areaClass } from './bits';
import { classify, tok, type Failure } from './session';

const EXAMPLE = 'A Toronto coffee roaster that sells monthly bean subscriptions online, single-origin, roasted to order.';

/** Step 2: the business learner. What it does, who it is for; the server researches the niche. */
export function LearnStep({ session, initial, onLearned, onFailure }: {
  session: AdvertiserSession;
  /** Pre-fill when re-learning. */
  initial?: Partial<LearnRequest>;
  onLearned: (p: BusinessProfile) => void;
  onFailure: (f: Failure) => void;
}) {
  const [description, setDescription] = useState(initial?.description ?? '');
  const [productType, setProductType] = useState(initial?.productType ?? '');
  const [audience, setAudience] = useState(initial?.audience ?? '');
  const [website, setWebsite] = useState(initial?.website ?? '');
  const [links, setLinks] = useState((initial?.links ?? []).join('\n'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const d = description.trim();
    if (d.length < 20) {
      setError('Describe the business in a sentence or two (at least 20 characters).');
      return;
    }
    const body: LearnRequest = {
      description: d.slice(0, 2000),
      productType: productType.trim() || undefined,
      audience: audience.trim() || undefined,
      website: website.trim() || undefined,
      links: links.split(/\s*\n\s*|\s*,\s*/).map((l) => l.trim()).filter(Boolean).slice(0, 5),
    };
    if (!body.links?.length) delete body.links;
    setBusy(true);
    setError(null);
    try {
      onLearned(await api.learnBusiness(session.advertiserId, tok(session), body));
    } catch (err) {
      const f = await classify(err, 'Could not learn about the business.');
      if (f.kind === 'error') setError(f.message);
      else onFailure(f);
    } finally {
      setBusy(false);
    }
  };

  if (busy) {
    return (
      <div className="mx-auto mt-8 max-w-[520px]">
        <CalmSteps
          title={`Learning about ${session.name}`}
          every={2200}
          steps={[
            'Reading what you told us',
            'Finding your niche and audience',
            'Looking up similar brands and alternatives',
            'Checking what is trending in your niche',
            'Writing your business profile',
          ]}
        />
        <p className="mt-3 text-center text-[13px] text-muted">This can take up to a minute when web research is on.</p>
      </div>
    );
  }

  return (
    <Card className="mt-8 sm:p-7">
      <h2 className="text-[20px] font-semibold tracking-[-0.02em]">What does {session.name} do?</h2>
      <p className="mt-1 text-[14px] leading-[21px] text-muted">
        We learn your business and research its niche, then suggest product features that could make it spread.
      </p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-5" noValidate>
        <Field
          label="What the business does"
          hint={<>In plain words, like: &ldquo;{EXAMPLE}&rdquo;</>}
        >
          {(id) => (
            <textarea
              id={id}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={2000}
              required
              className={`${areaClass} resize-y`}
              placeholder="What you sell, to whom, and what makes it different"
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Product type (optional)" value={productType} onChange={(e) => setProductType(e.target.value)} placeholder="Coffee subscription" maxLength={80} />
          <Input label="Who it is for (optional)" value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Home brewers, 25-40" maxLength={200} />
        </div>
        <Input label="Website (optional)" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="northline.coffee" inputMode="url" maxLength={200} />
        <Field label="Other links" optional hint="Up to 5: a store page, socials, press. One per line.">
          {(id) => (
            <textarea id={id} value={links} onChange={(e) => setLinks(e.target.value)} rows={2} className={`${areaClass} resize-y`} placeholder="https://instagram.com/…" />
          )}
        </Field>
        {error && <InlineError>{error}</InlineError>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg">
            <Sparkles size={17} strokeWidth={1.75} aria-hidden />
            Learn my business
          </Button>
          {!description && (
            <button type="button" onClick={() => setDescription(EXAMPLE)} className="text-[14px] text-muted underline-offset-4 hover:text-text hover:underline">
              Use the coffee example
            </button>
          )}
          <span className="hidden text-[13px] text-faint sm:inline"><ArrowRight size={13} className="inline" aria-hidden /> then you review what we found</span>
        </div>
      </form>
    </Card>
  );
}
