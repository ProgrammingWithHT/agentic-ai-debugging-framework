/** Where study data is kept: with the page on claude.ai, on this project's server, or in this browser. */
import type { ConditionRating, Dataset, Observation } from '@aadf/core';
import { onClaudePage, use, type Db } from './claudePage';
import type { ServerInfo } from './llm';

export interface DataStore {
  /** Completes the sentence "Results are kept ...". */
  readonly place: string;
  /** True when several people can add to the same dataset. */
  readonly shared: boolean;
  load(): Promise<Dataset>;
  addObservation(observation: Observation): Promise<void>;
  addRating(rating: ConditionRating): Promise<void>;
  clear(): Promise<void>;
}

/** IndexedDB. Falls back to memory where the browser blocks storage. */
class BrowserStore implements DataStore {
  readonly shared = false;
  #db: Promise<IDBDatabase | null>;
  #memory: Dataset = { observations: [], ratings: [] };
  #kept = true;

  constructor() {
    this.#db = new Promise((resolve) => {
      try {
        const request = indexedDB.open('agentic-debugging-study', 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('observations', { keyPath: 'id' });
          request.result.createObjectStore('ratings', { keyPath: 'id' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    void this.#db.then((db) => (this.#kept = !!db));
  }

  get place() {
    return this.#kept ? 'in this browser' : 'in this tab only, because the browser blocks storage';
  }

  async #run<T>(names: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T>[]): Promise<T[] | null> {
    const db = await this.#db;
    if (!db) return null;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      const requests = work(tx);
      tx.oncomplete = () => resolve(requests.map((request) => request.result));
      tx.onerror = () => reject(tx.error ?? new Error('The browser could not save'));
      tx.onabort = tx.onerror;
    });
  }

  async load(): Promise<Dataset> {
    const found = await this.#run<unknown[]>(['observations', 'ratings'], 'readonly', (tx) => [
      tx.objectStore('observations').getAll(),
      tx.objectStore('ratings').getAll(),
    ]);
    if (!found) return this.#memory;
    return { observations: found[0] as Observation[], ratings: found[1] as ConditionRating[] };
  }

  async addObservation(observation: Observation): Promise<void> {
    const saved = await this.#run(['observations'], 'readwrite', (tx) => [tx.objectStore('observations').put(observation)]);
    if (!saved) this.#memory.observations = [...this.#memory.observations.filter((o) => o.id !== observation.id), observation];
  }

  async addRating(rating: ConditionRating): Promise<void> {
    const saved = await this.#run(['ratings'], 'readwrite', (tx) => [tx.objectStore('ratings').put(rating)]);
    if (!saved) this.#memory.ratings = [...this.#memory.ratings.filter((r) => r.id !== rating.id), rating];
  }

  async clear(): Promise<void> {
    this.#memory = { observations: [], ratings: [] };
    await this.#run(['observations', 'ratings'], 'readwrite', (tx) => [tx.objectStore('observations').clear(), tx.objectStore('ratings').clear()]);
  }
}

/** Shared documents of a page on claude.ai. One document per observation. */
class PageStore implements DataStore {
  readonly place = 'with this page, for everyone who may edit it';
  readonly shared = true;
  constructor(private readonly db: Db) {}

  async #all<T>(name: string): Promise<T[]> {
    const { docs } = await this.db.collection(name).limit(1000).get();
    return docs.map((doc) => structuredClone(doc.data()) as T);
  }

  async load(): Promise<Dataset> {
    const [observations, ratings] = await Promise.all([this.#all<Observation>('observations'), this.#all<ConditionRating>('ratings')]);
    return { observations, ratings };
  }

  addObservation = (observation: Observation) => this.db.doc(`observations/${observation.id}`).set(observation);
  addRating = (rating: ConditionRating) => this.db.doc(`ratings/${rating.id}`).set(rating);

  async clear(): Promise<void> {
    const { observations, ratings } = await this.load();
    for (const { id } of observations) await this.db.doc(`observations/${id}`).delete();
    for (const { id } of ratings) await this.db.doc(`ratings/${id}`).delete();
  }
}

/** SQLite behind this project's server. Reading and deleting need the researcher's key. */
export class ServerStore implements DataStore {
  readonly place = 'on your server';
  readonly shared = true;
  key = '';

  async #call(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = { 'content-type': 'application/json', ...(this.key ? { authorization: `Bearer ${this.key}` } : {}) };
    const response = await fetch(`api/${path}`, { ...init, headers });
    if (response.ok) return response;
    const { error = 'The server did not accept it' } = (await response.json().catch(() => ({}))) as { error?: string };
    throw Object.assign(new Error(error), { status: response.status });
  }

  load = async (): Promise<Dataset> => (await this.#call('dataset')).json() as Promise<Dataset>;
  addObservation = async (observation: Observation) => void (await this.#call('observations', { method: 'POST', body: JSON.stringify(observation) }));
  addRating = async (rating: ConditionRating) => void (await this.#call('ratings', { method: 'POST', body: JSON.stringify(rating) }));
  clear = async () => void (await this.#call('dataset', { method: 'DELETE' }));
}

export async function findStore(server: ServerInfo | null): Promise<DataStore> {
  if (server) return new ServerStore();
  if (onClaudePage()) {
    // People who may only look at the page cannot save to it, so their results stay with them.
    const [db, user] = await Promise.all([use('db'), use('user')]);
    if (db && (await user?.can('data.write').catch(() => null)) !== false) return new PageStore(db);
  }
  return new BrowserStore();
}
