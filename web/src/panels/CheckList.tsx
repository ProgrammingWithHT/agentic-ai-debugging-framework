import type { CheckReport } from '@aadf/core';
import { Check, X } from 'lucide-react';

export function CheckList({ report }: { report: CheckReport }) {
  if (!report.tests.length) return <p className="hint">This project has no checks. A check is a file such as tests/test_name.py with unittest cases in it.</p>;
  return (
    <ul className="checks">
      {report.tests.map((row) => (
        <li key={row.id} data-status={row.status}>
          {row.status === 'pass' ? <Check aria-label="Passes" /> : <X aria-label="Fails" />}
          <div>
            <strong>{row.name}</strong>
            {row.error ? <pre className="trace">{row.error.trace || `${row.error.type}: ${row.error.message}`}</pre> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
