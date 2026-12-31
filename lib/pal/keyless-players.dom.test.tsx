import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { createRequire } from 'node:module';
import { createElement, type ComponentType } from 'react';

import type { QuestionResult } from '@/components/h5p/players/types';
import { trueFalseChoiceIds } from '@/lib/h5p/true-false';
import * as practice from './practice-answers';
import * as diagnostic from './diagnostic-answers';
import * as eso from './eso-answers';

/**
 * Learner papers arrive without answer keys. The True/False player must then report the pick and say nothing about
 * it, and an assertion and reason question must still show both statements.
 */

let hasJsdom = true;
try { createRequire(`${process.cwd()}/package.json`).resolve('jsdom'); } catch { hasJsdom = false; }
const domTest = (name: string, fn: () => Promise<void>) => test(name, { skip: hasJsdom ? false : 'jsdom is not installed' }, fn);

const keyless: practice.PracticeLikeQuestion = {
  id: '7',
  title: 'The Sun is a star.',
  questionTypeId: '1',
  multipleAnswer: false,
  options: [
    { id: '901', answer: 'True', correct: false },
    { id: '902', answer: 'False', correct: false },
  ],
};

const trueFalseQuestion = () => ({
  ...practice.toPlayerQuestion(keyless, { standardId: '1', subjectId: '2', chapterId: '3' }),
  question_type_code: 'true_false',
});

let dom: { window: Window & typeof globalThis };
let act: (fn: () => unknown) => Promise<void>;
let createRoot: typeof import('react-dom/client').createRoot;

before(async () => {
  // The players import their stylesheet, which Node cannot read.
  createRequire(`${process.cwd()}/package.json`).extensions['.css'] = () => {};
  if (!hasJsdom) return;
  const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new (html: string, options: object) => typeof dom };
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/pal', pretendToBeVisual: true });
  const w = dom.window as unknown as Record<string, unknown>;
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'Event', 'MouseEvent', 'localStorage', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame']) {
    Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : w[key], configurable: true, writable: true });
  }
  (dom.window as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  act = (await import('react')).act as never;
  createRoot = (await import('react-dom/client')).createRoot;
});

async function mount<P extends object>(component: ComponentType<P>, props: P) {
  const host = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(createElement(component, props)); });
  const press = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
    assert.ok(button, `no "${label}" button`);
    await act(async () => { button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  };
  return { host, press, unmount: () => act(async () => root.unmount()) };
}

domTest('with feedback off, each pick is reported as its stored option and nothing is revealed', async () => {
  const { QuestionPlayer } = await import('@/components/h5p/players');
  const results: QuestionResult[] = [];
  const view = await mount(QuestionPlayer, {
    question: trueFalseQuestion(), onResult: (r: QuestionResult) => results.push(r), instantFeedback: false,
  });

  await view.press('False');
  await view.press('True'); // the learner may change their mind

  assert.deepEqual(results.map((r) => r.choiceIds), [[902], [901]]);
  assert.equal(practice.selectedOptionId(keyless, results[0]), '902');
  assert.equal(view.host.querySelector('.is-correct, .is-wrong'), null);
  assert.doesNotMatch(view.host.textContent ?? '', /correct|Check|result|Next statement/i);
  await view.unmount();
});

