import type { AuditEntry } from '@aadf/core';

const NAMES: Record<AuditEntry['type'], string> = {
  'task.started': 'Task started',
  'agent.step': 'Agent',
  proposal: 'Fix proposed',
  estimates: 'Estimates',
  'risk.verification': 'Risk checked by a person',
  'policy.decision': 'Policy decision',
  'fix.verification': 'Fix checked by a person',
  execution: 'Change carried out',
  'explanation.shown': 'Explanation shown',
  'human.action': 'User action',
  escalation: 'Stop / Escalation',
  feedback: 'Feedback',
  'task.finished': 'Task finished',
};

const show = (value: unknown): string =>
  typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : typeof value === 'object' ? JSON.stringify(value) : String(value);

export function LogTable({ entries }: { entries: AuditEntry[] }) {
  return (
    <div className="scroll">
      <table className="log">
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Event</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.seq}>
              <td>{(entry.t / 1000).toFixed(1)} s</td>
              <td>{NAMES[entry.type]}</td>
              <td>
                {Object.entries(entry.data)
                  .filter(([, value]) => value !== null && value !== '' && !(Array.isArray(value) && !value.length))
                  .map(([key, value]) => (
                    <span key={key} className="pair">
                      <i>{key}</i> {show(value)}
                    </span>
                  ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
