'use client';

import { useEffect, useState } from 'react';

type Teacher = { teacher_id: number; name: string };

type Props = {
  baseUrl: string;
  headers: HeadersInit;
  subInstituteId: string;
  syear: string;
  standardId: string;
  subjectId: string;
  divisionId: string;
  currentUserId: string;
  value: string;
  onChange: (teacherId: string) => void;
  className?: string;
};

/** The teachers the school has mapped to this class and subject; the server refuses anyone else. */
export function LessonTeacherSelect({ baseUrl, headers, subInstituteId, syear, standardId, subjectId, divisionId, currentUserId, value, onChange, className }: Props) {
  const [teachers, setTeachers] = useState<Teacher[] | null>(null);
  const [failed, setFailed] = useState(false);
  const headerKey = JSON.stringify(headers);

  useEffect(() => {
    if (!baseUrl || !subInstituteId || !standardId || !subjectId) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ sub_institute_id: subInstituteId, standard_id: standardId, subject_id: subjectId });
    if (syear) params.set('syear', syear);
    if (divisionId) params.set('division_id', divisionId);

    (async () => {
      try {
        const response = await fetch(`${baseUrl}/api/intelligence/lesson-plan-lookup/teachers?${params}`, {
          headers: JSON.parse(headerKey) as HeadersInit,
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload?.status === false) throw new Error('teachers');
        setFailed(false);
        setTeachers(Array.isArray(payload?.data) ? payload.data : []);
      } catch (error) {
        if ((error as Error)?.name !== 'AbortError') {
          setFailed(true);
          setTeachers([]);
        }
      }
    })();

    return () => controller.abort();
  }, [baseUrl, headerKey, subInstituteId, syear, standardId, subjectId, divisionId]);

  // Keep the choice valid: yourself if you teach this class, the only teacher if there is one, otherwise a person picks.
  useEffect(() => {
    if (teachers === null) return;
    const ids = teachers.map((t) => String(t.teacher_id));
    if (ids.includes(value)) return;
    const next = ids.includes(currentUserId) ? currentUserId : ids.length === 1 ? ids[0] : '';
    if (next !== value) onChange(next);
  }, [teachers, value, currentUserId, onChange]);

  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">Teacher</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className={className}>
        <option value="">{teachers === null ? 'Choose a subject first' : 'Select a teacher'}</option>
        {(teachers ?? []).map((teacher) => (
          <option key={teacher.teacher_id} value={String(teacher.teacher_id)}>{teacher.name}</option>
        ))}
      </select>
      {teachers !== null && teachers.length === 0 ? (
        <span className="mt-1 block text-sm">
          {failed ? 'Could not load teachers. Close and try again.' : 'No teacher is mapped to this class and subject. Add one in the teacher mapping screen.'}
        </span>
      ) : null}
    </label>
  );
}
