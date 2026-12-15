# edu-core: Phase 1 contract (maths core, narration language layer, voice integration)

Pure ESM JavaScript, no runtime dependencies, runs on Node 20+ without a build step. JSDoc types with `// @ts-check` where practical.
Shared by `voice-engine/` (Node CLI), `video-engine/` (Remotion, later phases) and the Laravel backend (through small Node CLIs).
Nothing in here may mention a subject, chapter id, concept id or standard. Everything is data (lexicons, registries) plus generic code.

## Layout and ownership

```
edu-core/
  SPEC.md                      this file
  README.md                    short usage (written at the end)
  package.json                 {"type":"module","private":true,"scripts":{"test":"node --test"}}
  math/                        OWNER: maths agent
    rational.mjs               exact Rational on BigInt
    ast.mjs  parse.mjs  eval.mjs  poly.mjs  verify.mjs  detect.mjs  speech.mjs  analyze.mjs  index.mjs
    lexicon/{en,hi,gu}.mjs     spoken maths phrases per language (data + small functions)
    vectors/*.json             shared test vectors (plain JSON, language neutral)
    *.test.mjs
  bin/math-verify.mjs          OWNER: maths agent. JSON-in / JSON-out CLI used by PHP (see "CLI").
  lang/                        OWNER: voice agent
    index.mjs                  registry: getLanguage(code), registerLanguage(adapter), normaliseLanguageCode()
    unicode.mjs                word-character and tokenising helpers (Unicode property escapes)
    {en,hi,gu}.mjs             language adapters
  narration/prepare.mjs        OWNER: voice agent. display text -> spoken text + token map
voice-engine/                  OWNER: voice agent (analyze.mjs, render.py, engine/tiny_prosody.py, check.py, models.json, tests/)
```

## Feature flags (backend env -> config -> input JSON)

| Env | config key (`config/video_generation.php`) | analyze input |
|---|---|---|
| `VIDEO_VOICE_MULTILINGUAL_ENABLED` | `features.multilingual_voice` | `features.multilingual` |
| `VIDEO_MATH_SPEECH_ENABLED` | `features.math_speech` | `features.mathSpeech` |
| `VIDEO_MATH_VERIFY_ENABLED` | `features.math_verify` | (PHP only) |

All default false. **Legacy guarantee:** with both input features false/absent and language `en-IN` or absent, `analyze.mjs` and `render.py` must
produce byte-identical output to HEAD of branch `student_workflow` (golden: plan.json md5 `1d9fbc3c6dfa396061853c46fc9eee47` and the three WAV md5
`6cd5a36aa6526a2357f3b3cd6072adf5`, `0156ac032094a7910f3e600bb49cba45`, `a7bd8fd415479d1421f8c235ed161fe3` for the legacy fixture
`voice-engine/tests/fixtures/legacy-input.json`, female, base speed 0.91, 4 threads, English model). New code must be imported lazily (dynamic `import()`),
only when a feature is on, so a deployment that has `voice-engine/` without `edu-core/` keeps working with the features off.

## Language codes

Canonical: `en-IN`, `hi-IN`, `gu-IN`. `normaliseLanguageCode` accepts `en`, `hi`, `gu`, `english`, `hindi`, `gujarati`, case-insensitive, `_` or `-`.
Unknown languages throw `UnsupportedLanguageError` (message names the supported list). Adding a language = one adapter file + one math lexicon file + a model entry, no core change.

## Maths API (`edu-core/math/index.mjs`)

```js
export class Rational            // exact; BigInt numerator/denominator, always reduced, denominator > 0
  // Rational.of(n, d=1), Rational.parse('-3/4' | '2.75' | '5'), add sub mul div neg abs pow(intExp) cmp eq isInteger isZero sign
  // toString() -> '-3/4' or '5'; toDecimal(maxDigits=12) -> '2.75' or '0.333333333333...' (repeating shown with a trailing ellipsis); toJSON() -> {num:'-3',den:'4'}
export function parseMath(source, opts?)   // -> {ok:true, node} | {ok:false, errors:[{code,message,pos}]}
export function evaluate(node, env?)       // env: {x: Rational}. -> {ok:true, value:Rational} | {ok:false, code:'div_zero'|'unbound_variable'|'irrational'|'domain'|..., message}
export function analyseMath(source)        // validation report, see below
export function verifyEquals(a, b)         // two expressions/values -> VerifyResult
export function verifySteps(steps, opts)   // chain of expressions or equations or inequalities -> {status, steps:[VerifyResult...]}
export function solveLinear(equation, variable)   // exact solution (Rational) or {status:'unknown'}
export function findMathSpans(text, opts)  // detect maths inside narration prose
export function speakMath(spanOrSource, lang, opts) // -> {spoken:string, pieces:[{from,to,text}]}
export function registerMathLexicon(code, lexicon)
```

