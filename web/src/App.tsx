import type { LlmClient } from '@aadf/core';
import { Bot } from 'lucide-react';
import { useEffect, useState } from 'react';
import { findClaude, findServer } from './host/llm';
import { findStore, type DataStore } from './host/store';
import { Outcomes } from './views/Outcomes';
import { Policy } from './views/Policy';
import { Study } from './views/Study';
import { Workbench } from './views/Workbench';

const VIEWS = [
  ['workbench', 'Workbench'],
  ['study', 'Study'],
  ['outcomes', 'Outcomes'],
  ['policy', 'Policy'],
] as const;
type View = (typeof VIEWS)[number][0];

const fromHash = (): View => VIEWS.find(([id]) => id === location.hash.slice(1))?.[0] ?? 'workbench';

export function App() {
  const [view, setView] = useState<View>(fromHash);
  const [claude, setClaude] = useState<LlmClient | null>(null);
  const [store, setStore] = useState<DataStore | null>(null);
  /** During a study session there is only the task: no diagram, no results, no other views. */
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    const change = () => setView(fromHash());
    addEventListener('hashchange', change);
    void findServer().then(async (server) => {
      void findClaude(server).then(setClaude);
      setStore(await findStore(server));
    });
    return () => removeEventListener('hashchange', change);
  }, []);

  return (
    <>
      <header className="top">
        <h1>
          <Bot aria-hidden /> Agentic AI Debugging Framework
        </h1>
        {focus ? null : (
        <nav aria-label="Views">
          {VIEWS.map(([id, name]) => (
            <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}>
              {name}
            </a>
          ))}
        </nav>
        )}
      </header>
      {/* The workbench stays mounted, so that a running task survives a look at another view. */}
      <div hidden={view !== 'workbench'}>
        <Workbench claude={claude} />
      </div>
      {view === 'study' ? <Study store={store} claude={claude} onFocus={setFocus} /> : null}
      {view === 'outcomes' ? <Outcomes store={store} /> : null}
      {view === 'policy' ? <Policy /> : null}
    </>
  );
}
