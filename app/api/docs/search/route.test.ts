import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { LATEST_VERSION } from "@/lib/docs/docs-types";

function call(params: Record<string, string>) {
  const url = new URL("http://localhost/api/docs/search");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return GET(new NextRequest(url));
}

test("unknown, traversal and unregistered-folder versions return 400 with no results", async () => {
  for (const version of ["..", "../..", "%2e%2e", "project-audit", "enterprise-brain", "2.0.0", "C:\\Windows"]) {
    const res = await call({ version, q: "fees" });
    assert.equal(res.status, 400, version);
    const body = await res.json();
    assert.equal(body.success, false, version);
    assert.deepEqual(body.results, [], version);
    // The rejection message must not echo the input or any server path back.
    assert.ok(!String(body.message).includes(version), version);
    assert.ok(!JSON.stringify(body).includes(process.cwd()), version);
  }
});

test("registered versions and legacy aliases are accepted", async () => {
  for (const version of [LATEST_VERSION.version, "1.0.0", "v1", "1"]) {
    const res = await call({ version, q: "the" });
    assert.equal(res.status, 200, version);
    const body = await res.json();
    assert.ok(Array.isArray(body.results), version);
  }
});

test("missing version falls back to the latest version", async () => {
  const res = await call({ q: "the" });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.results.length > 0);
  for (const r of body.results) assert.equal(r.version, LATEST_VERSION.version);
});

test("queries shorter than two characters return an empty list", async () => {
  for (const q of ["", "a", " "]) {
    const res = await call({ version: LATEST_VERSION.version, q });
    assert.equal(res.status, 200, JSON.stringify(q));
    assert.deepEqual((await res.json()).results, [], JSON.stringify(q));
  }
});
