import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const MAX_COMPARE = 4;
const STORAGE_KEY = 'fundbridge.compare';

const CompareContext = createContext(null);

function readStored() {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((f) => f && f.id).slice(0, MAX_COMPARE) : [];
  } catch {
    return []; // storage can be blocked; comparing still works for this page view
  }
}

/** Remembers which funds are picked for comparison while the visitor browses. */
export function CompareProvider({ children, initial }) {
  const [items, setItems] = useState(() => initial ?? readStored());
  const [message, setMessage] = useState('');
  // Coins flying from an "Add to compare" button to the Compare link in the header.
  const [flights, setFlights] = useState([]);
  const launch = useCallback((rect) => {
    setFlights((f) => [...f, { id: `${Date.now()}-${Math.random()}`, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }]);
  }, []);
  const land = useCallback((id) => setFlights((f) => f.filter((x) => x.id !== id)), []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items]);

  const isSelected = useCallback((id) => items.some((f) => f.id === id), [items]);

  const toggle = useCallback(
    (fund) => {
      if (items.some((f) => f.id === fund.id)) {
        setItems(items.filter((f) => f.id !== fund.id));
        setMessage('');
        return true;
      }
      if (items.length >= MAX_COMPARE) {
        setMessage(`You can compare up to ${MAX_COMPARE} funds. Remove one to add ${fund.name}.`);
        return false;
      }
      setItems([...items, { id: fund.id, name: fund.name }]);
      setMessage('');
      return true;
    },
    [items],
  );

  const remove = useCallback((id) => {
    setItems((prev) => prev.filter((f) => f.id !== id));
    setMessage('');
  }, []);

  const replaceAll = useCallback((funds) => {
    setItems(funds.slice(0, MAX_COMPARE).map((f) => ({ id: f.id, name: f.name })));
    setMessage('');
  }, []);

  const clear = useCallback(() => {
    setItems([]);
    setMessage('');
  }, []);

  const value = useMemo(
    () => ({ items, message, isSelected, toggle, remove, replaceAll, clear, dismissMessage: () => setMessage(''), flights, launch, land }),
    [items, message, isSelected, toggle, remove, replaceAll, clear, flights, launch, land],
  );
  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

export function useCompareSelection() {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error('useCompareSelection must be used inside <CompareProvider>');
  return ctx;
}
