// Drawings used only by the offline (no AI) video. registry.ts is the AI planner's list and must stay as it is.
import type React from 'react';
import {OfflineDefinitionCard, OfflineKeyPoints, OfflinePracticeQuestion, OfflineTitleCard} from './offline';

export const OFFLINE_TEMPLATES: Record<string, React.FC> = {
  title_card: OfflineTitleCard,
  definition_card: OfflineDefinitionCard,
  statement_card: OfflineDefinitionCard,
  key_points: OfflineKeyPoints,
  practice_question: OfflinePracticeQuestion,
};
