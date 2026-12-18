import { useEffect, useRef, useState } from 'react';
import { ApiError, api, emptyPlan, errorText, guestId, matchDifficultyLabels, read, save } from './api';
import type { Attempt, Entry, Feedback, Match, Plan, Puzzle, Scorecard, ScoringRules, Verdict } from './api';
import { FeedbackLink, Shell } from './layout';
import type { View } from './layout';
import { PuzzleView, SolutionDetails, SubmitBar, VoteControls } from './PuzzleView';

type Snapshot = { state: Match; received: number };

function puzzleCountLabel(count = 5) {
  return `${count} ${count === 1 ? 'puzzle' : 'puzzles'}`;
}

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

function LiveMatchStatus({ match, seconds }: {match: Match; seconds: number}) {
  const live = match.liveScore;
  if (!live) return <><span>{match.position ? `Puzzle ${match.position} of ${match.packSize}` : 'Pack complete'}</span>
    <ClockDisplay seconds={seconds}/></>;
  const scoredIn = match.scoringRules ? 'pts' : 'solves';
  return <div className="live-scoreboard" role="group" aria-label="Live match scores">
    <div><strong>You · {live.you.score} {scoredIn}</strong><small>{live.you.solved}/{match.packSize} solved</small></div>
    <ClockDisplay seconds={seconds}/>
    <div><strong>Opponent · {live.opponent.score} {scoredIn}</strong>
      <small>{live.opponent.solved}/{match.packSize} solved</small></div>
  </div>;
}

function MatchScore({ name, score, breakdown, rules }: {
  name: string; score: number; breakdown?: Scorecard | null; rules?: ScoringRules | null;
}) {
  return <div>
    <strong>{score}</strong>{name}
    {breakdown && rules && <ul className="match-breakdown">
      <li>{breakdown.solved} solved · +{breakdown.solvePoints}</li>
      <li>{breakdown.firstSolves} first solves · +{breakdown.firstSolves * rules.firstSolveBonus}</li>
      <li>{breakdown.missed} unsuccessful · {breakdown.missed ? '−' + breakdown.missed * rules.missPenalty : '0'}</li>
    </ul>}
  </div>;
}

