const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const DOCX_EXT = '.docx';

/** @type {WeakSet<HTMLInputElement>} */
const passthrough = new WeakSet();

/**
 * @param {File} file
 * @returns {boolean}
 */
function isDocxFile(file) {
  const isDocx =
    file.name.toLowerCase().endsWith(DOCX_EXT) || file.type === DOCX_MIME;
  console.log('[Privacy Guard] isDocxFile', { name: file.name, type: file.type, isDocx });
  return isDocx;
}

/**
 * @returns {HTMLInputElement | null}
 */
function findFileInput() {
  const input = document.querySelector('input[type="file"]');
  console.log('[Privacy Guard] findFileInput', { found: !!input });
  return input instanceof HTMLInputElement ? input : null;
}

/**
 * @param {HTMLInputElement} inputEl
 * @param {File} file
 */
function dispatchChangeWithFile(inputEl, file) {
  console.log('[Privacy Guard] dispatchChangeWithFile', { fileName: file.name });
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file);
  inputEl.files = dataTransfer.files;
  passthrough.add(inputEl);
  inputEl.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * @param {File} file
 * @param {HTMLInputElement | null} inputEl
 * @param {'input' | 'drop'} source
 */
function proceedWithOriginalFile(file, inputEl, source) {
  console.log('[Privacy Guard] proceedWithOriginalFile', { fileName: file.name, source });

  if (source === 'input' && inputEl) {
    passthrough.add(inputEl);
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }

  const targetInput = inputEl || findFileInput();
  if (targetInput) {
    dispatchChangeWithFile(targetInput, file);
    return;
  }

  // Drop events cannot be re-dispatched after preventDefault().
  showToast('Upload proceeding with original file. Re-drop the file to upload.');
}

/**
 * @param {string} message
 * @param {number} [durationMs=3000]
 * @returns {() => void}
 */
