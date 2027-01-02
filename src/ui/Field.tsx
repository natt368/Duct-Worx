import { useEffect, useState } from 'react';
import { inInches, unitLabel } from '../core/format';

interface Props {
  label: string;
  value: string | number;
  type?: 'number' | 'text';
  onPreview?: (v: string) => void;
  onCommit: (v: string) => void;
  /** returns a message when the typed text cannot be used */
  check?: (v: string) => string | null;
  placeholder?: string;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number | 'any';
}

/** A box that shows the change while you type and records one undo step when you leave it. */
export function Field(props: Props) {
  /* a box in feet shows and takes inches when lengths are in inches; what it hands back is still feet */
  const { label, value, onPreview, onCommit, check, min, max, placeholder } = props;
  if (!inInches() || !/, ft\b(?![/²])/.test(label) || !(value === '' || isFinite(+value))) return <Box {...props} />;
  const r = (n: number) => String(Math.round(n * 10000) / 10000);
  const back = (v: string) => (v.trim() !== '' && isFinite(+v) ? r(+v / 12) : v);
  return (
    <Box {...props} label={unitLabel(label)} value={value === '' ? '' : r(+value * 12)}
      min={min === undefined ? undefined : min * 12} max={max === undefined ? undefined : max * 12}
      placeholder={placeholder?.replace(/^\d+(?:\.\d+)?/, (n) => r(+n * 12))}
      check={check && ((v) => check(back(v)))} onPreview={onPreview && ((v) => onPreview(back(v)))} onCommit={(v) => onCommit(back(v))} />
  );
}

function Box({ label, value, type = 'text', onPreview, onCommit, check, ...rest }: Props) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setText(String(value)); }, [value, editing]);
  const problem = (v: string) => {
    if (type === 'number') {
      const n = Number(v);
      if (v === '' || !isFinite(n)) return 'Type a number';
      if (rest.min !== undefined && n < rest.min) return `Lowest is ${rest.min}`;
      if (rest.max !== undefined && n > rest.max) return `Highest is ${rest.max}`;
    }
    return check?.(v) ?? null;
  };
  const bad = editing ? problem(text) : null;
  const done = () => {
    setEditing(false);
    const ok = !problem(text);
    if (!ok) setText(String(value));
    /* a half-typed value goes back to the last good one, and that is what gets saved */
    if (editing) onCommit(ok ? text : String(value));
  };
  return (
    <label className="field">
      {label}
      <input
        {...rest}
        type={type}
        step={rest.step ?? (type === 'number' ? 'any' : undefined)}
        value={text}
        aria-invalid={!!bad}
        onChange={(e) => { setEditing(true); setText(e.target.value); if (!problem(e.target.value)) onPreview?.(e.target.value); }}
        onBlur={done}
        onKeyDown={(e) => { if (e.key === 'Enter') done(); }}
      />
      {bad && <span className="bad">{bad}</span>}
    </label>
  );
}
