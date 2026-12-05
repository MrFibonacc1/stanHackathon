import type { ComponentProps } from "react";
import { cn } from "./cn";

/**
 * Surface container. `glass` is only for panels floating over the 3D canvas
 * (explorer, landing nav); everything else stays opaque.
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
