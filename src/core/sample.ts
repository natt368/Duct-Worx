import { newProject } from './schema';
import { DUST, newId, type ItemType, type Project } from './types';

/** The finished example job from the prototype. */
export function exampleShop(): Project {
  const p = newProject('Example shop', { length: 80, width: 50, shape: 'round', friction: 0.08 });
  const D = (x1: number, y1: number, x2: number, y2: number) => ({ id: newId(), x1, y1, x2, y2 });
  const I = (type: ItemType, x: number, y: number, cfm: number, name = '') => ({ id: newId(), type, x, y, cfm, name });
  p.rooms = [{ id: newId(), x: 40, y: 30, w: 24, h: 20, name: 'Wash bay' }, { id: newId(), x: 64, y: 30, w: 16, h: 20, name: 'Office' }];
  p.ducts = [D(4, 16, 72, 16), D(72, 16, 72, 38), ...[20, 38, 56].flatMap((x) => [D(x, 16, x, 7), D(x, 16, x, 25)])];
  p.items = [
    { ...I('unit', 4, 16, 4000), open: '30x20' },
    ...[20, 38, 56].flatMap((x) => [I('out', x, 7, 600), I('out', x, 25, 600)]),
    I('out', 72, 38, 400), I('fan', 52, 46, 2200, 'Wash bay'), I('fan', 10, 45, 1600, 'Welding'),
  ];
  /* grilles hang below the main, and the two rooms have their own ceilings */
  p.items = p.items.map((i) => (i.type === 'out' ? { ...i, z: 11 } : i));
  p.rooms = p.rooms.map((r) => ({ ...r, use: r.name === 'Office' ? ('office' as const) : ('wash bay' as const), ceiling: r.name === 'Office' ? 14 : 16 }));
  return p;
}

/** A small wood shop: a collector, a main with three Y branches at 45°, and a drop to each machine. */
export function exampleDustShop(): Project {
  const p = newProject('Example wood shop', { ...DUST, length: 48, width: 30 });
  const D = (x1: number, y1: number, x2: number, y2: number) => ({ id: newId(), x1, y1, x2, y2 });
  const machine = (name: string, x: number, y: number) => ({ id: newId(), type: 'out' as const, x, y, cfm: 400, open: '4', z: 3, name });
  p.ducts = [D(4, 8, 42, 8), D(10, 8, 20, 18), D(20, 8, 32, 20), D(30, 8, 40, 18)];
  p.items = [
    { id: newId(), type: 'unit', x: 4, y: 8, cfm: 1200, open: '6', name: '' },
    machine('Table saw', 42, 8), machine('Band saw', 20, 18), machine('Miter saw', 32, 20), machine('Router table', 40, 18),
  ];
  return p;
}
