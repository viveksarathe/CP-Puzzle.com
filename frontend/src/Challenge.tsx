import { useEffect, useRef, useState } from 'react';
import { ApiError, api, emptyPlan, errorText, matchDifficultyLabels, read, save } from './api';
import type { Attempt, Entry, Feedback, Match, Plan, Puzzle, Verdict } from './api';
import { Shell } from './layout';
import type { View } from './layout';
import { PuzzleView, SolutionDetails, SubmitBar, VoteControls } from './PuzzleView';

type Snapshot = { state: Match; received: number };

function makeToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function remaining(snapshot: Snapshot, localTime: number) {
  const { state, received } = snapshot;
  const target = state.phase === 'COUNTDOWN' ? state.startsAt : state.endsAt;
  if (!target) return 0;
  const estimatedNow = Date.parse(state.serverTime) + Math.max(0, localTime - received);
  return Math.max(0, Math.ceil((Date.parse(target) - estimatedNow) / 1000));
}

function ClockDisplay({ seconds }: {seconds: number}) {
  return <p role="timer" className="match-clock">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>;
}

function MatchPuzzle({ match, token, seconds, current, refresh, exit }: {
  match: Match; token: string; seconds: number; current: Puzzle; refresh: () => Promise<void>; exit: (view: View) => void;
}) {
  const key = `match-draft:${match.code}:${match.position}`;
  const [draft, setDraft] = useState(() => read<{plan: Plan; pending?: Attempt; feedback?: Feedback}>(key, { plan: emptyPlan(current) }));
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [error, setError] = useState('');
  const { plan, pending, feedback } = draft;
  const correct = feedback?.verdict === 'CORRECT';
  const locked = seconds === 0 || correct;

  function persist(next: typeof draft) {
    save(key, next);
    setDraft(next);
  }

  function edit(plan: Plan) {
    setError('');
    persist({ plan });
  }

  async function submit() {
    if (operation.current || correct || (!pending && seconds === 0)) return;
    operation.current = true;
    setBusy(true);
    setError('');
    const attempt = pending ?? { ...plan, version: current.version, attemptId: crypto.randomUUID() };
    persist({ plan, pending: attempt });
    try {
      const result = await api<{verdict: Verdict}>(`/challenges/${match.code}/attempts/${match.position}`, 'PUT', attempt, token);
      persist({ plan, feedback: result });
      if (result.verdict === 'CORRECT') void refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) persist({ plan });
      setError(errorText(error));
    } finally {
      setBusy(false);
      operation.current = false;
    }
  }

  const bar = <SubmitBar plan={plan} busy={busy} locked={locked && !pending} retry={Boolean(pending)}
    clear={() => edit({ blockIds: [] })} submit={() => void submit()}/>;
  return <Shell view="challenge" go={view => { if (!operation.current) exit(view); }} bar={bar} exitLabel="Exit match"
    exitMessage="You have 3 minutes to resume from Home. The match timer keeps running."
    matchStatus={<><span>Puzzle {match.position} of {match.packSize}</span><ClockDisplay seconds={seconds}/></>}>
    <PuzzleView puzzle={current} position={match.position!} total={match.packSize!} friend plan={plan}
      setPlan={edit} feedback={feedback} error={error} busy={busy} locked={locked || Boolean(pending)}
      onRetry={() => edit(plan)}/>
  </Shell>;
}

function leave(view: View) {
  const query = view === 'home' ? '?view=home' : `?view=${view}`;
  window.location.replace('/' + query);
}

