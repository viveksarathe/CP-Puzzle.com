import type { Puzzle } from './api';

type InputDiagram = {
  label: string;
  cells: string[][];
  separator?: string;
  showSpaceKey?: boolean;
};

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function diagramFor(puzzle: Puzzle, input: string): InputDiagram | undefined {
  let value: unknown;
  try { value = JSON.parse(input); }
  catch { return; }

  if (typeof value === 'string' && /^[ -~]{1,20}$/.test(value)) {
    return {
      label: 'Input characters',
      cells: Array.from(value, char => [char === ' ' ? '␠' : char]),
      showSpaceKey: value.includes(' '),
    };
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > 12) return;
  if (value.every(isInteger)) {
    return { label: 'Input values', cells: value.map(item => [String(item)]) };
  }
  if (value.every(item => Array.isArray(item) && item.length === 2 && item.every(isInteger))) {
    const directed = puzzle.id === 'one-way-stations';
    return {
      label: directed ? 'One-way connections' : 'Input pairs',
      cells: value.map(pair => pair.map(String)),
      separator: directed ? '→' : ',',
    };
  }
}

export function PuzzleInputDiagram({ puzzle, input }: { puzzle: Puzzle; input: string }) {
  const diagram = diagramFor(puzzle, input);
  if (!diagram) return null;

  return <figure className="input-diagram">
    <figcaption>
      <strong>Example input</strong>
      {diagram.showSpaceKey && <small>␠ = space</small>}
    </figcaption>
    <div className="input-diagram-cells" role="img" aria-label={`${diagram.label}. ${input}`}>
      {diagram.cells.map(([first, second], index) => <span className="input-diagram-cell" key={index}>
        {first}
        {second !== undefined && <><span className="input-diagram-separator">{diagram.separator}</span>{second}</>}
      </span>)}
    </div>
  </figure>;
}
