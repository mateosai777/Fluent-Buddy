export type ScoringStrictness = 'soft' | 'balanced' | 'strict';

export type AnswerFailureReason =
  | 'none'
  | 'empty'
  | 'negation_mismatch'
  | 'missing_ending'
  | 'word_order'
  | 'missing_words'
  | 'wrong_words';

export interface AnswerScoreOptions {
  strictness?: ScoringStrictness;
  /** Default: true. When true, dropping or flipping a negation word always fails. */
  strictNegationFail?: boolean;
  /** Optional custom pass threshold percentage (overrides preset default when provided). */
  requiredPercent?: number;
  /**
   * When true, extra surrounding words in the spoken/written sentence are allowed
   * (used when checking if the learner incorporated a target phrase inside a full sentence).
   */
  allowSurroundingWords?: boolean;
}

export interface AnswerScoreResult {
  passed: boolean;
  scorePercent: number;
  requiredPercent: number;
  status: 'perfect' | 'partial' | 'missed';
  recallRatio: number;
  orderRatio: number;
  precisionRatio: number;
  lcsCount: number;
  targetWordCount: number;
  missingWords: string[];
  extraWords: string[];
  negationMismatch: boolean;
  missingEnding: boolean;
  isFullInOrder: boolean;
  failureReason: AnswerFailureReason;
  failureMessagePl: string;
  failureMessageEn: string;
  matchedVariant: string;
}

const WILDCARD_TOKEN = '__fb_wc__';

