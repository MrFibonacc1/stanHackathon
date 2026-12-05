'use client';

import { Database, LogOut, Palette, Plug, RotateCcw, Sparkles, Trash2, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { api, readIdentity, writeIdentity, type StoredIdentity } from '@/lib/api-client';
import { signOut } from '@/lib/supabase/browser';
import { AppShell } from '@/components/shell/AppShell';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { ButtonLink } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { announceAccount, restartOnboarding, useAccount } from '@/components/account/useAccount';
import { MONSTER_COLORS, Monster } from '@/components/buddy/Monster';
import { colorValue, savePrefs, usePrefs } from '@/components/buddy/Buddy';
import { ConnectYoutube } from '@/components/home/VideosCard';

/* ---------- layout bits ---------- */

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

const btn = 'inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition-colors duration-150 disabled:opacity-50';
const quiet = cn(btn, 'bg-surface-2 hover:bg-surface-3');
const danger = cn(btn, 'bg-danger/10 text-danger hover:bg-danger/15');

const ROLE: Record<string, string> = { creator: 'Creator', advertiser: 'Business' };

/* ---------- the page ---------- */

const subscribeIdentity = (cb: () => void) => {
  window.addEventListener('weft:viewer', cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener('weft:viewer', cb); window.removeEventListener('storage', cb); };
};
let idCache: { raw: string; value: StoredIdentity | null } = { raw: '', value: null };
const readId = () => {
  const v = readIdentity();
  const raw = JSON.stringify(v);
  if (raw !== idCache.raw) idCache = { raw, value: v };
  return idCache.value;
};

export function SettingsPage() {
  const router = useRouter();
  const acc = useAccount();
  const prefs = usePrefs();
  const identity = useSyncExternalStore(subscribeIdentity, readId, () => null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const signedIn = acc.state === 'ready';
  const a = signedIn ? acc.account : null;

  const doSignOut = async () => {
    setBusy('signout');
    await signOut().catch(() => undefined);
    announceAccount();
    router.push('/');
  };
  const doRestart = async () => {
    setBusy('restart');
    try { if (await restartOnboarding()) router.push('/onboarding'); }
    catch (err) { setNote(err instanceof Error ? err.message : 'Could not restart.'); }
    finally { setBusy(null); }
  };
  const doDelete = async () => {
    if (!identity) return;
    if (!window.confirm(`Delete ${identity.name}'s web for good? Your uploaded people and connections are removed and this cannot be undone.`)) return;
    setBusy('delete');
    try {
      await api.deleteMe(identity.uploaderId, identity.deleteToken);
      writeIdentity(null);
      window.dispatchEvent(new Event('weft:viewer'));
      setNote('Your web was deleted.');
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not delete it.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppShell active="settings" title="Settings">
      <div className="mx-auto w-full max-w-[760px] min-[900px]:pt-4">
        <h1 className="text-[32px] font-bold tracking-[-0.035em] sm:text-[40px]">Settings</h1>
        <p className="mt-2 text-[15px] text-muted">Your account, how the app looks, and your data.</p>
        {note && <p role="status" className="mt-4 rounded-full bg-surface-2 px-4 py-2 text-[13px]">{note}</p>}

        <div className="mt-8 flex flex-col gap-4">
          <Section icon={<UserRound size={18} aria-hidden />} title="Account">
            {acc.state === 'loading' ? (
              <Row label="Loading…"><span /></Row>
            ) : signedIn && a ? (
              <>
                <Row label={a.name || 'Your account'} hint={a.email ?? undefined}>
                  {a.role && <span className="rounded-full bg-accent/10 px-3 py-1 text-[12px] font-semibold text-accent">{ROLE[a.role] ?? a.role}</span>}
                </Row>
                <Row label="Try another setup" hint="Clears your role and answers so you can pick creator or business again. Your data is kept.">
                  <button type="button" className={quiet} onClick={doRestart} disabled={!!busy}><RotateCcw size={15} aria-hidden />Restart onboarding</button>
                </Row>
                <Row label="Sign out" hint="You can sign back in any time.">
                  <button type="button" className={danger} onClick={doSignOut} disabled={!!busy}><LogOut size={15} aria-hidden />{busy === 'signout' ? 'Signing out…' : 'Sign out'}</button>
                </Row>
              </>
            ) : acc.state === 'unavailable' ? (
              <Row label="Accounts aren't switched on yet" hint="You can still use everything with the demo."><span /></Row>
            ) : (
              <Row label="You're not signed in" hint="Sign in to save your setup and use it on any device.">
                <ButtonLink href="/login" size="sm" variant="secondary">Sign in</ButtonLink>
                <ButtonLink href="/signup" size="sm">Create account</ButtonLink>
              </Row>
            )}
          </Section>

          <Section icon={<Palette size={18} aria-hidden />} title="Appearance">
            <Row label="Theme" hint="Light, dark, or follow your device.">
              <ThemeToggle />
            </Row>
          </Section>

          <Section icon={<Sparkles size={18} aria-hidden />} title="Momo, your guide" sub="The little monster in the corner that shows you around.">
            <Row label="Colour">
              <div className="flex items-center gap-2">
                {MONSTER_COLORS.map((c) => (
                  <button key={c.id} type="button" onClick={() => savePrefs({ color: c.id })} aria-label={c.label} aria-pressed={prefs.color === c.id} title={c.label}
                    className={cn('size-8 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110', prefs.color === c.id && 'ring-2 ring-text')}
                    style={{ background: c.id === 'page' ? 'conic-gradient(var(--accent), #F06BB4, #FFC83D, #34C77B, var(--accent))' : c.value }} />
                ))}
                <Monster color={colorValue(prefs.color)} size={44} />
              </div>
            </Row>
            <Row label="Show Momo" hint={prefs.hidden ? 'Momo is hidden.' : 'Momo sits in the bottom-right corner.'}>
              <button type="button" role="switch" aria-checked={!prefs.hidden} onClick={() => savePrefs({ hidden: !prefs.hidden })}
                className={cn('relative h-7 w-12 rounded-full transition-colors', prefs.hidden ? 'bg-surface-3' : 'bg-accent')}>
                <span className={cn('absolute top-1 size-5 rounded-full bg-white shadow transition-[left]', prefs.hidden ? 'left-1' : 'left-6')} />
              </button>
            </Row>
            <Row label="Tour" hint="Momo walks you through the sidebar again.">
              <button type="button" className={quiet} disabled={prefs.hidden} onClick={() => window.dispatchEvent(new Event('weft:buddy-tour'))}>
                <RotateCcw size={15} aria-hidden />Replay the tour
              </button>
            </Row>
          </Section>

          <Section icon={<Plug size={18} aria-hidden />} title="Connected accounts" sub="Prove a channel is yours so its videos count as yours.">
            <Row label="YouTube" hint={signedIn ? 'Read-only. We only read your channel name and video stats.' : 'Sign in first to connect a channel.'}>
              {signedIn ? <ConnectYoutube /> : <ButtonLink href="/login" size="sm" variant="secondary">Sign in</ButtonLink>}
            </Row>
            <Row label="TikTok and Instagram" hint="Coming soon."><span className="text-[12px] font-medium text-faint">Soon</span></Row>
          </Section>

          <Section icon={<Database size={18} aria-hidden />} title="Your data">
            {identity ? (
              <>
                <Row label={`Your web: ${identity.name}`} hint="Built from the LinkedIn and Instagram files you added.">
                  <Link href="/upload" className={quiet}>Add more data</Link>
                </Row>
                {identity.deleteToken && (
                  <Row label="Delete my web" hint="Removes your uploaded people and connections for good.">
                    <button type="button" className={danger} onClick={doDelete} disabled={!!busy}><Trash2 size={15} aria-hidden />{busy === 'delete' ? 'Deleting…' : 'Delete'}</button>
                  </Row>
                )}
              </>
            ) : (
              <Row label="No web on this device yet" hint="Add your LinkedIn or Instagram files to build it.">
                <ButtonLink href="/upload" size="sm">Add your data</ButtonLink>
              </Row>
            )}
          </Section>
        </div>
      </div>
    </AppShell>
  );
}
