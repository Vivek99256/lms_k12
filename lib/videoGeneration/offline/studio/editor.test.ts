import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blankScene, clock, duplicateScene, insertScene, isDirty, moveScene, newSceneId, removeScene, sceneSeconds, updateScene } from './editor';
import type { DraftScene } from './types';

const scene = (id: string, change: Partial<DraftScene> = {}): DraftScene => ({ ...blankScene([]), id, title: id, ...change });
const ids = (scenes: DraftScene[]) => scenes.map((item) => item.id);
const list = [scene('a'), scene('b'), scene('c')];

test('a new id never repeats one in use', () => {
  const values = [0, 0, 0.5];
  assert.notEqual(newSceneId([scene('t0')], () => values.shift() ?? 0.9), 't0');
});

test('scenes are inserted after the selected one, or at the end', () => {
  assert.deepEqual(ids(insertScene(list, scene('n'), 'a')), ['a', 'n', 'b', 'c']);
  assert.deepEqual(ids(insertScene(list, scene('n'), null)), ['a', 'b', 'c', 'n']);
});

test('a duplicate follows its original and remembers where it came from', () => {
  const first = duplicateScene(list, 'b');
  assert.equal(first.scenes.length, 4);
  assert.equal(first.scenes[2].copied_from, 'b');
  assert.equal(duplicateScene(first.scenes, first.id as string).scenes[3].copied_from, 'b');
  assert.equal(duplicateScene(list, 'missing').scenes, list);
});

test('deleting selects the neighbour, and moving stays inside the list', () => {
  assert.deepEqual([removeScene(list, 'c').next, removeScene(list, 'a').next, removeScene([scene('a')], 'a').next], ['b', 'b', null]);
  assert.deepEqual(ids(moveScene(list, 'c', 0)), ['c', 'a', 'b']);
  assert.deepEqual(ids(moveScene(list, 'a', 99)), ['b', 'c', 'a']);
  assert.equal(moveScene(list, 'a', -1), list);
});

test('duration is the teacher number, or an estimate by script', () => {
  const speech = { en: 2, gu: 1 };
  assert.equal(sceneSeconds(scene('a', { duration_seconds: 12 }), speech), 12);
  assert.equal(sceneSeconds(scene('a', { narration: 'one two three four' }), speech), 2);
  assert.equal(sceneSeconds(scene('a', { narration: 'એક બે ત્રણ' }), speech), 3);
  assert.equal(clock(125.4), '2:05');
});

test('a change to the title or any scene counts as unsaved', () => {
  assert.equal(isDirty('t', list, 't', list), false);
  assert.equal(isDirty('u', list, 't', list), true);
  assert.equal(isDirty('t', updateScene(list, 'b', { enabled: false }), 't', list), true);
});
