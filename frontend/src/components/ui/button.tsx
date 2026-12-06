import { LoaderCircle } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

type ButtonVariant = "accent" | "primary" | "ghost-light" | "outline" | "danger";

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: "md" | "sm";
  loading?: boolean;
  /** Text announced and shown while loading, e.g. "Memproses…". */
  loadingText?: string;
  icon?: ReactNode;
}

const variantClass: Record<ButtonVariant, string> = {
  accent: "",
  primary: "button-blue",
  "ghost-light": "button-ghost-light",
  outline: "button-outline",
  danger: "button-danger"
};

export function Button({
  variant = "accent",
  size = "md",
  loading = false,
  loadingText,
  icon,
  className,
  disabled,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  const classes = ["button", variantClass[variant], size === "sm" ? "button-small" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      {...props}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-loading={loading || undefined}
    >
      {loading ? <LoaderCircle className="spin" aria-hidden="true" /> : null}
      <span>{loading && loadingText ? loadingText : children}</span>
      {!loading && icon ? icon : null}
    </button>
  );
}
