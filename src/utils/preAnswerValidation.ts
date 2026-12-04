export interface PreAnswerValidationResult {
  isValid: boolean;
  error?: string;
}

export const PRE_ANSWER_MIN_LENGTH = 10;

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
  'ไม่มีข้อมูล',
  'ไม่มีข้อมูลครับ',
  'ไม่มีข้อมูลค่ะ',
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

const KEYBOARD_MASH_REGEX =
  /(asdf|sdfg|dfgh|fghj|ghjk|hjkl|qwer|wert|erty|rtyu|tyui|yuio|uiop|zxcv|xcvb|cvbn|vbnm|lkjh|kjhg|jhgf|hgfd|gfds|fdsa|poiu|oiuy|iuyt|uytr|ytre|trew|rewq|mnbv|nbvc|bvcx|vcxz|ฟหกด|หกด่|กด่า|ด่าส|่าสว|าสวง|หกดา|กดาส|ดาสว|งวสา|วสาด|สาดก|าดกห|ดกหฟ|ๆไำพ|ไำพะ|ำพะั|พะัี|ะัีร|ัีรน|ีรนย|รนยบ|นยบล|ลบนย|บนยร|ผปแอ|ปแอิ|แอิื|อิืท|ิืทม|ืทมใ|ทมใฝ)/i;

const GENERIC_PRE_ANSWER_ERROR =
  'กรุณาระบุประเด็นข้อสงสัยให้ชัดเจนและมีความหมาย (อย่างน้อย 10 ตัวอักษร และห้ามพิมพ์ตัวอักษรสุ่ม)';

export function normalizePreAnswerText(value: string): string {
  return (value || '').trim().replace(/\s+/g, ' ');
}

