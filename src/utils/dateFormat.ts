const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

interface TimestampLike {
  toDate?: () => Date;
  seconds?: number;
}

function formatDateParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const ceYear = year >= 2400 ? year - 543 : year;
  const check = new Date(Date.UTC(ceYear, month - 1, day));
  if (
    check.getUTCFullYear() !== ceYear ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const beYear = year >= 2400 ? year : year + 543;
  return `${day} ${THAI_MONTHS_FULL[month - 1]} ${beYear}`;
}

function formatSingleThaiDate(input: unknown, fallback = '-'): string {
  if (input === null || input === undefined) {
    return fallback;
  }

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      return fallback;
    }
    return (
      formatDateParts(input.getFullYear(), input.getMonth() + 1, input.getDate()) ??
      fallback
    );
  }

  if (typeof input === 'object') {
    const ts = input as TimestampLike;
    if (typeof ts.toDate === 'function') {
      const converted = ts.toDate();
      if (converted instanceof Date && !Number.isNaN(converted.getTime())) {
        return (
          formatDateParts(
            converted.getFullYear(),
            converted.getMonth() + 1,
            converted.getDate(),
          ) ?? fallback
        );
      }
      return fallback;
    }
    if (typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)) {
      const converted = new Date(ts.seconds * 1000);
      if (!Number.isNaN(converted.getTime())) {
        return (
          formatDateParts(
            converted.getFullYear(),
            converted.getMonth() + 1,
            converted.getDate(),
          ) ?? fallback
        );
      }
      return fallback;
    }
    return fallback;
  }

  if (typeof input !== 'string') {
    return fallback;
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return fallback;
  }

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return formatDateParts(year, month, day) ?? trimmed;
  }

  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    return formatDateParts(year, month, day) ?? trimmed;
  }

  return trimmed;
}

export function formatThaiDate(input: unknown, fallback = '-'): string {
  if (typeof input === 'string' && input.includes(',')) {
    const parts = input
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) {
      return fallback;
    }
    return parts.map((part) => formatSingleThaiDate(part, fallback)).join(', ');
  }

  return formatSingleThaiDate(input, fallback);
}

export function formatThaiDateRange(
  startDate?: unknown,
  endDate?: unknown,
  fallback = '-',
): string {
  const formattedStart = formatThaiDate(startDate, fallback);
  if (
    endDate === null ||
    endDate === undefined ||
    (typeof endDate === 'string' && !endDate.trim())
  ) {
    return formattedStart;
  }

  const formattedEnd = formatThaiDate(endDate, fallback);
  if (!formattedEnd || formattedEnd === fallback || formattedEnd === formattedStart) {
    return formattedStart;
  }

  return `${formattedStart} – ${formattedEnd}`;
}
