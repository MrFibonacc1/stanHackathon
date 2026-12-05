import type { ComponentProps, ElementType, ReactNode } from "react";
import { cn } from "./cn";

/**
 * Surface container. `glass` is only for panels floating over the 3D canvas;
 * everything else is an opaque card.
 */
export function Panel({
  glass = false,
  padded = true,
  className,
  ...rest
}: ComponentProps<"div"> & { glass?: boolean; padded?: boolean }) {
  return <div className={cn(glass ? "glass-float" : "panel", padded && "p-4", className)} {...rest} />;
}

export function PanelLabel({ className, ...rest }: ComponentProps<"div">) {
  return <div className={cn("label-caps", className)} {...rest} />;
}

/** Card: --surface, hairline border, radius 16, soft shadow in light. */
export function Card({
  as: Tag = "div",
  padded = true,
  interactive = false,
  className,
  ...rest
}: ComponentProps<"div"> & { as?: ElementType; padded?: boolean; interactive?: boolean }) {
  return (
    <Tag
      className={cn(
        "rounded-lg border border-border bg-surface shadow-sm",
        padded && "p-5",
        interactive && "transition-[background-color,border-color] duration-[160ms] hover:border-border-strong hover:bg-surface-2/60",
        className,
      )}
      {...rest}
    />
  );
}

/** Small muted label above a group (sidebar "Views", card headers). */
export function SectionLabel({
  children,
  action,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  /** Optional right-side element (a count, a link). */
  action?: ReactNode;
  className?: string;
  as?: ElementType;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <Tag className="label-caps">{children}</Tag>
      {action && <div className="text-[12px] text-muted">{action}</div>}
    </div>
  );
}

/** Centered empty or error state with an icon, title, text and actions. */
export function EmptyState({
  icon,
  title,
  children,
  actions,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto flex max-w-[420px] flex-col items-center px-4 py-12 text-center", className)}>
      {icon && (
        <span className="mb-4 grid size-12 place-items-center rounded-lg border border-border bg-surface text-muted shadow-sm [&_svg]:size-[22px]">
          {icon}
        </span>
      )}
      <h3 className="text-[17px] font-semibold leading-6 tracking-[-0.01em] text-text">{title}</h3>
      {children && <div className="mt-1.5 text-[14px] leading-[21px] text-muted">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  );
}
