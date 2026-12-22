import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity } from 'react-native';
import * as Updates from 'expo-updates';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

const LAST_UPDATE_KEY = '@eduledger_last_update_id';

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({ message, type, onDismiss }) {
  const opacity    = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity,     { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(translateY,  { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();

    if (type !== 'downloading') {
      const t = setTimeout(dismiss, type === 'error' ? 8000 : 4000);
      return () => clearTimeout(t);
    }
  }, []);

  const dismiss = () => {
    Animated.parallel([
      Animated.timing(opacity,     { toValue: 0, duration: 250, useNativeDriver: true }),
      Animated.timing(translateY,  { toValue: 30, duration: 250, useNativeDriver: true }),
    ]).start(() => onDismiss?.());
  };

  const bgColor =
    type === 'success'     ? '#00C896' :
    type === 'downloading' ? '#6C63FF' :
    type === 'restarting'  ? '#FFB830' :
    type === 'error'       ? '#FF4D6A' :
    type === 'info'        ? '#3B9EFF' : '#6C63FF';

  const icon =
    type === 'success'     ? 'checkmark-circle' :
    type === 'downloading' ? 'cloud-download-outline' :
    type === 'restarting'  ? 'refresh-circle-outline' :
    type === 'error'       ? 'alert-circle' :
    'information-circle-outline';

  return (
    <Animated.View style={[styles.toast, { backgroundColor: bgColor, opacity, transform: [{ translateY }] }]}>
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

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OTAUpdateManager() {
  const [toast, setToast] = useState(null);

  const showToast = (message, type) => setToast({ message, type, key: Date.now() });
  const hideToast = () => setToast(null);

  useEffect(() => {
    // Small delay so the app UI loads first
    const t = setTimeout(() => {
      checkIfJustUpdated();
      checkAndUpdate();
    }, 2000);
    return () => clearTimeout(t);
  }, []);

  const checkIfJustUpdated = async () => {
    try {
      const stored  = await AsyncStorage.getItem(LAST_UPDATE_KEY);
      const current = Updates.updateId ?? null;
      if (stored && current && stored !== current) {
        await AsyncStorage.setItem(LAST_UPDATE_KEY, current);
        showToast('App updated successfully ✓', 'success');
      } else if (!stored && current) {
        await AsyncStorage.setItem(LAST_UPDATE_KEY, current);
      }
    } catch {}
  };

  const checkAndUpdate = async () => {
    // Skip in Expo Go / Metro bundler dev mode
    if (__DEV__) {
      showToast('DEV mode — OTA skipped', 'info');
      return;
    }

    // Show what expo-updates sees on this device
    const isEnabled  = Updates.isEnabled;
    const channel    = Updates.channel;
    const updateId   = Updates.updateId;
    const runtime    = Updates.runtimeVersion;

    if (!isEnabled) {
      showToast(`OTA disabled in APK — isEnabled:false`, 'error');
      return;
    }

    // Show current state briefly
    showToast(`Checking updates… ch:${channel ?? 'null'} rt:${runtime ?? 'null'}`, 'info');

    try {
      const check = await Updates.checkForUpdateAsync();

      if (!check.isAvailable) {
        // Replace info toast with "up to date"
        showToast('App is up to date ✓', 'success');
        return;
      }

      showToast('Update available — downloading...', 'downloading');

      const current = Updates.updateId ?? 'none';
      await AsyncStorage.setItem(LAST_UPDATE_KEY, current);

      await Updates.fetchUpdateAsync();

      showToast('Update downloaded! Restarting...', 'restarting');
      await new Promise(resolve => setTimeout(resolve, 1500));
      await Updates.reloadAsync();

    } catch (err) {
      showToast(`OTA error: ${err.message}`, 'error');
    }
  };

  if (!toast) return null;

  return (
    <View style={styles.container} pointerEvents="box-none">
      <Toast
        key={toast.key}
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
    fontSize: 12,
    fontWeight: '700',
  },
});
