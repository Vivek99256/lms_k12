// @ts-check
// Gujarati (India) language adapter, Gujarati script. STARTER RULE SET: every cue list below was written without a native-speaker review
// and must be confirmed by a Gujarati-speaking teacher before the language is advertised to users (see `review`).
// Where a rule is unknown the adapter degrades instead of borrowing English rules: emphasis comes from digits, words the plan stresses and
// concept key terms; intent comes from `?`, the scene template and the simple cues below.
import {cleanToken, nfc, phraseRegex, splitWhitespace} from './unicode.mjs';
import {splitSentences, splitSentenceSpans} from './sentences.mjs';
import {LATIN_ABBREVIATIONS} from './en.mjs';

const words = (s) => s.split(/\s+/).filter(Boolean);

/** @type {import('./sentences.mjs').SentenceConfig} */
const SENTENCES = {
  terminators: '.?!।॥',
  strongTerminators: ['?', '!', '।', '॥'],
  cased: false,
  abbreviations: {
    ...LATIN_ABBREVIATIONS,
    // honorifics and references written with a dot; dotted abbreviations such as ગુ.સા.અ. are caught by the generic dotted-abbreviation rule
    'ડૉ': 'always', 'પ્રો': 'always', 'શ્રી': 'always', 'શ્રીમતી': 'always', 'કુ': 'always', 'પૃ': 'always', 'ક્ર': 'always', 'સં': 'digit', 'આકૃતિ': 'digit', 'પ્રકરણ': 'digit',
  },
};

const STOP = words('ના ની નો નું નાં ને થી માં પર છે છો હતો હતી હતું હતા અને કે પણ આ તે એક જે શું કેમ ક્યારે ક્યાં નથી ન કરવું કરે કરો માટે સાથે આપણે તમે હું અમે હવે પછી જો તો પરંતુ કારણ શકે શકાય થાય થાય છે');
const NUMBER_WORDS = words('શૂન્ય એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ વીસ ત્રીસ ચાલીસ પચાસ સાઠ સિત્તેર એંશી નેવું સો હજાર લાખ કરોડ અડધો અડધું');
const UNITS = words('કિલોગ્રામ ગ્રામ લિટર મીટર સેન્ટીમીટર કિલોમીટર મિનિટ સેકન્ડ કલાક દિવસ ટકા રૂપિયા ન્યૂટન જૂલ વોટ');

// A light suffix stripper for key-term matching only (plural and case endings). Order matters: longest first.
const SUFFIXES = ['ઓમાં', 'ઓને', 'ઓના', 'ઓની', 'ઓનો', 'ોમાં', 'ોને', 'ોના', 'માં', 'ને', 'ના', 'ની', 'નો', 'થી', 'ો', 'ે', 'ી', 'ા', 'ું'];
const stem = (w) => {
  const s = nfc(w);
  for (const suf of SUFFIXES) if (s.endsWith(suf) && [...s].length - [...suf].length >= 3) return s.slice(0, s.length - suf.length);
  return s;
};

/** @type {import('./index.mjs').LanguageAdapter} */
const gu = {
  code: 'gu-IN',
  baseCode: 'gu',
  aliases: ['gu', 'gujarati', 'gu-in', 'ગુજરાતી'],
  name: 'Gujarati',
  script: 'Gujarati',
  modelId: 'tiny-tts-gu-IN',
  mathLexiconCode: 'gu',
  fullRuleSet: false,
  review: {status: 'needs-native-review', note: 'Starter stop-word, number-word, unit and intent cue lists were written without a native-speaker review. A Gujarati-speaking teacher must confirm them.'},

  splitSentences: (text) => splitSentences(text, SENTENCES),
  splitSentenceSpans: (text) => splitSentenceSpans(text, SENTENCES),
  tokenize: splitWhitespace,
  cleanToken,
  normalise: nfc,

  stopwords: new Set(STOP),
  numberWords: new Set(NUMBER_WORDS),
  units: new RegExp(`^(?:${UNITS.join('|')})$`, 'u'),
  contrastWords: {ફક્ત: 0.9, માત્ર: 0.9, હંમેશા: 0.8, બિલકુલ: 0.8, અશક્ય: 0.8},
  stem,

  intentRules: {
    closing: phraseRegex(['શાબાશ', 'આભાર', 'ફરી મળીશું', 'શીખતા રહો', 'જોવા બદલ આભાર']),
    sceneTitle: {
      quiz: phraseRegex(['ક્વિઝ', 'ચકાસણી', 'પ્રેક્ટિસ પ્રશ્નો']),
      summary: phraseRegex(['સારાંશ', 'પુનરાવર્તન', 'ટૂંકમાં', 'રીકેપ']),
      misconception: phraseRegex(['ગેરસમજ', 'સામાન્ય ભૂલો']),
    },
    misconception: [phraseRegex(['કેટલાક લોકો માને', 'કેટલાક લોકો વિચારે', 'એવું નથી', 'ગેરસમજ', 'સામાન્ય ભૂલ'])],
    example: [phraseRegex(['ઉદાહરણ', 'ધારો કે', 'માની લો', 'કલ્પના કરો', 'વિચારો', 'જુઓ'], {anchorStart: true}), phraseRegex(['દાખલા તરીકે', 'ઉદાહરણ તરીકે'])],
    step: [phraseRegex(['પગલું', 'સ્ટેપ', 'પહેલા', 'પહેલું', 'બીજું', 'ત્રીજું', 'ત્યારબાદ', 'પછી'], {anchorStart: true})],
    transition: {maxTokens: 8, cues: [phraseRegex(['હવે', 'ચાલો', 'આગળ', 'તો'], {anchorStart: true})]},
    fact: [phraseRegex(['કહેવાય', 'કહેવામાં આવે', 'નો અર્થ', 'વ્યાખ્યા', 'મતલબ'])],
    factFromDigits: true,
    thinking: phraseRegex(['વિડિયો અટકાવો', 'વિડીયો અટકાવો', 'એક ક્ષણ વિચારો', 'જરા વિચારો']),
    conjunction: /^(અને|પણ|કારણ|જે)$/u,
  },

  emphasisRules: {fullRuleSet: false, minKeyTermLength: 3, minTitleTermLength: 4, negation: null, article: null, justWord: null, definedTermCue: null},
};

export default gu;
