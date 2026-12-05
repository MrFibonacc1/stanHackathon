import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "./cn";

type InputProps = Omit<ComponentProps<"input">, "className" | "prefix"> & {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  /** Fixed text shown inside the field before the value, e.g. "@". */
  prefix?: string;
  className?: string;
};

/** Shared field chrome: use on any input-like wrapper to match <Input>. */
export const fieldClass =
  "flex items-center h-11 rounded-md border bg-surface px-3 transition-[border-color,box-shadow] duration-[160ms] " +
  "focus-within:border-accent focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_30%,transparent)]";

export function Input({ label, hint, error, prefix, className, id, ...rest }: InputProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const describedBy = error ? `${inputId}-err` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={inputId} className="text-[13px] leading-[18px] font-medium text-text">
        {label}
      </label>
      <div className={cn(fieldClass, error ? "border-danger" : "border-border hover:border-border-strong")}>
        {prefix && <span className="num select-none pr-1 text-faint">{prefix}</span>}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="w-full min-w-0 bg-transparent text-[15px] text-text outline-none focus-visible:outline-none"
          {...rest}
        />
      </div>
      {error ? (
        <p id={`${inputId}-err`} className="text-[13px] leading-[18px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-[13px] leading-[18px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
