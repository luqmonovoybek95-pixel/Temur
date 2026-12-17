import type { Group, Subject, Teacher, TimetableLesson, UserAccount } from '../types';

export function resolveTeacherEntity(
  teachers: Teacher[],
  currentUser?: UserAccount | null,
  currentTeacherId?: string,
  currentTeacherName?: string
): Teacher | undefined {
  const loginLower = currentUser?.login?.trim().toLowerCase();
  const nameLower = (currentTeacherName || currentUser?.fullName || '').trim().toLowerCase();
  return (
    (currentTeacherId ? teachers.find((t) => t.id === currentTeacherId) : undefined) ||
    (currentUser?.linkedEntityId
      ? teachers.find((t) => t.id === currentUser.linkedEntityId)
      : undefined) ||
    (loginLower
      ? teachers.find((t) => (t.login || '').trim().toLowerCase() === loginLower)
      : undefined) ||
    (nameLower
      ? teachers.find((t) => t.fullName.trim().toLowerCase() === nameLower)
      : undefined)
  );
}

export function getTeacherAssignedScope(opts: {
  groups: Group[];
  subjects: Subject[];
  teachers: Teacher[];
  timetable: TimetableLesson[];
  currentUser?: UserAccount | null;
  currentTeacherId?: string;
  currentTeacherName?: string;
}): {
  teacherEntity?: Teacher;
  assignedGroups: Group[];
  assignedSubjects: Subject[];
} {
  const { groups, subjects, teachers, timetable, currentUser, currentTeacherId, currentTeacherName } =
    opts;

  const teacherEntity = resolveTeacherEntity(
    teachers,
    currentUser,
    currentTeacherId,
    currentTeacherName
  );
  const teacherId = teacherEntity?.id || currentTeacherId || currentUser?.linkedEntityId || '';
  const teacherNameLower = (
    teacherEntity?.fullName ||
    currentTeacherName ||
    currentUser?.fullName ||
    ''
  )
    .trim()
    .toLowerCase();

  const matchesName = (name?: string) =>
    Boolean(teacherNameLower && name && name.trim().toLowerCase() === teacherNameLower);

  const lessonMatchesTeacher = (l: TimetableLesson) =>
    (teacherId && l.teacherId === teacherId) ||
    matchesName(l.teacherName) ||
    matchesName(l.splitSecondaryTeacher);

  const subjectMatchesTeacher = (s: Subject) =>
    (teacherId && Array.isArray(s.teacherIds) && s.teacherIds.includes(teacherId)) ||
    (Array.isArray(s.teacherNames) && s.teacherNames.some((n) => matchesName(n)));

  const assignedSubjects = subjects.filter((s) => {
    if (teacherEntity?.subjectIds?.includes(s.id)) return true;
    if (subjectMatchesTeacher(s)) return true;
    return timetable.some((l) => l.subjectId === s.id && lessonMatchesTeacher(l));
  });

  const assignedGroups = groups.filter((g) => {
    if (teacherEntity?.groupIds?.includes(g.id)) return true;
    if (g.curatorTeacherId && teacherId && g.curatorTeacherId === teacherId) return true;
    if (matchesName(g.curatorName)) return true;
    if (timetable.some((l) => l.groupId === g.id && lessonMatchesTeacher(l))) return true;
    return subjects.some(
      (s) =>
        subjectMatchesTeacher(s) &&
        (!Array.isArray(s.groupIds) || s.groupIds.length === 0 || s.groupIds.includes(g.id))
    );
  });

  return {
    teacherEntity,
    assignedGroups,
    assignedSubjects,
  };
}
