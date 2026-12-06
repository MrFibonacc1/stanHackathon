'use client';

import { ArrowUp, EyeOff, RotateCcw, Shirt, Sparkles, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '@/components/ui/cn';
import { MONSTER_COLORS, Monster } from './Monster';
import { BRAND_APP, CREATOR_APP, pageTourFor, type Tour } from './tours';
import { answer, type BuddyAction, type BuddyAnswer } from './ask';
import { applyChoice } from '@/components/theme/theme-store';
import { useMyMonster } from './look';
import { useRememberedViewer } from '@/components/shell/viewerMemory';
import { useStoredIdentity } from '@/components/invites/shared';
import Link from 'next/link';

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
  // Only a visible one: pages Next keeps in the background stay in the page, hidden.
  return [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]:not([data-momo])')].some((el) => el.getClientRects().length > 0);
}
function subscribeModal(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-modal', 'open'] });
  return () => mo.disconnect();
}

/* ---------- the tour: Momo points at each part of the sidebar ---------- */

/** The first visible element for a selector (sidebar link, page section...). */
function findTarget(sel: string): DOMRect | null {
  let els: NodeListOf<HTMLElement>;
  try { els = document.querySelectorAll<HTMLElement>(sel); } catch { return null; }
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && el.offsetParent !== null) return r;
  }
  return null;
}
function firstEl(sel: string): HTMLElement | null {
  try {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) if (el.offsetParent !== null) return el;
  } catch { /* bad selector */ }
  return null;
}
/** Keep sidebar steps (on phones they say "open the menu"); drop page steps whose element is not there. */
function prepare(t: Tour): Tour {
  return { ...t, steps: t.steps.filter((st) => st.nav || !!firstEl(st.sel)) };
}

type Phase = 'rest' | 'menu' | 'hello' | 'tour';

