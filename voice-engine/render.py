# Local narration renderer: the analysed plan (analyze.mjs) -> one WAV per scene plus the exact sentence and word times of that WAV.
# Free and local: Indic Tiny TTS (Indian English female / male, ONNX on CPU) for the voice, Praat (PSOLA) for pitch and intonation,
# numpy for loudness. No network, no key, no quota.
#
#   python -I render.py plan.json out_dir --voice female|male --base-speed 0.935 [--scenes s1,s3] [--lead-ms 200] [--tail-ms 700] [--threads 4]
#
# Per sentence (from the plan): speed, emphasised words (longer + a pitch accent + a little louder), a real rising ending for questions,
# overall pitch level and range, gain, and pauses at commas and between sentences. Delivery limits are conservative (profiles.json).
import os, sys, json, re, argparse, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "engine"))
from tiny_prosody import ProsodyTiny, MODEL, f0_stats, pitch_edit, gain_envelope, final_slope_st  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("plan"); ap.add_argument("out_dir")
ap.add_argument("--voice", default="female", choices=["female", "male"])
ap.add_argument("--base-speed", type=float, default=0.91)
ap.add_argument("--scenes", default="")
ap.add_argument("--lead-ms", type=int, default=200)
ap.add_argument("--tail-ms", type=int, default=700)
ap.add_argument("--threads", type=int, default=4)
ap.add_argument("--neutral", action="store_true", help="no delivery edits (uniform pace), for comparison")
args = ap.parse_args()

profiles = json.loads((HERE / "profiles.json").read_text(encoding="utf-8"))
EM = profiles["emphasis"]
plan = json.loads(Path(args.plan).read_text(encoding="utf-8"))["sentences"]
wanted = [s for s in args.scenes.split(",") if s]
out_dir = Path(args.out_dir); out_dir.mkdir(parents=True, exist_ok=True)

tts = ProsodyTiny(MODEL, threads=args.threads)
SR = tts.sample_rate
F0 = {"female": (100, 400), "male": (70, 300)}[args.voice]
clean = lambda t: re.sub(r"[^a-z0-9'-]", "", t.lower().replace("’", "'"))


def natural_gap(wav, t_end):
    """Silence (s) the model already left after t_end (energy below 3% of the sentence peak, looking up to 0.5 s ahead)."""
    pk = float(np.max(np.abs(wav))) + 1e-9
    a = int(t_end * SR); n = 0
    for i in range(a, min(len(wav), a + int(0.5 * SR)), int(0.01 * SR)):
        if np.sqrt(np.mean(wav[i:i + int(0.01 * SR)] ** 2)) < 0.03 * pk: n += 1
        else: break
    return n * 0.01


def level(wav, target=0.16):
    v = wav[np.abs(wav) > 0.01]
    scaled = wav * (target / max(float(np.sqrt(np.mean(v ** 2))) if len(v) else 1e-6, 1e-6))
    return np.tanh(scaled * 0.95) if float(np.max(np.abs(scaled))) > 0.95 else scaled


def map_words(tokens, norm_words):
    """original token index -> normalised word index (direct when counts match, else the nearest cleaned match)."""
    ct, cn = [clean(t) for t in tokens], [clean(w) for w in norm_words]
    if len(ct) == len(cn): return {i: i for i in range(len(ct))}
    m = {}
    for i, c in enumerate(ct):
        cand = [j for j, x in enumerate(cn) if x == c]
        if cand: m[i] = min(cand, key=lambda j: abs(j - i))
    return m


