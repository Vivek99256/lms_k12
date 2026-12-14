import assert from 'node:assert/strict';
import test from 'node:test';
import {countClusters, joinHeadlines, placeLine, strokesOf, type InkSource} from './write-layout.ts';
import {estimateMeasurer} from './measure.ts';
import {buildPlan, stateAt} from './writing-plan.ts';

const font = {family: 'Kalam'};
// fake ink: every cluster is a body stroke from top-left to bottom-right, Devanagari clusters also carry a headline and Latin 'i' a late dot
const inkOf: InkSource = (cl) => {
  const hi = /[\u0900-\u097f]/.test(cl);
  const pts = (x1: number, y1: number, x2: number, y2: number) => [{x: x1, y: y1, r: 0.04}, {x: x2, y: y2, r: 0.04}];
  return {body: [{kind: 'stroke', pts: pts(0.1, -0.6, 0.4, 0)}], headline: hi ? [{kind: 'headline', pts: pts(0, -0.8, 0.55, -0.8)}] : [], above: []};
};

test('clusters are placed left to right and words are numbered', () => {
  const l = placeLine({text: 'ab cd', x: 100, baseline: 200, size: 40, font}, estimateMeasurer, inkOf);
  assert.deepEqual(l.clusters.map((c) => c.word), [0, 0, -1, 1, 1]);
  for (let i = 1; i < l.clusters.length; i++) assert.ok(l.clusters[i].dx > l.clusters[i - 1].dx);
  assert.ok(l.width > l.clusters[4].dx);
});

test('Devanagari words write their bodies first and the headline at the end of the word', () => {
  // the fake headline spans the whole advance of a cluster so neighbouring pieces touch
  const wide: InkSource = (cl) => ({body: [{kind: 'stroke', pts: [{x: 0.1, y: -0.6, r: 0.04}, {x: 0.4, y: 0, r: 0.04}]}], headline: [{kind: 'headline', pts: [{x: 0, y: -0.8, r: 0.04}, {x: cl.length * 0.58, y: -0.8, r: 0.04}]}], above: []});
  const l = placeLine({text: 'क्षत्र का', x: 0, baseline: 100, size: 40, font}, estimateMeasurer, wide);
  const s = strokesOf([l]);
  assert.deepEqual(s.map((x) => x.kind), ['stroke', 'stroke', 'headline', 'stroke', 'headline']);
  assert.ok(s[2].pts.length >= 4, 'touching headline pieces of the first word were joined');
});

test('headline pieces that touch join and pieces far apart stay separate', () => {
  const mk = (x1: number, x2: number) => ({kind: 'headline' as const, pts: [{x: x1, y: 0, r: 2}, {x: x2, y: 0, r: 2}]});
  assert.equal(joinHeadlines([mk(0, 10), mk(11, 20)], 3).length, 1);
  assert.equal(joinHeadlines([mk(0, 10), mk(30, 40)], 3).length, 2);
});

test('pauses sit on the last stroke of a word and of a line', () => {
  const a = placeLine({text: 'ab cd', x: 0, baseline: 50, size: 30, font}, estimateMeasurer, inkOf);
  const b = placeLine({text: 'ef', x: 0, baseline: 90, size: 30, font}, estimateMeasurer, inkOf);
  const s = strokesOf([a, b], {wordPause: 0.4, linePause: 0.9});
  assert.deepEqual(s.map((x) => x.pauseAfter ?? 0), [0, 0.4, 0, 0.9, 0, 0.9]);
  assert.deepEqual(s.map((x) => x.group), [0, 0, 0, 0, 1, 1]);
});

test('the whole pipeline is deterministic and the plan covers every stroke', () => {
  const l = placeLine({text: 'क्षत्र का ab', x: 10, baseline: 100, size: 40, font}, estimateMeasurer, inkOf);
  const s1 = strokesOf([l]), s2 = strokesOf([l]);
  assert.deepEqual(s1, s2);
  const plan = buildPlan(s1, {size: 40});
  assert.equal(plan.strokes.length, s1.length);
  assert.ok(stateAt(plan, 1).local.every((v) => v === 1));
});

test('cluster count ignores spaces', () => {
  assert.equal(countClusters([{text: 'क्ष त्र'}, {text: 'a b'}]), 4);
});
