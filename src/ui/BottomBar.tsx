import { useMemo, useState } from 'react';
import { calcOf } from './calcOf';
import { whole } from '../core/format';
import { summarize, type Problem } from '../core/report';
import { useStore } from '../state/store';
import { useDismiss } from './useDismiss';

export function BottomBar() {
  const project = useStore((s) => s.project)!;
  const sum = useMemo(() => summarize(project, calcOf(project)), [project]);
  const [open, setOpen] = useState(false);
  const [turn, setTurn] = useState(0);
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));

  const show = (q: Problem) => {
    if (!q.targets.length) return;
    const t = q.targets[turn % q.targets.length];
    setTurn(turn + 1);
    const d = t.kind === 'duct' ? project.ducts.find((x) => x.id === t.id) : undefined;
    const room = t.kind === 'room' ? project.rooms.find((x) => x.id === t.id) : undefined;
    const at = d ? { x: (d.x1 + d.x2) / 2, y: (d.y1 + d.y2) / 2 } : room ? { x: room.x + room.w / 2, y: room.y + room.h / 2 } : project.items.find((x) => x.id === t.id);
    if (at) useStore.setState({ sel: t, tool: 'select', focus: { x: at.x, y: at.y, n: turn + 1 } });
    if (!location.hash.match(/^#\/p\/[^/]+$/)) location.hash = `#/p/${project.id}`;
  };
  const dust = project.settings.system === 'dust', machines = project.items.filter((i) => i.type === 'out').length;
  const nums: [string, string][] = [
    [whole(sum.delivered) + ' CFM', dust ? 'needed at once' : 'makeup air'],
    ...(dust && machines > 1 ? [[`${Math.min(project.settings.running ?? 1, machines)} of ${machines}`, 'running at once'] as [string, string]] : []),
    dust ? [whole(sum.unit) + ' CFM', 'collector'] : [whole(sum.exhaust) + ' CFM', 'exhaust'],
    [whole(sum.ductLength) + ' ft', 'straight duct'],
    [sum.worst.toFixed(2) + '" w.g.', 'worst pressure'],
  ];
  return (
    <footer className="bottom">
      <div className="nums">{nums.map(([n, l]) => <div key={l}><b>{n}</b> {l}</div>)}</div>
      <div className="menu" ref={box}>
        <button className={sum.problems.length ? 'warn' : ''} aria-expanded={open} onClick={() => setOpen(!open)}>
          {sum.problems.length ? `${sum.problems.length} to check` : 'No problems'}
        </button>
        {open && (
          <div className="problems" role="region" aria-label="Problems">
            {sum.problems.length ? (
              <ul>{sum.problems.map((q, i) => <li key={i}>{q.targets.length ? <button className="link" title="Show it on the plan" onClick={() => show(q)}>{q.text}</button> : q.text}</li>)}</ul>
            ) : <p>{sum.ok}</p>}
          </div>
        )}
      </div>
    </footer>
  );
}