const CONTRACTION_MAP: ReadonlyArray<[RegExp, string]> = [
  [/\bcan't\b/g, 'can not'],
  [/\bcannot\b/g, 'can not'],
  [/\bwon't\b/g, 'will not'],
  [/\bshan't\b/g, 'shall not'],
  [/\bain't\b/g, 'am not'],
  [/\bdon't\b/g, 'do not'],
  [/\bdoesn't\b/g, 'does not'],
  [/\bdidn't\b/g, 'did not'],
  [/\bisn't\b/g, 'is not'],
  [/\baren't\b/g, 'are not'],
  [/\bwasn't\b/g, 'was not'],
  [/\bweren't\b/g, 'were not'],
  [/\bhaven't\b/g, 'have not'],
  [/\bhasn't\b/g, 'has not'],
  [/\bhadn't\b/g, 'had not'],
  [/\bwouldn't\b/g, 'would not'],
  [/\bcouldn't\b/g, 'could not'],
  [/\bshouldn't\b/g, 'should not'],
  [/\bmustn't\b/g, 'must not'],
  [/\bneedn't\b/g, 'need not'],
  [/\bi'm\b/g, 'i am'],
  [/\byou're\b/g, 'you are'],
  [/\bhe's\b/g, 'he is'],
  [/\bshe's\b/g, 'she is'],
  [/\bit's\b/g, 'it is'],
  [/\bwe're\b/g, 'we are'],
  [/\bthey're\b/g, 'they are'],
  [/\bthat's\b/g, 'that is'],
  [/\bthere's\b/g, 'there is'],
  [/\bhere's\b/g, 'here is'],
  [/\bwhat's\b/g, 'what is'],
  [/\bwho's\b/g, 'who is'],
  [/\bwhere's\b/g, 'where is'],
  [/\bwhen's\b/g, 'when is'],
  [/\bhow's\b/g, 'how is'],
  [/\blet's\b/g, 'let us'],
  [/\bi've\b/g, 'i have'],
  [/\byou've\b/g, 'you have'],
  [/\bwe've\b/g, 'we have'],
  [/\bthey've\b/g, 'they have'],
  [/\bi'll\b/g, 'i will'],
  [/\byou'll\b/g, 'you will'],
  [/\bhe'll\b/g, 'he will'],
  [/\bshe'll\b/g, 'she will'],
  [/\bit'll\b/g, 'it will'],
  [/\bwe'll\b/g, 'we will'],
  [/\bthey'll\b/g, 'they will'],
  [/\bi'd\b/g, 'i would'],
  [/\byou'd\b/g, 'you would'],
  [/\bhe'd\b/g, 'he would'],
  [/\bshe'd\b/g, 'she would'],
  [/\bwe'd\b/g, 'we would'],
  [/\bthey'd\b/g, 'they would']
];

const NUMBER_ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen'
];
const NUMBER_TENS = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'
];

function integerToEnglishWords(n: number): string {
  if (n < 0 || !Number.isFinite(n)) return String(n);
  if (n < 20) return NUMBER_ONES[n];
  if (n < 100) {
    const tens = NUMBER_TENS[Math.floor(n / 10)];
    const rem = n % 10;
    return rem === 0 ? tens : `${tens} ${NUMBER_ONES[rem]}`;
  }
  if (n === 100) return 'one hundred';
  return String(n);
}

const NEGATION_TOKENS = new Set([
  'not', 'no', 'never', 'none', 'nothing', 'nobody', 'nowhere',
  'neither', 'nor', 'without', 'hardly', 'barely'
]);

export function mapExaminerToScoringStrictness(
  examinerLevel?: 'low' | 'medium' | 'high'
): ScoringStrictness {
  if (examinerLevel === 'low') return 'soft';
  if (examinerLevel === 'high') return 'strict';
  return 'balanced';
}

export function normalizeAnswerTokens(
  input: string,
  options?: { preserveWildcard?: boolean }
): string[] {
  let text = String(input || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'");

  if (options?.preserveWildcard) {
    text = text
      .replace(/\.{3,}|…/g, ` ${WILDCARD_TOKEN} `)
      .replace(/\[[^\]]+\]/g, ` ${WILDCARD_TOKEN} `);
  } else {
    text = text.replace(/\.{3,}|…/g, ' ');
  }

  // Strip surrounding punctuation while keeping apostrophes inside contractions temporarily
  text = text.replace(/[.,!?;:"()[\]{}/–—-]/g, ' ');

  for (const [pattern, replacement] of CONTRACTION_MAP) {
    text = text.replace(pattern, replacement);
  }

  // Remove any leftover apostrophes (possessives/quotes)
  text = text.replace(/'/g, '');

  const rawTokens = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];

  for (const tok of rawTokens) {
    if (tok === WILDCARD_TOKEN) {
      if (out[out.length - 1] !== WILDCARD_TOKEN) {
        out.push(WILDCARD_TOKEN);
      }
      continue;
    }
    if (/^\d{1,3}$/.test(tok)) {
      const val = parseInt(tok, 10);
      if (val >= 0 && val <= 100) {
        out.push(...integerToEnglishWords(val).split(' '));
        continue;
      }
    }
    out.push(tok);
  }

  return out;
}

function isTokenMatch(target: string, spoken: string, allowNearMatch: boolean): boolean {
  if (target === spoken) return true;
  if (!allowNearMatch) return false;
  // Never fuzzy-match negation tokens or short function/content words
  if (NEGATION_TOKENS.has(target) || NEGATION_TOKENS.has(spoken)) return false;
  if (target.length < 5 || spoken.length < 5) return false;
  if (Math.abs(target.length - spoken.length) > 1) return false;

  let edits = 0;
  let i = 0;
  let j = 0;
  while (i < target.length && j < spoken.length) {
    if (target[i] === spoken[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (target.length > spoken.length) i++;
      else if (target.length < spoken.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < target.length || j < spoken.length) edits++;
  return edits <= 1;
}

function computeLcsLength(
  targetTokens: string[],
  spokenTokens: string[],
  allowNearMatch: boolean
): number {
  const m = targetTokens.length;
  const n = spokenTokens.length;
  if (m === 0 || n === 0) return 0;

  const dp: number[] = new Array(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    let prevDiag = 0;
    for (let j = 1; j <= n; j++) {
      const saved = dp[j];
      if (isTokenMatch(targetTokens[i - 1], spokenTokens[j - 1], allowNearMatch)) {
        dp[j] = prevDiag + 1;
      } else {
        dp[j] = Math.max(dp[j], dp[j - 1]);
      }
      prevDiag = saved;
    }
  }
  return dp[n];
}

function countNegations(tokens: string[]): string[] {
  return tokens.filter(t => NEGATION_TOKENS.has(t));
}

function evaluateSingleVariant(
  variantText: string,
  spokenTokens: string[],
  opts: Required<Pick<AnswerScoreOptions, 'strictness' | 'strictNegationFail' | 'allowSurroundingWords'>> & {
    requiredPercent?: number;
  }
): AnswerScoreResult {
  const preset = opts.strictness;
  const defaultRequired = preset === 'strict' ? 90 : preset === 'soft' ? 65 : 80;
  const requiredPercent =
    typeof opts.requiredPercent === 'number' && Number.isFinite(opts.requiredPercent)
      ? Math.max(40, Math.min(100, Math.round(opts.requiredPercent)))
      : defaultRequired;

  const allowNearMatch = preset !== 'strict';
  const targetWithWc = normalizeAnswerTokens(variantText, { preserveWildcard: true });
  const hasWildcard = targetWithWc.includes(WILDCARD_TOKEN);
  const endsWithWildcard = targetWithWc[targetWithWc.length - 1] === WILDCARD_TOKEN;
  const targetTokens = targetWithWc.filter(t => t !== WILDCARD_TOKEN);

  if (targetTokens.length === 0) {
    return {
      passed: spokenTokens.length > 0,
      scorePercent: spokenTokens.length > 0 ? 100 : 0,
      requiredPercent,
      status: spokenTokens.length > 0 ? 'perfect' : 'missed',
      recallRatio: spokenTokens.length > 0 ? 1 : 0,
      orderRatio: spokenTokens.length > 0 ? 1 : 0,
      precisionRatio: spokenTokens.length > 0 ? 1 : 0,
      lcsCount: 0,
      targetWordCount: 0,
      missingWords: [],
      extraWords: [],
      negationMismatch: false,
      missingEnding: false,
      isFullInOrder: spokenTokens.length > 0,
      failureReason: spokenTokens.length > 0 ? 'none' : 'empty',
      failureMessagePl: spokenTokens.length > 0 ? '' : 'Nie wykryto odpowiedzi.',
      failureMessageEn: spokenTokens.length > 0 ? '' : 'No answer detected.',
      matchedVariant: variantText
    };
  }

  if (spokenTokens.length === 0) {
    return {
      passed: false,
      scorePercent: 0,
      requiredPercent,
      status: 'missed',
      recallRatio: 0,
      orderRatio: 0,
      precisionRatio: 0,
      lcsCount: 0,
      targetWordCount: targetTokens.length,
      missingWords: targetTokens,
      extraWords: [],
      negationMismatch: false,
      missingEnding: true,
      isFullInOrder: false,
      failureReason: 'empty',
      failureMessagePl: 'Nie wykryto odpowiedzi.',
      failureMessageEn: 'No answer detected.',
      matchedVariant: variantText
    };
  }

  // Whole-word bag match (tracks exact missing and extra words)
  const spokenPool = [...spokenTokens];
  const matchedFlags: boolean[] = new Array(spokenTokens.length).fill(false);
  const missingWords: string[] = [];
  let bagHits = 0;

  for (const tw of targetTokens) {
    let foundIdx = -1;
    for (let j = 0; j < spokenPool.length; j++) {
      if (matchedFlags[j]) continue;
      if (isTokenMatch(tw, spokenPool[j], allowNearMatch)) {
        foundIdx = j;
        break;
      }
    }
    if (foundIdx !== -1) {
      matchedFlags[foundIdx] = true;
      bagHits += 1;
    } else {
      missingWords.push(tw);
    }
  }

  const extraWords = spokenTokens.filter((_, idx) => !matchedFlags[idx]);
  const lcsCount = computeLcsLength(targetTokens, spokenTokens, allowNearMatch);

  const recallRatio = bagHits / targetTokens.length;
  const orderRatio = lcsCount / targetTokens.length;
  const precisionRatio =
    opts.allowSurroundingWords || hasWildcard
      ? Math.max(orderRatio, Math.min(1, lcsCount / Math.max(1, targetTokens.length)))
      : lcsCount / spokenTokens.length;

  const f1Order =
    orderRatio + precisionRatio > 0
      ? (2 * orderRatio * precisionRatio) / (orderRatio + precisionRatio)
      : 0;

  // Check ending presence (last concrete token must appear at/after previous matches)
  const lastTargetToken = targetTokens[targetTokens.length - 1];
  const lastTokenInSpoken = spokenTokens.some(sw =>
    isTokenMatch(lastTargetToken, sw, allowNearMatch)
  );
  const missingEnding =
    !endsWithWildcard && targetTokens.length >= 2 && !lastTokenInSpoken;

  // Polarity / Negation check (crucial semantic gate!)
  const targetNegs = countNegations(targetTokens);
  const spokenNegs = countNegations(spokenTokens);
  const targetHasNeg = targetNegs.length > 0;
  const spokenHasNeg = spokenNegs.length > 0;
  const negationMismatch = targetHasNeg !== spokenHasNeg;

  const isFullInOrder = lcsCount === targetTokens.length && missingWords.length === 0;

  // Raw score calculation per strictness profile
  let rawScore = 0;
  let maxAllowedMissing = 0;
  let orderMin = 0;

  if (preset === 'strict') {
    rawScore = Math.min(orderRatio, f1Order);
    maxAllowedMissing = 0;
    orderMin = 0.92;
  } else if (preset === 'balanced') {
    rawScore = f1Order * 0.78 + orderRatio * 0.22;
    maxAllowedMissing = targetTokens.length <= 4 ? 0 : Math.floor(targetTokens.length * 0.18);
    orderMin = 0.75;
  } else {
    // soft
    rawScore = recallRatio * 0.55 + f1Order * 0.45;
    maxAllowedMissing = Math.max(1, Math.floor(targetTokens.length * 0.3));
    orderMin = 0.55;
  }

  // In soft mode without surrounding-word allowance, slightly reward close order for very short 1-2 word answers
  let scorePercent = Math.max(0, Math.min(100, Math.round(rawScore * 100)));

  let passed =
    scorePercent >= requiredPercent &&
    missingWords.length <= maxAllowedMissing &&
    orderRatio >= orderMin;

  let failureReason: AnswerFailureReason = 'none';
  let failureMessagePl = '';
  let failureMessageEn = '';

  // Check ending requirement in balanced & strict modes
  if (missingEnding && (preset === 'strict' || preset === 'balanced')) {
    passed = false;
    scorePercent = Math.min(scorePercent, Math.max(0, requiredPercent - 6));
    failureReason = 'missing_ending';
    failureMessagePl = `Brakuje końcówki zdania („${lastTargetToken}”).`;
    failureMessageEn = `Missing the ending word ("${lastTargetToken}").`;
  }

  // Negation / polarity gate (highest semantic priority!)
  if (negationMismatch) {
    const missingNegWord = targetHasNeg ? targetNegs[0] : spokenNegs[0];
    if (opts.strictNegationFail || preset !== 'soft') {
      passed = false;
      scorePercent = Math.min(scorePercent, preset === 'strict' ? 25 : 35);
    } else {
      scorePercent = Math.max(0, Math.min(59, scorePercent - 30));
      if (scorePercent < requiredPercent) passed = false;
    }
    failureReason = 'negation_mismatch';
    failureMessagePl = targetHasNeg
      ? `Pominięto przeczenie („${missingNegWord}”) — zmienia to sens zdania!`
      : `Dodano przeczenie („${missingNegWord}”) — zmienia to sens zdania!`;
    failureMessageEn = targetHasNeg
      ? `Missing negation ("${missingNegWord}") — this flips the meaning!`
      : `Extra negation ("${missingNegWord}") — this flips the meaning!`;
  }

  // If failed without negation/ending reason, explain why clearly
  if (!passed && failureReason === 'none') {
    if (missingWords.length === 0 && orderRatio < orderMin) {
      failureReason = 'word_order';
      failureMessagePl = 'Wszystkie słowa są dobre, ale zmieniona jest kolejność.';
      failureMessageEn = 'All words are right, but the word order is off.';
    } else if (missingWords.length > 0 && bagHits > 0) {
      failureReason = 'missing_words';
      failureMessagePl = `Brakuje słów: ${missingWords.slice(0, 3).join(', ')}.`;
      failureMessageEn = `Missing words: ${missingWords.slice(0, 3).join(', ')}.`;
    } else {
      failureReason = 'wrong_words';
      failureMessagePl = 'Zdanie nie pasuje jeszcze do wzorca — spróbuj jeszcze raz.';
      failureMessageEn = 'The phrase does not match the target yet — try again.';
    }
  }

  const status: 'perfect' | 'partial' | 'missed' =
    passed ? 'perfect' : scorePercent >= 45 && !negationMismatch ? 'partial' : 'missed';

  return {
    passed,
    scorePercent,
    requiredPercent,
    status,
    recallRatio,
    orderRatio,
    precisionRatio,
    lcsCount,
    targetWordCount: targetTokens.length,
    missingWords,
    extraWords,
    negationMismatch,
    missingEnding,
    isFullInOrder,
    failureReason,
    failureMessagePl,
    failureMessageEn,
    matchedVariant: variantText
  };
}

/**
 * Single unified answer scoring engine for Fluent Buddy.
 * Used across Flashcards/Phrasebook, Daily Practice, Fast-Talk, Hands-Free Audio Coach,
 * Low-Friction Drawer, Car Driver Mode, and AI Buddy phrase checks.
 */
export function evaluateAnswerScore(
  targetPhrase: string,
  spoken: string,
  options: AnswerScoreOptions = {}
): AnswerScoreResult {
  const strictness: ScoringStrictness = options.strictness || 'balanced';
  const strictNegationFail =
    typeof options.strictNegationFail === 'boolean' ? options.strictNegationFail : true;
  const allowSurroundingWords = Boolean(options.allowSurroundingWords);

  const spokenTokens = normalizeAnswerTokens(spoken);
  const variants = String(targetPhrase || '')
    .split('/')
    .map(v => v.trim())
    .filter(Boolean);

  if (variants.length === 0) {
    return evaluateSingleVariant(targetPhrase, spokenTokens, {
      strictness,
      strictNegationFail,
      allowSurroundingWords,
      requiredPercent: options.requiredPercent
    });
  }

  let best: AnswerScoreResult | null = null;
  for (const variant of variants) {
    const res = evaluateSingleVariant(variant, spokenTokens, {
      strictness,
      strictNegationFail,
      allowSurroundingWords,
      requiredPercent: options.requiredPercent
    });
    if (
      !best ||
      (res.passed && !best.passed) ||
      (res.passed === best.passed && res.scorePercent > best.scorePercent)
    ) {
      best = res;
    }
  }
  return best!;
}

/**
 * Convenience helper for checking if a target phrase was accurately incorporated
 * inside a longer user-composed sentence (Daily Practice / AI Buddy chat SRS sync).
 */
export function evaluatePhraseUsedInSentence(
  targetPhrase: string,
  sentence: string,
  options: Omit<AnswerScoreOptions, 'allowSurroundingWords'> = {}
): AnswerScoreResult {
  return evaluateAnswerScore(targetPhrase, sentence, {
    ...options,
    allowSurroundingWords: true
  });
}
