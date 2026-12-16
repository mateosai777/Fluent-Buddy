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

/**
 * Scrupulously audited CEFR recalibration map (A1, A2, B1, B2, C1, C2) based on:
 * - grammatical complexity (comparative intensifiers, Present Perfect Continuous, past modals, subjunctive/inversion)
 * - idiomatic opacity (figurative idioms like "night owl", "under the weather", "rain check", "play it by ear")
 * - register & executive/academic lexis (C1–C2 mastery expressions)
 */
export const CEFR_RECALIBRATED_LEVEL_OVERRIDES: Record<string, EnglishLevel> = {
  // Recalibrated from A1 -> A2 / B1
  a1_11: 'A2', // "Long time no see!"
  a1_26: 'A2', // "Keep the change."
  p2_pers_1: 'A2', // "I feel much calmer now." (comparative with intensifier 'much calmer')
  p2_pers_3: 'A2', // "I'm really grateful for this."
  p2_pers_4: 'A2', // "I need a moment to think."
  p2_pers_5: 'A2', // "That makes me really happy."
  p2_pers_6: 'A2', // "I'm trying to eat healthier."
  p2_pers_7: 'A2', // "I feel a bit stressed today."
  p2_pers_8: 'A2', // "I'm proud of my progress."
  p2_pers_9: 'A2', // "I need to get some fresh air."
  p2_pers_10: 'A2', // "I'm in a great mood today."
  p2_pers_11: 'A2', // "I prefer a quiet evening at home."
  p2_pers_12: 'A2', // "I'm a morning person."
  p2_pers_13: 'B1', // "I'm a night owl." (figurative idiom)
  p2_pers_14: 'B1', // "I need to sleep on it." (phrasal idiom)
  p2_pers_15: 'A2', // "I'm feeling much better."
  p2_pers_16: 'A2', // "Family comes first."
  p2_pers_17: 'B1', // "I trust my instincts."
  p2_ev_8: 'A2', // "I'm running a bit late."
  p2_ev_11: 'A2', // "Never mind, it's not important."
  p2_ev_12: 'B1', // "My battery is about to die."
  p2_ev_14: 'A2', // "I'll be right back."
  p2_ev_18: 'A2', // "I prefer tea over coffee."
  p2_ev_19: 'B1', // "That makes total sense."
  p2_ev_20: 'A2', // "Let's keep it simple."
  p2_bus_6: 'A2', // "Let me check my calendar."
  p2_bus_10: 'A2', // "I'm working from home today."
  p2_bus_13: 'B1', // "I'll get back to you soon."
  p2_bus_14: 'A2', // "Thanks for your quick reply."
  p2_tr_8: 'A2', // "Keep the change, please."
  p2_tr_13: 'A2', // "Where is the baggage claim?"
  p2_tr_16: 'A2', // "Which platform does the train leave from?"
  p2_tr_18: 'A2', // "Is service included in the bill?"
  p2_soc_2: 'A2', // "How's it going?"
  p2_soc_3: 'A2', // "Long time no see!"
  p2_soc_4: 'B1', // "What have you been up to?" (Present Perfect Continuous)
  p2_soc_9: 'A2', // "Keep in touch!"
  p2_soc_11: 'A2', // "Have a safe trip home!"
  p2_soc_12: 'A2', // "Say hello to your family for me."
  p2_soc_13: 'A2', // "That's so kind of you!"
  p2_soc_15: 'A2', // "I'm really happy for you!"
  p2_soc_17: 'A2', // "No worries at all!"
  p2_wk_7: 'A2', // "The printer is out of paper."
  p2_wk_12: 'A2', // "My computer just froze."
  p2_wk_15: 'A2', // "Let's grab some lunch together."

  // Recalibrated from A2 -> B1 / B2
  a2_1: 'B1', // "To be honest, I prefer working from home."
  a2_4: 'B1', // "I'm looking forward to the weekend."
  a2_12: 'B2', // "I've been meaning to call you." (Present Perfect Continuous)
  a2_16: 'B1', // "As far as I know, the meeting is at ten."
  a2_23: 'B1', // "I couldn't agree more."
  a2_29: 'B1', // "Let's call it a day."
  a2_33: 'B1', // "I'm a bit under the weather."
  a2_35: 'B1', // "Take your time, there's no rush."
  a2_43: 'B1', // "I ran out of milk this morning."
  a2_50: 'B2', // "It's on the tip of my tongue."
  p2_ev_22: 'B2', // "I'll take a rain check on that."
  p2_ev_23: 'B2', // "It completely slipped my mind."
  p2_ev_27: 'B1', // "I'm a bit under the weather today."
  p2_ev_28: 'B2', // "Let's play it by ear."
  p2_ev_29: 'B1', // "I can't complain, things are good."
  p2_ev_34: 'B2', // "It's not worth the hassle."
  p2_ev_36: 'B1', // "I'll keep my fingers crossed for you."
  p2_ev_40: 'B1', // "Let's grab a bite to eat."
  p2_bus_16: 'B2', // "Let's touch base on Friday."
  p2_bus_19: 'B2', // "I'll keep you in the loop."
  p2_bus_23: 'B1', // "Let's get straight to the point."
  p2_bus_25: 'B1', // "We're right on schedule."
  p2_bus_28: 'B1', // "I'll follow up with an email."
  p2_tr_32: 'B1', // "My flight has been delayed by two hours."
  p2_tr_33: 'B1', // "I'm afraid I missed my connecting flight."
  p2_soc_19: 'B2', // "We really hit it off right away."
  p2_soc_24: 'B1', // "Don't take it personally."
  p2_soc_30: 'B1', // "I didn't mean to interrupt you."
  p2_soc_34: 'B2', // "Let's agree to disagree."
  p2_wk_25: 'B2', // "Let's not reinvent the wheel."
  p2_wk_32: 'B2', // "We need to iron out a few details."
  p2_pers_18: 'B1', // "I'm trying to cut down on sugar."
  p2_pers_22: 'B1', // "I'm feeling a bit overwhelmed."
  p2_pers_24: 'B2', // "I've been meaning to start running."
  p2_pers_29: 'B1', // "I'm working on my self-discipline."
  p2_pers_33: 'B1', // "I'm trying to break a bad habit."
  p2_pers_34: 'B1', // "I feel completely recharged."

  // Recalibrated from B1 -> B2 / C1
  b1_5: 'B2', // "Let's give them the benefit of the doubt."
  b1_6: 'B2', // "We need to look at the big picture."
  b1_7: 'B2', // "It's a blessing in disguise."
  b1_10: 'B2', // "Don't beat around the bush."
  b1_12: 'B2', // "I'll cross that bridge when I come to it."
  b1_13: 'B2', // "Let's cut to the chase."
  b1_15: 'B2', // "That's easier said than done."
  b1_17: 'C1', // "Let's play devil's advocate for a moment."
  b1_19: 'B2', // "We need to address the elephant in the room."
  b1_23: 'B2', // "Take it with a grain of salt."
  b1_25: 'B2', // "You hit the nail on the head."
  b1_27: 'B2', // "I'm on the fence about this decision."
  b1_29: 'B2', // "Once in a blue moon."
  b1_33: 'B2', // "Let's wrap things up for today."
  b1_36: 'B2', // "That's the last straw."
  b1_38: 'B2', // "Burn the midnight oil."
  b1_40: 'B2', // "Bite the bullet."
  b1_41: 'C1', // "Steal someone's thunder."
  b1_43: 'B2', // "Spill the beans."
  b1_44: 'B2', // "Through thick and thin."
  b1_45: 'B2', // "Cost an arm and a leg."
  b1_46: 'C1', // "Barking up the wrong tree."
  b1_50: 'C1', // "A penny for your thoughts."
  b1_59: 'B2', // "I should have known better."
  b1_67: 'C1', // "Under no circumstances."
  p2_ev_45: 'B2', // "Let's cross that bridge when we come to it."
  p2_ev_49: 'B2', // "Don't jump to conclusions."
  p2_ev_51: 'B2', // "That's a blessing in disguise."
  p2_ev_59: 'B2', // "Let's cut to the chase."
  p2_bus_34: 'B2', // "We need to manage expectations."
  p2_bus_39: 'B2', // "Let's not jump the gun."
  p2_bus_45: 'B2', // "We're facing a tight turnaround."
  p2_bus_51: 'B2', // "Let's get the ball rolling."
  p2_soc_40: 'B2', // "Let's clear the air between us."
  p2_soc_45: 'B2', // "I'll give them the benefit of the doubt."
  p2_soc_47: 'B2', // "Don't take things at face value."
  p2_wk_40: 'B2', // "I'm snowed under with work today."
  p2_wk_46: 'B2', // "Let's keep the momentum going."
  p2_pers_41: 'B2', // "I'm trying to get out of my comfort zone."
  p2_pers_45: 'B2', // "I tend to overthink small details."
  p2_pers_51: 'B2', // "I'm learning to set healthy boundaries."

  // Recalibrated from B2 -> C1 / C2 (Advanced & Mastery)
  b2_1: 'C1', // "All things considered, the project was a success."
  b2_2: 'C2', // "Be that as it may, we still have a deadline to meet."
  b2_4: 'C1', // "By and large, customers are satisfied with the update."
  b2_5: 'C1', // "It goes without saying that quality comes first."
  b2_6: 'C2', // "Notwithstanding the delays, we delivered on time."
  b2_7: 'C1', // "To put it mildly, the negotiation was challenging."
  b2_8: 'C1', // "For the sake of argument, let's assume they agree."
  b2_9: 'C1', // "In light of recent events, we're revising our strategy."
  b2_11: 'C1', // "We need to strike a balance between speed and quality."
  b2_12: 'C2', // "That's a moot point at this stage."
  b2_13: 'C1', // "Let's not lose sight of our core objective."
  b2_14: 'C1', // "The findings are consistent with our hypothesis."
  b2_15: 'C1', // "We're at a crossroads and need a clear direction."
  b2_16: 'C1', // "It's a double-edged sword."
  b2_17: 'C1', // "That argument doesn't hold water."
  b2_18: 'C1', // "We need to nip this problem in the bud."
  b2_20: 'C1', // "There's a fine line between confidence and arrogance."
  b2_21: 'C1', // "I'd like to play devil's advocate here."
  b2_26: 'C2', // "It's a foregone conclusion."
  b2_28: 'C2', // "Let's err on the side of caution."
  b2_29: 'C2', // "That's par for the course in this industry."
  b2_30: 'C2', // "We need a paradigm shift in how we approach this."
  b2_36: 'C1', // "Leave no stone unturned."
  b2_45: 'C1', // "Play a pivotal role."
  b2_48: 'C1', // "From a logistical standpoint..."
  b2_52: 'C1', // "Have a knock-on effect."
  b2_54: 'C1', // "In the grand scheme of things..."
  b2_56: 'C1', // "It is widely acknowledged that..."
  b2_58: 'C1', // "Bridge the gap."
  b2_60: 'C1', // "Take precedence over."
  b2_62: 'C1', // "Weather the storm."
  b2_64: 'C1', // "Walk a tightrope."
  b2_69: 'C1', // "With the benefit of hindsight..."
  b2_70: 'C2', // "Stem the tide."
  p2_ev_61: 'C1', // "In the grand scheme of things, it doesn't matter."
  p2_ev_65: 'C1', // "With the benefit of hindsight, I'd do it differently."
  p2_ev_67: 'C1', // "There's a silver lining to every cloud."
  p2_ev_71: 'C1', // "Let's not blow this out of proportion."
  p2_ev_75: 'C1', // "That leaves a lot to be desired."
  p2_ev_78: 'C2', // "It's a catch-twenty-two situation."
  p2_ev_80: 'C2', // "Let's call a spade a spade."
  p2_bus_56: 'C1', // "We need to align our key stakeholders."
  p2_bus_58: 'C1', // "Let's leverage our core competencies."
  p2_bus_60: 'C2', // "We've reached a point of diminishing returns."
  p2_bus_63: 'C1', // "That's a non-starter for our board."
  p2_bus_65: 'C1', // "We need to mitigate potential risks early."
  p2_bus_67: 'C2', // "Let's avoid analysis paralysis."
  p2_bus_72: 'C1', // "We're facing headwinds in this sector."
  p2_bus_74: 'C1', // "I'd be happy to spearhead this initiative."
  p2_bus_77: 'C1', // "Let's foster a culture of accountability."
  p2_bus_80: 'C2', // "That falls under my remit."
  p2_tr_65: 'C1', // "Could you waive the late cancellation fee?"
  p2_tr_70: 'C1', // "I'd like to file a formal compensation claim."
  p2_tr_78: 'C1', // "We decided to venture off the beaten track."
  p2_tr_80: 'C1', // "The hospitality here is second to none."
  p2_soc_64: 'C1', // "Let's not dwell on the past."
  p2_soc_72: 'C1', // "I really value your candid feedback."
  p2_soc_75: 'C1', // "We've been through thick and thin together."
  p2_soc_78: 'C1', // "Let's not jump to conclusions about his motives."
  p2_soc_80: 'C1', // "Here's to new beginnings and great friendships!"
  p2_wk_65: 'C1', // "Let's do a root-cause analysis."
  p2_wk_70: 'C1', // "We need to streamline our onboarding process."
  p2_wk_73: 'C1', // "That's a stopgap solution for now."
  p2_wk_76: 'C1', // "We have a lot of technical debt to pay off."
  p2_wk_79: 'C2', // "Let's make sure knowledge isn't siloed."
  p2_wk_80: 'C1', // "Kudos to the whole team for pulling this off!"
  p2_pers_59: 'C1', // "I'm trying to be more mindful of the present moment."
  p2_pers_64: 'C1', // "I've come to terms with that decision."
  p2_pers_67: 'C2', // "I'm learning to take setbacks in stride."
  p2_pers_71: 'C1', // "Comparison is the thief of joy."
  p2_pers_74: 'C1', // "I'm striving for a sustainable work-life integration."
  p2_pers_77: 'C1', // "It took me a while to find my footing."
  p2_pers_79: 'C2' // "Hindsight is twenty-twenty."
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
  ...PHRASES_A2.map(p => applyAuditedCefrLevel(p, 'A2')),
  ...PHRASES_B1.map(p => applyAuditedCefrLevel(p, 'B1')),
  ...PHRASES_B2.map(p => applyAuditedCefrLevel(p, 'B2')),
  ...PACK2_EVERYDAY.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_BUSINESS.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_TRAVEL.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_SOCIAL.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_WORK.map(p => applyAuditedCefrLevel(p)),
  ...PACK2_PERSONAL.map(p => applyAuditedCefrLevel(p)),
];

export function getPhraseLevel(phrase: PhraseItem): EnglishLevel {
  const override = CEFR_RECALIBRATED_LEVEL_OVERRIDES[phrase.id];
  if (override) return override;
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
  if (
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

