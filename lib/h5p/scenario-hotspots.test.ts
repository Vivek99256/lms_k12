import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  anchorPx,
  blockToStudio,
  blockToWire,
  checkMediaUrl,
  checkUpload,
  draftToStudio,
  duplicatePoint,
  embedYouTubeLinks,
  explorationProgress,
  isLegacyPoint,
  isPointComplete,
  legacyToPercent,
  markerCss,
  moveItem,
  newBlock,
  newPoint,
  pointerToPercent,
  pointToStudio,
  pointToWire,
  safeMediaSrc,
  studioToPreviewPoints,
  toPlayerInteraction,
  validateStudio,
  youtubeId,
  type ScenarioBlockData,
  type ScenarioPointData,
} from './scenario-hotspots';

const info = (id: number, required = true): ScenarioBlockData => ({ id, block_type: 'info', question: '<p>x</p>', options: null, is_required: required });
const mc = (id: number, scored = true): ScenarioBlockData => ({
  id,
  block_type: 'multiple_choice',
  question: 'Which?',
  options: '{"1":"A","2":"B","3":"C","4":"D"}',
  is_scored: scored,
  is_required: true,
});
const point = (id: number, blocks: ScenarioBlockData[] = [], extra: Partial<ScenarioPointData> = {}): ScenarioPointData => ({
  id,
  title: `P${id}`,
  description: null,
  position_x: 120,
  position_y: 80,
  x_pct: 25,
  y_pct: 40,
  coord_unit: 'pct',
  blocks,
  ...extra,
});
const state = (o: number[] = [], v: number[] = [], a: number[] = []) => ({ opened: new Set(o), viewed: new Set(v), answered: new Set(a) });

describe('positions', () => {
  it('turns a pointer position into a clamped percentage', () => {
    const rect = { left: 100, top: 50, width: 400, height: 200 };
    assert.deepEqual(pointerToPercent(300, 150, rect), { x: 50, y: 50 });
    assert.deepEqual(pointerToPercent(0, 0, rect), { x: 0, y: 0 });
    assert.deepEqual(pointerToPercent(9999, 9999, rect), { x: 100, y: 100 });
    assert.deepEqual(pointerToPercent(5, 5, { left: 0, top: 0, width: 0, height: 0 }), { x: 50, y: 50 });
    assert.equal(pointerToPercent(133, 0, rect).x, 8.25);
  });

  it('keeps legacy pixel hotspots where the original viewer drew them, and scales converted ones', () => {
    const legacy = point(1, [], { coord_unit: 'px', x_pct: null, y_pct: null });
    assert.ok(isLegacyPoint(legacy));
    assert.deepEqual(markerCss(legacy), { left: '120px', top: '80px' });
    assert.deepEqual(anchorPx(legacy, { width: 800, height: 600 }), { x: 120, y: 80 });

    const converted = point(2);
    assert.ok(!isLegacyPoint(converted));
    assert.deepEqual(markerCss(converted), { left: '25%', top: '40%' });
    assert.deepEqual(anchorPx(converted, { width: 800, height: 600 }), { x: 200, y: 240 });
    assert.ok(isLegacyPoint(point(3, [], { coord_unit: 'pct', x_pct: null })), 'pct without a value is still legacy');
  });

  it('converts legacy pixels against the picture as drawn', () => {
    assert.deepEqual(legacyToPercent({ position_x: 200, position_y: 100 }, { width: 800, height: 400 }), { x: 25, y: 25 });
    assert.deepEqual(legacyToPercent({ position_x: 2000, position_y: -5 }, { width: 800, height: 400 }), { x: 100, y: 0 });
    assert.deepEqual(legacyToPercent({ position_x: 1, position_y: 1 }, { width: 0, height: 0 }), { x: 50, y: 50 });
  });
});

