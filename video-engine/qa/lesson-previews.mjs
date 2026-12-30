// Sample scenes for judging the lesson layouts and themes. The words are written for the preview only; nothing is read from the database.
//   node qa/lesson-previews.mjs <out folder> <folder with the textbook pictures>
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const [out, pictures] = process.argv.slice(2).map((p) => path.resolve(p));
const pub = path.join(out, 'public');
fs.mkdirSync(path.join(pub, 'pictures'), {recursive: true});
const found = JSON.parse(fs.readFileSync(path.join(pictures, 'figures.json'), 'utf8'));
const picture = (page) => {
  const f = found.find((x) => x.page === page);
  fs.copyFileSync(path.join(pictures, f.file), path.join(pub, 'pictures', f.file));
  return {picture: `pictures/${f.file}`, credit: `Textbook, page ${page}`};
};

// [theme, subject, layout, heading, params]
const scenes = [
  ['light', 'Science', 'les_title', '', {title: 'Scientific models and simplification', sub: 'Why scientists leave details out'}],
  ['light', 'Science', 'les_picture_side', 'A model of a star', {...picture(2), side: 'left', points: ['Meghnad Saha studied the light that comes from stars.', 'He did not try to follow every atom inside a star.', 'He kept only temperature, pressure and how atoms become ions.']}],
  ['dark', 'Science', 'les_question', '', {question: 'Can a model be useful if it leaves things out?', hint: 'Think about the map of your city.'}],
  ['classroom', 'Science', 'les_definition', '', {term: 'Scientific model', definition: 'A simpler picture of a real thing that keeps only what matters for the question.', mark: 'only what matters'}],
  ['blackboard', 'Science', 'les_myth', 'A common mistake', {wrong: 'A model is useful only if it looks exactly like the real thing.', right: 'A model keeps only the features needed for its purpose.'}],
  ['light', 'Science', 'les_cycle', 'How an idea is tested', {steps: ['Ask a question', 'Make a prediction', 'Test it', 'Improve the idea']}],
  ['dark', 'Science', 'les_picture_full', '', {...picture(5), line: 'An eclipse is only a play of shadows.', mark: 'play of shadows'}],
  ['blackboard', 'Mathematics', 'les_equation', 'Solving an equation', {lines: [{eq: '3x + 5 = 20', note: 'Start with the equation'}, {eq: '3x = 15', note: 'Take 5 from both sides'}, {eq: 'x = 5', note: 'Divide both sides by 3'}]}],
  ['light', 'Mathematics', 'les_numberline', 'Adding on a number line', {from: -5, to: 5, jumps: [{from: -3, to: 2, label: '+5'}, {from: 2, to: 0, label: '−2'}], note: '−3 + 5 − 2 = 0'}],
  ['classroom', 'Social Science', 'les_timeline', 'India’s road to freedom', {events: [{when: '1857', what: 'First war of independence'}, {when: '1885', what: 'Indian National Congress formed'}, {when: '1930', what: 'Salt March'}, {when: '1942', what: 'Quit India movement'}, {when: '1947', what: 'Independence'}]}],
  ['light', 'Social Science', 'les_compare', '', {left: {head: 'Gram Panchayat', items: ['Works in a village', 'Head is the Sarpanch', 'Looks after wells and village roads']}, right: {head: 'Municipality', items: ['Works in a town', 'Head is the President', 'Looks after water supply and streets']}}],
  ['classroom', 'English', 'les_word', 'New word', {word: 'curious', meaning: 'wanting to know or learn something', sentence: 'The curious child asked why the sky is blue.'}],
  ['dark', 'English', 'les_example', 'Simple past tense', {scenario: 'Yesterday Riya walked to the library and borrowed a book about space.', link: '“walked” and “borrowed” tell us it already happened.'}],
  ['light', 'Gujarati', 'les_passage', 'કાવ્ય પંક્તિ', {lines: ['સવારે પંખી ગાય છે ગીત,', 'ફૂલો ખીલે લઈને પ્રીત,', 'સૂરજ આપે સૌને હૂંફ,', 'ધરતી જાગે લઈને રૂપ.'], marks: ['ગીત', 'પ્રીત', 'હૂંફ', 'રૂપ'], note: 'પ્રાસ: ગીત — પ્રીત'}],
  ['blackboard', 'Gujarati', 'les_steps', 'વાક્ય કેવી રીતે બને?', {steps: ['કર્તા પસંદ કરો', 'કર્મ ઉમેરો', 'છેલ્લે ક્રિયાપદ મૂકો']}],
  ['classroom', 'Hindi', 'les_map', 'संज्ञा के भेद', {centre: 'संज्ञा', around: ['व्यक्तिवाचक: गंगा', 'जातिवाचक: नदी', 'भाववाचक: खुशी', 'समूहवाचक: सेना']}],
  ['dark', 'Science', 'les_quiz', 'Check yourself', {question: 'Why does a scientist sometimes add more detail to a model?', options: ['To make it look like a toy', 'To get a more accurate answer', 'To make it harder to use'], answer: 1}],
  ['blackboard', 'Science', 'les_think', 'Your turn', {question: 'Why can we ignore air resistance for a falling stone, but not for a falling feather?'}],
  ['classroom', 'Science', 'les_recap', 'Remember', {points: ['A model is a simpler picture of a real thing.', 'What we leave out is chosen on purpose.', 'The question decides which details matter.']}],
];

const stills = path.join(out, 'stills');
fs.rmSync(stills, {recursive: true, force: true});
// One manifest per theme, because a video has one theme.
for (const theme of ['light', 'dark', 'blackboard', 'classroom']) {
  const mine = scenes.map((s, i) => [s, i]).filter(([s]) => s[0] === theme);
  const manifest = {
    fps: 30, width: 1920, height: 1080, theme, captions: false, cues: [], meta: {title: 'Previews', chapter: 'Previews', subject: '', standard: ''},
    scenes: mine.map(([[, , template, title, params], i]) => ({
      id: `${String(i + 1).padStart(2, '0')}-${theme}-${scenes[i][1].replace(/ /g, '_')}`, title, template, params, onScreenText: [], concepts: [], audio: null, durationInFrames: 180,
      beats: template === 'les_quiz' ? [{frame: 110, action: 'answer', reveal: true}] : [],
      sentences: [0, 1, 2, 3, 4].slice(0, Array.isArray(params.events) ? 5 : Array.isArray(params.lines) || Array.isArray(params.steps) || Array.isArray(params.points) ? (params.lines ?? params.steps ?? params.points).length : 2)
        .map((k) => ({text: '', startFrame: 8 + k * 22, endFrame: 30 + k * 22})),
    })),
  };
  const file = path.join(out, `manifest-${theme}.json`);
  fs.writeFileSync(file, JSON.stringify(manifest));
  execFileSync(process.execPath, ['scripts/render.mjs', '--manifest', file, '--public', pub, '--stills', stills, '--at', '0.93'], {stdio: 'inherit'});
}
