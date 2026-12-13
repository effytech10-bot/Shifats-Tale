"use client";
/**
 * Small building blocks of the question set generator, drawn from the UI kit:
 * colour tokens only, 4-pt spacing, 48px touch targets on phones, 150–300ms ease-out motion.
 */
import React, { useEffect, useId, useRef } from "react";
import { Loader2, X, type LucideIcon } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-dark disabled:bg-line-strong disabled:text-muted",
  secondary: "border border-line-strong bg-card text-text hover:bg-sunken disabled:text-muted",
  ghost: "text-primary hover:bg-primary-tint disabled:text-muted",
  danger: "bg-danger text-on-primary hover:opacity-90 disabled:opacity-50",
};

export function Btn({
  variant = "secondary",
  icon: Icon,
  busy,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; icon?: LucideIcon; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={cx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed sm:min-h-10 sm:text-[15px]",
        BTN[variant],
        className
      )}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden /> : null}
      {children}
    </button>
  );
}

/** A choice chip: a preset the teacher can tap instead of typing. */
export function Chip({ on, children, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={!!on}
      {...rest}
      className={cx(
        "inline-flex min-h-12 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9 sm:px-3 sm:text-sm",
        on ? "border-primary bg-primary-soft text-primary" : "border-line-strong bg-card text-text hover:bg-sunken",
        className
      )}
    >
      {children}
    </button>
  );
}

/** A row of equal choices where exactly one is chosen (sets ১–৪, columns ২/৩). */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: { value: T; label: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("flex rounded-xl bg-sunken p-1", disabled && "opacity-60")}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cx(
              "min-h-12 flex-1 rounded-lg px-3 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-primary sm:min-h-10",
              on ? "bg-card text-primary shadow-card" : "text-muted hover:text-text"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Check({ checked, onChange, children, hint }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2 sm:min-h-0">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]" />
      <span className="min-w-0">
        <span className="block text-base font-medium text-text sm:text-[15px]">{children}</span>
        {hint && <span className="mt-0.5 block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-muted">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

export const inputCls =
  "min-h-12 w-full min-w-0 rounded-xl border border-line-strong bg-card px-3 text-base text-text placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-soft sm:min-h-11";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";
const TONE: Record<Tone, string> = {
  success: "bg-success-soft text-success-ink",
  warning: "bg-warning-soft text-warning-ink",
  danger: "bg-danger-soft text-danger-ink",
  info: "bg-info-soft text-info-ink",
  neutral: "bg-sunken text-text",
};

export function StatusChip({ tone, icon: Icon, children, onClick }: { tone: Tone; icon?: LucideIcon; children: React.ReactNode; onClick?: () => void }) {
  const cls = cx("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold", TONE[tone]);
  const inner = (
    <>
      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
      {children}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(cls, "min-h-12 transition-opacity duration-150 hover:opacity-85 sm:min-h-9")}>
      {inner}
    </button>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

export function Notice({ tone, icon: Icon, children, action }: { tone: Tone; icon?: LucideIcon; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={cx("flex flex-wrap items-start gap-3 rounded-xl px-4 py-3 text-[15px]", TONE[tone])} role={tone === "danger" ? "alert" : undefined}>
      {Icon && <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />}
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("rounded-2xl border border-line bg-card shadow-card", className)}>
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("qs-pulse rounded-lg bg-sunken", className)} />;
}

/** Closes on Escape, keeps focus inside, gives focus back where it was. */
function useModal(open: boolean, onClose: () => void) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const first = box.current?.querySelector<HTMLElement>("[data-autofocus]") ?? box.current?.querySelector<HTMLElement>("button, input, select, textarea");
      first?.focus();
    }, 20);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && box.current) {
        const f = Array.from(box.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, select, textarea, a[href]"));
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open, onClose]);
  return box;
}

/** A confirm dialog: the question, what happens, "না, থাক" and the named action. */
export function ConfirmDialog({
  open,
  title,
  children,
  cancel = "না, থাক",
  confirm,
  danger,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  cancel?: string;
  confirm: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const box = useModal(open, onCancel);
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-text/40 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={box} role="alertdialog" aria-modal="true" aria-labelledby={titleId} className="qs-pop w-full max-w-md rounded-3xl bg-card p-6 shadow-sheet">
        <h2 id={titleId} className="text-xl font-bold text-text">
          {title}
        </h2>
        <div className="mt-2 text-base leading-relaxed text-muted">{children}</div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Btn onClick={onCancel} data-autofocus>
            {cancel}
          </Btn>
          <Btn variant={danger ? "danger" : "primary"} onClick={onConfirm}>
            {confirm}
          </Btn>
        </div>
      </div>
    </div>
  );
}

/** A sheet from the bottom on phones, a dialog on wider screens. */
export function Sheet({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const box = useModal(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-text/40 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx("qs-rise flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-card shadow-sheet sm:rounded-3xl", wide ? "sm:max-w-4xl" : "sm:max-w-xl")}
      >
        <div className="flex items-start gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-xl font-bold text-text">
              {title}
            </h2>
            {description && <p className="mt-1 text-[15px] text-muted">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="বন্ধ করুন" className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-muted hover:bg-sunken sm:h-10 sm:w-10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-line px-6 py-4 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * A settings section: always open on wide screens, an accordion on phones with a one-line
 * summary of what is chosen.
 */
export function Section({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex min-h-14 w-full items-center gap-3 px-5 text-left lg:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold text-text">{title}</span>
          {summary && !open && <span className="block truncate text-sm text-muted">{summary}</span>}
        </span>
        <span aria-hidden className={cx("text-xl text-muted transition-transform duration-220 ease-out", open && "rotate-180")}>
          ⌄
        </span>
      </button>
      <h3 className="hidden px-5 pt-5 text-base font-bold text-text lg:block">{title}</h3>
      <div id={id} className={cx("space-y-4 px-5 pb-5 lg:block lg:pt-3", open ? "block" : "hidden")}>
        {children}
      </div>
    </section>
  );
}
