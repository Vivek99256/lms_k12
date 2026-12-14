// Hindi spoken maths, Devanagari. NOT verified by a native speaker: every phrase needs review before the language is advertised.
// Digits stay as digit strings (the TTS number reader speaks them); every operator, sign, bracket and letter is a word.

export default {
  code: 'hi-IN',
  name: 'हिन्दी',
  review: {
    status: 'needs-native-review',
    note: 'Wording follows common classroom usage but has not been confirmed by a native-speaker teacher. Confirm the operator, power, root, bracket, fraction, relation and letter-name phrases before enabling Hindi maths speech for users.',
  },
  style: { fraction: 'by', minus: 'minus', times: 'times', brackets: 'auto' },
  words: {
    point: 'दशमलव', sub: 'सब', pi: 'पाई', open: 'कोष्ठक शुरू', close: 'कोष्ठक बंद', capital: 'कैपिटल',
  },
  minus: { minus: 'ऋण', negative: 'ऋणात्मक' },
  times: { times: 'गुणा', into: 'गुणा', 'multiplied by': 'गुणा' },
  letters: {
    a: 'ए', b: 'बी', c: 'सी', d: 'डी', e: 'ई', f: 'एफ', g: 'जी', h: 'एच', i: 'आई', j: 'जे', k: 'के', l: 'एल', m: 'एम',
    n: 'एन', o: 'ओ', p: 'पी', q: 'क्यू', r: 'आर', s: 'एस', t: 'टी', u: 'यू', v: 'वी', w: 'डब्ल्यू', x: 'एक्स', y: 'वाई', z: 'ज़ेड',
  },
  greek: {
    'α': 'अल्फा', 'β': 'बीटा', 'γ': 'गामा', 'δ': 'डेल्टा', 'ε': 'एप्सिलॉन', 'ζ': 'ज़ीटा', 'η': 'ईटा',
    'θ': 'थीटा', 'ι': 'आयोटा', 'κ': 'कप्पा', 'λ': 'लैम्डा', 'μ': 'म्यू', 'ν': 'न्यू', 'ξ': 'क्साई',
    'ο': 'ओमिक्रॉन', 'ρ': 'रो', 'ς': 'सिग्मा', 'σ': 'सिग्मा', 'τ': 'टाउ', 'υ': 'अप्सिलॉन', 'φ': 'फाई',
    'χ': 'काई', 'ψ': 'साई', 'ω': 'ओमेगा',
  },
  denominators: null,
  templates: {
    add: '{a} प्लस {b}',
    sub: '{a} घटा {b}',
    mul: '{a} {times} {b}',
    mulImplicit: '{a} {b}',
    div: '{a} भाग {b}',
    over: '{a} बटा {b}',
    pow: '{a} की घात {b}',
    square: '{a} का वर्ग',
    cube: '{a} का घन',
    sqrt: '{a} का वर्गमूल',
    sqrtCompound: '{a!} का वर्गमूल',
    abs: '{a} का निरपेक्ष मान',
    absCompound: '{a!} का निरपेक्ष मान',
    neg: '{minus} {a}',
    pos: 'प्लस {a}',
    percent: '{a} प्रतिशत',
    mixed: '{w} पूर्णांक {f}',
    fractionBy: '{n} बटा {d}',
    fractionOver: '{n} बटा {d}',
    rel: {
      '=': '{a} बराबर {b}',
      '≠': '{a} {b} के बराबर नहीं है',
      '<': '{a} {b} से छोटा है',
      '>': '{a} {b} से बड़ा है',
      '≤': '{a} {b} से छोटा या बराबर है',
      '≥': '{a} {b} से बड़ा या बराबर है',
      '≈': '{a} लगभग {b} के बराबर है',
    },
    relJoin: 'और',
  },
};
