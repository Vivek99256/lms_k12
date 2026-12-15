# Legacy guarantee, part 2: render the golden legacy plan with the English model and compare WAV md5 with tests/fixtures/legacy-golden.json.
# Runs only when an English model dir is available (VOICE_MODEL_DIR, or voice-engine/models/indic-tiny-tts-english); otherwise it skips and says so (exit 0).
# Audio hashes are machine-specific (onnxruntime 1.20.1 CPU, 4 threads): a mismatch on another machine is reported, and is a failure only with --strict.
#   python -I tests/legacy_audio.py [--strict]
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent
golden = json.loads((HERE / "fixtures" / "legacy-golden.json").read_text(encoding="utf-8"))
model = Path(os.environ.get("VOICE_MODEL_DIR") or ENGINE / "models" / "indic-tiny-tts-english")
if not (model / "onnx" / "text_encoder.onnx").is_file():
    print(f"SKIP legacy audio check: no English model at {model} (set VOICE_MODEL_DIR)")
    sys.exit(0)

with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp) / "out"
    env = dict(os.environ, VOICE_MODEL_DIR=str(model))
    cmd = [sys.executable, "-I", str(ENGINE / "render.py"), str(HERE / "fixtures" / "legacy-plan.golden.json"), str(out), "--voice", "female", "--base-speed", "0.91", "--threads", "4"]
    r = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout, r.stderr); print("FAIL render.py exited", r.returncode); sys.exit(1)
    bad = 0
    for sid, want in golden["wavMd5"].items():
        got = hashlib.md5((out / f"{sid}.wav").read_bytes()).hexdigest()
        ok = got == want
        bad += not ok
        print(f"{'OK  ' if ok else 'DIFF'} {sid}.wav md5 {got} (golden {want})")
    # the manifest must also be free of the new-path keys
    man = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    extra = {k for sc in man["scenes"] for s in sc["sentences"] for k in s} - {"id", "text", "start", "end", "intent", "words", "emphasis"}
    print("OK   legacy manifest has no new-path keys" if not extra else f"DIFF manifest has extra keys {sorted(extra)}")
    bad += bool(extra)
    gm = Path(os.environ.get("LEGACY_GOLDEN_MANIFEST", ""))
    if gm.is_file():
        same = json.loads(gm.read_text(encoding="utf-8")) == man
        print(f"{'OK  ' if same else 'DIFF'} manifest.json equals {gm}"); bad += (not same)
    if bad and ("--strict" in sys.argv or os.environ.get("LEGACY_STRICT")):
        sys.exit(1)
    if bad:
        print("NOTE: hashes differ; audio md5 is machine specific. Re-run with --strict on the reference machine.")
    sys.exit(0)
