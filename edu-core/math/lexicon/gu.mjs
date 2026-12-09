// Gujarati spoken maths, Gujarati script. NOT verified by a native speaker: every phrase needs review before the language is advertised.
// Digits stay as digit strings (the TTS number reader speaks them); every operator, sign, bracket and letter is a word.

export default {
  code: 'gu-IN',
  name: 'ગુજરાતી',
  review: {
    status: 'needs-native-review',
    note: 'Wording follows common classroom usage but has not been confirmed by a native-speaker teacher. Confirm the operator, power, root, bracket, fraction, relation and letter-name phrases (and the gendered possessives) before enabling Gujarati maths speech for users.',
  },
  style: { fraction: 'by', minus: 'minus', times: 'times', brackets: 'auto' },
  words: {
    point: 'દશાંશ', sub: 'સબ', pi: 'પાઈ', open: 'કૌંસ શરૂ', close: 'કૌંસ બંધ', capital: 'કેપિટલ',
  },
  minus: { minus: 'ઋણ', negative: 'ઋણ' },
  times: { times: 'ગુણ્યા', into: 'ગુણ્યા', 'multiplied by': 'ગુણ્યા' },
  letters: {
    a: 'એ', b: 'બી', c: 'સી', d: 'ડી', e: 'ઈ', f: 'એફ', g: 'જી', h: 'એચ', i: 'આઈ', j: 'જે', k: 'કે', l: 'એલ', m: 'એમ',
    n: 'એન', o: 'ઓ', p: 'પી', q: 'ક્યૂ', r: 'આર', s: 'એસ', t: 'ટી', u: 'યુ', v: 'વી', w: 'ડબલ્યૂ', x: 'એક્સ', y: 'વાય', z: 'ઝેડ',
  },
  greek: {
    'α': 'આલ્ફા', 'β': 'બીટા', 'γ': 'ગામા', 'δ': 'ડેલ્ટા', 'ε': 'એપ્સિલોન', 'ζ': 'ઝીટા', 'η': 'ઈટા',
    'θ': 'થીટા', 'ι': 'આયોટા', 'κ': 'કપ્પા', 'λ': 'લેમ્ડા', 'μ': 'મ્યૂ', 'ν': 'ન્યૂ', 'ξ': 'ક્સાઈ',
    'ο': 'ઓમિક્રોન', 'ρ': 'રો', 'ς': 'સિગ્મા', 'σ': 'સિગ્મા', 'τ': 'ટાઉ', 'υ': 'અપ્સિલોન', 'φ': 'ફાઈ',
    'χ': 'કાઈ', 'ψ': 'સાઈ', 'ω': 'ઓમેગા',
  },
  denominators: null,
  templates: {
    add: '{a} વત્તા {b}',
    sub: '{a} ઓછા {b}',
    mul: '{a} {times} {b}',
    mulImplicit: '{a} {b}',
    div: '{a} ભાગ્યા {b}',
    over: '{a} ઉપર {b}',
    pow: '{a} ની ઘાત {b}',
    square: '{a} નો વર્ગ',
    cube: '{a} નો ઘન',
    sqrt: '{a} નું વર્ગમૂળ',
    sqrtCompound: '{a!} નું વર્ગમૂળ',
    abs: '{a} નું નિરપેક્ષ મૂલ્ય',
    absCompound: '{a!} નું નિરપેક્ષ મૂલ્ય',
    neg: '{minus} {a}',
    pos: 'વત્તા {a}',
    percent: '{a} ટકા',
    mixed: '{w} પૂર્ણાંક {f}',
    fractionBy: '{n} ઉપર {d}',
    fractionOver: '{n} ઉપર {d}',
    rel: {
      '=': '{a} બરાબર {b}',
      '≠': '{a} {b} ની બરાબર નથી',
      '<': '{a} {b} કરતાં નાનું છે',
      '>': '{a} {b} કરતાં મોટું છે',
      '≤': '{a} {b} કરતાં નાનું અથવા બરાબર છે',
      '≥': '{a} {b} કરતાં મોટું અથવા બરાબર છે',
      '≈': '{a} લગભગ {b} બરાબર છે',
    },
    relJoin: 'અને',
  },
};
