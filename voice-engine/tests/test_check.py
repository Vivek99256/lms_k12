# check.py against models.json: legacy output, per-language verification, licence/attribution report, and the failure cases.
#   python -I tests/test_check.py [--models-root DIR]      (model folders: indic-tiny-tts-{english,hindi,gujarati}; skips what is missing)
import argparse, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent
ap = argparse.ArgumentParser()
ap.add_argument("--models-root", default=os.environ.get("VOICE_MODELS_ROOT") or str(ENGINE / "models"))
args = ap.parse_args()
DIRS = {"en-IN": "indic-tiny-tts-english", "hi-IN": "indic-tiny-tts-hindi", "gu-IN": "indic-tiny-tts-gujarati"}
fails, ran = [], 0


def run(check_py, *a, model=None):
    env = {k: v for k, v in os.environ.items() if k != "VOICE_MODEL_DIR"}
    if model: env["VOICE_MODEL_DIR"] = str(model)
    r = subprocess.run([sys.executable, "-I", str(check_py), *a], capture_output=True, text=True, encoding="utf-8", env=env)
    return r.returncode, json.loads(r.stdout)


def expect(cond, msg):
    global ran
    ran += 1
    if not cond: fails.append(msg)
    print(("ok   " if cond else "FAIL ") + msg)


reg = json.loads((ENGINE / "models.json").read_text(encoding="utf-8"))
expect({m["language"] for m in reg["models"]} == {"en-IN", "hi-IN", "gu-IN"}, "models.json registers en-IN, hi-IN, gu-IN")
for m in reg["models"]:
    expect(m["commercial"] is True and m["licence"]["weights"] == "CC-BY-4.0" and m["attribution"]["required"] and len(m["attribution"]["lines"]) >= 3, f"{m['language']}: entry has licence, commercial flag and credit lines")
    expect(any("consent" in n.lower() for n in m["notes"]), f"{m['language']}: speaker-consent status is recorded")
    expect(set(m["pinnedRevision"]["sha256"]) >= {"config.json", "LICENSE.md", "onnx/text_encoder.onnx", "onnx/flow_decoder.onnx", "onnx/vocoder.onnx"}, f"{m['language']}: files are pinned by sha256")

# unknown language and missing model folder fail cleanly (no model needed)
code, out = run(ENGINE / "check.py", "--language", "fr-FR", model=Path(tempfile.gettempdir()) / "no-such-model")
expect(code == 1 and not out["ok"] and any("No model is registered" in p for p in out["problems"]), "unknown language fails with a clear message")
code, out = run(ENGINE / "check.py", "--language", "hi-IN", model=Path(tempfile.gettempdir()) / "no-such-model")
expect(code == 1 and out["model_files_ok"] is False and out["commercial"] is True, "missing model folder fails, registry info still reported")

for lang, d in DIRS.items():
    model = Path(args.models_root) / d
    if not (model / "onnx" / "text_encoder.onnx").is_file():
        print(f"SKIP {lang}: no model at {model}")
        continue
    code, out = run(ENGINE / "check.py", "--language", lang, model=model)
    expect(code == 0 and out["ok"], f"{lang}: real model folder passes ({out['problems']})")
    expect(out.get("hash_check") == "ok", f"{lang}: sha256 of the pinned files matches")
    expect(out["license"]["weights"] == "CC-BY-4.0" and out["attribution"]["required"] and any("huggingface.co/sulabhkatiyar" in l for l in out["attribution"]["lines"]), f"{lang}: licence and credit lines are reported")
    # alias spellings
    code2, out2 = run(ENGINE / "check.py", "--language", {"en-IN": "english", "hi-IN": "Hindi", "gu-IN": "gu"}[lang], model=model)
    expect(code2 == 0 and out2["language"] == lang, f"{lang}: language aliases are accepted")
    # wrong folder for the language
    other = next((Path(args.models_root) / x for k, x in DIRS.items() if k != lang and (Path(args.models_root) / x / "onnx").is_dir()), None)
    if other:
        code3, out3 = run(ENGINE / "check.py", "--language", lang, model=other)
        expect(code3 == 1 and any("is for language" in p for p in out3["problems"]), f"{lang}: a folder of another language is rejected")

    with tempfile.TemporaryDirectory() as tmp:
        # a copy of check.py + models.json that marks this model as not commercial, and one with a tampered pin
        t = Path(tmp)
        shutil.copy(ENGINE / "check.py", t / "check.py")
        bad = json.loads((ENGINE / "models.json").read_text(encoding="utf-8"))
        for m in bad["models"]:
            if m["language"] == lang: m["commercial"] = False
        (t / "models.json").write_text(json.dumps(bad), encoding="utf-8")
        code4, out4 = run(t / "check.py", "--language", lang, model=model)
        expect(code4 == 1 and any("not marked commercially permitted" in p for p in out4["problems"]), f"{lang}: a model not marked commercial fails")
        bad2 = json.loads((ENGINE / "models.json").read_text(encoding="utf-8"))
        for m in bad2["models"]:
            if m["language"] == lang: m["pinnedRevision"]["sha256"]["onnx/vocoder.onnx"] = "0" * 64
        (t / "models.json").write_text(json.dumps(bad2), encoding="utf-8")
        code5, out5 = run(t / "check.py", "--language", lang, model=model)
        expect(code5 == 1 and any("differ from the pinned revision" in p for p in out5["problems"]), f"{lang}: a tampered pin is detected")

# legacy: no --language keeps the old keys and the English default
en_model = Path(args.models_root) / DIRS["en-IN"]
if (en_model / "onnx" / "text_encoder.onnx").is_file():
    code, out = run(ENGINE / "check.py", model=en_model)
    expect(code == 0 and list(out)[:3] == ["ok", "problems", "python"] and "language" not in out and "model_id" not in out, "legacy check (no --language) keeps its original keys")

print(f"\n{ran - len(fails)}/{ran} checks passed")
sys.exit(1 if fails else 0)
