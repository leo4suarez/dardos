// El ojo: habla con el hilo que reconoce y guarda cómo es la diana vacía para la próxima vez.

import type { Answer, Ask } from "./worker.ts";

const open = (): Promise<IDBDatabase> => new Promise((done, fail) => {
  const ask = indexedDB.open("dardos-camara", 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore("diana");
  ask.onsuccess = () => done(ask.result);
  ask.onerror = () => fail(ask.error);
});

async function stored(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  try {
    const db = await open();
    return await new Promise((done, fail) => {
      const ask = act(db.transaction("diana", mode).objectStore("diana"));
      ask.onsuccess = () => done(ask.result);
      ask.onerror = () => fail(ask.error);
    });
  } catch {
    // Sin guardado se le vuelve a mostrar la diana vacía, y nada más.
    return undefined;
  }
}

export class Eye {
  readonly #worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  readonly #waiting = new Map<number, { done: (a: Answer) => void; fail: (e: Error) => void }>();
  #id = 0;
  /** Si ya sabe cómo es la diana vacía. */
  knows = false;

  constructor() {
    this.#worker.onmessage = ({ data }: MessageEvent<{ id: number; answer?: Answer; error?: string }>) => {
      const wait = this.#waiting.get(data.id);
      this.#waiting.delete(data.id);
      if (data.answer) wait?.done(data.answer);
      else wait?.fail(new Error(data.error));
    };
    this.#worker.onerror = (e) => {
      for (const { fail } of this.#waiting.values()) fail(new Error(e.message));
      this.#waiting.clear();
    };
  }

  async recall(): Promise<void> {
    const empty = await stored("readonly", (s) => s.get("vacia"));
    if (!(empty instanceof Uint8Array)) return;
    await this.ask({ kind: "recall", empty });
    this.knows = true;
  }

  async learn(ask: Extract<Ask, { kind: "learn" }>): Promise<void> {
    const { empty } = await this.ask(ask);
    this.knows = true;
    void stored("readwrite", (s) => s.put(empty, "vacia"));
  }

  ask<K extends Ask["kind"]>(ask: Extract<Ask, { kind: K }>): Promise<Extract<Answer, { kind: K }>> {
    const id = ++this.#id;
    return new Promise((done, fail) => {
      this.#waiting.set(id, { done: done as (a: Answer) => void, fail });
      this.#worker.postMessage({ id, ask }, "frame" in ask ? [(ask.frame.data as Uint8ClampedArray<ArrayBuffer>).buffer] : []);
    });
  }

  close(): void {
    this.#worker.terminate();
    this.#waiting.clear();
  }
}
