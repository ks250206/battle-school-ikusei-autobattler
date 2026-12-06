import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef } from "react";
import { rankColorClass, statRank } from "../domain/athlete/stats";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" | "lg" }) {
  const v: Record<ButtonVariant, string> = {
    primary: "bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400",
    secondary: "bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-600 disabled:opacity-50",
    ghost: "text-slate-200 hover:bg-slate-800 disabled:opacity-40",
    danger: "bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50",
  };
  const s = { sm: "px-2.5 py-1 text-sm", md: "px-4 py-2", lg: "px-6 py-3 text-lg" }[size];
  return (
    <button
      type="button"
      className={cx("rounded-md font-semibold transition-colors disabled:cursor-not-allowed", v[variant], s, className)}
      {...rest}
    />
  );
}

export function LinkButton({
  href,
  children,
  variant = "secondary",
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: ButtonVariant;
  className?: string;
}) {
  const v: Record<ButtonVariant, string> = {
    primary: "bg-sky-500 text-slate-950 hover:bg-sky-400",
    secondary: "bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-600",
    ghost: "text-slate-200 hover:bg-slate-800",
    danger: "bg-rose-600 text-white hover:bg-rose-500",
  };
  return (
    <a
      href={href}
      className={cx("inline-block rounded-md px-4 py-2 font-semibold transition-colors", v[variant], className)}
    >
      {children}
    </a>
  );
}

export function Card({
  title,
  children,
  className,
  actions,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) {
  return (
    <section
      className={cx("rounded-xl border border-slate-700/70 bg-slate-900/70 p-4 shadow-lg shadow-black/30", className)}
    >
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-base font-bold tracking-wide text-slate-100">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {back && (
          <a href={back} className="mb-1 inline-block text-sm text-sky-300 hover:underline">
            ← 戻る
          </a>
        )}
        <h1 className="text-2xl font-black tracking-wide">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({
  children,
  color = "slate",
}: {
  children: ReactNode;
  color?: "slate" | "sky" | "amber" | "rose" | "emerald" | "orange" | "violet";
}) {
  const c = {
    slate: "bg-slate-700/70 text-slate-200",
    sky: "bg-sky-500/20 text-sky-200 border border-sky-500/40",
    amber: "bg-amber-500/20 text-amber-200 border border-amber-500/40",
    rose: "bg-rose-500/20 text-rose-200 border border-rose-500/40",
    emerald: "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40",
    orange: "bg-orange-500/20 text-orange-200 border border-orange-500/40",
    violet: "bg-violet-500/20 text-violet-200 border border-violet-500/40",
  }[color];
  return (
    <span className={cx("inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold", c)}>{children}</span>
  );
}

export function ProgressBar({
  value,
  max = 100,
  color = "bg-sky-400",
  label,
  className,
}: {
  value: number;
  max?: number;
  color?: string;
  label?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      className={cx("h-2.5 w-full overflow-hidden rounded-full bg-slate-800", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-label={label}
    >
      <div className={cx("h-full rounded-full", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** 能力値（1〜100）のバーとランク表示 */
export function StatRow({
  label,
  short,
  value,
  delta,
  extra,
}: {
  label: string;
  short?: string;
  value: number;
  delta?: number;
  extra?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[6.5rem_2rem_1fr_3.5rem] items-center gap-2 text-sm">
      <span className="truncate text-slate-300" title={label}>
        {short && <span className="mr-1 font-mono text-xs text-slate-500">{short}</span>}
        {label}
      </span>
      <span className={cx("text-center text-base font-black", rankColorClass(value))}>{statRank(value)}</span>
      <ProgressBar
        value={value}
        color={value >= 70 ? "bg-amber-400" : value >= 50 ? "bg-lime-400" : "bg-sky-400"}
        label={label}
      />
      <span className="text-right font-mono tabular-nums">
        {value}
        {delta ? <span className="ml-1 text-xs text-emerald-300">+{delta}</span> : null}
        {extra}
      </span>
    </div>
  );
}

export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  hint,
  format,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  format?: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <label htmlFor={id} className="text-slate-300">
          {label}
        </label>
        <span className="font-mono tabular-nums text-slate-100">{format ? format(value) : value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cx("space-y-1", className)}>
      {label && (
        <label htmlFor={id} className="block text-sm text-slate-300">
          {label}
        </label>
      )}
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5 text-slate-100"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-200">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-sky-400"
      />
      {label}
    </label>
  );
}

export function Modal({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLElement>("button, [href], input, select")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        ref={ref}
        className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-slate-600 bg-slate-900 p-5 shadow-2xl"
      >
        <h2 className="mb-3 text-lg font-bold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
      {children}
    </p>
  );
}

export function Spinner({ label = "読み込み中…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-400" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-sky-400" />
      {label}
    </div>
  );
}

export function TeamMark({ team, className }: { team: "blue" | "red"; className?: string }) {
  return (
    <span
      className={cx("font-black", team === "blue" ? "text-sky-400" : "text-orange-400", className)}
      aria-label={team === "blue" ? "▲陣営" : "■陣営"}
    >
      {team === "blue" ? "▲" : "■"}
    </span>
  );
}
