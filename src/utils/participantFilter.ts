import { EvaluationResponse, Feedback, Registration } from '../types';

/**
 * Returns true if a registration record is a legacy synthetic dummy record
 * previously inserted by Excel/CSV evaluation imports.
 */
export function isImportedDummyParticipant(
  record: Pick<Registration, 'personnelId' | 'name' | 'email' | 'source'> | null | undefined
): boolean {
  if (!record) return false;
  const pid = String(record.personnelId || '').trim().toUpperCase();
  const name = String(record.name || '').trim();
  const email = String(record.email || '').trim().toLowerCase();

  if (pid.startsWith('IMP-')) return true;
  if (name.startsWith('ผู้ประเมินนำเข้า')) return true;
  if (email.startsWith('imported.')) return true;
  if (record.source === 'imported') return true;
  return false;
}

export interface UnifiedEvaluationRecord {
  id: string;
  courseId: string;
  name: string;
  personnelId: string;
  email: string;
  department: string;
  feedback: Feedback;
  source: 'organic' | 'imported';
  origin: 'registration' | 'evaluation_response' | 'legacy_dummy';
}

export function normalizeEvaluationResponseToUnified(ev: EvaluationResponse): UnifiedEvaluationRecord {
  const feedback: Feedback = ev.feedback || {
    satisfaction: ev.satisfaction,
    recommendation: ev.recommendation,
    comments: ev.comments,
    part2Before: ev.part2Before,
    part2After: ev.part2After,
    answers: ev.answers,
    affiliation: ev.department,
    submittedAt: ev.importedAt,
    source: ev.source || 'imported',
    importedAt: ev.importedAt
  };

  return {
    id: ev.id,
    courseId: ev.courseId,
    name: ev.respondentName || 'ผู้ตอบแบบประเมินนำเข้า',
    personnelId: ev.personnelId || '-',
    email: ev.respondentEmail || '',
    department: ev.department || 'ไม่ระบุสังกัด',
    feedback: {
      ...feedback,
      satisfaction: feedback.satisfaction ?? ev.satisfaction,
      recommendation: feedback.recommendation ?? ev.recommendation,
      comments: feedback.comments ?? ev.comments,
      part2Before: feedback.part2Before ?? ev.part2Before,
      part2After: feedback.part2After ?? ev.part2After,
      answers: feedback.answers ?? ev.answers,
      affiliation: feedback.affiliation || ev.department
    },
    source: ev.source || 'imported',
    origin: 'evaluation_response'
  };
}
