import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { ReservoirItem } from '../types';

// The reservoir lives only in this browser: no accounts, no server storage.
// With the Chrome extension installed it is mirrored there too (the extension
// keeps its own copy so capturing and its popup work without this page), and
// the two are merged whenever this page is open.
const STORAGE_KEY = 'epoche_reservoir';
const REMOVED_KEY = 'epoche_reservoir_removed';
const MAX_TEXT = 2000;
const MAX_REMOVED = 1000;

interface ReservoirContextType {
  items: ReservoirItem[];
  addItem: (text: string, sourceUrl?: string, sourceTitle?: string) => void;
  removeItem: (id: string) => void;
  importItems: (incoming: unknown) => number;
}

const ReservoirContext = createContext<ReservoirContextType | undefined>(undefined);

function load(): ReservoirItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    return [];
  }
}

// Ids of removed fragments, so a sync does not bring them back
function loadRemoved(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(REMOVED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function isItem(value: unknown): value is ReservoirItem {
  const v = value as ReservoirItem;
  return !!v && typeof v.id === 'string' && typeof v.text === 'string' && v.text.trim() !== '';
}

function normalize(value: unknown): ReservoirItem | null {
  const v = value as Partial<ReservoirItem>;
  if (!v || typeof v.text !== 'string' || !v.text.trim()) return null;
  return {
    id: typeof v.id === 'string' && v.id ? v.id : crypto.randomUUID(),
    text: v.text.trim().slice(0, MAX_TEXT),
    // Only http(s): imported files or pages could otherwise smuggle javascript: links
    source_url: typeof v.source_url === 'string' && /^https?:\/\//i.test(v.source_url) ? v.source_url : undefined,
    source_title: typeof v.source_title === 'string' ? v.source_title : undefined,
    created_at: typeof v.created_at === 'string' ? v.created_at : new Date().toISOString(),
  };
}

export function ReservoirProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ReservoirItem[]>(load);
  const [removed, setRemoved] = useState<string[]>(loadRemoved);
  const itemsRef = useRef(items);
  const removedRef = useRef(removed);
  itemsRef.current = items;
  removedRef.current = removed;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      localStorage.setItem(REMOVED_KEY, JSON.stringify(removed));
    } catch {
      // Storage full or blocked: keep working in memory
    }
    // Tell the extension (if installed) where we stand; it answers with a sync
    window.postMessage({ type: 'epoche:reservoir-state', items, removed }, window.location.origin);
  }, [items, removed]);

  // Merge new items, skipping ids or texts we already hold. Returns how many were added.
  const merge = useCallback((incoming: unknown[]): number => {
    const fresh = incoming.map(normalize).filter((i): i is ReservoirItem => i !== null);
    const isNew = (list: ReservoirItem[]) => {
      const ids = new Set(list.map(i => i.id));
      const texts = new Set(list.map(i => i.text));
      return fresh.filter(i => !ids.has(i.id) && !texts.has(i.text));
    };
    const added = isNew(itemsRef.current).length;
    setItems(prev => {
      const toAdd = isNew(prev);
      return toAdd.length ? [...toAdd, ...prev] : prev;
    });
    return added;
  }, []);

  // Added by hand or from a file: the user wants it, even if it was removed
  // before, so it gets a new id that no old removal applies to
  const revive = useCallback((value: unknown): unknown => {
    const v = value as Partial<ReservoirItem> | null;
    return v && typeof v.id === 'string' && removedRef.current.includes(v.id) ? { ...v, id: undefined } : value;
  }, []);

  const addItem = useCallback((text: string, sourceUrl?: string, sourceTitle?: string) => {
    merge([{ text, source_url: sourceUrl, source_title: sourceTitle }]);
  }, [merge]);

  const removeItem = useCallback((id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
    setRemoved(prev => (prev.includes(id) ? prev : [...prev, id].slice(-MAX_REMOVED)));
  }, []);

  const importItems = useCallback((incoming: unknown) => {
    return Array.isArray(incoming) ? merge(incoming.map(revive)) : 0;
  }, [merge, revive]);

  // Bridge from the Chrome extension (extension/bridge.js): after we announce
  // our state it tells us which fragments we lack and which were removed elsewhere.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data;

      if (data?.type === 'epoche:extension-ready') {
        // The extension's script loaded after us and missed our first announcement
        window.postMessage(
          { type: 'epoche:reservoir-state', items: itemsRef.current, removed: removedRef.current },
          window.location.origin,
        );
      }

      if (data?.type === 'epoche:reservoir-sync') {
        const gone = new Set<unknown>(Array.isArray(data.remove) ? data.remove : []);
        if (gone.size) setItems(prev => (prev.some(i => gone.has(i.id)) ? prev.filter(i => !gone.has(i.id)) : prev));
        if (Array.isArray(data.add)) {
          const mine = new Set(removedRef.current);
          merge(data.add.filter((i: { id?: unknown }) => !mine.has(i?.id as string) && !gone.has(i?.id)));
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [merge]);

  return (
    <ReservoirContext.Provider value={{ items, addItem, removeItem, importItems }}>
      {children}
    </ReservoirContext.Provider>
  );
}

export function useReservoir() {
  const context = useContext(ReservoirContext);
  if (context === undefined) {
    throw new Error('useReservoir must be used within a ReservoirProvider');
  }
  return context;
}
