// @ts-check
// Language registry. Adding a language = one adapter file registered here (or by a caller through registerLanguage), one maths lexicon file
// in edu-core/math/lexicon, and one entry in voice-engine/models.json. No core change.
import en from './en.mjs';
import hi from './hi.mjs';
import gu from './gu.mjs';

/**
 * @typedef {Object} IntentRules
 * @property {RegExp} closing                   closing words (only applied in the final scene)
 * @property {{quiz:RegExp, summary:RegExp, misconception:RegExp}} sceneTitle   matched against the scene title (fallback after the template)
 * @property {RegExp[]} misconception
 * @property {RegExp[]} example
 * @property {RegExp[]} step
 * @property {{maxTokens:number, cues:RegExp[]}} transition
 * @property {RegExp[]} fact
 * @property {boolean} factFromDigits           a digit in the sentence makes it a statement of fact
 * @property {RegExp} thinking                  "pause the video": adds thinking time
 * @property {RegExp} conjunction               a whole token that may open a prosodic phrase after a long run without punctuation
 * @property {{status:string, note?:string}} [review]
 *
 * @typedef {Object} EmphasisRules
 * @property {boolean} fullRuleSet              false: negated-noun and defined-term rules are skipped (no English rules are borrowed)
 * @property {number} minKeyTermLength
 * @property {number} minTitleTermLength
 * @property {RegExp|null} negation
 * @property {RegExp|null} article
 * @property {string|null} justWord
 * @property {string|null} definedTermCue
 *
 * @typedef {Object} LanguageAdapter
 * @property {string} code                      canonical, e.g. 'hi-IN'
 * @property {string} baseCode                  'hi'
 * @property {string[]} aliases                 extra accepted spellings (lower-cased on lookup)
 * @property {string} name
 * @property {string} script
 * @property {string} modelId                   key under voice-engine/capabilities.json is `tiny-tts-<code>`; this is the engine label
 * @property {string} mathLexiconCode           which edu-core/math lexicon speaks maths for this language
 * @property {boolean} fullRuleSet              English-quality heuristics exist for this language
 * @property {{status:string, note?:string}} review
 * @property {(text:string)=>string[]} splitSentences
 * @property {(text:string)=>{start:number,end:number}[]} splitSentenceSpans
 * @property {(text:string)=>string[]} tokenize
 * @property {(tok:string)=>string} cleanToken
 * @property {(s:string)=>string} normalise
 * @property {Set<string>} stopwords
 * @property {Set<string>} numberWords
 * @property {RegExp} units
 * @property {Record<string,number>} contrastWords
 * @property {(w:string)=>string} stem
 * @property {IntentRules} intentRules
 * @property {EmphasisRules} emphasisRules
 */

export class UnsupportedLanguageError extends Error {
  /** @param {unknown} input @param {string[]} supported */
  constructor(input, supported) {
    super(`Unsupported language ${JSON.stringify(input)}. Supported: ${supported.join(', ')}.`);
    this.name = 'UnsupportedLanguageError';
    this.code = 'unsupported_language';
    this.supported = supported;
  }
}

/** @type {Map<string, LanguageAdapter>} canonical code -> adapter */
const adapters = new Map();
/** @type {Map<string, string>} lower-cased alias -> canonical code */
const aliasToCode = new Map();

const key = (s) => String(s).trim().toLowerCase().replace(/_/g, '-');

const REQUIRED = ['code', 'baseCode', 'splitSentences', 'tokenize', 'cleanToken', 'stopwords', 'numberWords', 'units', 'contrastWords', 'stem', 'intentRules', 'emphasisRules', 'mathLexiconCode', 'modelId'];

/** @param {LanguageAdapter} adapter */
export function registerLanguage(adapter) {
  for (const k of REQUIRED) if (adapter?.[k] === undefined) throw new TypeError(`Language adapter is missing "${k}"`);
  if (!/^[a-z]{2,3}-[A-Z]{2}$/.test(adapter.code)) throw new TypeError(`Language code must look like "hi-IN", got ${JSON.stringify(adapter.code)}`);
  adapters.set(adapter.code, adapter);
  for (const a of [adapter.code, adapter.baseCode, adapter.name, ...(adapter.aliases ?? [])]) aliasToCode.set(key(a), adapter.code);
  return adapter;
}

/** Canonical codes of every registered language. */
export const supportedLanguages = () => [...adapters.keys()];

/**
 * 'en', 'English', 'hi_in', 'GU-IN' -> 'en-IN' | 'hi-IN' | 'gu-IN'. null/undefined/'' -> 'en-IN'. Anything else throws UnsupportedLanguageError.
 * @param {unknown} input
 */
export function normaliseLanguageCode(input) {
  if (input === undefined || input === null || (typeof input === 'string' && input.trim() === '')) return 'en-IN';
  if (typeof input !== 'string') throw new UnsupportedLanguageError(input, supportedLanguages());
  const code = aliasToCode.get(key(input));
  if (!code) throw new UnsupportedLanguageError(input, supportedLanguages());
  return code;
}

/** @param {unknown} [code] */
export function getLanguage(code) {
  return /** @type {LanguageAdapter} */ (adapters.get(normaliseLanguageCode(code)));
}

for (const a of [en, hi, gu]) registerLanguage(/** @type {LanguageAdapter} */ (a));

export * from './unicode.mjs';
