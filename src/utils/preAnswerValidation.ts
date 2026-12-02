export interface PreAnswerValidationResult {
  isValid: boolean;
  error?: string;
}

const PRE_ANSWER_BLACKLIST = new Set<string>([
  '-',
  '--',
  '---',
  '.',
  '..',
  '...',
  '/',
  'ไม่มี',
  'ไม่มีครับ',
  'ไม่มีค่ะ',
  'ไม่ระบุ',
  'ไม่ทราบ',
  'ไม่รู้',
  'ข้าม',
  'ผ่าน',
  'n/a',
  'na',
  'none',
  'null',
  'no',
  'test',
  'ทดสอบ',
  'asdf',
  '1234',
]);

export function normalizePreAnswerText(value: string): string {
  return (value || '').trim().replace(/\s+/g, ' ');
}

export function validatePreAnswer(value: string): PreAnswerValidationResult {
  const normalized = normalizePreAnswerText(value);

  // 1. Disallow empty / whitespace-only
  if (!normalized) {
    return {
      isValid: false,
      error: 'กรุณากรอกรายละเอียดเพิ่มเติม (ต้องมากกว่า 10 ตัวอักษร)',
    };
  }

  // Remove all spaces and lowercase for evasion checks
  const compact = normalized.replace(/\s+/g, '').toLowerCase();
  const strippedPunctuation = compact.replace(/[-_./\\,!?;:'"()[\]{}~`@#$%^&*+=|<>]+/g, '');

  // 2. Disallow blacklist words/patterns (case-insensitive, space-insensitive)
  if (
    PRE_ANSWER_BLACKLIST.has(compact) ||
    (strippedPunctuation.length > 0 && PRE_ANSWER_BLACKLIST.has(strippedPunctuation))
  ) {
    return {
      isValid: false,
      error: "ไม่อนุญาตให้ใช้คำว่า 'ไม่มี', '-', 'N/A' หรือกรอกเพียงตัวเลข/สัญลักษณ์",
    };
  }

  // 3. Disallow digits-only or symbols-only (must contain meaningful Thai consonants or English letters)
  const hasMeaningfulLetter = /[\u0E01-\u0E2E]|[a-zA-Z]/.test(normalized);
  if (!hasMeaningfulLetter) {
    return {
      isValid: false,
      error: "ไม่อนุญาตให้ใช้คำว่า 'ไม่มี', '-', 'N/A' หรือกรอกเพียงตัวเลข/สัญลักษณ์",
    };
  }

  // Guard against padding digits/symbols with a single random letter (e.g. "1234567890a")
  const lettersOnlyCount = (compact.match(/[\u0E01-\u0E2E]|[a-z]/g) || []).length;
  if (lettersOnlyCount < 2) {
    return {
      isValid: false,
      error: "ไม่อนุญาตให้ใช้คำว่า 'ไม่มี', '-', 'N/A' หรือกรอกเพียงตัวเลข/สัญลักษณ์",
    };
  }

  // 4. Minimum length (> 10 characters => at least 11 characters)
  if (normalized.length <= 10) {
    return {
      isValid: false,
      error: 'กรุณากรอกรายละเอียดเพิ่มเติม (ต้องมากกว่า 10 ตัวอักษร)',
    };
  }

  // 5. Anti-spam: disallow > 4 consecutive identical characters or < 4 unique characters
  if (/(.)\1{4,}/u.test(compact) || new Set(Array.from(compact)).size < 4) {
    return {
      isValid: false,
      error: 'กรุณากรอกข้อความที่มีความหมาย (ห้ามพิมพ์ตัวอักษรเดิมซ้ำๆ เพื่อปั่นจำนวนตัวอักษร)',
    };
  }

  return { isValid: true };
}

export const DECLINE_REASON_MIN_LENGTH = 5;

const DECLINE_REASON_BLACKLIST = new Set<string>([
  '-',
  '--',
  '---',
  '.',
  '..',
  '...',
  '/',
  'ไม่มี',
  'ไม่มีครับ',
  'ไม่มีค่ะ',
  'ไม่ระบุ',
  'ไม่ทราบ',
  'ไม่รู้',
  'ข้าม',
  'ผ่าน',
  'n/a',
  'na',
  'none',
  'null',
  'no',
  'test',
  'ทดสอบ',
  'asdf',
  '1234',
  '12345',
]);

export function validateDeclineReason(value: string): PreAnswerValidationResult {
  const normalized = normalizePreAnswerText(value);

  // 1. Disallow empty / whitespace-only
  if (!normalized) {
    return {
      isValid: false,
      error: `กรุณาระบุเหตุผลที่ไม่สามารถเข้าร่วมอบรม (อย่างน้อย ${DECLINE_REASON_MIN_LENGTH} ตัวอักษร)`,
    };
  }

  // Remove all spaces and lowercase for evasion checks
  const compact = normalized.replace(/\s+/g, '').toLowerCase();
  const strippedPunctuation = compact.replace(/[-_./\\,!?;:'"()[\]{}~`@#$%^&*+=|<>]+/g, '');

  // 2. Disallow blacklist words/patterns
  if (
    DECLINE_REASON_BLACKLIST.has(compact) ||
    (strippedPunctuation.length > 0 && DECLINE_REASON_BLACKLIST.has(strippedPunctuation))
  ) {
    return {
      isValid: false,
      error: "ไม่อนุญาตให้ใช้คำว่า 'ไม่มี', '-', 'ไม่ระบุ' หรือกรอกเพียงตัวเลข/สัญลักษณ์",
    };
  }

  // 3. Disallow digits-only or symbols-only
  const hasMeaningfulLetter = /[\u0E01-\u0E2E]|[a-zA-Z]/.test(normalized);
  const lettersOnlyCount = (compact.match(/[\u0E01-\u0E2E]|[a-z]/g) || []).length;
  if (!hasMeaningfulLetter || lettersOnlyCount < 2) {
    return {
      isValid: false,
      error: "กรุณาระบุเหตุผลเป็นข้อความที่มีความหมาย (ไม่ใช้เพียงตัวเลขหรือสัญลักษณ์)",
    };
  }

  // 4. Minimum length (>= 5 characters)
  if (normalized.length < DECLINE_REASON_MIN_LENGTH) {
    return {
      isValid: false,
      error: `กรุณาระบุเหตุผลอย่างน้อย ${DECLINE_REASON_MIN_LENGTH} ตัวอักษรขึ้นไป`,
    };
  }

  // 5. Anti-spam: disallow > 4 consecutive identical characters or < 3 unique characters
  if (/(.)\1{4,}/u.test(compact) || new Set(Array.from(compact)).size < 3) {
    return {
      isValid: false,
      error: 'กรุณากรอกเหตุผลที่มีความหมาย (ห้ามพิมพ์ตัวอักษรเดิมซ้ำๆ)',
    };
  }

  return { isValid: true };
}

