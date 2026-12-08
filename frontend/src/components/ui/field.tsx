"use client";

import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";

export interface TextFieldProps extends Omit<ComponentProps<"input">, "id"> {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
  /** Marks the field invalid without a message under it (e.g. a form-level login error). */
  invalid?: boolean;
  id?: string;
  /** Optional element rendered inside the input row (e.g. a toggle). */
  trailing?: ReactNode;
}

export function TextField({ label, hint, error, invalid = false, id, trailing, className, ...props }: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={["field", error || invalid ? "field-invalid" : "", className ?? ""].filter(Boolean).join(" ")}>
      <label className="field-label" htmlFor={inputId}>
        {label}
        {props.required ? <span className="field-required" aria-hidden="true"> *</span> : null}
      </label>
      <div className="field-control">
        <input
          {...props}
          id={inputId}
          className="field-input"
          aria-invalid={error || invalid ? true : undefined}
          aria-describedby={describedBy}
        />
        {trailing}
      </div>
      {hint ? <p className="field-hint" id={hintId}>{hint}</p> : null}
      {error ? (
        <p className="field-error" id={errorId}>
          <CircleAlert aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

export function PasswordField(props: Omit<TextFieldProps, "type" | "trailing">) {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const inputId = props.id ?? generatedId;

  return (
    <TextField
      {...props}
      id={inputId}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          className="field-toggle"
          aria-controls={inputId}
          aria-pressed={visible}
          aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
          onClick={() => setVisible((value) => !value)}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      }
    />
  );
}

export interface TextAreaFieldProps extends Omit<ComponentProps<"textarea">, "id"> {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
  id?: string;
}

/** Multi-line variant of TextField with the same label, hint and error wiring. */
export function TextAreaField({ label, hint, error, id, className, ...props }: TextAreaFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={["field", error ? "field-invalid" : "", className ?? ""].filter(Boolean).join(" ")}>
      <label className="field-label" htmlFor={inputId}>
        {label}
        {props.required ? <span className="field-required" aria-hidden="true"> *</span> : null}
      </label>
      <textarea {...props} id={inputId} className="field-input field-textarea" aria-invalid={error ? true : undefined} aria-describedby={describedBy} />
      {hint ? <p className="field-hint" id={hintId}>{hint}</p> : null}
      {error ? (
        <p className="field-error" id={errorId}>
          <CircleAlert aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
