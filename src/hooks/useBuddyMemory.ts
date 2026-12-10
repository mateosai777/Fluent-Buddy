import { useState, useCallback } from "react";
import type {
  BuddyMemory,
  BuddyAnalystReport
} from "../types/buddy";
import {
  loadBuddyMemory,
  saveBuddyMemory,
  resetBuddyMemory,
  recordWordRecoveriesInMemory,
  mergeAnalystReportIntoMemory,
  addInterestToBuddyMemory,
  removeInterestFromBuddyMemory,
  incrementWordMasteryByEnglish
} from "../services/buddyStorage";

export function useBuddyMemory() {
  const [memory, setMemory] = useState<BuddyMemory>(() => {
    const loaded = loadBuddyMemory();
    saveBuddyMemory(loaded);
    return loaded;
  });

  const recordRecoveredWords = useCallback(
    (pairs: Array<{ polishWord: string; englishWord: string }>) => {
      setMemory(current => recordWordRecoveriesInMemory(current, pairs));
    },
    []
  );

  const applyAnalystReport = useCallback(
    (report: BuddyAnalystReport) => {
      setMemory(current => mergeAnalystReportIntoMemory(current, report));
    },
    []
  );

  const addInterest = useCallback((interest: string) => {
    setMemory(current => addInterestToBuddyMemory(current, interest));
  }, []);

  const removeInterest = useCallback((interest: string) => {
    setMemory(current => removeInterestFromBuddyMemory(current, interest));
  }, []);

  const incrementWordMastery = useCallback((englishPhrase: string) => {
    setMemory(current => incrementWordMasteryByEnglish(current, englishPhrase));
  }, []);

  const replaceMemory = useCallback((newMemory: BuddyMemory) => {
    saveBuddyMemory(newMemory);
    setMemory(newMemory);
  }, []);

  const clearMemory = useCallback(() => {
    setMemory(resetBuddyMemory());
  }, []);

  return {
    memory,
    recordRecoveredWords,
    applyAnalystReport,
    addInterest,
    removeInterest,
    incrementWordMastery,
    replaceMemory,
    clearMemory
  };
}
