# Integration test for the new render path with the REAL models: token mapping exactness, timing sanity, cue times, and the manifest contract.
# Runs per language only when that model folder exists; otherwise it says so and skips that language. Exit 1 on any failure.
#
#   python -I tests/render_mapping_test.py [--models-root DIR] [--math real|fake] [--lang en-IN,hi-IN,gu-IN] [--keep DIR]
# Model folders are looked up as <models-root>/indic-tiny-tts-{english,hindi,gujarati}; VOICE_MODELS_ROOT is the default root.
# The plan is built by tests/make_plan.mjs from tests/fixtures/mapping-lines.json (maths through the real module, or the test double with --math fake).
import argparse, json, os, subprocess, sys, tempfile, wave
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent
ap = argparse.ArgumentParser()
ap.add_argument("--models-root", default=os.environ.get("VOICE_MODELS_ROOT") or str(ENGINE / "models"))
ap.add_argument("--math", default="real", choices=["real", "fake"])
ap.add_argument("--lang", default="en-IN,hi-IN,gu-IN")
ap.add_argument("--keep", default=None, help="keep plans, manifests and wavs here")
ap.add_argument("--voices", default="female,male")
args = ap.parse_args()

DIRS = {"en-IN": "indic-tiny-tts-english", "hi-IN": "indic-tiny-tts-hindi", "gu-IN": "indic-tiny-tts-gujarati"}
fails, summary = [], []


def check(cond, msg):
    if not cond:
        fails.append(msg)
    return cond


def wav_seconds(p):
    with wave.open(str(p), "rb") as w:
        return w.getnframes() / w.getframerate()


