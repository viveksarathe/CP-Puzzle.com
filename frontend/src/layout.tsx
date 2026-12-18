import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from './api';
import type { PlayerProfile } from './api';

export type View = 'home' | 'menu' | 'topics' | 'library' | 'friend' | 'progress' | 'play' | 'results';

export function Shell({ view, children, bar, go, exitLabel, exitView = 'home', exitMessage, matchStatus, accountLabel, layout }: {
  view: View | 'challenge'; children: ReactNode; bar?: ReactNode; go: (view: View) => void; exitLabel?: string;
  exitView?: View; exitMessage?: string; matchStatus?: ReactNode; accountLabel?: string | null;
  layout?: 'home' | 'workspace';
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const destination = useRef<View>('home');
  const dialogId = useId();
  const [verifiedLabel, setVerifiedLabel] = useState<string>();
  const accountPage = accountLabel !== undefined;
  useEffect(() => {
    if (accountPage || exitLabel || !import.meta.env.VITE_GOOGLE_CLIENT_ID) return;
    let active = true;
    api<{ profile: PlayerProfile | null }>('/me').then(({ profile }) => {
      if (active) setVerifiedLabel(profile ? `@${profile.username}` : 'Finish setup');
    }).catch(() => { if (active) setVerifiedLabel(undefined); });
    return () => { active = false; };
  }, [accountPage, exitLabel]);
  const active = view === 'home' || view === 'progress' ? view : view === 'challenge' ? null : 'menu';

  function navigate(next: View) {
    if (!exitLabel || !dialog.current) {
      go(next);
      return;
    }
    destination.current = next;
    if (!dialog.current.open) dialog.current.showModal();
  }

  const navigation = (className: string) => <nav className={`nav ${className}`} aria-label="Main navigation">
    <button onClick={() => navigate('home')} aria-current={active === 'home' ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">⌂</span>Home</button>
    <button onClick={() => navigate('menu')} aria-current={active === 'menu' ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">▦</span>Puzzles</button>
    <button onClick={() => navigate('progress')} aria-current={active === 'progress' ? 'page' : undefined}><span className="nav-icon" aria-hidden="true">▥</span>Progress</button>
  </nav>;
  const shellClasses = ['shell', matchStatus && 'has-match-status', layout && `shell-${layout}`].filter(Boolean).join(' ');

  return <div className={shellClasses}>
    <header>
      <button className="brand" onClick={() => navigate('home')}><span className="brand-mark" aria-hidden="true">{'{·}'}</span>CP Puzzles</button>
      {layout && navigation('nav-desktop')}
      {exitLabel ? <button className="secondary exit-play" onClick={() => navigate(exitView)}>{exitLabel}</button>
        : accountPage
          ? accountLabel && <span className="account-link">{accountLabel}</span>
          : import.meta.env.VITE_GOOGLE_CLIENT_ID
            ? <a className="secondary account-link" href="/account">{verifiedLabel ?? 'Sign in'}</a>
            : <span className="guest">Guest</span>}
    </header>
    {matchStatus && <div className="match-status">{matchStatus}</div>}
    <main>{children}</main>
    <footer className={bar ? 'bottom' : 'bottom navigation-only'}>
      {bar && <div className="actionbar">{bar}</div>}
      {navigation('nav-bottom')}
    </footer>
    {exitLabel && <dialog ref={dialog} className="exit-dialog" aria-labelledby={`${dialogId}-title`}
      aria-describedby={`${dialogId}-description`}>
      <h2 id={`${dialogId}-title`}>{exitLabel}?</h2>
      <p id={`${dialogId}-description`}>{exitMessage}</p>
      <div className="exit-dialog-actions">
        <form method="dialog"><button className="primary" autoFocus>Keep playing</button></form>
        <button className="secondary" onClick={() => {
          dialog.current?.close();
          go(destination.current);
        }}>{exitLabel}</button>
      </div>
    </dialog>}
  </div>;
}

export function FeedbackLink() {
  return <p className="feedback-contact">
    <a href="mailto:senv9098@gmail.com?subject=CP%20Puzzles%20feedback">Email feedback</a>
  </p>;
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
