import { useEffect, useRef, useState } from 'react';
import { ApiError, api, emptyPlan, errorText, guestId } from './api';
import type { Feedback, Plan, Puzzle, Solution } from './api';
import { dailyDraft, dailyUrl, loadEdition, saveDailyDraft } from './daily';
import type { DailyDraft, DailyEdition } from './daily';
import { Shell } from './layout';
import type { View } from './layout';
import { PuzzleView, SolutionDetails, SubmitBar } from './PuzzleView';

interface PlayProps {
  go: (view: View) => void;
}

export function DailyPlay({ date, go }: PlayProps & { date?: string }) {
  const [load, setLoad] = useState<{ edition: DailyEdition; puzzle: Puzzle }>();
  const [failure, setFailure] = useState<{ message: string; invalidDate: boolean }>();
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    let active = true;
    setFailure(undefined);
    async function open() {
      let edition: DailyEdition | undefined;
      try {
        edition = await loadEdition(date);
        const { id, version } = edition.puzzle;
        const puzzle = await api<Puzzle>(`/puzzles/${encodeURIComponent(id)}?version=${version}`);
        if (!active) return;
        window.history.replaceState(null, '', dailyUrl(edition.date));
        setLoad({ edition, puzzle });
      } catch (error) {
        if (active) setFailure({
          message: errorText(error),
          invalidDate: !edition && date !== undefined && error instanceof ApiError && [400, 404].includes(error.status),
        });
      }
    }
    void open();
    return () => { active = false; };
  }, [date, retries]);

  if (load) return <DailyEditor date={load.edition.date} puzzle={load.puzzle} go={go}/>;
  return <Shell view="play" go={go}>
    <h1>Daily Puzzle</h1>
    {failure ? <>
      <p className="notice" role="alert">{failure.message}</p>
      {failure.invalidDate
        ? <a className="secondary" href="/?view=daily">Play today’s puzzle</a>
        : <button className="secondary" onClick={() => setRetries(count => count + 1)}>Try again</button>}
    </> : <p className="lede" role="status">Loading Daily Puzzle…</p>}
  </Shell>;
}

function DailyEditor({ date, puzzle, go }: PlayProps & { date: string; puzzle: Puzzle }) {
  const [draft, setDraft] = useState<DailyDraft>(() => dailyDraft(date) ?? {
    plan: emptyPlan(puzzle), attempts: 0,
  });
  const [results, setResults] = useState(Boolean(draft.result));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(false);
  const editionLabel = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));

  useEffect(() => {
    if (!dailyDraft(date)) saveDailyDraft(date, { plan: emptyPlan(puzzle), attempts: 0 });
  }, [date, puzzle]);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [results]);

  function update(change: Partial<DailyDraft>) {
    const saved = dailyDraft(date);
    if (saved?.result) {
      setDraft(saved);
      setResults(true);
      return;
    }
    const next = { ...draft, attempts: Math.max(draft.attempts, saved?.attempts ?? 0), ...change };
    saveDailyDraft(date, next);
    setDraft(next);
  }

  function edit(plan: Plan) {
    setError('');
    update({ plan, feedback: undefined });
  }

  async function run(action: () => Promise<void>) {
    if (operation.current || draft.result) return;
    const saved = dailyDraft(date);
    if (saved?.result) {
      setDraft(saved);
      setResults(true);
      return;
    }
    operation.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (error) { setError(errorText(error)); }
    finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function submit() {
    void run(async () => {
      const feedback = await api<Feedback>(`/me/play/puzzles/${puzzle.id}/attempts`, 'POST', {
        ...draft.plan, version: puzzle.version, guestId: guestId(),
      });
      const attempts = Math.max(draft.attempts, dailyDraft(date)?.attempts ?? 0) + 1;
      update({ feedback, attempts, result: feedback.verdict === 'CORRECT' ? 'solved' : undefined });
    });
  }

  function reveal() {
    void run(async () => {
      const solution = await api<Solution>(`/puzzles/${puzzle.id}/solution?version=${puzzle.version}`);
      update({ solution, result: 'revealed' });
    });
  }

  const bar = results ? undefined : draft.result
    ? <button className="primary" onClick={() => setResults(true)}>View result</button>
    : <SubmitBar plan={draft.plan} busy={busy} clear={() => edit(emptyPlan(puzzle))} submit={submit}/>;

  return <Shell view={results ? 'results' : 'play'} go={view => { if (!operation.current) go(view); }} bar={bar}
    layout={results ? undefined : 'workspace'}
    exitLabel={results ? undefined : 'Exit puzzle'} exitMessage="You can return to this Daily Puzzle from its link.">
    <p className="daily-edition">Daily Puzzle · <time dateTime={date}>{editionLabel}</time></p>
    {results ? <DailyResult date={date} puzzle={puzzle} draft={draft} go={go}/> :
      <PuzzleView puzzle={puzzle} position={1} total={1} plan={draft.plan} setPlan={edit}
        feedback={draft.feedback} solution={draft.solution} busy={busy} finished={Boolean(draft.result)} error={error}
        onRetry={() => edit(draft.plan)} onReveal={reveal}/>}
  </Shell>;
}

function DailyResult({ date, puzzle, draft, go }: PlayProps & { date: string; puzzle: Puzzle; draft: DailyDraft }) {
  const [shareStatus, setShareStatus] = useState('');
  const url = new URL(dailyUrl(date), location.origin).href;
  const result = draft.result === 'revealed' ? 'Solution revealed'
    : draft.attempts === 1 ? 'Solved first try' : `Solved in ${draft.attempts} attempts`;

  async function share() {
    setShareStatus('');
    try {
      if (navigator.share) {
        await navigator.share({ text: result, url });
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${result}\n${url}`);
      setShareStatus('Result copied.');
    } catch {
      setShareStatus(url);
    }
  }

  return <>
    <h1 tabIndex={-1}>{result}</h1>
    <p className="lede">{puzzle.title}</p>
    {draft.solution && <SolutionDetails puzzle={puzzle} solution={draft.solution}/>}
    <div className="actions section-gap">
      {draft.result === 'solved' &&
        <button className="primary" onClick={() => void share()}>Share result</button>}
      <button className="secondary" onClick={() => go('home')}>Back to Home</button>
    </div>
    <p className="daily-share-status" role="status">{shareStatus}</p>
  </>;
}
