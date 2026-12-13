import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from './icons';
import { useSyncStatus } from '../state/data';
import { hhmm, parseHHMM } from '../lib/time';

/** Vuelve a la pantalla anterior; si la app se abrió desde un atajo, va a `fallback`. */
export function useBack(fallback: string) {
  const nav = useNavigate();
  const loc = useLocation();
  return () => (loc.key === 'default' ? nav(fallback, { replace: true }) : nav(-1));
}

export function Screen({
  title,
  kicker,
  back,
  fallback = '/hoy',
  actions,
  children,
  wide,
}: {
  title: ReactNode;
  kicker?: ReactNode;
  back?: string | true;
  fallback?: string;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const nav = useNavigate();
  const goBack = useBack(fallback);
  return (
    <div className={`screen${wide ? ' screen-wide' : ''}`}>
      <header className="screen-head">
        {back && (
          <button
            className="icon-btn"
            aria-label="Volver"
            onClick={() => (back === true ? goBack() : nav(back))}
          >
            <Icon name="left" />
          </button>
        )}
        <div className="screen-titles">
          {kicker && <div className="kicker">{kicker}</div>}
          <h1>{title}</h1>
        </div>
        <div className="screen-actions">
          {actions}
          <SyncDot />
        </div>
      </header>
      <main className="screen-body">{children}</main>
    </div>
  );
}

export function SyncDot() {
  const s = useSyncStatus();
  const nav = useNavigate();
  let cls = 'ok';
  let label = 'Sincronizado';
  if (s.failed > 0) {
    cls = 'review';
    label = 'Requiere revisión';
  } else if (s.state === 'needs-login') {
    cls = 'review';
    label = 'Volvé a entrar para sincronizar';
  } else if (s.pending > 0 || s.state === 'offline') {
    cls = 'pending';
    label = s.state === 'offline' ? 'Sin conexión: guardado en este dispositivo' : 'Guardado en este dispositivo';
  } else if (s.state === 'syncing') {
    cls = 'syncing';
    label = 'Sincronizando';
  } else if (s.state === 'error') {
    cls = 'pending';
    label = 'No se pudo sincronizar todavía';
  }
  return (
    <button className={`sync-dot ${cls}`} onClick={() => nav('/mas/datos')} aria-label={label} title={label}>
      <span />
    </button>
  );
}

export function Card({ children, className = '', onClick, tone }: { children: ReactNode; className?: string; onClick?: () => void; tone?: 'water' | 'sleep' | 'action' | 'review' }) {
  const cls = `card${tone ? ` tone-${tone}` : ''}${onClick ? ' card-link' : ''} ${className}`;
  if (onClick)
    return (
      <button className={cls} onClick={onClick}>
        {children}
      </button>
    );
  return <section className={cls}>{children}</section>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'water';
  icon?: IconName;
  block?: boolean;
  small?: boolean;
};

export function Button({ variant = 'secondary', icon, block, small, className = '', children, ...rest }: BtnProps) {
  return (
    <button className={`btn btn-${variant}${block ? ' btn-block' : ''}${small ? ' btn-small' : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={small ? 18 : 20} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: ReactNode }[];
  value: T | null | undefined;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
          type="button"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string | number>({
  options,
  values,
  onChange,
  label,
}: {
  options: { value: T; label: ReactNode }[];
  values: T[];
  onChange: (v: T[]) => void;
  label?: string;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => {
        const on = values.includes(o.value);
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            className={`chip${on ? ' on' : ''}`}
            onClick={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
          >
            {on && <Icon name="check" size={16} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  hint,
  type = 'text',
  autoComplete,
}: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: ReactNode;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <input
          id={id}
          type={type}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

export function NumberInput({
  label,
  value,
  onChange,
  unit,
  step = 1,
  min,
  max,
  placeholder,
  hint,
}: {
  label: ReactNode;
  value: number | null;
  onChange: (v: number | null) => void;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  placeholder?: string;
  hint?: ReactNode;
}) {
  const [text, setText] = useState(value == null ? '' : String(value).replace('.', ','));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      setText(value == null ? '' : String(value).replace('.', ','));
      last.current = value;
    }
  }, [value]);
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="input-unit">
          <input
            id={id}
            inputMode="decimal"
            value={text}
            placeholder={placeholder}
            onChange={(e) => {
              const t = e.target.value;
              setText(t);
              const n = Number(t.replace(',', '.'));
              let v: number | null = t.trim() === '' || !Number.isFinite(n) ? null : n;
              if (v != null && min != null && v < min) v = min;
              if (v != null && max != null && v > max) v = max;
              last.current = v;
              onChange(v);
            }}
            step={step}
          />
          {unit && <span className="unit">{unit}</span>}
        </div>
      )}
    </Field>
  );
}

/** Hora HH:MM con el selector nativo del teléfono. */
export function TimeInput({
  label,
  value,
  onChange,
  hint,
  clearable,
}: {
  label: ReactNode;
  value: number | null;
  onChange: (v: number | null) => void;
  hint?: ReactNode;
  clearable?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <>
          <input
            id={id}
            type="time"
            className="time"
            value={value == null ? '' : hhmm(value)}
            onChange={(e) => onChange(e.target.value ? parseHHMM(e.target.value) : null)}
          />
          {clearable && value != null && (
            <button type="button" className="link small clear-time" onClick={() => onChange(null)}>
              Quitar hora
            </button>
          )}
        </>
      )}
    </Field>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="toggle-row">
      <label htmlFor={id}>
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} className={`switch${checked ? ' on' : ''}`} onClick={() => onChange(!checked)}>
        <span />
      </button>
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, unit, label }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Restar ${step}`} onClick={() => onChange(Math.max(min, value - step))}>
        <Icon name="minus" />
      </button>
      <output className="num">
        {value}
        {unit && <small> {unit}</small>}
      </output>
      <button type="button" aria-label={`Sumar ${step}`} onClick={() => onChange(Math.min(max, value + step))}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

export function Progress({ value, max, tone = 'action', label }: { value: number; max: number | null; tone?: 'action' | 'water' | 'sleep' | 'review'; label?: string }) {
  const pct = max && max > 0 ? Math.min(100, Math.round((100 * value) / max)) : 0;
  return (
    <div className={`progress tone-${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={max ?? 0} aria-valuenow={value} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const prevFocus = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    prevFocus.current = document.activeElement;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input, button, select, textarea')?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      (prevFocus.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Cerrar" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={30} />
      <strong>{title}</strong>
      {children && <div>{children}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, tone, onClick }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'water' | 'sleep' | 'action' | 'review'; onClick?: () => void }) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value num">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </>
  );
  return onClick ? (
    <button className={`stat${tone ? ` tone-${tone}` : ''}`} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={`stat${tone ? ` tone-${tone}` : ''}`}>{body}</div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'review' | 'ok'; children: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`}>
      <Icon name={tone === 'review' ? 'info' : tone === 'ok' ? 'check' : 'info'} size={18} />
      <div>{children}</div>
    </div>
  );
}
