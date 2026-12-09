# Independent cross-check of the maths CLI against Python's exact Fraction (dev tool, not a unit test).
# Usage: python -I tools/crosscheck.py <path to edu-core>
import random, json, subprocess, sys
from fractions import Fraction as F
random.seed(20261209)
def num():
    k = random.random()
    if k < .5: return str(random.randint(0, 40)), F(0) # placeholder replaced below
    return None
def leaf():
    k = random.random()
    if k < .45:
        n = random.randint(0, 30); return str(n), F(n)
    if k < .75:
        a, b = random.randint(1, 20), random.randint(1, 12); return f"{a}/{b}", F(a, b)
    d = random.choice([1,2,3]); n = random.randint(0, 999); s = f"{n/10**d:.{d}f}"
    return s, F(s)
def gen(depth):
    if depth == 0 or random.random() < .25:
        s, v = leaf()
        if random.random() < .3: return f"-{s}" if False else (f"(-{s})", -v)
        return s, v
    a, va = gen(depth-1); b, vb = gen(depth-1)
    op = random.choice('+-*/')
    if op == '/' and vb == 0: op = '+'
    v = {'+': va+vb, '-': va-vb, '*': va*vb, '/': (va/vb if vb != 0 else 0)}[op]
    sym = {'+':'+','-':'-','*':'×','/':'÷'}[op]
    return f"({a} {sym} {b})", v
reqs, exp = [], []
for i in range(1500):
    s, v = gen(random.randint(1, 4))
    reqs.append({"id": f"e{i}", "type": "evaluate", "expr": s}); exp.append(v)
    # true claim and a wrong claim
    reqs.append({"id": f"t{i}", "type": "equals", "a": s, "b": f"{v.numerator}/{v.denominator}"})
    wrong = v + F(1, random.choice([2,3,7,12]))
    reqs.append({"id": f"w{i}", "type": "equals", "a": s, "b": f"{wrong.numerator}/{wrong.denominator}"})
p = subprocess.run(["node", "bin/math-verify.mjs"], input=json.dumps({"requests": reqs}), capture_output=True, text=True, cwd=sys.argv[1], encoding="utf-8")
res = {r["id"]: r for r in json.loads(p.stdout)["results"]}
bad = {"eval": 0, "true": 0, "wrong": 0}
for i in range(1500):
    r = res[f"e{i}"]
    if r.get("status") != "ok" or F(int(r["value"]["num"]), int(r["value"]["den"])) != exp[i]: bad["eval"] += 1; print("EVAL", reqs[3*i]["expr"], r) if bad["eval"] < 4 else 0
    if res[f"t{i}"].get("status") != "verified": bad["true"] += 1; print("TRUE", res[f"t{i}"]) if bad["true"] < 4 else 0
    if res[f"w{i}"].get("status") != "refuted": bad["wrong"] += 1; print("WRONG", res[f"w{i}"]) if bad["wrong"] < 4 else 0
print("evaluated", 1500, "true claims", 1500, "wrong claims", 1500, "mismatches", bad)