domTest('the default keeps the verdict, for teachers and the H5P screens', async () => {
  const { QuestionPlayer } = await import('@/components/h5p/players');
  const view = await mount(QuestionPlayer, { question: trueFalseQuestion(), onResult: () => {} });

  await view.press('True');
  if ([...view.host.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Check')) await view.press('Check');

  assert.ok(view.host.querySelector('.is-correct'), 'the verdict should be shown');
  await view.unmount();
});

test('each panel maps a reported pick to the option that was pressed', () => {
  const result = (said: boolean): QuestionResult => ({
    questionId: 7, score: null, maxScore: null, correct: said, durationSeconds: 0, response: String(said),
    choiceIds: trueFalseChoiceIds([{ text: '<p>True</p>', source_option_id: 901 }, { text: 'False', source_option_id: 902 }], said),
  });
  const rows = [{ id: '901', answer: 'True', isCorrect: false }, { id: '902', answer: 'False', isCorrect: false }];

  assert.equal(practice.selectedOptionId(keyless, result(false)), '902');
  assert.equal(diagnostic.selectedOptionId({ options: rows } as unknown as diagnostic.DiagnosticLikeQuestion, result(false)), '902');
  assert.equal(
    eso.selectedOptionId({ options: [{ id: 901, answer: 'True' }, { id: 902, answer: 'False' }] } as unknown as eso.EsoLikeQuestion, result(false)),
    902
  );
});

test('options that are not true and false give no option id', () => {
  assert.deepEqual(trueFalseChoiceIds([{ text: 'Mars', source_option_id: 5 }], true), []);
  assert.deepEqual(trueFalseChoiceIds([{ text: 'True', source_option_id: null }], true), []);
  assert.deepEqual(trueFalseChoiceIds(null, false), []);
});

domTest('a keyless assertion and reason question shows both statements once', async () => {
  const { AssessmentInput } = await import('@/app/pal/_components/AssessmentInput');
  const base = {
    questionId: '9', options: [{ id: '1', answer: 'Both are true', correctFlag: '0' }],
    assertion: 'Iron rusts in moist air.', reason: 'Rusting needs oxygen and water.',
  };

  for (const questionText of ['<p>Choose the correct option.</p>', '<p>Assertion: Iron rusts in moist air. Reason: Rusting needs oxygen and water.</p>']) {
    const view = await mount(AssessmentInput, {
      question: { ...base, questionText } as never, input: { kind: 'choice' } as const, onResult: () => {},
    });
    const text = view.host.textContent ?? '';
    assert.equal(text.split('Iron rusts in moist air.').length, 2);
    assert.equal(text.split('Rusting needs oxygen and water.').length, 2);
    await view.unmount();
  }
});

domTest('a question without assertion or reason shows only its stem', async () => {
  const { AssessmentInput } = await import('@/app/pal/_components/AssessmentInput');
  const view = await mount(AssessmentInput, {
    question: { questionId: '10', questionText: '<p>Name the gas.</p>', options: [], assertion: null, reason: null } as never,
    input: { kind: 'longtext' } as const, onResult: () => {},
  });
  assert.equal(view.host.textContent?.trim(), 'Name the gas.');
  await view.unmount();
});

domTest('a keyless single choice pick reports what was chosen, never a right or wrong', async () => {
  const sent: Array<{ statement: { result?: Record<string, unknown> } }> = [];
  dom.window.localStorage.setItem('userData', JSON.stringify({ token: 't', sub_institute_id: 1, user_id: 2, user_profile_name: 'Student' }));
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
    sent.push(JSON.parse(init?.body ?? '{}'));
    return new Response('{}');
  }) as typeof fetch;

  try {
    const { QuestionPlayer } = await import('@/components/h5p/players');
    const view = await mount(QuestionPlayer, {
      question: practice.toPlayerQuestion(
        { ...keyless, title: 'Which gas?', options: [{ id: '901', answer: 'Oxygen', correct: false }, { id: '902', answer: 'Nitrogen', correct: false }] },
        { standardId: '1', subjectId: '2', chapterId: '3' }
      ),
      onResult: () => {},
      instantFeedback: false,
    });
    const option = [...view.host.querySelectorAll('button')].find((b) => b.textContent?.includes('Oxygen'));
    assert.ok(option, 'no option button');
    await act(async () => { option.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });

    assert.equal(sent.length, 1);
    assert.equal(sent[0].statement.result?.response, 'Oxygen');
    assert.ok(!('success' in (sent[0].statement.result ?? {})), 'no verdict may be recorded');
    await view.unmount();
  } finally {
    globalThis.fetch = realFetch;
  }
});
