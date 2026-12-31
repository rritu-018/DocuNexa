import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        "focus-ring h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-base text-ink transition-colors duration-150 placeholder:text-muted hover:border-ink/25 disabled:cursor-not-allowed disabled:bg-paper-deep/40 disabled:opacity-70 sm:h-10 sm:text-sm",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "focus-ring min-h-24 w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2.5 text-base leading-relaxed text-ink transition-colors duration-150 placeholder:text-muted hover:border-ink/25 disabled:cursor-not-allowed disabled:bg-paper-deep/40 sm:text-sm",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export function Label({
  className,
  children,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("mb-1.5 block text-[14px] font-medium leading-none text-ink-soft", className)}
      {...props}
    >
      {children}
    </label>
  );
}

export function FieldHint({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1.5 text-[13.5px] leading-relaxed text-muted", className)} {...props} />;
}

export function FieldError({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1.5 text-[13.5px] leading-relaxed text-danger", className)} {...props} />;
}
