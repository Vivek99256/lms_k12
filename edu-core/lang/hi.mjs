// @ts-check
// Hindi (India) language adapter, Devanagari. STARTER RULE SET: every cue list below was written without a native-speaker review
// and must be confirmed by a Hindi-speaking teacher before the language is advertised to users (see `review`).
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
    // honorifics and references written with a dot
    'डॉ': 'always', 'प्रो': 'always', 'श्री': 'always', 'श्रीमती': 'always', 'कु': 'always', 'पृ': 'always', 'क्र': 'always', 'सं': 'digit', 'चित्र': 'digit', 'अध्याय': 'digit',
  },
};

const STOP = words('का की के कि को में से पर है हैं था थे थी हो होता होती होते और या तथा भी ही यह वह ये वे एक इस उस इन उन तो जो क्या कैसे क्यों कब कहाँ नहीं न कर करना करते करें लिए साथ द्वारा हम आप मैं तुम अब फिर जब तब यदि अगर लेकिन परंतु क्योंकि सकते सकता सकती चाहिए जाता जाती जाते');
const NUMBER_WORDS = words('शून्य एक दो तीन चार पाँच पांच छह छः सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह पन्द्रह सोलह सत्रह अठारह उन्नीस बीस तीस चालीस पचास साठ सत्तर अस्सी नब्बे सौ हज़ार हजार लाख करोड़ आधा पौना सवा डेढ़ ढाई');
const UNITS = words('किलोग्राम ग्राम लीटर मीटर सेंटीमीटर किलोमीटर मिनट सेकंड सेकेंड घंटा घंटे दिन प्रतिशत रुपये रुपया न्यूटन जूल वाट');

// A light suffix stripper for key-term matching only (plural, oblique and feminine endings). Order matters: longest first.
const SUFFIXES = ['ियों', 'ियाँ', 'ियां', 'ाओं', 'ाएँ', 'ाएं', 'ों', 'ें', 'ीं', 'ी', 'े', 'ा'];
const stem = (w) => {
  const s = nfc(w);
  for (const suf of SUFFIXES) if (s.endsWith(suf) && [...s].length - [...suf].length >= 3) return s.slice(0, s.length - suf.length);
  return s;
};

/** @type {import('./index.mjs').LanguageAdapter} */
const hi = {
  code: 'hi-IN',
  baseCode: 'hi',
  aliases: ['hi', 'hindi', 'hi-in', 'हिन्दी', 'हिंदी'],
  name: 'Hindi',
  script: 'Devanagari',
  modelId: 'tiny-tts-hi-IN',
  mathLexiconCode: 'hi',
  fullRuleSet: false,
  review: {status: 'needs-native-review', note: 'Starter stop-word, number-word, unit and intent cue lists were written without a native-speaker review. A Hindi-speaking teacher must confirm them.'},

  splitSentences: (text) => splitSentences(text, SENTENCES),
  splitSentenceSpans: (text) => splitSentenceSpans(text, SENTENCES),
  tokenize: splitWhitespace,
  cleanToken,
  normalise: nfc,

  stopwords: new Set(STOP),
  numberWords: new Set(NUMBER_WORDS),
  units: new RegExp(`^(?:${UNITS.join('|')})$`, 'u'),
  contrastWords: {केवल: 0.9, सिर्फ: 0.9, सिर्फ़: 0.9, हमेशा: 0.8, बिल्कुल: 0.8, बिलकुल: 0.8, बजाय: 0.8, असंभव: 0.8, कदापि: 1.0},
  stem,

  intentRules: {
    closing: phraseRegex(['शाबाश', 'धन्यवाद', 'फिर मिलेंगे', 'सीखते रहिए', 'खोजते रहिए', 'देखने के लिए धन्यवाद']),
    sceneTitle: {
      quiz: phraseRegex(['क्विज़', 'क्विज', 'जाँच', 'जांच', 'अभ्यास प्रश्न']),
      summary: phraseRegex(['सारांश', 'पुनरावृत्ति', 'संक्षेप', 'रिकैप']),
      misconception: phraseRegex(['गलतफहमी', 'ग़लतफ़हमी', 'भ्रांति', 'आम गलतियाँ', 'आम गलतियां']),
    },
    misconception: [phraseRegex(['कुछ लोग सोचते', 'कुछ लोग समझते', 'कुछ लोग मानते', 'ऐसा नहीं है', 'गलत धारणा', 'आम गलती'])],
    example: [phraseRegex(['उदाहरण', 'जैसे कि', 'मान लीजिए', 'मान लो', 'सोचिए', 'कल्पना कीजिए', 'देखिए'], {anchorStart: true}), phraseRegex(['उदाहरण के लिए'])],
    step: [phraseRegex(['चरण', 'स्टेप', 'पहले', 'पहला', 'दूसरा', 'तीसरा', 'इसके बाद', 'फिर', 'अगला'], {anchorStart: true})],
    transition: {maxTokens: 8, cues: [phraseRegex(['अब', 'चलिए', 'आइए', 'तो', 'आगे'], {anchorStart: true})]},
    fact: [phraseRegex(['कहलाता', 'कहलाती', 'कहलाते', 'कहते हैं', 'का अर्थ', 'परिभाषा', 'मतलब'])],
    factFromDigits: true,
    thinking: phraseRegex(['वीडियो रोक', 'एक पल सोचिए', 'कुछ पल सोचिए', 'ज़रा सोचिए', 'जरा सोचिए']),
    conjunction: /^(और|लेकिन|क्योंकि|जो)$/u,
  },

  // No negated-noun or defined-term rules: they are English constructions. Emphasis degrades to digits, plan-stressed words, key terms and contrast words.
  emphasisRules: {fullRuleSet: false, minKeyTermLength: 3, minTitleTermLength: 4, negation: null, article: null, justWord: null, definedTermCue: null},
};

export default hi;
