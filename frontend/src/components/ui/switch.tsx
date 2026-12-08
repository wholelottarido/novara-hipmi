"use client";

import { useId, type ReactNode } from "react";

/** Accessible on/off switch (button role="switch"), keyboard operable with Space/Enter. */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
}) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <div className="switch-row">
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" aria-hidden="true" />
      </button>
      <div className="switch-text">
        <span id={labelId} className="switch-label">{label}</span>
        {description ? <span id={descriptionId} className="switch-description">{description}</span> : null}
      </div>
    </div>
  );
}
