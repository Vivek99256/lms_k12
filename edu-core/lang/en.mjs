// @ts-check
// English (India) language adapter. The narration heuristics here are the ones that shipped in voice-engine/analyze.mjs before Phase 1,
// moved here unchanged so the English behaviour of the new path equals the legacy behaviour (only Unicode-awareness was added).
import {cleanToken, nfc, splitWhitespace} from './unicode.mjs';
import {splitSentences, splitSentenceSpans} from './sentences.mjs';

const STOP = "a an the and or but so of to in on at by for with from as is are was were be been it its it's this that these those you your we our they their i me my he she his her not no do does did can could will would should may might have has had than then there here what which who whom how why when where while if into out up down over under about just also very more most some any each every".split(' ');
const NUMBER_WORDS = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million'.split(' ');

/** Latin-script abbreviations (data). Hindi and Gujarati adapters reuse them because teachers mix English abbreviations into native-script text. */
export const LATIN_ABBREVIATIONS = {
    // titles and honorifics
    dr: 'always', mr: 'always', mrs: 'always', ms: 'always', prof: 'always', sr: 'always', jr: 'always', st: 'always', mt: 'always', smt: 'always', shri: 'always', lt: 'always', col: 'always', gen: 'always', capt: 'always', rev: 'always', hon: 'always',
    // references and structure
    fig: 'always', figs: 'always', eq: 'always', eqs: 'always', ch: 'always', sec: 'digit', vol: 'digit', ex: 'digit', pp: 'always', p: 'digit', no: 'digit', nos: 'digit', std: 'digit', cl: 'digit', q: 'digit', ans: 'always',
    // latin and common
    'e.g': 'always', 'i.e': 'always', 'a.m': 'always', 'p.m': 'always', 'u.s': 'always', cf: 'always', viz: 'always', approx: 'lower', rs: 'always', ltd: 'always', co: 'always', inc: 'always',
    etc: 'lower', vs: 'lower', al: 'lower',
};

// generic discourse openers (not subject words); they let "Join point A. Then draw ..." end at "A." while "A. Kumar" stays one sentence
export const SENTENCE_STARTERS = ['then', 'now', 'next', 'so', 'here', 'this', 'the', 'we', 'let', 'join', 'draw', 'take', 'consider', 'if', 'using', 'also', 'since', 'hence', 'therefore', 'thus', 'and', 'but', 'note', 'remember', 'what', 'why', 'how', 'is', 'are', 'it', 'there', 'you', 'in', 'on', 'for'];

/** @type {import('./sentences.mjs').SentenceConfig} */
const SENTENCES = {terminators: '.?!', strongTerminators: ['?', '!'], cased: true, abbreviations: LATIN_ABBREVIATIONS, sentenceStarters: SENTENCE_STARTERS};

/** @type {import('./index.mjs').LanguageAdapter} */
const en = {
  code: 'en-IN',
  baseCode: 'en',
  aliases: ['en', 'english', 'en-in'],
  name: 'English (India)',
  script: 'Latin',
  modelId: 'tiny-tts-en-IN',
  mathLexiconCode: 'en',
  fullRuleSet: true,
  review: {status: 'reviewed', note: 'Heuristics carried over unchanged from the Phase 0 voice engine.'},

  splitSentences: (text) => splitSentences(text, SENTENCES),
  splitSentenceSpans: (text) => splitSentenceSpans(text, SENTENCES),
  tokenize: splitWhitespace,
  cleanToken,
  normalise: nfc,

  stopwords: new Set(STOP),
  numberWords: new Set(NUMBER_WORDS),
  units: /^(kilograms?|grams?|litres?|liters?|metres?|meters?|minutes?|seconds?|hours?|days?|per|cent|percent|kilocalories?|newtons?|joules?|watts?)$/i,
  contrastWords: {never: 1.0, only: 0.9, exactly: 0.9, clearly: 0.8, instead: 0.8, always: 0.8, impossible: 0.8, nothing: 0.9, none: 0.9, far: 0.7, tiny: 0.6},
  stem: (w) => w.toLowerCase().replace(/['’]s$/, '').replace(/(ing|ed|es|s)$/, (m) => (w.length - m.length >= 4 ? '' : m)),

  intentRules: {
    closing: /well done|keep exploring|happy exploring|keep asking|thank you for watching/i,
    sceneTitle: {
      quiz: /quick check|quiz/i,
      summary: /summary|recap|put it all together/i,
      misconception: /mix-?ups|misconception/i,
    },
    misconception: [/\bsome (people )?think\b/i, /\b(it )?isn'?t\b|\bis not (a|an)\b|\bis never just\b|\bnot a mistake\b/i],
    example: [/^(for example|for instance|imagine|think of|suppose|take |here's an example|let's try|let us try|consider)/i, /\bfor example\b/i],
    step: [/^(step (one|two|three|four)|first,|second,|third,|next,|then )/i],
    transition: {maxTokens: 8, cues: [/^(now|next|so|and now|here's|let's|where do|why do)/i]},
    fact: [/\b(is|are|means|called|describes|explains|goes further|tells us)\b/i],
    factFromDigits: true,
    thinking: /pause the video|take a moment|think about it/i,
    conjunction: /^(and|but|which|because)$/i,
  },

  emphasisRules: {
    fullRuleSet: true,
    minKeyTermLength: 3,
    minTitleTermLength: 5,
    // "is not a mistake", "never just a copy": the noun after the article is the point of the sentence
    negation: /^(not|never|isn't|aren't)$/,
    article: /^(a|an)$/,
    justWord: 'just',
    definedTermCue: 'called',
  },
};

export default en;