export function validatePreAnswer(value: string): PreAnswerValidationResult {
  const normalized = normalizePreAnswerText(value);

  // 1. Disallow empty / whitespace-only
  if (!normalized) {
    return {
      isValid: false,
      error: GENERIC_PRE_ANSWER_ERROR,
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
      error: GENERIC_PRE_ANSWER_ERROR,
    };
  }

  // 3. Minimum meaningful length (at least 10 characters after trimming)
  if (normalized.length < PRE_ANSWER_MIN_LENGTH) {
    return {
      isValid: false,
      error: GENERIC_PRE_ANSWER_ERROR,
    };
  }

  // 4. Reject abnormal ratio of punctuation/brackets (> 20% of the text)
  const punctuationMatches = normalized.match(/[^a-zA-Z0-9\u0E00-\u0E7F\s]/g) || [];
  if (punctuationMatches.length / normalized.length > 0.2) {
    return {
      isValid: false,
      error: GENERIC_PRE_ANSWER_ERROR,
    };
  }

  // Reject brackets/semicolons/pipes wedged inside words (e.g. "pok[lp[.;[")
  if (/[a-zA-Z\u0E00-\u0E7F]+[\[\]{};\\|]+[a-zA-Z\u0E00-\u0E7F]+/.test(normalized)) {
    return {
      isValid: false,
      error: GENERIC_PRE_ANSWER_ERROR,
    };
  }

  // 5. Disallow digits-only or symbols-only (must contain meaningful Thai consonants or English letters)
  const hasMeaningfulLetter = /[\u0E01-\u0E2E]|[a-zA-Z]/.test(normalized);
  const lettersOnlyCount = (compact.match(/[\u0E01-\u0E2E]|[a-z]/g) || []).length;
  if (!hasMeaningfulLetter || lettersOnlyCount < 4) {
    return {
      isValid: false,
      error: GENERIC_PRE_ANSWER_ERROR,
    };
  }

  // 6. Reject excessive repeated identical characters (4 or more consecutive identical characters like "aaaa" or "ฟฟฟฟ")
  // and ultra-low diversity strings (< 4 unique characters)
  if (/(.)\1{3,}/u.test(compact) || new Set(Array.from(compact)).size < 4) {
    return {
      isValid: false,
      error: GENERIC_PRE_ANSWER_ERROR,
    };
  }

  // 7. Anti-gibberish / keyboard-mash detection (EN & TH rows)
  if (KEYBOARD_MASH_REGEX.test(compact)) {
    return {
      isValid: false,
      error: GENERIC_PRE_ANSWER_ERROR,
    };
  }

  const hasThai = /[\u0E00-\u0E7F]/.test(normalized);
  const tokens = normalized.split(/\s+/).filter(Boolean);

  if (hasThai) {
    // Require at least 2 distinct Thai consonants/vowels forming readable Thai text
    const distinctThaiChars = new Set(compact.match(/[\u0E00-\u0E7F]/g) || []);
    const distinctThaiConsonants = new Set(compact.match(/[\u0E01-\u0E2E]/g) || []);
    if (distinctThaiChars.size < 2 || distinctThaiConsonants.size < 2) {
      return {
        isValid: false,
        error: GENERIC_PRE_ANSWER_ERROR,
      };
    }

    const totalThaiConsonants = (compact.match(/[\u0E01-\u0E2E]/g) || []).length;
    const totalThaiVowels = (
      compact.match(/[\u0E30-\u0E3A\u0E40-\u0E44\u0E47-\u0E4E]/g) || []
    ).length;
    if (totalThaiConsonants >= 10 && totalThaiVowels === 0) {
      return {
        isValid: false,
        error: GENERIC_PRE_ANSWER_ERROR,
      };
    }
  } else {
    // English / Latin-only rules:
    // Require at least 2 separate words separated by spaces (e.g., "Criteria 1 assessment")
    if (tokens.length < 2) {
      return {
        isValid: false,
        error: GENERIC_PRE_ANSWER_ERROR,
      };
    }

    const latinWords = normalized.match(/[a-zA-Z]+/g) || [];
    const hasAtLeastOneRealWord = latinWords.some((w) => w.length >= 2);
    if (!hasAtLeastOneRealWord) {
      return {
        isValid: false,
        error: GENERIC_PRE_ANSWER_ERROR,
      };
    }

    // Reject single continuous Latin/symbol token > 15 characters without spaces (except URLs)
    for (const rawToken of tokens) {
      if (/^https?:\/\//i.test(rawToken)) continue;
      if (rawToken.length > 15) {
        return {
          isValid: false,
          error: GENERIC_PRE_ANSWER_ERROR,
        };
      }
    }

    // Reject consonant-only keyboard mashes lacking vowels overall
    const allLatinLetters = latinWords.join('');
    const totalEnglishVowels = (allLatinLetters.match(/[aeiouy]/gi) || []).length;
    if (allLatinLetters.length >= 4 && totalEnglishVowels / allLatinLetters.length < 0.15) {
      return {
        isValid: false,
        error: GENERIC_PRE_ANSWER_ERROR,
      };
    }
  }

  for (const rawToken of tokens) {
    if (/^https?:\/\//i.test(rawToken)) continue;
    const token = rawToken.replace(/^[-_./\\,!?;:'"()[\]{}]+|[-_./\\,!?;:"()[\]{}]+$/g, '');
    if (!token) continue;

    // English / Latin continuous chunk checks (also blocks English gibberish inside mixed Thai+English text)
    const engChunks = token.match(/[a-zA-Z]+/g) || [];
    for (const chunk of engChunks) {
      if (chunk.length > (hasThai ? 16 : 15)) {
        return { isValid: false, error: GENERIC_PRE_ANSWER_ERROR };
      }
      if (chunk.length >= 5 && !/[aeiouy]/i.test(chunk)) {
        return { isValid: false, error: GENERIC_PRE_ANSWER_ERROR };
      }
      if (/[bcdfghjklmnpqrstvwxz]{5,}/i.test(chunk)) {
        return { isValid: false, error: GENERIC_PRE_ANSWER_ERROR };
      }
      if (chunk.length >= 10) {
        const vowelCount = (chunk.match(/[aeiouy]/gi) || []).length;
        if (vowelCount / chunk.length < 0.18) {
          return { isValid: false, error: GENERIC_PRE_ANSWER_ERROR };
        }
      }
    }

    // Thai gibberish checks while preserving normal unspaced Thai sentences
    const thaiConsonants = (token.match(/[\u0E01-\u0E2E]/g) || []).length;
    const thaiVowelsAndMarks = (
      token.match(/[\u0E30-\u0E3A\u0E40-\u0E44\u0E47-\u0E4E]/g) || []
    ).length;
    if (thaiConsonants >= 10 && thaiVowelsAndMarks === 0) {
      return { isValid: false, error: GENERIC_PRE_ANSWER_ERROR };
    }
    if (/[\u0E01-\u0E2E]{12,}/.test(token)) {
      return { isValid: false, error: GENERIC_PRE_ANSWER_ERROR };
    }
    if (token.length > 20 && thaiConsonants === 0 && engChunks.length === 0) {
      return { isValid: false, error: GENERIC_PRE_ANSWER_ERROR };
    }
  }

  return { isValid: true };
}

export function isValidAnswer(text: string): boolean {
  return validatePreAnswer(text).isValid;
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
