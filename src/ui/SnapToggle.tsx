/* One press turns snapping to the grid off and on, without losing the step you had picked. */
import { useStore } from '../state/store';

let last = 1;

export function SnapToggle() {
  const snap = useStore((s) => s.project!.settings.snap);
  if (snap) last = snap;
  const flip = () => {
    const st = useStore.getState(), p = st.project!;
    st.commit({ ...p, settings: { ...p.settings, snap: p.settings.snap ? 0 : last } });
  };
  return <button aria-pressed={snap > 0} title={snap ? 'Turn snapping to the grid off' : 'Turn snapping to the grid on'} onClick={flip}>{snap ? 'Grid snap on' : 'Grid snap off'}</button>;
}