CASES = [("mapping-lines.json", args.math, "exact")]
for lang, (lines_file, math_mode, expect) in [(l, c) for c in CASES for l in args.lang.split(",") if l] + [("en-IN", ("approx-lines.json", "off", "approx"))]:
    model = Path(args.models_root) / DIRS[lang]
    if not (model / "onnx" / "text_encoder.onnx").is_file():
        print(f"SKIP {lang}: no model at {model}")
        continue
    work = Path(args.keep) / (lang + ("" if expect == "exact" else "-approx")) if args.keep else Path(tempfile.mkdtemp(prefix=f"map-{lang}-"))
    work.mkdir(parents=True, exist_ok=True)
    plan_file = work / "plan.json"
    r = subprocess.run(["node", str(HERE / "make_plan.mjs"), lang, math_mode, str(HERE / "fixtures" / lines_file), str(plan_file)], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        print(r.stdout, r.stderr)
        fails.append(f"{lang}: make_plan failed")
        continue
    plan = json.loads(plan_file.read_text(encoding="utf-8"))
    for voice in [v for v in args.voices.split(",") if v][: (1 if expect == "approx" else 9)]:
        out = work / voice
        env = dict(os.environ, VOICE_MODEL_DIR=str(model))
        cmd = [sys.executable, "-I", str(ENGINE / "render.py"), str(plan_file), str(out), "--voice", voice, "--base-speed", "0.91" if voice == "female" else "0.835", "--threads", "4"]
        r = subprocess.run(cmd, env=env, capture_output=True, text=True, encoding="utf-8")
        if r.returncode != 0:
            print(r.stdout, r.stderr)
            fails.append(f"{lang}/{voice}: render.py failed")
            continue
        man = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
        n = exact = approx = tok_total = silent_tokens = 0
        approx_ids = []
        for sc in man["scenes"]:
            total = wav_seconds(out / sc["file"])
            check(abs(total - sc["seconds"]) < 0.01, f"{lang}/{voice}/{sc['id']}: manifest seconds {sc['seconds']} vs wav {total:.3f}")
            for s in sc["sentences"]:
                n += 1
                tag = f"{lang}/{voice}/{s['id']}"
                for k in ("spoken", "lang", "mapping", "tokens", "cues", "words"):
                    check(k in s, f"{tag}: manifest missing {k}")
                check(s["lang"] == lang, f"{tag}: lang {s['lang']}")
                if s["mapping"] == "exact": exact += 1
                else: approx += 1; approx_ids.append(s["id"])
                toks, words = s["tokens"], s["words"]
                check(len(toks) == len(s["text"].split()), f"{tag}: token count {len(toks)} vs display tokens {len(s['text'].split())}")
                # tokens: indices, text, monotonic times, inside the audio, w0..w1 contiguous and inside the word list
                prev_end, prev_w1, prev_start = 0.0, 0, 0.0
                for i, t in enumerate(toks):
                    tok_total += 1
                    check(t["i"] == i, f"{tag}: token {i} index")
                    check(0 <= t["start"] <= t["end"] <= total + 1e-6, f"{tag}: token {i} times {t['start']}..{t['end']} outside 0..{total}")
                    check(t["start"] >= prev_start - 1e-6, f"{tag}: token {i} start {t['start']} before previous start {prev_start}")
                    check(0 <= t["w0"] <= t["w1"] <= len(words), f"{tag}: token {i} w0..w1 {t['w0']}..{t['w1']} vs {len(words)} words")
                    check(t["w0"] >= prev_w1 or t["w0"] == t["w1"], f"{tag}: token {i} word range overlaps the previous one")
                    if t["w1"] > t["w0"]:
                        check(abs(t["start"] - words[t["w0"]]["start"]) < 1e-6 and abs(t["end"] - words[t["w1"] - 1]["end"]) < 1e-6, f"{tag}: token {i} times do not match its words")
                        prev_w1 = t["w1"]
                    else:
                        silent_tokens += 1
                        check(abs(t["start"] - t["end"]) < 1e-6, f"{tag}: silent token {i} has a duration")
                    prev_start = t["start"]
                if s["mapping"] == "exact":
                    check(toks[-1]["w1"] == len(words) or all(x["w1"] == x["w0"] for x in toks[-1:]), f"{tag}: exact map does not reach the last word")
                for a, b in zip(words, words[1:]):
                    check(a["start"] <= a["end"] + 1e-6 and b["start"] >= a["start"] - 1e-6, f"{tag}: word times not monotonic")
                for w in words:
                    check(0 <= w["start"] <= w["end"] <= total + 1e-6, f"{tag}: word {w['word']} outside the audio")
                check(s["start"] <= s["end"] <= total + 1e-6, f"{tag}: sentence times")
        label = f"{lang}/{voice}" + ("" if expect == "exact" else " (approx cases)")
        if expect == "approx":
            check(approx == n, f"{label}: these sentences are chosen so per-token normalisation differs from the whole; got exact {exact}, approx {approx}")
        summary.append((label, n, exact, approx, tok_total, silent_tokens, approx_ids))
        print(f"{label}: {n} sentences, exact {exact}, approx {approx}, tokens {tok_total}, tokens without speech {silent_tokens}")
        if args.keep is None:
            pass

        # the English maths sentence of the brief must be an exact map
        if lang == "en-IN" and voice == "female" and expect == "exact":
            first = man["scenes"][0]["sentences"][0]
            check(first["mapping"] == "exact", "en-IN: 'Add -3/4 + 2/3 = -1/12 and see.' must map exactly")
            print("   spoken:", first["spoken"])
            print("   tokens:", [(t["text"], t["w0"], t["w1"]) for t in first["tokens"]])

print()
for label, n, exact, approx, tok, silent, ids in summary:
    print(f"{label:14} sentences {n:3}  exact {exact:3}  approx {approx:3}  {('approx ids: ' + ','.join(ids)) if ids else ''}")
if fails:
    print(f"\nFAILED ({len(fails)}):")
    for f in fails[:60]: print(" -", f)
    sys.exit(1)
print("\nOK: no mapping or timing failure" + ("" if summary else " (no model was available: nothing ran)"))
