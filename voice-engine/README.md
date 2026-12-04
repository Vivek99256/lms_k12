# Local voice engine (free, no API, no quota)

Narration for chapter videos, generated on the server's CPU.

- Voice: Indic Tiny TTS, Indian English female and male (ONNX, CC-BY-4.0 weights: credit the model and the IISc LIMMITS/SYSPIN speakers).
- Delivery: `analyze.mjs` decides per sentence (intent, pace, pitch, range, gain, stressed words, pauses) from the text and Concept Intelligence difficulty, plus the scene's own voice direction from the approved plan. `render.py` applies it with Praat PSOLA (parselmouth) and gain shaping. Limits are conservative (`profiles.json`).
- Timing: every sentence and word start/end comes from the engine's own durations, so subtitles and animations follow the real audio.

Setup: `python -m venv .venv && .venv/bin/pip install -r requirements.txt`, then put the model in `models/indic-tiny-tts-english` (or set `VOICE_MODEL_DIR`). `models/` is not committed.

    node analyze.mjs input.json plan.json
    python -I render.py plan.json out --voice female --base-speed 0.91 --scenes s1,s3
    python -I verify.py out

Base speeds that give about 125 words a minute with pauses: female 0.91, male 0.835.
Licences: parselmouth is GPL-3.0 (used as a separate local process, not linked into the application): have it reviewed before shipping.
