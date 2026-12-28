import { PHRASES_A1 } from './phrasesA1';
import { PHRASES_A1_PACK2 } from './phrasesA1Pack2';
import { PHRASES_A1_CONFIDENCE } from './phrasesA1Confidence';
import { PHRASES_A2 } from './phrasesA2';
import { PHRASES_A2_PACK2 } from './phrasesA2Pack2';
import { PHRASES_A2_CONFIDENCE } from './phrasesA2Confidence';
import { PHRASES_B1 } from './phrasesB1';
import { PHRASES_B1_PACK2 } from './phrasesB1Pack2';
import { PHRASES_B1_CONFIDENCE } from './phrasesB1Confidence';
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
  // Verified A2 -> A1 (basic survival, everyday requests & feelings)
  a2_6: 'A1', // "How much does it cost?"
  a2_9: 'A1', // "What is your favorite food?"
  a2_11: 'A1', // "Could you repeat that, please?"
  a2_16: 'A1', // "The weather is wonderful today."
  a2_23: 'A1', // "My phone battery is dead."
  a2_27: 'A1', // "I have a headache."
  a2_29: 'A1', // "I live in a small apartment."
  a2_32: 'A1', // "Where are my keys?"
  a2_35: 'A1', // "Let's take a break."
  a2_40: 'A1', // "I agree with you."
  a2_43: 'A1', // "That sounds great!"
  a2_49: 'A1', // "Happy birthday!"
  a2_50: 'A1', // "Have a wonderful weekend!"
  p2_ev_19: 'A1', // "It doesn't matter."
  p2_ev_20: 'A1', // "I'm in a hurry."
  p2_ev_24: 'A1', // "I'll be right back."
  p2_ev_25: 'A1', // "What a great idea!"
  p2_ev_26: 'A1', // "I'm not sure yet."
  p2_ev_27: 'A1', // "That's so kind of you."
  p2_ev_29: 'A1', // "I'll take it."
  p2_ev_30: 'A1', // "My Wi-Fi isn't working."
  p2_ev_31: 'A1', // "I need to charge my phone."
  p2_ev_95: 'A1', // "I'll be there in ten minutes."
  p2_soc_27: 'A1', // "Feel better soon!"
  p2_soc_31: 'A1', // "Can I bring anything?"
  p2_tr_19: 'A1', // "My flight is delayed."
  p2_tr_27: 'A1', // "Could you call a taxi for me?"

  // Verified B1 -> A2 (common high-frequency conversation fillers & opinions)
  b1_6: 'A2', // "What do you think about that?"
  b1_11: 'A2', // "In my opinion..."
  b1_13: 'A2', // "That makes sense."
  b1_14: 'A2', // "I have no idea."
  b1_15: 'A2', // "It's up to you."
  b1_16: 'A2', // "Take your time."
  b1_17: 'A2', // "Let me know if you need anything."
  b1_18: 'A2', // "I completely agree with you."
  b1_30: 'A2', // "Let's keep in touch."
  b1_p2_43: 'A2', // "The view from the room is amazing."
  b1_p2_46: 'A2', // "There's no hot water in the shower."
  b1_p2_79: 'A2', // "I had no idea!"
  b1_p2_80: 'A2', // "What a relief!"
  p2_ev_47: 'A2', // "That works for me."
  p2_ev_50: 'A2', // "It's out of order."

  // Verified B2 -> A2 / B1 (everyday or intermediate expressions rated too high)
  p2_soc_75: 'A2', // "You're always welcome here."
  b2_7: 'B1', // "From my perspective..."
  b2_16: 'B1', // "To sum up..."
  p2_soc_58: 'B1', // "No offense, but..."
  p2_soc_64: 'B1', // "I owe you one."
  p2_tr_57: 'B1', // "Are there any hidden fees?"
  p2_tr_60: 'B1', // "It exceeded all my expectations."
  p2_tr_69: 'B1', // "The view is absolutely breathtaking."
  p2_tr_73: 'B1', // "Is there a cancellation policy?"
  p2_tr_112: 'B1', // "I always keep a digital backup of my documents."
  p2_per_64: 'B1', // "It's a work in progress."
  p2_per_65: 'B1', // "I'm trying to live in the moment."
  p2_per_74: 'B1', // "I'm investing in myself."
  p2_ev_70: 'B1', // "It's a win-win situation."
  p2_ev_75: 'B1', // "It pays off in the end."

  // Verified A1 -> A2 / B1 (require A2+ vocabulary, idioms or structures)
  a1_p2_5: 'A2', // "Do you have siblings?"
  p2_soc_1: 'A2', // "Long time no see!"
  p2_soc_11: 'A2', // "Text me when you get home."
  p2_wk_11: 'A2', // "I'm out of the office."
  p2_ev_7: 'A2', // "I'm running late."
  p2_ev_82: 'A2', // "I'd like to make an appointment."
  p2_ev_83: 'A2', // "Do you have anything for a headache?"
  p2_tr_15: 'A2', // "Where is baggage claim?"
  p2_per_11: 'A2', // "I'm a morning person."
  p2_per_18: 'A2', // "Family comes first."
  p2_per_84: 'A2', // "I'm proud of my progress."
  p2_per_12: 'B1', // "I'm a night owl."
  // Audited v3.31.0 A1 -> A2 / B1 refinements
  p2_biz_84: 'B1', // "We offer a one-year warranty."
  p2_biz_85: 'A2', // "Thank you for your patience."
  p2_wk_82: 'A2', // "I sent you a message on Slack."
  p2_wk_85: 'A2', // "Have a productive day!"
  p2_tr_80: 'A2', // "Can I pay contactless?"
  p2_tr_84: 'A2', // "Could I have an extra towel?"
  p2_per_14: 'A2', // "I'm proud of myself."
  p2_per_79: 'A2', // "I'm doing my best."
  p2_per_80: 'A2', // "I feel much calmer now."
  p2_per_83: 'A2', // "I drink plenty of water."

  // Verified A2 -> B1 / B2 (Present Perfect Continuous, workplace jargon, idioms)
  a2_25: 'B1', // "I am looking forward to seeing you."
  p2_per_29: 'B1', // "I've been meaning to start running."
  p2_per_35: 'B1', // "I've always dreamed of doing that."
  p2_per_88: 'B1', // "I've been sleeping much better lately."
  p2_wk_27: 'B1', // "Thanks for the heads-up."
  p2_wk_93: 'B1', // "Thanks for the quick turnaround."
  p2_wk_95: 'B1', // "I'll loop in the design team."
  p2_biz_93: 'B1', // "We're waiting for the green light."
  p2_biz_95: 'B1', // "Let's touch base on Friday."
  p2_soc_28: 'B1', // "You shouldn't have!"
  p2_soc_37: 'B1', // "I'm down for whatever."
  p2_soc_93: 'B1', // "I'll be there in ten minutes tops."
  p2_ev_34: 'B1', // "I locked myself out."
  p2_ev_40: 'B1', // "I'm getting the hang of it."
  p2_wk_32: 'B2', // "I'm swamped right now."
  // Audited v3.31.0 A2 -> B1 refinements (idioms, phrasal verbs, corporate/travel vocab)
  a2_p2_72: 'B1', // "Fair enough."
  p2_soc_20: 'B1', // "Count me in!"
  p2_soc_32: 'B1', // "You made my day!"
  p2_soc_35: 'B1', // "No hard feelings."
  p2_wk_29: 'B1', // "We're short-staffed this week."
  p2_wk_31: 'B1', // "Let's sync up tomorrow morning."
  p2_wk_92: 'B1', // "Could you grant me edit access?"
  p2_per_28: 'B1', // "I need to clear my head."
  p2_per_32: 'B1', // "I'm trying to break a bad habit."
  p2_per_37: 'B1', // "I'm getting back into shape."
  p2_per_87: 'B1', // "I'm doing a digital detox this weekend."
  p2_per_90: 'B1', // "I get anxious before public speaking."
  p2_tr_36: 'B1', // "Do I need to validate this ticket?"
  p2_tr_93: 'B1', // "My suitcase is slightly overweight."

  // Verified B1 -> B2 / C1 (idioms, discourse markers, subjunctive/inversion)
  b1_7: 'B2', // "To make matters worse..."
  b1_12: 'B2', // "On the one hand... On the other hand..."
  b1_27: 'B2', // "There is no point in arguing."
  b1_33: 'B2', // "It slipped my mind."
  b1_40: 'C1', // "Under no circumstances."
  b1_41: 'B2', // "It's up in the air."
  b1_42: 'B2', // "Speak of the devil."
  b1_43: 'B2', // "Cost an arm and a leg."
  b1_44: 'B2', // "Hit the nail on the head."
  b1_45: 'B2', // "Piece of cake."
  b1_46: 'B2', // "Break a leg!"
  b1_47: 'B2', // "Pull someone's leg."
  b1_48: 'B2', // "Once in a blue moon."
  b1_49: 'B2', // "Burn the midnight oil."
  p2_ev_43: 'B2', // "It completely slipped through the cracks."
  p2_ev_44: 'B2', // "I can't put my finger on it."
  p2_ev_45: 'B2', // "Let's play it by ear."
  p2_ev_46: 'B2', // "I'm just winging it."
  p2_ev_51: 'B2', // "It's on the tip of my tongue."
  p2_ev_54: 'B2', // "That caught me off guard."
  p2_ev_59: 'B2', // "It's high time we left."
  p2_soc_40: 'B2', // "You're pulling my leg, right?"
  p2_soc_53: 'B2', // "We drifted apart over the years."
  p2_soc_100: 'B2', // "You took the words right out of my mouth."
  p2_soc_104: 'B2', // "I didn't mean to put you on the spot."
  p2_wk_53: 'B2', // "I'm wearing many hats right now."
  p2_per_51: 'B2', // "I'm torn about what to do next."
  p2_per_55: 'B2', // "I'm finally getting into a groove."
  // Audited v3.31.0 B1 -> B2 refinements (idioms, perfect modals, corporate jargon)
  b1_4: 'B2', // "As far as I'm concerned..."
  b1_22: 'B2', // "It's worth mentioning that..."
  b1_26: 'B2', // "I should have known better."
  b1_31: 'B2', // "What's the catch?"
  b1_37: 'B2', // "That rings a bell."
  b1_p2_17: 'B2', // "It totally slipped through the cracks."
  b1_p2_49: 'B2', // "We seem to be stuck in bumper-to-bumper traffic."
  b1_p2_89: 'B2', // "There must be a catch."
  p2_soc_38: 'B2', // "We really hit it off."
  p2_soc_39: 'B2', // "Can I take a rain check?"
  p2_soc_99: 'B2', // "We completely lost track of time chatting."
  p2_wk_21: 'B2', // "I have a lot on my plate."
  p2_wk_38: 'B2', // "I'm still getting up to speed."
  p2_wk_52: 'B2', // "We pulled it off just in time."
  p2_wk_99: 'B2', // "Can you walk me through the onboarding process?"
  p2_wk_100: 'B2', // "We're waiting on sign-off from QA."
  p2_wk_101: 'B2', // "I'm juggling multiple deadlines today."
  p2_wk_102: 'B2', // "Let's do a quick sanity check on the numbers."
  p2_wk_104: 'B2', // "Let's keep the update short and sweet."
  p2_per_33: 'B2', // "I'm feeling under the weather."
  p2_per_41: 'B2', // "That took a weight off my shoulders."

  // Verified B2 -> C1 / C2 (advanced executive/literary idioms & mastery markers)
  b2_2: 'C1', // "Taking everything into account..."
  b2_8: 'C1', // "It goes without saying that..."
  b2_11: 'C1', // "Having said that..."
  b2_12: 'C2', // "By and large..."
  b2_15: 'C1', // "It is widely acknowledged that..."
  b2_18: 'C1', // "To bridge the gap..."
  b2_20: 'C1', // "Rise to the occasion."
  b2_21: 'C1', // "Play a pivotal role."
  b2_25: 'C1', // "In light of recent events..."
  b2_28: 'C1', // "Strike a balance."
  b2_29: 'C2', // "Be that as it may..."
  b2_35: 'C1', // "Get ahead of the curve."
  b2_45: 'C1', // "Don't count your chickens before they hatch."
  b2_47: 'C1', // "Leave no stone unturned."
  p2_ev_61: 'C1', // "It's a double-edged sword."
  p2_ev_67: 'C1', // "I'm spread a bit thin lately."
  p2_ev_106: 'C1', // "It goes without saying."
  p2_ev_114: 'C1', // "Hindsight is twenty-twenty."
  p2_biz_107: 'C1', // "That's a non-starter for our board."
  p2_biz_109: 'C1', // "We're facing headwinds in this sector."
  p2_biz_113: 'C2', // "We've reached a point of diminishing returns."
  p2_biz_114: 'C1', // "Let's foster a culture of accountability."
  p2_tr_107: 'C1', // "I'd like to take out full excess coverage."
  p2_tr_110: 'C1', // "The hospitality here is second to none."
  p2_soc_69: 'C1', // "Let's bury the hatchet."
  p2_soc_72: 'C1', // "Give him the benefit of the doubt."
  p2_soc_114: 'C1', // "She has a knack for making people feel welcome."
  p2_wk_63: 'C2', // "That falls under my remit."
  p2_wk_65: 'C1', // "Let's focus on low-hanging fruit first."
  p2_wk_106: 'C2', // "Let's avoid analysis paralysis."
  p2_wk_107: 'C1', // "I'd be happy to spearhead this initiative."
  p2_wk_109: 'C1', // "Let's make sure knowledge isn't siloed."
  p2_wk_110: 'C1', // "We need to strike a balance between speed and quality."
  p2_wk_114: 'C1', // "That's a stopgap solution for now."
  p2_per_106: 'C1', // "I'm learning to take setbacks in stride."
  p2_per_107: 'C1', // "Comparison is the thief of joy."
  p2_per_115: 'C1' // "True fulfillment comes from continuous growth."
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
  ...PHRASES_A1_CONFIDENCE.map(p => applyAuditedCefrLevel(p, 'A1')),
  ...PHRASES_A2.map(p => applyAuditedCefrLevel(p, 'A2')),
  ...PHRASES_A2_PACK2.map(p => applyAuditedCefrLevel(p, 'A2')),
  ...PHRASES_A2_CONFIDENCE.map(p => applyAuditedCefrLevel(p, 'A2')),
  ...PHRASES_B1.map(p => applyAuditedCefrLevel(p, 'B1')),
  ...PHRASES_B1_PACK2.map(p => applyAuditedCefrLevel(p, 'B1')),
  ...PHRASES_B1_CONFIDENCE.map(p => applyAuditedCefrLevel(p, 'B1')),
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
 * Matches a phrase against an explicit CEFR level band ('A0' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1_C2').
 */
export function matchesCefrBand(
  phrase: PhraseItem,
  band: 'A0' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1_C2'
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
  PHRASES_A1_CONFIDENCE,
  PHRASES_A2,
  PHRASES_A2_PACK2,
  PHRASES_A2_CONFIDENCE,
  PHRASES_B1,
  PHRASES_B1_PACK2,
  PHRASES_B1_CONFIDENCE,
  PHRASES_B2,
  PACK2_EVERYDAY,
  PACK2_BUSINESS,
  PACK2_TRAVEL,
  PACK2_SOCIAL,
  PACK2_WORK,
  PACK2_PERSONAL,
};

