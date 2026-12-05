"use client";

import {
  Compass,
  Gift,
  Handshake,
  House,
  Megaphone,
  MessageCircle,
  PanelLeft,
  Route,
  Send,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
  Users,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { InviteButton, InviteCard } from "./InviteCard";
import { ViewerSwitcher } from "./ViewerSwitcher";
import { useRememberedViewer } from "./viewerMemory";
import { SidebarAccount, SignOutItem } from "@/components/account/AccountMenu";
import { WeftMark, Wordmark } from "./Wordmark";
import { NotificationBell } from "@/components/home/NotificationBell";

export type ShellActive = "web" | "ask" | "matches" | "intros" | "roadmap" | "campaigns" | "viral" | "upload" | "rewards" | "niche" | "home" | "settings";

const NAV: { id: ShellActive; href: string; label: string; Icon: LucideIcon; hint?: string }[] = [
  { id: "home", href: "/home", label: "Home", Icon: House },
  { id: "web", href: "/explore", label: "Your web", Icon: Waypoints },
  { id: "ask", href: "/ask", label: "Ask Stan", Icon: Sparkles },
  { id: "matches", href: "/matches", label: "People to meet", Icon: Users },
  { id: "intros", href: "/intros", label: "Intros", Icon: Handshake },
  { id: "roadmap", href: "/roadmap", label: "Roadmap", Icon: Route },
  { id: "campaigns", href: "/campaigns", label: "Campaigns", Icon: Megaphone },
  { id: "viral", href: "/viral", label: "Trending", Icon: TrendingUp },
  { id: "web", href: "/explore?mode=outreach", label: "Outreach", Icon: Send },
  { id: "niche", href: "/niche", label: "Your niche", Icon: Target, hint: "What your content is about, read from your posts" },
];

const VIEWS: { mode: string; label: string; Icon: LucideIcon; href?: string; id?: ShellActive; hint?: string }[] = [
  { mode: "gaps", label: "Gaps", Icon: Compass, hint: "Where your network is thin, and who can bridge you there" },
  { mode: "coach", label: "Coach", Icon: MessageCircle, hint: "Ask Stan for advice while you look at your web" },
];

/** Settings opens a small menu: Settings, Rewards and Add your data. */
function SettingsMenu({ active, rail, href, onNavigate }: { active?: ShellActive; rail: boolean; href: (h: string) => string; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const on = active === "settings" || active === "rewards" || active === "upload";
  const items: { id: ShellActive; href: string; label: string; hint: string; Icon: LucideIcon }[] = [
    { id: "settings", href: "/settings", label: "Settings", hint: "Account, theme, Momo, your data", Icon: Settings },
    { id: "rewards", href: "/rewards", label: "Rewards", hint: "Invite friends and see what you earned", Icon: Gift },
    { id: "upload", href: "/upload", label: "Add your data", hint: "LinkedIn and Instagram files", Icon: Upload },
  ];
  return (
    <div ref={box} className="relative mt-2">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={rail ? "Settings" : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-10 w-full items-center gap-3 rounded-md px-3 text-[14px] transition-colors duration-[160ms]",
          on ? "bg-surface font-medium text-text shadow-sm dark:bg-surface-3" : "text-text/85 hover:bg-surface-2 hover:text-text",
          rail && "rail:justify-center rail:px-0",
        )}
      >
        <Settings size={19} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted" />
        <span className={cn("flex-1 text-left", rail && "rail:sr-only")}>Settings</span>
      </button>
      {open && (
        <div role="menu" className={cn("absolute bottom-12 left-0 z-50 w-[248px] rounded-lg border border-border bg-surface p-1.5 shadow-md", rail && "rail:left-14 rail:bottom-0")}>
          {items.map((it) => (
            <Link
              key={it.id}
              role="menuitem"
              href={href(it.href)}
              onClick={() => { setOpen(false); onNavigate?.(); }}
              aria-current={active === it.id ? "page" : undefined}
              className={cn("flex items-start gap-3 rounded-md px-3 py-2.5 hover:bg-surface-2", active === it.id && "bg-surface-2")}
            >
              <it.Icon size={17} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block text-[14px] font-medium text-text">{it.label}</span>
                <span className="block text-[12px] leading-[16px] text-muted">{it.hint}</span>
              </span>
            </Link>
          ))}
          <div className="my-1 h-px bg-border" />
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-[14px] font-medium">Theme</span>
            <ThemeToggle />
          </div>
          <SignOutItem onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

function NavRow({
  href,
  label,
  Icon,
  active,
  rail,
  meta,
  onNavigate,
  hint,
}: {
  href: string;
  label: string;
  hint?: string;
  Icon: LucideIcon;
  active: boolean;
  rail: boolean;
  meta?: ReactNode;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      data-tour={label}
      aria-current={active ? "page" : undefined}
      title={rail ? (hint ? `${label}: ${hint}` : label) : hint}
      className={cn(
        "group flex h-11 items-center gap-3 rounded-md border px-3 text-[15px] leading-5 transition-[background-color,border-color,color] duration-[160ms]",
        active
          ? "border-border bg-surface font-medium text-text shadow-sm dark:border-transparent dark:bg-surface-3"
          : "border-transparent text-text/85 hover:bg-surface-2 hover:text-text",
        rail && "rail:justify-center rail:px-0",
      )}
    >
      <Icon
        size={20}
        strokeWidth={1.75}
        aria-hidden
        className={cn("shrink-0", active ? "text-text" : "text-muted group-hover:text-text")}
      />
      <span className={cn("min-w-0 flex-1 truncate", rail && "rail:sr-only")}>{label}</span>
      {meta && <span className={cn("num text-[12px] text-faint", rail && "rail:hidden")}>{meta}</span>}
    </Link>
  );
}

/** Adds ?viewer= to an app link so the "view as" persona survives navigation. */
function addViewer(href: string, viewer: string | null | undefined): string {
  return viewer && href !== "/" && href !== "/upload" ? `${href}${href.includes("?") ? "&" : "?"}viewer=${encodeURIComponent(viewer)}` : href;
}

/** Nav that carries ?viewer= along and knows which explorer view is open. Needs search params. */
function NavLinks({
  active,
  rail,
  onNavigate,
  sp,
  pathname,
}: {
  active?: ShellActive;
  rail: boolean;
  onNavigate?: () => void;
  sp: URLSearchParams | null;
  pathname: string | null;
}) {
  const remembered = useRememberedViewer();
  const viewer = sp?.get("viewer") || remembered;
  const mode = pathname === "/explore" ? sp?.get("mode") ?? null : null;
  const withViewer = (href: string) => addViewer(href, viewer);

  return (
    <>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {NAV.map((n) => (
          <NavRow
            key={n.href}
            href={withViewer(n.href)}
            label={n.label}
            hint={n.hint}
            Icon={n.Icon}
            active={
              n.href === "/explore?mode=outreach"
                ? active === "web" && mode === "outreach"
                : active === n.id && !(n.id === "web" && mode && (mode === "outreach" || VIEWS.some((v) => v.mode === mode)))
            }
            rail={rail}
            onNavigate={onNavigate}
          />
        ))}
      </nav>
      <div className="mt-6">
        <p className={cn("label-caps mb-1.5 px-3", rail && "rail:hidden")}>Views</p>
        <div aria-hidden className={cn("mx-3 mb-2 hidden h-px bg-border", rail && "rail:block")} />
        <nav aria-label="Views" className="flex flex-col gap-1">
          {VIEWS.map((v) => (
            <NavRow
              key={v.mode}
              href={withViewer(v.href ?? `/explore?mode=${v.mode}`)}
              label={v.label}
              hint={v.hint}
              Icon={v.Icon}
              active={v.id ? active === v.id : active === "web" && mode === v.mode}
              rail={rail}
              onNavigate={onNavigate}
            />
          ))}
        </nav>
      </div>
    </>
  );
}

/** The only place the nav reads the URL; always rendered inside <Suspense> so the shell never blocks prerendering. */
function NavLinksWithParams(props: { active?: ShellActive; rail: boolean; onNavigate?: () => void }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  return <NavLinks {...props} sp={new URLSearchParams(sp.toString())} pathname={pathname} />;
}

/**
 * Sidebar body, used by the desktop sidebar (`rail` = may collapse to icons) and the phone
 * drawer (`rail` false, always full width).
 */
export function SidebarContent({
  active,
  rail,
  onToggleRail,
  onNavigate,
  headerExtra,
}: {
  active?: ShellActive;
  rail: boolean;
  onToggleRail?: () => void;
  onNavigate?: () => void;
  headerExtra?: ReactNode;
}) {
  // The switcher remembers URL personas too, so this matches ?viewer= on the page.
  const remembered = useRememberedViewer();
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* header: wordmark + collapse */}
      <div className={cn("flex h-16 shrink-0 items-center justify-between gap-2 px-5", rail && "rail:flex-col rail:justify-center rail:gap-0 rail:px-0")}>
        <span className={cn(rail && "rail:hidden")}>
          <Wordmark href="/" />
        </span>
        {rail && (
          <span className="hidden rail:block">
            <Link href="/" aria-label="Stan Campaigns, home" className="grid size-10 place-items-center">
              <WeftMark size={26} />
            </Link>
          </span>
        )}
        {/* desktop only: the phone top bar has its own bell */}
        {rail && <NotificationBell className="ml-auto rail:hidden" />}
        {onToggleRail && (
          <button
            type="button"
            onClick={onToggleRail}
            className={cn(
              "grid size-9 place-items-center rounded-sm text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text",
              rail && "rail:hidden",
            )}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeft size={19} strokeWidth={1.75} aria-hidden />
          </button>
        )}
        {headerExtra}
      </div>

      {/* expand button sits under the mark in the rail */}
      {rail && onToggleRail && (
        <div className="hidden flex-col items-center gap-1 pb-2 rail:flex">
          <NotificationBell />
          <button
            type="button"
            onClick={onToggleRail}
            className="grid size-9 place-items-center rounded-sm text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeft size={19} strokeWidth={1.75} aria-hidden className="-scale-x-100" />
          </button>
        </div>
      )}

      {/* nav */}
      <div className={cn("no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-2", rail && "rail:px-3")}>
        <Suspense fallback={<NavLinks active={active} rail={rail} onNavigate={onNavigate} sp={null} pathname={null} />}>
          <NavLinksWithParams active={active} rail={rail} onNavigate={onNavigate} />
        </Suspense>
        {/* In the scroll area, so on short screens (phones) it never covers the Views links. */}
        <InviteCard className={cn("mt-6", rail && "rail:hidden")} />
      </div>

      {/* footer: theme, account (the rail keeps a compact invite button here) */}
      <div className="shrink-0 px-3 pb-3">
        {rail && (
          <div className="hidden justify-center rail:flex">
            <InviteButton />
          </div>
        )}
        <SettingsMenu active={active} rail={rail} href={(h) => addViewer(h, remembered)} onNavigate={onNavigate} />
        <div className={cn("mt-1", rail && "rail:hidden")}>
          <SidebarAccount />
        </div>
        <div className="mt-2 border-t border-border pt-2">
          <Suspense fallback={<div className="h-12" />}>
            <ViewerSwitcher rail={rail} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
