'use client';

import { Palette, RotateCcw, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '@/components/ui/cn';
import { MONSTER_COLORS, Monster } from './Monster';

/* ---------- saved choices (this browser) ---------- */

const KEY = 'weft.buddy';
type Prefs = { color: string; toured: boolean; hidden: boolean };
const DEFAULTS: Prefs = { color: 'page', toured: false, hidden: false };
const EVENT = 'weft:buddy';
let cache: { raw: string | null; value: Prefs } = { raw: null, value: DEFAULTS };

function readPrefs(): Prefs {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(KEY); } catch { /* blocked */ }
  if (raw !== cache.raw) {
    let value = DEFAULTS;
    try { value = raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Prefs>) } : DEFAULTS; } catch { /* bad json */ }
    cache = { raw, value };
  }
  return cache.value;
}
export function savePrefs(p: Partial<Prefs>) {
  try { window.localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), ...p })); } catch { /* blocked */ }
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb); };
}
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, readPrefs, () => DEFAULTS);
}
export const colorValue = (id: string) => MONSTER_COLORS.find((c) => c.id === id)?.value ?? 'var(--accent)';

/* ---------- stay out of the way of pop-ups ---------- */

/** True while another pop-up (aria-modal dialog) is open. */
function readModal(): boolean {
  return !!document.querySelector('[aria-modal="true"]:not([data-momo])');
}
function subscribeModal(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-modal', 'open'] });
  return () => mo.disconnect();
}

/* ---------- the tour: Momo points at each part of the sidebar ---------- */

const TOUR: { target: string; title: string; text: string }[] = [
  { target: 'Your web', title: 'Your web', text: 'Everyone you know, and everyone they know. Tap a person to see the warmest way to reach them.' },
  { target: 'Ask Stan', title: 'Ask Stan', text: 'Ask anything, like "who can introduce me to a coffee brand?" I search your web for you.' },
  { target: 'People to meet', title: 'People to meet', text: 'People you would click with, ranked for you, with who can introduce you.' },
  { target: 'Campaigns', title: 'Campaigns', text: 'Brand campaigns with estimated earnings. We pair you with a collaborator one friend away, and you get an intro bonus.' },
  { target: 'Trending', title: 'Trending', text: 'Short videos taking off right now in your niche. Great for ideas.' },
  { target: 'Your niche', title: 'Your niche', text: 'What your content is really about, read from your posts.' },
  { target: 'Rewards', title: 'Rewards', text: 'Invite friends and earn rewards when they join.' },
];

/** The visible sidebar link with this label (desktop sidebar or the open phone drawer). */
function findTarget(label: string): DOMRect | null {
  const els = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(label)}"]`);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && el.offsetParent !== null) return r;
  }
  return null;
}

type Phase = 'rest' | 'menu' | 'hello' | 'tour';

/** Bubble with a little tail; `side` is where Momo is. */
function Bubble({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="dialog" aria-live="polite" className={cn('w-[280px] rounded-[22px] bg-white p-4 text-[#2B2B3A] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.35)] ring-1 ring-black/5 dark:bg-[#23232b] dark:text-white dark:ring-white/10', className)}>
      {children}
    </div>
  );
}

/**
 * Momo lives in the bottom-right corner, peeking over the edge. On a first visit Momo says hi and
 * offers a tour of the sidebar. Click Momo any time for the tour again, a new colour, or to hide.
 */