`VerifyResult = {status:'verified'|'refuted'|'unknown', reason:string, detail?:object}`. Never throw for bad user input: return `{ok:false, errors}` or `status:'unknown'`.
`refuted` only when the claim is provably false with exact arithmetic. `unknown` when the engine cannot decide (irrational results, unsupported forms). It must never claim `verified` on a guess.

Grammar to support (all with exact rationals, no floating point anywhere): integers, decimals (`2.75`, `.5`), fractions `a/b`, mixed numbers (`2 1/3`, only inside a maths span),
unary minus incl. Unicode minus U+2212 and en dash U+2013 used as minus, `+ - − × * · ÷ / :(ratio is NOT supported, leave it as text)`, `^`, superscripts `² ³ ⁴ ⁿ` , `√` and `√(…)`, parentheses `() [] {}`,
absolute value `|x|`, percent `25%` (= 25/100), vulgar fractions `½ ¼ ¾ ⅓ ⅔ ⅕ ⅖ ⅗ ⅘ ⅙ ⅚ ⅛ ⅜ ⅝ ⅞`, variables (single Latin letter, Greek letters, optional subscript digit `x₁` or `x_1`),
implicit multiplication (`2x`, `3(x+1)`, `(a)(b)`, `ab`), relations `= ≠ != < > ≤ ≥ <= >= ≈`. `π` is a symbol (exact rational arithmetic cannot evaluate it: `irrational`, not an error in parsing).

Verification semantics:
- Numeric (no variables): exact Rational comparison. `√` of a perfect-square rational is exact, otherwise `unknown` (never compare floats).
- With variables: canonical multivariate polynomial form with Rational coefficients (expand products, integer powers >= 0, division by a nonzero constant). Polynomial equality -> `verified`; provably different -> `refuted`. Rational functions (division by a variable expression) fall back to exact evaluation at a fixed deterministic set of rational sample points (at least 12 points, skipping zero denominators): any mismatch -> `refuted`, all match -> `verified` only for polynomial identities, otherwise `unknown`.
- Equation steps `L1 = R1  ->  L2 = R2` are equivalent when `(L2-R2)` is a nonzero rational multiple of `(L1-R1)` as polynomials, or both are linear in the same single variable with the same exact solution, or both are quadratics with the same exact rational root set. A step that swaps sides is fine. Anything else is `unknown`, never silently `verified`.
- Inequality steps: same as equations plus the sign rule (multiplying or dividing by a negative constant must flip the relation; failing to flip is `refuted`).
- A final claim `expr = value` is verified by exact evaluation.

`analyseMath(source)` returns `{valid, errors, kind:'expression'|'equation'|'inequality'|'number', variables:[...], numbers:{integers:n, decimals:n, fractions:n, negatives:n, percents:n}, operators:[...], relations:[...], hasDivisionByZero:boolean, evaluable:boolean, value?:Rational json}`.

`findMathSpans(text, {lang})` -> `[{start, end, source, display, explicit, kind}]` with character offsets into `text` (UTF-16 indices). `explicit` spans come from `$...$` (the `$` are not part of `display`).
Auto-detection must be conservative: it must NOT turn ordinary prose into maths ("Std 8", "Chapter 1.2", "5-10 minutes", "well-known", "e.g.", "1. Add the..." , dates, phone numbers, "x" alone in a sentence like "the value of x is four" stays prose unless inside a span).
A run is maths when it contains a relation, `+`, `×`, `÷`, `√`, `^`, a superscript, a fraction `n/m` of digits, or a unary minus before a digit/letter/bracket at a clear boundary. Single-letter variables only join a run next to an operator/relation/digit.

