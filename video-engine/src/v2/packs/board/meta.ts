import type {PackMeta} from '../../types.ts';
import {meta as write} from './write/write.meta.ts';
import {meta as mark} from './mark/mark.meta.ts';
import {meta as text} from './text/text.meta.ts';
import {meta as keypoints} from './keypoints/keypoints.meta.ts';

const meta: PackMeta = {
  id: 'board',
  title: 'Whiteboard and text',
  summary: 'Handwriting-style writing in Latin, Devanagari and Gujarati, hand-drawn marks, premium typeset text and progressive key-point lists.',
  guidance:
    'Use the board pack for anything a teacher would write or say on a board: definitions, rules, worked lines, labels, key points, emphasis. It works in every subject and in English, Hindi and Gujarati (mixed lines are fine); never position glyphs yourself, give the text as a string. board.write: handwriting, stroke by stroke with a marker tip, in teacher stroke order (Devanagari writes the letters first and the headline in one sweep at the end of each word). Give 1 to 12 short lines; lines wrap and shrink to fit the panel. Give a cue (at) on a line to start it when the narration reaches it. Add marks (underline, circle, box, tick...) by line and word index to emphasise words after they are written. board.mark: annotation strokes only (underline, double underline, circle, arrow, bracket, brace, tick, cross, box) drawn on cue over another panel. Give regions as fractions of this panel (units norm) or pixels. Use it to point at something another component already shows. board.text: clean typeset text, not handwriting: a heading with paragraphs, or a term with its meaning (definition style). Best for wording the learner must read exactly. Words appear in turn; highlight words on cues or follow the spoken word. board.keypoints: two to six points that build one after another, each introduced by a hand-drawn marker (dot, tick, arrow, number); earlier points dim. Use hand style for a classroom feel, type style for exact wording. Give each point a cue so it appears as it is spoken. Limits: keep text short (about 25 words per component, 12 per line at most); body text is never below 32 px at 1080p, so long text is split across scenes rather than shrunk. Handwriting reveals the real typeset glyphs, so it cannot draw pictures or arbitrary shapes (use the diagrams pack), and it does not typeset fractions or roots (use the maths pack). Hindi and Gujarati hand letters use Kalam and Mukta Vaani; the Gujarati is rounded print, not cursive.',
  components: [write, mark, text, keypoints],
};
export default meta;
