import { PHRASES_A1 } from './phrasesA1';
import { PHRASES_A1_PACK2 } from './phrasesA1Pack2';
import { PHRASES_A2 } from './phrasesA2';
import { PHRASES_A2_PACK2 } from './phrasesA2Pack2';
import { PHRASES_B1 } from './phrasesB1';
import { PHRASES_B1_PACK2 } from './phrasesB1Pack2';
import { PHRASES_B2 } from './phrasesB2';
import { PACK2_EVERYDAY } from './pack2Everyday';
import { PACK2_BUSINESS } from './pack2Business';
import { PACK2_TRAVEL } from './pack2Travel';
import { PACK2_SOCIAL } from './pack2Social';
import { PACK2_WORK } from './pack2Work';
import { PACK2_PERSONAL } from './pack2Personal';
import { EnglishLevel, PhraseItem, PhraseLevel } from '../types';

/**
 * Audited CEFR recalibration map (verified against actual phrase text & IDs):
 * - Zero missing/dead IDs.
 * - Zero mis-shifted everyday A1/A2/B1 expressions pushed into C1/C2.
 * - Only genuinely elevated idioms, grammar structures, and C1/C2 discourse markers are overridden.
 */
export const CEFR_RECALIBRATED_LEVEL_OVERRIDES: Record<string, EnglishLevel> = {
  // Verified A2 -> B1 / B2
  p2_ev_40: 'B1', // "I'm getting the hang of it."
  p2_wk_32: 'B2', // "I'm swamped right now."

  // Verified B1 -> B2 / C1
  b1_7: 'B2', // "To make matters worse..."
  b1_12: 'B2', // "On the one hand... On the other hand..."
  b1_27: 'B2', // "There is no point in arguing."
  b1_33: 'B2', // "It slipped my mind."
  b1_40: 'C1', // "Under no circumstances."
  b1_41: 'B2', // "It's up in the air."
  b1_43: 'B2', // "Cost an arm and a leg."
  b1_44: 'B2', // "Hit the nail on the head."
  b1_46: 'B2', // "Break a leg!"
  p2_ev_45: 'B2', // "Let's play it by ear."
  p2_ev_51: 'B2', // "It's on the tip of my tongue."
  p2_ev_59: 'B2', // "It's high time we left."
  p2_soc_40: 'B2', // "You're pulling my leg, right?"

  // Verified B2 -> C1 / C2 (Advanced & Mastery)
  b2_2: 'C1', // "Taking everything into account..."
  b2_8: 'C1', // "It goes without saying that..."
  b2_11: 'C1', // "Having said that..."
  b2_12: 'C2', // "By and large..."
  b2_15: 'C1', // "It is widely acknowledged that..."
  b2_18: 'C1', // "To bridge the gap..."
  b2_20: 'C1', // "Rise to the occasion."
  b2_21: 'C1', // "Play a pivotal role."
  b2_28: 'C1', // "Strike a balance."
  b2_29: 'C2', // "Be that as it may..."
  b2_30: 'C1', // "Set the bar high."
  b2_45: 'C1', // "Don't count your chickens before they hatch."
  p2_ev_61: 'C1', // "It's a double-edged sword."
  p2_ev_67: 'C1', // "I'm spread a bit thin lately."
  p2_tr_70: 'C1', // "I got flagged for a random security check."
  p2_soc_72: 'C1', // "Give him the benefit of the doubt."
  p2_wk_65: 'C1', // "Let's focus on low-hanging fruit first."
  p2_wk_70: 'C1', // "Let's not micromanage the team."
  p2_wk_73: 'C1' // "She's a huge asset to the team."
};

function applyAuditedCefrLevel(phrase: PhraseItem, defaultLevel?: EnglishLevel): PhraseItem {
  const override = CEFR_RECALIBRATED_LEVEL_OVERRIDES[phrase.id];
  const resolvedLevel: EnglishLevel = override || phrase.level || defaultLevel || 'B1';
  return {
    ...phrase,
    level: resolvedLevel
  };
}

