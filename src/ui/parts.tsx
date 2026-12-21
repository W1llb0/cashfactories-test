import { useEffect, useRef, useState, type ReactNode } from 'react';
import { num } from './format';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="modal-body">
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="btn quiet" onClick={onClose} aria-label="Закрыть окно">
            Закрыть
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

interface NumberFieldProps {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
  className?: string;
}

/** Поле держит черновик, пока игрок печатает, и отдаёт число наружу только когда оно корректное. */
export function NumberField({ value, onChange, min = 0, max = 9999999, label, className = '' }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className={`field num ${className}`}
      inputMode="numeric"
      aria-label={label}
      value={draft ?? String(value)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const text = e.target.value.replace(/\D/g, '');
        setDraft(text);
        if (text !== '' && Number(text) >= min && Number(text) <= max) onChange(Number(text));
      }}
      onBlur={() => {
        if (draft !== null && draft !== '') onChange(Math.min(max, Math.max(min, Number(draft))));
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Страницы таблицы">
      <button className="btn" disabled={page === 0} onClick={() => onPage(0)}>В начало</button>
      <button className="btn" disabled={page === 0} onClick={() => onPage(page - 1)}>Назад</button>
      <span>
        {num(page + 1)} из {num(pages)}
      </span>
      <button className="btn" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Вперёд</button>
    </nav>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Meter({ value, target, label }: { value: number; target: number; label: string }) {
  const share = Math.min(1, Math.max(0, value / target));
  return (
    <div className="meter" role="progressbar" aria-label={label} aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100}>
      <span className={share >= 1 ? 'full' : ''} style={{ width: `${share * 100}%` }} />
    </div>
  );
}
