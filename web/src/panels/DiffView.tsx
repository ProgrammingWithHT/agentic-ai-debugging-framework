import { diffLines, hunks, type FileEdit } from '@aadf/core';
import { useMemo } from 'react';

export function DiffView({ edits }: { edits: FileEdit[] }) {
  const files = useMemo(() => edits.map((edit) => ({ edit, blocks: hunks(diffLines(edit.before, edit.after), 2) })), [edits]);
  return (
    <div className="diff">
      {files.map(({ edit, blocks }) => (
        <figure key={edit.path}>
          <figcaption>
            <code>{edit.path}</code>
            {edit.after === null ? <b className="diff-gone">will be deleted</b> : edit.before === null ? <b>new file</b> : null}
          </figcaption>
          {/* One scroller per file, so that long lines never widen the page. */}
          <div className="scroll">
            <div className="diff-lines">
              {blocks.map((block, index) => (
                <div key={index} className="diff-block">
                  {block.map((line, row) => (
                    <div key={row} className={`diff-line is-${line.kind}`}>
                      <span aria-hidden="true">{line.kind === 'add' ? line.new : line.old}</span>
                      <b aria-label={{ add: 'added', remove: 'removed', same: '' }[line.kind]}>{{ add: '+', remove: '−', same: ' ' }[line.kind]}</b>
                      <code>{line.text || ' '}</code>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </figure>
      ))}
    </div>
  );
}