describe('completion', () => {
  it('a hotspot with no blocks is complete once opened', () => {
    assert.equal(isPointComplete(point(1), state()), false);
    assert.equal(isPointComplete(point(1), state([1])), true);
  });

  it('needs every required block: content shown, scored question answered', () => {
    const p = point(1, [info(10), mc(11), info(12, false)]);
    assert.equal(isPointComplete(p, state([1], [10])), false);
    assert.equal(isPointComplete(p, state([1], [], [11])), false);
    assert.equal(isPointComplete(p, state([1], [10], [11])), true);
  });

  it('an unscored question counts as content', () => {
    assert.equal(isPointComplete(point(1, [mc(11, false)]), state([1], [11])), true);
  });

  it('counts exploration separately from any score', () => {
    const points = [point(1, [info(10)]), point(2, [mc(21)]), point(3)];
    const p = explorationProgress(points, state([1, 2], [10], []));
    assert.deepEqual(p, { done: 1, total: 3, percent: 33 });
    assert.deepEqual(explorationProgress([], state()), { done: 0, total: 0, percent: 0 });
  });

  it('exposes a stored question to the question card without inventing an answer key', () => {
    const i = toPlayerInteraction(mc(7));
    assert.equal(i.id, 7);
    assert.equal(i.interaction_type, 'multiple_choice');
    assert.equal(i.correct_answer, null);
  });
});

describe('media', () => {
  it('turns YouTube links into a privacy-enhanced embed', () => {
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=4', 'https://www.youtube.com/shorts/dQw4w9WgXcQ']) {
      assert.equal(checkMediaUrl('video', url).url, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    }
    assert.equal(youtubeId('https://evil.example/watch?v=dQw4w9WgXcQ'), null);
    assert.ok(checkMediaUrl('image', 'https://youtu.be/dQw4w9WgXcQ').error);
  });

  it('refuses unsafe or wrong-kind links', () => {
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AA', 'http://x.org/a.png', 'https://u:p@x.org/a.png', 'https://localhost/a.png', 'https://192.168.0.4/a.png', 'https://10.0.0.1/a.png', 'https://[::1]/a.png', 'https://x.org/a.svg', '', 'not a url']) {
      assert.ok(checkMediaUrl('image', bad).error, bad);
    }
    assert.equal(checkMediaUrl('audio', 'https://cdn.example.org/a.MP3').error, null);
    assert.ok(checkMediaUrl('video', 'https://cdn.example.org/page.html').error);
  });

  it('checks an upload before sending it', () => {
    assert.equal(checkUpload('image', { type: 'image/png', size: 1000 }), null);
    assert.ok(checkUpload('image', { type: 'image/svg+xml', size: 1000 }));
    assert.ok(checkUpload('image', { type: 'image/png', size: 9 * 1048576 }));
    assert.ok(checkUpload('audio', { type: 'audio/mpeg', size: 0 }));
    assert.equal(checkUpload('video', { type: 'video/mp4', size: 100 * 1048576 }), null);
  });

  it('keeps the original YouTube anchor behaviour for descriptions', () => {
    const out = embedYouTubeLinks('<p><a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">Watch</a></p>');
    assert.match(out, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    assert.doesNotMatch(out, /<a /);
  });
});

