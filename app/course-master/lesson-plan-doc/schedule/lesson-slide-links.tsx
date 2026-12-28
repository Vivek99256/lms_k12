import Link from 'next/link';
import { lessonSlidesHref, type LessonStudySlides } from '@/lib/course-master/lesson-schedule';

const LINK = 'rounded-sm font-medium text-primary underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring';

/** The lesson's name, opening the study deck at its first slide. Plain text when the lesson has no slides. */
export function LessonTitle({ title, study, today }: { title: string; study?: LessonStudySlides; today?: boolean }) {
  const href = study ? lessonSlidesHref(study, { onlyLesson: today }) : null;
  return href ? <Link href={href} className={LINK}>{title}</Link> : <>{title}</>;
}

/**
 * The slide numbers of a lesson and a link to each of its concepts, all into the study deck. Today's lesson opens restricted to its own slides.
 * With no matching slide the reason is shown and nothing else is linked.
 */
export function LessonSlideLinks({ study, today }: { study?: LessonStudySlides; today?: boolean }) {
  if (!study) return null;
  const first = lessonSlidesHref(study, { onlyLesson: today });
  if (!first) return <p className="mt-1 text-xs text-muted-foreground">{study.message ?? 'No slides are available for this lesson.'}</p>;
  return (
    <div className="mt-1 space-y-1 text-xs">
      <p className="text-foreground">
        <Link href={first} className={LINK}>
          {study.slides.length === 1 ? 'Slide' : 'Slides'} {study.range}
        </Link>
        {today ? <span className="text-muted-foreground"> · this lesson only</span> : null}
      </p>
      {study.concepts.length > 0 ? (
        <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Concepts in this lesson">
          {study.concepts.map((c) => (
            <li key={`${c.name}-${c.slide}`}>
              <Link href={lessonSlidesHref(study, { slide: c.slide, onlyLesson: today }) ?? first} className={LINK}>
                {c.name}
              </Link>
              <span className="text-muted-foreground"> · slide {c.slide}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
