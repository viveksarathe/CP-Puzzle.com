import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError, errorText } from './api';
import { Shell } from './layout';

interface Player {
  username: string;
  displayName: string;
}

interface GoogleSignIn {
  initialize(options: { client_id: string; callback: (result: { credential: string }) => void }): void;
  renderButton(element: HTMLElement, options: { text: string; theme: string; size: string }): void;
}

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const sessionKey = 'cp-puzzles:google-credential';

function googleSignIn() {
  return (window as Window & { google?: { accounts: { id: GoogleSignIn } } }).google?.accounts.id;
}

function GoogleButton({ signedIn }: { signedIn: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!clientId) return;
    const id = clientId;
    let active = true;
    let script: HTMLScriptElement | undefined;

    function render() {
      const google = googleSignIn();
      if (!active || !container.current || !google) return;
      google.initialize({ client_id: id, callback: result => {
        if (active) signedIn(result.credential);
      } });
      google.renderButton(container.current, { text: 'continue_with', theme: 'outline', size: 'large' });
    }

    if (googleSignIn()) render();
    else {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = render;
      script.onerror = () => setError('Google sign-in did not load. Refresh to try again.');
      document.head.append(script);
    }
    return () => { active = false; script?.remove(); };
  }, [signedIn]);

  if (!clientId) return <p className="lede">Google sign-in is currently unavailable.</p>;
  return <>{error && <p role="alert">{error}</p>}<div className="section-gap" ref={container}/></>;
}

function remember(token: string) {
  try {
    if (token) sessionStorage.setItem(sessionKey, token);
    else sessionStorage.removeItem(sessionKey);
  } catch { /* Sign-in still works in memory when browser storage is unavailable. */ }
}

export function Profile({ username }: { username?: string }) {
  const [token, setToken] = useState(() => {
    try { return sessionStorage.getItem(sessionKey) ?? ''; }
    catch { return ''; }
  });
  const [player, setPlayer] = useState<Player | null>(null);
  const [value, setValue] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const setTokenWithSession = useCallback((next: string) => {
    remember(next);
    setError('');
    setToken(next);
  }, []);

  useEffect(() => {
    if (!username && !token) return;
    let active = true;
    const load = username
      ? api<Player>('/profiles/' + encodeURIComponent(username))
      : api<{ profile: Player | null }>('/me', 'GET', undefined, token).then(account => account.profile);
    load.then(profile => {
      if (!active) return;
      setPlayer(profile);
      setValue(profile?.displayName ?? '');
      setLoaded(true);
    }).catch(error => {
      if (!active) return;
      if (!username && error instanceof ApiError && error.status === 401) {
        remember('');
        setToken('');
        setError('Sign in with Google to continue.');
      } else setError(errorText(error));
    });
    return () => { active = false; };
  }, [token, username]);

  function signOut() {
    remember('');
    setToken('');
    setPlayer(null);
    setValue('');
    setLoaded(false);
    setSaved(false);
    setError('');
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const profile = await api<Player>('/me/profile', player ? 'PATCH' : 'POST',
        player ? { displayName: value } : { username: value }, token);
      setPlayer(profile);
      setValue(profile.displayName);
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        signOut();
        setError('Your session expired. Sign in again to continue.');
      } else setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <Shell view="home" go={view => location.assign('/?view=' + view)}>
    <h1>{username ? player?.displayName ?? 'Player profile' : 'Your profile'}</h1>
    {error && <p className="notice" role="alert">{error}</p>}
    {username ? (
      player ? <div className="progress-card"><p>@{player.username}</p><p>Unrated</p></div>
        : !error && <p role="status">Loading profile…</p>
    ) : !token ? <GoogleButton signedIn={setTokenWithSession}/>
      : !loaded ? (error
        ? <button className="secondary" onClick={signOut}>Sign in again</button>
        : <p role="status">Loading profile…</p>) : <>
        {player && <div className="progress-card"><p>@{player.username}</p><p>Unrated</p>
          <a href={'/profile/' + encodeURIComponent(player.username)}>Open public profile</a>
        </div>}
        <form className="options" onSubmit={saveProfile}>
          <label htmlFor="player-name">{player ? 'Display name' : 'Choose a username'}</label>
          <input id="player-name" required minLength={player ? 1 : 3} maxLength={player ? 40 : 20}
            pattern={player ? undefined : '[A-Za-z0-9_]{3,20}'}
            autoComplete={player ? 'nickname' : 'username'}
            value={value} onChange={event => { setValue(event.target.value); setSaved(false); }}/>
          {!player && <p className="lede">Use 3–20 letters, numbers, or underscores.</p>}
          <button className="primary" disabled={busy}>{player ? 'Save display name' : 'Create profile'}</button>
          {saved && <p role="status">Profile saved.</p>}
        </form>
        <button className="secondary" disabled={busy} onClick={signOut}>Sign out</button>
      </>}
  </Shell>;
}
