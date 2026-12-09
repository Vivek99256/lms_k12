# Local voice engine (free, no API, no quota)

Narration for chapter videos, generated on the server's CPU.

- Voice: Indic Tiny TTS (ONNX, CC-BY-4.0 weights): Indian English, Hindi and Gujarati, each with a female and a male voice. Credit lines and the licence facts per model are in `ATTRIBUTION.md`; the machine-readable registry is `models.json`.
- Delivery: `analyze.mjs` decides per sentence (intent, pace, pitch, range, gain, stressed words, pauses) from the text and Concept Intelligence difficulty, plus the scene's own voice direction from the approved plan. `render.py` applies it with Praat PSOLA (parselmouth) and gain shaping. Limits are conservative (`profiles.json`).
- Timing: every sentence and word start/end comes from the engine's own durations, so subtitles and animations follow the real audio.

Setup: `python -m venv .venv && .venv/bin/pip install -r requirements.txt`, then put the model in `models/indic-tiny-tts-english` (or set `VOICE_MODEL_DIR`). `models/` is not committed.

    node analyze.mjs input.json plan.json
    python -I render.py plan.json out --voice female --base-speed 0.91 --scenes s1,s3
    python -I verify.py out
    python -I check.py                       # is the English engine usable here (files only)
    python -I check.py --language hi-IN      # verifies the Hindi folder against models.json, prints licence and credit lines, fails if not commercial

Base speeds that give about 125 words a minute with pauses: female 0.91, male 0.835 (English). Hindi and Gujarati are not calibrated yet; the samples use 0.95.

## Two paths

**Legacy path (default).** Both features off or absent and `language` absent or `en-IN`: `analyze.mjs` and `render.py` behave exactly as before Phase 1, byte for byte. `tests/legacy.test.mjs` (plan md5, always runs) and `tests/legacy_audio.py` (WAV md5, runs when an English model is available) guard that. `edu-core` is not even loaded, so a deployment of `voice-engine/` without `edu-core/` keeps working.

**New path.** `input.features.multilingual` or `input.features.mathSpeech` is true, or `input.language` is not `en-IN`. `analyze.mjs` imports `analyze-lang.mjs` lazily, which imports `../edu-core` (override with `EDU_CORE_DIR`):

- `language`: `en-IN`, `hi-IN`, `gu-IN` (also `en`, `hi`, `gu`, `english`, `hindi`, `gujarati`, any case, `_` or `-`). Unknown languages fail with the supported list.
- `features.mathSpeech`: maths in the narration (auto-detected, or wrapped in `$...$`) is spoken as words by `edu-core/math`. Without it, `$` delimiters and `{{cue:name}}` markers are still removed.
- Plan sentences gain `lang`, `spoken` (what the TTS reads), `displayTokens` (`{text, s0, s1}`), `cues`, `mathSpans`, `warnings`. `text` stays the display text; `tokens` become the spoken tokens (emphasis `wordIndex` and `phrases` index them). The plan's `engine` is `tiny-tts-<code>`.
- `render.py` synthesises `spoken`. It normalises every spoken token separately with the model's own normaliser and checks that the pieces joined equal the normalisation of the whole sentence (`mapping: "exact"`); otherwise it falls back to the nearest-match heuristic (`"approx"`, with the leftover tokens sharing the words of their gap). Manifest sentences gain `spoken`, `lang`, `mapping`, `tokens:[{i,text,start,end,w0,w1}]` and `cues:[{id,tokenIndex,time}]`. `words` keeps its old meaning. Tokens that produce no speech have `w0 == w1` and `start == end`.
- One model per process: set `VOICE_MODEL_DIR` to the folder of the plan's language. `render.py` refuses a plan whose language differs from the model's.
- `tests/make_samples.mjs <outDir> --python <python> --models-root <dir>` writes the listening samples (synthetic generic-maths lines, raw symbols versus words for English) and a `manifest.json` with a verdict slot per clip. A person must listen; nothing here measures how it sounds.

## Adding a language

1. Adapter `edu-core/lang/<code>.mjs` (sentence splitting incl. abbreviations, tokenising, stop words, number words, units, intent cue lists, `modelId`, `mathLexiconCode`), registered in `edu-core/lang/index.mjs` (or with `registerLanguage`). Mark unreviewed lists `review: {status: 'needs-native-review'}`; where a rule is unknown leave it out (the analyser degrades to digits, plan-stressed words and concept key terms) instead of borrowing English rules.
2. Maths lexicon `edu-core/math/lexicon/<code>.mjs` (the maths owner's folder).
3. A `tiny-tts-<code>` entry in `capabilities.json` (use `expressionIntensity: 0.5` until a recogniser check on that language supports full strength).
4. A model entry in `models.json` (id, language, source, pinned sha256, licence, `commercial`, credit lines, notes); read the model's own `LICENSE.md` and `README.md` yourself and record exactly what they say, including anything about speaker consent. `check.py --language <code>` fails for `commercial: false`.
5. Tests: sentence-splitting edge cases in `edu-core/lang/lang.test.mjs`, a line list in `tests/fixtures/mapping-lines.json`, then `tests/render_mapping_test.py`.

## Tests

    node --test tests/ ../edu-core/                       # JS: legacy plan hash, new-path plan, adapters, narration prepare, maths
    python -I tests/legacy_audio.py --strict                # needs VOICE_MODEL_DIR (English model); skips and says so otherwise
    python -I tests/render_mapping_test.py --models-root <dir with the three model folders>
    python -I tests/test_check.py                           # check.py against models.json, including a not-commercial model

Licences: parselmouth is GPL-3.0 (used as a separate local process, not linked into the application): have it reviewed before shipping.
