/**
 * Minimal pure domain state holder with zero browser or UI framework dependencies.
 * Wrapped by real Zustand hooks in `src/ui/choirStores.ts` for React components.
 */

export type StateUpdater<T> = Partial<T> | ((state: T) => Partial<T>);
export type StateListener<T> = (state: T, prev: T) => void;

export interface StateBox<T extends object> {
  getState(): T;
  setState(updater: StateUpdater<T>): void;
  subscribe(listener: StateListener<T>): () => void;
}

export function createStateBox<T extends object>(
  createInitial: (set: StateBox<T>["setState"], get: StateBox<T>["getState"]) => T,
): StateBox<T> {
  const listeners = new Set<StateListener<T>>();
  let state!: T;

  const getState = (): T => state;
  const setState: StateBox<T>["setState"] = (updater) => {
    const patch = typeof updater === "function" ? updater(state) : updater;
    const prev = state;
    let changed = false;
    for (const key of Object.keys(patch) as (keyof T)[]) {
      if (!Object.is(prev[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = { ...prev, ...patch };
    for (const fn of listeners) fn(state, prev);
  };

  state = createInitial(setState, getState);
  return {
    getState,
    setState,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
