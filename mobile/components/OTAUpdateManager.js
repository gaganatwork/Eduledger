/**
 * OTAUpdateManager
 *
 * Checks for OTA updates on every app launch.
 * Flow:
 *   1. On mount → check for update
 *   2. If available → show "Update available, downloading..." toast
 *   3. Download & apply update
 *   4. Show "Update downloaded! Restarting..." toast
 *   5. Reload the app
 *   6. After restart → cross-check that the new update is running → show "App updated ✓" toast
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity,
} from 'react-native';
import * as Updates from 'expo-updates';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

const LAST_UPDATE_KEY = '@eduledger_last_update_id';

// ─── Toast component ──────────────────────────────────────────────────────────
function Toast({ message, type, onDismiss }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    // Slide in
    Animated.parallel([
      Animated.timing(opacity,     { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(translateY,  { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();

    // Auto-dismiss after 4 seconds (except for 'downloading' which stays until done)
    if (type !== 'downloading') {
      const t = setTimeout(() => dismiss(), 4000);
      return () => clearTimeout(t);
    }
  }, []);

  const dismiss = () => {
    Animated.parallel([
      Animated.timing(opacity,    { toValue: 0, duration: 250, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 30, duration: 250, useNativeDriver: true }),
    ]).start(() => onDismiss?.());
  };

  const bgColor = type === 'success'     ? '#00C896'
                : type === 'downloading' ? '#6C63FF'
                : type === 'restarting'  ? '#FFB830'
                : '#6C63FF';

  const icon = type === 'success'     ? 'checkmark-circle'
             : type === 'downloading' ? 'cloud-download-outline'
             : type === 'restarting'  ? 'refresh-circle-outline'
             : 'information-circle-outline';

  return (
    <Animated.View style={[
      styles.toast,
      { backgroundColor: bgColor, opacity, transform: [{ translateY }] },
    ]}>
      <Ionicons name={icon} size={18} color="#fff" />
      <Text style={styles.toastText}>{message}</Text>
      {type !== 'downloading' && (
        <TouchableOpacity onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close" size={16} color="rgba(255,255,255,0.8)" />
        </TouchableOpacity>
      )}
    </Animated.View>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function OTAUpdateManager() {
  const [toast, setToast] = useState(null); // { message, type }

  const showToast = (message, type) => setToast({ message, type });
  const hideToast = () => setToast(null);

  useEffect(() => {
    checkAndUpdate();
    checkIfJustUpdated();
  }, []);

  // ── Cross-check: did we just restart after an update? ──────────────────────
  const checkIfJustUpdated = async () => {
    try {
      const stored  = await AsyncStorage.getItem(LAST_UPDATE_KEY);
      const current = Updates.updateId ?? null;

      if (stored && current && stored !== current) {
        // Update ID changed — we're running a new update
        await AsyncStorage.setItem(LAST_UPDATE_KEY, current);
        showToast('App updated successfully ✓', 'success');
      } else if (!stored && current) {
        // First time storing the update ID
        await AsyncStorage.setItem(LAST_UPDATE_KEY, current);
      }
    } catch {}
  };

  // ── Check for and apply update ─────────────────────────────────────────────
  const checkAndUpdate = async () => {
    // expo-updates doesn't work in Expo Go or development builds
    if (__DEV__) return;

    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) return; // No update — silent

      // Update available
      showToast('Update available — downloading...', 'downloading');

      // Store current update ID before reloading so we can detect the change
      const current = Updates.updateId ?? 'none';
      await AsyncStorage.setItem(LAST_UPDATE_KEY, current);

      // Download update
      await Updates.fetchUpdateAsync();

      // Show restart toast briefly then reload
      showToast('Update downloaded! Restarting...', 'restarting');
      await new Promise(resolve => setTimeout(resolve, 1500));

      // Reload app with the new update
      await Updates.reloadAsync();

    } catch (err) {
      // Silently ignore — network errors, no update, etc.
      hideToast();
    }
  };

  if (!toast) return null;

  return (
    <View style={styles.container} pointerEvents="box-none">
      <Toast
        key={toast.message}
        message={toast.message}
        type={toast.type}
        onDismiss={hideToast}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 90,
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
    width: '100%',
  },
  toastText: {
    flex: 1,
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
});
