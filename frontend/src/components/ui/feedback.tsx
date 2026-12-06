import { CircleAlert, CircleCheck, Clock3, Info, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type Tone = "info" | "success" | "warning" | "danger" | "neutral";

const toneIcon: Record<Tone, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  warning: Clock3,
  danger: CircleAlert,
  neutral: Info
};

/**
 * Inline status message. Danger uses role="alert" (interrupts screen readers);
 * other tones use role="status" (polite). Status is conveyed by text + icon, not color alone.
 */
export function Alert({
  tone = "info",
  title,
  children,
  className
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const Icon = toneIcon[tone];
  return (
    <div className={["alert", `tone-${tone}`, className ?? ""].filter(Boolean).join(" ")} role={tone === "danger" ? "alert" : "status"}>
      <Icon className="alert-icon" aria-hidden="true" />
      <div>
        {title ? <p className="alert-title">{title}</p> : null}
        {children ? <div className="alert-body">{children}</div> : null}
      </div>
    </div>
  );
}

export function StatusPill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  const Icon = toneIcon[tone];
  return (
    <span className={`pill tone-${tone}`}>
      <Icon aria-hidden="true" />
      {children}
    </span>
  );
}

export function Skeleton({ width, height = "1rem", className }: { width?: string; height?: string; className?: string }) {
  return <span className={["skeleton", className ?? ""].filter(Boolean).join(" ")} style={{ width, height }} aria-hidden="true" />;
}
