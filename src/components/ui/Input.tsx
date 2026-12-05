import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "./cn";

type InputProps = Omit<ComponentProps<"input">, "className"> & {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  /** Fixed text shown inside the field before the value, e.g. "@". */
  prefix?: string;
  className?: string;
};

export function Input({ label, hint, error, prefix, className, id, ...rest }: InputProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const describedBy = error ? `${inputId}-err` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={inputId} className="text-[13px] leading-[18px] font-medium text-text">
        {label}
      </label>
      <div
        className={cn(
          "flex items-center h-11 rounded-[6px] border bg-surface-2 px-3 transition-colors duration-[160ms]",
          "focus-within:outline-2 focus-within:outline-accent focus-within:outline-offset-2",
          error ? "border-danger" : "border-border hover:border-faint",
        )}
      >
        {prefix && <span className="num text-muted pr-1 select-none">{prefix}</span>}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="w-full min-w-0 bg-transparent text-[15px] text-text outline-none"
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
