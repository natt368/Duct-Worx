/* Which connection on the unit a new run joins: the same choice in 2D and 3D. */
import { parseFeet } from '../core/format';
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
