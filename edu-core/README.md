# edu-core

Shared, dependency-free building blocks for the universal video engine. Pure ESM JavaScript (Node 20+), no build step, no subject, chapter or concept names anywhere in the code. The contract is in [SPEC.md](SPEC.md).

| Area | What it does |
|---|---|
| `math/` | Exact rational arithmetic (BigInt), parser to a maths tree, exact evaluator, polynomial canonical form, deterministic verification of claims and step chains (tri-state: verified, refuted, unknown), maths-span detection in prose, spoken-word expansion per language |
| `lang/` | Language adapters (`en-IN`, `hi-IN`, `gu-IN`): sentence splitting, Unicode-aware tokenising, emphasis and intent rules, abbreviations |
| `narration/` | `prepareNarration`: display text to spoken text with a token map and animation cue markers |
| `bin/math-verify.mjs` | JSON-in, JSON-out command line used by the Laravel backend (`MathVerifier`) |
| `tools/crosscheck.py` | Dev tool: compares the CLI with Python's exact `Fraction` on random expressions |

## Use

```sh
node --test                      # all unit tests
echo '{"requests":[{"id":"1","type":"equals","a":"1/2 ÷ 3/4","b":"2/3"}]}' | node bin/math-verify.mjs
npx tsc -p tsconfig.json         # JSDoc type check (uses the TypeScript in video-engine/node_modules)
```

## Add a language

1. `math/lexicon/<code>.mjs`: spoken maths phrases (copy `en.mjs`; mark Hindi/Gujarati-style files `review: needs-native-review` until a teacher confirms).
2. `lang/<code>.mjs`: sentence rules, abbreviations, stop words, intent cues. Register it in `lang/index.mjs`.
3. `voice-engine/models.json`: the voice model entry (licence, commercial flag, attribution). Only models marked commercially permitted are accepted by `check.py`.

No change to the core is needed.

## Deployment

`voice-engine/` loads `edu-core/` lazily and only when a feature flag is on (`VIDEO_VOICE_MULTILINGUAL_ENABLED`, `VIDEO_MATH_SPEECH_ENABLED`). Deploy `edu-core/` next to `voice-engine/`, or set `EDU_CORE_DIR` on the Laravel side. With both flags off nothing in here is loaded and the legacy English narration is byte-identical.
