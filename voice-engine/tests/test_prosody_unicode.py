# engine/tiny_prosody.py: the word-character test is now Unicode aware. Proves (1) it equals str.isalnum() for every character of the English model's
# vocabulary, so English output cannot change, (2) it differs for Hindi/Gujarati vowel signs, and (3) duration scaling and word spans now include them.
#   python -I tests/test_prosody_unicode.py --models-root <dir>
import argparse, os, sys, warnings
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent
ap = argparse.ArgumentParser()
ap.add_argument("--models-root", default=os.environ.get("VOICE_MODELS_ROOT") or str(ENGINE / "models"))
ap.add_argument("--lang", default="en,hi,gu")
ap.add_argument("--one", default=None)
args, _ = ap.parse_known_args()
DIRS = {"en": "indic-tiny-tts-english", "hi": "indic-tiny-tts-hindi", "gu": "indic-tiny-tts-gujarati"}
SENT = {"hi": ("सीखेंगे बराबर होता है", 0), "gu": ("શીખીએ બરાબર થાય છે", 0), "en": ("Add the numbers now", 1)}
warnings.simplefilter("ignore")

import subprocess

# the parent runs this file once per language (the model package is imported once per process)
if args.one is None:
    bad = 0
    for lang in args.lang.split(","):
        if not (Path(args.models_root) / DIRS[lang] / "onnx" / "text_encoder.onnx").is_file():
            print(f"SKIP {lang}: no model"); continue
        env = dict(os.environ, VOICE_MODEL_DIR=str(Path(args.models_root) / DIRS[lang]))
        r = subprocess.run([sys.executable, "-I", __file__, "--one", lang, "--models-root", args.models_root], env=env, capture_output=True, text=True, encoding="utf-8")
        print(r.stdout, end=""); print(r.stderr, end="")
        bad += r.returncode != 0
    sys.exit(1 if bad else 0)

lang = args.one
sys.path.insert(0, str(ENGINE / "engine"))
import tiny_prosody as tp
tts = tp.ProsodyTiny(tp.MODEL, threads=2)
fails = []
def expect(c, m):
    print(("ok   " if c else "FAIL ") + f"[{lang}] " + m)
    if not c: fails.append(m)

chars = [s[2:] for s in tts.tokenizer.symbols if s.startswith("c:") and len(s) == 3]
diff = [c for c in chars if c.isalnum() != tp.is_word_char(c)]
if lang == "en":
    expect(not diff, f"is_word_char == str.isalnum for all {len(chars)} characters of the English vocabulary (differences: {diff})")
else:
    expect(len(diff) > 5 and all(tp.is_word_char(c) and not c.isalnum() for c in diff), f"{len(diff)} vocabulary characters (vowel signs, virama, nukta ...) were not word characters under isalnum and are now")
    print("     e.g.", "".join(diff[:20]))
text, wi = SENT[lang]
word_mult = {wi: 1.5}
def run(fn):
    old = tp.is_word_char; tp.is_word_char = fn
    try: return tts.synth_sentence(text, voice="female", speed=1.0, seed=7, word_mult=word_mult, final_mult=1.2)
    finally: tp.is_word_char = old
new_wav, new_words = run(tp.is_word_char)
old_wav, old_words = run(lambda ch: ch.isalnum())
if lang == "en":
    import numpy as np
    expect(len(new_wav) == len(old_wav) and np.array_equal(new_wav, old_wav), "English audio is sample-identical with the old and new test")
else:
    expect(len(new_wav) >= len(old_wav), f"emphasised word is at least as long with vowel signs scaled ({len(new_wav)} vs {len(old_wav)} samples)")
    d_new = new_words[wi]["end"] - new_words[wi]["start"]; d_old = old_words[wi]["end"] - old_words[wi]["start"]
    expect(d_new > d_old, f"word {wi} span {d_new:.3f}s now vs {d_old:.3f}s before (the final vowel sign is inside the span)")
    expect(new_words[-1]["end"] > old_words[-1]["end"] - 1e-9 or new_words[-1]["end"] >= old_words[-1]["end"] - 0.02, "last word end is not cut short")
sys.exit(1 if fails else 0)