`speakMath(source|span, lang, opts)` -> `{spoken, pieces}`. `pieces` are in reading order; each `{from,to,text}` points to the character range (in the span's `display` source) the words came from. `spoken === pieces.map(p => p.text).filter(Boolean).join(' ')`.
`spoken` never contains `. ? ! , ; : । ॥` or any maths symbol, so it can never break sentence splitting or be dropped by a TTS normaliser. Digits may stay as digit strings (the TTS number reader speaks them in the language) but every operator, sign, bracket, fraction bar, exponent and variable is words.
Style defaults come from the lexicon and can be overridden by `opts.style` (`{fraction:'ordinal'|'by'|'over', minus:'minus'|'negative', times:'times'|'into'|'multiplied by', brackets:'auto'|'always'|'never'}`).
English default: unary minus = "minus", fractions with denominator 2..12 and integer parts use ordinals ("three fourths", "one half", "two thirds"), otherwise "n over d"; `x` -> "ex", `y` -> "why", `z` -> "zed", `q` -> "kyoo", `p` -> "pee", `a` -> "ay" (letters spelled so a TTS cannot read them as words).
Brackets are spoken only when needed to keep the meaning unambiguous (a sum or difference inside a product, quotient or power; a negative number needs none: "(-2) × (-3)" -> "minus 2 times minus 3").
Hindi and Gujarati lexicons: write them in native script with a `review: {status:'needs-native-review', note}` field. A native-speaker teacher must confirm the wording before the language is advertised to users.

## CLI (`edu-core/bin/math-verify.mjs`)

stdin: `{"requests":[{"id":"r1","type":"...", ...}]}`; stdout: `{"results":[{"id":"r1", ...}]}`. Exit 0 whenever the request envelope is well-formed (per-request failures are in the result), exit 2 for malformed JSON.
Types: `evaluate {expr}` -> `{status:'ok', value:{num,den,text,decimal}}` | `{status:'error', error:{code,message,pos}}`; `equals {a,b}`; `steps {kind:'expression'|'equation'|'inequality', steps:[string], variable?}`; `solve {equation, variable}`;
`analyse {expr}`; `scan_text {text, lang}` -> `{claims:[{start,end,source,status,reason}]}` (every span that contains `=` between evaluable sides is checked; spans without a relation are listed with status `not_a_claim`). Must handle 500 requests in under 2 seconds.

## Narration preparation (`edu-core/narration/prepare.mjs`)

```js
prepareNarration(text, {lang, mathSpeech:boolean, mathStyle?}) ->
  { lang, sentences:[{
      display,            // the sentence as shown in subtitles: cue markers removed, `$` delimiters removed, maths symbols KEPT
      spoken,             // what the TTS receives: every maths span replaced by its spoken words
      displayTokens:[{text, s0, s1}],   // whitespace tokens of `display`; s0..s1 (end exclusive) is the span of `spokenTokens` they produce
      spokenTokens:[string],            // spoken.split(/\s+/)
      cues:[{id, tokenIndex}],          // from zero-width markers {{cue:name}} placed before a word; tokenIndex indexes displayTokens
      mathSpans:[{source, display, spoken, tokenFrom, tokenTo}],
      warnings:[string] }] }
```
With `mathSpeech:false` the spoken text equals the display text and only sentence splitting/tokenising by language happens.

## Voice plan and manifest (new path only, i.e. features on or a non-English language)

`analyze.mjs` input gains `language` (default `en-IN`) and `features:{multilingual,mathSpeech}`. Each plan sentence gains: `lang`, `spoken`, `displayTokens`, `cues`; `text` stays the DISPLAY text;
`tokens` (used by emphasis `wordIndex` and `phrases`) become the SPOKEN tokens in the new path. `render.py` synthesises `spoken`.
Manifest sentence gains (new path only): `spoken`, `lang`, `mapping:'exact'|'approx'`, `tokens:[{i, text, start, end, w0, w1}]` (`i` indexes displayTokens, `w0..w1` end-exclusive indexes into that sentence's `words`; tokens that produce no speech have w0==w1 and start==end==the next spoken boundary),
`cues:[{id, tokenIndex, time}]` (`time` = start of the token the cue precedes). `words` keeps its current meaning (normalised engine words with times), unchanged.
Mapping must be computed by normalising each spoken token separately with the model's own normaliser and checking that the join equals the normalisation of the whole sentence (`exact`); otherwise fall back to the old nearest-match heuristic and report `approx`.

## Quality bar for every owner

- Real tests with `node --test` (JS) or plain `python -I` scripts (Python); report counts and any failure honestly.
- No floating point in the maths core. No network. No secrets. No hardcoded subjects/chapters/concepts.
- Do not commit, push, merge, or touch files outside your ownership. No production data, no production hosts.
- Sentence case in any user-facing text. Native-script strings must be valid UTF-8 and NFC.
