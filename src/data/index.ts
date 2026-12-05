import { PHRASES_A1 } from './phrasesA1';
import { PHRASES_A2 } from './phrasesA2';
import { PHRASES_B1 } from './phrasesB1';
import { PHRASES_B2 } from './phrasesB2';
import { PACK2_EVERYDAY } from './pack2Everyday';
import { PACK2_BUSINESS } from './pack2Business';
import { PACK2_TRAVEL } from './pack2Travel';
import { PACK2_SOCIAL } from './pack2Social';
import { PACK2_WORK } from './pack2Work';
import { PACK2_PERSONAL } from './pack2Personal';
import { EnglishLevel, PhraseItem } from '../types';

export const ALL_PHRASES: PhraseItem[] = [
  ...PHRASES_A1.map(p => ({ ...p, level: 'A1' as EnglishLevel })),
  ...PHRASES_A2.map(p => ({ ...p, level: 'A2' as EnglishLevel })),
  ...PHRASES_B1.map(p => ({ ...p, level: 'B1' as EnglishLevel })),
  ...PHRASES_B2.map(p => ({ ...p, level: 'B2' as EnglishLevel })),
  ...PACK2_EVERYDAY,
  ...PACK2_BUSINESS,
  ...PACK2_TRAVEL,
  ...PACK2_SOCIAL,
  ...PACK2_WORK,
  ...PACK2_PERSONAL,
];

export function getPhraseLevel(phrase: PhraseItem): EnglishLevel {
  if (phrase.level) return phrase.level;
  const prefix = phrase.id.split('_')[0]?.toUpperCase();
  if (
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

export function normalizePhraseBookLevel(level?: EnglishLevel): EnglishLevel {
  return level === 'A1' || level === 'A2' || level === 'B1' || level === 'B2' ? level : 'B2';
}

/**
 * Matches a phrase against the user's active CEFR level.
 * Because built-in phrases span A1–B2 while chat-saved phrases on C1/C2 carry C1/C2,
 * learners on C1/C2 match both B2 built-in phrases and their own C1/C2 saved phrases.
 */
export function matchesActivePhraseLevel(phrase: PhraseItem, activeLevel: EnglishLevel): boolean {
  return normalizePhraseBookLevel(getPhraseLevel(phrase)) === normalizePhraseBookLevel(activeLevel);
}

export {
  PHRASES_A1,
  PHRASES_A2,
  PHRASES_B1,
  PHRASES_B2,
  PACK2_EVERYDAY,
  PACK2_BUSINESS,
  PACK2_TRAVEL,
  PACK2_SOCIAL,
  PACK2_WORK,
  PACK2_PERSONAL,
};

