import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { doc, writeBatch } from 'firebase/firestore';
import { db, cleanForFirestore, handleFirestoreError, OperationType } from '../firebase';
import { Course, EvaluationConfig, EvaluationResponse, Feedback, Personnel, Registration } from '../types';
import {
  autoDetectColumnMapping,
  buildSafeRegistrationId,
  downloadEvaluationTemplate,
  EvaluationColumnMapping,
  parseEvaluationSpreadsheet,
  ParsedSpreadsheet,
  parseScore1to5,
  validateEvaluationRows
} from '../utils/evaluationImport';
import { isImportedDummyParticipant } from '../utils/participantFilter';

export interface EvaluationImportResult {
  courseId: string;
  courseTitle: string;
  importedCount: number;
  updatedExistingCount: number;
  replacedRemovedCount: number;
  skippedInvalidCount: number;
  skippedDuplicateCount: number;
  mode: 'append' | 'replace';
  predictedAvgSatisfaction: number;
}

interface EvaluationImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  course: Course;
  evaluationConfig: EvaluationConfig;
  registrations: Registration[];
  evaluationResponses: EvaluationResponse[];
  personnel: Personnel[];
  onImportComplete: (result: EvaluationImportResult) => void;
}

export const EvaluationImportModal: React.FC<EvaluationImportModalProps> = ({
  isOpen,
  onClose,
  course,
  evaluationConfig,
  registrations,
  evaluationResponses,
  personnel,
  onImportComplete
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string>('');
  const [parsedSheet, setParsedSheet] = useState<ParsedSpreadsheet | null>(null);
  const [mapping, setMapping] = useState<EvaluationColumnMapping>({
    emailCol: '',
    nameCol: '',
    departmentCol: '',
    part2BeforeCol: '',
    part2AfterCol: '',
    ratingCols: [],
    recommendationCol: '',
    commentsCol: ''
  });

  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [skipInFileDuplicates, setSkipInFileDuplicates] = useState<boolean>(true);
  const [showInvalidDetails, setShowInvalidDetails] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [submitError, setSubmitError] = useState('');

  const part3Questions = evaluationConfig.part3Questions || [];
  const ratingQuestions = useMemo(
    () => part3Questions.filter(q => q.type === 'rating'),
    [part3Questions]
  );

  const existingImportedCount = useMemo(
    () =>
      evaluationResponses.filter(ev => ev.courseId === course.id).length,
    [evaluationResponses, course.id]
  );

  const genuineCourseRegistrations = useMemo(
    () => registrations.filter(r => r.courseId === course.id && !isImportedDummyParticipant(r)),
    [registrations, course.id]
  );

  const validation = useMemo(() => {
    if (!parsedSheet) return null;
    return validateEvaluationRows(
      parsedSheet.rows,
      mapping,
      course.id,
      genuineCourseRegistrations,
      personnel,
      part3Questions
    );
  }, [parsedSheet, mapping, course.id, genuineCourseRegistrations, personnel, part3Questions]);

  const rowsToWrite = useMemo(() => {
    if (!validation) return [];
    return skipInFileDuplicates
      ? validation.validRows.filter(r => !r.inFileDuplicate)
      : validation.validRows;
  }, [validation, skipInFileDuplicates]);

  const predictedImportAvg = useMemo(() => {
    if (rowsToWrite.length === 0) return 0;
    const sum = rowsToWrite.reduce((acc, r) => acc + r.satisfaction, 0);
    return Number((sum / rowsToWrite.length).toFixed(2));
  }, [rowsToWrite]);

  if (!isOpen) return null;

  const resetFileState = () => {
    setParsedSheet(null);
    setParseError('');
    setSubmitError('');
    setShowInvalidDetails(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setParsing(true);
    setParseError('');
    setSubmitError('');
    setShowInvalidDetails(false);

    try {
      const sheet = await parseEvaluationSpreadsheet(file);
      const detected = autoDetectColumnMapping(sheet.headers, sheet.rows, part3Questions);
      setParsedSheet(sheet);
      setMapping(detected);
    } catch (err) {
      setParsedSheet(null);
      setParseError(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบรูปแบบไฟล์อีกครั้ง');
    } finally {
      setParsing(false);
    }
  };

  const toggleRatingColumn = (header: string) => {
    setMapping(prev => {
      const exists = prev.ratingCols.some(rc => rc.header === header);
      if (exists) {
        return {
          ...prev,
          ratingCols: prev.ratingCols.filter(rc => rc.header !== header)
        };
      }
      return {
        ...prev,
        ratingCols: [...prev.ratingCols, { header, targetQuestionId: '__overall__' }]
      };
    });
  };

  const updateRatingTargetQuestion = (header: string, targetQuestionId: string) => {
    setMapping(prev => ({
      ...prev,
      ratingCols: prev.ratingCols.map(rc =>
        rc.header === header ? { ...rc, targetQuestionId } : rc
      )
    }));
  };

  const headerLooksNumeric1to5 = (header: string): boolean => {
    if (!parsedSheet || parsedSheet.rows.length === 0) return false;
    const sample = parsedSheet.rows.slice(0, 12);
    let nonEmpty = 0;
    let valid = 0;
    for (const row of sample) {
      const p = parseScore1to5(row[header]);
      if (p.kind !== 'empty') {
        nonEmpty++;
        if (p.kind === 'valid') valid++;
      }
    }
    return nonEmpty > 0 && valid / nonEmpty >= 0.6;
  };

  const handleConfirmImport = async () => {
    if (!parsedSheet || !validation) return;
    if (mapping.ratingCols.length === 0) {
      setSubmitError('กรุณาเลือกอย่างน้อย 1 คอลัมน์ที่เป็นคะแนนความพึงพอใจ (1–5)');
      return;
    }
    if (rowsToWrite.length === 0) {
      setSubmitError('ไม่พบแถวข้อมูลที่ผ่านการตรวจสอบความถูกต้องสำหรับบันทึก');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    setProgressText('กำลังเตรียมข้อมูลสำหรับบันทึกเข้าสู่ระบบ...');

    const nowIso = new Date().toISOString();
    const batchTag = Date.now().toString(36);

    const personnelByEmail = new Map<string, Personnel>();
    for (const p of personnel) {
      if (p.email) personnelByEmail.set(p.email.toLowerCase().trim(), p);
    }

    const courseRegsByEmail = new Map<string, Registration>();
    for (const r of genuineCourseRegistrations) {
      if (r.email) {
        courseRegsByEmail.set(r.email.toLowerCase().trim(), r);
      }
    }

    try {
      type BatchOp =
        | { kind: 'set'; id: string; data: Record<string, unknown> }
        | { kind: 'delete'; id: string };

      const ops: BatchOp[] = [];
      let replacedRemovedCount = 0;
      let matchedRegPreviewCount = 0;
      let newlyCreatedCount = 0;

      // In "replace" mode, delete ONLY isolated imported evaluation_responses for this course (never touch registrations!)
      if (importMode === 'replace') {
        const previouslyImported = evaluationResponses.filter(ev => ev.courseId === course.id);
        for (const prevEval of previouslyImported) {
          ops.push({ kind: 'delete', id: prevEval.id });
          replacedRemovedCount++;
        }
      }

      const usedDocIdsInBatch = new Set<string>();

      for (const row of rowsToWrite) {
        const feedbackPayload: Feedback = {
          satisfaction: row.satisfaction,
          submittedAt: nowIso,
          source: 'imported',
          importedAt: nowIso,
          ...(row.recommendation !== undefined ? { recommendation: row.recommendation } : {}),
          ...(row.part2Before !== undefined ? { part2Before: row.part2Before } : {}),
          ...(row.part2After !== undefined ? { part2After: row.part2After } : {}),
          ...(row.comments ? { comments: row.comments } : {}),
          ...(row.department ? { affiliation: row.department } : {}),
          ...(Object.keys(row.answers).length > 0 ? { answers: row.answers } : {})
        };

        const existingReg = row.matchedEmail ? courseRegsByEmail.get(row.matchedEmail) : undefined;
        if (existingReg) {
          matchedRegPreviewCount++;
        }
        const matchedPerson = row.matchedEmail ? personnelByEmail.get(row.matchedEmail) : undefined;

        const baseSuffix = row.matchedEmail
          ? `${row.matchedEmail.replace(/\./g, '_')}${row.inFileDuplicate ? `_dup${row.rowIndex}_${batchTag}` : ''}`
          : `eval_${batchTag}_${row.rowIndex}`;

        let evalId = buildSafeRegistrationId(course.id, baseSuffix);
        if (usedDocIdsInBatch.has(evalId)) {
          evalId = buildSafeRegistrationId(course.id, `${baseSuffix}_${row.rowIndex}_${batchTag}`);
        }
        usedDocIdsInBatch.add(evalId);

        const resolvedPersonnelId = matchedPerson?.id || existingReg?.personnelId || '';
        const resolvedName =
          (row.name && !row.name.startsWith('ผู้ประเมินนำเข้า') ? row.name : '') ||
          matchedPerson?.name ||
          existingReg?.name ||
          `ผู้ตอบแบบประเมิน #${row.rowIndex}`;
        const resolvedDept =
          row.department ||
          matchedPerson?.department ||
          existingReg?.department ||
          'ไม่ระบุสังกัด (นำเข้า)';

        const evaluationDoc: EvaluationResponse = {
          id: evalId,
          courseId: course.id,
          ...(row.matchedEmail ? { respondentEmail: row.matchedEmail } : {}),
          respondentName: resolvedName.slice(0, 200),
          ...(resolvedPersonnelId ? { personnelId: resolvedPersonnelId.slice(0, 80) } : {}),
          department: resolvedDept.slice(0, 300),
          satisfaction: row.satisfaction,
          ...(row.recommendation !== undefined ? { recommendation: row.recommendation } : {}),
          ...(row.part2Before !== undefined ? { part2Before: row.part2Before } : {}),
          ...(row.part2After !== undefined ? { part2After: row.part2After } : {}),
          ...(row.comments ? { comments: row.comments } : {}),
          ...(Object.keys(row.answers).length > 0 ? { answers: row.answers } : {}),
          feedback: feedbackPayload,
          source: 'imported',
          ...(row.rawIdentifier && !row.matchedEmail ? { originalIdentifier: row.rawIdentifier } : {}),
          importedAt: nowIso
        };

        ops.push({
          kind: 'set',
          id: evalId,
          data: cleanForFirestore(evaluationDoc) as unknown as Record<string, unknown>
        });
        newlyCreatedCount++;
      }

      // Commit strictly to evaluation_responses in batches <= 400 operations
      const CHUNK_SIZE = 400;
      const totalChunks = Math.max(1, Math.ceil(ops.length / CHUNK_SIZE));

      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const chunkIndex = Math.floor(i / CHUNK_SIZE) + 1;
        setProgressText(`กำลังบันทึกผลประเมินเข้าฐานข้อมูล... (ชุดที่ ${chunkIndex} / ${totalChunks})`);
        const batch = writeBatch(db);
        const chunk = ops.slice(i, i + CHUNK_SIZE);

        for (const op of chunk) {
          const ref = doc(db, 'evaluation_responses', op.id);
          if (op.kind === 'delete') {
            batch.delete(ref);
          } else {
            batch.set(ref, op.data);
          }
        }

        await batch.commit();
      }

      const skippedDuplicateCount = skipInFileDuplicates ? validation.inFileDuplicateCount : 0;

      onImportComplete({
        courseId: course.id,
        courseTitle: course.title,
        importedCount: newlyCreatedCount,
        updatedExistingCount: matchedRegPreviewCount,
        replacedRemovedCount,
        skippedInvalidCount: validation.invalidRows.length,
        skippedDuplicateCount,
        mode: importMode,
        predictedAvgSatisfaction: predictedImportAvg
      });
      onClose();
    } catch (err) {
      console.error('Evaluation import write error:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, 'evaluation_responses');
      } catch (wrapped) {
        setSubmitError(
          `บันทึกข้อมูลไม่สำเร็จ: ${wrapped instanceof Error ? wrapped.message : 'กรุณาตรวจสอบสิทธิ์แอดมินและรูปแบบข้อมูลอีกครั้ง'}`
        );
      }
    } finally {
      setSubmitting(false);
      setProgressText('');
    }
  };

  return (
    <div className="fixed inset-0 z-[999] bg-[#2E1F47]/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#FAF8F5] rounded-3xl border border-[#E9E4F5] shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in duration-200">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#E9E4F5] flex items-start justify-between gap-4 bg-[#F5F3FF] text-[#2E1F47]">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#7C3AED] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Upload className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-block w-5 h-0.5 bg-[#FB923C] rounded-full" aria-hidden="true" />
                <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#7C3AED]">
                  External Evaluation Import
                </span>
              </div>
              <h3 className="text-lg font-extrabold text-[#2E1F47]">
                นำเข้าผลประเมินจาก <span className="text-[#EA580C]">Excel / CSV</span>
              </h3>
              <p className="text-xs text-[#64748B] font-medium">
                หลักสูตร: <span className="font-bold text-[#2E1F47]">{course.title}</span> (จัดเก็บแยกเฉพาะผลประเมิน ไม่กระทบรายชื่อผู้ลงทะเบียน)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadEvaluationTemplate(course.title, part3Questions)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DDD6FE] bg-white hover:bg-[#EDE9FE] text-[#2E1F47] text-xs font-bold transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#7C3AED]" />
              <span>ดาวน์โหลดไฟล์ตัวอย่าง (.csv)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="p-2 rounded-full border border-[#DDD6FE] bg-white hover:bg-[#EDE9FE] text-[#2E1F47] transition cursor-pointer disabled:opacity-40"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* File Dropzone */}
          <div
            onDragOver={e => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={e => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0] || null;
              handleFileSelected(file);
            }}
            className={`rounded-3xl border-2 border-dashed p-6 transition ${
              isDragging
                ? 'border-[#7C3AED] bg-[#EDE9FE]/70'
                : parsedSheet
                ? 'border-emerald-300 bg-emerald-50/50'
                : 'border-[#DDD6FE] bg-white hover:border-[#8B5CF6]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={e => handleFileSelected(e.target.files?.[0] || null)}
            />

            {parsing ? (
              <div className="flex flex-col items-center justify-center py-4 gap-2 text-[#2E1F47]">
                <Loader2 className="h-7 w-7 animate-spin text-[#7C3AED]" />
                <p className="text-xs font-bold">กำลังอ่านและถอดรหัสไฟล์ภาษาไทย...</p>
              </div>
            ) : !parsedSheet ? (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 text-center sm:text-left">
                  <div className="w-12 h-12 rounded-2xl bg-[#F3F0FF] text-[#7C3AED] border border-[#DDD6FE] flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-[#2E1F47]">
                      ลากไฟล์ผลประเมินมาวางที่นี่ หรือเลือกไฟล์จากเครื่อง
                    </p>
                    <p className="text-xs text-[#64748B]">
                      รองรับไฟล์ <span className="font-bold text-[#2E1F47]">.xlsx, .xls, .csv</span> (รองรับภาษาไทย UTF-8 และ Windows-874 จาก Google Forms / Excel)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold shadow-xs transition shrink-0 cursor-pointer"
                >
                  เลือกไฟล์จากเครื่อง
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <CheckCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-[#2E1F47]">
                      {parsedSheet.fileName}
                      <span className="ml-2 text-[11px] font-semibold text-[#64748B]">
                        (แผ่นงาน: {parsedSheet.sheetName})
                      </span>
                    </p>
                    <p className="text-xs text-emerald-700 font-bold tabular-nums">
                      ตรวจพบข้อมูลทั้งหมด {parsedSheet.rows.length} แถว • {parsedSheet.headers.length} คอลัมน์
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-full border border-[#DDD6FE] bg-white hover:bg-[#F3F0FF] text-[#2E1F47] text-xs font-bold transition cursor-pointer"
                  >
                    เปลี่ยนไฟล์
                  </button>
                  <button
                    type="button"
                    onClick={resetFileState}
                    className="px-3.5 py-2 rounded-full border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold transition cursor-pointer"
                  >
                    ล้างไฟล์
                  </button>
                </div>
              </div>
            )}
          </div>

          {parseError && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-rose-800">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs font-semibold leading-relaxed">{parseError}</div>
            </div>
          )}

          {/* Column Mapping & Preview */}
          {parsedSheet && validation && (
            <>
              {/* Step 1: Column Mapping */}
              <div className="bg-white border border-[#E9E4F5] rounded-3xl p-5 space-y-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-[#E9E4F5] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-4 h-0.5 bg-[#FB923C] rounded-full" aria-hidden="true" />
                      <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#7C3AED]">
                        Column Mapping
                      </span>
                    </div>
                    <h4 className="text-sm font-extrabold text-[#2E1F47] mt-0.5">
                      ตรวจสอบและจับคู่คอลัมน์จากไฟล์อัปโหลด
                    </h4>
                  </div>
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    ระบบตรวจจับให้อัตโนมัติ สามารถปรับเปลี่ยนได้
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Email / Identifier */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#2E1F47] block">
                      อีเมลผู้ตอบ / รหัสอ้างอิง <span className="text-[#64748B] font-normal">(ไม่บังคับ)</span>
                    </label>
                    <select
                      value={mapping.emailCol}
                      onChange={e => setMapping(prev => ({ ...prev, emailCol: e.target.value }))}
                      className="w-full bg-[#FAF8F5] border border-[#E9E4F5] p-2.5 rounded-2xl text-xs font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                    >
                      <option value="">-- ไม่ระบุ (อ้างอิงจากชื่อ/ลำดับ) --</option>
                      {parsedSheet.headers.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Department */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#2E1F47] block">
                      สังกัด / คณะ / หน่วยงาน <span className="text-[#64748B] font-normal">(ไม่บังคับ)</span>
                    </label>
                    <select
                      value={mapping.departmentCol}
                      onChange={e => setMapping(prev => ({ ...prev, departmentCol: e.target.value }))}
                      className="w-full bg-[#FAF8F5] border border-[#E9E4F5] p-2.5 rounded-2xl text-xs font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                    >
                      <option value="">-- ไม่ระบุ --</option>
                      {parsedSheet.headers.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Respondent Name */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#2E1F47] block">
                      ชื่อผู้ประเมิน <span className="text-[#64748B] font-normal">(ไม่บังคับ)</span>
                    </label>
                    <select
                      value={mapping.nameCol}
                      onChange={e => setMapping(prev => ({ ...prev, nameCol: e.target.value }))}
                      className="w-full bg-[#FAF8F5] border border-[#E9E4F5] p-2.5 rounded-2xl text-xs font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                    >
                      <option value="">-- ไม่ระบุ (ดึงจากฐานข้อมูลหรือใช้ชื่อผู้ตอบ) --</option>
                      {parsedSheet.headers.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Recommendation */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#2E1F47] block">
                      คะแนนแนะนำต่อ (1–5) <span className="text-[#64748B] font-normal">(ไม่บังคับ)</span>
                    </label>
                    <select
                      value={mapping.recommendationCol}
                      onChange={e => setMapping(prev => ({ ...prev, recommendationCol: e.target.value }))}
                      className="w-full bg-[#FAF8F5] border border-[#E9E4F5] p-2.5 rounded-2xl text-xs font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                    >
                      <option value="">-- ไม่มีคอลัมน์แนะนำต่อ --</option>
                      {parsedSheet.headers.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Part 2 Before */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#2E1F47] block">
                      ความรู้ก่อนอบรม (1–5) <span className="text-[#64748B] font-normal">(ไม่บังคับ)</span>
                    </label>
                    <select
                      value={mapping.part2BeforeCol}
                      onChange={e => setMapping(prev => ({ ...prev, part2BeforeCol: e.target.value }))}
                      className="w-full bg-[#FAF8F5] border border-[#E9E4F5] p-2.5 rounded-2xl text-xs font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                    >
                      <option value="">-- ไม่ระบุ --</option>
                      {parsedSheet.headers.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Part 2 After */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#2E1F47] block">
                      ความรู้หลังอบรม (1–5) <span className="text-[#64748B] font-normal">(ไม่บังคับ)</span>
                    </label>
                    <select
                      value={mapping.part2AfterCol}
                      onChange={e => setMapping(prev => ({ ...prev, part2AfterCol: e.target.value }))}
                      className="w-full bg-[#FAF8F5] border border-[#E9E4F5] p-2.5 rounded-2xl text-xs font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                    >
                      <option value="">-- ไม่ระบุ --</option>
                      {parsedSheet.headers.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Open-ended Comments */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#2E1F47] block">
                    ข้อเสนอแนะ / ความคิดเห็นเพิ่มเติม <span className="text-[#64748B] font-normal">(ไม่บังคับ)</span>
                  </label>
                  <select
                    value={mapping.commentsCol}
                    onChange={e => setMapping(prev => ({ ...prev, commentsCol: e.target.value }))}
                    className="w-full bg-[#FAF8F5] border border-[#E9E4F5] p-2.5 rounded-2xl text-xs font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                  >
                    <option value="">-- ไม่มีคอลัมน์ข้อเสนอแนะ --</option>
                    {parsedSheet.headers.map(h => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>

                {/* Multi-column Rating Mapper */}
                <div className="space-y-2.5 pt-2 border-t border-[#E9E4F5]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-[#2E1F47]">
                      คอลัมน์คะแนนความพึงพอใจ (ระดับ 1–5) <span className="text-[#EA580C]">* เลือกได้หลายข้อคำถาม</span>
                    </label>
                    <span className="text-[11px] text-[#64748B]">
                      ระบบจะคำนวณค่าเฉลี่ยจากคอลัมน์ที่เลือกเป็นคะแนนความพึงพอใจรวมต่อคน
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                    {parsedSheet.headers.map(header => {
                      const activeItem = mapping.ratingCols.find(rc => rc.header === header);
                      const isNumeric = headerLooksNumeric1to5(header);

                      return (
                        <div
                          key={header}
                          className={`rounded-2xl border p-2.5 transition flex flex-col gap-2 ${
                            activeItem
                              ? 'border-[#8B5CF6] bg-[#F5F3FF]'
                              : 'border-[#E9E4F5] bg-[#FAF8F5]'
                          }`}
                        >
                          <label className="flex items-start gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={Boolean(activeItem)}
                              onChange={() => toggleRatingColumn(header)}
                              className="mt-0.5 rounded text-[#7C3AED] focus:ring-[#7C3AED] cursor-pointer"
                            />
                            <div className="flex-1 min-w-0">
                              <span className="text-xs font-bold text-[#2E1F47] break-words block">
                                {header}
                              </span>
                              {isNumeric && (
                                <span className="inline-block text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full mt-1">
                                  ตรวจพบตัวเลข 1–5
                                </span>
                              )}
                            </div>
                          </label>

                          {activeItem && (
                            <select
                              value={activeItem.targetQuestionId}
                              onChange={e => updateRatingTargetQuestion(header, e.target.value)}
                              className="w-full bg-white border border-[#DDD6FE] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[#2E1F47] focus:outline-none focus:border-[#7C3AED]"
                            >
                              <option value="__overall__">รวมในค่าเฉลี่ยความพึงพอใจโดยรวม</option>
                              {ratingQuestions.map((q, idx) => (
                                <option key={q.id} value={q.id}>
                                  เชื่อมหัวข้อที่ {idx + 1}: {q.text}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Step 2: Import Mode */}
              <div className="bg-white border border-[#E9E4F5] rounded-3xl p-5 space-y-3 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-4 h-0.5 bg-[#FB923C] rounded-full" aria-hidden="true" />
                  <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#7C3AED]">
                    Import Mode
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label
                    className={`p-3.5 rounded-2xl border cursor-pointer transition flex items-start gap-3 ${
                      importMode === 'append'
                        ? 'border-[#7C3AED] bg-[#F5F3FF]'
                        : 'border-[#E9E4F5] bg-[#FAF8F5] hover:border-[#DDD6FE]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'append'}
                      onChange={() => setImportMode('append')}
                      className="mt-1 text-[#7C3AED] focus:ring-[#7C3AED]"
                    />
                    <div className="space-y-0.5">
                      <span className="text-xs font-extrabold text-[#2E1F47] block">
                        เพิ่มข้อมูลต่อท้าย (Append)
                      </span>
                      <span className="text-[11px] text-[#64748B] block leading-relaxed">
                        เก็บผลประเมินที่มีอยู่เดิมทั้งหมด และเพิ่มผลประเมินจากไฟล์นี้เข้าไปในคลังผลประเมิน
                      </span>
                    </div>
                  </label>

                  <label
                    className={`p-3.5 rounded-2xl border cursor-pointer transition flex items-start gap-3 ${
                      importMode === 'replace'
                        ? 'border-[#FB923C] bg-[#FFF4EC]'
                        : 'border-[#E9E4F5] bg-[#FAF8F5] hover:border-[#FED7AA]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="mt-1 text-[#EA580C] focus:ring-[#EA580C]"
                    />
                    <div className="space-y-0.5">
                      <span className="text-xs font-extrabold text-[#2E1F47] block">
                        แทนที่ข้อมูลที่เคยนำเข้าของหลักสูตรนี้ (Replace Imported)
                      </span>
                      <span className="text-[11px] text-[#64748B] block leading-relaxed">
                        ล้างเฉพาะผลประเมินนำเข้าก่อนหน้า ({existingImportedCount} รายการ) โดยไม่กระทบรายชื่อผู้ลงทะเบียนจริง
                      </span>
                    </div>
                  </label>
                </div>

                {validation.inFileDuplicateCount > 0 && (
                  <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-3.5 py-2.5 rounded-2xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipInFileDuplicates}
                      onChange={e => setSkipInFileDuplicates(e.target.checked)}
                      className="rounded text-[#7C3AED] focus:ring-[#7C3AED]"
                    />
                    <span>
                      พบอีเมล/รหัสซ้ำกันภายในไฟล์ {validation.inFileDuplicateCount} แถว — ข้ามแถวที่ซ้ำ (เก็บเฉพาะรายการแรก)
                    </span>
                  </label>
                )}
              </div>

              {/* Step 3: Validation Summary & Preview */}
              <div className="bg-white border border-[#E9E4F5] rounded-3xl p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-4 h-0.5 bg-[#FB923C] rounded-full" aria-hidden="true" />
                      <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#7C3AED]">
                        Validation & Preview
                      </span>
                    </div>
                    <h4 className="text-sm font-extrabold text-[#2E1F47] mt-0.5">
                      สรุปผลการตรวจสอบข้อมูลก่อนนำเข้า
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 tabular-nums">
                    <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                      พร้อมนำเข้า {rowsToWrite.length} แถว
                    </span>
                    <span className="px-3 py-1 rounded-full bg-[#FFF4EC] border border-[#FED7AA] text-[#9A3412] text-[11px] font-bold">
                      พึงพอใจเฉลี่ย ★ {predictedImportAvg > 0 ? predictedImportAvg.toFixed(2) : '-'} / 5
                    </span>
                    {validation.invalidRows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowInvalidDetails(v => !v)}
                        className="px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold hover:bg-rose-100 transition cursor-pointer"
                      >
                        ข้ามแถวไม่สมบูรณ์ {validation.invalidRows.length} แถว (ดูเหตุผล)
                      </button>
                    )}
                    {validation.existingMatchCount > 0 && (
                      <span className="px-3 py-1 rounded-full bg-[#F3F0FF] border border-[#DDD6FE] text-[#2E1F47] text-[11px] font-bold">
                        ตรงกับผู้ลงทะเบียนเดิม {validation.existingMatchCount} คน
                      </span>
                    )}
                  </div>
                </div>

                {showInvalidDetails && validation.invalidRows.length > 0 && (
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 space-y-1.5 text-xs text-rose-900">
                    <p className="font-bold flex items-center gap-1.5">
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      <span>รายการแถวที่ไม่ผ่านการตรวจสอบ (ระบบจะข้ามอัตโนมัติ):</span>
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px] max-h-32 overflow-y-auto">
                      {validation.invalidRows.slice(0, 20).map(inv => (
                        <li key={inv.rowIndex}>
                          แถวข้อมูลที่ {inv.rowIndex} ({inv.rawIdentifier}): {inv.reason}
                        </li>
                      ))}
                      {validation.invalidRows.length > 20 && (
                        <li className="font-bold">... และอีก {validation.invalidRows.length - 20} แถว</li>
                      )}
                    </ul>
                  </div>
                )}

                {validation.emptySkippedCount > 0 && (
                  <div className="flex items-center gap-2 text-[11px] text-[#64748B] font-medium">
                    <Info className="h-3.5 w-3.5 text-[#8B5CF6] shrink-0" />
                    <span>ข้ามแถวว่างเปล่าท้ายตารางอัตโนมัติ {validation.emptySkippedCount} แถว</span>
                  </div>
                )}

                <div className="overflow-x-auto rounded-2xl border border-[#E9E4F5]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F5F3FF] border-b border-[#E9E4F5] text-[11px] font-bold text-[#2E1F47]">
                        <th className="py-2.5 px-3 w-14 text-center">แถว</th>
                        <th className="py-2.5 px-3">ผู้ประเมิน / อีเมล</th>
                        <th className="py-2.5 px-3">สังกัด</th>
                        <th className="py-2.5 px-3 text-center">พึงพอใจ</th>
                        <th className="py-2.5 px-3 text-center">แนะนำต่อ</th>
                        <th className="py-2.5 px-3">ข้อเสนอแนะ (ตัวอย่าง)</th>
                        <th className="py-2.5 px-3 text-center">ประเภทการจับคู่</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9E4F5]/80">
                      {rowsToWrite.slice(0, 8).map(row => (
                        <tr key={row.rowIndex} className="hover:bg-[#FAF8F5]">
                          <td className="py-2 px-3 text-center font-mono text-[#64748B] tabular-nums">
                            {row.rowIndex}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-[#2E1F47] truncate max-w-[180px]">{row.name}</div>
                            {row.rawIdentifier && (
                              <div className="text-[10px] text-[#64748B] font-mono truncate max-w-[180px]">
                                {row.rawIdentifier}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-[#334155] truncate max-w-[150px]">{row.department}</td>
                          <td className="py-2 px-3 text-center font-extrabold text-[#9A3412] tabular-nums">
                            ★ {row.satisfaction.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-center font-bold text-[#2E1F47] tabular-nums">
                            {row.recommendation !== undefined ? row.recommendation.toFixed(2) : '-'}
                          </td>
                          <td className="py-2 px-3 text-[#64748B] truncate max-w-[200px]">
                            {row.comments || '-'}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {row.existingRegistrationId ? (
                              <span className="inline-block px-2 py-0.5 rounded-full bg-[#EDE9FE] text-[#2E1F47] text-[10px] font-bold">
                                อ้างอิงผู้ลงทะเบียนเดิม
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                                ผลประเมินนำเข้า
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {rowsToWrite.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-[#64748B] italic">
                            ไม่มีแถวที่พร้อมนำเข้า กรุณาตรวจสอบคอลัมน์คะแนนความพึงพอใจ (1–5)
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {rowsToWrite.length > 8 && (
                  <p className="text-[11px] text-[#64748B] text-right tabular-nums">
                    แสดงตัวอย่าง 8 รายการแรกจากทั้งหมด {rowsToWrite.length} รายการที่จะนำเข้า
                  </p>
                )}
              </div>
            </>
          )}

          {submitError && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-rose-800">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs font-semibold leading-relaxed">{submitError}</div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#E9E4F5] bg-[#F5F3FF] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs font-semibold text-[#64748B]">
            {submitting && progressText ? (
              <span className="flex items-center gap-2 text-[#2E1F47] font-bold">
                <Loader2 className="h-4 w-4 animate-spin text-[#7C3AED]" />
                {progressText}
              </span>
            ) : (
              <span>ข้อมูลจะถูกจัดเก็บเข้าสู่คลังผลประเมินของหลักสูตรนี้โดยไม่เพิ่มรายชื่อลงทะเบียน</span>
            )}
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-5 py-2 rounded-full border border-[#DDD6FE] bg-white hover:bg-[#EDE9FE] text-[#2E1F47] text-xs font-bold transition min-h-[38px] cursor-pointer disabled:opacity-40"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={
                submitting ||
                parsing ||
                !parsedSheet ||
                !validation ||
                rowsToWrite.length === 0 ||
                mapping.ratingCols.length === 0
              }
              onClick={handleConfirmImport}
              className="px-6 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold shadow-sm transition flex items-center gap-2 min-h-[38px] cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>กำลังนำเข้าข้อมูล...</span>
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  <span>ยืนยันนำเข้า {rowsToWrite.length} รายการ</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
