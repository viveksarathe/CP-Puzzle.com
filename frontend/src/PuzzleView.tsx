import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { api, completePlan, errorText, guestId, read, save } from './api';
import { PuzzleInputDiagram } from './PuzzleInputDiagram';
import puzzleIllustrations from './puzzleIllustrations.json';
import type { Block, Choice, Feedback, Plan, Puzzle, Solution, Vote } from './api';
import { languages, translatedCode } from './blockCode';
import type { CodeLanguage } from './blockCode';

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

function Inspector({ block, open, id, language }: {
  block: Block; open: boolean; id: string; language: CodeLanguage;
}) {
  const translation = open ? translatedCode(block.name, language) : undefined;
  const shownLanguage = translation ? language : 'C++';
  return <div className="inspector" hidden={!open} id={id}>
    <dl><dt>Input</dt><dd>{block.input}</dd><dt>Returns</dt><dd>{block.output}</dd></dl>
    <p>{block.note}</p><span className="code-label">{shownLanguage} implementation</span>
    <pre tabIndex={0} aria-label={`${shownLanguage} implementation for ${block.name}`}><code>{translation ?? block.code}</code></pre>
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
      <button className="secondary vote-icon" aria-label="Thumbs up" disabled={busy}
        aria-pressed={vote === 'UP'} onClick={() => void submit('UP')}><span aria-hidden="true">👍</span></button>
      <button className="secondary vote-icon" aria-label="Thumbs down" disabled={busy}
        aria-pressed={vote === 'DOWN'} onClick={() => void submit('DOWN')}><span aria-hidden="true">👎</span></button>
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

const illustrations: Readonly<Record<string, { caption: string; alt: string } | undefined>> = puzzleIllustrations;

function PuzzleIllustration({ puzzle, caption, alt }: {
  puzzle: Puzzle; caption: string; alt: string;
}) {
  const [failed, setFailed] = useState(false);
  return <figure className="puzzle-illustration">
    {failed ? <p className="illustration-fallback">{alt}</p> : <img
      src={`${import.meta.env.BASE_URL}puzzle-illustrations/${puzzle.id}-v${puzzle.version}.webp`}
      width={560} height={232} alt={alt} decoding="async" onError={() => setFailed(true)}/>}
    <figcaption>{caption}</figcaption>
  </figure>;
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
  const [panel, setPanel] = useState<'problem' | 'build'>('problem');
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const panelId = useId();
  const focusAfterResize = useRef<string>(null);
  const [language, setLanguage] = useState<CodeLanguage>(() => {
    const preferred = read<CodeLanguage>('code-language', 'C++');
    return languages.includes(preferred) ? preferred : 'C++';
  });
  const feedbackArea = useRef<HTMLElement>(null);
  const focusedFeedback = useRef<Feedback | undefined>(undefined);
  const disabled = Boolean(busy || locked || finished);
  const examples = puzzle.examples ?? (puzzle.input && puzzle.output
    ? [{ input: puzzle.input, output: puzzle.output, explanation: '' }]
    : []);
  const easy = puzzle.difficulty.toLowerCase() === 'easy';
  const illustrationKey = `${puzzle.id}:${puzzle.version}`;
  const illustration = illustrations[illustrationKey];
  const blockIds = 'blockIds' in plan ? plan.blockIds : [];
  const findBlock = (id: string) => puzzle.blocks?.find(block => block.id === id);
  const startingPlan = puzzle.type === 'REPAIR' ? puzzle.initialPlan : undefined;
  const [reportStatus, setReportStatus] = useState({ busy: false, sent: false, error: '' });

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    function resize() {
      const focused = document.activeElement;
      for (const name of ['problem', 'build'] as const) {
        const region = document.getElementById(`${panelId}-${name}`);
        if (!query.matches && region?.contains(focused)) setPanel(name);
        if (query.matches && focused?.id === `${panelId}-tab-${name}`) {
          focusAfterResize.current = `${panelId}-${name}`;
        }
      }
      setDesktop(query.matches);
    }
    query.addEventListener('change', resize);
    resize();
    return () => query.removeEventListener('change', resize);
  }, [panelId]);

  useLayoutEffect(() => {
    if (desktop && focusAfterResize.current) {
      document.getElementById(focusAfterResize.current)?.focus({ preventScroll: true });
      focusAfterResize.current = null;
    }
  }, [desktop]);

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
    if (feedback) setPanel('build');
  }, [feedback]);

  useLayoutEffect(() => {
    if (!feedback) {
      focusedFeedback.current = undefined;
      return;
    }
    const area = feedbackArea.current;
    if (!area || (!desktop && panel !== 'build') || focusedFeedback.current === feedback) return;
    focusedFeedback.current = feedback;
    area.focus({ preventScroll: true });
    area.scrollIntoView({ block: 'nearest' });
  }, [desktop, feedback, panel]);

  useEffect(() => {
    if (error) setPanel('build');
  }, [error]);

  function showPanel(next: 'problem' | 'build') {
    if (next === panel) return;
    setPanel(next);
    window.scrollTo(0, 0);
  }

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
        {!friend && <span className="round-meta">Puzzle {position} of {total}</span>}</div>
      <h1 tabIndex={-1}>{puzzle.title}</h1>
    </section>
    {!desktop && <div className="puzzle-tabs" role="tablist" aria-label="Puzzle view">
      {(['problem', 'build'] as const).map(tab => <button type="button" role="tab" key={tab}
        id={`${panelId}-tab-${tab}`} aria-controls={`${panelId}-${tab}`}
        aria-selected={panel === tab} tabIndex={panel === tab ? 0 : -1}
        onClick={() => showPanel(tab)}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 'problem' : event.key === 'End' ? 'build'
            : tab === 'problem' ? 'build' : 'problem';
          showPanel(next);
          document.getElementById(`${panelId}-tab-${next}`)?.focus({ preventScroll: true });
        }}>{tab === 'problem' ? 'Problem' : 'Build'}</button>)}
    </div>}
    <div className="puzzle-workspace">
    <section className="puzzle-pane" role={desktop ? 'region' : 'tabpanel'} id={`${panelId}-problem`}
      aria-labelledby={`${panelId}-${desktop ? 'heading' : 'tab'}-problem`} hidden={!desktop && panel !== 'problem'} tabIndex={0}>
      {desktop && <h2 className="puzzle-pane-heading" id={`${panelId}-heading-problem`}>Problem</h2>}
      {illustration && (desktop || panel === 'problem') &&
        <PuzzleIllustration key={illustrationKey} puzzle={puzzle} {...illustration}/>}
      {easy && <h2>Problem statement</h2>}
      {puzzle.statement.split('\n\n').map((paragraph, index) =>
        <p className="statement" key={index}>{paragraph}</p>)}
      {puzzle.claim && <blockquote>{puzzle.claim}</blockquote>}
      {easy ? <>
        {puzzle.constraints && <section className="problem-section">
          <h2>Constraints</h2>
          <p>{puzzle.constraints}</p>
        </section>}
        {examples.length > 0 && <section className="problem-section">
          <h2>Examples</h2>
          {examples.map((example, index) => <div className="example easy-example" key={index}>
            <h3>Example {index + 1}</h3>
            <dl>
              <dt>Input</dt><dd><code>{example.input}</code></dd>
              <dt>Output</dt><dd><code>{example.output}</code></dd>
              {example.explanation && <><dt>Explanation</dt><dd>{example.explanation}</dd></>}
            </dl>
          </div>)}
        </section>}
      </> : <>
        {examples[0] && <PuzzleInputDiagram puzzle={puzzle} input={examples[0].input}/>}
        {(examples.length > 0 || puzzle.constraints) && <details className="problem-examples">
          <summary>
            {examples.length === 0 ? 'Constraints' :
              `${examples.length === 1 ? 'Example' : 'Examples'}${puzzle.constraints ? ' and constraints' : ''}`}
            <span aria-hidden="true"/>
          </summary>
          {examples.map((example, index) => <div className="example" key={index}>
            {examples.length > 1 && <h3>Example {index + 1}</h3>}
            <p>Input <code>{example.input}</code></p>
            <p>Expected <code>{example.output}</code></p>
            {example.explanation && <p>{example.explanation}</p>}
          </div>)}
          {puzzle.constraints && <p className="example">{puzzle.constraints}</p>}
        </details>}
      </>}
      {puzzle.startingFeedback && <details className="starting-case">
        <summary>Why the starting plan fails</summary>
        <CaseDetails feedback={puzzle.startingFeedback}/>
      </details>}
    </section>
    <section className="puzzle-pane puzzle-build-pane" role={desktop ? 'region' : 'tabpanel'} id={`${panelId}-build`}
      aria-labelledby={`${panelId}-${desktop ? 'heading' : 'tab'}-build`} hidden={!desktop && panel !== 'build'} tabIndex={0}>
    {desktop && <h2 className="puzzle-pane-heading" id={`${panelId}-heading-build`}>Build</h2>}
    {puzzle.blocks?.length ? <label className="code-language">
      <span>Code language</span>
      <select value={language} onChange={event => {
        const preferred = event.currentTarget.value as CodeLanguage;
        setLanguage(preferred);
        save('code-language', preferred);
      }}>
        {languages.map(option => <option key={option}>{option}</option>)}
      </select>
    </label> : null}
    {startingPlan?.length ? <section className="progress-card starting-plan">
      <h2>Starting plan to repair</h2>
      <p><code>{startingPlan.map(id => findBlock(id)?.name ?? id).join(' → ')}</code></p>
      {blockIds.length === 0 && !disabled && <button className="secondary" type="button"
        onClick={() => setPlan({ blockIds: [...startingPlan] })}>Load starting plan</button>}
    </section> : null}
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
          <Inspector block={block} open={inspector === `solution-${id}`} id={`detail-solution-${id}`} language={language}/>
        </li>;
      }) : <li className="empty">Tap Add to add your first block.</li>}</ol>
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
          <button className="block-disclosure" aria-expanded={open} aria-controls={`detail-bank-${block.id}`}
            onClick={() => setInspector(open ? '' : `bank-${block.id}`)}>
            <span><code>{block.name}</code><small>{block.description}</small></span>
            <span className="block-chevron" aria-hidden="true">{open ? '▴' : '▾'}</span>
          </button>
          <button className="block-add" disabled={disabled}
            aria-label={`${selected ? 'Remove' : 'Add'} ${block.name}`}
            onClick={() => selected ? edit(block.id) : setPlan({ blockIds: [...blockIds, block.id] })}>
            {selected ? '− Remove' : '+ Add'}
          </button>
          <Inspector block={block} open={open} id={`detail-bank-${block.id}`} language={language}/>
        </div>;
      })}</div>
    </section>}
    </section>
    </div>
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
