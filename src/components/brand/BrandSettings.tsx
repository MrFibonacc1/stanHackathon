'use client';

import { Building2, LogOut, Palette, RotateCcw, Trash2, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, api, type AdvertiserDashboard, type AdvertiserSession } from '@/lib/api-client';
import { signOut } from '@/lib/supabase/browser';
import { announceAccount, restartOnboarding, useAccount } from '@/components/account/useAccount';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button, ButtonLink, Input } from '@/components/ui';
import { BrandFrame, BrandTitle, Loaded, clearBrandCache, useBrandResource } from './analytics';
import { InlineError } from './bits';
import { errorText, writeAdvertiser } from './session';

const DEMO_TEXT = "Demo brand can't be changed";

function Section({ icon, title, sub, children }: { icon: ReactNode; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="rounded-[20px] border border-border bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-text">{icon}</span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
          {sub && <p className="mt-0.5 text-[13px] leading-[1.5] text-muted">{sub}</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-col divide-y divide-border">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-[14px] font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-[13px] leading-[1.5] text-muted">{hint}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function BrandSettings() {
  return <BrandFrame active="settings" title="Settings">{(s) => <SettingsBody session={s} />}</BrandFrame>;
}

function SettingsBody({ session }: { session: AdvertiserSession }) {
  const dash = useBrandResource('dashboard', session.advertiserId, session.token);
  const acc = useAccount();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const demo = !session.token;

  const doSignOut = async () => {
    setBusy('signout');
    await signOut().catch(() => undefined);
    announceAccount();
    router.push('/');
  };
  const doRestart = async () => {
    setBusy('restart');
    try { if (await restartOnboarding()) router.push('/onboarding'); }
    catch (err) { setNote(errorText(err, 'Could not restart.')); }
    finally { setBusy(null); }
  };

  return (
    <div className="mx-auto w-full max-w-[760px]">
      <BrandTitle title="Settings" sub="Your brand's details, how the app looks, and your account." />
      {note && <p role="status" className="mt-4 rounded-full bg-surface-2 px-4 py-2 text-[13px]">{note}</p>}

      <div className="mt-8 flex flex-col gap-4">
        <Section icon={<Building2 size={18} aria-hidden />} title="Brand" sub={demo ? `${DEMO_TEXT}. Set up your own brand to edit these.` : undefined}>
          <Loaded res={dash.res} retry={dash.retry} skeleton={<div aria-hidden className="h-[140px] animate-pulse rounded-lg bg-surface-2" />}>
            {(d) => <BrandForm session={session} data={d} demo={demo} />}
          </Loaded>
        </Section>

        <Section icon={<Palette size={18} aria-hidden />} title="Appearance">
          <Row label="Theme" hint="Light, dark, or follow your device."><ThemeToggle /></Row>
        </Section>

        <Section icon={<UserRound size={18} aria-hidden />} title="Account">
          {acc.state === 'loading' ? (
            <Row label="Loading…"><span /></Row>
          ) : acc.state === 'ready' ? (
            <>
              <Row label={acc.account.name || 'Your account'} hint={acc.account.email ?? undefined}><span /></Row>
              <Row label="Try another setup" hint="Clears your role and answers so you can pick creator or business again. Your brand is kept.">
                <Button variant="secondary" size="sm" onClick={doRestart} disabled={!!busy}><RotateCcw size={15} aria-hidden />Restart onboarding</Button>
              </Row>
              <Row label="Sign out" hint="You can sign back in any time.">
                <Button variant="secondary" size="sm" onClick={doSignOut} disabled={!!busy}><LogOut size={15} aria-hidden />{busy === 'signout' ? 'Signing out…' : 'Sign out'}</Button>
              </Row>
            </>
          ) : (
            <Row label="You're not signed in" hint="Sign in to keep your brand on any device.">
              <ButtonLink href="/login" size="sm" variant="secondary">Sign in</ButtonLink>
            </Row>
          )}
        </Section>

        <Section icon={<Trash2 size={18} aria-hidden />} title="Danger zone">
          <Row label="Delete this brand" hint={demo ? DEMO_TEXT : 'Removes the brand and its business profile for good. This cannot be undone.'}>
            <Button variant="danger" size="sm" onClick={() => setConfirming(true)} disabled={demo || !!busy}>
              <Trash2 size={15} aria-hidden />Delete brand
            </Button>
          </Row>
        </Section>
      </div>

      {confirming && (
        <DeleteDialog
          session={session}
          onClose={() => setConfirming(false)}
          onDeleted={() => {
            clearBrandCache();
            writeAdvertiser(null);
            router.push('/brand');
          }}
        />
      )}
    </div>
  );
}

function BrandForm({ session, data, demo }: { session: AdvertiserSession; data: AdvertiserDashboard; demo: boolean }) {
  const [name, setName] = useState(data.advertiser.name);
  const [website, setWebsite] = useState(data.advertiser.website ?? '');
  const [state, setState] = useState<{ kind: 'idle' | 'saving' | 'saved' } | { kind: 'error'; message: string }>({ kind: 'idle' });
  const changed = name.trim() !== data.advertiser.name || website.trim() !== (data.advertiser.website ?? '');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setState({ kind: 'error', message: 'Add a brand name.' }); return; }
    setState({ kind: 'saving' });
    try {
      const a = await api.updateBrand(session.advertiserId, session.token, { name: name.trim(), website: website.trim() || null });
      clearBrandCache();
      writeAdvertiser({ ...session, name: a.name });
      setState({ kind: 'saved' });
    } catch (err) {
      const denied = err instanceof ApiError && err.status === 403;
      setState({ kind: 'error', message: denied ? DEMO_TEXT : errorText(err, 'Could not save.') });
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4" noValidate>
      <Input label="Brand name" value={name} onChange={(e) => { setName(e.target.value); setState({ kind: 'idle' }); }} disabled={demo} maxLength={80} required />
      <Input label="Website" hint="Optional." value={website} onChange={(e) => { setWebsite(e.target.value); setState({ kind: 'idle' }); }} disabled={demo} placeholder="example.com" inputMode="url" />
      {state.kind === 'error' && <InlineError>{state.message}</InlineError>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={demo || !changed || state.kind === 'saving'}>{state.kind === 'saving' ? 'Saving…' : 'Save changes'}</Button>
        {state.kind === 'saved' && <span role="status" className="text-[13px] text-success">Saved</span>}
      </div>
    </form>
  );
}

function DeleteDialog({ session, onClose, onDeleted }: { session: AdvertiserSession; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancel.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteBrand(session.advertiserId, session.token);
      onDeleted();
    } catch (err) {
      const denied = err instanceof ApiError && err.status === 403;
      setError(denied ? DEMO_TEXT : errorText(err, 'Could not delete the brand.'));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4">
      <div className="absolute inset-0 bg-[var(--scrim)]" onClick={onClose} />
      <div role="alertdialog" aria-modal aria-labelledby="del-h" aria-describedby="del-d" className="relative w-full max-w-[420px] rounded-[20px] border border-border bg-surface p-6 shadow-md">
        <h2 id="del-h" className="text-[18px] font-semibold tracking-[-0.01em]">Delete {session.name}?</h2>
        <p id="del-d" className="mt-2 text-[14px] leading-[21px] text-muted">
          The brand, its business profile and its saved key are removed for good. This cannot be undone.
        </p>
        {error && <div className="mt-4"><InlineError>{error}</InlineError></div>}
        <div className="mt-6 flex justify-end gap-2">
          <Button ref={cancel} variant="secondary" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Delete brand'}</Button>
        </div>
      </div>
    </div>
  );
}