function showToast(message, durationMs = 3000) {
  console.log('[Privacy Guard] showToast', { message, durationMs });

  const host = document.createElement('div');
  host.setAttribute('data-privacy-guard-host', '');

  if (!document.body) {
    console.warn('[Privacy Guard] showToast skipped: document.body not available');
    return () => {};
  }

  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      .toast {
        position: fixed;
        right: 24px;
        bottom: 24px;
        z-index: 2147483647;
        max-width: min(360px, calc(100vw - 48px));
        background: #1e1e1e;
        color: #ffffff;
        border-radius: 8px;
        padding: 12px 16px;
        font: 600 0.875rem/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
        pointer-events: auto;
        animation: slideUp 0.2s ease-out;
      }

      .toast.dismiss {
        animation: fadeOut 0.2s ease-in forwards;
      }

      @keyframes slideUp {
        from {
          transform: translateY(16px);
          opacity: 0;
        }
        to {
          transform: translateY(0);
          opacity: 1;
        }
      }

      @keyframes fadeOut {
        to {
          opacity: 0;
        }
      }
    </style>
    <div class="toast">${message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
  `;

  const toast = shadow.querySelector('.toast');
  let dismissed = false;
  let timeoutId = null;

  /**
   * @returns {void}
   */
  function dismiss() {
    if (dismissed) {
      return;
    }
    dismissed = true;
    console.log('[Privacy Guard] dismissToast', { message });

    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }

    if (toast) {
      toast.classList.add('dismiss');
    }

    setTimeout(() => {
      host.remove();
    }, 200);
  }

  if (durationMs > 0) {
    timeoutId = setTimeout(dismiss, durationMs);
  }

  return dismiss;
}

/**
 * @param {File} file
 */
function showDownloadFallback(file) {
  console.log('[Privacy Guard] showDownloadFallback', { fileName: file.name });

  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
    console.log('[Privacy Guard] revoked sanitized download blob URL');
  }, 60000);

  showToast('Sanitized file downloaded. Please upload it manually.');
}

/**
 * @param {File} file
 * @param {HTMLInputElement | null} inputEl
 * @param {'input' | 'drop'} source
 * @returns {Promise<void>}
 */
async function processFile(file, inputEl, source) {
  console.log('[Privacy Guard] processFile start', {
    fileName: file.name,
    source,
    hasInput: !!inputEl,
  });

  const dismissLoadingToast = showToast('🛡️ Privacy Guard: Scanning file...', 0);

  try {
    console.log('[Privacy Guard] extracting text from DOCX');
    const { text } = await window.PrivacyGuardDocx.extractTextWithMap(file);
    console.log('[Privacy Guard] extracted text length', text.length);

    const matches = window.PrivacyGuardRedaction.scanText(text);
    const summary = window.PrivacyGuardRedaction.summarizeMatches(matches);
    console.log('[Privacy Guard] scan complete', { matchCount: matches.length, summary });

    const noPiiFound =
      Object.keys(summary).length === 0 || Object.values(summary).every((count) => count === 0);

    if (noPiiFound) {
      console.log('[Privacy Guard] no PII found, allowing original upload');
      dismissLoadingToast();
      showToast('✓ Privacy Guard: No sensitive data found');

      if (inputEl) {
        passthrough.add(inputEl);
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        proceedWithOriginalFile(file, inputEl, source);
      }
      return;
    }

    dismissLoadingToast();
    console.log('[Privacy Guard] showing privacy modal');
    const choice = await window.PrivacyGuardModal.showPrivacyModal(summary, file.name);
    console.log('[Privacy Guard] modal choice', choice);

    if (choice === 'cancel') {
      if (inputEl) {
        inputEl.value = '';
        console.log('[Privacy Guard] upload cancelled, cleared file input');
      }
      return;
    }

    if (choice === 'original') {
      if (source === 'input' && inputEl) {
        passthrough.add(inputEl);
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        console.log('[Privacy Guard] re-dispatched original file input change');
        return;
      }

      // Drop events cannot be re-fired after preventDefault(); user must drop again.
      showToast('Upload proceeding with original file. Re-drop the file to upload.');
      console.log('[Privacy Guard] drop + original: user must re-drop the file');
      return;
    }

    if (choice === 'sanitized') {
      console.log('[Privacy Guard] creating sanitized DOCX');
      const sanitizedFile = await window.PrivacyGuardDocx.createSanitizedDocx(file, matches);
      const targetInput = inputEl || findFileInput();

      if (!targetInput) {
        console.warn('[Privacy Guard] no file input found, using download fallback');
        showDownloadFallback(sanitizedFile);
        return;
      }

      dispatchChangeWithFile(targetInput, sanitizedFile);
      console.log('[Privacy Guard] injected sanitized file into input');
    }
  } catch (error) {
    console.error('[Privacy Guard] processFile error, proceeding with original file', error);
    dismissLoadingToast();
    proceedWithOriginalFile(file, inputEl, source);
  }
}

/**
 * @param {Event} event
 * @returns {Promise<void>}
 */
async function handleChangeEvent(event) {
  if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'file') {
    return;
  }

  if (passthrough.has(event.target)) {
    console.log('[Privacy Guard] passthrough change event', event.target);
    passthrough.delete(event.target);
    return;
  }

  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  if (!isDocxFile(file)) {
    return;
  }

  console.log('[Privacy Guard] intercepting file input change', file.name);
  event.stopImmediatePropagation();
  event.preventDefault();

  const inputEl = event.target;
  await processFile(file, inputEl, 'input');
}

/**
 * @param {Event} event
 * @returns {Promise<void>}
 */
async function handleDropEvent(event) {
  if (!(event instanceof DragEvent)) {
    return;
  }

  const files = event.dataTransfer?.files;
  if (!files || files.length === 0) {
    return;
  }

  const file = files[0];
  if (!isDocxFile(file)) {
    return;
  }

  console.log('[Privacy Guard] intercepting file drop', file.name);
  event.stopImmediatePropagation();
  event.preventDefault();

  await processFile(file, null, 'drop');
}

function init() {
  document.addEventListener('change', handleChangeEvent, true);
  document.addEventListener('drop', handleDropEvent, true);
  document.addEventListener('dragover', (event) => {
    event.preventDefault();
  }, true);

  console.log('[Privacy Guard] Interceptor active');
}

init();
