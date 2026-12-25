import { createContext, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { loadBook, saveBook } from './data/database';
import { prepareProfile } from './data/repository';
import { autoSave, dateKey, stats } from './money';

const Store = createContext(null);
export const useBook = () => useContext(Store);

function applySavings(book, now) {
  const active = book?.active;
  const profile = book?.profiles[active];
  if (!profile || profile.demo) return book;
  const updated = autoSave(profile, now);
  return updated === profile ? book : { ...book, profiles: { ...book.profiles, [active]: updated } };
}
export function Ledger({ children, loading, errorView }) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => dateKey(new Date()));
  const active = book?.active;
  const profile = book?.profiles[active];
  const today = profile?.demo ? '2026-12-24' : now;

  function load() {
    return loadBook()
      .then((value) => {
        setBook(applySavings(value, dateKey(new Date())));
        setError('');
      })
      .catch(() => setError('Could not open your saved records.'));
  }
  useEffect(() => {
    load();
    const refresh = () => {
      const date = dateKey(new Date());
      setNow(date);
      setBook((prev) => applySavings(prev, date));
    };
    const sub = AppState.addEventListener('change', refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  function persist(value) {
    return saveBook(value)
      .then(() => setError(''))
      .catch(() => setError('Changes could not be saved. Keep the app open and retry.'));
  }
  useEffect(() => {
    if (book) persist(book);
  }, [book]);
  if (error) return errorView(error, () => (book ? persist(book) : load()));
  if (!book) return loading;
  function select(id, initial) {
    const value = initial && !book.profiles[id] ? prepareProfile(initial, randomUUID) : null;
    setBook((prev) =>
      applySavings(
        { active: id, profiles: value ? { ...prev.profiles, [id]: value } : prev.profiles },
        now,
      ),
    );
  }
  function update(change) {
    setBook((prev) => {
      const data = prev.profiles[active];
      const patch = typeof change === 'function' ? change(data) : change;
      return applySavings(
        { ...prev, profiles: { ...prev.profiles, [active]: { ...data, ...patch } } },
        now,
      );
    });
  }
  const summary = profile ? stats(profile, today) : null;
  return (
    <Store.Provider value={{ profile, profiles: book.profiles, select, update, today, summary }}>
      {children}
    </Store.Provider>
  );
}