describe('studio model', () => {
  it('converts a legacy hotspot: position from what the teacher sees, description kept as a text block', () => {
    const legacy = point(5, [], { coord_unit: 'px', x_pct: null, y_pct: null, position_x: 200, position_y: 100, description: '<p>Old text</p>' });
    const studio = pointToStudio(legacy, { width: 800, height: 400 });
    assert.equal(studio.fromLegacy, true);
    assert.equal(studio.x, 25);
    assert.equal(studio.y, 25);
    assert.equal(studio.blocks.length, 1);
    assert.equal(studio.blocks[0].kind, 'info');
    assert.equal(studio.blocks[0].html, '<p>Old text</p>');
    const wire = pointToWire(studio);
    assert.equal(wire.id, 5, 'the hotspot keeps its id');
    assert.equal(wire.description, '<p>Old text</p>', 'old clients still get the text');
    assert.equal(wire.x_pct, 25);
  });

  it('leaves a legacy hotspot unplaced until the picture size is known', () => {
    const studio = pointToStudio(point(1, [], { coord_unit: 'px', x_pct: null, y_pct: null }), null);
    assert.equal(studio.x, null);
  });

  it('round-trips every question kind through the studio and the wire format', () => {
    const stored: ScenarioBlockData[] = [
      { id: 1, block_type: 'multiple_choice', question: 'Which?', options: '{"1":"A","2":"B","3":"C","4":"D"}', correct_answer: '2' },
      { id: 2, block_type: 'true_false', question: 'Sky is blue', options: '{"1":"true","2":"false"}', correct_answer: '1' },
      { id: 3, block_type: 'fill_blanks', question: 'The ___ is a star.', options: null, correct_answer: '[["Sun","sun"]]' },
      { id: 4, block_type: 'drag_words', question: 'The ___ is a star.', options: '{"1":"Moon","2":"Sun"}', correct_answer: '["Sun"]' },
      { id: 5, block_type: 'match_pairs', question: 'Match', options: '{"left":{"1":"a","2":"b"},"right":{"1":"y","2":"x"}}', correct_answer: '["2","1"]' },
    ];
    const wire = stored.map((b) => blockToWire(blockToStudio(b)));
    assert.equal(wire[0].correct_answer, '2');
    assert.deepEqual(wire[0].options, ['A', 'B', 'C', 'D']);
    assert.equal(wire[1].correct_answer, '1');
    assert.equal(wire[2].question, 'The ___ is a star.');
    assert.equal(wire[2].correct_answer, '[["Sun","sun"]]');
    assert.equal(wire[3].correct_answer, '["Sun"]');
    assert.deepEqual(wire[3].options, ['Sun', 'Moon']);
    assert.equal(wire[4].correct_answer, '[["a","x"],["b","y"]]');
    assert.equal(wire[0].id, 1, 'blocks keep their ids so the server updates them in place');
  });

  it('builds media and text blocks for the wire', () => {
    const text = newBlock('info');
    text.html = '<p>Hi</p>';
    assert.equal(blockToWire(text).question, '<p>Hi</p>');
    const video = newBlock('video');
    video.mediaUrl = ' https://youtu.be/dQw4w9WgXcQ ';
    assert.equal(blockToWire(video).media_url, 'https://youtu.be/dQw4w9WgXcQ');
  });

  it('validates in plain words, and only demands placement to publish', () => {
    const p = newPoint(null, null, '');
    p.blocks = [newBlock('info'), newBlock('image'), newBlock('multiple_choice')];
    const draft = validateStudio([p], false).map((x) => x.message);
    assert.ok(draft.some((m) => m.includes('add a title')));
    assert.ok(draft.some((m) => m.includes('block 1: write the text')));
    assert.ok(draft.some((m) => m.includes('block 2:')));
    assert.ok(draft.some((m) => m.includes('block 3:')));
    assert.ok(!draft.some((m) => m.includes('place it on the picture')));
    const publish = validateStudio([p], true).map((x) => x.message);
    assert.ok(publish.some((m) => m.includes('place it on the picture')));
    assert.ok(validateStudio([], true).length > 0);

    const ok = newPoint(10, 10, 'Sun');
    const t = newBlock('info');
    t.html = '<p>Star</p>';
    ok.blocks = [t];
    assert.deepEqual(validateStudio([ok], true), []);
  });

  it('duplicates a hotspot without ids and nudges it so it is not hidden', () => {
    const original = newPoint(98, 50, 'A');
    original.id = 4;
    original.blocks = [{ ...newBlock('info'), id: 9, html: '<p>x</p>' }];
    const copy = duplicatePoint(original);
    assert.equal(copy.id, null);
    assert.equal(copy.blocks[0].id, null);
    assert.equal(copy.x, 100);
    assert.equal(copy.y, 54);
    assert.notEqual(copy.uid, original.uid);
    assert.equal(copy.title, 'A (copy)');
  });

  it('reorders without mutating', () => {
    const list = ['a', 'b', 'c'];
    assert.deepEqual(moveItem(list, 0, 2), ['b', 'c', 'a']);
    assert.deepEqual(moveItem(list, 2, 0), ['c', 'a', 'b']);
    assert.deepEqual(moveItem(list, 1, 9), ['a', 'b', 'c']);
    assert.deepEqual(list, ['a', 'b', 'c']);
  });

  it('turns an AI draft into editable hotspots, placed or not', () => {
    const draft = draftToStudio({
      title: 'Surface',
      x_pct: null,
      y_pct: null,
      blocks: [
        { block_type: 'info', question: '<p>Only the surface.</p>' },
        { block_type: 'multiple_choice', question: 'Where?', options: ['Surface', 'Bottom', 'Wall', 'Air'], correct_answer: '1', hint: 'Think top', feedback_correct: 'Yes', feedback_incorrect: 'No' },
        { block_type: 'drag_words', question: 'A ___ turns to gas.', options: ['liquid', 'solid'], correct_answer: '["liquid"]' },
        { block_type: 'match_pairs', question: 'Match', correct_answer: '[["wet","evaporates"],["dry","does not"]]' },
      ],
    });
    assert.equal(draft.x, null);
    assert.equal(draft.blocks.length, 4);
    assert.ok(draft.blocks.every((b) => b.id === null));
    const wire = draft.blocks.map(blockToWire);
    assert.equal(wire[1].correct_answer, '1');
    assert.equal(wire[1].hint, 'Think top');
    assert.equal(wire[2].correct_answer, '["liquid"]');
    assert.equal(wire[3].correct_answer, '[["wet","evaporates"],["dry","does not"]]');
  });
});