export const ALL_PHRASES: PhraseItem[] = [
  ...PHRASES_A1.map(p => applyAuditedCefrLevel(p, 'A1')),
  ...PHRASES_A1_PACK2.map(p => applyAuditedCefrLevel(p, 'A1')),
  ...PHRASES_A2.map(p => applyAuditedCefrLevel(p, 'A2')),
  ...PHRASES_A2_PACK2.map(p => applyAuditedCefrLevel(p, 'A2')),
  ...PHRASES_B1.map(p => applyAuditedCefrLevel(p, 'B1')),
  ...PHRASES_B1_PACK2.map(p => applyAuditedCefrLevel(p, 'B1')),
  ...PHRASES_B2.map(p => applyAuditedCefrLevel(p, 'B2')),
  ...PACK2_EVERYDAY.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_BUSINESS.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_TRAVEL.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_SOCIAL.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_WORK.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_PERSONAL.map(p => applyAuditedCefrLevel(p)),
];

/**
 * Returns true if the entry contains only a single bare word (e.g. "car", "hi", "hello", "thanks").
 * Single words belong exclusively to level A0 and must never be mixed into A1–C2 phrase pools.
 */
export function isSingleWordEntry(text: string): boolean {
  const tokens = (text || '')
    .trim()
    .replace(/[’‘`]/g, "'")
    .split(/\s+/)
    .map(tok => tok.replace(/[^a-zA-Z0-9\u00C0-\u024F'-]/g, ''))
    .filter(tok => tok.length > 0 && /[a-zA-Z0-9\u00C0-\u024F]/.test(tok));
  return tokens.length <= 1;
}

export function getPhraseLevel(phrase: PhraseItem): PhraseLevel {
  if (isSingleWordEntry(phrase.phrase)) return 'A0';
  if (phrase.level === 'A0') return 'A0';
  const override = CEFR_RECALIBRATED_LEVEL_OVERRIDES[phrase.id];
  if (override) return override;
  if (phrase.level) return phrase.level;
  const prefix = phrase.id.split('_')[0]?.toUpperCase();
  if (
    prefix === 'A0' ||
    prefix === 'A1' ||
    prefix === 'A2' ||
    prefix === 'B1' ||
    prefix === 'B2' ||
    prefix === 'C1' ||
    prefix === 'C2'
  ) {
    return prefix;
  }
  return 'B1';
}

export function normalizePhraseBookLevel(level?: PhraseLevel): PhraseLevel {
  if (
    level === 'A0' ||
    level === 'A1' ||
    level === 'A2' ||
    level === 'B1' ||
    level === 'B2' ||
    level === 'C1' ||
    level === 'C2'
  ) {
    return level;
  }
  return 'B1';
}

/**
 * Matches a phrase against the user's active CEFR level.
 * - A1, A2, B1, B2 match their exact calibrated level.
 * - C1 and C2 match the advanced C1–C2 proficiency band.
 */
export function matchesActivePhraseLevel(phrase: PhraseItem, activeLevel: EnglishLevel): boolean {
  const phraseLvl = getPhraseLevel(phrase);
  if (activeLevel === 'C1' || activeLevel === 'C2') {
    return phraseLvl === 'C1' || phraseLvl === 'C2';
  }
  return phraseLvl === activeLevel;
}

/**
 * Matches a phrase against an explicit CEFR level band ('A1' | 'A2' | 'B1' | 'B2' | 'C1_C2').
 */
export function matchesCefrBand(
  phrase: PhraseItem,
  band: 'A1' | 'A2' | 'B1' | 'B2' | 'C1_C2'
): boolean {
  const phraseLvl = getPhraseLevel(phrase);
  if (band === 'C1_C2') {
    return phraseLvl === 'C1' || phraseLvl === 'C2';
  }
  return phraseLvl === band;
}

export {
  PHRASES_A1,
  PHRASES_A1_PACK2,
  PHRASES_A2,
  PHRASES_A2_PACK2,
  PHRASES_B1,
  PHRASES_B1_PACK2,
  PHRASES_B2,
  PACK2_EVERYDAY,
  PACK2_BUSINESS,
  PACK2_TRAVEL,
  PACK2_SOCIAL,
  PACK2_WORK,
  PACK2_PERSONAL,
};

