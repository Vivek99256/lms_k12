// Fixed words the maths components may need (operation badges, "check", step captions). Every string can be overridden per component through its `labels`
// parameter; these are only defaults so a scene without custom wording still reads correctly in each supported language.
// REVIEW STATUS: the Hindi and Gujarati wording below is pending native-speaker review (same rule as edu-core's spoken-maths lexicons). Do not advertise
// either language to users on the strength of this table alone.
export type LabelLang = 'en' | 'hi' | 'gu';

const EN = {
  addBoth: 'Add {x} to both sides',
  subtractBoth: 'Subtract {x} from both sides',
  multiplyBoth: 'Multiply both sides by {x}',
  divideBoth: 'Divide both sides by {x}',
  expand: 'Expand the brackets',
  simplifyBoth: 'Collect like terms',
  clearFractions: 'Multiply both sides by {x} to clear the fractions',
  check: 'Check',
  substitute: 'Put x = {v}',
  bothEqual: 'Both sides are equal',
  answer: 'Answer',
  noSolution: 'No solution',
  everyValue: 'Every value works',
  leftSide: 'Left side',
  rightSide: 'Right side',
  because: 'Because',
  step: 'Step',
  improper: 'Write as an improper fraction',
  commonDenominator: 'Make the denominators equal',
  addNumerators: 'Add the numerators',
  subtractNumerators: 'Subtract the numerators',
  simplify: 'Simplify: divide top and bottom by {g}',
  asMixed: 'Write as a mixed number',
  result: 'Result',
  partsOf: '{k} of {n} equal parts',
  whole: 'Whole',
  sameDenominator: 'Same denominator',
} as const;
export type LabelKey = keyof typeof EN;

const HI: Record<LabelKey, string> = {
  addBoth: 'दोनों पक्षों में {x} जोड़ें',
  subtractBoth: 'दोनों पक्षों से {x} घटाएँ',
  multiplyBoth: 'दोनों पक्षों को {x} से गुणा करें',
  divideBoth: 'दोनों पक्षों को {x} से भाग दें',
  expand: 'कोष्ठक खोलें',
  simplifyBoth: 'समान पदों को जोड़ें',
  clearFractions: 'भिन्न हटाने के लिए दोनों पक्षों को {x} से गुणा करें',
  check: 'जाँच',
  substitute: 'x = {v} रखें',
  bothEqual: 'दोनों पक्ष बराबर हैं',
  answer: 'उत्तर',
  noSolution: 'कोई हल नहीं',
  everyValue: 'हर मान सही है',
  leftSide: 'बायाँ पक्ष',
  rightSide: 'दायाँ पक्ष',
  because: 'क्योंकि',
  step: 'चरण',
  improper: 'अनुचित भिन्न में लिखें',
  commonDenominator: 'हर समान करें',
  addNumerators: 'अंशों को जोड़ें',
  subtractNumerators: 'अंशों को घटाएँ',
  simplify: 'सरल करें: अंश और हर को {g} से भाग दें',
  asMixed: 'मिश्रित भिन्न में लिखें',
  result: 'परिणाम',
  partsOf: '{n} बराबर भागों में से {k}',
  whole: 'पूर्ण',
  sameDenominator: 'समान हर',
};

const GU: Record<LabelKey, string> = {
  addBoth: 'બંને બાજુ {x} ઉમેરો',
  subtractBoth: 'બંને બાજુથી {x} બાદ કરો',
  multiplyBoth: 'બંને બાજુને {x} વડે ગુણો',
  divideBoth: 'બંને બાજુને {x} વડે ભાગો',
  expand: 'કૌંસ ખોલો',
  simplifyBoth: 'સમાન પદોને ભેગા કરો',
  clearFractions: 'અપૂર્ણાંક દૂર કરવા બંને બાજુને {x} વડે ગુણો',
  check: 'ચકાસણી',
  substitute: 'x = {v} મૂકો',
  bothEqual: 'બંને બાજુ સરખી છે',
  answer: 'જવાબ',
  noSolution: 'કોઈ ઉકેલ નથી',
  everyValue: 'દરેક કિંમત સાચી છે',
  leftSide: 'ડાબી બાજુ',
  rightSide: 'જમણી બાજુ',
  because: 'કારણ કે',
  step: 'પગલું',
  improper: 'વિષમ અપૂર્ણાંક તરીકે લખો',
  commonDenominator: 'છેદ સરખા કરો',
  addNumerators: 'અંશ ઉમેરો',
  subtractNumerators: 'અંશ બાદ કરો',
  simplify: 'સાદું રૂપ: અંશ અને છેદને {g} વડે ભાગો',
  asMixed: 'મિશ્ર સંખ્યા તરીકે લખો',
  result: 'પરિણામ',
  partsOf: '{n} સરખા ભાગમાંથી {k}',
  whole: 'પૂર્ણ',
  sameDenominator: 'સમાન છેદ',
};

const TABLES: Record<LabelLang, Record<LabelKey, string>> = {en: EN, hi: HI, gu: GU};

export const labelLang = (lang: string | undefined): LabelLang => {
  const l = (lang ?? 'en').slice(0, 2).toLowerCase();
  return l === 'hi' || l === 'gu' ? l : 'en';
};

export type LabelOverrides = Partial<Record<LabelKey, string>>;

/** A label in the scene language, with `{name}` placeholders filled. `overrides` (a component's `labels` parameter) win over the table. */
export function label(lang: string | undefined, key: LabelKey, vars: Record<string, string | number> = {}, overrides?: LabelOverrides): string {
  const raw = overrides?.[key] ?? TABLES[labelLang(lang)][key] ?? EN[key];
  return raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export const LABEL_KEYS = Object.keys(EN) as LabelKey[];
