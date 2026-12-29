/* Opens the 3D view, and says so plainly when this computer or browser cannot show it. The rest of the app keeps working. */
import { Component, Suspense, lazy, useState, type ReactNode } from 'react';
import { useStore } from '../state/store';

/* 3D is large, so it is only loaded when first opened */
const load = () => lazy(() => import('./View3D'));
let View3D = load();

let works: boolean | undefined;
function canDraw3D(): boolean {
  if (works) return true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    works = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { works = false; }
  return works;
}

function Sorry({ children, again }: { children: ReactNode; again: () => void }) {
  return (
    <div className="sorry" role="alert">
      <h2>The 3D view cannot be shown</h2>
      <p>{children}</p>
      <p className="mut">Your job is safe, and the 2D plan, fittings, materials and drawings all still work.</p>
      <p className="row"><button className="go" onClick={() => useStore.setState({ mode: '2d' })}>Back to 2D</button><button onClick={again}>Try 3D again</button></p>
    </div>
  );
}

class Guard extends Component<{ children: ReactNode; again: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <Sorry again={this.props.again}>It did not load, or it stopped. Check the internet connection, then try again. If it keeps happening, reload the page.</Sorry>
      : this.props.children;
  }
}

export function Solid3D() {
  const [n, setN] = useState(0);
  const again = () => { View3D = load(); setN(n + 1); };
  if (!canDraw3D()) return <Sorry again={again}>This browser has 3D graphics turned off. In Chrome or Edge, open the browser's Settings, choose System, turn on "Use graphics acceleration when available", then restart the browser.</Sorry>;
  return (
    <Guard key={n} again={again}>
      <Suspense fallback={<div className="over-top"><p className="hint">Loading 3D…</p></div>}><View3D onLost={again} /></Suspense>
    </Guard>
  );
}
