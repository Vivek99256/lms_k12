import assert from 'node:assert/strict';
import test from 'node:test';

import type { Chapter } from '@/app/course-master/data/chapters';
import {
  assessChapterSourceReadiness,
  canDeleteVideoDraft,
  estimateComplexityDuration,
  isActiveVideoGeneration,
  statusLabelForVideoProject,
} from './readiness';
import { DEFAULT_VIDEO_CONFIG, VIDEO_CINEMATIC_3D_OPTION, VIDEO_VISUAL_STYLE_OPTIONS, VideoGenerationConfigSchema, VideoVisualStyleSchema } from './types';

function makeChapter(overrides: Partial<Chapter> = {}): Chapter {
  return {
    id: '25837',
    courseId: '3975',
    number: 1,
    title: 'Crop Production and Management',
    topics: [
      { id: '1', title: 'Agricultural Practices', description: '', sortOrder: 1 },
      { id: '2', title: 'Preparation of Soil', description: '', sortOrder: 2 },
    ],
    concepts: [
      { id: '101', title: 'Kharif and Rabi Crops', description: 'Seasonal crops', topicId: '1' },
      { id: '102', title: 'Ploughing and Tilling', description: 'Loosening soil', topicId: '2' },
    ],
    teachingMethodologies: [],
    resources: {
      teacherResource: 0,
      lessonPlanning: 0,
      chapterMapping: 2,
      hspContent: 2,
      questions: 0,
    },
    ...overrides,
  };
}

test('DEFAULT_VIDEO_CONFIG enforces required Phase 1 defaults', () => {
  assert.equal(DEFAULT_VIDEO_CONFIG.videoType, 'full_chapter');
  assert.equal(DEFAULT_VIDEO_CONFIG.language, 'en-IN');
  assert.equal(DEFAULT_VIDEO_CONFIG.durationMode, 'auto');
  assert.equal(DEFAULT_VIDEO_CONFIG.visualStyle, 'animated_visual_explanation');
  assert.equal(DEFAULT_VIDEO_CONFIG.voice, 'en-IN-female');
  assert.equal(DEFAULT_VIDEO_CONFIG.narrationTone, 'dynamic');
  assert.equal(DEFAULT_VIDEO_CONFIG.subtitlesEnabled, true);
  assert.equal(DEFAULT_VIDEO_CONFIG.realLifeExamplesEnabled, true);
});

test('solved examples and practice questions default on and stay optional for older saved configs', () => {
  assert.equal(DEFAULT_VIDEO_CONFIG.solvedExamplesEnabled, true);
  assert.equal(DEFAULT_VIDEO_CONFIG.practiceQuestionsEnabled, true);
  const { solvedExamplesEnabled, practiceQuestionsEnabled, ...older } = DEFAULT_VIDEO_CONFIG;
  void solvedExamplesEnabled;
  void practiceQuestionsEnabled;
  assert.equal(VideoGenerationConfigSchema.safeParse(older).success, true);
});

test('cinematic visual style is added without changing the existing choices or default', () => {
  assert.deepEqual(
    VIDEO_VISUAL_STYLE_OPTIONS.map(({ value, label }) => [value, label]),
    [
      ['animated_visual_explanation', 'Animated Visual Explanation'],
      ['diagram_whiteboard', 'Diagram & Whiteboard'],
      ['hybrid_2d_3d', '2D + 3D Hybrid Explanation'],
      ['cinematic_video_explanation', 'Cinematic Video Explanation'],
    ],
  );
  assert.equal(VideoVisualStyleSchema.safeParse('cinematic_video_explanation').success, true);
  assert.equal(DEFAULT_VIDEO_CONFIG.visualStyle, 'animated_visual_explanation');
});

test('experimental Cinematic 3D style is a valid value but never in the default option list', () => {
  assert.equal(VideoVisualStyleSchema.safeParse('cinematic_3d_experimental').success, true);
  assert.equal(VIDEO_VISUAL_STYLE_OPTIONS.some((o) => o.value === 'cinematic_3d_experimental'), false);
  assert.deepEqual(VIDEO_CINEMATIC_3D_OPTION, { value: 'cinematic_3d_experimental', label: 'Cinematic 3D (Experimental)' });
  assert.equal(VideoVisualStyleSchema.safeParse('something_else').success, false);
});

