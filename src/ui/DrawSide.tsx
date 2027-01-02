/* Which connection on the unit a new run joins: the same choice in 2D and 3D. */
import { parseFeet, unitLabel } from '../core/format';
import { feetInches } from './Field';
import { useStore } from '../state/store';

export const sideNames = (dust: boolean): [string, string] => (dust ? ['Inlet', 'Outlet'] : ['Supply', 'Intake']);

export function DrawSide() {
  const second = useStore((s) => s.drawSecond), dust = useStore((s) => s.project!.settings.system === 'dust');
  const [a, b] = sideNames(dust);
  return (
    <div className="group" role="group" aria-label={`Connect to the ${dust ? 'collector' : 'unit'}`}>
      <button aria-pressed={!second} onClick={() => useStore.setState({ drawSecond: false })}>{a}</button>
      <button aria-pressed={second} onClick={() => useStore.setState({ drawSecond: true })}>{b}</button>
    </div>
  );
}

export const drawHeight = (): number | undefined => {
  const v = parseFeet(useStore.getState().drawZ) ?? 0;
  return v > 0 && v <= 60 ? v : undefined;
};

/** The height box under the drawing, shared by 2D and 3D. It says back what it read, so 13 typed as inches is seen to be 1' 1". */
export function DrawHeight({ placeholder }: { placeholder: string }) {
  const drawZ = useStore((s) => s.drawZ), v = drawZ.trim() ? parseFeet(drawZ) : null;
  return (
    <label className="snap">{unitLabel('Height, ft')}
      <input aria-label={unitLabel('Height, ft')} size={4} inputMode="decimal" placeholder={placeholder} value={drawZ} onChange={(e) => useStore.setState({ drawZ: e.target.value })} />
      {drawZ.trim() && <output className="reads">{v !== null && v > 0 && v <= 60 ? '= ' + feetInches(v) : 'Not used: 0 to 60 ft'}</output>}
    </label>
  );
}
