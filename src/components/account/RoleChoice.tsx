'use client';

import { ArrowRight } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AccountRoleChoice } from '@/lib/api-client';
import { cn } from '@/components/ui/cn';
import { AccountsUnavailable, ErrorLine, Loading } from './OnboardingShell';
import { TONES, type Tone } from './scenes';
import { accountApi, useAccount } from './useAccount';

type Photo = { src: string; alt: string; by: string; page: string };
type Choice = { id: AccountRoleChoice | 'explore'; tag: string; title: string; body: string; cta: string; photo: Photo; tone: Tone };

/** Street-art photos from Unsplash (free licence), served from Unsplash's image CDN as they ask. */
const img = (id: string) => `https://images.unsplash.com/${id}?w=560&h=1120&fit=crop&auto=format&q=80`;

const CHOICES: Choice[] = [
  { id: 'creator', tag: 'Make stuff', title: "I'm a creator", body: 'Meet collaborators one friend away and join paid brand campaigns.', cta: 'Start creating', photo: { src: img('photo-1780415472356-798e9f585fe9'), alt: 'A bright street-art mural of a woman’s face', by: 'Rafael Garcin', page: 'https://unsplash.com/photos/v06fHkkM-9o' }, tone: 'rose' },
  { id: 'explore', tag: 'Look around', title: 'Just exploring', body: 'Look around a demo first. No account needed.', cta: 'Take a look', photo: { src: img('photo-1521505693070-d2b9c69132ad'), alt: 'A doorway covered in pink and blue graffiti', by: 'Janelle Hewines', page: 'https://unsplash.com/photos/ta5jUQYLLNY' }, tone: 'sky' },
  { id: 'advertiser', tag: 'Grow a brand', title: "I'm a business", body: 'Tell us about your business and fund campaigns creators love.', cta: 'Find creators', photo: { src: img('photo-1588534876452-40665fb90ad5'), alt: 'A shop wall painted with a big “Welcome to the world” graffiti tag', by: 'Marco Saponaro', page: 'https://unsplash.com/photos/HknUjV73gPQ' }, tone: 'peach' },
];

function SplitCard({ c, busy, onPick }: { c: Choice; busy: boolean; onPick: () => void }) {
  const t = TONES[c.tone];
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={busy}
      style={{ '--tone-bg': t.bg, '--tone-btn': t.btn, '--tone-ink': t.ink, '--tone-deep': t.deep } as CSSProperties}
      className="group flex h-[560px] w-[260px] shrink-0 flex-col overflow-hidden rounded-[30px] bg-white text-left shadow-[0_18px_40px_-22px_rgba(120,80,0,0.45)] ring-4 ring-transparent transition-[box-shadow] duration-300 ease-out hover:ring-[var(--tone-deep)] hover:shadow-[0_0_24px_2px_color-mix(in_oklab,var(--tone-deep)_30%,transparent)] disabled:opacity-70"
    >
      {/* top half: the picture */}
      <span className="block py-3 text-center text-[12px] font-medium text-[#1f1f2b]">{c.tag}</span>
      <span className="relative mx-3 block h-[46%] shrink-0 overflow-hidden rounded-[22px]">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote CDN photo, sized by its URL */}
        <img src={c.photo.src} alt={c.photo.alt} loading="eager" className="h-full w-full object-cover transition-[filter] duration-300 group-hover:brightness-105 group-hover:saturate-[1.1]" />
      </span>
      {/* bottom half: the words */}
      <span className="flex flex-1 flex-col items-center px-6 pb-7 pt-7 text-center">
        <span className="text-[22px] font-bold leading-[1.15] tracking-[-0.03em] text-[#1f1f2b]">{c.title}</span>
        <span className="mt-2.5 text-[14px] leading-[1.5] text-[#6b6b78]">{c.body}</span>
        <span className="mt-auto inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-btn)] px-7 text-[14px] font-semibold text-[var(--tone-ink)] transition-colors duration-200 group-hover:bg-[var(--tone-deep)] group-hover:text-white">
          {c.cta}<ArrowRight size={15} strokeWidth={2.25} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </span>
    </button>
  );
}

