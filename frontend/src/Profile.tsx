import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError, errorText } from './api';
import type { PlayerProfile } from './api';
import { Shell } from './layout';

interface GoogleSignIn {
  initialize(options: { client_id: string; callback: (result: { credential: string }) => void }): void;
  renderButton(element: HTMLElement, options: { text: string; theme: string; size: string }): void;
}

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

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

function ProfileCard({ player, showPublicLink }: { player: PlayerProfile; showPublicLink?: boolean }) {
  return <section className="profile-card" aria-label="Player details">
    <div className="profile-identity">
      <span className="profile-avatar" aria-hidden="true">{player.username[0].toUpperCase()}</span>
      <div className="profile-name">
        <h2>{player.displayName}</h2>
        <p>@{player.username}</p>
      </div>
      <span className="profile-rating">Unrated</span>
    </div>
    {showPublicLink && <a className="profile-public-link" href={`/profile/${encodeURIComponent(player.username)}`}>View public profile</a>}
  </section>;
}

export function Profile({ username }: { username?: string }) {
  const [session, setSession] = useState<'loading' | 'signed-in' | 'signed-out' | 'error'>('loading');
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  const sessionChange = useRef(false);

  useEffect(() => {
    let active = true;
    const load = username
      ? api<PlayerProfile>('/profiles/' + encodeURIComponent(username))
      : api<{ profile: PlayerProfile | null }>('/me').then(account => account.profile);
    load.then(profile => {
      if (!active) return;
      setPlayer(profile);
      setValue(profile?.displayName ?? '');
      setSession('signed-in');
    }).catch(error => {
      if (!active) return;
      if (!username && error instanceof ApiError && error.status === 401) setSession('signed-out');
      else {
        setError(errorText(error));
        setSession('error');
      }
    });
    return () => { active = false; };
  }, [username, reload]);

  function checkSession() {
    setError('');
    setSession('loading');
    setReload(current => current + 1);
  }

  const signIn = useCallback(async (credential: string) => {
    if (sessionChange.current) return;
    sessionChange.current = true;
    setError('');
    setSession('loading');
    try {
      await api('/me/session', 'POST', undefined, credential);
      setReload(current => current + 1);
    } catch (error) {
      setSession('signed-out');
      setError(errorText(error));
    } finally {
      sessionChange.current = false;
    }
  }, []);

  async function signOut() {
    if (busy || sessionChange.current) return;
    sessionChange.current = true;
    setBusy(true);
    setError('');
    try {
      await api('/me/session', 'DELETE');
      setSession('signed-out');
      setPlayer(null);
      setValue('');
      setSaved(false);
    } catch (error) {
      setError(errorText(error));
    } finally {
      sessionChange.current = false;
      setBusy(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const profile = await api<PlayerProfile>('/me/profile', player ? 'PATCH' : 'POST',
        player ? { displayName: value } : { username: value });
      setPlayer(profile);
      setValue(profile.displayName);
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSession('signed-out');
        setPlayer(null);
        setValue('');
        setError('Your session expired. Sign in again to continue.');
      } else setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <Shell view="home" go={view => location.assign('/?view=' + view)}
    accountLabel={username ? undefined : session === 'signed-in' ? 'Signed in' : null}>
    <div className="profile-page">
      <h1>{username ? 'Player profile' : session === 'signed-out' ? 'Sign in' : session === 'signed-in' && !player ? 'Create your profile' : 'Your profile'}</h1>
      {error && <p className="notice" role="alert">{error}</p>}
      {username ? (
        player ? <ProfileCard player={player}/>
          : !error && <p role="status">Loading profile…</p>
      ) : session === 'signed-out' ? <GoogleButton signedIn={signIn}/>
        : session !== 'signed-in' ? (session === 'error'
          ? <button className="secondary" onClick={checkSession}>Retry</button>
          : <p role="status">Loading profile…</p>) : <>
          {player && <ProfileCard player={player} showPublicLink/>}
          <form className="profile-card profile-form" onSubmit={saveProfile}>
            <label htmlFor="player-name">{player ? 'Display name' : 'Username'}</label>
            <input id="player-name" required minLength={player ? 1 : 3} maxLength={player ? 40 : 20}
              pattern={player ? undefined : '[A-Za-z0-9_]{3,20}'}
              autoComplete={player ? 'nickname' : 'username'}
              autoCapitalize={player ? undefined : 'none'} spellCheck={Boolean(player)}
              aria-describedby={player ? undefined : 'username-hint'}
              value={value} onChange={event => { setValue(event.target.value); setSaved(false); }}/>
            {!player && <p id="username-hint">Use 3–20 letters, numbers, or underscores.</p>}
            <button className="primary" disabled={busy || !value.trim() || (player?.displayName === value.trim())}>
              {busy ? 'Saving…' : player ? 'Save display name' : 'Create profile'}
            </button>
            {saved && <p role="status">Profile saved.</p>}
          </form>
          <button className="secondary" disabled={busy} onClick={signOut}>Sign out</button>
        </>}
    </div>
  </Shell>;
}
