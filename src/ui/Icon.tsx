/* Small line drawings, built in so they look the same on every computer. */
const PATHS = {
  undo: 'M8 5L4 9l4 4M4 9h9a5 5 0 0 1 0 10h-3',
  redo: 'M16 5l4 4-4 4M20 9h-9a5 5 0 0 0 0 10h3',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-7h8v7',
  export: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M4 15v5h16v-5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  help: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.1-1.5 2.4M12 17.5v.5M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  close: 'M6 6l12 12M18 6L6 18',
  select: 'M6 4l13 8-6 1.5L10 20z',
  room: 'M4 6h16v12H4z',
  opening: 'M3 12h5M16 12h5M8 8v8M16 8v8',
  duct: 'M3 8.5h18M3 15.5h18',
  connect: 'M3 7h6v6M21 17h-6v-6M9 13h6v-2',
  out: 'M5 5h14v14H5zM5 5l14 14M19 5L5 19',
  unit: 'M4 5h16v14H4zM8 12h8M13 9l3 3-3 3',
  fan: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 12c0-4 1-6 3-6s2 3-3 6c4 0 6 1 6 3s-3 2-6-3c0 4-1 6-3 6s-2-3 3-6c-4 0-6-1-6-3s3-2 6 3',
  /* a curtain fire damper's folded blades, so it cannot be taken for the outlet's cross */
  damper: 'M4 6h16v12H4zM4 9.5h16M4 12.5h16M4 15.5h16',
  fit: 'M4 14h6a4 4 0 0 0 4-4V4h6v6a10 10 0 0 1-10 10H4z',
  place: 'M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 11.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 1 0 0 5',
  measure: 'M3 12h18M6.5 8.5L3 12l3.5 3.5M17.5 8.5L21 12l-3.5 3.5M3 5v14M21 5v14',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
