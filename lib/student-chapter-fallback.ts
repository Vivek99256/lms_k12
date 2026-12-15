import type { Chapter } from '@/app/course-master/data/chapters';
import type { LmsSubject } from '@/app/course-master/data/lmsCourses';

export function getStudentChapterFallback(subject: LmsSubject | null): Chapter[] {
  if (!subject) return [];

  const source = Array.isArray(subject?.chapters) ? subject.chapters : [];
  const subjectId = String(subject.subject_id);

  return source.map((chapter, index) => {
    const id = String(chapter.chapter_id ?? chapter.id ?? index + 1);
    const concepts = (chapter.concepts ?? []).map((concept, conceptIndex) => ({
      id: String(concept.concept_id ?? `${id}-${conceptIndex + 1}`),
      title: concept.concept_name || `Concept ${conceptIndex + 1}`,
      description: concept.concept_description ?? '',
      topicId: null,
    }));

    return {
      id,
      courseId: subjectId,
      number: Number(chapter.sort_order) || index + 1,
      title: chapter.chapter_name || `Chapter ${index + 1}`,
      content_categories: chapter.content_categories,
      concepts: concepts.length > 0 ? concepts : undefined,
      teachingMethodologies: [],
      resources: {
        teacherResource: Number(chapter.total_OER_content) || 0,
        lessonPlanning: Number(chapter.total_triz_content) || 0,
        chapterMapping: 0,
        hspContent: 0,
        questions: Number(chapter.total_content) || 0,
      },
    };
  });
}
