import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const RouterContext = createContext(null);
const ROUTER_STATE_KEY = 'honeypot.router.v1';

function parseFull(full) {
  const normalized = full && full.startsWith('/') ? full : '/' + (full || '');
  const qIndex = normalized.indexOf('?');
  const pathname = (qIndex >= 0 ? normalized.slice(0, qIndex) : normalized).replace(/\/+$/, '') || '/';
  const search = qIndex >= 0 ? normalized.slice(qIndex + 1) : '';
  const params = Object.fromEntries(new URLSearchParams(search).entries());
  return { pathname, params, full: pathname + (search ? '?' + search : '') };
}

function parseHashOrPath() {
  const raw = window.location.hash ? window.location.hash.slice(1) : '/';
  return parseFull(raw);
}

function buildUrl(target) {
  if (typeof target === 'string') {
    const normalized = target.startsWith('/') ? target : '/' + target;
    return parseFull(normalized).full;
  }
  const pathname = target.pathname || '/';
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(target.params || {})) {
    if (v !== undefined && v !== null && v !== '') query.set(k, String(v));
  }
  const qs = query.toString();
  return parseFull(pathname + (qs ? '?' + qs : '')).full;
}

function hrefFor(full) {
  return window.location.pathname + window.location.search + '#' + full;
}

function scrollTop() {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo(0, 0);
  }
}

function readStoredState() {
  try {
    const raw = window.sessionStorage.getItem(ROUTER_STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStoredState(entryFull, lastFull) {
  try {
    window.sessionStorage.setItem(ROUTER_STATE_KEY, JSON.stringify({ entryFull, lastFull }));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function isReloadNavigation() {
  try {
    const nav = window.performance?.getEntriesByType?.('navigation')?.[0];
    if (nav && typeof nav.type === 'string') return nav.type === 'reload';
    return window.performance?.navigation?.type === 1;
  } catch {
    return false;
  }
}

function computeInitialRoute() {
  const initial = parseHashOrPath();
  const saved = readStoredState();
  if (
    isReloadNavigation() &&
    saved &&
    saved.entryFull === initial.full &&
    typeof saved.lastFull === 'string' &&
    saved.lastFull !== initial.full
  ) {
    return { route: parseFull(saved.lastFull), entryFull: saved.entryFull, restored: true };
  }
  return { route: initial, entryFull: initial.full, restored: false };
}

export function RouterProvider({ children }) {
  const initRef = useRef(null);
  if (!initRef.current) initRef.current = computeInitialRoute();

  const [current, setCurrent] = useState(initRef.current.route);
  const entryFullRef = useRef(initRef.current.entryFull);
  const currentFullRef = useRef(current.full);
  const stackRef = useRef([current.full]);

  useEffect(() => {
    if (initRef.current?.restored) {
      try {
        window.location.replace(hrefFor(currentFullRef.current));
      } catch {
        window.location.hash = '#' + currentFullRef.current;
      }
      initRef.current.restored = false;
    }
    writeStoredState(entryFullRef.current, currentFullRef.current);

    const onHashChange = () => {
      const next = parseHashOrPath();
      if (next.full === currentFullRef.current) return;

      const prevStack = stackRef.current;
      const existingIdx = prevStack.lastIndexOf(next.full);
      if (existingIdx >= 0) {
        stackRef.current = prevStack.slice(0, existingIdx + 1);
      } else {
        stackRef.current = [...prevStack, next.full];
      }

      currentFullRef.current = next.full;
      writeStoredState(entryFullRef.current, next.full);
      setCurrent(next);
      scrollTop();
    };

    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const push = useCallback((target) => {
    const full = buildUrl(target);
    if (full === currentFullRef.current) return;
    const next = parseFull(full);
    stackRef.current = [...stackRef.current, next.full];
    currentFullRef.current = next.full;
    writeStoredState(entryFullRef.current, next.full);
    setCurrent(next);
    window.location.hash = '#' + next.full;
    scrollTop();
  }, []);

  const replace = useCallback((target) => {
    const full = buildUrl(target);
    const next = parseFull(full);
    const prevStack = stackRef.current;
    stackRef.current = prevStack.length > 0 ? [...prevStack.slice(0, -1), next.full] : [next.full];
    currentFullRef.current = next.full;
    writeStoredState(entryFullRef.current, next.full);
    setCurrent(next);
    try {
      window.location.replace(hrefFor(next.full));
    } catch {
      window.location.hash = '#' + next.full;
    }
    scrollTop();
  }, []);

  const back = useCallback(() => {
    const prevStack = stackRef.current;
    if (prevStack.length > 1) {
      const nextStack = prevStack.slice(0, -1);
      const prevFull = nextStack[nextStack.length - 1];
      const prev = parseFull(prevFull);
      stackRef.current = nextStack;
      currentFullRef.current = prev.full;
      writeStoredState(entryFullRef.current, prev.full);
      setCurrent(prev);
      try {
        window.location.replace(hrefFor(prev.full));
      } catch {
        window.location.hash = '#' + prev.full;
      }
      scrollTop();
      return;
    }
    replace('/home');
  }, [replace]);

  return (
    <RouterContext.Provider value={{ pathname: current.pathname, params: current.params, push, replace, back }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  return useContext(RouterContext);
}
