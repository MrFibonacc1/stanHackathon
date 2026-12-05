"use client";

import {
  Building2,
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
import { Suspense, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { InviteButton, InviteCard } from "./InviteCard";
import { ViewerSwitcher } from "./ViewerSwitcher";
import { useRememberedViewer } from "./viewerMemory";
import { SidebarAccount } from "@/components/account/AccountMenu";
import { WeftMark, Wordmark } from "./Wordmark";
import { NotificationBell } from "@/components/home/NotificationBell";

export type ShellActive = "web" | "ask" | "matches" | "intros" | "roadmap" | "campaigns" | "viral" | "upload" | "rewards" | "niche" | "home" | "settings";

const NAV: { id: ShellActive; href: string; label: string; Icon: LucideIcon }[] = [
  { id: "home", href: "/home", label: "Home", Icon: House },
  { id: "web", href: "/explore", label: "Your web", Icon: Waypoints },
  { id: "ask", href: "/ask", label: "Ask Stan", Icon: Sparkles },
  { id: "matches", href: "/matches", label: "People to meet", Icon: Users },
  { id: "intros", href: "/intros", label: "Intros", Icon: Handshake },
  { id: "roadmap", href: "/roadmap", label: "Roadmap", Icon: Route },
  { id: "campaigns", href: "/campaigns", label: "Campaigns", Icon: Megaphone },
  { id: "viral", href: "/viral", label: "Trending", Icon: TrendingUp },
  { id: "web", href: "/explore?mode=outreach", label: "Outreach", Icon: Send },
  { id: "upload", href: "/upload", label: "Add your data", Icon: Upload },
  { id: "niche", href: "/niche", label: "Your niche", Icon: Target },
];

const VIEWS: { mode: string; label: string; Icon: LucideIcon; href?: string; id?: ShellActive }[] = [
  { mode: "rewards", label: "Rewards", Icon: Gift, href: "/rewards", id: "rewards" },
  { mode: "gaps", label: "Gaps", Icon: Compass },
  { mode: "coach", label: "Coach", Icon: MessageCircle },
  { mode: "brand", label: "For brands", Icon: Building2, href: "/brand" },
];

function NavRow({
  href,
  label,
  Icon,
  active,
  rail,
  meta,
  onNavigate,
}: {
  href: string;
  label: string;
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
      title={rail ? label : undefined}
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
        <Link
          href={addViewer("/settings", remembered)}
          title={rail ? "Settings" : undefined}
          aria-current={active === "settings" ? "page" : undefined}
          className={cn(
            "mt-2 flex h-10 items-center gap-3 rounded-md px-3 text-[14px] transition-colors duration-[160ms]",
            active === "settings" ? "bg-surface font-medium text-text shadow-sm dark:bg-surface-3" : "text-text/85 hover:bg-surface-2 hover:text-text",
            rail && "rail:justify-center rail:px-0",
          )}
        >
          <Settings size={19} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted" />
          <span className={cn(rail && "rail:sr-only")}>Settings</span>
        </Link>
        <div className={cn("mt-1", rail && "rail:hidden")}>
          <SidebarAccount />
        </div>
        <div className={cn("mt-1 flex h-10 items-center justify-between px-2", rail && "rail:mt-1 rail:justify-center rail:px-0")}>
          <span className={cn("text-[13px] text-muted", rail && "rail:hidden")}>Theme</span>
          <ThemeToggle className={cn(rail && "rail:hidden")} />
          {rail && (
            <span className="hidden rail:block">
              <ThemeToggle compact />
            </span>
          )}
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
