import { cn } from "./cn";
import { PersonFace, type FacePerson } from "./PersonFace";

/** First letters of the first and last word: "Jordan Avery" -> "JA". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = Array.from(parts[0])[0] ?? "";
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Round initials avatar. `you` gives it the accent ring. */
export function Avatar({
  name,
  size = 32,
  you = false,
  className,
  person,
}: {
  name: string;
  /** When given, shows their monster or personal animal instead of initials. */
  person?: FacePerson;
  size?: number;
  you?: boolean;
  className?: string;
}) {
  if (person) return <PersonFace person={person} size={size} you={you} className={className} />;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 select-none place-items-center rounded-full font-semibold",
        you ? "bg-accent-soft text-accent ring-1 ring-accent/40" : "bg-surface-3 text-text",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }}
    >
      {initials(name)}
    </span>
  );
}
