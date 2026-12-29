/* The strips laid over the drawing, shared by 2D and 3D so the hint and the buttons sit in the same place in both. */
import type { ReactNode, RefObject } from 'react';

export const TopStrip = ({ hint, ref }: { hint: string; ref?: RefObject<HTMLDivElement | null> }) => <div className="over-top" ref={ref}><p className="hint">{hint}</p></div>;
export const BottomStrip = ({ children, ref }: { children: ReactNode; ref?: RefObject<HTMLDivElement | null> }) => <div className="over-bottom" ref={ref}>{children}</div>;
export const Zoom = ({ zoom, fit }: { zoom: (factor: number) => void; fit: () => void }) => (
  <div className="group zoom" role="group" aria-label="Zoom">
    <button onClick={() => zoom(1 / 1.4)} aria-label="Zoom out" title="Zoom out">−</button>
    <button onClick={fit} title="Zoom to fit">Fit</button>
    <button onClick={() => zoom(1.4)} aria-label="Zoom in" title="Zoom in">+</button>
  </div>
);
