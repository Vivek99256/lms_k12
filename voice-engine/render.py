# Local narration renderer: the analysed plan (analyze.mjs) -> one WAV per scene plus the exact sentence and word times of that WAV.
# Free and local: Indic Tiny TTS (Indian English female / male, ONNX on CPU) for the voice, Praat (PSOLA) for pitch and intonation,
# numpy for loudness. No network, no key, no quota.
#
#   python -I render.py plan.json out_dir --voice female|male --base-speed 0.935 [--scenes s1,s3] [--lead-ms 200] [--tail-ms 700] [--threads 4]
#
# Per sentence (from the plan): speed, emphasised words (longer + a pitch accent + a little louder), a real rising ending for questions,
# overall pitch level and range, gain, and pauses at commas and between sentences. Delivery limits are conservative (profiles.json).
#
# Two paths. LEGACY (plan sentences without a "spoken" field): unchanged behaviour and unchanged manifest.
# NEW (analyze.mjs with a feature flag or a non-English language): the sentence's "spoken" text is synthesised, every spoken token is normalised with the
# model's own normaliser to find its engine words, and the manifest gains spoken / lang / mapping / tokens / cues. One process serves one model:
# set VOICE_MODEL_DIR to the English, Hindi or Gujarati model folder that matches the plan's language.
import os, sys, json, re, argparse, time, unicodedata, warnings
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
# new path: the plan's language must be the loaded model's language (one model per process)
_plan_langs = {s["lang"] for s in plan if s.get("lang")}
if _plan_langs and any(l.split("-")[0].lower() != str(getattr(tts, "lang", "")).lower() for l in _plan_langs):
    sys.exit(f"render.py: the plan is for {sorted(_plan_langs)} but the model in {MODEL} is language '{getattr(tts, 'lang', '?')}'. Set VOICE_MODEL_DIR to the matching model folder.")
SR = tts.sample_rate
F0 = {"female": (100, 400), "male": (70, 300)}[args.voice]
clean = lambda t: re.sub(r"[^a-z0-9'-]", "", t.lower().replace("’", "'"))


def clean_u(t):
    """Unicode-aware token key for the new path: letters, marks (vowel signs) and numbers of any script plus ' and -, lower-cased (Latin only changes)."""
    t = unicodedata.normalize("NFC", t).replace("’", "'")
    return "".join(ch for ch in t if unicodedata.category(ch)[0] in "LMN" or ch in "'-").lower()


