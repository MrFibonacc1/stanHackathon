'use client';

import { ArrowRight, Building2, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, type Advertiser } from '@/lib/api-client';
import { Button, Card, Input } from '@/components/ui';
import { InlineError, Notice } from './bits';
import { classify, writeAdvertiser, type Failure } from './session';

/** Step 1: name the brand. Creates the advertiser and keeps its key in this browser. */
export function AccountStep({ onFailure }: { onFailure: (f: Failure) => void }) {
  const [name, setName] = useState('');
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<Advertiser[]>([]);

  useEffect(() => {
    let alive = true;
    api.advertisers()
      .then((list) => { if (alive) setDemo(list.filter((a) => a.isSeed).slice(0, 2)); })
      .catch(() => { /* the demo shortcut is optional */ });
    return () => { alive = false; };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (n.length < 2) {
      setError('Add your brand name (at least 2 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const site = website.trim();
      const res = await api.createAdvertiser({ name: n.slice(0, 80), website: site || undefined });
      writeAdvertiser({ advertiserId: res.advertiserId, token: res.token, name: res.name || n });
    } catch (err) {
      const f = await classify(err, 'Could not create the brand.');
      if (f.kind === 'offline') onFailure(f);
      else setError(f.kind === 'error' ? f.message : 'Could not create the brand.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-8 grid gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
      <Card className="sm:p-7">
        <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Tell us who you are</h2>
        <p className="mt-1 text-[14px] leading-[21px] text-muted">Just a name to start. You can describe the business on the next step.</p>
        <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate>
          <Input label="Brand name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Northline Coffee" maxLength={80} autoComplete="organization" required />
          <Input
            label="Website (optional)"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="northline.coffee"
            inputMode="url"
            autoComplete="url"
            maxLength={200}
          />
          {error && <InlineError>{error}</InlineError>}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? 'Creating…' : 'Continue'}
              {!busy && <ArrowRight size={17} strokeWidth={1.75} aria-hidden />}
            </Button>
          </div>
        </form>
      </Card>

      <div className="flex flex-col gap-4">
        <Notice icon={<ShieldCheck />}>
          No password and no card details. A private key for this brand is saved in this browser only.
        </Notice>
        {demo.length > 0 && (
          <Card padded={false} className="p-4">
            <p className="text-[13px] font-medium">Just looking?</p>
            <p className="mt-1 text-[13px] leading-[19px] text-muted">Open the demo brand instead of making one.</p>
            <div className="mt-3 flex flex-col gap-2">
              {demo.map((a) => (
                <Button
                  key={a.id}
                  variant="secondary"
                  size="sm"
                  className="justify-start"
                  onClick={() => writeAdvertiser({ advertiserId: a.id, token: '', name: a.name })}
                >
                  <Building2 size={15} strokeWidth={1.75} aria-hidden />
                  <span className="truncate">{a.name}</span>
                </Button>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
