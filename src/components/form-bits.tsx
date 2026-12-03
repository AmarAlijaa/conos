"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ children, pendingText, variant = "default" }: { children: React.ReactNode; pendingText: string; variant?: "default" | "site" }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={variant === "site" ? "btn-site" : "btn w-full"} disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

export function Field({
  label, name, type = "text", autoComplete, errors, placeholder, required = true, minLength,
}: {
  label: string; name: string; type?: string; autoComplete?: string; errors?: string[]; placeholder?: string; required?: boolean; minLength?: number;
}) {
  const id = `f-${name}`;
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} name={name} type={type} autoComplete={autoComplete} required={required} minLength={minLength} placeholder={placeholder}
        className="input" aria-invalid={errors?.length ? true : undefined} aria-describedby={errors?.length ? `${id}-err` : undefined} />
      {errors?.map((e) => <p key={e} id={`${id}-err`} className="field-error">{e}</p>)}
    </div>
  );
}

export function FormError({ message }: { message?: string }) {
  return message ? <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{message}</p> : null;
}
