# Prosody-aware synthesis on top of the AUDITED local Indic Tiny TTS ONNX runtime (numpy + onnxruntime only) plus Praat (parselmouth)
# for gentle pitch/intonation editing. Everything here is local and free.
#
# What the model itself supports (verified by narration/engines/probe_tiny.py, not assumed):
#   speed (global length scale), seed, temperature (variability), per-token duration scaling (done here, in my subclass).
# What it does NOT support: pitch/energy/style controls (only the "read" style exists). Pitch, intonation shape and loudness are therefore
# applied as small local edits (Praat PSOLA, gain envelope) and kept conservative to protect voice quality.
import os, sys, unicodedata
from pathlib import Path
import numpy as np

# The model folder: VOICE_MODEL_DIR, else voice-engine/models/indic-tiny-tts-english (weights are CC-BY-4.0 and are not committed; see README).
MODEL = Path(os.environ.get("VOICE_MODEL_DIR") or Path(__file__).resolve().parents[1] / "models" / "indic-tiny-tts-english")
sys.path.insert(0, str(MODEL))
from indic_tiny_tts.export.onnx_infer import TinyTTSOnnx, durations, length_regulate  # audited, local files only


def is_word_char(ch):
    """Letter, combining mark or number in any script. Replaces str.isalnum(), which is False for Devanagari/Gujarati vowel signs, virama and
    nukta (category M), so those characters were treated as punctuation. For the English model's character set the two tests agree (tests/test_prosody_unicode.py)."""
    return unicodedata.category(ch)[0] in "LMN" and not 0xFE00 <= ord(ch) <= 0xFE0F  # variation selectors (emoji) are not part of a word


