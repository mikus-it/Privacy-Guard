/**
 * PII detection patterns. Each regex uses the global flag for iterative matching.
 */
const PII_PATTERNS = {
  EMAIL: /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g,
  PHONE: /(\+1[\s.\-]?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]\d{4}/g,
  SSN: /\b\d{3}[- ]\d{2}[- ]\d{4}\b/g,
  CREDIT_CARD: /\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b/g,
  IP_ADDRESS: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g,
};

/** Higher number = kept when ranges overlap. */
const MATCH_PRIORITY = {
  SSN: 5,
  CREDIT_CARD: 4,
  PHONE: 3,
  EMAIL: 2,
  IP_ADDRESS: 1,
};

/**
 * @param {{ index: number, value: string }} a
 * @param {{ index: number, value: string }} b
 * @returns {boolean}
 */
function rangesOverlap(a, b) {
  const aEnd = a.index + a.value.length;
  const bEnd = b.index + b.value.length;
  return a.index < bEnd && b.index < aEnd;
}

/**
 * Scans plain text for PII using configured regex patterns.
 * Overlapping matches are deduplicated by priority (SSN > CREDIT_CARD > PHONE > EMAIL > IP_ADDRESS).
 *
 * @param {string} plainText - Text to scan
 * @returns {Array<{ type: string, value: string, index: number }>} Matches sorted by index ascending
 */
function scanText(plainText) {
  if (!plainText) {
    return [];
  }

  const rawMatches = [];

  for (const [type, pattern] of Object.entries(PII_PATTERNS)) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(plainText)) !== null) {
      rawMatches.push({
        type,
        value: match[0],
        index: match.index,
      });
    }
  }

  rawMatches.sort((a, b) => {
    const priorityDiff = MATCH_PRIORITY[b.type] - MATCH_PRIORITY[a.type];
    return priorityDiff !== 0 ? priorityDiff : a.index - b.index;
  });

  const kept = [];
  for (const candidate of rawMatches) {
    const overlapsKept = kept.some((existing) => rangesOverlap(existing, candidate));
    if (!overlapsKept) {
      kept.push(candidate);
    }
  }

  kept.sort((a, b) => a.index - b.index);
  return kept;
}

/**
 * Replaces detected PII spans with type tags (e.g. [EMAIL], [PHONE]).
 * Replacements are applied from highest index to lowest to avoid index drift.
 *
 * @param {string} plainText - Original text
 * @param {Array<{ type: string, value: string, index: number }>} matches - Output from scanText
 * @returns {string} Redacted text
 */
function redactText(plainText, matches) {
  if (!plainText || !matches || matches.length === 0) {
    return plainText || '';
  }

  let result = plainText;
  const byDescendingIndex = [...matches].sort((a, b) => b.index - a.index);

  for (const match of byDescendingIndex) {
    const tag = `[${match.type}]`;
    result =
      result.slice(0, match.index) +
      tag +
      result.slice(match.index + match.value.length);
  }

  return result;
}

/**
 * Counts matches by PII type for modal display.
 *
 * @param {Array<{ type: string }>} matches - Output from scanText
 * @returns {Object<string, number>} Counts keyed by type (only types with count > 0)
 */
function summarizeMatches(matches) {
  const summary = {};

  for (const match of matches) {
    summary[match.type] = (summary[match.type] || 0) + 1;
  }

  return summary;
}

window.PrivacyGuardRedaction = {
  scanText,
  redactText,
  summarizeMatches,
};
