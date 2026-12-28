import { useState, useEffect, useCallback } from "react";

import type {
  BuddySettings
} from "../types/buddy";

import {
  loadBuddySettings,
  saveBuddySettings,
  resetBuddySettings
} from "../services/buddyStorage";

export function useBuddySettings() {
  const [settings, setSettings] =
    useState<BuddySettings>(() => {
      const loaded = loadBuddySettings();
      saveBuddySettings(loaded);
      return loaded;
    });

  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  const updateSettings = useCallback(
    (updates: Partial<BuddySettings>) => {
      setSettings(current => {
        const updated = {
          ...current,
          ...updates
        };

        saveBuddySettings(updated);

        return updated;
      });
    },
    []
  );

  const resetSettings = useCallback(() => {
    setSettings(resetBuddySettings());
  }, []);

  return {
    settings,
    updateSettings,
    resetSettings,
    ready
  };
}
