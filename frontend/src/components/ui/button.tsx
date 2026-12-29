import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "focus-ring inline-flex max-w-full select-none items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:translate-y-px motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-brand font-semibold text-brand-ink shadow-primary hover:bg-brand-hover active:bg-brand active:shadow-none",
        secondary: "border border-raised-line bg-raised text-ink shadow-raised hover:bg-raised-hover active:shadow-none",
        tonal: "bg-accent/15 font-semibold text-accent hover:bg-accent/25",
        ghost: "text-ink-soft hover:bg-paper-deep hover:text-ink",
        outline: "border border-line-strong/70 bg-transparent text-ink-soft hover:border-line-strong hover:bg-surface-muted hover:text-ink",
        danger: "bg-danger-fill text-danger-ink hover:opacity-90",
        "danger-soft": "bg-danger-soft text-danger hover:bg-danger/25",
        "on-photo": "border border-day-ink/50 text-day-ink hover:bg-day-ink/10 active:bg-day-ink/15",
        link: "text-accent underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-9 px-3 text-[14px] sm:h-8 [&_svg]:size-3.5",
        md: "h-10 px-4 [&_svg]:size-4",
        lg: "h-12 px-6 text-[16px] [&_svg]:size-4",
        icon: "size-9 rounded-full [&_svg]:size-4",
        "icon-sm": "size-9 rounded-full sm:size-8 [&_svg]:size-3.5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, children, disabled, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, className }));

    // Slot requires exactly one React element child, so the spinner is only
    // injected for real <button> renders. As-child buttons cannot be disabled
    // by the browser; expose the state through ARIA instead.
    if (asChild) {
      return (
        <Slot
          ref={ref}
          className={classes}
          aria-disabled={disabled || loading || undefined}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    return (
      <button ref={ref} className={classes} disabled={disabled || loading} {...props}>
        {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";

export { buttonVariants };