describe('preview and rendering', () => {
  it('only renders media from https (or http while developing over http)', () => {
    assert.equal(safeMediaSrc('https://cdn.example.org/a.png', 'https:'), 'https://cdn.example.org/a.png');
    assert.equal(safeMediaSrc('http://localhost:8000/a.png', 'https:'), null);
    assert.equal(safeMediaSrc('http://localhost:8000/a.png', 'http:'), 'http://localhost:8000/a.png');
    assert.equal(safeMediaSrc('javascript:alert(1)', 'http:'), null);
    assert.equal(safeMediaSrc('data:image/png;base64,AA', 'https:'), null);
    assert.equal(safeMediaSrc('', 'https:'), null);
    assert.equal(safeMediaSrc(null, 'https:'), null);
  });

  it('accepts an uploaded file whatever its host, and still validates a pasted link', () => {
    const p = newPoint(10, 10, 'A');
    const up = { ...newBlock('image'), mediaUrl: 'http://localhost:8000/h5p_content/a.png', uploaded: true };
    const pasted = { ...newBlock('image'), mediaUrl: 'http://x.org/a.png' };
    p.blocks = [up, pasted];
    const problems = validateStudio([p], false);
    assert.equal(problems.length, 1);
    assert.match(problems[0].message, /block 2/);
  });

  it('builds a previewable scenario from the studio, with keys so the teacher can try every answer', () => {
    const p = newPoint(20, 30, 'Sun');
    const text = newBlock('info');
    text.html = '<p>Star</p>';
    const q = newBlock('multiple_choice');
    q.row = { ...q.row!, question: 'Which?', options: ['A', 'B', 'C', 'D'], correct: '2' };
    const broken = newBlock('multiple_choice');
    const video = { ...newBlock('video'), mediaUrl: 'https://youtu.be/dQw4w9WgXcQ' };
    p.blocks = [text, q, broken, video];
    const unplaced = newPoint(null, null, '');

    const { points, skipped } = studioToPreviewPoints([p, unplaced]);
    assert.equal(skipped, 1);
    assert.equal(points.length, 2);
    assert.equal(points[0].x_pct, 20);
    assert.equal(points[0].blocks?.length, 3);
    const question = points[0].blocks![1];
    assert.equal(question.correct_answer, '2');
    assert.equal(question.options, '{"1":"A","2":"B","3":"C","4":"D"}');
    assert.equal(points[0].blocks![2].media_url, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    assert.equal(points[1].title, 'Hotspot 2');
    assert.equal(points[1].x_pct, 50, 'an unplaced hotspot is shown mid-picture in the preview');
    const ids = points.flatMap((x) => [x.id, ...(x.blocks ?? []).map((b) => b.id)]);
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  });
});
