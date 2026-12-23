# Privacy Guard

A Chrome extension that checks Word documents (`.docx`) for personal data **before** they are uploaded to a website, and can upload a redacted copy instead.

Everything runs locally in your browser. The extension makes no network requests of its own, so your document is not sent anywhere to be scanned.

![Privacy Guard dialog listing the personal data found in a document](docs/dialog.png)

## How it works

1. You pick a `.docx` file on any website, or drop one onto the page.
2. Privacy Guard pauses the upload and scans the document text.
3. If nothing is found, the upload continues.
4. If personal data is found, you choose what happens:

| Button | Result |
|---|---|
| **Upload Original** | The file is uploaded unchanged |
| **Upload Sanitized Copy** | Each match is replaced with a tag such as `[EMAIL]`, and that copy is uploaded |
| **Cancel** | Nothing is uploaded |

Your file on disk is never changed.

**Example**

```text
Before:  Contact john@corp.com or (555) 123-4567
After:   Contact [EMAIL] or [PHONE]
```

## What it detects

| Type | Tag | Example |
|---|---|---|
| Email address | `[EMAIL]` | `john@corp.com` |
| Phone number (US format) | `[PHONE]` | `(555) 123-4567` |
| US Social Security number | `[SSN]` | `123-45-6789` |
| Credit card number (16 digits) | `[CREDIT_CARD]` | `4111 1111 1111 1111` |
| IPv4 address | `[IP_ADDRESS]` | `192.168.1.10` |

Values that Word stores in several pieces, for example because of formatting, are still found.

## Installation

The extension is loaded directly from the source code. There is nothing to build.

1. Download the code: **Code → Download ZIP** and unzip it, or run

   ```bash
   git clone https://github.com/mikus-it/Privacy-Guard.git
   ```

2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Reload any tabs that were already open.

## Limitations

Privacy Guard is a helper, not a guarantee. Check important documents yourself.

- **Only `.docx` files are checked.** PDF, `.doc`, images and other formats are uploaded without a scan.
- **Only the main document text is checked.** Headers, footers, footnotes, comments, images and file properties such as the author name are neither scanned nor redacted.
- **Only the first file is checked** when several are selected. If you choose the sanitized copy, only that one file is uploaded.
- **Detection uses text patterns.** It does not recognise names or street addresses, or phone and ID numbers in most non-US formats. It can also flag numbers that only look like personal data.
- **If a document cannot be read, the original is uploaded** without a warning.
- **Drag and drop is less reliable.** If the page has no file field, the sanitized copy is downloaded for you to upload yourself. *Upload Original* does not work for dropped files, so use the site's file button instead.
- Some websites handle uploads in ways the extension cannot intercept, for example inside embedded frames.

## Permissions

The extension needs access to all websites because an upload can happen on any page. It asks for no other permissions.

## Project structure

```text
├── manifest.json                 Extension configuration (Manifest V3)
├── background/service-worker.js  Minimal service worker, only writes log messages
├── content/
│   ├── interceptor.js            Catches file selection and drops, controls the flow
│   ├── modal.js                  The dialog with the three choices
│   └── content.css               Positioning for the dialog and messages
├── utils/
│   ├── redaction.js              Detection patterns and overlap handling
│   └── docx-processor.js         Reads the document and writes the redacted copy
├── lib/jszip.min.js              JSZip 3.10.1
└── icons/                        Extension icons
```

To detect another type of data, add a pattern to `PII_PATTERNS` and a priority to `MATCH_PRIORITY` in `utils/redaction.js`, then a display name to `PII_TYPE_LABELS` in `content/modal.js`.

## Built with

Plain JavaScript, Chrome Manifest V3 and [JSZip](https://github.com/Stuk/jszip) (MIT or GPLv3).
