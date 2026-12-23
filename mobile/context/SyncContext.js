import React, {
  createContext, useContext, useState, useEffect, useCallback, useRef, useMemo,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getPendingCount } from '../database/syncQueue';
import { setSyncCallback } from '../services/firebase';

const STORAGE_KEY = '@eduledger_last_synced';
const SyncContext = createContext(null);

export function SyncProvider({ children }) {
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [pendingCount, setPendingCount]  = useState(0);
  const intervalRef = useRef(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((val) => { if (val) setLastSyncedAt(val); })
      .catch(() => {});
  }, []);

  const refreshPending = useCallback(async () => {
    try {
      const count = await getPendingCount();
      setPendingCount(count);
    } catch {}
  }, []);

  useEffect(() => {
    refreshPending();
    intervalRef.current = setInterval(refreshPending, 60_000);
    return () => clearInterval(intervalRef.current);
  }, [refreshPending]);

  const recordSync = useCallback(async () => {
    const now = new Date().toISOString();
    setLastSyncedAt(now);
    // Re-read actual queue count — partial flushes leave items queued
    refreshPending();
    try {
      await AsyncStorage.setItem(STORAGE_KEY, now);
    } catch {}
  }, [refreshPending]);

  useEffect(() => {
    setSyncCallback(recordSync);
    return () => setSyncCallback(null);
  }, [recordSync]);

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