/** The whole card is the photo; words sit on a dark fade at the bottom. */
function PhotoCard({ c, busy, onPick }: { c: Choice; busy: boolean; onPick: () => void }) {
  const t = TONES[c.tone];
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={busy}
      style={{ '--tone-deep': t.deep } as CSSProperties}
      className="group relative isolate flex h-[560px] w-[270px] shrink-0 flex-col justify-end overflow-hidden rounded-[30px] text-left shadow-[0_22px_44px_-22px_rgba(80,50,0,0.6)] ring-4 ring-white transition-[box-shadow] duration-300 ease-out hover:ring-[var(--tone-deep)] hover:shadow-[0_0_28px_2px_color-mix(in_oklab,var(--tone-deep)_35%,transparent)] focus-visible:outline-none focus-visible:ring-[var(--tone-deep)] focus-visible:shadow-[0_0_28px_2px_color-mix(in_oklab,var(--tone-deep)_35%,transparent)] disabled:opacity-70"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- remote CDN photo, sized by its URL */}
      <img src={c.photo.src} alt={c.photo.alt} loading="eager" className="absolute inset-0 -z-10 h-full w-full object-cover transition-[filter] duration-300 group-hover:brightness-105 group-hover:saturate-[1.1]" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,0,0,0.25)_0%,transparent_22%,transparent_42%,rgba(10,8,20,0.88)_78%)]" />
      <span className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-white/90 px-3.5 py-1 text-[12px] font-semibold text-[#1f1f2b] shadow-sm backdrop-blur">{c.tag}</span>
      <span className="flex flex-col items-center px-6 pb-7 text-center">
        <span className="text-[28px] font-extrabold leading-[1.05] tracking-[-0.035em] text-white [text-shadow:0_2px_16px_rgba(0,0,0,0.45)]">{c.title}</span>
        <span className="mt-2.5 text-[14px] leading-[1.5] text-white/85">{c.body}</span>
        <span className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[14px] font-semibold text-[#1f1f2b] transition-colors duration-200 group-hover:bg-[var(--tone-deep)] group-hover:text-white">
          {c.cta}<ArrowRight size={15} strokeWidth={2.25} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </span>
    </button>
  );
}

type Format = 'photo' | 'split';

/** The page colour while each card is hovered: a soft version of the card's own colour. */
const HOVER_BG: Record<Choice['id'], string> = { creator: '#FFC9DE', explore: '#C6E4FF', advertiser: '#FFD2B3' };
const setPageTint = (c: string | null) => {
  if (c) document.documentElement.style.setProperty('--onb-bg', c);
  else document.documentElement.style.removeProperty('--onb-bg');
};

/** /onboarding: three cards. Creators and businesses start their setup; explorers go to the demo web. */
export function RoleChoice() {
  const router = useRouter();
  const acc = useAccount();
  const pre = useSearchParams().get('role');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const auto = useRef(false);
  const [format, setFormat] = useState<Format>('photo');
  useEffect(() => () => setPageTint(null), []);

  const choose = async (role: AccountRoleChoice) => {
    setBusy(true);
    setError(null);
    try {
      const a = await accountApi.setAccountRole(role);
      acc.set(a);
      router.replace(role === 'creator' ? '/onboarding/creator' : '/onboarding/brand');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that.');
      setBusy(false);
    }
  };

  // Role already chosen (or picked on the landing page): skip this screen.
  useEffect(() => {
    if (acc.state !== 'ready' || auto.current) return;
    const a = acc.account;
    if (a.onboarded || a.role) { auto.current = true; router.replace(a.next === '/onboarding' ? (a.role === 'creator' ? '/onboarding/creator' : '/onboarding/brand') : a.next); return; }
    if (pre === 'creator' || pre === 'advertiser') { auto.current = true; const r = pre; void Promise.resolve().then(() => choose(r)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acc.state]);

  if (acc.state === 'loading') return <Loading />;
  if (acc.state === 'unavailable') return <AccountsUnavailable />;

  const signedIn = acc.state === 'ready';
  const pick = (c: Choice) => {
    if (c.id === 'explore') { router.push('/explore?demo=1'); return; }
    if (!signedIn) { router.push(`/signup?role=${c.id}`); return; }
    void choose(c.id);
  };
  const first = signedIn ? acc.account.name?.split(/\s+/)[0] : null;

  return (
    <div className="w-full max-w-[1040px]">
      <h1 className="sr-only">{first ? `Hi ${first}! What brings you here?` : 'What brings you here?'}</h1>
      <div className="flex flex-wrap justify-center gap-6" onPointerLeave={() => setPageTint(null)}>
        {CHOICES.map((c) => (<div key={c.id} onPointerEnter={() => setPageTint(HOVER_BG[c.id])} onFocus={() => setPageTint(HOVER_BG[c.id])} onBlur={() => setPageTint(null)}>{format === 'photo' ? <PhotoCard c={c} busy={busy} onPick={() => pick(c)} /> : <SplitCard c={c} busy={busy} onPick={() => pick(c)} />}</div>))}
      </div>
      <div className="mt-8 flex justify-center">
        <div role="group" aria-label="Card style" className="flex rounded-full bg-white/70 p-1 backdrop-blur">
          {(['photo', 'split'] as Format[]).map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}
              className={cn('h-8 rounded-full px-4 text-[12px] font-semibold transition-colors', format === f ? 'bg-[#1f1f2b] text-white' : 'text-[#1f1f2b]/70 hover:text-[#1f1f2b]')}>
              {f === 'photo' ? 'Full photo' : 'Photo + text'}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-4 text-center text-[12px] text-[#1f1f2b]/55">
        Photos on <a href="https://unsplash.com" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">Unsplash</a> by{' '}
        {CHOICES.map((c, i) => (
          <span key={c.id}>{i > 0 && (i === CHOICES.length - 1 ? ' and ' : ', ')}<a href={c.photo.page} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{c.photo.by}</a></span>
        ))}
      </p>
      {(error || acc.state === 'error') && (
        <div className={cn('mx-auto mt-6 max-w-[520px] rounded-full bg-white px-4 py-2')}><ErrorLine>{error ?? (acc.state === 'error' ? acc.message : '')}</ErrorLine></div>
      )}
    </div>
  );
}
