import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import {
  getDocsVersionDir,
  resolveDocFilePath,
  searchDocs,
  buildDocNavTree,
} from "./docs-service";
import { AVAILABLE_VERSIONS, LATEST_VERSION, findVersionMeta } from "./docs-types";

test("exactly one version is marked latest and it is first", () => {
  const latest = AVAILABLE_VERSIONS.filter((v) => v.isLatest);
  assert.equal(latest.length, 1);
  assert.equal(AVAILABLE_VERSIONS[0], latest[0]);
  assert.equal(LATEST_VERSION.version, "1.0.1");
});

test("every registered version has its own existing folder", () => {
  const dirs = new Set<string>();
  for (const v of AVAILABLE_VERSIONS) {
    const dir = getDocsVersionDir(v.version);
    assert.ok(dir, v.version);
    assert.ok(fs.existsSync(path.join(dir!, "README.md")), `${v.version} README`);
    assert.ok(!dirs.has(dir!), "versions must not share a folder");
    dirs.add(dir!);
  }
});

test("legacy aliases resolve to 1.0.0", () => {
  assert.equal(findVersionMeta("v1")?.version, "1.0.0");
  assert.equal(getDocsVersionDir("v1"), getDocsVersionDir("1.0.0"));
});

test("unknown or traversal versions do not resolve", () => {
  for (const bad of ["2.0.0", "..", "../..", "v1/../..", "", "C:\\Windows"]) {
    assert.equal(getDocsVersionDir(bad), null, bad);
    assert.equal(resolveDocFilePath(bad, []), null, bad);
    assert.deepEqual(searchDocs(bad, "fees"), [], bad);
  }
});

test("folders under docs/ that are not registered versions do not resolve", () => {
  // These are real directories under docs/; before the allowlist fix, any of them could be searched by name.
  for (const bad of ["project-audit", "enterprise-brain", "reports", "user-journey", "v1.0.1/../project-audit"]) {
    assert.equal(getDocsVersionDir(bad), null, bad);
    assert.deepEqual(searchDocs(bad, "the"), [], bad);
  }
});

test("encoded and malformed version strings do not resolve", () => {
  for (const bad of ["%2e%2e", "%2E%2E%2F", "..%2F..", "v1\0", " 1.0.1", "1.0.1 ", "/etc", "\\\\server\\share"]) {
    assert.equal(getDocsVersionDir(bad), null, JSON.stringify(bad));
    assert.deepEqual(searchDocs(bad, "fees"), [], JSON.stringify(bad));
  }
});

test("every search result comes from inside the requested version folder", () => {
  for (const v of AVAILABLE_VERSIONS) {
    const versionDir = getDocsVersionDir(v.version)!;
    const results = searchDocs(v.version, "the");
    assert.ok(results.length > 0, `${v.version} should have searchable content`);
    for (const r of results) {
      const prefix = `/docs/${v.version}`;
      assert.ok(r.href === prefix || r.href.startsWith(`${prefix}/`), r.href);
      const slug = r.href.slice(prefix.length).split("/").filter(Boolean);
      const file = resolveDocFilePath(v.version, slug);
      assert.ok(file, `result ${r.href} must resolve to a file`);
      const rel = path.relative(versionDir, file!);
      assert.ok(!rel.startsWith("..") && !path.isAbsolute(rel), `${r.href} resolved outside ${versionDir}`);
    }
  }
});

test("search never returns content from docs/project-audit", (t) => {
  // Sentinel phrase that exists only in the audit reports. If the folder is moved out of docs/, nothing to check.
  const sentinel = "ROUTE_AUTH_INVENTORY";
  const auditDir = path.join(process.cwd(), "docs", "project-audit");
  if (!fs.existsSync(auditDir)) {
    t.skip("docs/project-audit not present");
    return;
  }
  // A miss reads every file, so scan each distinct folder once; aliases share 1.0.0's folder (see alias test).
  for (const v of AVAILABLE_VERSIONS.map((x) => x.version)) {
    const hits = searchDocs(v, sentinel);
    assert.deepEqual(hits, [], `version ${v} leaked audit content`);
  }
});

test("search excerpts never contain absolute server paths", () => {
  const root = process.cwd();
  for (const r of searchDocs(LATEST_VERSION.version, "the")) {
    assert.ok(!r.excerpt.includes(root), r.href);
    assert.ok(!r.href.includes(root), r.href);
  }
});

test("slug traversal is rejected", () => {
  assert.equal(resolveDocFilePath("1.0.1", ["..", "v1", "README"]), null);
  assert.equal(resolveDocFilePath("1.0.1", ["..%2F..", "x"]), null);
  assert.equal(resolveDocFilePath("1.0.1", ["a/../../b"]), null);
  assert.equal(resolveDocFilePath("1.0.1", ["a\\..\\b"]), null);
});

test("versions resolve to their own content", () => {
  const v100 = resolveDocFilePath("1.0.0", ["release-notes"]);
  const v101 = resolveDocFilePath("1.0.1", ["release-notes"]);
  assert.equal(v100, null, "1.0.0 has no release-notes page");
  assert.ok(v101 && v101.endsWith(path.join("v1.0.1", "release-notes.md")));
  assert.ok(resolveDocFilePath("1.0.1", ["architecture"])?.endsWith(path.join("architecture", "README.md")));
});

test("nav tree hrefs stay inside their version", () => {
  const walk = (items: ReturnType<typeof buildDocNavTree>, prefix: string): void => {
    for (const item of items) {
      assert.ok(item.href.startsWith(prefix), item.href);
      if (item.children) walk(item.children, prefix);
    }
  };
  walk(buildDocNavTree("1.0.1"), "/docs/1.0.1");
  walk(buildDocNavTree("1.0.0"), "/docs/1.0.0");
});

test("nav items never expose absolute server paths", () => {
  const walk = (items: ReturnType<typeof buildDocNavTree>): void => {
    for (const item of items) {
      assert.ok(!path.isAbsolute(item.path) && !item.path.includes("\\"), item.path);
      assert.ok(item.path.startsWith("v1.0.1/") || item.path.startsWith("v1/"), item.path);
      if (item.children) walk(item.children);
    }
  };
  walk(buildDocNavTree("1.0.1"));
  walk(buildDocNavTree("1.0.0"));
});
