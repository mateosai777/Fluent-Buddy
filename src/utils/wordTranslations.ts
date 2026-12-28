import { ALL_PHRASES } from '../data';
import {
  lookupComprehensiveDictionary,
  hasStaticPolishTranslation as hasDictStaticPolishTranslation
} from './comprehensiveDictionary';

const INITIAL_PHRASE_MAP: Record<string, string> = {};
for (const item of ALL_PHRASES) {
  if (item.phrase && item.translation) {
    const normalized = item.phrase
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (normalized) {
      INITIAL_PHRASE_MAP[normalized] = item.translation;
    }
  }
}

export function getQuickWordTranslation(phrase: string): string {
  const cleaned = phrase
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned && INITIAL_PHRASE_MAP[cleaned]) {
    return INITIAL_PHRASE_MAP[cleaned];
  }
  return lookupComprehensiveDictionary(phrase);
}

export function hasStaticPolishTranslation(phrase: string): boolean {
  const cleaned = phrase
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned && INITIAL_PHRASE_MAP[cleaned]) {
    return true;
  }
  return hasDictStaticPolishTranslation(phrase);
}