/** Bubble with a little tail; `side` is where Momo is. */
function Bubble({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
  return (
    <div role="dialog" aria-live="polite" className={cn(compact ? 'w-[244px] rounded-[18px] p-3' : 'w-[280px] rounded-[22px] p-4', 'bg-white text-[#2B2B3A] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.35)] ring-1 ring-black/5 dark:bg-[#23232b] dark:text-white dark:ring-white/10')}>
      {children}
    </div>
  );
}

/**
 * Momo lives in the bottom-right corner, peeking over the edge. On a first visit Momo says hi and
 * offers a tour of the sidebar. Click Momo any time for the tour again, a new colour, or to hide.
 */
const SIZE = 64;
type Spot = { side: 'left' | 'right' | 'top' | 'bottom'; along: number };
/** The nearest screen edge to a spot (distance from the bottom-right), and how far along it. */
function toSpot(right: number, bottom: number): Spot {
  const d = { left: window.innerWidth - right - SIZE, right, top: window.innerHeight - bottom - SIZE, bottom };
  const side = (Object.keys(d) as Spot['side'][]).reduce((m, k) => (d[k] < d[m] ? k : m), 'right');
  return { side, along: side === 'left' || side === 'right' ? bottom : right };
}

export function Buddy() {
  const prefs = usePrefs();
  const [phase, setPhase] = useState<Phase>('rest');
  const [step, setStep] = useState(0);
  const [tour, setTour] = useState<Tour | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);
  const [hover, setHover] = useState(false);
  const self = useRef<HTMLButtonElement>(null);
  const pathname = usePathname() ?? '';
  // Creators get their own monster (look from personality, strength from trust). Brands keep the plain one.
  const remembered = useRememberedViewer();
  const stored = useStoredIdentity();
  const meId = pathname.startsWith('/brand') ? null : (remembered ?? stored?.uploaderId ?? null);
  const me = useMyMonster(meId);
  const color = meId ? me.look.color : colorValue(prefs.color);
  const onExplorer = pathname.startsWith('/explore');
  const appTour = pathname.startsWith('/brand') ? BRAND_APP : CREATOR_APP;
  const pageTour = pageTourFor(pathname);
  const start = useCallback((t: Tour) => {
    const ready = prepare(t);
    if (!ready.steps.length) return;
    setTour(ready); setStep(0); setPhase('tour');
  }, []);
  const modalOpen = useSyncExternalStore(subscribeModal, readModal, () => false);

  // "Ask me anything": an answer plus things Momo can do for you.
  const router = useRouter();
  const [ask, setAsk] = useState('');
  const [reply, setReply] = useState<BuddyAnswer | null>(null);
  const run = useCallback((first: BuddyAction, all: BuddyAction[] = [], text = '') => {
    let a = first;
    if (a.type === 'point' && !firstEl(a.sel)) a = all.find((x) => x.type === 'go') ?? a;
    const viewer = new URLSearchParams(window.location.search).get('viewer');
    const keep = (href: string) => {
      if (!viewer) return href;
      const [path, hash] = href.split('#');
      return `${path}${path.includes('?') ? '&' : '?'}viewer=${encodeURIComponent(viewer)}${hash ? `#${hash}` : ''}`;
    };
    if (a.type === 'go') { setPhase('rest'); router.push(keep(a.href)); }
    else if (a.type === 'ask') { setPhase('rest'); router.push(keep(`/ask?q=${encodeURIComponent(a.q)}`)); }
    else if (a.type === 'theme') { applyChoice(a.theme); }
    else if (a.type === 'tour') { const t = a.which === 'page' ? pageTour : appTour; if (t) start(t); }
    else if (a.type === 'point') {
      const t = prepare({ id: 'point', name: 'here', steps: [{ sel: a.sel, title: a.label === 'Show me' ? 'Right here' : a.label, text }] });
      if (t.steps.length) { setTour(t); setStep(0); setPhase('tour'); }
    }
  }, [router, pageTour, appTour, start]);
  const submitAsk = (e: React.FormEvent) => {
    e.preventDefault();
    const q = ask.trim();
    if (q.length < 2) return;
    const r = answer(q, pathname.startsWith('/brand'));
    setReply(r);
    setAsk('');
    if (r.doNow) run(r.actions[0], r.actions, r.reply);
  };

  // Settings can replay the tour.
  useEffect(() => {
    const go = () => start(appTour);
    window.addEventListener('weft:buddy-tour', go);
    return () => window.removeEventListener('weft:buddy-tour', go);
  }, [start, appTour]);
  // A new page ends any tour of the old one.
  const [tourPath, setTourPath] = useState(pathname);
  if (tourPath !== pathname) { setTourPath(pathname); setPhase('rest'); setTour(null); setStep(0); }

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
  const cur = phase === 'tour' && tour ? tour.steps[step] : null;
  const measure = useCallback(() => setRect(cur ? findTarget(cur.sel) : null), [cur]);
  // Page steps scroll their element into view first.
  useEffect(() => {
    if (!cur || cur.nav) return;
    firstEl(cur.sel)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = window.setTimeout(measure, 450);
    return () => window.clearTimeout(t);
  }, [cur, measure]);
  useEffect(() => {
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [measure]);

  const endTour = () => { setPhase('rest'); setStep(0); setTour(null); if (!prefs.toured) savePrefs({ toured: true }); };
  const total = tour?.steps.length ?? 0;
  const next = () => (step < total - 1 ? setStep(step + 1) : endTour());

  // Momo can be dragged anywhere. On release it tucks into the nearest screen edge, half hidden,
  // and slides out on hover or when talking. The edge and the spot along it are remembered.
  const [spot, setSpot] = useState<Spot | null>(null);
  const [free, setFree] = useState<{ right: number; bottom: number } | null>(null);
  useEffect(() => {
    let saved: (Partial<Spot> & { right?: number; bottom?: number }) | null = null;
    try { const raw = localStorage.getItem('weft.buddy.pos'); saved = raw ? JSON.parse(raw) : null; } catch { /* blocked */ }
    let next: Spot | null = null;
    if (saved && saved.side && typeof saved.along === 'number') next = { side: saved.side, along: saved.along };
    else if (saved && typeof saved.right === 'number' && typeof saved.bottom === 'number') next = toSpot(saved.right, saved.bottom);
    if (next) { const n = next; void Promise.resolve().then(() => setSpot(n)); }
  }, []);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (phase === 'tour') return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.moved = true;
    const right = Math.min(Math.max(4, window.innerWidth - e.clientX - SIZE / 2), window.innerWidth - SIZE - 4);
    const bottom = Math.min(Math.max(4, window.innerHeight - e.clientY - SIZE / 2), window.innerHeight - SIZE - 4);
    setFree({ right, bottom });
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved && free) {
      const s2 = toSpot(free.right, free.bottom);
      setSpot(s2);
      setFree(null);
      try { localStorage.setItem('weft.buddy.pos', JSON.stringify(s2)); } catch { /* blocked */ }
    }
  };
  const justDragged = useRef(false);

  // A click anywhere outside Momo closes the menu or the hello bubble (tours keep going until Done or Esc).
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase !== 'menu' && phase !== 'hello') return;
    const down = (e: PointerEvent) => {
      if (wrap.current?.contains(e.target as Node)) return;
      setPhase('rest');
      if (!readPrefs().toured) savePrefs({ toured: true });
    };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [phase]);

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

  const touring = phase === 'tour' && !!cur;
  const t = cur;
  // Sidebar items: Momo stands just right of them. Page sections: Momo stays in the corner and points from there.
  const beside = touring && rect && rect.right < 360;
  const at = beside && rect ? { left: rect.right + 14, top: Math.max(8, Math.min(window.innerHeight - 220, rect.top + rect.height / 2 - 58)) } : null;
  const hl = rect ? { left: rect.left - 4, top: Math.max(4, rect.top - 4), width: rect.width + 8, height: Math.min(rect.height + 8, window.innerHeight - Math.max(4, rect.top - 4) - 4) } : null;
  const out = phase !== 'rest' || hover || !!free;
  const sp: Spot = spot ?? { side: 'bottom', along: 18 };
  const vw = typeof window === 'undefined' ? 1200 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const along = Math.max(4, Math.min(sp.along, (sp.side === 'left' || sp.side === 'right' ? vh : vw) - SIZE - 4));
  const edge = out ? 8 : -SIZE / 2;
  const place: React.CSSProperties = free ? { right: free.right, bottom: free.bottom }
    : sp.side === 'left' ? { left: edge, bottom: along }
    : sp.side === 'right' ? { right: edge, bottom: along }
    : sp.side === 'top' ? { top: edge, right: along }
    : { bottom: edge, right: along };
  // Where Momo sits, as distance from the bottom-right, to open the bubble on the side with room.
  const box = free ?? {
    right: sp.side === 'left' ? vw - SIZE : sp.side === 'right' ? 0 : along,
    bottom: sp.side === 'top' ? vh - SIZE : sp.side === 'bottom' ? 0 : along,
  };
  // Tucked away, Momo leans in from its edge so the face peeks out.
  const tilt = out ? 0 : sp.side === 'left' ? 90 : sp.side === 'right' ? -90 : sp.side === 'top' ? 180 : 0;

  return (
    <>
      {touring && hl && (
        <div aria-hidden className="pointer-events-none fixed z-[59] rounded-[14px] transition-all duration-500 ease-out"
          style={{ ...hl, boxShadow: `0 0 0 3px ${color}, 0 0 28px 4px color-mix(in oklab, ${color} 45%, transparent)` }} />
      )}

      <div
        ref={wrap}
        className={cn('fixed z-[60] transition-[left,top,right,bottom,transform] duration-500 ease-[cubic-bezier(.2,.9,.25,1.2)]', free && 'transition-none', onExplorer && phase !== 'tour' && 'max-[899px]:hidden')}
        style={at ? { left: at.left, top: at.top } : place}
      >
        <div className="relative">
          {/* speech */}
          {phase !== 'rest' && (
            <div className={cn('absolute', at ? 'left-[76px] top-0'
              : box.bottom > vh / 2 ? 'top-[72px]' : 'bottom-[72px]',
              !at && (box.right > vw / 2 ? 'left-0' : 'right-0'), 'animate-rise')}>
              {phase === 'hello' && (
                <Bubble>
                  <p className="text-[16px] font-bold">Hi! I&apos;m Momo 👋</p>
                  <p className="mt-1 text-[14px] leading-[1.5] opacity-80">I live here and know where everything is. Want a quick tour?</p>
                  <div className="mt-3 flex flex-col gap-2">
                    <button type="button" onClick={() => start(appTour)} className="h-9 rounded-full text-[14px] font-semibold text-white" style={{ background: color }}>Show me around</button>
                    {pageTour && <button type="button" onClick={() => start(pageTour)} className="h-9 rounded-full bg-black/5 text-[14px] font-medium hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15">Just explain this page</button>}
                    <button type="button" onClick={endTour} className="h-8 rounded-full px-3 text-[13px] font-medium opacity-70 hover:opacity-100">Later</button>
                  </div>
                </Bubble>
              )}
              {touring && (
                <Bubble>
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.1em] opacity-60">{tour?.name} · {step + 1} of {total}</p>
                    <button type="button" onClick={endTour} aria-label="End the tour" className="grid size-7 place-items-center rounded-full opacity-60 hover:opacity-100"><X size={15} /></button>
                  </div>
                  <p className="mt-1 text-[16px] font-bold">{t?.title}</p>
                  <p className="mt-1 text-[14px] leading-[1.5] opacity-80">{t?.text}</p>
                  {!rect && t?.nav && <p className="mt-2 text-[12px] opacity-60">Open the menu to find it.</p>}
                  <div className="mt-3 flex items-center gap-2">
                    {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="h-9 rounded-full px-3 text-[14px] font-medium opacity-70 hover:opacity-100">Back</button>}
                    <button type="button" onClick={next} className="ml-auto h-9 rounded-full px-5 text-[14px] font-semibold text-white" style={{ background: color }}>
                      {step < total - 1 ? 'Next' : 'Done!'}
                    </button>
                  </div>
                </Bubble>
              )}
              {phase === 'menu' && (
                <Bubble compact>
                  <div className="flex items-center justify-between">
                    <p className="text-[14px] font-bold">Need a hand?</p>
                    <button type="button" onClick={() => setPhase('rest')} aria-label="Close" className="grid size-6 place-items-center rounded-full opacity-60 hover:opacity-100"><X size={14} /></button>
                  </div>
                  <form onSubmit={submitAsk} className="mt-2 flex h-9 items-center gap-1 rounded-full bg-black/5 pl-3 pr-1 dark:bg-white/10">
                    <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Ask me anything…" aria-label="Ask Momo" maxLength={300} autoFocus
                      className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:opacity-60" />
                    <button type="submit" aria-label="Ask" disabled={ask.trim().length < 2} className="grid size-7 shrink-0 place-items-center rounded-full text-white disabled:opacity-40" style={{ background: color }}><ArrowUp size={14} /></button>
                  </form>
                  {reply && (
                    <div className="mt-2 rounded-[12px] bg-black/[0.04] p-2.5 dark:bg-white/[0.06]">
                      <p className="text-[13px] leading-[1.4]">{reply.reply}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {reply.actions.map((a) => (
                          <button key={a.label + a.type} type="button" onClick={() => run(a, reply.actions, reply.reply)} className="h-7 rounded-full px-2.5 text-[12px] font-semibold text-white" style={{ background: color }}>{a.label}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="mt-2 flex flex-col">
                    {pageTour && (
                      <button type="button" onClick={() => start(pageTour)} className="flex h-8 items-center gap-2 rounded-[10px] px-2 text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/10">
                        <Sparkles size={14} aria-hidden style={{ color }} />Explain this page
                      </button>
                    )}
                    <button type="button" onClick={() => start(appTour)} className="flex h-8 items-center gap-2 rounded-[10px] px-2 text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/10">
                      <RotateCcw size={14} aria-hidden className="opacity-60" />Tour the app
                    </button>
                    {meId && (
                      <Link href="/monster" onClick={() => setPhase('rest')} className="flex h-8 items-center gap-2 rounded-[10px] px-2 text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/10">
                        <Shirt size={14} aria-hidden className="opacity-60" />Dress me up<span className="ml-auto text-[11px] opacity-55">Lv {me.level.level}</span>
                      </Link>
                    )}
                    <button type="button" onClick={() => { savePrefs({ hidden: true }); setPhase('rest'); }} className="flex h-8 items-center gap-2 rounded-[10px] px-2 text-[13px] opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10">
                      <EyeOff size={14} aria-hidden />Hide Momo
                    </button>
                  </div>
                </Bubble>
              )}
            </div>
          )}

          <button
            ref={self}
            type="button"
            aria-label={phase === 'menu' ? 'Close Momo' : 'Momo, your guide'}
            onClick={() => {
              if (justDragged.current) { justDragged.current = false; return; }
              setPhase((p) => (p === 'menu' ? 'rest' : p === 'rest' ? 'menu' : p));
            }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={() => { if (drag.current?.moved) justDragged.current = true; onUp(); }}
            title="Drag me to any edge"
            style={{ touchAction: 'none' }}
            onPointerEnter={() => setHover(true)}
            onPointerLeave={() => setHover(false)}
            className="block animate-[momo-bob_3.2s_ease-in-out_infinite] cursor-pointer drop-shadow-[0_10px_18px_rgba(0,0,0,0.25)] transition-transform duration-200 hover:scale-105 motion-reduce:animate-none"
          >
            <span className="block transition-transform duration-500" style={{ transform: `rotate(${tilt}deg)` }}>
              <Monster color={meId ? undefined : color} me={meId ? me.look : undefined} level={meId ? me.level.level : 0} size={SIZE} look={look} blink={blink} wave={phase === 'hello' || (touring && step === total - 1)} />
            </span>
          </button>
        </div>
      </div>
    </>
  );
}
