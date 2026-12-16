import { useEffect, useRef, useState } from 'react';
import { api, completePlan, errorText, guestId, read, save } from './api';
import type { Block, Choice, Feedback, Plan, Puzzle, Solution, Vote } from './api';

export interface EditorProps {
  puzzle: Puzzle;
  position: number;
  total: number;
  plan: Plan;
  setPlan: (plan: Plan) => void;
  feedback?: Feedback;
  solution?: Solution;
  busy: boolean;
  locked?: boolean;
  finished?: boolean;
  friend?: boolean;
  error?: string;
  onRetry: () => void;
  onReveal?: () => void;
}

function Options({ legend, choices, value, select, disabled }: {
  legend: string; choices: Choice[]; value: string; select: (id: string) => void; disabled: boolean;
}) {
  return <fieldset className="options" disabled={disabled}>
    <legend>{legend}</legend>
    {choices.map(choice => <label className="option" key={choice.id}>
      <input type="radio" name={legend} checked={value === choice.id} onChange={() => select(choice.id)}/>
      <span>{choice.text}</span>
    </label>)}
  </fieldset>;
}

function Inspector({ block, open, id }: {block: Block; open: boolean; id: string}) {
  return <div className="inspector" hidden={!open} id={id}>
    <dl><dt>Input</dt><dd>{block.input}</dd><dt>Returns</dt><dd>{block.output}</dd></dl>
    <p>{block.note}</p><span className="code-label">C++ implementation</span>
    <pre tabIndex={0} aria-label={`C++ implementation for ${block.name}`}><code>{block.code}</code></pre>
  </div>;
}

