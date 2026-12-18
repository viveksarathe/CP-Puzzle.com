import { useEffect, useRef, useState } from 'react';
import { ApiError, api, errorText, matchDifficultyLabels } from './api';
import type { MatchDifficulty, MatchDuration, PlayerProfile } from './api';

export type FriendSettings = { difficulty: MatchDifficulty; durationMinutes: MatchDuration; puzzleCount: number };
type RecentOpponent = PlayerProfile & FriendSettings;
type Invite = RecentOpponent & {
  id: string;
  direction: 'SENT' | 'RECEIVED';
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED' | 'FINISHED';
  code?: string;
};
type Inbox = { invites: Invite[]; recent: RecentOpponent[] };
const base = '/me/friend-invites';

function matchUrl(code: string, from: 'home' | 'friend') {
  return `/friend-match/${encodeURIComponent(code)}?resume=1&from=${from}`;
}

export function FriendInvites({ settings, initialOpponent = '', chooseSettings }: {
  settings?: FriendSettings;
  initialOpponent?: string;
  chooseSettings?: (settings: FriendSettings) => void;
}) {
  const [inbox, setInbox] = useState<Inbox>({ invites: [], recent: [] });
  const [username, setUsername] = useState(initialOpponent);
  const [selected, setSelected] = useState<PlayerProfile>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [availability, setAvailability] = useState<'loading' | 'available' | 'unavailable'>('loading');
  const unavailable = availability === 'unavailable';
  const returnView = settings ? 'friend' : 'home';
  const operation = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    if (!import.meta.env.VITE_GOOGLE_CLIENT_ID || unavailable) return;
    let active = true;
    let timeout: number;
    async function poll() {
      if (!operation.current && document.visibilityState === 'visible') {
        const currentRevision = revision.current;
        try {
          const next = await api<Inbox>(base);
          if (active && currentRevision === revision.current) {
            setInbox(next);
            setAvailability('available');
          }
        } catch (error) {
          if (active && error instanceof ApiError && [401, 403].includes(error.status)) setAvailability('unavailable');
        }
      }
      if (active) timeout = window.setTimeout(poll, 5000);
    }
    void poll();
    return () => { active = false; window.clearTimeout(timeout); };
  }, [unavailable]);

  async function run(action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    revision.current++;
    setBusy(true);
    setStatus('');
    setError('');
    try { await action(); }
    catch (error) { setError(errorText(error)); }
    finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function updateInvite(invite: Invite) {
    setInbox(current => ({ ...current, invites: [invite, ...current.invites.filter(item => item.id !== invite.id)] }));
  }

  function respond(invite: Invite, action: 'accept' | 'decline' | 'cancel') {
    void run(async () => {
      const updated = await api<Invite>(`${base}/${invite.id}/${action}`, 'POST');
      updateInvite(updated);
      if (action === 'accept' && updated.code) location.assign(matchUrl(updated.code, returnView));
    });
  }

  if (availability !== 'available') {
    return settings && unavailable
      ? <p className="section-gap lede"><a href="/account">Sign in and set up your profile</a> to invite by username.</p>
      : null;
  }

  const invites = settings ? inbox.invites : inbox.invites.filter(invite => invite.status === 'PENDING' || invite.status === 'ACCEPTED');
  return <>
    {settings && <section className="progress-card friend-invite-panel">
      <h2>Invite by username</h2>
      <form className="profile-form" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          if (selected) {
            const invite = await api<Invite>(base, 'POST', { ...settings, username: selected.username });
            updateInvite(invite);
            setStatus(`Invite sent to @${selected.username}.`);
            setSelected(undefined);
            setUsername('');
          } else {
            const handle = username.trim().replace(/^@/, '');
            setSelected(await api<PlayerProfile>('/profiles/' + encodeURIComponent(handle)));
          }
        });
      }}>
        <label htmlFor="friend-username">Friend’s username</label>
        <input id="friend-username" value={username} placeholder="@username" autoCapitalize="none" spellCheck={false}
          maxLength={21} required disabled={busy} onChange={event => {
            setUsername(event.target.value);
            setSelected(undefined);
          }}/>
        {selected && <p>{selected.displayName} · @{selected.username}</p>}
        <button className="primary" disabled={busy || !username.trim()}>{selected ? 'Send invite' : 'Find player'}</button>
      </form>
      {inbox.recent.length > 0 && <>
        <h3>Recent opponents</h3>
        <div className="actions">
          {inbox.recent.map(opponent => <button key={opponent.username} className="secondary" disabled={busy} onClick={() => {
            chooseSettings?.(opponent);
            setUsername(opponent.username);
            setSelected(opponent);
            setError('');
            setStatus('');
          }}>@{opponent.username}</button>)}
        </div>
      </>}
    </section>}
    {status && <p className="notice" role="status">{status}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {invites.length > 0 && <section className="section-gap">
      <h2>Friend invites</h2>
      {invites.map(invite => <div className="progress-card friend-invite-panel" key={invite.id}>
        <h3>{invite.direction === 'SENT' ? 'To' : 'From'} @{invite.username}</h3>
        <p className="lede">{matchDifficultyLabels[invite.difficulty]} · {invite.durationMinutes} min · {invite.puzzleCount ?? 5} {invite.puzzleCount === 1 ? 'puzzle' : 'puzzles'}</p>
        {invite.status === 'PENDING' ? <div className="actions">
          {invite.direction === 'RECEIVED' ? <>
            <button className="primary" disabled={busy} onClick={() => respond(invite, 'accept')}>Accept</button>
            <button className="secondary" disabled={busy} onClick={() => respond(invite, 'decline')}>Decline</button>
          </> : <>
            <span>Waiting for reply</span>
            <button className="secondary" disabled={busy} onClick={() => respond(invite, 'cancel')}>Cancel</button>
          </>}
        </div> : invite.status === 'ACCEPTED' && invite.code
          ? <a className="primary" href={matchUrl(invite.code, returnView)}>Open match</a>
          : <p>{invite.status[0] + invite.status.slice(1).toLowerCase()}</p>}
      </div>)}
    </section>}
  </>;
}
