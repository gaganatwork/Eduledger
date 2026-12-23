import React, { useEffect, useState, useRef } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { MonthProvider } from '../context/MonthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { SyncProvider, useSync } from '../context/SyncContext';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initDB, initAttendanceTable, initReceiptsTable, getDB, resetDB } from '../database/db';
import {
  restoreFromCloud,
  restoreAttendanceFromCloud,
  cloudHasData,
  flushSyncQueue,
  clearLocalData,
} from '../services/firebase';
import LoadingScreen from '../components/LoadingScreen';
import OTAUpdateManager from '../components/OTAUpdateManager';

function DBLoader({ children }) {
  const { isLoggedIn, user } = useAuth();
  const { recordSync, refreshPending } = useSync();
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('Starting...');

  const appState = useRef(AppState.currentState);
  const wasOffline = useRef(false);
  const lastUid = useRef(null);

  useEffect(() => {
    const setup = async () => {
      try {
        setReady(false);
        setStatus('Initializing database...');
        await initDB();
        await initAttendanceTable();
        await initReceiptsTable();

        if (isLoggedIn && user) {
          const currentUid = user.uid;

          if (lastUid.current && lastUid.current !== currentUid) {
            setStatus('Switching account...');
            await clearLocalData();
          }
          lastUid.current = currentUid;

          const database = await getDB();
          const existingStudent = await database.getFirstAsync(`SELECT id FROM students LIMIT 1`);
          const existingAttendance = await database.getFirstAsync(`SELECT id FROM attendance LIMIT 1`);

          if (!existingStudent) {
            setStatus('Checking cloud backup...');
            const hasCloud = await cloudHasData();
            if (hasCloud) {
              setStatus('Restoring your data...');
              await restoreFromCloud();
              setStatus('Data restored!');
            } else {
              setStatus('Ready!');
            }
          } else if (!existingAttendance) {
            setStatus('Restoring attendance...');
            await restoreAttendanceFromCloud();
            setStatus('Ready!');
          }

          await flushSyncQueue(recordSync);
          refreshPending();
        }

        setReady(true);
      } catch (err) {
        console.log('Setup error:', err.message);
        setReady(true);
      }
    };

    setup();
  }, [isLoggedIn, user?.uid]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const isOnline = state.isConnected && state.isInternetReachable;
      if (isOnline && wasOffline.current) {
        console.log('🌐 Back online — flushing sync queue...');
        flushSyncQueue(recordSync).then(refreshPending);
      }
      wasOffline.current = !isOnline;
    });
    return () => unsubscribe();
  }, [recordSync, refreshPending]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (appState.current.match(/inactive|background/) && nextState === 'active') {
        resetDB();
        if (isLoggedIn) {
          flushSyncQueue(recordSync).then(refreshPending);
        }
      }
      appState.current = nextState;
    });
    return () => subscription.remove();
  }, [recordSync, refreshPending, isLoggedIn]);

  if (!ready) return <LoadingScreen message={status} />;
  return children;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <MonthProvider>
            <SyncProvider>
              <DBLoader>
                <StatusBar style="light" />
                <Stack screenOptions={{ headerShown: false }} />
                <OTAUpdateManager />
              </DBLoader>
            </SyncProvider>
          </MonthProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
