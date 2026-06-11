const PII_TYPE_LABELS = {
  EMAIL: 'Email Address',
  PHONE: 'Phone Number',
  SSN: 'Social Security Number',
  CREDIT_CARD: 'Credit Card Number',
  IP_ADDRESS: 'IP Address',
};

/**
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * @param {string} type
 * @param {number} count
 * @returns {string}
 */
function formatDetectionLabel(type, count) {
  const singular = PII_TYPE_LABELS[type] || type.replace(/_/g, ' ');
  const label = count === 1 ? singular : `${singular}s`;
  return `${count} ${label}`;
}

/**
 * @param {Object<string, number>} scanSummary
 * @returns {string}
 */
function buildDetectionListHtml(scanSummary) {
  return Object.entries(scanSummary)
    .map(
      ([type, count]) =>
        `<li class="detection-item"><span class="check">✓</span> <span class="value">${formatDetectionLabel(type, count)}</span></li>`
    )
    .join('');
}

/**
 * @param {ShadowRoot} shadow
 * @param {HTMLElement} card
 */
function trapFocus(shadow, card) {
  const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

  shadow.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') {
      return;
    }

    const focusable = [...card.querySelectorAll(focusableSelector)];
    if (focusable.length === 0) {
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = shadow.activeElement;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

/**
 * Shows a Shadow DOM modal listing detected PII and returns the user's upload choice.
 *
 * @param {Object<string, number>} scanSummary - Counts by PII type from summarizeMatches()
 * @param {string} fileName - Name of the file being uploaded
 * @returns {Promise<'original'|'sanitized'|'cancel'>}
 */
async function showPrivacyModal(scanSummary, fileName) {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    host.setAttribute('data-privacy-guard-host', '');
    host.setAttribute('data-privacy-guard-modal', '');
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    const safeFileName = escapeHtml(fileName);
    const detectionListHtml = buildDetectionListHtml(scanSummary);

    shadow.innerHTML = `
      <style>
        :host {
          pointer-events: auto;
        }

        .overlay {
          position: fixed;
          inset: 0;
          z-index: 2147483647;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(15, 23, 42, 0.55);
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          animation: fadeIn 0.2s ease-out;
          pointer-events: auto;
        }

        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        .card {
          width: calc(100% - 32px);
          max-width: 420px;
          background: #ffffff;
          border-radius: 12px;
          padding: 24px;
          box-shadow: 0 20px 45px rgba(15, 23, 42, 0.25);
        }

        .title {
          margin: 0 0 8px;
          font-size: 1.25rem;
          font-weight: 700;
          color: #0f172a;
        }

        .subheader {
          margin: 0 0 16px;
          font-size: 0.95rem;
          color: #475569;
          word-break: break-word;
        }

        .detections {
          margin: 0 0 20px;
          padding: 0;
          list-style: none;
        }

        .detection-item {
          margin: 0 0 8px;
          font-size: 0.95rem;
          color: #0f172a;
        }

        .check {
          color: #16a34a;
          font-weight: 700;
        }

        .value {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }

        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        button {
          border: none;
          border-radius: 8px;
          padding: 10px 14px;
          font: inherit;
          font-size: 0.875rem;
          font-weight: 600;
          cursor: pointer;
        }

        .btn-original {
          background: #e2e8f0;
          color: #0f172a;
        }

        .btn-sanitized {
          background: #2563eb;
          color: #ffffff;
        }

        .btn-cancel {
          background: transparent;
          color: #475569;
        }

        button:hover {
          filter: brightness(0.97);
        }

        button:focus-visible {
          outline: 2px solid #2563eb;
          outline-offset: 2px;
        }
      </style>

      <div class="overlay" data-overlay>
        <div class="card" role="dialog" aria-modal="true" aria-labelledby="privacy-guard-title">
          <h1 class="title" id="privacy-guard-title">🛡️ Privacy Guard</h1>
          <p class="subheader">Sensitive data detected in ${safeFileName}:</p>
          <ul class="detections">${detectionListHtml}</ul>
          <div class="actions">
            <button type="button" class="btn-original" data-choice="original">Upload Original</button>
            <button type="button" class="btn-sanitized" data-choice="sanitized">Upload Sanitized Copy</button>
            <button type="button" class="btn-cancel" data-choice="cancel">Cancel</button>
          </div>
        </div>
      </div>
    `;

    const overlay = shadow.querySelector('[data-overlay]');
    const card = shadow.querySelector('.card');
    const buttons = [...shadow.querySelectorAll('[data-choice]')];
    const previousFocus = document.activeElement;
    let settled = false;

    /**
     * @param {'original'|'sanitized'|'cancel'} choice
     */
    function finish(choice) {
      if (settled) {
        return;
      }
      settled = true;

      document.removeEventListener('keydown', onDocumentKeyDown);
      host.remove();

      if (previousFocus instanceof HTMLElement && document.contains(previousFocus)) {
        previousFocus.focus();
      }

      resolve(choice);
    }

    /**
     * @param {KeyboardEvent} event
     */
    function onDocumentKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish('cancel');
      }
    }

    buttons.forEach((button) => {
      button.addEventListener('click', () => {
        finish(/** @type {'original'|'sanitized'|'cancel'} */ (button.dataset.choice));
      });
    });

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) {
        finish('cancel');
      }
    });

    card.addEventListener('click', (event) => {
      event.stopPropagation();
    });

    document.addEventListener('keydown', onDocumentKeyDown);
    trapFocus(shadow, card);
    buttons[0]?.focus();
  });
}

window.PrivacyGuardModal = {
  showPrivacyModal,
};
