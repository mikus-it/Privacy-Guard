/**
 * Loads a DOCX file and parses word/document.xml into a DOM document.
 *
 * @param {File} file - DOCX file to load
 * @returns {Promise<{ zip: JSZip, doc: Document, documentPath: string }>}
 */
async function loadDocxZipAndDoc(file) {
  try {
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const allFiles = Object.keys(zip.files);
    
    // Try candidates in priority order
    const candidates = [
      'word/document.xml',
      'word/document2.xml',
    ];

    let foundPath = null;
    let bestDoc = null;
    let bestTextLength = -1;

    for (const candidate of candidates) {
      const match = allFiles.find((filePath) => filePath.toLowerCase() === candidate.toLowerCase());
      if (!match) {
        continue;
      }

      const entry = zip.file(match);
      const xml = await entry.async('string');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const parseError = doc.getElementsByTagName('parsererror')[0];

      if (parseError) {
        continue;
      }

      const textLength = buildTextAndNodeMap(doc).text.length;

      if (textLength > bestTextLength) {
        bestTextLength = textLength;
        bestDoc = doc;
        foundPath = match;
      }
    }

    if (!bestDoc || !foundPath) {
      // Provide a detailed error showing exactly what was inside the file
      const fileList = allFiles.length > 0 ? allFiles.join(', ') : 'Empty ZIP/Not a true DOCX';
      throw new Error(`Invalid DOCX: missing word/document.xml or word/document2.xml. Found: ${fileList}`);
    }

    console.log('[Privacy Guard] Using document entry:', foundPath);

    return { zip, doc: bestDoc, documentPath: foundPath };
  } catch (error) {
    // Pass through our custom Invalid DOCX errors
    if (error instanceof Error && error.message.startsWith('Invalid DOCX')) {
      throw error;
    }

    // Catch JSZip failures or other unexpected errors
    throw new Error(
      `Invalid DOCX: ${error instanceof Error ? error.message : 'unable to load file as zip archive'}`
    );
  }
}
/**
 * Collects all Word text nodes and builds a flat string plus per-character node map.
 *
 * @param {Document} doc - Parsed word/document.xml DOM
 * @returns {{ text: string, nodeMap: Array<{ node: Element, localOffset: number }> }}
 */
function buildTextAndNodeMap(doc) {
  const wtNodes = doc.getElementsByTagNameNS('*', 't');
  let text = '';
  const nodeMap = [];

  for (let nodeIndex = 0; nodeIndex < wtNodes.length; nodeIndex++) {
    const node = wtNodes[nodeIndex];
    const content = node.textContent || '';

    for (let offset = 0; offset < content.length; offset++) {
      nodeMap.push({ node, localOffset: offset });
    }

    text += content;
  }

  return { text, nodeMap };
}

/**
 * Builds redacted text for one <w:t> node's character range in the merged document string.
 *
 * @param {string} text
 * @param {Array<{ type: string, value: string, index: number }>} matches
 * @param {number} start
 * @param {number} end
 * @returns {string}
 */
function getRedactedSegment(text, matches, start, end) {
  const sortedMatches = [...matches].sort((a, b) => a.index - b.index);
  let result = '';
  let position = 0;
  let matchIndex = 0;

  while (position < end) {
    const match = sortedMatches[matchIndex];

    if (match && position === match.index) {
      if (position >= start) {
        result += `[${match.type}]`;
      }
      position += match.value.length;
      matchIndex += 1;
      continue;
    }

    if (position >= start) {
      result += text[position];
    }
    position += 1;
  }

  return result;
}

/**
 * Writes redacted text back into each <w:t> node for the matched document body.
 *
 * @param {Document} doc
 * @param {string} text
 * @param {Array<{ type: string, value: string, index: number }>} matches
 */
function applyAllMatchesToDocument(doc, text, matches) {
  const wtNodes = doc.getElementsByTagNameNS('*', 't');
  let flatStart = 0;

  for (let nodeIndex = 0; nodeIndex < wtNodes.length; nodeIndex++) {
    const node = wtNodes[nodeIndex];
    const content = node.textContent || '';
    const start = flatStart;
    const end = flatStart + content.length;
    node.textContent = getRedactedSegment(text, matches, start, end);
    flatStart = end;
  }
}

/**
 * Extracts concatenated plain text from a DOCX file and maps each character back to its
 * source <w:t> node. Text split across runs (e.g. john + @ + corp.com) is merged first.
 *
 * @param {File} file - DOCX file to read
 * @returns {Promise<{ text: string, nodeMap: Array<{ node: Element, localOffset: number }> }>}
 */
async function extractTextWithMap(file) {
  const { doc } = await loadDocxZipAndDoc(file);
  return buildTextAndNodeMap(doc);
}

/**
 * Creates a redacted copy of a DOCX file by replacing detected PII spans with type tags.
 *
 * @param {File} originalFile - Source DOCX file
 * @param {Array<{ type: string, value: string, index: number }>} matches - Output from PrivacyGuardRedaction.scanText()
 * @returns {Promise<File>} Sanitized DOCX file
 */
async function createSanitizedDocx(originalFile, matches) {
  const { zip, doc, documentPath } = await loadDocxZipAndDoc(originalFile);
  const { text } = buildTextAndNodeMap(doc);

  console.log('[Privacy Guard] applying redactions', {
    documentPath,
    matchCount: matches.length,
  });

  applyAllMatchesToDocument(doc, text, matches);

  const newXml = new XMLSerializer().serializeToString(doc);
  zip.file(documentPath, newXml);
  console.log('[Privacy Guard] wrote sanitized XML to', documentPath);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  return new File([blob], originalFile.name, { type: blob.type });
}

window.PrivacyGuardDocx = {
  extractTextWithMap,
  createSanitizedDocx,
};