export function Challenge({ code }: {code: string}) {
  const storageKey = `match-token:${code}`;
  const [token, setToken] = useState(() => read(storageKey, ''));
  const [awayUntil] = useState(() => {
    const previous = read<{code: string; until: number} | null>('match-resume', null);
    return read(`match-away:${code}`, previous?.code === code ? previous.until : 0);
  });
  const [resumePending, setResumePending] = useState(awayUntil > 0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [localTime, setLocalTime] = useState(() => performance.now());
  const [pollError, setPollError] = useState('');
  const [copied, setCopied] = useState(false);
  const [invite, setInvite] = useState(window.location.origin + `/challenge/${code}`);
  const state = snapshot?.state;

  function apply(next: Match) {
    const received = performance.now();
    setSnapshot(previous => !previous || Date.parse(next.serverTime) >= Date.parse(previous.state.serverTime)
      ? { state: next, received } : previous);
    setLocalTime(received);
  }

  async function refresh() {
    try {
      apply(await api<Match>(`/challenges/${code}`, 'GET', undefined, token));
      setPollError('');
    } catch (error) { setPollError(errorText(error)); }
  }

  useEffect(() => {
    if (!resumePending) return;
    if (!token || Date.now() >= awayUntil || new URLSearchParams(location.search).get('resume') !== '1') {
      leave('home');
      return;
    }
    let active = true;
    api<Match>(`/challenges/${code}/resume`, 'POST', undefined, token).then(next => {
      if (!active) return;
      save(`match-away:${code}`, 0);
      if (read<{code: string} | null>('match-resume', null)?.code === code) save('match-resume', null);
      history.replaceState(null, '', location.pathname);
      apply(next);
      setResumePending(false);
    }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && [401, 404, 410].includes(error.status)) {
        if (read<{code: string} | null>('match-resume', null)?.code === code) save('match-resume', null);
        leave('home');
      } else setPollError(errorText(error));
    });
    return () => { active = false; };
  }, [awayUntil, code, resumePending, token]);

  useEffect(() => {
    if (resumePending || !token || state?.phase === 'FINISHED' || state?.phase === 'CANCELLED') return;
    let active = true;
    let timeout: number;
    async function poll() {
      try {
        const next = await api<Match>(`/challenges/${code}`, 'GET', undefined, token);
        if (active) { apply(next); setPollError(''); }
      } catch (error) {
        if (active) {
          setPollError(errorText(error));
          if (error instanceof ApiError && error.status === 410) {
            setSnapshot(previous => previous && {
              ...previous, state: { ...previous.state, phase: 'CANCELLED' },
            });
          }
        }
        if (error instanceof ApiError && [401, 404, 410].includes(error.status)) return;
      }
      if (active) timeout = window.setTimeout(poll, 1000);
    }
    void poll();
    return () => { active = false; window.clearTimeout(timeout); };
  }, [code, token, state?.phase, resumePending]);

  useEffect(() => {
    if (state?.phase !== 'COUNTDOWN' && state?.phase !== 'PLAYING') return;
    const timer = window.setInterval(() => setLocalTime(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, [state?.phase]);

  async function act(action: 'join' | 'ready') {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      if (action === 'ready') {
        apply(await api<Match>(`/challenges/${code}/ready`, 'POST', undefined, token));
      } else {
        const key = `pending-join:${code}`;
        const joinToken = read(key, '') || makeToken();
        save(key, joinToken);
        const entry = await api<Entry>(`/challenges/${code}/join`, 'POST', { joinToken });
        save(storageKey, entry.participantToken);
        setInvite(entry.inviteUrl);
        setToken(entry.participantToken);
        apply(entry.state);
      }
    } catch (error) { setError(errorText(error)); }
    finally { operation.current = false; setBusy(false); }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
    } catch {
      document.querySelector<HTMLInputElement>('#invite')?.select();
      setError('Select and copy the invite link.');
    }
  }

  const seconds = snapshot ? remaining(snapshot, localTime) : 0;
  const canResume = Boolean(token) && !resumePending && state?.phase !== 'FINISHED' && state?.phase !== 'CANCELLED'
    && Boolean(state);

  async function exit(view: View) {
    if (operation.current) return;
    if (!canResume) { leave(view); return; }
    operation.current = true;
    try {
      const started = Date.now();
      const result = await api<{resumeUntil: string | null; serverTime: string}>(`/challenges/${code}/exit`, 'POST', undefined, token);
      const until = result.resumeUntil ? started + Date.parse(result.resumeUntil) - Date.parse(result.serverTime) : 0;
      if (until) {
        save(`match-away:${code}`, until);
        save('match-resume', { code, until });
      }
      leave(view);
    } catch (error) {
      setError(errorText(error));
    } finally {
      operation.current = false;
    }
  }

  if (state?.phase === 'PLAYING' && state.puzzle) {
    return <>
      {error && <p className="connection-notice" role="alert">{error}</p>}
      {pollError && <p className="connection-notice" role="status">{pollError}</p>}
      <MatchPuzzle key={`${code}:${state.position}:${state.puzzle.version}`} match={state} token={token}
        seconds={seconds} current={state.puzzle} refresh={refresh} exit={exit}/>
    </>;
  }

  return <Shell view="challenge" go={exit} exitLabel={canResume ? 'Exit match' : undefined}
    exitMessage={state?.phase === 'LOBBY' ? 'You have 3 minutes to resume from Home.'
      : 'You have 3 minutes to resume from Home. The match timer keeps running.'}
    matchStatus={state?.phase === 'COUNTDOWN' || state?.phase === 'PLAYING'
      ? <><span>{state.phase === 'COUNTDOWN' ? 'Match starts in' : 'Pack complete'}</span>
        <ClockDisplay seconds={seconds}/></> : undefined}>
    {error && <p className="notice" role="alert">{error}</p>}
    {pollError && <p className="notice" role="status">{pollError}</p>}
    {!state && <>
      <h1>Friend challenge</h1>
      {token ? <>{pollError
        ? <button className="secondary" onClick={() => location.reload()}>Retry</button>
        : <p className="lede" role="status">Connecting to your match…</p>}</> : <>
        <p className="lede">Join your friend for a timed puzzle match.</p>
        <button className="primary wide section-gap" disabled={busy} onClick={() => void act('join')}>
          {busy ? 'Joining…' : 'Join match'}
        </button>
      </>}
    </>}
    {state?.phase === 'LOBBY' && <>
      <h1>Friend lobby</h1>
      <p className="tag match-settings">
        {state.difficulty && `${matchDifficultyLabels[state.difficulty]} · `}{state.durationMinutes} min
      </p>
      <p className="lede">The countdown begins when both players are ready.</p>
      <div className="progress-card">
        <label htmlFor="invite">Invite link</label>
        <input id="invite" readOnly value={invite} onFocus={event => event.target.select()}/>
        <button className="secondary" onClick={() => void copyInvite()}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
      <ul className="result-list">
        <li>You <span>{state.ready ? 'Ready' : 'Joined'}</span></li>
        <li>Friend <span>{state.friendReady ? 'Ready' : state.friendJoined ? 'Joined' : 'Waiting to join'}</span></li>
      </ul>
      <button className="primary wide" disabled={state.ready || busy} onClick={() => void act('ready')}>
        {busy ? 'Saving…' : state.ready ? 'Waiting for friend' : 'Ready'}
      </button>
    </>}
    {state?.phase === 'CANCELLED' && <button className="primary wide section-gap" onClick={() => leave('home')}>Back to home</button>}
    {state?.phase === 'COUNTDOWN' && <h1>Get ready</h1>}
    {state?.phase === 'PLAYING' && <><h1>Waiting for results</h1>
      <p className="lede">Both scores appear when time is up.</p></>}
    {state?.phase === 'FINISHED' && state.results && <>
      <h1>{({ WIN: 'You win', LOSS: 'Your friend wins', DRAW: 'Draw' })[state.results.outcome]}</h1>
      <div className="progress-card match-scores">
        <div><strong>{state.results.yourScore}</strong>You</div>
        <div><strong>{state.results.friendScore}</strong>Friend</div>
      </div>
      <h2 className="section-gap">Review puzzles</h2>
      {state.results.reviews.map(review => <details key={review.id} className="progress-card">
        <summary>{review.title}</summary><SolutionDetails solution={review.solution}/>
        <VoteControls id={review.id} version={review.version}/>
      </details>)}
      <button className="primary wide section-gap" onClick={() => leave('home')}>Back to home</button>
    </>}
  </Shell>;
}
