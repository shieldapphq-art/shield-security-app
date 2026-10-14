/**
 * Secure session storage for Supabase Auth.
 *
 * Uses the device Keychain (iOS) / Keystore (Android) via expo-secure-store so
 * refresh tokens are not sitting in plain AsyncStorage (which is backed up and
 * easier to extract from a compromised device).
 *
 * Falls back to AsyncStorage only when SecureStore is unavailable (e.g. some
 * web / Expo Go edge cases) so local development still works.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

async function canUseSecureStore(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export const secureAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    if (await canUseSecureStore()) {
      try {
        return await SecureStore.getItemAsync(key, SECURE_OPTIONS);
      } catch {
        // Fall through to AsyncStorage for migration reads.
      }
    }
    return AsyncStorage.getItem(key);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (await canUseSecureStore()) {
      await SecureStore.setItemAsync(key, value, SECURE_OPTIONS);
      // Clear any legacy plaintext copy so tokens aren't left behind.
      try {
        await AsyncStorage.removeItem(key);
      } catch {
        /* ignore */
      }
      return;
    }
    await AsyncStorage.setItem(key, value);
  },

  async removeItem(key: string): Promise<void> {
    if (await canUseSecureStore()) {
      try {
        await SecureStore.deleteItemAsync(key, SECURE_OPTIONS);
      } catch {
        /* ignore */
      }
    }
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};