function MatchPuzzle({ match, matchPath, token, seconds, current, refresh, exit, exitView }: {
  match: Match; matchPath: string; token: string; seconds: number; current: Puzzle; refresh: () => Promise<void>;
  exit: (view: View) => void; exitView: View;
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
      const result = await api<{verdict: Verdict}>(`${matchPath}/attempts/${match.position}`, 'PUT', attempt, token);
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
  return <Shell view="challenge" layout="workspace" go={view => { if (!operation.current) exit(view); }} bar={bar} exitLabel="Exit match" exitView={exitView}
    exitMessage="You have 3 minutes to resume from Home. The match timer keeps running."
    matchStatus={<LiveMatchStatus match={match} seconds={seconds}/>}>
    <PuzzleView puzzle={current} position={match.position!} total={match.packSize!} friend plan={plan}
      setPlan={edit} feedback={feedback} error={error} busy={busy} locked={locked || Boolean(pending)}
      onRetry={() => edit(plan)}/>
  </Shell>;
}

function leave(view: View, match?: Match) {
  const query = new URLSearchParams({ view });
  if (view === 'friend' && match) {
    query.set('difficulty', match.difficulty ?? 'MIXED');
    query.set('minutes', String(match.durationMinutes));
    query.set('puzzles', String(match.puzzleCount ?? 5));
    if (match.opponentUsername) query.set('opponent', match.opponentUsername);
  }
  window.location.replace('/?' + query);
}

export function Challenge({ code, accountMatch }: {code: string; accountMatch: boolean}) {
  const matchPath = (accountMatch ? "/me/challenges/" : "/challenges/") + code;
  const storageKey = `match-token:${code}`;
  const [token, setToken] = useState(() => accountMatch ? '' : read(storageKey, ''));
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const canConnect = accountMatch || Boolean(token);
  const [awayUntil] = useState(() => {
    const previous = read<{code: string; until: number} | null>('match-resume', null);
    return read(`match-away:${code}`, previous?.code === code ? previous.until : 0);
  });
  const resumeRequested = new URLSearchParams(location.search).get("resume") === "1";
  const exitView = new URLSearchParams(location.search).get('from') === 'friend' ? 'friend' : 'home';
  const [resumePending, setResumePending] = useState(awayUntil > 0 || (accountMatch && resumeRequested));
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [localTime, setLocalTime] = useState(() => performance.now());
  const [pollError, setPollError] = useState('');
  const [copied, setCopied] = useState(false);
  const [invite, setInvite] = useState(window.location.origin + `/challenge/${code}`);
  const state = snapshot?.state;
  const [preview, setPreview] = useState<Pick<Match, 'difficulty' | 'durationMinutes' | 'puzzleCount'>>();

  useEffect(() => {
    if (token || accountMatch) return;
    let active = true;
    api<Pick<Match, 'difficulty' | 'durationMinutes' | 'puzzleCount'>>(`/challenges/${code}/preview`).then(settings => {
      if (active) setPreview(settings);
    }).catch(error => { if (active) setError(errorText(error)); });
    return () => { active = false; };
  }, [accountMatch, code, token]);

  function apply(next: Match) {
    const received = performance.now();
    setSnapshot(previous => {
      if (previous?.state.phase === 'FINISHED' || previous?.state.phase === 'CANCELLED') return previous;
      return !previous || Date.parse(next.serverTime) >= Date.parse(previous.state.serverTime)
        ? { state: next, received } : previous;
    });
    setLocalTime(received);
  }

  async function refresh() {
    try {
      apply(await api<Match>(matchPath, 'GET', undefined, token));
      setPollError('');
    } catch (error) { setPollError(errorText(error)); }
  }

  useEffect(() => {
    if (!resumePending) return;
    if (!canConnect || (awayUntil > 0 && Date.now() >= awayUntil) || !resumeRequested) {
      leave('home');
      return;
    }
    let active = true;
    api<Match>(matchPath + "/resume", 'POST', undefined, token).then(next => {
      if (!active) return;
      save(`match-away:${code}`, 0);
      if (read<{code: string} | null>('match-resume', null)?.code === code) save('match-resume', null);
      const url = new URL(location.href);
      url.searchParams.delete('resume');
      history.replaceState(null, '', url);
      apply(next);
      setResumePending(false);
    }).catch(error => {
      if (!active) return;
      if (accountMatch && error instanceof ApiError && error.status === 401) {
        setNeedsSignIn(true);
        setResumePending(false);
      } else if (error instanceof ApiError && [401, 404, 410].includes(error.status)) {
        if (read<{code: string} | null>('match-resume', null)?.code === code) save('match-resume', null);
        leave('home');
      } else setPollError(errorText(error));
    });
    return () => { active = false; };
  }, [accountMatch, awayUntil, canConnect, code, matchPath, resumePending, resumeRequested, token]);

  useEffect(() => {
    if (resumePending || needsSignIn || !canConnect || state?.phase === 'FINISHED' || state?.phase === 'CANCELLED') return;
    let active = true;
    let timeout: number;
    async function poll() {
      try {
        const next = await api<Match>(matchPath, 'GET', undefined, token);
        if (active) { apply(next); setPollError(''); }
      } catch (error) {
        if (active) {
          if (accountMatch && error instanceof ApiError && error.status === 401) {
            setNeedsSignIn(true);
            setSnapshot(undefined);
            setPollError('');
            return;
          }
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
  }, [accountMatch, canConnect, matchPath, needsSignIn, token, state?.phase, resumePending]);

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
        apply(await api<Match>(matchPath + "/ready", 'POST', accountMatch ? { guestId: guestId() } : undefined, token));
      } else {
        const key = `pending-join:${code}`;
        const joinToken = read(key, '') || makeToken();
        save(key, joinToken);
        const entry = await api<Entry>(`/me/play/challenges/${code}/join`, 'POST', { joinToken, guestId: guestId() });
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

  async function shareInvite() {
    if (!state) return;
    const difficulty = state.difficulty ? matchDifficultyLabels[state.difficulty] : 'puzzle';
    try {
      await navigator.share({ title: 'CP Puzzles match',
        text: `Join my ${state.durationMinutes}-minute ${difficulty} match with ${puzzleCountLabel(state.puzzleCount)}.`, url: invite });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copyInvite();
    }
  }

  const seconds = snapshot ? remaining(snapshot, localTime) : 0;
  const canResume = canConnect && !resumePending && state?.phase !== 'FINISHED' && state?.phase !== 'CANCELLED'
    && Boolean(state);

  async function exit(view: View) {
    if (operation.current) return;
    if (!canResume) { leave(view, state); return; }
    operation.current = true;
    try {
      const started = Date.now();
      const result = await api<{resumeUntil: string | null; serverTime: string}>(matchPath + "/exit", 'POST', undefined, token);
      const until = result.resumeUntil ? started + Date.parse(result.resumeUntil) - Date.parse(result.serverTime) : 0;
      if (until) {
        save(`match-away:${code}`, until);
        save('match-resume', { code, until, accountMatch });
      }
      leave(view, state);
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
      <MatchPuzzle key={`${code}:${state.position}:${state.puzzle.version}`} match={state} matchPath={matchPath} token={token}
        seconds={seconds} current={state.puzzle} refresh={refresh} exit={exit} exitView={exitView}/>
    </>;
  }

  return <Shell view="challenge" go={exit} exitLabel={canResume ? 'Exit match' : undefined} exitView={exitView}
    exitMessage={state?.phase === 'LOBBY' ? 'You have 3 minutes to resume from Home.'
      : 'You have 3 minutes to resume from Home. The match timer keeps running.'}
    matchStatus={state?.phase === 'PLAYING' ? <LiveMatchStatus match={state} seconds={seconds}/>
      : state?.phase === 'COUNTDOWN' ? <><span>Match starts in</span><ClockDisplay seconds={seconds}/></> : undefined}>
    {error && <p className="notice" role="alert">{error}</p>}
    {pollError && <p className="notice" role="status">{pollError}</p>}
    {!state && <>
      <h1>Friend challenge</h1>
      {needsSignIn ? <a className="secondary wide section-gap" href="/account">Sign in to join</a> :
        canConnect ? <>{pollError
        ? <button className="secondary" onClick={() => location.reload()}>Retry</button>
        : <p className="lede" role="status">Connecting to your match…</p>}</> : <>
        {preview ? <p className="tag match-settings">{preview.difficulty && matchDifficultyLabels[preview.difficulty] + ' · '}{preview.durationMinutes} min · {puzzleCountLabel(preview.puzzleCount)}</p>
          : !error && <p className="lede" role="status">Loading invite…</p>}
        <button className="primary wide section-gap" disabled={busy || !preview} onClick={() => void act('join')}>
          {busy ? 'Joining…' : 'Join match'}
        </button>
      </>}
    </>}
    {state?.phase === 'LOBBY' && <>
      <h1>Friend lobby</h1>
      <p className="tag match-settings">
        {state.difficulty && `${matchDifficultyLabels[state.difficulty]} · `}{state.durationMinutes} min · {puzzleCountLabel(state.puzzleCount)}
      </p>
      <p className="lede">The countdown begins when both players are ready.</p>
      {state.scoringRules && <p className="lede">
        Per solve: Easy +{state.scoringRules.easyPoints}, Medium +{state.scoringRules.mediumPoints},
        Hard +{state.scoringRules.hardPoints}. Earn +{state.scoringRules.firstSolveBonus} for solving a puzzle first.
        Each incorrect or unreviewed submission costs {state.scoringRules.missPenalty} points. Highest total wins.
      </p>}
      {!accountMatch && !state.friendJoined && <div className="progress-card">
        <label htmlFor="invite">Invite link</label>
        <input id="invite" readOnly value={invite} onFocus={event => event.target.select()}/>
        <div className="actions">
          {typeof navigator.share === 'function' && <button className="primary" onClick={() => void shareInvite()}>Share invite</button>}
          <button className="secondary" onClick={() => void copyInvite()}>Copy link</button>
          {copied && <span role="status">Link copied</span>}
        </div>
      </div>}
      <ul className="result-list">
        <li>You <span>{state.ready ? 'Ready' : 'Joined'}</span></li>
        <li>{state.opponentUsername ? '@' + state.opponentUsername : 'Friend'} <span>{state.friendReady ? 'Ready' : state.friendJoined ? 'Joined' : 'Waiting to join'}</span></li>
      </ul>
      <button className="primary wide" disabled={state.ready || busy} onClick={() => void act('ready')}>
        {busy ? 'Saving…' : state.ready ? 'Waiting for friend' : 'Ready'}
      </button>
    </>}
    {state?.phase === 'CANCELLED' && <button className="primary wide section-gap" onClick={() => leave('home')}>Back to home</button>}
    {state?.phase === 'COUNTDOWN' && <h1>Get ready</h1>}
    {state?.phase === 'PLAYING' && <><h1>Waiting for results</h1>
      <p className="lede">Results appear when your friend finishes or time runs out.</p></>}
    {state?.phase === 'FINISHED' && state.results && <>
      <h1>{({ WIN: 'You win', LOSS: 'Your friend wins', DRAW: 'Draw' })[state.results.outcome]}</h1>
      <div className="progress-card match-scores">
        <MatchScore name="You" score={state.results.yourScore} breakdown={state.results.yourBreakdown} rules={state.scoringRules}/>
        <MatchScore name="Friend" score={state.results.friendScore} breakdown={state.results.friendBreakdown} rules={state.scoringRules}/>
      </div>
      <h2 className="section-gap">Review puzzles</h2>
      {state.results.reviews.map(review => <details key={review.id} className="progress-card">
        <summary>{review.title}</summary><SolutionDetails solution={review.solution}/>
        <VoteControls id={review.id} version={review.version}/>
      </details>)}
      <div className="actions section-gap">
        <a className="primary" href={'/?' + new URLSearchParams({
          view: 'friend', difficulty: state.difficulty ?? 'MIXED', minutes: String(state.durationMinutes),
          puzzles: String(state.puzzleCount ?? state.packSize ?? 5),
          ...(state.opponentUsername ? { opponent: state.opponentUsername } : {}),
        })}>Rematch</a>
        <button className="secondary" onClick={() => leave('home')}>Back to home</button>
      </div>
      <FeedbackLink/>
    </>}
  </Shell>;
}
