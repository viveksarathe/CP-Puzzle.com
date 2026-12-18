import { useEffect, useRef, useState } from 'react';
import { api, emptyPlan, errorText, guestId, matchDifficultyLabels, read, resumeWindowMs, save } from './api';
import type { Entry, Feedback, MatchDifficulty, MatchDuration, Plan, Puzzle, Solution, Summary } from './api';
import { FeedbackLink, Shell, Tile } from './layout';
import type { View } from './layout';
import { PuzzleView, SubmitBar } from './PuzzleView';
import { FriendInvites } from './FriendInvites';
import { InstallApp } from './InstallApp';
import { DailyPlay } from './DailyPlay';
import { dailyDraft, dailyUrl, solvesThisWeek, useToday } from './daily';

type Outcome = 'first' | 'retry' | 'revealed';
interface Round {
  pack: Puzzle[];
  index: number;
  plan: Plan;
  feedback?: Feedback;
  solution?: Solution;
  missed: boolean;
  outcome?: Outcome;
  outcomes: Outcome[];
}
interface Progress {
  rounds: number;
  solved: number;
  first: number;
  round?: Round;
}

const emptyProgress: Progress = { rounds: 0, solved: 0, first: 0 };
const difficulties = ['Easy', 'Medium', 'Hard'];

function randomOrder<T>(items: T[]): T[] {
  const ordered = [...items];
  for (let i = ordered.length - 1; i > 0; i--) {
    const pick = Math.floor(Math.random() * (i + 1));
    [ordered[i], ordered[pick]] = [ordered[pick], ordered[i]];
  }
  return ordered;
}