def norm_quiet(text):
    """tts.normalize without its script/vocabulary warnings (a single spoken token can look romanised or foreign on its own)."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return tts.normalize(text)


def token_ranges(spoken_tokens, whole_norm):
    """Which engine words each spoken token produces.
    Each token is normalised on its own with the model's normaliser; if the normalised pieces joined by spaces equal the normalisation of the whole
    spoken sentence the map is 'exact' and every token owns the words [a, b) of the sentence. Otherwise the old nearest-match heuristic is used ('approx').
    Returns (ranges, mapping) with ranges[k] = (a, b), b == a for a token that produces no speech."""
    nw = [w for w in whole_norm.split(" ") if w]
    pieces = [[w for w in norm_quiet(tok).split(" ") if w] for tok in spoken_tokens]
    if [w for p in pieces for w in p] == nw:
        out, n = [], 0
        for p in pieces:
            out.append((n, n + len(p))); n += len(p)
        return out, "exact"
    # approximate: match tokens to words by cleaned text (monotone only), then give each run of unmatched tokens the words left in its gap,
    # split by the tokens' character lengths, so a spoken "10:30 am" still highlights over "ten thirty ay em"
    m = map_words(spoken_tokens, nw, clean_u)
    fixed, last_j = {}, -1
    for i in range(len(spoken_tokens)):
        j = m.get(i)
        if j is not None and j > last_j:
            fixed[i] = j; last_j = j
    out = [None] * len(spoken_tokens)
    for i, j in fixed.items(): out[i] = (j, j + 1)
    i = 0
    while i < len(out):
        if out[i] is not None:
            i += 1; continue
        k = i
        while k < len(out) and out[k] is None: k += 1
        g0 = out[i - 1][1] if i > 0 else 0
        g1 = out[k][0] if k < len(out) else len(nw)
        lens = [max(len(spoken_tokens[x]), 1) for x in range(i, k)]
        total, acc, pos = float(sum(lens)), 0.0, g0
        for x, ln in zip(range(i, k), lens):
            acc += ln
            end = g0 + int(round((g1 - g0) * acc / total)) if g1 > g0 else g0
            out[x] = (pos, max(pos, min(end, g1))); pos = out[x][1]
        i = k
    return out, "approx"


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


def map_words(tokens, norm_words, key=clean):
    """original token index -> normalised word index (direct when counts match, else the nearest cleaned match)."""
    ct, cn = [key(t) for t in tokens], [key(w) for w in norm_words]
    if len(ct) == len(cn): return {i: i for i in range(len(ct))}
    m = {}
    for i, c in enumerate(ct):
        cand = [j for j, x in enumerate(cn) if x == c]
        if cand: m[i] = min(cand, key=lambda j: abs(j - i))
    return m


def render_sentence(s):
    expressive = not args.neutral
    new_path = "spoken" in s
    ranges, mapping = None, None
    if new_path:
        # new path: the SPOKEN text is what the model reads; plan tokens are spoken tokens
        spoken = s["spoken"]
        whole = norm_quiet(spoken)
        ranges, mapping = token_ranges(s["tokens"], whole)
        wmap = {k: a for k, (a, b) in enumerate(ranges) if b > a}
        wlast = {k: b - 1 for k, (a, b) in enumerate(ranges) if b > a}
    else:
        spoken = s["text"]
        norm_words = tts.normalize(s["text"]).split(" ")
        wmap = map_words(s["tokens"], norm_words)
        wlast = wmap
    word_mult, applied = {}, []
    if expressive:
        for e in s["emphasis"]:
            j = wmap.get(e["wordIndex"])
            if j is None: continue
            jl = wlast[e["wordIndex"]]
            for jj in range(j, jl + 1):  # a spoken token such as "25" may be several engine words: stress all of them
                word_mult[jj] = 1.0 + (EM["durationScaleMax"] - 1.0) * e["strength"]
            applied.append({"word": e["word"], "normIndex": j, "normEnd": jl, "strength": e["strength"]})
    speed = args.base_speed * (s["rate"] if expressive else 1.0)
    wav, words = tts.synth_sentence(spoken, voice=args.voice, speed=speed, seed=7, word_mult=word_mult, final_mult=(s["finalLengthen"] if expressive else 1.0), global_word_index=new_path)
    wav = level(wav)
    if expressive:
        peaks = [{"start": words[a["normIndex"]]["start"], "end": words[a.get("normEnd", a["normIndex"])]["end"], "st": EM["accentStMax"] * a["strength"]} for a in applied]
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
        segs = [{"start": words[a["normIndex"]]["start"], "end": words[a.get("normEnd", a["normIndex"])]["end"], "db": EM["gainDbMax"] * a["strength"]} for a in applied]
        wav = gain_envelope(wav, SR, s["gainDb"], segs)
    # pauses at phrase boundaries inside the sentence (the model's own gap is subtracted)
    cuts = []
    if expressive:
        for ph in s["phrases"]:
            if ph["pauseAfterMs"] > 0:
                j = wlast.get(ph["endWord"])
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
    return wav, sh_words, applied, (ranges, mapping)


def token_report(s, ranges, mapping, words, base):
    """Manifest entries for the new path: display tokens with the engine words they produce (w0..w1, end exclusive) and their times, and the cues.
    A token that produces no speech has w0 == w1 and start == end == the next spoken boundary."""
    n_words = len(words)
    # an engine can return fewer words than the normaliser predicted (a chunk without letters is dropped): clamp so indices stay valid
    ranges = [(min(a, n_words), min(b, n_words)) for a, b in ranges]
    n_sp = len(ranges)
    def boundary(w):  # time of the start of engine word w, or the end of the last word
        if n_words == 0: return base
        return words[w]["start"] if w < n_words else words[-1]["end"]
    toks = []
    for i, dt in enumerate(s["displayTokens"]):
        s0, s1 = dt["s0"], dt["s1"]
        w0 = ranges[s0][0] if s0 < n_sp else (ranges[-1][1] if n_sp else 0)
        w1 = ranges[s1 - 1][1] if s1 > s0 else w0
        if w1 > w0:
            start, end = words[w0]["start"], words[w1 - 1]["end"]
        else:
            start = end = boundary(w0)
        toks.append({"i": i, "text": dt["text"], "start": round(base + start, 3), "end": round(base + end, 3), "w0": w0, "w1": w1})
    cues = []
    for c in s.get("cues", []):
        ti = c["tokenIndex"]
        t = toks[ti]["start"] if 0 <= ti < len(toks) else (toks[-1]["end"] if toks else round(base, 3))
        cues.append({"id": c["id"], "tokenIndex": ti, "time": t})
    return toks, cues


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
        wav, words, applied, (ranges, mapping) = render_sentence(s)
        a, b = speech_span(wav, words)
        entry = {"id": s["id"], "text": s["text"], "start": round(cursor + a, 3), "end": round(cursor + b, 3), "intent": s["intent"],
                 "words": [{"word": w["word"], "start": round(cursor + w["start"], 3), "end": round(cursor + w["end"], 3)} for w in words],
                 "emphasis": [x["word"] for x in applied]}
        if "spoken" in s:  # new path only: the legacy manifest keeps exactly its old keys
            toks, cues = token_report(s, ranges, mapping, words, cursor)
            entry.update({"spoken": s["spoken"], "lang": s.get("lang"), "mapping": mapping, "tokens": toks, "cues": cues})
        timed.append(entry)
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
