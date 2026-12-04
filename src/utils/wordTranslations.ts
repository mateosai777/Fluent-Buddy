import { lookupComprehensiveDictionary } from './comprehensiveDictionary';

export function getQuickWordTranslation(phrase: string): string {
  return lookupComprehensiveDictionary(phrase);
}
