# Is the local voice engine usable on this host? Imports the Python dependencies, looks for the model weights, and prints one JSON object.
# Exit code 0 only when everything needed is present. Nothing is synthesised here.
#
#   python -I check.py                       legacy check (English model, files only): same JSON keys as before
#   python -I check.py --language hi-IN      also verifies the model folder against models.json (language, voices, sha256 of the pinned files),
#                                            reports the licence and the credit lines it requires, and FAILS when the model is not marked commercial:true
#   options: --model-dir DIR (else VOICE_MODEL_DIR, else models/<registry dir>)   --no-hash (skip the sha256 check)
import argparse, hashlib, json, os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument("--language", default=None, help="en-IN, hi-IN, gu-IN (also en, hi, gu, english, hindi, gujarati)")
ap.add_argument("--model-dir", default=None)
ap.add_argument("--no-hash", action="store_true")
args = ap.parse_args()

out = {"ok": False, "problems": [], "python": sys.version.split()[0]}
for mod in ("numpy", "onnxruntime", "parselmouth"):
    try:
        m = __import__(mod)
        out[mod] = getattr(m, "__version__", "?")
    except Exception as e:  # noqa: BLE001
        out[mod] = None
        out["problems"].append(f"Python package '{'praat-parselmouth' if mod == 'parselmouth' else mod}' is not installed ({type(e).__name__}).")

entry = None
if args.language is not None:
    aliases = {"en": "en-IN", "english": "en-IN", "hi": "hi-IN", "hindi": "hi-IN", "gu": "gu-IN", "gujarati": "gu-IN"}
    code = args.language.strip().replace("_", "-")
    code = aliases.get(code.lower(), None) or next((m for m in ("en-IN", "hi-IN", "gu-IN") if m.lower() == code.lower()), code)
    try:
        registry = json.loads((HERE / "models.json").read_text(encoding="utf-8"))
        entry = next((m for m in registry["models"] if m["language"] == code), None)
    except Exception as e:  # noqa: BLE001
        registry = None
        out["problems"].append(f"models.json could not be read ({type(e).__name__}).")
    out["language"] = code
    if registry is not None and entry is None:
        out["problems"].append(f"No model is registered for language '{code}' in models.json (registered: {', '.join(m['language'] for m in registry['models'])}).")

default_dir = HERE / "models" / (entry["dir"] if entry else "indic-tiny-tts-english")
model = Path(args.model_dir or os.environ.get("VOICE_MODEL_DIR") or default_dir)
need = ["config.json", "onnx/text_encoder.onnx", "onnx/flow_decoder.onnx", "onnx/vocoder.onnx", "indic_tiny_tts/export/onnx_infer.py"]
missing = [n for n in need if not (model / n).is_file()]
out["model_dir"] = str(model)
out["model_files_ok"] = not missing
cfg = None
if missing:
    out["problems"].append("Voice model weights are missing in " + str(model) + ": " + ", ".join(missing) + ".")
else:
    try:
        cfg = json.loads((model / "config.json").read_text(encoding="utf-8"))
        out["voices"] = sorted((cfg.get("voices") or {}).keys())
        if not {"female", "male"} <= set(out["voices"]):
            out["problems"].append("The voice model does not have both a female and a male voice.")
    except Exception:  # noqa: BLE001
        out["problems"].append("The voice model config could not be read.")

if entry is not None:
    out["model_id"] = entry["id"]
    out["commercial"] = bool(entry.get("commercial"))
    out["legal_review"] = entry.get("legalReview")
    out["license"] = {"weights": entry["licence"]["weights"], "code": entry["licence"]["code"], "vocoder": entry["vocoder"]["licence"],
                      "training_data": entry["trainingData"]["licence"], "share_alike_components": entry.get("shareAlikeComponents", []),
                      "gpl_components": entry.get("gplComponents", []), "basis": entry.get("commercialBasis")}
    out["attribution"] = {"required": bool(entry["attribution"]["required"]), "lines": entry["attribution"]["lines"]}
    out["notes"] = entry.get("notes", [])
    out["open_legal_items"] = entry.get("openLegalItems", [])
    if not entry.get("commercial"):
        out["problems"].append(f"Model {entry['id']} is not marked commercially permitted in models.json; it must not be used for the product.")
    if cfg is not None:
        if cfg.get("language") != entry["baseLanguage"]:
            out["problems"].append(f"The model folder is for language '{cfg.get('language')}', but {entry['language']} was asked for (models.json expects '{entry['baseLanguage']}').")
        if entry["voices"] and not set(entry["voices"]) <= set(out.get("voices", [])):
            out["problems"].append(f"The model folder lacks the voices models.json lists ({', '.join(entry['voices'])}).")
    if not missing and not args.no_hash:
        bad = []
        for rel, want in entry["pinnedRevision"]["sha256"].items():
            p = model / rel
            if not p.is_file():
                bad.append(f"{rel} (missing)")
                continue
            h = hashlib.sha256()
            with p.open("rb") as fh:
                for block in iter(lambda: fh.read(1 << 20), b""):
                    h.update(block)
            if h.hexdigest() != want:
                bad.append(rel)
        out["hash_check"] = "ok" if not bad else "failed"
        if bad:
            out["problems"].append("These files differ from the pinned revision in models.json: " + ", ".join(bad) + ".")
    elif args.no_hash:
        out["hash_check"] = "skipped"
    lic = model / "LICENSE.md"
    if lic.is_file():
        text = lic.read_text(encoding="utf-8", errors="replace")
        if "CC-BY-4.0" not in text:
            out["problems"].append("LICENSE.md in the model folder does not mention CC-BY-4.0 as the models.json entry says.")
        if "GPL" in text.replace("No GPL component", ""):
            out["problems"].append("LICENSE.md mentions a GPL component; review it before use.")
    else:
        out["problems"].append("LICENSE.md is missing from the model folder: the credit lines and licence cannot be verified.")

out["ok"] = not out["problems"]
print(json.dumps(out))
sys.exit(0 if out["ok"] else 1)
