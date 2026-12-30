/* Which of door, overhead door or window the tool puts down. */
import { OPENINGS, type OpeningKind } from '../core/types';
import { useStore } from '../state/store';

export function OpeningPick() {
  const kind = useStore((s) => s.opening);
  return (
    <div className="group" role="group" aria-label="What to add">
      {(Object.keys(OPENINGS) as OpeningKind[]).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => useStore.setState({ opening: k })}>{OPENINGS[k].label}</button>)}
    </div>
  );
}
