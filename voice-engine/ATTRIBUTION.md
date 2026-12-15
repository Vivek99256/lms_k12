# Voice model credits and licences

This file records what each voice model's own `LICENSE.md`, `README.md` and `MANIFEST.json` say (read from the downloaded folders, not from memory) and the credit lines they require. `models.json` is the machine-readable form; `python -I check.py --language <code>` prints the same credit lines and fails when a model is not marked `commercial: true`.

**Attribution is a condition of the licence, not a courtesy.** Every product surface that plays or distributes audio from these voices (video description or end card, the app's credits page, exported files' metadata) must carry the credit lines for the language used. Legal sign-off for production is still `pending` for all three models (`legalReview` in `models.json`).

## What the licences say

All three models are "Indic Tiny TTS" by Sulabh Katiyar (Hugging Face `sulabhkatiyar/indic-tiny-tts-<language>`), runtime 0.4.4, 22.5 M parameters, 24 kHz, female and male voices, ONNX files run through numpy + onnxruntime.

| Part | English (en-IN) | Hindi (hi-IN) | Gujarati (gu-IN) |
|---|---|---|---|
| Acoustic model weights (`model.safetensors`, `onnx/text_encoder.onnx`, `onnx/flow_decoder.onnx`) | CC-BY-4.0 | CC-BY-4.0 | CC-BY-4.0 |
| Vocoder (`vocoder.safetensors`, `onnx/vocoder.onnx`) | unchanged Vocos `charactr/vocos-mel-24khz` (revision `0feb3fdd`), MIT, trained by its authors on LibriTTS (CC-BY-4.0) | same | same |
| Code (`indic_tiny_tts/`) | MIT | MIT | MIT |
| Training data | LIMMITS 2024 challenge corpus, SYSPIN project, (c) Indian Institute of Science, Bangalore (SPIRE Lab), CC-BY-4.0 through the SYSPIN Dataset Terms of Use | Rasa dataset by AI4Bharat, CC-BY-4.0 (about 8 h per speaker) | Rasa dataset by AI4Bharat, CC-BY-4.0 (female 14.9 h, male 17.1 h) |
| Share-alike piece | `textnorm/_data/romanised/` CC BY-SA 4.0, opt-in, off by default, not used by this model | same table, opt-in, off by default | same |
| GPL piece | none ("No GPL component (such as eSpeak) is used or needed at any point of inference") | none | none |

Key sentences, quoted:

- Weights licence (each model card): "You may use them, also commercially, if you give credit to this model and to the training data" (English: "...to the training data (the LIMMITS 2024 corpus...)"; Hindi: "...to this model and to the Rasa dataset"; Gujarati: "...to the training data (the Rasa dataset...)").
- English `LICENSE.md`: "Both voices were trained on the English female and male speakers of the LIMMITS 2024 challenge TTS corpus from the SYSPIN project, (c) Indian Institute of Science, Bangalore (SPIRE Lab), licensed CC-BY-4.0 through the SYSPIN Dataset Terms of Use ... which incorporate CC BY 4.0 by reference." "The organisers note that the release contains some audio/text errors. **Speaker consent for voice-model release is not documented by the source.**" The model card repeats it: "Speaker consent: both voices come from the LIMMITS 2024 corpus. Speaker consent for voice-model release is not documented by the source; the corpus is released under CC-BY-4.0 by its organisers."
- Hindi and Gujarati `LICENSE.md` and model cards: no statement about speaker consent either way. Treat it as undocumented, not as granted.
- Hindi and Gujarati `LICENSE.md`: "The word lists and some spelling choices of these lookup tables also draw on transcripts of speech corpora. README.md ... names those for this model's language." The model cards add "Their terms differ; check each source." (Latin-script word lookup for Latin words in the text; it is not part of the weights.) Our spoken text keeps Latin letters out of Hindi and Gujarati (the maths speech writes variables in native script), so this table is not exercised by the maths path, but a lawyer should still read those corpus terms. Listed as an open item in `models.json`.
- All three model cards: "Please use it responsibly. Do not use it to pass yourself off as the original speakers or to mislead people."
- Hindi and Gujarati model cards: a minus sign is "not read". Spoken text must therefore carry no maths symbols; `edu-core` writes every sign as a word.
- Pinning: the downloaded folders carry no Hugging Face commit id. `models.json` pins by `MANIFEST.json` build and runtime ids and by the sha256 of `config.json`, `LICENSE.md` and the three ONNX files, which `check.py` verifies.

## Credit lines to publish

English (en-IN):

> Voice: Indic Tiny TTS: Indian English by Sulabh Katiyar (CC-BY-4.0), https://huggingface.co/sulabhkatiyar/indic-tiny-tts-english
> Voice training data: LIMMITS 2024 challenge corpus, SYSPIN project, (c) Indian Institute of Science, Bangalore (SPIRE Lab), CC-BY-4.0 (SYSPIN Dataset Terms of Use, https://ee.iisc.ac.in/limmitsdataset/SYSPIN-Dataset-Terms.pdf)
> Vocoder: Vocos by Hubert Siuzdak (MIT); design: Matcha-TTS (MIT)

Hindi (hi-IN):

> Voice: Indic Tiny TTS: Hindi by Sulabh Katiyar (CC-BY-4.0), https://huggingface.co/sulabhkatiyar/indic-tiny-tts-hindi
> Voice training data: Rasa dataset by AI4Bharat (CC-BY-4.0), https://huggingface.co/datasets/ai4bharat/Rasa; Praveen Srinivasa Varadhan, Ashwin Sankar, Giri Raju and Mitesh M. Khapra, Rasa: Building Expressive Speech Synthesis Systems for Indian Languages in Low-resource Settings, INTERSPEECH 2024
> Vocoder: Vocos by Hubert Siuzdak (MIT); design: Matcha-TTS (MIT)

Gujarati (gu-IN):

> Voice: Indic Tiny TTS: Gujarati by Sulabh Katiyar (CC-BY-4.0), https://huggingface.co/sulabhkatiyar/indic-tiny-tts-gujarati
> Voice training data: Rasa dataset by AI4Bharat (CC-BY-4.0), https://huggingface.co/datasets/ai4bharat/Rasa; Praveen Srinivasa Varadhan, Ashwin Sankar, Giri Raju and Mitesh M. Khapra, Rasa: Building Expressive Speech Synthesis Systems for Indian Languages in Low-resource Settings, INTERSPEECH 2024
> Vocoder: Vocos by Hubert Siuzdak (MIT); design: Matcha-TTS (MIT)

CC-BY also asks for a link to the licence and an indication that changes were made. The audio is a synthetic rendering of new text, with pitch, loudness and pause edits applied locally by this engine; say "synthetic voice" wherever the credit appears.

## What to ship with the weights

When the model folders are deployed, keep `LICENSE.md` and `README.md` inside each folder (they carry the MIT notices and the third-party table), together with `indic_tiny_tts/vendor/*/LICENSE`, `indic_tiny_tts/textnorm/LICENSE-*` and the `NOTICE` files. `check.py` fails when `LICENSE.md` is missing.

## Other components of this engine

- **parselmouth (Praat)**: GPL-3.0. `render.py` imports it for the pitch edits. It runs as a separate local process and is not linked into the Laravel or Next.js applications. Have this reviewed before shipping; if it cannot be accepted, the pitch edits (not the synthesis) would have to be replaced.
- **numpy** (BSD), **onnxruntime** (MIT): see their own licences.
- `edu-core` (this repository): the language adapters' Hindi and Gujarati cue lists and the maths wording are first drafts and need native-speaker review before either language is advertised to users.
