/**
 * SyncContext — tracks the last successful cloud sync timestamp and the
 * number of operations still queued for sync.
 *
 * Consumers call:
 *   const { lastSyncedAt, pendingCount, recordSync, refreshPending } = useSync();
 *
 * - lastSyncedAt  : ISO timestamp string | null
 * - pendingCount  : number of rows in sync_queue
 * - recordSync()  : call after a successful cloud flush to stamp the time
 * - refreshPending(): re-read sync_queue count (call after any mutation)
 */
import React, {
  createContext, useContext, useState, useEffect, useCallback, useRef, useMemo,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getPendingCount, getPendingQueue } from '../database/syncQueue';
import { setSyncCallback } from '../services/firebase';

const STORAGE_KEY = '@eduledger_last_synced';

const SyncContext = createContext(null);

export function SyncProvider({ children }) {
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [pendingCount, setPendingCount]  = useState(0);
  const intervalRef = useRef(null);

  // ── Load persisted timestamp once on mount ──────────────────────────────
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((val) => { if (val) setLastSyncedAt(val); })
      .catch(() => {});
  }, []);

  // ── Poll pending queue COUNT every 60 s (was SELECT * every 30s) ───────────
  const refreshPending = useCallback(async () => {
    try {
      const count = await getPendingCount();
      setPendingCount(count);
    } catch {
      // silently ignore
    }
  }, []);

  useEffect(() => {
    refreshPending(); // initial read
    intervalRef.current = setInterval(refreshPending, 60_000); // every 60s, not 30s
    return () => clearInterval(intervalRef.current);
  }, [refreshPending]);

  // ── Record a successful sync ─────────────────────────────────────────────
  const recordSync = useCallback(async () => {
    const now = new Date().toISOString();
    setLastSyncedAt(now);
    setPendingCount(0); // queue was just flushed
    try {
      await AsyncStorage.setItem(STORAGE_KEY, now);
    } catch {}
  }, []);

  // ── Register recordSync as the module-level callback in firebase.js ──────
  useEffect(() => {
    setSyncCallback(recordSync);
    return () => setSyncCallback(null);
  }, [recordSync]);

  // Memoize value so consumers only re-render when something actually changes
  const value = useMemo(
    () => ({ lastSyncedAt, pendingCount, recordSync, refreshPending }),
    [lastSyncedAt, pendingCount, recordSync, refreshPending]
  );

  return (
    <SyncContext.Provider value={value}>
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync must be used within SyncProvider');
  return ctx;
}
