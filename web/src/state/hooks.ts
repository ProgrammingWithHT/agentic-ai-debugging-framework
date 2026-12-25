import type { CognitiveLoadMonitor, DebugRun, LoadEstimate, RunSnapshot } from '@aadf/core';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { sandbox } from '../sandbox/workerSandbox';

const nothing = () => () => {};

export const useRun = (run: DebugRun | null): RunSnapshot | null =>
  useSyncExternalStore(run?.subscribe ?? nothing, run?.getSnapshot ?? (() => null));

export const usePython = () => useSyncExternalStore(sandbox.subscribe, sandbox.getState);

/** The live CL value, read once a second. */
export function useLoad(monitor: CognitiveLoadMonitor, busy = false): LoadEstimate {
  const read = useCallback(() => {
    const now = performance.now();
    if (busy) monitor.simulate(true, now);
    return monitor.read(now);
  }, [monitor, busy]);
  const [load, setLoad] = useState(read);
  useEffect(() => {
    if (!busy) monitor.simulate(false, performance.now());
    setLoad(read());
    const timer = setInterval(() => setLoad(read()), 1000);
    return () => clearInterval(timer);
  }, [monitor, busy, read]);
  return load;
}

/**
 * Behavioural telemetry for F: how often something is clicked or typed. A burst of
 * typing counts once a second. What was clicked or typed is never recorded.
 */
export function useTelemetry(monitor: CognitiveLoadMonitor): void {
  useEffect(() => {
    let lastKey = 0;
    const click = () => monitor.record('action', performance.now());
    const key = () => {
      const now = performance.now();
      if (now - lastKey < 1000) return;
      lastKey = now;
      monitor.record('action', now);
    };
    document.addEventListener('pointerdown', click, { passive: true });
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', click);
      document.removeEventListener('keydown', key);
    };
  }, [monitor]);
}

/** A value that is remembered in this browser, when the browser allows it. */
export function useRemembered<T>(key: string, start: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? (JSON.parse(saved) as T) : start;
    } catch {
      return start;
    }
  });
  const save = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Not being able to remember a setting is no reason to stop.
      }
    },
    [key],
  );
  return [value, save];
}
