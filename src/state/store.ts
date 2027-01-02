import { setInches } from '../core/format';
/* The open project, undo history and what is selected. */
import { create } from 'zustand';
import type { Ref } from '../core/edit';
import { std } from '../core/fittings';
import { readProject, writeProject } from '../core/schema';
import type { OpeningKind, Params, Project } from '../core/types';
import { Saver, type Status } from '../storage/saver';

export const saver = new Saver();
export type Tool = 'select' | 'room' | 'opening' | 'duct' | 'connect' | 'out' | 'unit' | 'fan' | 'damper' | 'fit' | 'bin' | 'measure' | 'scale';
export type Selection = Ref | { kind: 'fitting'; id: string } | { kind: 'extra'; id: string } | null;
export type Current = { src: 'plan'; label: string } | { src: 'extra'; id: string } | { src: 'new' } | null;
export interface Draft { type: string; name: string; qty: number; par: Params }

interface State {
  project: Project | null;
  /** last committed state: previews (while dragging or typing) sit on top of it */
  base: Project | null;
  past: Project[];
  future: Project[];
  sel: Selection;
  tool: Tool;
  mode: '2d' | '3d';
  focus: { x: number; y: number; n: number } | null;
  /** which of the unit's connections a new run goes on, and the height typed for it */
  drawSecond: boolean;
  drawZ: string;
  /** what the door and window tool puts down */
  opening: OpeningKind;
  /** write each fitting's connection on the plan */
  showJoins: boolean;
  /** the made fitting the next tap puts on the plan, and the collector whose bin the next tap moves */
  placeFit: string | null;
  binFor: string | null;
  current: Current;
  draft: Draft;
  status: Status;
  load(p: Project): void;
  preview(p: Project): void;
  commit(p?: Project): void;
  cancel(): void;
  undo(): void;
  redo(): void;
}

export const useStore = create<State>((set, get) => ({
  project: null, base: null, past: [], future: [], sel: null, tool: 'select', mode: '2d', focus: null, current: null, drawSecond: false, drawZ: '', opening: 'door', showJoins: true, placeFit: null, binFor: null,
  draft: { type: 's2r', name: '', qty: 1, par: std('s2r', { W: 20, H: 14, D: 14 }) },
  status: saver.status,
  load: (p) => set({ project: p, base: p, past: [], future: [], sel: null, tool: 'select', mode: '2d', current: null, focus: null, drawSecond: false, drawZ: '' }),
  preview: (p) => set({ project: p }),
  commit: (p) => {
    const { base, past } = get(), next = p ?? get().project;
    if (!base || !next) return;
    if (writeProject(next) === writeProject(base)) return set({ project: base });
    const stamped = { ...next, modified: new Date().toISOString() };
    try { readProject(writeProject(stamped)); }
    catch { return set({ project: base, status: { ...saver.status, message: 'That is too big or too long for DUCT WORX to keep, so nothing was changed.' } }); }
    set({ project: stamped, base: stamped, past: [...past.slice(-99), base], future: [] });
    saver.change(stamped);
  },
  cancel: () => set({ project: get().base }),
  undo: () => {
    const { past, base, future } = get(), prev = past.at(-1);
    if (!prev || !base) return;
    set({ project: prev, base: prev, past: past.slice(0, -1), future: [base, ...future], sel: null });
    saver.change(prev);
  },
  redo: () => {
    const { past, base, future } = get(), next = future[0];
    if (!next || !base) return;
    set({ project: next, base: next, past: [...past, base], future: future.slice(1), sel: null });
    saver.change(next);
  },
}));
saver.subscribe((status) => useStore.setState({ status }));
/* lengths in inches unless the job is set to feet and inches */
setInches(true);
useStore.subscribe((st) => setInches(st.project?.settings.units !== 'ft'));

/** Where you were looking in each drawing, so leaving a view and coming back does not lose your place. Not saved in the project. */
export const looking: { plan: Record<string, unknown>; solid: Record<string, unknown> } = { plan: {}, solid: {} };
