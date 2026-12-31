/** Small shared UI building blocks (Calm Academic). Accessible by default: semantic elements, >=44px tap targets. */
import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ok" | "mark" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "btn-grad",
  secondary: "btn-press border border-line bg-surface text-fg hover:bg-surface2",
  danger: "btn-press bg-bad text-white hover:opacity-90",
  ok: "btn-press bg-ok text-white hover:opacity-90",
  mark: "btn-press bg-mark text-white hover:opacity-90",
  ghost: "btn-press text-fg hover:bg-surface2",
};

export function buttonClass(variant: Variant = "primary", extra = "") {
  return `inline-flex min-h-tap items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${extra}`;
}

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

export function LinkButton({ href, variant = "primary", className = "", children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={buttonClass(variant, className)}>
      {children}
    </Link>
  );
}

export function Card({ children, className = "", title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      {title && <h2 className="mb-3 text-base font-semibold tracking-tight text-fg">{title}</h2>}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-[26px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Alert({ kind = "info", children }: { kind?: "info" | "error" | "ok" | "warn"; children: ReactNode }) {
  const style = {
    info: "border-brand/30 bg-brand/5 text-fg",
    error: "border-bad/40 bg-bad/10 text-fg",
    ok: "border-ok/40 bg-ok/10 text-fg",
    warn: "border-gold/40 bg-gold/10 text-fg",
  }[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${style}`}>
      {children}
    </div>
  );
}

const fieldBase = "w-full min-h-tap rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

export function Field({ label, hint, error, id, children }: { label: string; hint?: string; error?: string; id: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-fg">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && (
        <p className="text-xs font-medium text-bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${fieldBase} ${props.className ?? ""}`} />;
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${fieldBase} ${props.className ?? ""}`} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${fieldBase} ${props.className ?? ""}`} />;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "ok" | "bad" | "brand" | "mark" }) {
  const t = {
    neutral: "bg-surface2 text-fg border-line",
    ok: "bg-ok/10 text-ok border-ok/30",
    bad: "bg-bad/10 text-bad border-bad/30",
    brand: "bg-brand/10 text-brand border-brand/30",
    mark: "bg-mark/10 text-mark border-mark/30",
  }[tone];
  return <span className={`inline-block rounded-md border px-2 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}

/** Simple responsive table wrapper: scrolls horizontally on phones instead of breaking the layout. */
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[560px] border-collapse text-left text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_th]:bg-surface2 [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted [&_tbody_tr:hover]:bg-surface2/50">
        {children}
      </table>
    </div>
  );
}
