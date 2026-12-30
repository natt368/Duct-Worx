/* The plan's numbers, worked out once per change and shared by everything on screen. A project is never changed in place. */
import { calc, type Calc } from '../core/calc';
import type { Project } from '../core/types';

let last: { p: Project; c: Calc } | null = null;
export const calcOf = (p: Project): Calc => (last?.p === p ? last.c : (last = { p, c: calc(p) }).c);