test('assessChapterSourceReadiness reports ready when textbook, intelligence, curriculum, and classroom resources exist', () => {
  const chapter = makeChapter();
  const report = assessChapterSourceReadiness({
    chapter,
    curriculum: {
      curriculum_data: {
        curriculum_id: 1,
        extraction_id: 10,
        sub_institute_id: 1,
        grade_id: 8,
        standard_id: 41,
        subject_id: 3975,
        board_id: 1,
        curriculum_name: 'Science Class 8',
        curriculum_alignment: null,
        holistic_curriculum: null,
        model_integration: null,
        syear: 2026,
        board: 'CBSE',
        framework: 'NCF',
        internal_marks: 20,
        total_marks: 100,
        assessment: null,
        status: 'active',
        created_at: '',
        updated_at: '',
      },
      unit_data: [
        {
          unit_number: 1,
          name: 'Unit 1',
          unit_chapters: null,
          total_marks: null,
          planned_periods: null,
          chapter_id: 25837,
          chapters: [
            {
              chapter_id: 25837,
              chapter_name: 'Crop Production and Management',
              extracted_name: null,
              topics: [],
              topic_count: 2,
              competency_codes: [],
              concepts: [],
              concept_count: 2,
              periods: 8,
            },
          ],
        },
      ],
      outcomes: [
        {
          id: 1,
          code: 'LO1',
          type: 'learning_outcome',
          parent_id: null,
          description: 'Differentiate between kharif and rabi crops.',
          objective: null,
          chapter: 'Crop Production and Management',
          outcome: null,
          assessment_tool: null,
          children: [],
        },
      ],
    },
    semantic: {
      md_content: 'A'.repeat(1600),
      total_concepts: 2,
      full_intelegance_json: {
        concepts: [{ concept: { concept_name: 'Kharif and Rabi Crops' } }, { concept: { concept_name: 'Ploughing and Tilling' } }],
      },
    },
    coherenceMap: {
      meta: {
        sub_institute_id: 1,
        subject_id: 3975,
        standard_id: 41,
        subject_name: 'Science',
        standard_name: '8',
        syear: 2026,
        curriculum_id: 1,
        curriculum_name: 'Science Class 8',
        board: 'CBSE',
        topic_level_available: true,
      },
      nodes: [],
      edges: [
        {
          id: 'e1',
          source: 'concept:101',
          target: 'concept:102',
          kind: 'prerequisite',
          status: 'approved',
          tagged_by: 'human',
          relation_id: 1,
          source_table: 'concept',
          relation_type: 'prerequisite',
          link_type: null,
          confidence: 1,
          note: null,
          explanation: null,
        },
        {
          id: 'e2',
          source: 'concept:999',
          target: 'concept:888',
          kind: 'prerequisite',
          status: 'approved',
          tagged_by: 'human',
          relation_id: 2,
          source_table: 'concept',
          relation_type: 'prerequisite',
          link_type: null,
          confidence: 1,
          note: null,
          explanation: null,
        },
      ],
      stats: {
        units: 1,
        chapters: 1,
        topics: 2,
        concepts: 2,
        prerequisite_edges: 2,
        cross_curricular_edges: 0,
        approved: 2,
        draft: 0,
        roots: 1,
        isolated: 0,
        max_depth: 1,
        acyclic: true,
        cycle_nodes: [],
      },
    },
    contentCategories: {
      Videos: [
        {
          id: 50,
          title: 'Intro video',
          description: null,
          filename: 'intro.mp4',
          url: 'https://cdn.example.com/intro.mp4',
          file_type: 'mp4',
          content_category: 'Recorded Videos',
          created_at: '2026-10-01 10:00:00',
        },
      ],
      'Teacher Training': [
        {
          id: 51,
          title: 'Teacher guide',
          description: null,
          filename: 'guide.pdf',
          url: null,
          file_type: 'pdf',
          content_category: 'Teacher Training',
          created_at: '2026-10-01 10:00:00',
        },
      ],
    },
  });

  assert.equal(report.overallStatus, 'ready');
  assert.equal(report.boardLabel, 'CBSE curriculum');
  assert.equal(report.existingClassroomVideoCount, 1);
  assert.equal(report.items.find((i) => i.key === 'prerequisites')?.count, 1);
  assert.equal(report.items.find((i) => i.key === 'classroomResources')?.count, 1);
});

test('assessChapterSourceReadiness marks insufficient when both textbook and concepts are missing', () => {
  const report = assessChapterSourceReadiness({
    chapter: makeChapter({ concepts: [], topics: [] }),
    curriculum: null,
    semantic: null,
    coherenceMap: null,
    contentCategories: {},
  });

  assert.equal(report.overallStatus, 'insufficient');
  assert.equal(report.items.find((i) => i.key === 'textbook')?.status, 'missing');
  assert.equal(report.items.find((i) => i.key === 'conceptIntelligence')?.status, 'missing');
});

test('project status helpers enforce active and draft rules', () => {
  assert.equal(statusLabelForVideoProject('plan_ready'), 'Plan draft ready');
  assert.equal(isActiveVideoGeneration('rendering'), true);
  assert.equal(isActiveVideoGeneration('ready'), false);
  assert.equal(canDeleteVideoDraft('published'), false);
  assert.equal(canDeleteVideoDraft('rendering'), false);
  assert.equal(canDeleteVideoDraft('plan_ready'), true);
  assert.match(estimateComplexityDuration(makeChapter()), /2 concepts/);
});