export function VoteControls({ id, version }: {id: string; version: number}) {
  const key = `vote:${id}:${version}`;
  const [vote, setVote] = useState(() => read<Vote | null>(key, null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(value: Vote) {
    setBusy(true);
    setError('');
    try {
      await api(`/puzzles/${id}/versions/${version}/vote`, 'PUT', { guestId: guestId(), value });
      setVote(value);
      save(key, value);
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="votes">
    <p>Was this puzzle helpful?</p>
    <div className="actions">
      <button className="secondary" disabled={busy} aria-pressed={vote === 'UP'} onClick={() => void submit('UP')}>Thumbs up</button>
      <button className="secondary" disabled={busy} aria-pressed={vote === 'DOWN'} onClick={() => void submit('DOWN')}>Thumbs down</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}

function CaseDetails({ feedback }: {feedback: Feedback}) {
  return <>{feedback.message && <p>{feedback.message}</p>}{feedback.input && <div className="case">
    <p>Input <code>{feedback.input}</code></p>
    {feedback.actual != null && <p>Your result <code>{feedback.actual}</code></p>}
    {feedback.expected != null && <p>Expected <code>{feedback.expected}</code></p>}
  </div>}</>;
}

export function SolutionDetails({ solution, puzzle }: {solution: Solution; puzzle?: Puzzle}) {
  return <div className="solution">
    <p>{solution.explanation}</p>
    {solution.blockIds && puzzle?.blocks && <code>{solution.blockIds.map(id =>
      puzzle.blocks?.find(block => block.id === id)?.name ?? id).join(' → ')}</code>}
  </div>;
}

export function PuzzleView({ puzzle, position, total, plan, setPlan, feedback, solution, busy,
  locked, finished, friend, error, onRetry, onReveal }: EditorProps) {
  const [inspector, setInspector] = useState('');
  const feedbackArea = useRef<HTMLElement>(null);
  const disabled = Boolean(busy || locked || finished);
  const examples = puzzle.examples ?? (puzzle.input && puzzle.output
    ? [{ input: puzzle.input, output: puzzle.output, explanation: '' }]
    : []);
  const blockIds = 'blockIds' in plan ? plan.blockIds : [];
  const findBlock = (id: string) => puzzle.blocks?.find(block => block.id === id);
  const [reportStatus, setReportStatus] = useState({ busy: false, sent: false, error: '' });

  async function report() {
    if (!('blockIds' in plan)) return;
    setReportStatus({ busy: true, sent: false, error: '' });
    try {
      await api(`/puzzles/${puzzle.id}/reports`, 'POST', { guestId: guestId(), version: puzzle.version, blockIds: plan.blockIds });
      setReportStatus({ busy: false, sent: true, error: '' });
    } catch (error) {
      setReportStatus({ busy: false, sent: false, error: errorText(error) });
    }
  }

  useEffect(() => {
    setReportStatus({ busy: false, sent: false, error: '' });
    if (!feedback) return;
    feedbackArea.current?.focus({ preventScroll: true });
    feedbackArea.current?.scrollIntoView({ block: 'nearest' });
  }, [feedback]);

  function edit(id: string, offset?: number) {
    const index = blockIds.indexOf(id);
    const reordered = [...blockIds];
    if (offset === undefined) {
      reordered.splice(index, 1);
      if (inspector === `solution-${id}`) setInspector('');
    } else {
      const adjacent = index + offset;
      [reordered[index], reordered[adjacent]] = [reordered[adjacent], reordered[index]];
    }
    setPlan({ blockIds: reordered });
  }

  function codeButton(block: Block, place: string) {
    const id = `${place}-${block.id}`;
    return <button className="block-toggle" aria-label={`Code and details for ${block.name}`}
      aria-controls={`detail-${id}`} aria-expanded={inspector === id}
      onClick={() => setInspector(inspector === id ? '' : id)}>{inspector === id ? 'Close' : 'Code'}</button>;
  }

  return <>
    <section className="problem">
      <div className="meta"><span className="tag">{puzzle.topic} · {puzzle.difficulty}</span>
        <span className="round-meta">Puzzle {position} of {total}</span></div>
      <h1 tabIndex={-1}>{puzzle.title}</h1>
      {puzzle.statement.split('\n\n').map((paragraph, index) =>
        <p className="statement" key={index}>{paragraph}</p>)}
      {puzzle.claim && <blockquote>{puzzle.claim}</blockquote>}
      {(examples.length > 0 || puzzle.constraints) && <details>
        <summary>{examples.length === 1 ? 'Example' : 'Examples'}{puzzle.constraints ? ' and constraints' : ''}</summary>
        {examples.map((example, index) => <div className="example" key={index}>
          {examples.length > 1 && <h3>Example {index + 1}</h3>}
          <p>Input <code>{example.input}</code></p>
          <p>Expected <code>{example.output}</code></p>
          {example.explanation && <p>{example.explanation}</p>}
        </div>)}
        {puzzle.constraints && <p className="example">{puzzle.constraints}</p>}
      </details>}
    </section>
    {puzzle.startingFeedback && <details className="starting-case">
      <summary>Why the starting plan fails</summary>
      <CaseDetails feedback={puzzle.startingFeedback}/>
    </details>}
    {'blockIds' in plan ? <section className="board" aria-labelledby="plan-title">
      <div className="board-head"><h2 id="plan-title">Your solution</h2>
        <small>{blockIds.length} {blockIds.length === 1 ? 'block' : 'blocks'}</small></div>
      <ol className="plan">{blockIds.length ? blockIds.map((id, index) => {
        const block = findBlock(id);
        if (!block) return null;
        return <li className="step" key={id}>
          <span className="step-number">{index + 1}</span>
          <span className="step-label"><code>{block.name}</code>{codeButton(block, 'solution')}</span>
          <span className="step-controls">
            <button className="icon" aria-label={`Move ${block.name} up`} disabled={disabled || index === 0} onClick={() => edit(id, -1)}>↑</button>
            <button className="icon" aria-label={`Move ${block.name} down`} disabled={disabled || index === blockIds.length - 1} onClick={() => edit(id, 1)}>↓</button>
            <button className="icon" aria-label={`Remove ${block.name}`} disabled={disabled} onClick={() => edit(id)}>×</button>
          </span>
          <Inspector block={block} open={inspector === `solution-${id}`} id={`detail-solution-${id}`}/>
        </li>;
      }) : <li className="empty">Tap a function to add your first block.</li>}</ol>
    </section> : <>
      <Options legend="Verdict" choices={puzzle.verdicts ?? []} value={plan.verdict} disabled={disabled}
        select={verdict => setPlan({ ...plan, verdict })}/>
      <Options legend="Supporting evidence" choices={puzzle.evidence ?? []} value={plan.evidenceId} disabled={disabled}
        select={evidenceId => setPlan({ ...plan, evidenceId })}/>
    </>}
    {feedback && <section ref={feedbackArea} tabIndex={-1} role="status"
      className={`feedback ${feedback.verdict === 'CORRECT' ? 'good' : ''}`}>
      <h2>{feedback.verdict === 'CORRECT' ? 'Correct solution' : feedback.input ? 'Fails on this test' : 'Check your solution'}</h2>
      {friend ? <p>{feedback.verdict === 'CORRECT' ? 'Loading the next puzzle.' :
        feedback.verdict === 'UNREVIEWED' ? 'This answer is unreviewed.' : 'Try another answer.'}</p>
        : <CaseDetails feedback={feedback}/>}
      {feedback.verdict !== 'CORRECT' && !finished && <div className="actions">
        <button className="secondary" disabled={busy} onClick={onRetry}>Try again</button>
        {onReveal && <button className="secondary" disabled={busy} onClick={onReveal}>Show solution</button>}
        {!friend && feedback.verdict === 'UNREVIEWED' &&
          <button className="secondary" disabled={reportStatus.busy || reportStatus.sent}
            onClick={() => void report()}>{reportStatus.sent ? 'Plan reported' : 'Report plan'}</button>}
      </div>}
      {reportStatus.error && <p role="alert">{reportStatus.error}</p>}
    </section>}
    {error && <p className="notice" role="alert">{error}</p>}
    {solution && <section className="feedback good"><h2>Reviewed solution</h2><SolutionDetails solution={solution} puzzle={puzzle}/></section>}
    {finished && !friend && <VoteControls key={`${puzzle.id}:${puzzle.version}`} id={puzzle.id} version={puzzle.version}/>}
    {(!finished || friend) && puzzle.blocks && <section className="bank" aria-labelledby="bank-title">
      <h2 id="bank-title">Function blocks</h2>
      <div className="blocks">{puzzle.blocks.map(block => {
        const selected = blockIds.includes(block.id);
        const open = inspector === `bank-${block.id}`;
        return <div key={block.id} className={`block ${selected ? 'selected' : ''} ${open ? 'expanded' : ''}`}>
          <button className="block-add" disabled={disabled || selected} onClick={() => setPlan({ blockIds: [...blockIds, block.id] })}>
            <code>{block.name}</code><small>{selected ? 'Added' : block.description}</small>
          </button>
          {codeButton(block, 'bank')}
          <Inspector block={block} open={open} id={`detail-bank-${block.id}`}/>
        </div>;
      })}</div>
    </section>}
  </>;
}

export function SubmitBar({ plan, busy, locked, clear, submit, retry }: {
  plan: Plan; busy: boolean; locked?: boolean; clear: () => void; submit: () => void; retry?: boolean;
}) {
  return <>
    {'blockIds' in plan && <button className="secondary" onClick={clear}
      disabled={busy || locked || retry || !plan.blockIds.length}>Clear</button>}
    <button className="primary" disabled={busy || locked || !completePlan(plan)} onClick={submit}>
      {busy ? 'Submitting…' : retry ? 'Retry submission' : 'Submit solution'}
    </button>
  </>;
}
