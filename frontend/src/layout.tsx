import type { ReactNode } from 'react';

export type View = 'home' | 'menu' | 'topics' | 'library' | 'friend' | 'progress' | 'play' | 'results';

export function Shell({ view, children, bar, go }: {
  view: View | 'challenge'; children: ReactNode; bar?: ReactNode; go: (view: View) => void;
}) {
  const active = view === 'home' || view === 'progress' ? view : view === 'challenge' ? null : 'menu';
  return <div className="shell">
    <header>
      <button className="brand" onClick={() => go('home')}><span className="brand-mark" aria-hidden="true">{'{·}'}</span>CP Puzzles</button>
      <span className="guest">Guest</span>
    </header>
    <main>{children}</main>
    <footer className="bottom">
      {bar && <div className="actionbar">{bar}</div>}
      <nav className="nav" aria-label="Main navigation">
        <button onClick={() => go('home')} aria-current={active === 'home' ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">⌂</span>Home</button>
        <button onClick={() => go('menu')} aria-current={active === 'menu' ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">▦</span>Puzzles</button>
        <button onClick={() => go('progress')} aria-current={active === 'progress' ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">▥</span>Progress</button>
      </nav>
    </footer>
  </div>;
}

export function Tile({ title, subtitle, symbol, action, pressed, disabled }: {
  title: string; subtitle: string; symbol: string; action: () => void; pressed?: boolean; disabled?: boolean;
}) {
  return <button className="tile" onClick={action} aria-pressed={pressed} disabled={disabled}>
    <span className="tile-glyph" aria-hidden="true">{symbol}</span>
    <span><strong>{title}</strong><small>{subtitle}</small></span>
    <span className="tile-chevron" aria-hidden="true">›</span>
  </button>;
}
