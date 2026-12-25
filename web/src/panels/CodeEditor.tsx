import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { tokens } from './highlight';

export interface CodeEditorProps {
  path: string;
  value: string;
  editable: boolean;
  /** 1-based line to show and mark. */
  line?: number;
  onSave(text: string): void;
  onRunChecks?(): void;
}

/** Coloured text with a transparent text field on top, so typing stays native. */
export function CodeEditor({ path, value, editable, line, onSave, onRunChecks }: CodeEditorProps) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState({ path, value });
  // Another file, or a change from outside (agent, undo), replaces the draft.
  if (seen.path !== path || seen.value !== value) {
    setSeen({ path, value });
    setDraft(value);
  }
  const parts = useMemo(() => tokens(draft, path), [draft, path]);
  const count = draft.split('\n').length;
  const box = useRef<HTMLDivElement>(null);
  const tabLeaves = useRef(false);

  useEffect(() => {
    if (!line || !box.current) return;
    const height = box.current.querySelector('.code-lines')!.clientHeight / count;
    box.current.scrollTo({ top: Math.max(0, height * (line - 4)) });
    // Only when a new line is asked for, not while typing.
    // eslint-disable-next-line
  }, [line, path]);

  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const field = event.currentTarget;
    const insert = (text: string) => {
      event.preventDefault();
      field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
      setDraft(field.value);
    };
    if (event.key === 'Escape') tabLeaves.current = true;
    else if (event.key === 'Tab' && !event.shiftKey && !tabLeaves.current && editable) insert('    ');
    else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && onRunChecks) {
      event.preventDefault();
      onSave(field.value);
      onRunChecks();
    } else if (event.key === 'Enter' && editable) {
      const before = field.value.slice(0, field.selectionStart).split('\n').at(-1)!;
      insert(`\n${/^\s*/.exec(before)![0]}${/:\s*(#.*)?$/.test(before) ? '    ' : ''}`);
    }
    if (event.key !== 'Escape' && event.key !== 'Tab') tabLeaves.current = false;
  };

  return (
    <div className="code-box" ref={box} data-editable={editable || undefined}>
      <div className="code-lines" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <span key={index} data-marked={index + 1 === line || undefined}>
            {index + 1}
          </span>
        ))}
      </div>
      <div className="code-text">
        <pre aria-hidden="true">
          {parts.map((part, index) => (part.kind === 'plain' ? part.text : <span key={index} className={`t-${part.kind}`}>{part.text}</span>))}
          {'\n'}
        </pre>
        <textarea
          aria-label={`${path}${editable ? '' : ', read only'}`}
          aria-describedby="editor-hint"
          value={draft}
          readOnly={!editable}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          wrap="off"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => editable && draft !== value && onSave(draft)}
          onKeyDown={keys}
        />
      </div>
    </div>
  );
}