export function Buddy() {
  const prefs = usePrefs();
  const [phase, setPhase] = useState<Phase>('rest');
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);
  const [hover, setHover] = useState(false);
  const self = useRef<HTMLButtonElement>(null);
  const color = colorValue(prefs.color);
  const pathname = usePathname() ?? '';
  const onExplorer = pathname.startsWith('/explore');
  const modalOpen = useSyncExternalStore(subscribeModal, readModal, () => false);

  // Settings can replay the tour.
  useEffect(() => {
    const go = () => { setStep(0); setPhase('tour'); };
    window.addEventListener('weft:buddy-tour', go);
    return () => window.removeEventListener('weft:buddy-tour', go);
  }, []);

  // First visit: say hi after a moment.
  useEffect(() => {
    // Once only, and never over the web explorer, where panels need the corner.
    if (prefs.toured || prefs.hidden || onExplorer) return;
    const t = window.setTimeout(() => {
      setPhase((p) => (p === 'rest' ? 'hello' : p));
      savePrefs({ toured: true });
    }, 1400);
    return () => window.clearTimeout(t);
  }, [prefs.toured, prefs.hidden, onExplorer]);

  // Eyes follow the cursor.
  useEffect(() => {
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = self.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.max(1, Math.hypot(dx, dy));
        setLook({ x: dx / d, y: Math.max(-1, Math.min(1, dy / d)) });
      });
    };
    window.addEventListener('pointermove', move);
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, []);

  // Blink every few seconds.
  useEffect(() => {
    let off = 0;
    const id = window.setInterval(() => {
      setBlink(true);
      off = window.setTimeout(() => setBlink(false), 140);
    }, 3800);
    return () => { window.clearInterval(id); window.clearTimeout(off); };
  }, []);

  // During the tour, follow the current sidebar item (and keep up with resizes and scrolls).
  const measure = useCallback(() => setRect(phase === 'tour' ? findTarget(TOUR[step].target) : null), [phase, step]);
  useEffect(() => {
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [measure]);

  const endTour = () => { setPhase('rest'); setStep(0); if (!prefs.toured) savePrefs({ toured: true }); };
  const startTour = () => { setStep(0); setPhase('tour'); };
  const next = () => (step < TOUR.length - 1 ? setStep(step + 1) : endTour());

  // Escape closes whatever is open.
  useEffect(() => {
    if (phase === 'rest') return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPhase('rest');
      setStep(0);
      if (!readPrefs().toured) savePrefs({ toured: true });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [phase]);

  if (modalOpen && phase !== 'tour') return null;

  if (prefs.hidden) {
    return (
      <button type="button" onClick={() => savePrefs({ hidden: false })} aria-label="Bring Momo back"
        className="fixed bottom-3 right-3 z-[60] grid size-9 place-items-center rounded-full bg-surface-2/80 text-[16px] shadow-sm backdrop-blur hover:scale-105">
        👀
      </button>
    );
  }

  const touring = phase === 'tour';
  const t = TOUR[step];
  // Momo stands just right of the highlighted item; without a target (phones) Momo stays in the corner.
  const at = touring && rect ? { left: rect.right + 14, top: Math.max(8, rect.top + rect.height / 2 - 58) } : null;
  const raised = phase !== 'rest' || hover;

  return (
    <>
      {touring && rect && (
        <div aria-hidden className="pointer-events-none fixed z-[59] rounded-[12px] transition-all duration-500 ease-out"
          style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8, boxShadow: `0 0 0 3px ${color}, 0 0 28px 4px color-mix(in oklab, ${color} 45%, transparent)` }} />
      )}

      <div
        className={cn('fixed z-[60] transition-[left,top,right,bottom,transform] duration-500 ease-[cubic-bezier(.2,.9,.25,1.2)]', onExplorer && phase !== 'tour' && 'max-[899px]:hidden')}
        style={at ? { left: at.left, top: at.top } : { right: 18, bottom: raised ? 10 : -44 }}
      >
        <div className="relative">
          {/* speech */}
          {phase !== 'rest' && (
            <div className={cn('absolute', at ? 'left-[104px] top-0' : 'bottom-[104px] right-0', 'animate-rise')}>
              {phase === 'hello' && (
                <Bubble>
                  <p className="text-[16px] font-bold">Hi! I&apos;m Momo 👋</p>
                  <p className="mt-1 text-[14px] leading-[1.5] opacity-80">I live here and know where everything is. Want a 30-second tour?</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={startTour} className="h-9 flex-1 rounded-full text-[14px] font-semibold text-white" style={{ background: color }}>Show me around</button>
                    <button type="button" onClick={endTour} className="h-9 rounded-full px-3 text-[14px] font-medium opacity-70 hover:opacity-100">Later</button>
                  </div>
                </Bubble>
              )}
              {touring && (
                <Bubble>
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.1em] opacity-60">{step + 1} of {TOUR.length}</p>
                    <button type="button" onClick={endTour} aria-label="End the tour" className="grid size-7 place-items-center rounded-full opacity-60 hover:opacity-100"><X size={15} /></button>
                  </div>
                  <p className="mt-1 text-[16px] font-bold">{t.title}</p>
                  <p className="mt-1 text-[14px] leading-[1.5] opacity-80">{t.text}</p>
                  {!rect && <p className="mt-2 text-[12px] opacity-60">Open the menu to find it.</p>}
                  <div className="mt-3 flex items-center gap-2">
                    {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="h-9 rounded-full px-3 text-[14px] font-medium opacity-70 hover:opacity-100">Back</button>}
                    <button type="button" onClick={next} className="ml-auto h-9 rounded-full px-5 text-[14px] font-semibold text-white" style={{ background: color }}>
                      {step < TOUR.length - 1 ? 'Next' : 'Done!'}
                    </button>
                  </div>
                </Bubble>
              )}
              {phase === 'menu' && (
                <Bubble>
                  <p className="text-[16px] font-bold">Need a hand?</p>
                  <button type="button" onClick={startTour} className="mt-3 flex h-10 w-full items-center gap-2 rounded-full bg-black/5 px-4 text-[14px] font-medium hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15">
                    <RotateCcw size={15} aria-hidden />Show me around again
                  </button>
                  <p className="mb-2 mt-4 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.1em] opacity-60"><Palette size={13} aria-hidden />My colour</p>
                  <div className="flex flex-wrap gap-2">
                    {MONSTER_COLORS.map((c) => (
                      <button key={c.id} type="button" onClick={() => savePrefs({ color: c.id })} aria-label={c.label} aria-pressed={prefs.color === c.id} title={c.label}
                        className={cn('size-8 rounded-full ring-offset-2 ring-offset-white transition-transform hover:scale-110 dark:ring-offset-[#23232b]', prefs.color === c.id && 'ring-2 ring-current')}
                        style={{ background: c.id === 'page' ? 'conic-gradient(var(--accent), #F06BB4, #FFC83D, #34C77B, var(--accent))' : c.value }} />
                    ))}
                  </div>
                  <div className="mt-4 flex justify-between">
                    <button type="button" onClick={() => { savePrefs({ hidden: true }); setPhase('rest'); }} className="text-[13px] font-medium opacity-60 hover:opacity-100">Hide Momo</button>
                    <button type="button" onClick={() => setPhase('rest')} className="text-[13px] font-semibold">Close</button>
                  </div>
                </Bubble>
              )}
            </div>
          )}

          <button
            ref={self}
            type="button"
            aria-label={phase === 'menu' ? 'Close Momo' : 'Momo, your guide'}
            onClick={() => setPhase((p) => (p === 'menu' ? 'rest' : p === 'rest' ? 'menu' : p))}
            onPointerEnter={() => setHover(true)}
            onPointerLeave={() => setHover(false)}
            className="block animate-[momo-bob_3.2s_ease-in-out_infinite] cursor-pointer drop-shadow-[0_10px_18px_rgba(0,0,0,0.25)] transition-transform duration-200 hover:scale-105 motion-reduce:animate-none"
          >
            <Monster color={color} size={96} look={look} blink={blink} wave={phase === 'hello' || (touring && step === TOUR.length - 1)} />
          </button>
        </div>
      </div>
    </>
  );
}