def render_sentence(s):
    expressive = not args.neutral
    norm_words = tts.normalize(s["text"]).split(" ")
    wmap = map_words(s["tokens"], norm_words)
    word_mult, applied = {}, []
    if expressive:
        for e in s["emphasis"]:
            j = wmap.get(e["wordIndex"])
            if j is None: continue
            word_mult[j] = 1.0 + (EM["durationScaleMax"] - 1.0) * e["strength"]
            applied.append({"word": e["word"], "normIndex": j, "strength": e["strength"]})
    speed = args.base_speed * (s["rate"] if expressive else 1.0)
    wav, words = tts.synth_sentence(s["text"], voice=args.voice, speed=speed, seed=7, word_mult=word_mult, final_mult=(s["finalLengthen"] if expressive else 1.0))
    wav = level(wav)
    if expressive:
        peaks = [{"start": words[a["normIndex"]]["start"], "end": words[a["normIndex"]]["end"], "st": EM["accentStMax"] * a["strength"]} for a in applied]
        points = None
        # a question really rises at the end (the model never does by itself)
        if s["finalRiseSt"] > 0 and words:
            lw = words[-1]; t, f = f0_stats(wav, SR, *F0)
            natural, span = final_slope_st(t, f, lw["start"], lw["end"])
            if os.environ.get("VOICE_DEBUG"): print("  rise", s["id"], "natural", natural, "span", span, "last word", lw, file=sys.stderr)
            if natural is not None:
                add = float(np.clip((s["finalRiseSt"] - natural) / 0.67, 0, 8.0))
                t0, t1 = span
                points = [(max(t0 - 0.02, 0.0), 0.0), (t0, 0.0), (t1, add), (len(wav) / SR, add)]
        wav0 = wav
        edit = lambda pts: pitch_edit(wav0, SR, *F0, offset_st=s["pitchOffsetSt"], range_scale=s["rangeScale"], points=pts, peaks=peaks)
        wav = edit(points)
        if points is not None and words:  # closed loop: measure, then top the rise up until the sentence really ends as planned
            lw = words[-1]; target = s["finalRiseSt"]; add = points[2][1]
            for _ in range(3):
                t2, f2 = f0_stats(wav, SR, *F0)
                net, _span = final_slope_st(t2, f2, lw["start"], lw["end"])
                if os.environ.get("VOICE_DEBUG"): print("   loop net", net, "add", add, file=sys.stderr)
                if net is None or net >= target - 0.3 or add >= 10.0: break
                add = min(add + (target - net) / 0.7, 10.0)
                points = [(points[0][0], 0.0), (points[1][0], 0.0), (points[2][0], add), (points[3][0], add)]
                wav = edit(points)
        segs = [{"start": words[a["normIndex"]]["start"], "end": words[a["normIndex"]]["end"], "db": EM["gainDbMax"] * a["strength"]} for a in applied]
        wav = gain_envelope(wav, SR, s["gainDb"], segs)
    # pauses at phrase boundaries inside the sentence (the model's own gap is subtracted)
    cuts = []
    if expressive:
        for ph in s["phrases"]:
            if ph["pauseAfterMs"] > 0:
                j = wmap.get(ph["endWord"])
                if j is not None and j < len(words) - 1:
                    cuts.append((words[j]["end"], ph["pauseAfterMs"] / 1000.0))
    pieces, last = [], 0
    sh_words = [dict(w) for w in words]
    for t_cut, want in sorted(cuts):
        extra = max(0.0, want - natural_gap(wav, t_cut))
        if extra < 0.03: continue
        c = int(t_cut * SR)
        pieces.append(wav[last:c]); pieces.append(np.zeros(int(extra * SR), np.float32)); last = c
        for w in sh_words:
            if w["start"] >= t_cut - 1e-6: w["start"] += extra; w["end"] += extra
            elif w["end"] > t_cut: w["end"] += extra
    pieces.append(wav[last:])
    wav = np.clip(np.concatenate(pieces), -0.97, 0.97).astype(np.float32)
    return wav, sh_words, applied


def speech_span(wav, words):
    """Where the speech really starts and ends inside a sentence's audio: first/last word when the engine gives them, else audible energy."""
    if words:
        return max(0.0, words[0]["start"]), min(len(wav) / SR, words[-1]["end"])
    win = int(0.01 * SR); pk = float(np.max(np.abs(wav))) + 1e-9
    a = 0
    while a < len(wav) - win and np.sqrt(np.mean(wav[a:a + win] ** 2)) < 0.06 * pk: a += win
    b = len(wav) - win
    while b > a and np.sqrt(np.mean(wav[b:b + win] ** 2)) < 0.06 * pk: b -= win
    return a / SR, (b + win) / SR


def save_wav(wav, path):
    import wave
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(wav, -1, 1) * 32767).astype("<i2").tobytes())


scene_ids = []
for s in plan:
    if s["sceneId"] not in scene_ids: scene_ids.append(s["sceneId"])
if wanted: scene_ids = [i for i in scene_ids if i in wanted]

t0 = time.time()
manifest = []
for sid in scene_ids:
    sentences = [s for s in plan if s["sceneId"] == sid]
    parts = [np.zeros(int(args.lead_ms / 1000 * SR), np.float32)]
    cursor = args.lead_ms / 1000.0
    timed = []
    for i, s in enumerate(sentences):
        wav, words, applied = render_sentence(s)
        a, b = speech_span(wav, words)
        timed.append({"id": s["id"], "text": s["text"], "start": round(cursor + a, 3), "end": round(cursor + b, 3), "intent": s["intent"],
                      "words": [{"word": w["word"], "start": round(cursor + w["start"], 3), "end": round(cursor + w["end"], 3)} for w in words],
                      "emphasis": [x["word"] for x in applied]})
        parts.append(wav); cursor += len(wav) / SR
        if i < len(sentences) - 1:  # between sentences: the plan's pause (or a thinking pause); the last sentence gets the scene tail instead
            gap = max(s["pauseAfterMs"], s["thinkMs"]) / 1000.0
            parts.append(np.zeros(int(gap * SR), np.float32)); cursor += gap
    parts.append(np.zeros(int(args.tail_ms / 1000 * SR), np.float32)); cursor += args.tail_ms / 1000.0
    audio = np.concatenate(parts)
    save_wav(audio, out_dir / f"{sid}.wav")
    manifest.append({"id": sid, "file": f"{sid}.wav", "seconds": round(len(audio) / SR, 3), "sentences": timed})
    print(f"scene {sid}: {len(sentences)} sentences, {len(audio) / SR:.1f}s", flush=True)

(out_dir / "manifest.json").write_text(json.dumps({"voice": args.voice, "sampleRate": SR, "baseSpeed": args.base_speed, "neutral": args.neutral, "scenes": manifest}, indent=1))
print(f"done {args.voice}: {len(manifest)} scenes in {time.time() - t0:.1f}s", flush=True)
