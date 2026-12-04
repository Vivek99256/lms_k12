# Is the local voice engine usable on this host? Imports the Python dependencies, looks for the model weights, and prints one JSON object.
# Exit code 0 only when everything needed is present. Nothing is synthesised here.
import json, os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
out = {"ok": False, "problems": [], "python": sys.version.split()[0]}
for mod in ("numpy", "onnxruntime", "parselmouth"):
    try:
        m = __import__(mod)
        out[mod] = getattr(m, "__version__", "?")
    except Exception as e:  # noqa: BLE001
        out[mod] = None
        out["problems"].append(f"Python package '{'praat-parselmouth' if mod == 'parselmouth' else mod}' is not installed ({type(e).__name__}).")

model = Path(os.environ.get("VOICE_MODEL_DIR") or HERE / "models" / "indic-tiny-tts-english")
need = ["config.json", "onnx/text_encoder.onnx", "onnx/flow_decoder.onnx", "onnx/vocoder.onnx", "indic_tiny_tts/export/onnx_infer.py"]
missing = [n for n in need if not (model / n).is_file()]
out["model_dir"] = str(model)
out["model_files_ok"] = not missing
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

out["ok"] = not out["problems"]
print(json.dumps(out))
sys.exit(0 if out["ok"] else 1)
