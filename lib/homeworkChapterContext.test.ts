import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildHomeworkChapterHref,
  chooseHomeworkPaper,
  parseHomeworkChapterContext,
  sortPapersNewestFirst,
} from "./homeworkChapterContext";

const query = (qs: string) => {
  const params = new URLSearchParams(qs);
  return (key: string) => params.get(key);
};

test("parses a full context and rejects non-numeric ids", () => {
  assert.deepEqual(parseHomeworkChapterContext(query("section=2&standard=14&division=5&subject=9&chapter=77")), {
    section: "2", standard: "14", division: "5", subject: "9", chapter: "77",
  });
  assert.equal(parseHomeworkChapterContext(query("standard=14&subject=9&chapter=abc")), null);
  assert.equal(parseHomeworkChapterContext(query("standard=14&subject=9")), null);
  assert.equal(parseHomeworkChapterContext(query("")), null);
});

test("drops a bad optional id but keeps the context", () => {
  const context = parseHomeworkChapterContext(query("section=x&standard=1&subject=2&chapter=3&division=%3Cb%3E"));
  assert.equal(context?.section, "");
  assert.equal(context?.division, "");
});

test("builds a link without empty or unsafe ids", () => {
  assert.equal(
    buildHomeworkChapterHref({ section: undefined, standard: 14, subject: "9", chapter: "77", division: "1;drop" }),
    "/lms/homework?standard=14&subject=9&chapter=77"
  );
  assert.equal(buildHomeworkChapterHref({}), "/lms/homework");
});

test("sorts by creation time, then id, never by title", () => {
  const sorted = sortPapersNewestFirst([
    { id: 1, createdOn: "2026-11-01 10:00:00" },
    { id: 9, createdOn: "2026-10-01 10:00:00" },
    { id: 3, createdOn: "2026-11-01 10:00:00" },
    { id: 4, createdOn: "" },
  ]);
  assert.deepEqual(sorted.map((p) => p.id), [3, 1, 9, 4]);
});

test("auto-selects the newest paper but keeps a valid or deliberate choice", () => {
  const papers = [
    { id: 1, createdOn: "2026-10-01 10:00:00" },
    { id: 2, createdOn: "2026-11-20 08:00:00" },
  ];
  assert.equal(chooseHomeworkPaper(papers, "", false), "2");
  assert.equal(chooseHomeworkPaper(papers, "1", false), "1");
  assert.equal(chooseHomeworkPaper(papers, "", true), "");
  assert.equal(chooseHomeworkPaper(papers, "99", false), "2");
  assert.equal(chooseHomeworkPaper([], "1", false), "");
});
