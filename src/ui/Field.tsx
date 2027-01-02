import { useEffect, useState } from 'react';
import { inch, inInches, parseFeet, typedToFeet, unitLabel } from '../core/format';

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
  /** what the typed text means, shown under the box while typing */
  reads?: (v: string) => string;
}

/** Feet and inches, whatever the job's setting, to read back a typed length: 12' 6 1/2" */
export const feetInches = (ft: number): string => {
  const all = Math.round(Math.abs(ft) * 12 * 16) / 16, f = Math.floor(all / 12), i = all - f * 12;
  return (ft < 0 ? '-' : '') + (f ? f + "'" + (i ? ' ' : '') : '') + (i || !f ? inch(i) : '');
};

/** A box that shows the change while you type and records one undo step when you leave it. */
export function Field(props: Props) {
  /* a box in feet shows and takes inches when lengths are in inches; what it hands back is still feet.
     Either way it reads 150 1/2 or 12' 6 as typed in the drawing, and says back what it read in feet and inches. */
  const { label, value, onPreview, onCommit, check, min, max, placeholder, type } = props;
  if (!/, ft\b(?![/²])/.test(label) || !(value === '' || isFinite(+value))) return <Box {...props} />;
  const ins = inInches(), k = ins ? 12 : 1;
  const r = (n: number) => String(Math.round(n * 10000) / 10000);
  const one = (v: string) => {
    if (ins) return typedToFeet(v);
    const t = v.trim(), f = t === '' ? null : parseFeet(t);
    return f !== null ? String(f) : t !== '' && isFinite(+t) ? String(+t) : v;
  };
  /* below the floor: -6 1/2 or -1' 6 read as the same length, under 0 */
  const back = (v: string) => {
    const t = v.trim(), m = t.match(/^-\s*(.+)$/);
    if (!m || isFinite(+t)) return one(v);
    const f = one(m[1]);
    return f.trim() !== '' && isFinite(+f) ? String(-f) : v;
  };
  const inFeet = (v: string) => {
    const f = back(v);
    if (type === 'number') {
      if (f.trim() === '' || !isFinite(+f)) return ins ? 'Type inches, like 150 or 150 1/2' : "Type feet, like 12.5 or 12' 6";
      if (min !== undefined && +f < min) return `Lowest is ${r(min * k)}`;
      if (max !== undefined && +f > max) return `Highest is ${r(max * k)}`;
    }
    return check?.(f) ?? null;
  };
  return (
    <Box {...props} type="text" min={undefined} max={undefined} step={undefined} label={unitLabel(label)} value={value === '' ? '' : r(+value * k)}
      placeholder={ins ? placeholder?.replace(/^\d+(?:\.\d+)?/, (n) => r(+n * 12)) : placeholder}
      check={inFeet} reads={(v) => { const f = back(v); return v.trim() && isFinite(+f) && f.trim() !== '' ? '= ' + feetInches(+f) : ''; }}
      onPreview={onPreview && ((v) => onPreview(back(v)))} onCommit={(v) => onCommit(back(v))} />
  );
}

function Box({ label, value, type = 'text', onPreview, onCommit, check, reads, ...rest }: Props) {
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
      {bad ? <span className="bad">{bad}</span> : editing && reads?.(text) ? <span className="mut reads">{reads(text)}</span> : null}
    </label>
  );
}