class ProsodyTiny(TinyTTSOnnx):
    """TinyTTSOnnx with per-character duration multipliers and word timing output. Same weights, same frontend."""

    def synth_sentence(self, text, voice="female", speed=1.0, temperature=None, seed=0,
                       word_mult=None, punct_mult=1.0, final_mult=1.0, global_word_index=False):
        """Returns (wav float32, words) where words = [{word, start, end}] in seconds (normalised words, punctuation attached).
        word_mult: {word_index: duration multiplier}. punct_mult: multiplier for punctuation characters (pause length inside the sentence).
        final_mult: multiplier for the last word (phrase-final lengthening).
        global_word_index: word_mult keys count words across all chunks of the sentence (new path). Off (default) keeps the legacy per-chunk numbering,
        which differs only for a sentence the model splits into several chunks."""
        spk = self.voices[voice]
        length_scale = float(self.length_scale.get(spk, 1.0)) / float(speed)
        temp = self.temperature if temperature is None else float(temperature)
        rng = np.random.default_rng(seed)
        norm = self.normalize(text)
        chunks = self._chunks(norm)
        pieces, words_out, offset = [], [], 0.0
        word_base = 0
        for chunk in chunks:
            ids = self._ids(chunk)
            enc = self.encode(ids, spk)
            w_ceil, _, _ = durations(enc["logw"][0, 0], length_scale, self.frame_multiple)
            w_ceil = w_ceil.astype(np.float64)
            blank = self.tokenizer.add_blank
            # char index -> token position
            pos = (lambda i: 2 * i + 1) if blank else (lambda i: i)
            words, idx = [], 0
            for wi, w in enumerate(chunk.split(" ")):
                words.append((w, idx, idx + len(w)))
                idx += len(w) + 1
            mult = np.ones(len(ids))
            for wi, (w, a, b) in enumerate(words):
                for ci in range(a, b):
                    ch = chunk[ci]
                    m = 1.0
                    gi = word_base + wi if global_word_index else wi
                    if word_mult and gi in word_mult and is_word_char(ch):
                        m *= word_mult[gi]
                    if not is_word_char(ch) and ch not in " '":
                        m *= punct_mult
                    if wi == len(words) - 1 and final_mult != 1.0 and is_word_char(ch):
                        m *= final_mult
                    p = pos(ci)
                    mult[p] *= m
                    if blank and p + 1 < len(ids):
                        mult[p + 1] *= m
            w_ceil = w_ceil * mult
            y_len = int(max(float(np.sum(w_ceil)), 1.0))
            y_pad = -(-y_len // self.frame_multiple) * self.frame_multiple
            mu_y, y_mask = length_regulate(enc["mu_x"][0], w_ceil.astype(np.float32), y_len, y_pad)
            z = rng.standard_normal((1, mu_y.shape[0], y_pad), dtype=np.float32) * np.float32(temp)
            dec = self.decode(mu_y, y_mask, enc["cond"], z)[:, :, :y_len]
            mel = (dec * self.mel_std + self.mel_mean).astype(np.float32)
            wav = np.clip(self.vocode(mel), -1.0, 1.0).astype(np.float32)
            cum = np.cumsum(w_ceil)
            sec_per_frame = len(wav) / max(float(cum[-1]), 1.0) / self.sample_rate  # map frames -> seconds using the real output length
            # audible speech boundaries of this chunk (the model opens with a soft onset and closes with silent punctuation tokens)
            win = max(int(0.005 * self.sample_rate), 1)
            env = np.array([np.sqrt(np.mean(wav[i:i + win] ** 2)) for i in range(0, max(len(wav) - win, 1), win)])
            loud = np.where(env > 0.04 * env.max())[0]
            t_on = float(loud[0] * win / self.sample_rate) if len(loud) else 0.0
            t_off = float((loud[-1] + 1) * win / self.sample_rate) if len(loud) else len(wav) / self.sample_rate
            chunk_words = []
            for wi, (w, a, b) in enumerate(words):
                if not w:
                    continue
                al = [ci for ci in range(a, b) if is_word_char(chunk[ci])]
                lo, hi = (al[0], al[-1] + 1) if al else (a, b)  # span only the letters: punctuation tokens are silence, not speech
                s_pos, e_pos = pos(lo), pos(hi - 1) + (1 if blank else 0)
                s_fr = cum[s_pos - 1] if s_pos > 0 else 0.0
                e_fr = cum[min(e_pos, len(cum) - 1)]
                chunk_words.append({"word": w, "start": s_fr * sec_per_frame, "end": e_fr * sec_per_frame})
            if chunk_words:
                chunk_words[0]["start"] = max(chunk_words[0]["start"], t_on - 0.02)   # anchor to audible onset
                chunk_words[-1]["end"] = min(chunk_words[-1]["end"], t_off + 0.03)    # anchor to audible offset
                for cw in chunk_words:
                    words_out.append({"word": cw["word"], "start": offset + cw["start"], "end": offset + cw["end"]})
            pieces.append(wav)
            offset += len(wav) / self.sample_rate
            word_base += len([w for w in chunk.split(" ") if w])
        return (np.concatenate(pieces) if pieces else np.zeros(0, np.float32)), words_out


# ----------------------------------------------------------------------------- local audio edits (Praat PSOLA + gain)
def f0_stats(wav, sr, f0min, f0max):
    import parselmouth
    snd = parselmouth.Sound(wav.astype(np.float64), sampling_frequency=sr)
    pitch = snd.to_pitch(time_step=0.01, pitch_floor=f0min, pitch_ceiling=f0max)
    t = pitch.xs(); f = pitch.selected_array["frequency"]
    ok = f > 0
    return t[ok], f[ok]


def final_slope_st(t, f, start, end, min_frames=6):
    """Net pitch movement (semitones) across the voiced frames of a word/segment: median of its last third vs its first third.
    Medians (not means) so a single tracker glitch cannot flip the sign. Returns (slope, (t_first_voiced, t_last_voiced)) or (None, None)."""
    m = (t >= start) & (t <= end)
    if int(m.sum()) < min_frames:
        return None, None
    fw, tv = f[m], t[m]
    k = max(2, len(fw) // 3)
    return float(12 * np.log2(np.median(fw[-k:]) / np.median(fw[:k]))), (float(tv[0]), float(tv[-1]))


def hnr_db(wav, sr):
    import parselmouth
    from parselmouth.praat import call
    snd = parselmouth.Sound(wav.astype(np.float64), sampling_frequency=sr)
    h = snd.to_harmonicity()
    return float(call(h, "Get mean", 0, 0))


def pitch_edit(wav, sr, f0min, f0max, offset_st=0.0, range_scale=1.0, points=None, peaks=None):
    """Gentle intonation editing with Praat's PSOLA (pitch-synchronous overlap-add).
    - range_scale: scales pitch movement around the sentence's own median (1.0 = unchanged; >1 more expressive, <1 flatter)
    - offset_st: constant shift in semitones (small values only)
    - points: [(time_s, semitones)] control points of an additional contour (linear), e.g. a final rise for questions
    - peaks: [{start, end, st}] raised-cosine pitch accents on words (emphasis)
    The result keeps duration. Large edits degrade quality, so callers keep these within a few semitones."""
    import parselmouth
    from parselmouth.praat import call
    if abs(offset_st) < 1e-6 and abs(range_scale - 1.0) < 1e-6 and not points and not peaks:
        return wav
    snd = parselmouth.Sound(wav.astype(np.float64), sampling_frequency=sr)
    manip = call(snd, "To Manipulation", 0.01, f0min, f0max)
    pt = call(manip, "Extract pitch tier")
    n = int(call(pt, "Get number of points"))
    if n < 3:
        return wav
    times = np.array([call(pt, "Get time from index", i) for i in range(1, n + 1)])
    vals = np.array([call(pt, "Get value at index", i) for i in range(1, n + 1)])
    med = float(np.median(vals))
    st = 12.0 * np.log2(vals / med)
    st = st * range_scale + offset_st
    if points:
        pts = sorted(points)
        st = st + np.interp(times, [p[0] for p in pts], [p[1] for p in pts])
    for pk in peaks or []:
        a, b, h = pk["start"], pk["end"], pk["st"]
        m = (times >= a) & (times <= b)
        if m.any():
            x = (times[m] - a) / max(b - a, 1e-3)
            st[m] += h * np.sin(np.pi * x) ** 2  # smooth rise and fall within the word
    newvals = med * 2.0 ** (st / 12.0)
    new_pt = call("Create PitchTier", "edited", snd.xmin, snd.xmax)
    for t, v in zip(times, newvals):
        call(new_pt, "Add point", float(t), float(np.clip(v, f0min * 0.8, f0max * 1.2)))
    call([new_pt, manip], "Replace pitch tier")
    out = call(manip, "Get resynthesis (overlap-add)")
    y = np.asarray(out.values[0], dtype=np.float32)
    if len(y) < len(wav):
        y = np.pad(y, (0, len(wav) - len(y)))
    return y[: len(wav)]


def gain_envelope(wav, sr, base_db=0.0, segments=None):
    """Volume shaping: base gain plus smooth (raised-cosine) boosts on segments [{start, end, db}] (e.g. emphasised words)."""
    g = np.full(len(wav), 10 ** (base_db / 20.0), dtype=np.float32)
    for sg in segments or []:
        a, b = int(sg["start"] * sr), int(sg["end"] * sr)
        a, b = max(a, 0), min(b, len(wav))
        if b - a < 8:
            continue
        w = np.sin(np.pi * np.linspace(0, 1, b - a)) ** 2
        g[a:b] *= 10 ** (sg["db"] * w / 20.0)
    return np.clip(wav * g, -1.0, 1.0)