export function Solo({ initialView, initialPuzzle }: {initialView: View; initialPuzzle: string | null}) {
  const [activeDaily, setActiveDaily] = useState<{ date?: string } | null>(() => {
    const params = new URLSearchParams(location.search);
    const date = params.get('daily');
    if (date !== null) return { date };
    return params.get('view') === 'daily' ? {} : null;
  });
  const [progress, setProgress] = useState(() => read('progress', emptyProgress));
  const [puzzleResumeUntil, setPuzzleResumeUntil] = useState(() => read('puzzle-resume-until', 0));
  const [matchResume] = useState(() => read<{code: string; until: number; accountMatch?: boolean} | null>('match-resume', null));
  const [now, setNow] = useState(Date.now);
  const [view, setView] = useState<View>(initialView);
  const [puzzleExitView, setPuzzleExitView] = useState<View>(initialView);
  const [mode, setMode] = useState<'quick' | 'topics'>('quick');
  const [catalog, setCatalog] = useState<Summary[]>([]);
  const [matchDifficulty, setMatchDifficulty] = useState<MatchDifficulty>(() => {
    const requested = new URLSearchParams(location.search).get('difficulty');
    return requested && Object.hasOwn(matchDifficultyLabels, requested) ? requested as MatchDifficulty : 'MIXED';
  });
  const [matchDuration, setMatchDuration] = useState<MatchDuration>(() => {
    const requested = Number(new URLSearchParams(location.search).get('minutes'));
    return requested === 5 || requested === 10 ? requested : 3;
  });
  const [matchPuzzleCount, setMatchPuzzleCount] = useState(() => {
    const requested = Number(new URLSearchParams(location.search).get('puzzles'));
    return Number.isInteger(requested) && requested >= 1 && requested <= 10 ? requested : 5;
  });
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [error, setError] = useState('');
  const round = progress.round;
  const puzzle = round?.pack[round.index];
  const canResumePuzzle = Boolean(puzzle && puzzleResumeUntil > now);
  const canResumeMatch = matchResume && matchResume.until > now;
  const { today, unavailable: dailyUnavailable, retry: retryDaily } = useToday(!activeDaily &&
    (view === 'home' || view === 'progress'));

  useEffect(() => {
    const deadlines = [puzzleResumeUntil, matchResume?.until ?? 0].filter(deadline => deadline > now);
    if (!deadlines.length) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(...deadlines) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [now, puzzleResumeUntil, matchResume]);

  function savePuzzleResume(until: number) {
    save('puzzle-resume-until', until);
    setPuzzleResumeUntil(until);
    setNow(Date.now());
  }

  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [view, puzzle?.id, activeDaily]);

  function update(next: Progress) {
    save('progress', next);
    setProgress(next);
  }

  function patchRound(changes: Partial<Round>) {
    if (round) update({ ...progress, round: { ...round, ...changes } });
  }

  function go(next: View) {
    if (operation.current) return;
    if (view === 'play' && puzzle && next !== 'play') {
      savePuzzleResume(Date.now() + resumeWindowMs);
      window.history.replaceState(null, '', '/?' + new URLSearchParams({ view: next }));
    }
    if (next === 'play' && puzzleResumeUntil) {
      if (Date.now() >= puzzleResumeUntil) {
        setNow(Date.now());
        return;
      }
      savePuzzleResume(0);
    }
    if (next === 'play' && view !== 'play') setPuzzleExitView(view);
    setError('');
    setView(next);
  }

  async function run(action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (error) { setError(errorText(error)); }
    finally { operation.current = false; setBusy(false); }
  }

  function startPack(puzzles: Puzzle[]) {
    savePuzzleResume(0);
    setPuzzleExitView(view);
    const next: Round = { pack: puzzles, index: 0, plan: emptyPlan(puzzles[0]), missed: false, outcomes: [] };
    update({ ...progress, round: next });
    setView('play');
  }

  function openPuzzle(id: string) {
    void run(async () => {
      const opened = await api<Puzzle>(`/puzzles/${encodeURIComponent(id)}`);
      window.history.replaceState(null, '', '/');
      startPack([opened]);
    });
  }

  useEffect(() => {
    if (activeDaily) return;
    if (initialPuzzle) openPuzzle(initialPuzzle);
    else if (initialView === 'library' || initialView === 'topics') loadCatalog(initialView);
  }, []);

  function begin(topic?: string) {
    void run(async () => {
      const query = topic ? `?topic=${encodeURIComponent(topic)}` : '';
      const catalog = randomOrder(await api<Summary[]>(`/puzzles${query}`));
      const builds = catalog.filter(item => item.type === 'BUILD').slice(0, 2);
      const pack = topic ? catalog.slice(0, 1) :
        [...builds, ...catalog.filter(item => !builds.includes(item)).slice(0, 3 - builds.length)];
      if (!pack.length) throw new Error('No published puzzles are available for this round.');
      const puzzles = await Promise.all(pack.map(item => api<Puzzle>(`/puzzles/${item.id}?version=${item.version}`)));
      startPack(puzzles);
    });
  }

  function loadCatalog(next: 'topics' | 'library') {
    void run(async () => {
      setView(next);
      setCatalog(await api<Summary[]>('/puzzles'));
    });
  }

  function createMatch() {
    void run(async () => {
      const entry = await api<Entry>('/me/play/challenges', 'POST', {
        difficulty: matchDifficulty, durationMinutes: matchDuration, puzzleCount: matchPuzzleCount, guestId: guestId(),
      });
      save(`match-token:${entry.state.code}`, entry.participantToken);
      window.location.assign(`/challenge/${entry.state.code}?from=friend`);
    });
  }

  function edit(plan: Plan) {
    setError('');
    patchRound({ plan, feedback: undefined });
  }

  function submit() {
    if (!round || !puzzle || round.outcome) return;
    void run(async () => {
      const feedback = await api<Feedback>(`/me/play/puzzles/${puzzle.id}/attempts`, 'POST', {
        ...round.plan, version: puzzle.version, guestId: guestId(),
      });
      if (feedback.verdict === 'CORRECT') {
        patchRound({ feedback, outcome: round.missed ? 'retry' : 'first' });
      } else {
        patchRound({ feedback, missed: true });
      }
    });
  }

  function reveal() {
    if (!round || !puzzle) return;
    void run(async () => {
      const solution = await api<Solution>(`/puzzles/${puzzle.id}/solution?version=${puzzle.version}`);
      patchRound({ solution, outcome: 'revealed' });
    });
  }

  function advance() {
    if (!round?.outcome || operation.current) return;
    const index = round.index + 1;
    const next = round.pack[index];
    const finished = !next;
    update({
      rounds: progress.rounds + Number(finished),
      solved: progress.solved + Number(round.outcome !== 'revealed'),
      first: progress.first + Number(round.outcome === 'first'),
      round: { pack: round.pack, index, outcomes: [...round.outcomes, round.outcome], missed: false,
        plan: next ? emptyPlan(next) : { blockIds: [] } },
    });
    if (finished) setView('results');
  }

  if (activeDaily) return <DailyPlay date={activeDaily.date} go={next => {
    window.history.replaceState(null, '', next === 'home' ? '/' : '/?' + new URLSearchParams({ view: next }));
    setActiveDaily(null);
    go(next);
  }}/>;

  const todayDraft = today && dailyDraft(today.date);
  const actions = view === 'play' && puzzle && round && (round.outcome
    ? <button className="primary" onClick={advance}>{round.index === round.pack.length - 1 ? 'View results' : 'Next puzzle'}</button>
    : <SubmitBar plan={round.plan} busy={busy} clear={() => edit({ blockIds: [] })} submit={submit}/>);

  return <Shell view={view} go={go} bar={actions} exitLabel={view === 'play' && puzzle ? 'Exit puzzle' : undefined} exitView={puzzleExitView}
    layout={view === 'home' ? 'home' : view === 'play' && puzzle ? 'workspace' : undefined}
    exitMessage="You have 3 minutes to resume this puzzle from Home.">
    {busy && view !== 'play' && <p className="notice" role="status">Contacting the server…</p>}
    {error && view !== 'play' && <p className="notice" role="alert">{error}</p>}
    {error && initialPuzzle && location.search && view === 'home' &&
      <button className="secondary" disabled={busy} onClick={() => openPuzzle(initialPuzzle)}>Retry loading puzzle</button>}
    {view === 'home' && <div className="home-layout">
      {(canResumeMatch || canResumePuzzle) && <section className="home-resume" aria-labelledby="home-resume-title">
        <h2 id="home-resume-title">Pick up where you left off</h2>
        {canResumeMatch &&
          <a className="home-resume-action" href={`/${matchResume.accountMatch ? 'friend-match' : 'challenge'}/${matchResume.code}?resume=1&from=home`} onClick={event => {
            if (Date.now() < matchResume.until) return;
            event.preventDefault();
            setNow(Date.now());
          }}><span><strong>Resume friend match</strong><small>The match timer keeps running</small></span><span aria-hidden="true">→</span></a>}
        {canResumePuzzle && <button className="home-resume-action" type="button" disabled={busy} onClick={() => go('play')}>
          <span><strong>Resume puzzle</strong><small>{puzzle?.title}</small></span><span aria-hidden="true">→</span>
        </button>}
      </section>}
      <section className="home-hero">
        <div className="home-intro">
          <h1 tabIndex={-1}>Train your <span>code instinct.</span></h1>
          <p>Think faster. Choose the right algorithm. Outsolve your friends.</p>
        </div>
        <div className="home-pipeline" role="img"
          aria-label="When searching a list, choose binary search if it is sorted or a linear scan if it is unsorted.">
          <code className="home-pipeline-question">Sorted?</code>
          <div className="home-pipeline-choices">
            <div><span>Yes →</span><code>Binary search</code></div>
            <div><span>No →</span><code>Linear scan</code></div>
          </div>
        </div>
        <div className="home-quick">
          <button className="primary" type="button" onClick={() => begin()} disabled={busy}>
            Quick Play <span aria-hidden="true">→</span>
          </button>
          <small>3 puzzles · No timer</small>
        </div>
      </section>
      <p className="home-brand-line">No laptop. No IDE. Just your brain.</p>
      <section className="home-daily" aria-labelledby="home-daily-title">
        <h2 id="home-daily-title">Daily Puzzle</h2>
        {today ? <>
          <p>{today.puzzle.title} · {today.puzzle.difficulty}</p>
          <button className="secondary" type="button" disabled={busy} onClick={() => {
            window.history.replaceState(null, '', dailyUrl(today.date));
            setActiveDaily({ date: today.date });
          }}>
            {todayDraft?.result ? 'View result' : todayDraft ? 'Continue puzzle' : 'Take today’s challenge'}
          </button>
        </> : dailyUnavailable
          ? <button className="secondary" onClick={retryDaily}>Retry loading Daily Puzzle</button>
          : <p role="status">Loading today’s puzzle…</p>}
      </section>
      <div className="home-social">
        <button className="home-friend" type="button" onClick={() => go('friend')} disabled={busy}>
          <span className="home-friend-icon" aria-hidden="true">⇄</span>
          <span><strong>Challenge a Friend</strong><small>Outthink your friends in real-time 1v1 duels.</small></span>
          <span aria-hidden="true">→</span>
        </button>
        <FriendInvites key="home"/>
      </div>
      <section className="home-practice" aria-labelledby="home-practice-title">
        <h2 id="home-practice-title">Practice</h2>
        <div className="home-practice-grid">
          <button type="button" disabled={busy} onClick={() => loadCatalog('library')}>
            <strong>Browse puzzles</strong><small>Pick a difficulty</small>
          </button>
          <button type="button" disabled={busy} onClick={() => loadCatalog('topics')}>
            <strong>Practice by topic</strong><small>Pick a technique</small>
          </button>
        </div>
      </section>
    </div>}
    <div className="home-utilities" hidden={view !== 'home'}>
      <InstallApp onHome={view === 'home'}/>
      {view === 'home' && <FeedbackLink/>}
    </div>
    {view === 'friend' && <>
      <h1 tabIndex={-1}>Challenge a Friend</h1>
      <p className="lede">Both players get the same puzzles and time limit. Puzzles either player has already solved are skipped.</p>
      <form onSubmit={event => { event.preventDefault(); createMatch(); }}>
        <fieldset className="options" disabled={busy}>
          <legend>Difficulty</legend>
          <div className="match-options">
            {(Object.keys(matchDifficultyLabels) as MatchDifficulty[]).map(difficulty =>
              <label className="option match-option" key={difficulty}>
                <input type="radio" name="difficulty" checked={matchDifficulty === difficulty}
                  onChange={() => setMatchDifficulty(difficulty)}/>
                {matchDifficultyLabels[difficulty]}
              </label>)}
          </div>
        </fieldset>
        <fieldset className="options" disabled={busy}>
          <legend>Number of puzzles</legend>
          <div className="actions">
            <button className="secondary" type="button" aria-label="Fewer puzzles"
              disabled={matchPuzzleCount === 1} onClick={() => setMatchPuzzleCount(count => Math.max(1, count - 1))}>−</button>
            <output className="match-count-value" aria-label="Selected puzzle count">{matchPuzzleCount}</output>
            <button className="secondary" type="button" aria-label="More puzzles"
              disabled={matchPuzzleCount === 10} onClick={() => setMatchPuzzleCount(count => Math.min(10, count + 1))}>+</button>
          </div>
        </fieldset>
        <fieldset className="options" disabled={busy}>
          <legend>Time limit</legend>
          <div className="match-options">
            {([3, 5, 10] as const).map(minutes => <label className="option match-option" key={minutes}>
              <input type="radio" name="duration" checked={matchDuration === minutes}
                onChange={() => setMatchDuration(minutes)}/>
              {minutes} min
            </label>)}
          </div>
        </fieldset>
        <button className="primary wide" type="submit" disabled={busy}>{busy ? 'Creating invite…' : 'Create invite link'}</button>
      </form>
      <FriendInvites key="friend" settings={{ difficulty: matchDifficulty, durationMinutes: matchDuration, puzzleCount: matchPuzzleCount }}
        initialOpponent={new URLSearchParams(location.search).get('opponent') ?? ''}
        chooseSettings={settings => {
          setMatchDifficulty(settings.difficulty);
          setMatchDuration(settings.durationMinutes);
          setMatchPuzzleCount(settings.puzzleCount ?? 5);
        }}/>
    </>}
    {view === 'menu' && <>
      <h1 tabIndex={-1}>New round</h1><p className="lede">Choose how you want to practice.</p>
      <div className="menu section-gap">
        <Tile title="Quick Play" subtitle="Three puzzles · No timer" symbol="{ }" disabled={busy}
          pressed={mode === 'quick'} action={() => setMode('quick')}/>
        <Tile title="Practice by topic" subtitle="Pick one puzzle to work through" symbol="▤" disabled={busy}
          pressed={mode === 'topics'} action={() => setMode('topics')}/>
      </div>
      <button className="primary wide section-gap" disabled={busy} onClick={() => mode === 'quick' ? begin() : loadCatalog('topics')}>
        {mode === 'quick' ? 'Start round' : 'Choose topic'}
      </button>
      <div className="menu">
        <Tile title="Browse puzzles" subtitle="Choose an individual puzzle by difficulty" symbol="▦"
          disabled={busy} action={() => loadCatalog('library')}/>
      </div>
    </>}
    {view === 'topics' && <>
      <h1 tabIndex={-1}>Practice by topic</h1>
      <div className="menu section-gap">{[...new Set(catalog.map(item => item.topic))].sort().map(topic => <Tile key={topic} title={topic} subtitle="Start one puzzle"
        symbol="▤" disabled={busy} action={() => begin(topic)}/>)}</div>
      {!busy && !catalog.length && <button className="secondary" onClick={() => loadCatalog('topics')}>Reload topics</button>}
    </>}
    {view === 'library' && <>
      <h1 tabIndex={-1}>Browse puzzles</h1>
      {catalog.length > 0 && difficulties.map(difficulty => <section key={difficulty} className="section-gap">
        <h2>{difficulty}</h2>
        <div className="menu">{catalog.filter(item => item.difficulty === difficulty).map(item =>
          <Tile key={item.id} title={item.title} subtitle={item.topic} symbol="{ }" disabled={busy}
            action={() => openPuzzle(item.id)}/>)}</div>
      </section>)}
      {!busy && !catalog.length && <button className="secondary" onClick={() => loadCatalog('library')}>Reload puzzles</button>}
    </>}
    {view === 'progress' && <>
      <h1 tabIndex={-1}>Your progress</h1><p className="lede">Practice on this device.</p>
      <div className="progress-card">
        {today && <strong>{solvesThisWeek(today.currentDate)}</strong>}
        Daily puzzles solved this week
        {!today && (dailyUnavailable
          ? <div className="actions"><button className="secondary" onClick={retryDaily}>Retry</button></div>
          : <p role="status">Loading this week’s progress…</p>)}
      </div>
      <div className="progress-card"><strong>{progress.solved}</strong>Puzzles solved</div>
      <div className="progress-card"><strong>{progress.first}</strong>Solved on first try</div>
      <div className="progress-card"><strong>{progress.rounds}</strong>Rounds completed</div>
    </>}
    {view === 'play' && puzzle && round && <PuzzleView key={`${puzzle.id}:${puzzle.version}:${round.index}`}
      puzzle={puzzle} position={round.index + 1} total={round.pack.length} plan={round.plan} setPlan={edit}
      busy={busy} feedback={round.feedback} solution={round.solution} error={error} finished={Boolean(round.outcome)}
      onRetry={() => edit(round.plan)} onReveal={reveal}/>}
    {view === 'results' && round && <>
      <h1 tabIndex={-1}>Round complete</h1>
      <div className="progress-card"><strong>{round.outcomes.filter(outcome => outcome === 'first').length} / {round.pack.length}</strong>Solved on your first try</div>
      <ul className="result-list">{round.pack.map((item, index) => <li key={item.id}>{item.title}<span>{
        { first: 'First try', retry: 'After retry', revealed: 'Solution revealed' }[round.outcomes[index]]
      }</span></li>)}</ul>
      <div className="actions">
        <button className="primary" disabled={busy} onClick={() => go('menu')}>New round</button>
        <button className="secondary" disabled={busy} onClick={() => go('friend')}>Challenge a Friend</button>
      </div>
      <FeedbackLink/>
    </>}
  </Shell>;
}
