import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** The same bar on every screen: name on the left, then where you are, then actions with Help always last. */
export function Header({ home, back = '#/', help = '#/help', onHelp, children, actions, below }: {
  home?: boolean; back?: string; help?: string; onHelp?: boolean; children?: ReactNode; actions?: ReactNode; below?: ReactNode;
}) {
  return (
    <header className="top">
      <div className="bar">
        {home ? <h1 className="brand">DUCT WORX</h1> : <a className="brand" href="#/" title="Back to your projects">DUCT WORX</a>}
        <div className="where">
          {!home && <a className="back" href={back}>‹ Projects</a>}
          {children}
        </div>
        <div className="actions">
          {actions}
          <a className="button act" href={help} aria-current={onHelp ? 'page' : undefined} aria-label="Help" title="Help"><Icon name="help" /><span className="lbl">Help</span></a>
        </div>
      </div>
      {below}
    </header>
  );
}

/** Screens outside a project: the shared bar, then one centred column. */
export function Screen({ children, className = '', ...rest }: { children: ReactNode; className?: string; home?: boolean; onHelp?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  const { home, onHelp, ...div } = rest;
  return (
    <div className={'screen ' + className} {...div}>
      <Header home={home} onHelp={onHelp} />
      {/* only this part scrolls, so the bar never moves */}
      <main className="scroll"><div className="column">{children}</div></main>
    </div>
  );
}
