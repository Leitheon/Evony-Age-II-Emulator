// A small store: the whole game state in one object, replaced (never mutated) on every change, and a hook that
// re-renders a component only when the part it selects changes. Pushes from the server update just the part they
// touch, so one city's resource update doesn't redraw another city's windows.
import { useRef, useSyncExternalStore } from 'react';

export function createStore<S>(initial: S){
  let state = initial;
  const subs = new Set<() => void>();
  let pending = false;
  const notify = () => { pending = false; for (const fn of [...subs]) fn(); };
  return {
    get: () => state,
    // set merges a patch; batched to one notification per microtask, so a burst of pushes renders once.
    set(patch: Partial<S> | ((s: S) => Partial<S>)){
      const p = typeof patch === 'function' ? (patch as (s: S) => Partial<S>)(state) : patch;
      if (!p) return;
      state = { ...state, ...p };
      if (!pending){ pending = true; queueMicrotask(notify); }
    },
    subscribe(fn: () => void){ subs.add(fn); return () => { subs.delete(fn); }; },
  };
}

// useSelect(store, s => s.x): the selected value, re-rendering only when it changes (Object.is, or eq).
export function useSelect<S, T>(store: ReturnType<typeof createStore<S>>, sel: (s: S) => T, eq: (a: T, b: T) => boolean = Object.is): T {
  const last = useRef<{ v: T } | null>(null);
  const get = () => {
    const v = sel(store.get());
    if (last.current && eq(last.current.v, v)) return last.current.v;
    last.current = { v }; return v;
  };
  return useSyncExternalStore(store.subscribe, get, get);
}

export const shallowEq = (a: any, b: any) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.is(a[k], b[k])) return false;
  return true;
};

// A tiny event bus for one-off happenings (a building finished, a notice to show).
type Fn = (...a: any[]) => void;
const handlers = new Map<string, Set<Fn>>();
export const bus = {
  on(ev: string, fn: Fn){ let s = handlers.get(ev); if (!s) handlers.set(ev, s = new Set()); s.add(fn); return () => { s!.delete(fn); }; },
  emit(ev: string, ...a: any[]){ const s = handlers.get(ev); if (s) for (const fn of [...s]) try { fn(...a); } catch (e){ console.error(ev, e); } },
};
