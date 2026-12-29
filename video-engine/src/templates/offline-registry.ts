// Drawings used only by the offline (no AI) video. registry.ts is the AI planner's list and must stay as it is.
import type React from 'react';
import {LESSON_LAYOUTS as L} from '../lesson/layouts';
import {OfflineDefinitionCard, OfflineKeyPoints, OfflinePracticeQuestion, OfflineTitleCard} from './offline';

export const OFFLINE_TEMPLATES: Record<string, React.FC> = {
  title_card: OfflineTitleCard,
  les_title: L.les_title,
  les_question: L.les_question,
  les_picture_side: L.les_picture_side,
  les_picture_full: L.les_picture_full,
  les_definition: L.les_definition,
  les_statement: L.les_statement,
  les_steps: L.les_steps,
  les_equation: L.les_equation,
  les_numberline: L.les_numberline,
  les_timeline: L.les_timeline,
  les_compare: L.les_compare,
  les_myth: L.les_myth,
  les_quiz: L.les_quiz,
  les_think: L.les_think,
  les_example: L.les_example,
  les_cycle: L.les_cycle,
  les_map: L.les_map,
  les_recap: L.les_recap,
  les_word: L.les_word,
  les_passage: L.les_passage,
  les_focus: L.les_focus,
  definition_card: OfflineDefinitionCard,
  statement_card: OfflineDefinitionCard,
  key_points: OfflineKeyPoints,
  practice_question: OfflinePracticeQuestion,
};
