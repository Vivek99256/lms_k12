# Objective checks of rendered narration against the audio itself (supporting evidence only: naturalness is judged by listening).
#   python -I verify.py out_dir      (the directory render.py wrote: manifest.json + <scene>.wav)
# Prints one JSON object: per scene and overall:
#   sync      do the manifest's sentence starts/ends coincide with real speech energy (silence just before a start / after an end, speech inside)?
#   pace      words per minute of the speech itself and including pauses
#   level     peak and RMS in dBFS, clipped samples
#   pitch     median F0 and its range in semitones per voice; the final movement of every question (should rise)
import sys, json, wave
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "engine"))
from tiny_prosody import f0_stats, final_slope_st  # noqa: E402

out = Path(sys.argv[1])
man = json.loads((out / "manifest.json").read_text())
F0 = {"female": (100, 400), "male": (70, 300)}[man["voice"]]


def rd(p):
    with wave.open(str(p), "rb") as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768.0, w.getframerate()


def env10(x, sr):
    win = int(0.01 * sr)
    return np.array([np.sqrt(np.mean(x[i:i + win] ** 2)) for i in range(0, len(x) - win, win)])


report = {"voice": man["voice"], "scenes": [], "overall": {}}
all_words = all_sec = all_speech = 0.0
sync_bad = sync_total = 0
for sc in man["scenes"]:
    x, sr = rd(out / sc["file"])
    env = env10(x, sr); thr = 0.06 * env.max()
    loud = env > thr
    bad = []
    for s in sc["sentences"]:
        a, b = int(s["start"] * 100), int(s["end"] * 100)
        inside = loud[a + 2:max(a + 3, b - 2)].mean() if b - a > 6 else 1.0
        before = loud[max(0, a - 8):max(0, a - 2)].mean() if a > 8 else 0.0   # 80..20 ms before the start: should be (nearly) silent
        after = loud[b + 2:b + 8].mean() if b + 8 < len(loud) else 0.0         # 20..80 ms after the end
        sync_total += 1
        if inside < 0.5 or before > 0.5 or after > 0.5:
            sync_bad += 1; bad.append({"id": s["id"], "inside": round(float(inside), 2), "before": round(float(before), 2), "after": round(float(after), 2)})
    t, f = f0_stats(x, sr, *F0)
    med = float(np.median(f)) if len(f) else 0.0
    rng = float(np.percentile(12 * np.log2(f / med), 95) - np.percentile(12 * np.log2(f / med), 5)) if len(f) else 0.0
    rises = []
    for s in sc["sentences"]:
        if s["text"].rstrip().endswith("?") and s["words"]:
            lw = s["words"][-1]
            net, _ = final_slope_st(t, f, lw["start"], lw["end"])
            rises.append({"id": s["id"], "final_word_movement_st": None if net is None else round(net, 2)})
    words = sum(len(s["text"].split()) for s in sc["sentences"])
    speech = sum(s["end"] - s["start"] for s in sc["sentences"])
    all_words += words; all_sec += sc["seconds"]; all_speech += speech
    report["scenes"].append({
        "id": sc["id"], "seconds": sc["seconds"], "sentences": len(sc["sentences"]), "sync_failures": bad,
        "wpm_speech": round(words / speech * 60), "wpm_with_pauses": round(words / sc["seconds"] * 60),
        "peak_dbfs": round(float(20 * np.log10(np.abs(x).max() + 1e-9)), 1), "rms_dbfs": round(float(20 * np.log10(np.sqrt(np.mean(x[np.abs(x) > 0.01] ** 2)))), 1),
        "clipped_samples": int((np.abs(x) > 0.995).sum()), "median_f0_hz": round(med), "f0_range_st_5_95": round(rng, 1), "questions": rises,
    })
report["overall"] = {"seconds": round(all_sec, 1), "wpm_speech": round(all_words / all_speech * 60), "wpm_with_pauses": round(all_words / all_sec * 60), "sentences_checked": sync_total, "sync_failures": sync_bad}
print(json.dumps(report, indent=1))
