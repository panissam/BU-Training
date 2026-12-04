/**
 * Replaces standard ASCII hyphens connecting non-whitespace characters
 * (e.g., "AUN-QA", "A5-501", "1-4", "BU-QA-2569") with Unicode Non-Breaking
 * Hyphens (\u2011) so browsers never split hyphenated acronyms/codes across lines.
 * Intended purely for display rendering; stored database strings remain unchanged.
 */
export function formatNoBreakHyphens(text?: string | null): string {
  if (!text) return '';
  return text.replace(/(\S)-(?=\S)/g, '$1\u2011');
}

export interface TitleSegment {
  text: string;
  isGrouped: boolean;
}

/**
 * Splits a formatted course title into plain text runs and grouped
 * parenthetical subtitle + optional trailing academic year segments
 * (e.g., "(AUN‑QA Assessor Calibration Workshop) ประจำปีการศึกษา 2569")
 * so the grouped segment stays together on desktop while wrapping cleanly on mobile.
 */
export function splitCourseTitleSegments(title?: string | null): TitleSegment[] {
  const formatted = formatNoBreakHyphens(title);
  if (!formatted) return [];

  const pattern = /(\([^)]{1,80}\)(?:\s*ประจำปีการศึกษา\s*\d+)?)/g;
  const segments: TitleSegment[] = [];
  let lastIndex = 0;

  for (const match of formatted.matchAll(pattern)) {
    const matchText = match[0];
    const matchIndex = match.index ?? 0;

    if (matchIndex > lastIndex) {
      segments.push({
        text: formatted.slice(lastIndex, matchIndex),
        isGrouped: false,
      });
    }

    segments.push({
      text: matchText,
      isGrouped: true,
    });

    lastIndex = matchIndex + matchText.length;
  }

  if (lastIndex < formatted.length) {
    segments.push({
      text: formatted.slice(lastIndex),
      isGrouped: false,
    });
  }

  return segments;
}
