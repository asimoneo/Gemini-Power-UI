// ==UserScript==
// @name         Gemini Power UI: Adaptive Minimap, Code Spoilers, Usage Bar & Model Lock
// @name:ru      Gemini Power UI: Адаптивная миникарта, спойлеры кода, лимиты и фиксация модели
// @namespace    https://github.com/asimoneo/Gemini-Power-UI
// @version      1.4.41
// @description  Unified IndexedDB vault (full chats, code, files & WebP images), embedded offline History Mode, missing/edited turn tracking, zero-dependency ZIP backup/import, adaptive minimap, code & prompt spoilers, default model lock, 5h/weekly usage bar, and left-sidebar makeover with sorting & full cached list.
// @description:ru Единая база IndexedDB (полные чаты, код, файлы и WebP-картинки), встроенный режим Истории, трекинг удалённых/изменённых сообщений, ZIP бэкап/импорт без библиотек, адаптивная миникарта, спойлеры кода и запросов, фиксация модели, полоска лимитов 5ч/неделя и прокачка левой панели с сортировкой и полным списком из кэша.
// @author       asimoneo
// @license      MIT
// @homepageURL  https://github.com/asimoneo/Gemini-Power-UI
// @supportURL   https://github.com/asimoneo/Gemini-Power-UI/issues
// @icon         https://www.google.com/s2/favicons?sz=64&domain=gemini.google.com
// @match        https://gemini.google.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      googleusercontent.com
// @connect      gstatic.com
// @connect      usercontent.google.com
// @connect      lh3.google.com
// @connect      googleapis.com
// ==/UserScript==
/*
 * ============================================================================
 * SECURITY & PERMISSIONS AUDIT / АУДИТ РАЗРЕШЕНИЙ И БЕЗОПАСНОСТИ (v1.4.41)
 * ============================================================================
 * [EN] GM_xmlhttpRequest (@connect googleusercontent.com, gstatic.com, usercontent.google.com, lh3.google.com, googleapis.com) & unsafeWindow:
 *   - Purpose: Used exclusively to download images and generated files from the user's own Gemini
 *     chats bypassing CORS/100KB preview truncation so images/files can be cached locally in IndexedDB,
 *     rendered in full spoilers, and packaged into .zip backups. unsafeWindow is used solely during
 *     transient Export->Download capture and passive read-only detection of background chat stream completion.
 *   - Guarantee: Zero external servers, zero telemetry, zero outbound data
 *     transmission. GM_xmlhttpRequest is NEVER called outside gmFetchImageBlob().
 *   - Exact line references in the assembled v1.4.41 file:
 *       * Declaration: function gmFetchImageBlob(url, headOnly = false) -> Line 54
 *       * Sole call site: inside fetchImageRawBlob(url, headOnly = false) -> Line 74
 *
 * [RU] GM_xmlhttpRequest (@connect googleusercontent.com, gstatic.com, usercontent.google.com, lh3.google.com, googleapis.com) и unsafeWindow:
 *   - Назначение: Используется исключительно для загрузки изображений и сгенерированных файлов из ваших
 *     собственных чатов Gemini в обход CORS и обрезки превью в 100 КБ — для локального кэша IndexedDB,
 *     полных спойлеров и .zip бэкапов. unsafeWindow используется только для перехвата Export->Download и пассивного отслеживания завершения фоновой генерации.
 *   - Гарантия: Никаких сторонних серверов, телеметрии и отправки данных наружу.
 *     GM_xmlhttpRequest НЕ вызывается нигде за пределами gmFetchImageBlob().
 *   - Точные номера строк в собранном файле v1.4.41:
 *       * Объявление: function gmFetchImageBlob(url, headOnly = false) -> Строка 54
 *       * Единственный вызов: внутри fetchImageRawBlob(url, headOnly = false) -> Строка 74
 * ============================================================================
 */

(() => {
  'use strict';
  function gmFetchImageBlob(url, headOnly = false) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest unavailable'));
        return;
      }
      GM_xmlhttpRequest({
        method: headOnly ? 'HEAD' : 'GET',
        url,
        responseType: headOnly ? 'text' : 'blob',
        onload: (res) => (res.status >= 200 && res.status < 300
          ? resolve(headOnly ? (res.responseHeaders || '') : res.response)
          : reject(new Error(`HTTP ${res.status}`))),
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Timeout')),
        timeout: 15000,
      });
    });
  }
  async function fetchImageRawBlob(url, headOnly = false) {
    if (/^https:\/\/([^/]+\.)?(googleusercontent\.com|gstatic\.com|usercontent\.google\.com|lh3\.google\.com|googleapis\.com)\//i.test(url)) return gmFetchImageBlob(url, headOnly);
    if (/^(blob:|data:)/i.test(url) || (url.startsWith('/') && !url.startsWith('//')) || url.startsWith(`${location.origin}/`)) {
      const res = await fetch(url, { method: headOnly ? 'HEAD' : 'GET', credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return headOnly ? (res.headers.get('content-length') || '') : res.blob();
    }
    let host = 'unknown';
    try { host = new URL(url, location.href).hostname; } catch {}
    throw new Error(`Disallowed origin: ${host}`);
  }

  const PLUGIN_VERSION = '1.4.41';
  const DB_NAME = 'gch_vault_v1';
  const DB_VERSION = 2;
  const FILE_AUTO_MAX_BYTES = 1024 * 1024;
  const USER_FILE_MAX_BYTES = 10 * 1024 * 1024;
  const USER_TEXT_MAX_BYTES = 4 * 1024 * 1024;
  const MAX_CHAT_MEM = 8;
  const LEGACY_CACHE_KEY = 'gch_minimap_cache_v1';
  const LEGACY_INDEX_KEY = 'gch_mm_index_v2';
  const LEGACY_CHAT_PREFIX = 'gch_mm_chat_';
  const GEN_WAL_KEY = 'gch_pending_gen_v1';
  const GEN_STARTS_KEY = 'gch_gen_starts_v1';
  const GEN_BG_WORK_KEY = 'gch_bg_work_v1';
  const BG_WORK_TTL_MS = 600_000;
  const BG_PROBE_GAP_MS = 8_000;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON_EXPAND = 'M7 15L12 20L17 15M7 9L12 4L17 9';
  const ICON_COLLAPSE = 'M7 20L12 15L17 20M7 4L12 9L17 4';
  const ICON_CHEVRON_DOWN = 'M6 9L12 15L18 9';
  const ICON_CHEVRON_UP = 'M6 15L12 9L18 15';
  const ICON_TOP = 'M5 5H19M12 19V9M7 14L12 9L17 14';
  const ICON_WIDE = 'M4 12H20M8 8L4 12L8 16M16 8L20 12L16 16';
  const ICON_USAGE = 'M12 14L16.5 9.5M4.5 17A8.5 8.5 0 1 1 19.5 17';
  const ICON_DISCLAIMER = 'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3Z M12 16V11.5 M12 8.2H12.01';
  const ICON_LEFT_MODS = 'M4 5H20V19H4Z M10 5V19 M6.5 9H7.8 M6.5 12H7.8 M6.5 15H7.8';
  const ICON_SND_START = 'M5 7L12 12L5 17Z M15.5 9A4 4 0 0 1 15.5 15 M18.5 6.5A7.5 7.5 0 0 1 18.5 17.5';
  const ICON_SND_DONE = 'M18 8A6 6 0 0 0 6 8C6 15 3 17 3 17H21C21 17 18 15 18 8 M10 20A2 2 0 0 0 14 20';
  const ICON_INDEX = 'M7 17L12 12L17 17M7 11L12 6L17 11';
  const ICON_INDEX_ALL = 'M4 6H14M4 12H11M4 18H11M18 18V8M14.5 11.5L18 8L21.5 11.5';
  const ICON_TRASH = 'M4 7H20M10 11V17M14 11V17M6 7L7 19A2 2 0 0 0 9 21H15A2 2 0 0 0 17 19L18 7M9 7V4H15V7';
  const ICON_SHOW = 'M15 6L9 12L15 18';
  const ICON_FEEDBACK = 'M21 4L3 11.2L9.8 13.7L17.2 7.8L11.8 14.9L12.1 20L15.3 16.5L18.8 19.2Z';
  const FEEDBACK_TG_URL = `https://t.me/asimo?text=${encodeURIComponent(`regarding v${PLUGIN_VERSION} Gemini Power UI plugin: `)}`;
  const ICON_IMG = 'M3 5H21V19H3Z M4 16L9 11L13 15L16 12L20 16';
  const ICON_VID = 'M7 5L19 12L7 19Z';
  const ICON_FILE = 'M14 3H7A2 2 0 0 0 5 5V19A2 2 0 0 0 7 21H17A2 2 0 0 0 19 19V8Z M14 3V8H19';
  const ICON_GEMINI = 'M12 1.5C12.8 7.6 16.4 11.2 22.5 12C16.4 12.8 12.8 16.4 12 22.5C11.2 16.4 7.6 12.8 1.5 12C7.6 11.2 11.2 7.6 12 1.5Z';
  const ICON_TEXT = 'M5 6H19M12 6V19M9 19H15';
  const ICON_SIDEBAR = 'M3 5H21V19H3Z M14 5V19 M16.8 9H18.8 M16.8 12H18.8 M16.8 15H18.8';
  const ICON_HISTORY = 'M3.5 12A8.5 8.5 0 1 0 6 6L3.5 8.5 M3.5 4.5V8.5H7.5 M12 7.5V12L15 13.8';
  const ICON_HIDE_BOX = 'M6.5 4.5H17.5A3 3 0 0 1 20.5 7.5V16.5A3 3 0 0 1 17.5 19.5H6.5A3 3 0 0 1 3.5 16.5V7.5A3 3 0 0 1 6.5 4.5Z';
  const ICON_HIDE_BAR = 'M16.2 8.2V15.8';
  const ICON_HIDE_TRI = 'M9.2 9.2L13.6 12L9.2 14.8Z';
  const ICON_COPY = 'M9 9H19V19H9Z M5 15H4A1 1 0 0 1 3 14V4A1 1 0 0 1 4 3H14A1 1 0 0 1 15 4V5';
  const ICON_CHECK = 'M5 13L9.5 17.5L19 7.5';
  const ICON_RESET = 'M20.5 12A8.5 8.5 0 1 1 18 6L20.5 8.5 M20.5 4V8.5H16';
  const ICON_HOURGLASS = 'M6.5 3.5H17.5M6.5 20.5H17.5M7.5 3.5V6.5C7.5 8.8 10.2 10.6 12 12C10.2 13.4 7.5 15.2 7.5 17.5V20.5M16.5 3.5V6.5C16.5 8.8 13.8 10.6 12 12C13.8 13.4 16.5 15.2 16.5 17.5V20.5';
  const ICON_CLOCK = 'M12 3.5A8.5 8.5 0 1 0 12 20.5A8.5 8.5 0 1 0 12 3.5Z M12 7.5V12L15 13.8';
  const ICON_STACK = 'M12 3.5L3.5 8L12 12.5L20.5 8Z M3.5 12.5L12 17L20.5 12.5 M3.5 16.5L12 21L20.5 16.5';
  const ICON_SORT = 'M8 4.5V19.5M8 19.5L4.5 16M8 19.5L11.5 16M16 19.5V4.5M16 4.5L12.5 8M16 4.5L19.5 8';
  const ICON_GLIDE = 'M12 3.5V20.5M8 7.5L12 3.5L16 7.5M8 16.5L12 20.5L16 16.5';

  const MAX_PROMPT_PREVIEW = 450;
  const MAX_REPLY_PREVIEW = 1100;
  const MIN_MAP_WIDTH = 272;
  const DEFAULT_MAP_WIDTH = 280;
  const MAX_MAP_WIDTH = 460;
  const MIN_LEFT_WIDTH = 190;
  const MAX_LEFT_WIDTH = 520;
  const NARROW_LEFT_THRESHOLD = 245;
  const MIN_VIEWPORT_FOR_DOCK = 720;
  const SCALE_MIN = 0.7;
  const SCALE_MAX = 1.5;
  const SCALE_STEP = 0.1;
  const PAN_DEADZONE = 36;
  const USAGE_CFG = {
    pollMs: 60_000,
    minGapMs: 15_000,
    timeoutMs: 12_000,
    warnPct: 60,
    dangerPct: 80,
    doneHoldMs: 5_500,
    sessionMs: 5 * 3_600_000,
    weeklyMs: 7 * 86_400_000,
  };
  const VIDEO_FILE_RE = /\.(mp4|mov|webm|mkv|avi|m4v)(\b|$)/i;
  const ANSWER_NOW_RE = /(ответить сразу|answer now|skip thinking|відповісти зараз|sofort antworten|responder ahora|立即回答|今すぐ回答)/i;
  const REASONING_MENU_RE = /(уровень рассужд|reasoning|thinking level|рівень міркув|denkstufe|razonamiento|推理)/i;
  const MODEL_BTN_SEL = 'button[data-test-id="bard-mode-menu-button"]';
  const TURN_SEL = 'article > div > div[id]';
  const dtSel = (name) => `[data-test-id="${name}"], [data-testid="${name}"]`;
  const CODE_BLOCK_SEL = 'div[data-testid="code-block"]';
  const FILE_VIEWER_SEL = dtSel('inline-file-viewer-wrapper');
  const FILE_TOOLBAR_SEL = dtSel('generated-file-viewer-toolbar');
  const FILE_PREVIEW_SEL = dtSel('senna-text-preview-container');
  const FILE_ANCHOR_SEL = `${dtSel('viewer-export-button')}, ${dtSel('viewer-fullscreen-button')}, ${dtSel('viewer-close-button')}`;
  const FILE_FS_SEL = dtSel('viewer-fullscreen-button');
  const FILE_CHIP_SEL = dtSel('generated-file-chip');
  const FILE_OPEN_BTN_SEL = dtSel('open-button');
  const FILE_CLOSE_BTN_SEL = dtSel('viewer-close-button');
  const STUDIO_BTN_SEL = dtSel('studio-sidebar-button');
  const USER_QUERY_SEL = 'section[data-test-id="user-query"]';
  const MODEL_RESP_SEL = 'section[data-test-id="model-response"]';
  const PROMPT_EDIT_SEL = 'section[data-test-id="user-query"] textarea, section[data-test-id="user-query"] [contenteditable="true"]';
  const MENU_ITEM_SEL = '[role="menu"] [role="menuitem"], [role="menu"] [role="menuitemradio"], [role="listbox"] [role="option"]';
  const INPUT_ROOT_SEL = '[data-chat-composer-dock]';
  const NAV_CONV_SEL = '[data-test-id="side-nav"] [data-test-id="conversation"]';
  const INPUT_STOP_SEL = 'button[aria-label*="Stop" i], button[aria-label*="Остановить" i], button[aria-label*="Прервать" i], button[aria-label*="Стоп" i], button[data-testid*="stop" i], button[data-test-id*="stop" i]';
  const VIDEO_NODE_SEL = 'video, iframe[src*="youtube"], iframe[src*="youtu.be"], iframe[src*="vimeo"], [data-test-id*="youtube"], [data-test-id*="video"]';
  const MEDIA_EXCLUDE_SEL = `[data-testid="chat-response-action-bar"], [data-test-id="generated-file-chip"], [data-testid="ice-code-block"], ${FILE_VIEWER_SEL}, [data-hide-from-message-actions]`;

  const SOUNDS = {
    start: [
      null,
      [{ f: 520, f2: 680, d: 0.08, t: 0, type: 'sine', v: 0.14 }],
      [{ f: 440, f2: 660, d: 0.11, t: 0, type: 'triangle', v: 0.14 }],
      [{ f: 587, d: 0.06, t: 0, type: 'sine', v: 0.12 }, { f: 784, d: 0.08, t: 0.07, type: 'sine', v: 0.12 }],
      [{ f: 330, f2: 440, d: 0.14, t: 0, type: 'sine', v: 0.15 }],
    ],
    done: [
      null,
      [{ f: 587, d: 0.14, t: 0, type: 'sine', v: 0.15 }, { f: 880, d: 0.24, t: 0.11, type: 'sine', v: 0.15 }],
      [{ f: 523, d: 0.11, t: 0, type: 'triangle', v: 0.13 }, { f: 659, d: 0.11, t: 0.09, type: 'triangle', v: 0.13 }, { f: 784, d: 0.24, t: 0.18, type: 'triangle', v: 0.14 }],
      [{ f: 880, d: 0.34, t: 0, type: 'sine', v: 0.13 }, { f: 1760, d: 0.22, t: 0, type: 'sine', v: 0.05 }],
      [{ f: 659, d: 0.13, t: 0, type: 'sine', v: 0.14 }, { f: 988, d: 0.26, t: 0.13, type: 'sine', v: 0.15 }],
    ],
  };

  const DICT = {
    en: {
      h5: '5h', wk: 'Wk', weekFull: 'Weekly', soon: 'soon', gen: 'Generating', genEll: 'Generating…',
      done: 'Done', chars: 'chars', sync: 'syncing…', err: 'failed', loadLim: 'Syncing usage…',
      dynQuota: 'dynamic quota', img: 'img', vid: 'vid',
      imgWord: 'Image', vidWord: 'Video', prompt: 'Prompt', cached: '[cached] ',
      lastMsg: 'Last message', total: 'total', on: 'ON', off: 'OFF',
      color: 'Color stripes', gray: 'B&W fill', modsAll: 'Mods + Previews', modsOnly: 'Layout mods only',
      tipsOnly: 'Hover previews only', usageOnly: 'Usage bar', usageLock: 'Usage + Model lock',
      lockOnly: 'Model lock only', modelSaved: 'Default model', modelNone: 'pick any model in menu',
      modLocked: 'Pre-selected by mod', modChangeHint: 'pick another in menu to change',
      usageHint: 'Click: cycle · Right-click: pin current model · Or pick in Gemini menu',
      tipCards: 'Left chat size indicator', tipLeftMods: 'Left sidebar mods & tooltips',
      tipUsage: 'Usage bar & default model lock', tipDisc: 'Hide disclaimer under input',
      tipWide: 'Wide chat', tipLines: 'Line limit (code & prompts)',
      tipCodeExp: 'Expand all code blocks', tipCodeCol: 'Collapse all code blocks',
      tipSndStart: 'Start-work sound', tipSndDone: 'Finished-work sound',
      tipSndHint: 'click to cycle 1–4 / off', tipIdx: 'Index current chat into cache',
      tipIdxAll: 'Index ALL sidebar chats (can take several minutes)',
      tipClear: 'Clear cache options', tipHistoryMode: 'Local History Archive (offline & deleted turns)',
      tipHide: 'Close sidebar', tipOpen: 'Open minimap / History archive',
      tipFeedback: 'Report a bug / Contact author (@asimo on Telegram) · Tip: press Alt+Shift+D first to copy debug JSON',
      tipResize: 'Drag to resize (double-click to reset)',
      tipLeftSz: 'Left Gemini bar size (click to reset)', tipChatSz: 'Chat text size (click to reset)',
      tipMapSz: 'Right minimap size (click to reset)', tipTopExp: 'Expand top menu (2 per row)',
      tipTopCol: 'Collapse top menu into 1 icon row', codeTop: 'Return to start of code block',
      codeExp: 'Expand code', codeCol: 'Collapse code',
      copyFile: 'Copy', copyFileTip: 'Copy full file contents', fileCopied: 'Copied',
      copyPreview: 'Copy full', copyPreviewTip: 'Download and copy full file contents',
      toastFileCopied: '✓ File copied', toastPreviewCopied: '⚠ Could not auto-fetch full file — click Export → Download',
      fileLoadBtn: 'Load full', fileLoadTip: 'Download full file into spoiler & cache (1+ MB)',
      fileLoading: 'Loading full file…', fileLargeHint: '1+ MB — click Load full',
      sortDefault: 'Default (Gemini)', sortCountDesc: 'Most messages ↓', sortCountAsc: 'Fewest messages ↑',
      sortRecent: 'Recently updated', showAllCached: 'Show all cached', sortChats: 'Sort chats', leftGlide: 'Edge-zone glide',
      loadingLeftList: '↓ Scanning sidebar chats…',
      fileExp: 'Expand file', fileCol: 'Collapse file',
      askLines: 'Lines to show in collapsed code blocks and long user prompts?',
      clearedChat: '✓ Chat cache cleared', clearedAll: '✓ All cache deleted',
      loadingHist: '↑ Loading history… (cancel)', indexing: '↑ Indexing… (cancel)',
      indexed: '✓ Indexed', openLeft: 'Open left sidebar to list chats',
      stopped: 'Batch indexing stopped', escStop: 'Esc to stop',
      askAll: (n) => `Index all ${n} chats from the left sidebar into cache?\n\nThis opens each chat one by one and loads its full earlier history (several minutes). Press Esc or click status to stop.`,
      archive: 'Archive', backChat: '← Chat', backChats: '← Chats',
      emptyArchive: 'Archive is empty · Import a ZIP backup or index chats in Gemini',
      missingBadge: '✕ Removed / Edited',
      hintClickPin: 'Click: pin',
      hintClickOpen: 'Click: open',
      hintPinned: '📌 Pinned',
      copyPrompt: 'Prompt',
      copyAnswer: 'Answer',
      copyBoth: 'Both',
      copyPromptTip: 'Copy full prompt',
      copyAnswerTip: 'Copy full answer',
      copyBothTip: 'Copy prompt and answer',
      toastPromptCopied: '✓ Prompt copied',
      toastAnswerCopied: '✓ Answer copied',
      toastBothCopied: '✓ Prompt & answer copied',
      trashClearCur: 'Clear current chat',
      trashDelAll: 'Delete ALL cache',
      trashCancel: 'Cancel',
      trashWarn: (n, mb) => `Delete ALL cached chats (${n}), removed messages, and cached images (~${mb} MB)? This cannot be undone.`,
      trashBackupFirst: 'ZIP ↓ Backup first',
      trashConfirmAll: 'Yes, delete all',
      chatsWord: 'chats',
      zipExportTip: 'Export full archive (chats + images) to .zip',
      zipImportTip: 'Import .zip or .json backup (merge-safe)',
      zipExporting: '⏳ Building ZIP backup…',
      zipExported: (c, i, f = 0) => `✓ Exported: ${c} chats, ${i} images${f ? `, ${f} files` : ''}`,
      zipImporting: '⏳ Importing backup…',
      zipImported: (c, i, f = 0) => `✓ Imported: +${c} chats, +${i} images${f ? `, +${f} files` : ''}`,
      dlFile: 'Download',
      userFileTag: 'Sent',
      aiFileTag: 'AI',
      zipInvalid: '✕ Invalid backup file',
      untitledChat: 'Untitled chat',
      dbgCollecting: '⏳ Collecting debug report…',
      dbgCopied: '✓ Debug report copied (Alt+Shift+D)',
      dbgDownloaded: '✓ Debug report downloaded (Alt+Shift+D)',
      dbgFailed: '✕ Debug capture failed',
      quotaWarn: '⚠ Storage full: export ZIP or clear cache',
      partialCacheBar: '↑ Not fully cached · Load earlier',
      partialCacheTip: 'Earlier messages may exist above — click to index full chat',
      fullyCachedTip: '✓ Full chat cached (click to re-check)',
      navUncachedMeta: 'Not cached yet · open or click ⇪ to index',
      fileWord: 'File',
    },
    ru: {
      h5: '5ч', wk: 'Нед.', weekFull: 'Неделя', soon: 'скоро', gen: 'Генерация', genEll: 'Генерация…',
      done: 'Готово', chars: 'симв.', sync: 'синхр.…', err: 'ошибка', loadLim: 'Загрузка лимитов…',
      dynQuota: 'динамическая квота', img: 'изобр.', vid: 'видео',
      imgWord: 'Изображение', vidWord: 'Видео', prompt: 'Запрос', cached: '[кэш] ',
      lastMsg: 'Последнее сообщение', total: 'всего', on: 'ВКЛ', off: 'ВЫКЛ',
      color: 'Цветные полосы', gray: 'Ч/Б заливка', modsAll: 'Моды + Превью', modsOnly: 'Только моды панели',
      tipsOnly: 'Только превью чатов', usageOnly: 'Полоска лимитов', usageLock: 'Лимиты + Фиксация модели',
      lockOnly: 'Только фиксация модели', modelSaved: 'Модель по умолчанию', modelNone: 'выберите модель в меню',
      modLocked: 'Выбрано модом', modChangeHint: 'смените в меню для обновления',
      usageHint: 'Клик: режим · ПКМ: закрепить текущую модель · Или выберите в меню Gemini',
      tipCards: 'Индикатор размера чатов слева', tipLeftMods: 'Моды и превью левой панели',
      tipUsage: 'Лимиты (5ч/нед.) и модель по умолчанию', tipDisc: 'Скрывать дисклеймер под строкой ввода',
      tipWide: 'Широкий чат', tipLines: 'Лимит строк (код и длинные запросы)',
      tipCodeExp: 'Развернуть все блоки кода', tipCodeCol: 'Свернуть все блоки кода',
      tipSndStart: 'Звук старта ответа', tipSndDone: 'Звук завершения ответа',
      tipSndHint: 'клик — переключить 1–4 / выкл', tipIdx: 'Проиндексировать весь текущий чат в кэш',
      tipIdxAll: 'Проиндексировать ВСЕ чаты слева (может занять несколько минут)',
      tipClear: 'Меню очистки кэша', tipHistoryMode: 'Локальный архив истории (офлайн и удалённые)',
      tipHide: 'Закрыть боковую панель', tipOpen: 'Открыть миникарту / Архив истории',
      tipFeedback: 'Сообщить о баге / написать автору (@asimo в Telegram) · Совет: сначала нажмите Alt+Shift+D для копирования отчёта',
      tipResize: 'Потяните для изменения ширины (2× клик — сброс)',
      tipLeftSz: 'Левая панель Gemini (клик — сброс)', tipChatSz: 'Текст чата (клик — сброс)',
      tipMapSz: 'Правый сайдбар-миникарта (клик — сброс)', tipTopExp: 'Развернуть верхнее меню (2 в ряд)',
      tipTopCol: 'Свернуть верхнее меню в 1 строку иконок', codeTop: 'К началу блока кода',
      codeExp: 'Развернуть код', codeCol: 'Свернуть код',
      copyFile: 'Копировать', copyFileTip: 'Скопировать содержимое файла', fileCopied: 'Скопировано',
      copyPreview: 'Копировать', copyPreviewTip: 'Загрузить и скопировать полный файл',
      toastFileCopied: '✓ Файл скопирован', toastPreviewCopied: '⚠ Не удалось автозагрузить файл — используйте Экспортировать → Скачать',
      fileLoadBtn: 'Загрузить', fileLoadTip: 'Скачать полный файл в спойлер и кэш (1+ МБ)',
      fileLoading: 'Загрузка файла…', fileLargeHint: '1+ МБ — нажмите Загрузить',
      sortDefault: 'По умолчанию (Gemini)', sortCountDesc: 'Больше сообщений ↓', sortCountAsc: 'Меньше сообщений ↑',
      sortRecent: 'Недавно обновлённые', showAllCached: 'Показать все из кэша', sortChats: 'Сортировка чатов', leftGlide: 'Плавный скролл у краёв',
      loadingLeftList: '↓ Загрузка списка чатов…',
      fileExp: 'Развернуть файл', fileCol: 'Свернуть файл',
      askLines: 'Сколько первых строк показывать в свёрнутом блоке кода и длинных сообщениях?',
      clearedChat: '✓ Кэш чата очищен', clearedAll: '✓ Весь кэш удалён',
      loadingHist: '↑ Подгрузка истории… (отмена)', indexing: '↑ Индексация… (отмена)',
      indexed: '✓ В кэше', openLeft: 'Откройте левую панель со списком чатов',
      stopped: 'Индексация остановлена', escStop: 'Esc — стоп',
      askAll: (n) => `Проиндексировать все ${n} чатов из левой панели?\n\nСкрипт будет по очереди открывать каждый чат и подгружать всю раннюю историю (несколько минут). Остановить можно клавишей Esc или кликом по статусу.`,
      archive: 'Архив', backChat: '← Чат', backChats: '← Чаты',
      emptyArchive: 'Архив пуст · Импортируйте ZIP-бэкап или проиндексируйте чаты в Gemini',
      missingBadge: '✕ Удалено / Изменено',
      hintClickPin: 'Клик: закрепить',
      hintClickOpen: 'Клик: открыть',
      hintPinned: '📌 Закреплено',
      copyPrompt: 'Запрос',
      copyAnswer: 'Ответ',
      copyBoth: 'Оба',
      copyPromptTip: 'Скопировать весь запрос',
      copyAnswerTip: 'Скопировать весь ответ',
      copyBothTip: 'Скопировать запрос и ответ',
      toastPromptCopied: '✓ Запрос скопирован',
      toastAnswerCopied: '✓ Ответ скопирован',
      toastBothCopied: '✓ Запрос и ответ скопированы',
      trashClearCur: 'Очистить текущий чат',
      trashDelAll: 'Удалить ВЕСЬ кэш',
      trashCancel: 'Отмена',
      trashWarn: (n, mb) => `Удалить ВСЕ сохранённые чаты (${n}), удалённые сообщения и кэш изображений (~${mb} МБ)? Это действие необратимо.`,
      trashBackupFirst: 'ZIP ↓ Сначала бэкап',
      trashConfirmAll: 'Да, удалить всё',
      chatsWord: 'чатов',
      zipExportTip: 'Экспортировать весь архив (чаты + картинки) в .zip',
      zipImportTip: 'Импортировать .zip или .json бэкап (безопасное слияние)',
      zipExporting: '⏳ Сборка ZIP-бэкапа…',
      zipExported: (c, i, f = 0) => `✓ Экспорт: ${c} чатов, ${i} изобр.${f ? `, ${f} файл.` : ''}`,
      zipImporting: '⏳ Импорт бэкапа…',
      zipImported: (c, i, f = 0) => `✓ Импорт: +${c} чатов, +${i} изобр.${f ? `, +${f} файл.` : ''}`,
      dlFile: 'Скачать',
      userFileTag: 'Ваш',
      aiFileTag: 'ИИ',
      zipInvalid: '✕ Некорректный файл бэкапа',
      untitledChat: 'Чат без названия',
      dbgCollecting: '⏳ Сбор отчёта отладки…',
      dbgCopied: '✓ Отчёт отладки скопирован (Alt+Shift+D)',
      dbgDownloaded: '✓ Отчёт отладки скачан (Alt+Shift+D)',
      dbgFailed: '✕ Ошибка сбора отладки',
      quotaWarn: '⚠ Нет места в кэше: сделайте ZIP-бэкап или очистите кэш',
      partialCacheBar: '↑ Не весь чат в кэше · Загрузить',
      partialCacheTip: 'Выше могут быть ранние сообщения — клик для полной индексации',
      fullyCachedTip: '✓ Весь чат в кэше (клик — перепроверить)',
      navUncachedMeta: 'Ещё не в кэше · откройте или нажмите ⇪',
      fileWord: 'Файл',
    },
    uk: { h5: '5г', wk: 'Тиж.', gen: 'Генерація', done: 'Готово', chars: 'симв.', modLocked: 'Обрано модом', on: 'УВІМК', off: 'ВИМК' },
    de: { h5: '5h', wk: 'Wo.', gen: 'Generiert', done: 'Fertig', chars: 'Zeichen', modLocked: 'Vom Mod gewählt', on: 'AN', off: 'AUS' },
    es: { h5: '5h', wk: 'Sem.', gen: 'Generando', done: 'Listo', chars: 'caract.', modLocked: 'Preseleccionado por mod', on: 'ON', off: 'OFF' },
    zh: { h5: '5小时', wk: '周', gen: '生成中', done: '完成', chars: '字', modLocked: '插件已锁定默认', on: '开', off: '关' },
  };

  const getLocale = () => (document.documentElement.lang || navigator.language || 'en');
  const getLang2 = () => getLocale().toLowerCase().slice(0, 2);
  const t = (key, ...args) => {
    const lang = getLang2();
    const val = (DICT[lang] && DICT[lang][key] !== undefined) ? DICT[lang][key] : DICT.en[key];
    return typeof val === 'function' ? val(...args) : (val ?? key);
  };

  function formatLines(n) {
    const l = getLang2();
    if (l === 'ru' || l === 'uk') {
      const m10 = n % 10;
      const m100 = n % 100;
      const w = l === 'uk'
        ? ((m10 === 1 && m100 !== 11) ? 'рядок' : (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) ? 'рядки' : 'рядків')
        : ((m10 === 1 && m100 !== 11) ? 'строка' : (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) ? 'строки' : 'строк');
      return `${n} ${w}`;
    }
    if (l === 'zh') return `${n} 行`;
    if (l === 'de') return n === 1 ? '1 Zeile' : `${n} Zeilen`;
    if (l === 'es') return n === 1 ? '1 línea' : `${n} líneas`;
    return n === 1 ? '1 line' : `${n} lines`;
  }

  const clampScale = (v) => Math.round(Math.max(SCALE_MIN, Math.min(SCALE_MAX, Number(v) || 1)) * 10) / 10;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const clamp100 = (v) => Math.max(0, Math.min(100, Number(v) || 0));
  const clampSound = (v) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n >= 0 && n <= 4 ? n : 0;
  };
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
  const normText = (s) => String(s || '').replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
  function fnv64Str(str) {
    const s = String(str || '');
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + (i & 255)), 0x85ebca6b) >>> 0;
    }
    return h1.toString(36) + '_' + h2.toString(36);
  }
  function edgeSample(s) {
    const len = s.length;
    if (len <= 144) return s;
    const mid = (len >> 1) - 24;
    return s.slice(0, 48) + '|' + s.slice(mid, mid + 48) + '|' + s.slice(len - 48);
  }

  function parseJsonPref(raw, fallback) {
    if (!raw) return fallback;
    try { return JSON.parse(raw) || fallback; } catch { return fallback; }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  const storedCardMode = GM_getValue('navCardMode', null);
  const storedLeftMode = GM_getValue('leftModMode', null);
  const storedUsageMode = GM_getValue('usageMode', null);

  const CFG = {
    lineLimit: Math.max(1, Number(GM_getValue('lineLimit', 16)) || 16),
    savedWidth: Math.max(0, Number(GM_getValue('mapWidth', 0)) || 0),
    savedLeftWidth: Math.max(0, Number(GM_getValue('leftWidth', 0)) || 0),
    navTopCompact: Boolean(GM_getValue('navTopCompact', false)),
    navSort: ['default', 'countDesc', 'countAsc', 'recent'].includes(GM_getValue('navSort', 'default')) ? GM_getValue('navSort', 'default') : 'default',
    navShowAllCached: GM_getValue('navShowAllCached', true) !== false,
    navEdgeGlide: GM_getValue('navEdgeGlide', true) !== false,
    sidebarCollapsed: Boolean(GM_getValue('sidebarCollapsed', false)),
    wideChat: GM_getValue('wideChat', true) !== false,
    showDisclaimer: Boolean(GM_getValue('showDisclaimer', false)),
    sndStart: clampSound(GM_getValue('sndStart', 0)),
    sndDone: clampSound(GM_getValue('sndDone', 0)),
    navCardMode: storedCardMode !== null
      ? (Number(storedCardMode) % 3)
      : (GM_getValue('showNavCards', GM_getValue('showNavCounts', true)) !== false ? 1 : 0),
    leftModMode: storedLeftMode !== null
      ? (Number(storedLeftMode) & 3)
      : ((GM_getValue('showLeftMods', true) !== false ? 1 : 0) | (GM_getValue('showNavCards', true) !== false ? 2 : 0)),
    usageMode: storedUsageMode !== null
      ? (Number(storedUsageMode) % 4)
      : (GM_getValue('showUsageBar', true) !== false ? 1 : 0),
    savedModelPref: parseJsonPref(GM_getValue('modelPref', ''), { primary: '', secondary: '', full: '' }),
    scales: {
      left: clampScale(GM_getValue('fsLeft', 1)),
      chat: clampScale(GM_getValue('fsChat', 1)),
      map: clampScale(GM_getValue('fsMap', 1)),
    },
  };

  const hasLeftLayoutMods = () => (CFG.leftModMode & 1) !== 0;
  const hasLeftTips = () => (CFG.leftModMode & 2) !== 0;
  const isUsageBarOn = () => CFG.usageMode === 1 || CFG.usageMode === 2;
  const isModelLockOn = () => CFG.usageMode === 2 || CFG.usageMode === 3;

  const VAULT = {
    db: null,
    dbPromise: null,
    ready: false,
    metaMap: new Map(),
    chatMem: new Map(),
    chatLoadInflight: new Map(),
    dirtyChatSaves: new Map(),
    flushTimer: 0,
    flushRetryStreak: 0,
    lastSavedChatSig: '',
    urlToHash: new Map(),
    queuedImgKeys: new Set(),
    imageQueue: [],
    imageQueueBusy: false,
    fileMem: new Map(),
    fileInflight: new Map(),
    filePendingLarge: new Map(),
    fileCaptureBusy: false,
    fileAutoOpened: new Set(),
    fileUserClosed: new Set(),
    fileAutoTimer: 0,
    pendingUserFiles: [],
    inflightUserFiles: new Map(),
    harvestedFileUrls: new Set(),
    epoch: 0,
    metaRev: 0,
    pausedSaveChatId: '',
    deletedChats: new Set(),
  };

  const GEN = {
    state: 'init',
    endedAt: 0,
    finishingAt: 0,
    lastMeta: null,
    activeStarts: new Map(),
    recentDone: null,
    clearStartTimer: 0,
    liveCodeObs: null,
    liveCodeTimer: 0,
    liveCodeTurnEl: null,
    userStopped: false,
    lastLivePromptSig: '',
    suppressSoundUntil: Date.now() + 4000,
    routeChangedAt: Date.now(),
    lastUserSendAt: 0,
    lastUserSendChatId: '',
    lastUserSendPrompt: '',
    lastUserSendPrevTurnId: '',
    bgWorking: new Map(),
    bgProbeBusy: false,
    bgLastProbe: '',
    bgMonitorInstalled: false,
    activeStreams: new Map(),
    bgStreamLog: [],
    bgPerfLog: [],
    bgDoneLog: [],
    recentStreamStarts: [],
    doneTimer: null,
    initBusyTimer: null,
    checkTimer: null,
    streamPollTimer: null,
    audioCtx: null,
    lastScrollBottomAt: 0,
    sendScrollTimer: 0,
    sendScrollPrevId: '',
    liftedAnswerEl: null,
    lastLiftCheckAt: 0,
    measureCtx: null,
    modelLockPathTried: '',
    modelLockRetries: 0,
    modelEnforcing: false,
    modelEnforceTimer: 0,
    modelBtnHovered: false,
    modelTipObs: null,
    modelPillObs: null,
    boundModelBtnEl: null,
    lastObservedModelFull: '',
    lastModelBtnClickAt: 0,
  };

  const HIST = {
    mode: false,
    view: 'chats',
    chatId: '',
    turns: [],
    turnsById: new Map(),
    pinnedTurnId: null,
    unpinTimer: 0,
    activeObjectUrls: [],
    readerRenderSeq: 0,
    trashMenuEl: null,
    zipInputEl: null,
    searchEl: null,
    searchInput: null,
    searchClear: null,
    query: '',
    searchTimer: 0,
    searchSeq: 0,
    navSeq: 0,
    chatMatches: null,
  };

  const MM = {
    booted: false,
    currentPath: location.pathname,
    dbgBusy: false,
    measuredLineHeight: 0,
    measuredPrePadTop: 12,
    measuredQueryLH: 0,
    jumpAnimCancel: null,
    flashEl: null,
    flashTimer: 0,
    isScrubbing: false,
    suppressClickUntil: 0,
    batchIndexJob: null,
    lastNavSig: '',
    lastCachedNavSig: '',
    cachedNavEl: null,
    lctrlAllBtn: null,
    lctrlSortBtn: null,
    lctrlGlideBtn: null,
    lpanVpEl: null,
    lpanRaf: 0,
    lpanVel: 0,
    lpanTargetVel: 0,
    lpanScrollF: 0,
    lpanLastTs: 0,
    lpanTipTimer: 0,
    lpanPendingItem: null,
    navTipReleaseTimer: 0,
    hoveredNavItem: null,
    mode: 'fill',
    rowH: 21,
    panY: 0,
    panTarget: 0,
    maxPan: 0,
    panHover: false,
    panRaf: 0,
    vpTop: 0,
    vpH: 0,
    railH: 0,
    leftPx: 0,
    tipTimer: 0,
    pendingTipEl: null,
    lastScaleSig: '',
    lastLeftSig: '',
    orderedRowIds: [],
    scrollerObs: null,
    navObs: null,
    sidenavClassObs: null,
    sidenavRO: null,
    pennantStyleEl: null,
    pennantWidth: 0,
    pennantGeo: null,
    inputObs: null,
    turnIO: null,
    boundScrollerEl: null,
    boundNavListEl: null,
    boundSidenavEl: null,
    boundInputEl: null,
    boundTurnHostEl: null,
    lastDomTurnCount: 0,
    minimapEl: null,
    edgeDockEl: null,
    reopenBtn: null,
    topSpoilerBtn: null,
    disclaimerBtn: null,
    linesBtn: null,
    toggleAllBtn: null,
    wideBtn: null,
    usageBtn: null,
    navCardsBtn: null,
    leftModsBtn: null,
    indexAllBtn: null,
    startSndBtn: null,
    doneSndBtn: null,
    indexBtn: null,
    clearBtn: null,
    historyBtn: null,
    histBarEl: null,
    bodyEl: null,
    railEl: null,
    railMarksEl: null,
    railThumbEl: null,
    viewportEl: null,
    listEl: null,
    statusEl: null,
    partialBarEl: null,
    tipEl: null,
    scrollerEl: null,
    scanTimer: null,
    statusClearTimer: null,
    scrollRaf: 0,
    activeTurnId: '',
    dirtyEditTurnId: '',
    dirtyEditTurnUntil: 0,
    activeHistoryJob: null,
    lastRenderSig: '',
    scaleLabels: {},
    itemsById: new Map(),
    rowById: new Map(),
    inViewRows: new Set(),
    turnMemo: new WeakMap(),
    observedTurns: new WeakSet(),
  };

  const DBG = {
    syncCount: 0, lastSyncMs: 0, maxSyncMs: 0, totalSyncMs: 0,
    lastFlushMs: 0, lastRenderMs: 0, lastTrashMs: null, bgTicksSkipped: 0, vaultGuardSkips: 0, memEvicts: 0, flushRetries: 0,
    longTasks: [],
    errors: [],
  };
  function recordDbgErr(where, err) {
    DBG.errors.push({ where, msg: String(err?.message || err).slice(0, 140), ts: Date.now() });
    if (DBG.errors.length > 8) DBG.errors.shift();
  }

  const U = {
    ui: null,
    anchor: null,
    user: null,
    data: null,
    view: null,
    lastFetchAt: 0,
    error: null,
    inflight: null,
    fetchGen: 0,
    manualBusy: false,
    hoverEdge: '',
    mode: 'idle',
    gen: null,
    doneTimer: 0,
    model: 'Gemini',
    modelAt: 0,
    lastCharAt: 0,
    charIdleId: 0,
    insetsKey: '',
    pillRO: null,
    pillRoRaf: 0,
    pillLastDim: '',
    errRetryAt: 0,
  };

  function getChatId(pathname = location.pathname) {
    const m = pathname.match(/\/(?:app|gem\/[^/]+|notebook)\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
  }

  function updateCollapsedHeightVar() {
    const rootStyle = document.documentElement.style;
    const lh = MM.measuredLineHeight || 20.5;
    const qLh = MM.measuredQueryLH || 24;
    rootStyle.setProperty('--gch-line-limit', String(CFG.lineLimit));
    rootStyle.setProperty('--gch-collapsed-h', `${Math.ceil(lh * CFG.lineLimit + MM.measuredPrePadTop + 6)}px`);
    rootStyle.setProperty('--gch-q-collapsed-h', `${Math.ceil(qLh * CFG.lineLimit + 2)}px`);
  }

  function getMaxSidebarWidth() {
    return Math.max(MIN_MAP_WIDTH, Math.min(MAX_MAP_WIDTH, Math.floor(window.innerWidth * 0.42)));
  }

  function getMaxLeftWidth() {
    return Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, Math.floor(window.innerWidth * 0.42)));
  }

  const initialDockW = (getChatId() && !CFG.sidebarCollapsed && window.innerWidth >= MIN_VIEWPORT_FOR_DOCK)
    ? Math.max(MIN_MAP_WIDTH, Math.min(getMaxSidebarWidth(), CFG.savedWidth || DEFAULT_MAP_WIDTH))
    : 0;
  const initialLeftW = (hasLeftLayoutMods() && CFG.savedLeftWidth > 0)
    ? Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), CFG.savedLeftWidth))
    : 0;

  // Dynamic pixel-locked Golden-Ratio Rounded Equalizer Pennant: bar width is strictly capped (<=3px), never stretches on wide sidebars
  function buildPennantGeo(rowW = 270) {
    const rw = Math.max(140, Math.min(600, Number(rowW) || 270));
    const phi = (1 + Math.sqrt(5)) / 2;
    const invPhi2 = 1 / (phi * phi);
    const xInset = 4;
    const reachMax = rw * 0.74;
    const w0 = Math.min(3.0, Math.max(2.2, rw * 0.0135));
    const wEnd = 0.85;
    const ratio = w0 / wEnd;
    const dEnd = (reachMax - xInset) / (ratio - 1);
    const d0 = dEnd * ratio;
    const vAbs = +(xInset + d0).toFixed(2);
    const step0 = w0 / invPhi2;
    const scale = 1 - step0 / d0;
    const r = 1 / scale;
    const leftPad = +(step0 * 2).toFixed(2);
    const workW = +(vAbs + leftPad).toFixed(2);
    const h0 = 28;
    const ticks = [];
    const staticRects = [];
    const workRects = [];
    for (let k = -3; k < 140; k++) {
      const dk = d0 * Math.pow(r, -k);
      const x1 = vAbs - dk;
      const step = dk * (1 - scale);
      const w = step * invPhi2;
      if (x1 > reachMax + 8) break;
      if (x1 + w < -leftPad) continue;
      const h = Math.max(2.8, h0 * (dk / d0));
      const y = (32 - h) / 2;
      const rx = w / 2;
      const ry = Math.min(h / 2, rx);
      const u = Math.min(1, Math.max(0, (x1 - xInset) / Math.max(1, reachMax - xInset)));
      const op = +(1 - 0.62 * Math.pow(u, 0.85)).toFixed(3);
      workRects.push(`<rect x='${(x1 + leftPad).toFixed(2)}' y='${y.toFixed(2)}' width='${w.toFixed(2)}' height='${h.toFixed(2)}' rx='${rx.toFixed(2)}' ry='${ry.toFixed(2)}' fill='white' fill-opacity='${op}'/>`);
      if (k >= 0 && x1 <= reachMax) {
        ticks.push([+x1.toFixed(2), +(x1 + w).toFixed(2), +w.toFixed(2), +(op * 100).toFixed(1)]);
        staticRects.push(`<rect x='${x1.toFixed(2)}' y='${y.toFixed(2)}' width='${w.toFixed(2)}' height='${h.toFixed(2)}' rx='${rx.toFixed(2)}' ry='${ry.toFixed(2)}' fill='white' fill-opacity='${op}'/>`);
      }
    }
    const toMaskUri = (vbW, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${vbW} 32' preserveAspectRatio='none'>${body}</svg>`)}")`;
    return {
      rowW: rw,
      ticks,
      vAbs,
      leftPad,
      workW,
      scaleStr: scale.toFixed(6),
      staticMask: toMaskUri(vAbs.toFixed(2), staticRects.join('')),
      workMask: toMaskUri(workW.toFixed(2), workRects.join('')),
    };
  }

  function syncPennantStyle(explicitLeftW = 0, exact = false) {
    let rawW = 0;
    const leftZoom = CFG.scales.left || 1;
    if (explicitLeftW > 120) {
      rawW = (explicitLeftW / leftZoom) - 18;
    } else {
      const sampleA = document.querySelector('[data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row) > a');
      if (sampleA && sampleA.clientWidth > 80) {
        rawW = sampleA.clientWidth;
      } else {
        const sn = document.querySelector('[data-test-id="side-nav"]');
        if (sn && sn.clientWidth > 120) rawW = (sn.clientWidth / leftZoom) - 18;
        else rawW = (initialLeftW > 120 ? initialLeftW / leftZoom : 288) - 18;
      }
    }
    const qW = Math.max(140, Math.min(600, exact ? Math.round(rawW) : Math.round(rawW / 8) * 8));
    if (MM.pennantStyleEl?.isConnected && MM.pennantWidth === qW) return;
    MM.pennantWidth = qW;
    const geo = buildPennantGeo(qW);
    MM.pennantGeo = geo;
    if (!MM.pennantStyleEl) {
      MM.pennantStyleEl = document.createElement('style');
      MM.pennantStyleEl.id = 'gch-pennant-style';
    }
    MM.pennantStyleEl.textContent = `
      body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier]:not([data-gch-working="1"]) > a::before { width: ${geo.vAbs}px !important; -webkit-mask-image: ${geo.staticMask} !important; mask-image: ${geo.staticMask} !important; }
      [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a::before { left: -${geo.leftPad}px !important; width: ${geo.workW}px !important; -webkit-mask-image: ${geo.workMask} !important; mask-image: ${geo.workMask} !important; }
      @keyframes gch-work-march { from { transform: translate3d(0, 0, 0) scale(1); } to { transform: translate3d(0, 0, 0) scale(${geo.scaleStr}); } }
    `;
    if (!MM.pennantStyleEl.isConnected) (document.head || document.documentElement).appendChild(MM.pennantStyleEl);
  }

  // --- 1. CSS-first ---
  const DARK_THEME_VARS = `
      --gch-sidebar-bg: #1e1f20; --gch-tip-bg: rgba(30, 31, 32, 0.98); --gch-code-hdr: #282a2c;
      --gch-border: rgba(255, 255, 255, 0.11); --gch-text: #e3e3e3; --gch-muted: #9aa0a6;
      --gch-a-bg: rgba(255, 255, 255, 0.055); --gch-active: #8ab4f8; --gch-inview-bg: rgba(138, 180, 248, 0.12);
      --gch-code-bg: rgba(138, 180, 248, 0.18); --gch-img-bg: rgba(129, 201, 149, 0.18); --gch-img-fg: #81c995;
      --gch-vid-bg: rgba(197, 138, 249, 0.18); --gch-vid-fg: #c58af9; --gch-file-bg: rgba(120, 217, 236, 0.17); --gch-file-fg: #78d9ec; --gch-btn-hover: rgba(255, 255, 255, 0.11);
      --gch-track: rgba(255, 255, 255, 0.12); --gch-warn: #fdd663; --gch-warn-t: #fdd663;
      --gch-danger: #f28b82; --gch-danger-t: #f28b82; --gch-danger-bg: rgba(242, 139, 130, 0.14);`;
  const style = document.createElement('style');
  style.id = 'gch-styles';
  style.textContent = `
    :root { --gch-dock-w: ${initialDockW}px; --gch-left-w: ${initialLeftW ? `${initialLeftW}px` : '308px'}; --gch-line-limit: ${CFG.lineLimit}; --gch-collapsed-h: ${Math.ceil(CFG.lineLimit * 20.5 + 18)}px; --gch-q-collapsed-h: ${Math.ceil(CFG.lineLimit * 24 + 2)}px; --gch-fs-left: ${CFG.scales.left}; --gch-fs-chat: ${CFG.scales.chat}; --gch-fs-map: ${CFG.scales.map}; --gch-mm-row-h: 21px; --gch-mm-card-max: 145px; --gch-mm-q-lines: 2; --gch-mm-a-lines: 3; --gch-sidebar-bg: #f0f4f9; --gch-tip-bg: rgba(248, 249, 250, 0.98); --gch-code-hdr: #e9eef6; --gch-border: rgba(0, 0, 0, 0.12); --gch-text: #1f1f1f; --gch-muted: #5f6368; --gch-a-bg: rgba(0, 0, 0, 0.045); --gch-active: #1a73e8; --gch-inview-bg: rgba(26, 115, 232, 0.1); --gch-code-bg: rgba(26, 115, 232, 0.15); --gch-img-bg: rgba(24, 128, 56, 0.13); --gch-img-fg: #188038; --gch-vid-bg: rgba(132, 48, 206, 0.13); --gch-vid-fg: #8430ce; --gch-file-bg: rgba(0, 123, 131, 0.13); --gch-file-fg: #007b83; --gch-btn-hover: rgba(0, 0, 0, 0.09); --gch-track: rgba(0, 0, 0, 0.09); --gch-warn: #e37400; --gch-warn-t: #b06000; --gch-danger: #d93025; --gch-danger-t: #b3261e; --gch-danger-bg: rgba(217, 48, 37, 0.12); }
    body.dark-theme { ${DARK_THEME_VARS} }
    @media (prefers-color-scheme: dark) { body:not(.light-theme):not(.dark-theme) { ${DARK_THEME_VARS} } }
    body.gch-docked main.chat-app { width: calc(100vw - var(--gch-dock-w)) !important; max-width: calc(100vw - var(--gch-dock-w)) !important; box-sizing: border-box !important; }
    body.gch-docked .boqOnegoogleliteOgbOneGoogleBar { right: var(--gch-dock-w) !important; }
    body.gch-docked [data-chat-scrollport] { scrollbar-width: none !important; }
    body.gch-docked [data-chat-scrollport]::-webkit-scrollbar { display: none !important; width: 0 !important; }
    body.gch-docked [data-chat-scrollport] + [data-orientation="vertical"] { display: none !important; }
    body.gch-silent-menu [role="menu"], body.gch-silent-menu [role="listbox"], body.gch-silent-menu [data-base-ui-backdrop] { opacity: 0 !important; transition: none !important; }
    .gch-model-tip-note { display: block; margin-top: 4px; padding-top: 4px; border-top: 1px solid color-mix(in srgb, currentColor 22%, transparent); font-size: 0.9em; font-weight: 500; opacity: 0.88; white-space: normal; }
    body:not(.gch-left-mod) #gch-left-resizer, body:not(.gch-left-mod) #gch-top-spoiler-btn, body:not(.gch-left-mod) #gch-left-list-ctrls, bard-sidenav.collapsed #gch-left-resizer, bard-sidenav.collapsed #gch-top-spoiler-btn, bard-sidenav.collapsed #gch-left-list-ctrls, [data-test-id="side-nav"][data-collapsed="true"] #gch-top-spoiler-btn, [data-test-id="side-nav"][data-collapsed="true"] #gch-left-list-ctrls { display: none !important; }
    body.gch-left-mod.gch-left-w bard-sidenav-container { --bard-sidenav-open-width: var(--gch-left-w) !important; }
    body.gch-left-mod.gch-left-w bard-sidenav:not(.collapsed), body.gch-left-mod.gch-left-w [data-test-id="side-nav"][data-collapsed="false"] { width: var(--gch-left-w) !important; --x-width: var(--gch-left-w) !important; min-width: var(--gch-left-w) !important; max-width: var(--gch-left-w) !important; }
    body.gch-left-resizing bard-sidenav, body.gch-left-resizing bard-sidenav * { transition: none !important; user-select: none !important; }
    #gch-left-resizer { position: absolute; top: 0; right: 0; bottom: 0; width: 6px; cursor: ew-resize; z-index: 30; }
    #gch-left-resizer::after { content: ""; position: absolute; right: 1px; top: 0; bottom: 0; width: 2px; background: transparent; transition: background-color 0.15s; }
    #gch-left-resizer:hover::after, body.gch-left-resizing #gch-left-resizer::after { background: var(--gch-active); }
    body.gch-left-mod [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-row="1"] { position: relative !important; }
    body.gch-left-mod [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-row="1"] > a { padding-right: 34px !important; }
    .gch-left-spoiler-btn { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); z-index: 8; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--gch-muted); cursor: pointer; transition: background-color 0.15s, color 0.15s; }
    .gch-left-spoiler-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); }
    body.gch-left-mod.gch-top-compact #gch-top-spoiler-btn { color: var(--gch-active); background: var(--gch-code-bg); }
    body.gch-left-mod [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 3px !important; }
    body.gch-left-mod.gch-left-narrow [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] { grid-template-columns: minmax(0, 1fr) !important; }
    body.gch-left-mod [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] > div { min-width: 0 !important; width: 100% !important; }
    body.gch-left-mod [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] > div > span { display: flex !important; width: 100% !important; min-width: 0 !important; }
    body.gch-left-mod.gch-top-compact [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] { display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important; gap: 4px !important; }
    body.gch-left-mod.gch-top-compact [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] > div { flex: 1 1 0 !important; width: auto !important; min-width: 0 !important; }
    body.gch-left-mod.gch-top-compact [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] :is(a, button) { justify-content: center !important; padding-inline: 0 !important; }
    body.gch-left-mod.gch-top-compact [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] :is(a, button) > span { justify-content: center !important; }
    body.gch-left-mod.gch-top-compact [data-test-id="side-nav"][data-collapsed="false"] [data-gch-top-nav="1"] :is(a, button) > span > div { display: none !important; }
    body.gch-hide-disclaimer [data-chat-composer-dock] > p { display: none !important; }
    body.gch-hide-disclaimer [data-chat-composer-dock] { padding-bottom: 14px !important; }
    body.gch-nav-tip-on [role="tooltip"] { display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="1"] { --gch-t-fg: #5f6368; --gch-t-bg: rgba(95, 99, 104, 0.08); --gch-t-s1: rgba(95, 99, 104, 0.22); --gch-t-s2: rgba(95, 99, 104, 0.19); --gch-t-s3: rgba(95, 99, 104, 0.16); --gch-t-bd: rgba(95, 99, 104, 0.18); }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="2"] { --gch-t-fg: #1a73e8; --gch-t-bg: rgba(26, 115, 232, 0.085); --gch-t-s1: rgba(26, 115, 232, 0.24); --gch-t-s2: rgba(26, 115, 232, 0.2); --gch-t-s3: rgba(26, 115, 232, 0.16); --gch-t-bd: rgba(26, 115, 232, 0.22); }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="3"] { --gch-t-fg: #188038; --gch-t-bg: rgba(24, 128, 56, 0.085); --gch-t-s1: rgba(24, 128, 56, 0.24); --gch-t-s2: rgba(24, 128, 56, 0.2); --gch-t-s3: rgba(24, 128, 56, 0.16); --gch-t-bd: rgba(24, 128, 56, 0.22); }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="4"] { --gch-t-fg: #c26401; --gch-t-bg: rgba(227, 116, 0, 0.095); --gch-t-s1: rgba(227, 116, 0, 0.25); --gch-t-s2: rgba(227, 116, 0, 0.21); --gch-t-s3: rgba(227, 116, 0, 0.17); --gch-t-bd: rgba(227, 116, 0, 0.24); }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="5"] { --gch-t-fg: #c5221f; --gch-t-bg: rgba(217, 48, 37, 0.095); --gch-t-s1: rgba(217, 48, 37, 0.26); --gch-t-s2: rgba(217, 48, 37, 0.22); --gch-t-s3: rgba(217, 48, 37, 0.18); --gch-t-bd: rgba(217, 48, 37, 0.25); }
    body.dark-theme [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="1"] { --gch-t-fg: #9aa0a6; --gch-t-bg: rgba(154, 160, 166, 0.075); --gch-t-s1: rgba(154, 160, 166, 0.22); --gch-t-s2: rgba(154, 160, 166, 0.18); --gch-t-s3: rgba(154, 160, 166, 0.15); --gch-t-bd: rgba(154, 160, 166, 0.18); }
    body.dark-theme [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="2"] { --gch-t-fg: #8ab4f8; --gch-t-bg: rgba(138, 180, 248, 0.09); --gch-t-s1: rgba(138, 180, 248, 0.25); --gch-t-s2: rgba(138, 180, 248, 0.21); --gch-t-s3: rgba(138, 180, 248, 0.17); --gch-t-bd: rgba(138, 180, 248, 0.22); }
    body.dark-theme [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="3"] { --gch-t-fg: #81c995; --gch-t-bg: rgba(129, 201, 149, 0.09); --gch-t-s1: rgba(129, 201, 149, 0.25); --gch-t-s2: rgba(129, 201, 149, 0.21); --gch-t-s3: rgba(129, 201, 149, 0.17); --gch-t-bd: rgba(129, 201, 149, 0.22); }
    body.dark-theme [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="4"] { --gch-t-fg: #fdd663; --gch-t-bg: rgba(253, 214, 99, 0.095); --gch-t-s1: rgba(253, 214, 99, 0.26); --gch-t-s2: rgba(253, 214, 99, 0.22); --gch-t-s3: rgba(253, 214, 99, 0.18); --gch-t-bd: rgba(253, 214, 99, 0.24); }
    body.dark-theme [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="5"] { --gch-t-fg: #f28b82; --gch-t-bg: rgba(242, 139, 130, 0.1); --gch-t-s1: rgba(242, 139, 130, 0.28); --gch-t-s2: rgba(242, 139, 130, 0.23); --gch-t-s3: rgba(242, 139, 130, 0.19); --gch-t-bd: rgba(242, 139, 130, 0.26); }
    body.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="1"] { --gch-t-fg: #70757a; --gch-t-bg: transparent; --gch-t-s1: rgba(0, 0, 0, 0.1); --gch-t-s2: rgba(0, 0, 0, 0.09); --gch-t-s3: rgba(0, 0, 0, 0.08); --gch-t-bd: rgba(0, 0, 0, 0.1); }
    body.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="2"] { --gch-t-fg: #5f6368; --gch-t-bg: transparent; --gch-t-s1: rgba(0, 0, 0, 0.13); --gch-t-s2: rgba(0, 0, 0, 0.11); --gch-t-s3: rgba(0, 0, 0, 0.1); --gch-t-bd: rgba(0, 0, 0, 0.13); }
    body.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="3"] { --gch-t-fg: #3c4043; --gch-t-bg: transparent; --gch-t-s1: rgba(0, 0, 0, 0.17); --gch-t-s2: rgba(0, 0, 0, 0.15); --gch-t-s3: rgba(0, 0, 0, 0.13); --gch-t-bd: rgba(0, 0, 0, 0.17); }
    body.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="4"] { --gch-t-fg: #202124; --gch-t-bg: transparent; --gch-t-s1: rgba(0, 0, 0, 0.22); --gch-t-s2: rgba(0, 0, 0, 0.19); --gch-t-s3: rgba(0, 0, 0, 0.16); --gch-t-bd: rgba(0, 0, 0, 0.21); }
    body.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="5"] { --gch-t-fg: #000000; --gch-t-bg: transparent; --gch-t-s1: rgba(0, 0, 0, 0.27); --gch-t-s2: rgba(0, 0, 0, 0.23); --gch-t-s3: rgba(0, 0, 0, 0.2); --gch-t-bd: rgba(0, 0, 0, 0.26); }
    body.dark-theme.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="1"] { --gch-t-fg: #8e918f; --gch-t-s1: rgba(255, 255, 255, 0.11); --gch-t-s2: rgba(255, 255, 255, 0.09); --gch-t-s3: rgba(255, 255, 255, 0.08); --gch-t-bd: rgba(255, 255, 255, 0.1); }
    body.dark-theme.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="2"] { --gch-t-fg: #adb1b6; --gch-t-s1: rgba(255, 255, 255, 0.15); --gch-t-s2: rgba(255, 255, 255, 0.13); --gch-t-s3: rgba(255, 255, 255, 0.11); --gch-t-bd: rgba(255, 255, 255, 0.13); }
    body.dark-theme.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="3"] { --gch-t-fg: #c8ccd1; --gch-t-s1: rgba(255, 255, 255, 0.19); --gch-t-s2: rgba(255, 255, 255, 0.16); --gch-t-s3: rgba(255, 255, 255, 0.14); --gch-t-bd: rgba(255, 255, 255, 0.17); }
    body.dark-theme.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="4"] { --gch-t-fg: #e8eaed; --gch-t-s1: rgba(255, 255, 255, 0.24); --gch-t-s2: rgba(255, 255, 255, 0.2); --gch-t-s3: rgba(255, 255, 255, 0.17); --gch-t-bd: rgba(255, 255, 255, 0.21); }
    body.dark-theme.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="5"] { --gch-t-fg: #ffffff; --gch-t-s1: rgba(255, 255, 255, 0.3); --gch-t-s2: rgba(255, 255, 255, 0.25); --gch-t-s3: rgba(255, 255, 255, 0.21); --gch-t-bd: rgba(255, 255, 255, 0.26); }
    body.gch-nav-cards.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="4"] [data-test-id="conversation-title"] { font-weight: 500 !important; }
    body.gch-nav-cards.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier="5"] [data-test-id="conversation-title"] { font-weight: 600 !important; }
    [data-test-id="side-nav"] [data-test-id="conversation"] { position: relative !important; margin: 0 8px 2px 8px !important; content-visibility: auto; contain-intrinsic-size: auto 34px; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row) > a { border-radius: 7px !important; border: 1px solid transparent !important; background-color: var(--gch-a-bg) !important; box-sizing: border-box !important; transition: border-color 0.12s, background-color 0.12s !important; }
    body.gch-nav-cards.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row) > a { background-color: transparent !important; border-color: transparent !important; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier] > a { --gch-row-bg: #e8edf4; --gch-bars-w: var(--gch-log-p, 0%); --gch-fade-w: min(14%, calc(var(--gch-bars-w) * 0.36)); position: relative !important; overflow: hidden !important; background-color: var(--gch-row-bg) !important; background-image: none !important; border-color: var(--gch-t-bd) !important; }
    body.dark-theme.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier] > a { --gch-row-bg: #232426; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier] > a > * { position: relative !important; z-index: 2 !important; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier]:not([data-gch-working="1"]) > a::before { content: "" !important; position: absolute !important; top: 0 !important; bottom: 0 !important; left: 0 !important; border: 0 !important; pointer-events: none !important; z-index: 0 !important; opacity: 0.38 !important; background-color: var(--gch-t-fg, var(--gch-active)) !important; -webkit-mask-size: 100% 100% !important; mask-size: 100% 100% !important; -webkit-mask-repeat: no-repeat !important; mask-repeat: no-repeat !important; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier]:not([data-gch-working="1"]) > a::after { content: "" !important; position: absolute !important; inset: 0 !important; border-radius: inherit !important; pointer-events: none !important; z-index: 1 !important; opacity: 1 !important; transition: none !important; background: linear-gradient(90deg, transparent 0%, transparent calc(var(--gch-bars-w) - var(--gch-fade-w)), color-mix(in srgb, var(--gch-row-bg) 28%, transparent) calc(var(--gch-bars-w) - var(--gch-fade-w) * 0.62), color-mix(in srgb, var(--gch-row-bg) 76%, transparent) calc(var(--gch-bars-w) - var(--gch-fade-w) * 0.28), var(--gch-row-bg) var(--gch-bars-w), var(--gch-row-bg) 100%) !important; }
    body.gch-nav-cards.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-tier] > a { --gch-row-bg: var(--gch-sidebar-bg); border-color: transparent !important; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row):hover > a { border-color: var(--gch-t-fg, var(--gch-border)) !important; }
    body.gch-nav-cards.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row):hover > a { --gch-row-bg: color-mix(in srgb, var(--gch-text) 5.5%, var(--gch-sidebar-bg)); background-color: var(--gch-row-bg) !important; border-color: var(--gch-border) !important; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row) > a:is([aria-current="page"], [data-status="active"]) { border-color: var(--gch-t-fg, var(--gch-active)) !important; font-weight: 500; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-uncached="1"] > a { background-color: transparent !important; background-image: none !important; border: 1px dashed color-mix(in srgb, var(--gch-muted) 42%, transparent) !important; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-uncached="1"] [data-test-id="conversation-title"] { opacity: 0.74; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-uncached="1"]:hover [data-test-id="conversation-title"] { opacity: 1; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-cnt-lbl]::after { content: attr(data-gch-cnt-lbl); position: absolute; right: 32px; top: 50%; transform: translateY(-50%); padding: 1px 5px; border-radius: 5px; font: 600 10px/1.25 ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: var(--gch-t-fg, var(--gch-muted)); background: var(--gch-sidebar-bg); border: 1px solid var(--gch-t-bd, var(--gch-border)); opacity: 0; pointer-events: none; z-index: 4; transition: opacity 0.12s ease; }
    body.gch-nav-cards [data-test-id="side-nav"] .gch-nav-row[data-gch-cnt-lbl]::after { right: 8px; }
    body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-cnt-lbl]:hover::after { opacity: 1; }
    body [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a, body.gch-nav-cards [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a { --gch-row-bg: #e8edf4; --gch-bars-w: var(--gch-log-p, 38%); --gch-fade-w: min(14%, calc(var(--gch-bars-w) * 0.36)); position: relative !important; overflow: hidden !important; background-image: none !important; border-color: color-mix(in srgb, var(--gch-t-fg, var(--gch-active)) 64%, transparent) !important; background-color: var(--gch-row-bg) !important; box-shadow: 0 0 12px color-mix(in srgb, var(--gch-t-fg, var(--gch-active)) 24%, transparent), inset 0 0 12px color-mix(in srgb, var(--gch-t-fg, var(--gch-active)) 14%, transparent) !important; }
    body.dark-theme [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a { --gch-row-bg: #232426; }
    body.gch-nav-gray [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a { --gch-row-bg: var(--gch-sidebar-bg); }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a > * { position: relative !important; z-index: 2 !important; }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a::before { content: "" !important; position: absolute !important; top: 0 !important; bottom: 0 !important; border: 0 !important; pointer-events: none !important; z-index: 0 !important; opacity: 0.52 !important; background-color: var(--gch-t-fg, var(--gch-active)) !important; -webkit-mask-size: 100% 100% !important; mask-size: 100% 100% !important; -webkit-mask-repeat: no-repeat !important; mask-repeat: no-repeat !important; transform-origin: 100% 50% !important; will-change: transform, opacity; animation: gch-work-march 0.5s linear infinite, gch-work-pulse 1.8s ease-in-out infinite !important; }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"] > a::after { content: "" !important; position: absolute !important; inset: 0 !important; border-radius: inherit !important; pointer-events: none !important; z-index: 1 !important; opacity: 1 !important; transition: none !important; background: linear-gradient(90deg, transparent 0%, transparent calc(var(--gch-bars-w) - var(--gch-fade-w)), color-mix(in srgb, var(--gch-row-bg) 28%, transparent) calc(var(--gch-bars-w) - var(--gch-fade-w) * 0.62), color-mix(in srgb, var(--gch-row-bg) 76%, transparent) calc(var(--gch-bars-w) - var(--gch-fade-w) * 0.28), var(--gch-row-bg) var(--gch-bars-w), var(--gch-row-bg) 100%) !important; }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"]::before { content: "✦"; position: absolute; right: 9px; top: 50%; font-size: 13px; line-height: 1; color: var(--gch-t-fg, var(--gch-active)); text-shadow: 0 0 8px color-mix(in srgb, var(--gch-t-fg, var(--gch-active)) 72%, transparent); pointer-events: none; z-index: 3; will-change: transform, opacity; animation: gch-work-sparkle 1.8s ease-in-out infinite; transition: opacity 0.12s ease; }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"]:hover::before { opacity: 0 !important; animation: none !important; }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"][data-gch-work-time]::after { content: attr(data-gch-work-time) !important; position: absolute; right: 32px; top: 50%; transform: translateY(-50%); padding: 1px 6px; border-radius: 5px; font: 600 10px/1.25 ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; color: var(--gch-t-fg, var(--gch-active)); background: var(--gch-sidebar-bg); border: 1px solid color-mix(in srgb, var(--gch-t-fg, var(--gch-active)) 52%, transparent); opacity: 0; pointer-events: none; z-index: 4; transition: opacity 0.12s ease; }
    [data-test-id="side-nav"] .gch-nav-row[data-gch-working="1"][data-gch-work-time]::after { right: 8px; }
    [data-test-id="side-nav"] :is([data-test-id="conversation"], .gch-nav-row)[data-gch-working="1"][data-gch-work-time]:hover::after { opacity: 1 !important; }
    [data-test-id="side-nav"] [data-test-id="conversation"][data-gch-working="1"]:not(:hover) > div[style*="insetInlineEnd"] > div > div[aria-hidden="true"] { opacity: 0 !important; }
    @keyframes gch-work-pulse { 0%, 100% { opacity: 0.44; } 50% { opacity: 0.62; } }
    @keyframes gch-work-sparkle { 0%, 100% { transform: translateY(-50%) scale(0.84) rotate(0deg); opacity: 0.65; } 50% { transform: translateY(-50%) scale(1.16) rotate(45deg); opacity: 1; } }
    body.gch-left-mod [data-gch-native-flex="1"] { display: contents !important; }
    body.gch-left-mod [data-gch-sentinel-hidden="1"], body.gch-left-mod [data-gch-native-flex="1"] > :not([data-test-id="conversation"]), body.gch-left-mod [data-gch-native-flex="1"] ~ :not(#gch-cached-nav) { display: none !important; order: 999999 !important; }
    body:not(.gch-left-mod) #gch-cached-nav { display: none !important; }
    body.gch-left-mod [data-gch-sn-vp="1"] { overflow: hidden !important; display: flex !important; flex-direction: column !important; mask-image: none !important; -webkit-mask-image: none !important; }
    body.gch-left-mod [data-gch-sn-sb-hide="1"] { display: none !important; }
    body.gch-left-mod [data-gch-sn-col="1"] { flex: 1 1 0 !important; min-height: 0 !important; height: 100% !important; display: flex !important; flex-direction: column !important; }
    body.gch-left-mod [data-gch-sn-fixed="1"] { flex: 0 0 auto !important; }
    body.gch-left-mod [data-gch-sn-chats-sec="1"] { flex: 1 1 0 !important; min-height: 0 !important; display: flex !important; flex-direction: column !important; }
    body.gch-left-mod [data-gch-sn-chats-body="1"][aria-hidden="false"] { flex: 1 1 0 !important; min-height: 0 !important; display: flex !important; flex-direction: column !important; }
    body.gch-left-mod [data-gch-sn-scroll="1"] { position: relative !important; flex: 1 1 0 !important; min-height: 0 !important; overflow-y: auto !important; overflow-x: hidden !important; scrollbar-width: thin; padding-bottom: 8px; transition: box-shadow 0.16s ease; }
    body.gch-left-mod [data-gch-sn-scroll="1"][data-gch-glide-dir="up"] { box-shadow: inset 0 14px 12px -12px color-mix(in srgb, var(--gch-active) 55%, transparent); }
    body.gch-left-mod [data-gch-sn-scroll="1"][data-gch-glide-dir="down"] { box-shadow: inset 0 -14px 12px -12px color-mix(in srgb, var(--gch-active) 55%, transparent); }
    #gch-left-list-ctrls { display: inline-flex; align-items: center; gap: 2px; flex: 0 0 auto; margin-right: 2px; }
    .gch-lctrl-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 1px solid transparent; border-radius: 50%; background: transparent; color: var(--gch-muted); cursor: pointer; flex-shrink: 0; box-sizing: border-box; transition: background-color 0.12s, color 0.12s, border-color 0.12s; }
    .gch-lctrl-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); }
    .gch-lctrl-btn.gch-on { background: var(--gch-code-bg); color: var(--gch-active); border-color: color-mix(in srgb, var(--gch-active) 28%, transparent); }
    .gch-lctrl-btn[data-tag]::after { content: attr(data-tag); position: absolute; right: 0; bottom: -1px; font: 700 8px/1 ui-monospace, monospace; color: var(--gch-active); pointer-events: none; }
    #gch-cached-nav { display: contents !important; }
    .gch-nav-row { position: relative; display: flex; align-items: center; margin: 0 8px 2px 8px; min-width: 0; content-visibility: auto; contain-intrinsic-size: auto 34px; }
    .gch-nav-row > a, .gch-nav-row > a:link, .gch-nav-row > a:visited { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; height: 32px; padding: 0 8px; border-radius: 7px; border: 1px solid transparent; background-color: transparent; color: var(--gch-text) !important; text-decoration: none !important; font-family: var(--xyokq58, "Google Sans Flex", "Google Sans", system-ui, -apple-system, sans-serif); font-size: var(--xb9a6a9, 13.5px); font-weight: 400; line-height: var(--x14fpoxe, 18px); box-sizing: border-box; transition: border-color 0.12s, background-color 0.12s; }
    .gch-nav-row > a:hover { background-color: var(--gch-a-bg); border-color: var(--gch-border); }
    .gch-nav-row-title { position: relative; z-index: 1; flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: inherit; }
    [data-testid="user-prompt-bubble"]:has(button[data-testid="user-prompt-collapse-toggle"][aria-expanded="false"]) [data-testid="user-prompt-content"] { max-height: var(--gch-q-collapsed-h) !important; }
    [data-testid="user-prompt-bubble"][data-gch-q-fit="1"] [data-testid="user-prompt-content"] { max-height: none !important; overflow: visible !important; }
    [data-testid="user-prompt-bubble"][data-gch-q-fit="1"] button[data-testid="user-prompt-collapse-toggle"] { display: none !important; }
    [data-gch-lift="1"] { position: relative !important; z-index: 150 !important; transform: translateY(calc(-1 * var(--gch-lift-y, 0px))) !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important; }
    body.gch-fs-left-on [data-test-id="side-nav"] nav { zoom: var(--gch-fs-left); }
    body.gch-fs-chat-on [data-chat-scrollport] article { zoom: var(--gch-fs-chat); }
    body.gch-wide [data-chat-scrollport] article { padding-inline: 24px !important; }
    body.gch-wide [data-chat-scrollport] article > div { --x-maxWidth: none !important; max-width: none !important; }
    div[data-testid="code-block"] { scroll-margin-top: 8px; }
    [data-test-id="inline-file-viewer-wrapper"] { width: 100% !important; max-width: 100% !important; inset-inline-start: 0 !important; left: auto !important; right: auto !important; }
    body.gch-wide div[data-testid="code-block"], body.gch-wide [data-test-id="inline-file-viewer-wrapper"] { width: 80% !important; max-width: 80% !important; margin-inline: auto !important; inset-inline-start: 0 !important; }
    body.gch-wide [data-testid="ice-code-block"] div[data-testid="code-block"] { width: auto !important; max-width: 100% !important; margin-inline: 0 !important; }
    div[data-testid="code-block"][data-gch-spoiler="1"] { position: relative !important; }
    div[data-testid="code-block"][data-gch-spoiler="1"]:not([data-gch-open="1"]):not([data-gch-short="1"]) > div[role="presentation"] { max-height: var(--gch-collapsed-h) !important; overflow: hidden !important; -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%); mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%); }
    .gch-expand-zone { position: absolute; left: 0; right: 0; bottom: 0; height: 36px; z-index: 5; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 4px; cursor: pointer; color: var(--gch-text); opacity: 0.45; transition: opacity 0.15s, color 0.15s; box-sizing: border-box; }
    .gch-expand-zone svg { transition: transform 0.15s; pointer-events: none; }
    .gch-expand-zone:hover { opacity: 0.95; color: var(--gch-active); }
    .gch-expand-zone:hover svg { transform: translateY(1px); }
    div[data-testid="code-block"][data-gch-open="1"] .gch-expand-zone, div[data-testid="code-block"][data-gch-short="1"] .gch-expand-zone { display: none !important; }
    .gch-line-meta { margin-left: 8px; margin-right: auto; font: 400 12px/1 system-ui, -apple-system, sans-serif; font-variant-numeric: tabular-nums; color: var(--gch-muted); white-space: nowrap; pointer-events: none; }
    .gch-code-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; margin: 0 2px; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; flex-shrink: 0; transition: background-color 0.15s, color 0.15s; }
    .gch-code-btn:hover { background-color: var(--gch-btn-hover); }
    .gch-toggle-btn.gch-open { color: var(--gch-active); }
    div[data-testid="code-block"]:not([data-gch-open="1"]) .gch-top-btn { display: none !important; }
    [data-gch-file-spoiler="1"] { position: relative !important; scroll-margin-top: 8px; min-height: 0 !important; }
    [data-gch-file-spoiler="1"][data-gch-open="1"] { max-height: none !important; }
    [data-gch-file-spoiler="1"][data-gch-file-hide-preview="1"] [data-test-id="senna-text-preview-container"], [data-gch-file-spoiler="1"][data-gch-file-hide-preview="1"] [data-testid="senna-text-preview-container"] { display: none !important; }
    .gch-file-full-body { position: relative; width: 100%; overflow-x: auto; overflow-y: visible; padding: 12px 16px; box-sizing: border-box; background: transparent; }
    .gch-file-full-body pre { margin: 0; font: 400 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--gch-text); white-space: pre; tab-size: 2; }
    [data-gch-file-spoiler="1"] [data-gch-file-body="1"] { position: relative !important; }
    [data-gch-file-spoiler="1"]:not([data-gch-open="1"]):not([data-gch-short="1"]) [data-gch-file-body="1"] { max-height: var(--gch-collapsed-h) !important; min-height: 0 !important; overflow: hidden !important; -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%); mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%); }
    [data-gch-file-spoiler="1"][data-gch-open="1"] .gch-expand-zone, [data-gch-file-spoiler="1"][data-gch-short="1"] .gch-expand-zone { display: none !important; }
    [data-gch-file-spoiler="1"]:not([data-gch-open="1"]) .gch-top-btn { display: none !important; }
    .gch-file-copy-btn, .gch-file-load-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; margin-right: 4px; border: 1px solid var(--gch-border); border-radius: 999px; background: var(--gch-a-bg); color: var(--gch-text); font: 500 13px/1 system-ui, -apple-system, sans-serif; cursor: pointer; flex-shrink: 0; white-space: nowrap; transition: background-color 0.15s, color 0.15s, border-color 0.15s; }
    .gch-file-copy-btn:hover, .gch-file-load-btn:hover { background: var(--gch-btn-hover); border-color: var(--gch-active); color: var(--gch-active); }
    .gch-file-copy-btn.gch-copied { background: var(--gch-code-bg); border-color: var(--gch-active); color: var(--gch-active); }
    .gch-file-load-btn { border-color: color-mix(in srgb, var(--gch-active) 50%, transparent); background: var(--gch-code-bg); color: var(--gch-active); }
    .gch-file-load-btn:disabled { opacity: 0.6; cursor: wait; }
    .gch-file-copy-btn svg { flex-shrink: 0; }
    .gch-file-meta { margin-right: 6px; font: 400 12px/1 system-ui, -apple-system, sans-serif; font-variant-numeric: tabular-nums; color: var(--gch-muted); white-space: nowrap; flex-shrink: 0; pointer-events: none; }
    @media (max-width: 600px) { .gch-file-copy-btn { width: 32px; padding: 0; } .gch-file-copy-btn span { display: none; } }
    [data-gch-pill-host="1"] { position: relative !important; }
    [data-gch-pill-host="1"] > div:not(.gch-u-fx):not(.gch-u-stack):not(.gch-u-edge):not(.gch-u-cap) { position: relative; z-index: 1; }
    [data-gch-pill-host="1"] [data-gch-pill-mid="1"] { transition: opacity 0.14s ease; }
    [data-gch-pill-host="1"]:not([data-gch-pill-ext="1"])[data-gch-hov] [data-gch-pill-mid="1"], [data-gch-pill-host="1"]:not([data-gch-pill-ext="1"])[data-gch-pill-cap="1"]:not([data-gch-pill-typing="1"]):not(:focus-within) [data-gch-pill-mid="1"] { opacity: 0 !important; }
    .gch-u-cap { position: absolute; top: 50%; left: var(--gch-u-in-l, 56px); right: var(--gch-u-in-r, 210px); transform: translateY(-50%); pointer-events: none; z-index: 5; opacity: 0; font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, sans-serif; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--gch-text); transition: opacity 0.14s ease; }
    [data-gch-pill-host="1"][data-gch-pill-ext="1"] .gch-u-cap { top: auto; bottom: var(--gch-u-bot-pad, 10px); height: var(--gch-u-bot-h, 40px); transform: none; display: flex; align-items: center; justify-content: center; }
    [data-gch-pill-host="1"]:not([data-gch-pill-ext="1"])[data-gch-pill-cap="1"]:not([data-gch-pill-typing="1"]):not(:focus-within):not([data-gch-hov]) .gch-u-cap, [data-gch-pill-host="1"][data-gch-pill-ext="1"][data-gch-pill-cap="1"]:not([data-gch-hov]) .gch-u-cap { opacity: 0.92; }
    .gch-u-fx, .gch-u-fx *, .gch-u-stack, .gch-u-stack *, .gch-u-edge, .gch-u-cap { box-sizing: border-box; }
    .gch-u-fx[hidden], .gch-u-stack[hidden], .gch-u-edge[hidden], .gch-u-cap[hidden] { display: none !important; }
    .gch-u-fx { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; z-index: 0; contain: paint; }
    .gch-u-rainbow { position: absolute; top: 0; bottom: 0; left: 0; width: 200%; opacity: 0; transition: opacity 0.4s ease; will-change: transform; background: linear-gradient(90deg, rgba(66, 133, 244, 0.12) 0%, rgba(34, 211, 238, 0.12) 12.5%, rgba(139, 92, 246, 0.16) 25%, rgba(232, 121, 249, 0.13) 37.5%, rgba(66, 133, 244, 0.12) 50%, rgba(34, 211, 238, 0.12) 62.5%, rgba(139, 92, 246, 0.16) 75%, rgba(232, 121, 249, 0.13) 87.5%, rgba(66, 133, 244, 0.12) 100%); }
    body.dark-theme .gch-u-rainbow { background: linear-gradient(90deg, rgba(59, 130, 246, 0.16) 0%, rgba(34, 211, 238, 0.15) 12.5%, rgba(139, 92, 246, 0.2) 25%, rgba(232, 121, 249, 0.16) 37.5%, rgba(59, 130, 246, 0.16) 50%, rgba(34, 211, 238, 0.15) 62.5%, rgba(139, 92, 246, 0.2) 75%, rgba(232, 121, 249, 0.16) 87.5%, rgba(59, 130, 246, 0.16) 100%); }
    [data-gch-pill-host="1"][data-gch-pill-live="1"] .gch-u-rainbow { opacity: 1; animation: gch-u-flow-gpu 4s linear infinite; }
    .gch-u-glow { position: absolute; left: 0; width: 0; max-width: 100%; height: 48%; min-height: 28px; max-height: 92px; opacity: 0; pointer-events: none; transition: width 0.4s cubic-bezier(0.2, 0, 0, 1), opacity 0.3s; -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 64px), transparent 100%); mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 64px), transparent 100%); }
    .gch-u-glow.gch-u-full { -webkit-mask-image: none; mask-image: none; }
    .gch-u-glow-top { top: 0; --u-a: #1a73e8; --u-b: #00acc1; background: linear-gradient(to bottom, color-mix(in srgb, var(--u-a) 20%, transparent) 0%, color-mix(in srgb, var(--u-b) 11%, transparent) 24%, color-mix(in srgb, var(--u-b) 5%, transparent) 54%, color-mix(in srgb, var(--u-b) 1.5%, transparent) 80%, transparent 100%); }
    .gch-u-glow-bot { bottom: 0; --u-a: #7c3aed; --u-b: #d946ef; background: linear-gradient(to top, color-mix(in srgb, var(--u-a) 19%, transparent) 0%, color-mix(in srgb, var(--u-b) 10%, transparent) 24%, color-mix(in srgb, var(--u-b) 4.5%, transparent) 54%, color-mix(in srgb, var(--u-b) 1.5%, transparent) 80%, transparent 100%); }
    body.dark-theme .gch-u-glow-top { --u-a: #3b82f6; --u-b: #22d3ee; }
    body.dark-theme .gch-u-glow-bot { --u-a: #8b5cf6; --u-b: #e879f9; }
    .gch-u-glow[data-lv="warn"], .gch-u-bar[data-lv="warn"] { --u-a: #e37400; --u-b: #fbbc04; }
    body.dark-theme .gch-u-glow[data-lv="warn"], body.dark-theme .gch-u-bar[data-lv="warn"] { --u-a: #f59e0b; --u-b: #fde047; }
    .gch-u-glow[data-lv="danger"], .gch-u-bar[data-lv="danger"] { --u-a: #d93025; --u-b: #f43f5e; }
    body.dark-theme .gch-u-glow[data-lv="danger"], body.dark-theme .gch-u-bar[data-lv="danger"] { --u-a: #ef4444; --u-b: #fb7185; }
    [data-gch-pill-host="1"][data-gch-pill-live="1"] .gch-u-glow { opacity: 0 !important; }
    .gch-u-bar { position: absolute; left: 0; right: 0; height: 3px; border-radius: 0; overflow: hidden; background: color-mix(in srgb, var(--gch-text) 9%, transparent); transition: height 0.16s, background-color 0.16s; pointer-events: none; }
    .gch-u-bar::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 34%; border-radius: 999px; opacity: 0; pointer-events: none; background: linear-gradient(90deg, transparent 0%, rgba(59, 130, 246, 0.78) 28%, rgba(34, 211, 238, 0.92) 52%, rgba(232, 121, 249, 0.78) 76%, transparent 100%); will-change: transform; }
    .gch-u-bar-bot::after { background: linear-gradient(90deg, transparent 0%, rgba(139, 92, 246, 0.78) 28%, rgba(232, 121, 249, 0.92) 52%, rgba(34, 211, 238, 0.78) 76%, transparent 100%); }
    [data-gch-pill-host="1"][data-gch-pill-live="1"] .gch-u-bar::after { opacity: 0.95; animation: gch-u-sweep-gpu 1.85s cubic-bezier(0.4, 0, 0.2, 1) infinite; }
    [data-gch-pill-host="1"][data-gch-pill-live="1"] .gch-u-bar-bot::after { animation-delay: 0.45s; }
    .gch-u-bar.gch-u-loading::after { opacity: 0.55; background: linear-gradient(90deg, transparent 0%, var(--gch-muted) 50%, transparent 100%); animation: gch-u-sweep-gpu 1.35s linear infinite; }
    .gch-u-bar-top { top: 0; --u-a: #1a73e8; --u-b: #00acc1; }
    .gch-u-bar-bot { bottom: 0; --u-a: #7c3aed; --u-b: #d946ef; }
    body.dark-theme .gch-u-bar-top { --u-a: #3b82f6; --u-b: #22d3ee; }
    body.dark-theme .gch-u-bar-bot { --u-a: #8b5cf6; --u-b: #e879f9; }
    [data-gch-pill-host="1"][data-gch-hov="top"] .gch-u-bar-top, [data-gch-pill-host="1"][data-gch-hov="bot"] .gch-u-bar-bot { height: 4.5px; background: color-mix(in srgb, var(--gch-text) 15%, transparent); }
    .gch-u-fill { position: relative; height: 100%; width: 0; max-width: 100%; border-radius: 0 999px 999px 0; background: linear-gradient(90deg, var(--u-a) 0%, var(--u-m, var(--u-b)) 55%, var(--u-b) 100%); transition: width 0.35s cubic-bezier(0.2, 0, 0, 1), opacity 0.2s; }
    .gch-u-tick { position: absolute; width: 2px; border-radius: 999px; background: var(--gch-text); opacity: 0.78; transform: translateX(-1px); pointer-events: none; transition: left 0.35s cubic-bezier(0.2, 0, 0, 1), opacity 0.2s; }
    [data-gch-pill-host="1"][data-gch-pill-live="1"] .gch-u-tick { opacity: 0; }
    .gch-u-bar-top .gch-u-tick { top: 0; height: 5px; }
    .gch-u-bar-bot .gch-u-tick { bottom: 0; height: 5px; }
    @keyframes gch-u-flow-gpu { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-50%, 0, 0); } }
    @keyframes gch-u-sweep-gpu { from { transform: translate3d(-110%, 0, 0); } to { transform: translate3d(310%, 0, 0); } }
    .gch-u-line { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, sans-serif; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--gch-text); }
    .gch-u-line svg { flex-shrink: 0; opacity: 0.78; }
    .gch-u-line .gch-u-seg { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
    .gch-u-line .gch-u-dot { opacity: 0.45; }
    .gch-u-line[data-lv="warn"] { color: var(--gch-warn-t); }
    .gch-u-line[data-lv="danger"] { color: var(--gch-danger-t); }
    .gch-u-stack { position: absolute; top: 5px; bottom: 5px; left: var(--gch-u-in-l, 56px); right: var(--gch-u-in-r, 210px); display: flex; flex-direction: column; justify-content: center; gap: 2px; opacity: 0; pointer-events: none; transition: opacity 0.14s ease; z-index: 6; overflow: hidden; }
    [data-gch-pill-host="1"][data-gch-pill-ext="1"] .gch-u-stack { top: auto; bottom: var(--gch-u-bot-pad, 10px); height: var(--gch-u-bot-h, 40px); align-items: center; }
    [data-gch-pill-host="1"][data-gch-hov] .gch-u-stack { opacity: 1; }
    .gch-u-stack .gch-u-line { font-size: 12px; line-height: 15px; opacity: 0.62; transition: opacity 0.12s; }
    [data-gch-pill-host="1"][data-gch-hov="top"] .gch-u-stack .gch-u-row-top, [data-gch-pill-host="1"][data-gch-hov="bot"] .gch-u-stack .gch-u-row-bot { opacity: 1; }
    .gch-u-edge { position: absolute; left: 16px; right: 16px; height: 18px; z-index: 30; cursor: pointer; outline: none; user-select: none; }
    .gch-u-edge.gch-u-top { top: -7px; }
    .gch-u-edge.gch-u-bot { bottom: -7px; }
    #gch-minimap { position: fixed; top: 0; right: 0; bottom: 0; width: var(--gch-dock-w); z-index: 2147483000; display: none; flex-direction: column; background: var(--gch-sidebar-bg); color: var(--gch-text); border-left: 1px solid var(--gch-border); user-select: none; box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; contain: layout style; }
    #gch-minimap.gch-visible { display: flex; }
    .gch-mm-resizer { position: absolute; left: -3px; top: 0; bottom: 0; width: 7px; cursor: ew-resize; z-index: 5; }
    .gch-mm-resizer::after { content: ""; position: absolute; left: 3px; top: 0; bottom: 0; width: 2px; background: transparent; transition: background-color 0.15s; }
    .gch-mm-resizer:hover::after, #gch-minimap.gch-resizing .gch-mm-resizer::after { background: var(--gch-active); }
    .gch-mm-header, .gch-mm-sizes { display: flex; align-items: center; gap: 3px; padding: 0 6px; flex-shrink: 0; box-sizing: border-box; }
    .gch-mm-header { padding-top: 6px; padding-bottom: 4px; }
    .gch-mm-sizes { padding-top: 0; padding-bottom: 6px; border-bottom: 1px solid var(--gch-border); }
    .gch-ctrl-gap { margin-right: auto; }
    .gch-ctrl-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 1px solid transparent; border-radius: 6px; background: var(--gch-a-bg); color: var(--gch-muted); font: 700 10.5px/1 ui-monospace, monospace; cursor: pointer; flex-shrink: 0; box-sizing: border-box; transition: background-color 0.12s, color 0.12s, border-color 0.12s; }
    .gch-ctrl-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); border-color: var(--gch-border); }
    .gch-ctrl-btn.gch-on, .gch-ctrl-btn.gch-busy { background: var(--gch-code-bg); color: var(--gch-active); }
    .gch-ctrl-btn.gch-lines-btn { width: auto; min-width: 28px; padding: 0 4px; color: var(--gch-text); font-size: 10px; font-variant-numeric: tabular-nums; }
    .gch-ctrl-btn[data-tag]::after { content: attr(data-tag); position: absolute; right: 1px; bottom: 0; font: 700 7.5px/1 ui-monospace, monospace; color: var(--gch-active); pointer-events: none; }
    .gch-hide-btn .gch-hi-hov { opacity: 0; transition: opacity 0.12s; }
    .gch-hide-btn:hover .gch-hi-hov { opacity: 1; }
    .gch-sz-group { display: inline-flex; align-items: center; height: 22px; padding: 0 2px; border-radius: 6px; background: var(--gch-a-bg); flex-shrink: 0; box-sizing: border-box; }
    .gch-sz-lbl { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--gch-muted); cursor: pointer; }
    .gch-sz-lbl:hover, .gch-sz-lbl.gch-mod { color: var(--gch-active); }
    .gch-sz-btn { width: 14px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--gch-text); font: 600 11px/1 system-ui, -apple-system, sans-serif; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .gch-sz-btn:hover { background: var(--gch-btn-hover); color: var(--gch-active); }
    #gch-hist-bar { display: none; align-items: center; gap: 4px; height: 28px; padding: 0 6px; border-bottom: 1px solid var(--gch-border); background: var(--gch-a-bg); flex-shrink: 0; box-sizing: border-box; }
    #gch-hist-bar.gch-show { display: flex; }
    .gch-hb-back { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border: 0; border-radius: 5px; background: var(--gch-code-bg); color: var(--gch-active); font: 600 11px/1 system-ui, sans-serif; cursor: pointer; flex-shrink: 0; white-space: nowrap; }
    .gch-hb-back:hover { filter: brightness(1.08); }
    .gch-hb-label { flex: 1 1 auto; min-width: 0; font: 600 11px/1.2 system-ui, sans-serif; color: var(--gch-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gch-hb-zip { display: inline-flex; align-items: center; height: 20px; padding: 0 5px; border: 1px solid var(--gch-border); border-radius: 5px; background: var(--gch-sidebar-bg); color: var(--gch-text); font: 600 10px/1 ui-monospace, monospace; cursor: pointer; flex-shrink: 0; white-space: nowrap; }
    .gch-hb-zip:hover { background: var(--gch-btn-hover); color: var(--gch-active); border-color: var(--gch-active); }
    .gch-hb-fb { padding: 0 5px; text-decoration: none; }
    #gch-edge-dock { position: fixed; top: 50%; right: 0; transform: translateY(-50%); z-index: 2147483000; display: none; flex-direction: column; align-items: flex-end; gap: 5px; }
    #gch-edge-dock.gch-visible { display: flex; }
    #gch-reopen-btn, #gch-feedback-btn { display: flex; align-items: center; justify-content: center; width: 20px; padding: 0; border: 1px solid var(--gch-border); border-right: 0; background: var(--gch-sidebar-bg); color: var(--gch-muted); cursor: pointer; opacity: 0.72; text-decoration: none; box-sizing: border-box; transition: width 0.15s, opacity 0.15s, color 0.15s, background-color 0.15s; }
    #gch-reopen-btn { height: 54px; border-radius: 10px 0 0 10px; }
    #gch-feedback-btn { height: 28px; border-radius: 8px 0 0 8px; }
    #gch-reopen-btn:hover, #gch-feedback-btn:hover { width: 26px; opacity: 1; color: var(--gch-active); background: var(--gch-code-hdr); }
    .gch-mm-status { display: none; padding: 5px 8px; font-size: 11px; line-height: 1.25; color: var(--gch-active); border-bottom: 1px solid var(--gch-border); cursor: pointer; text-align: center; flex-shrink: 0; }
    .gch-mm-status.gch-show { display: block; }
    #gch-partial-bar { display: none; width: 100%; padding: 4px 8px; border: 0; border-bottom: 1px solid var(--gch-border); background: color-mix(in srgb, var(--gch-warn) 13%, transparent); color: var(--gch-warn-t); font: 600 11px/1.25 system-ui, sans-serif; text-align: center; cursor: pointer; flex-shrink: 0; box-sizing: border-box; transition: background-color 0.12s; }
    #gch-partial-bar.gch-show { display: block; }
    #gch-partial-bar:hover { background: color-mix(in srgb, var(--gch-warn) 22%, transparent); }
    .gch-ctrl-btn.gch-partial-dot::before { content: ""; position: absolute; top: 2px; right: 2px; width: 5px; height: 5px; border-radius: 50%; background: var(--gch-warn); pointer-events: none; }
    .gch-mm-body { position: relative; flex: 1 1 auto; min-height: 0; display: flex; align-items: stretch; overflow: hidden; }
    .gch-mm-rail { display: none; position: relative; flex: 0 0 4px; margin: 5px 0 6px 4px; border-radius: 999px; background: var(--gch-a-bg); overflow: hidden; pointer-events: none; }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-rail { display: block; }
    .gch-mm-rail-marks { position: absolute; inset: 0; pointer-events: none; }
    .gch-mm-tick { position: absolute; left: 0; right: 0; height: 2px; border-radius: 1px; opacity: 0.65; }
    .gch-mm-tick-c { background: var(--gch-active); }
    .gch-mm-tick-m { background: var(--gch-img-fg); }
    .gch-mm-tick-f { background: var(--gch-file-fg); }
    .gch-mm-tick-x { background: var(--gch-danger); }
    .gch-mm-rail-thumb { position: absolute; left: 0; right: 0; top: 0; height: 24px; border-radius: 999px; background: var(--gch-active); opacity: 0.68; transition: opacity 0.15s; }
    .gch-mm-body.gch-pan-hover .gch-mm-rail-thumb { opacity: 0.96; }
    .gch-mm-viewport { position: relative; flex: 1 1 auto; min-width: 0; height: 100%; overflow: hidden; }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-viewport[data-fade="top"] { -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 100%); mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 100%); }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-viewport[data-fade="bottom"] { -webkit-mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 16px), transparent 100%); mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 16px), transparent 100%); }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-viewport[data-fade="both"] { -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%); mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%); }
    .gch-mm-list { position: relative; height: 100%; display: flex; flex-direction: column; gap: 2px; padding: 4px 5px 6px 5px; box-sizing: border-box; }
    .gch-mm-body[data-mm-mode="short"] .gch-mm-list { gap: 4px; padding: 5px 6px 8px 6px; }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-list { height: auto; gap: 1.5px; padding: 4px 5px 6px 4px; will-change: transform; }
    #gch-minimap.gch-scrubbing .gch-mm-viewport { cursor: grabbing; }
    .gch-mm-empty { padding: 20px 12px; text-align: center; font-size: 12px; line-height: 1.45; color: var(--gch-muted); }
    .gch-mm-item { position: relative; overflow: hidden; flex: 1 1 0; min-height: 0; display: flex; align-items: center; gap: 4px; padding: 2px 6px 2px 9px; border-radius: 5px; border: 0; background: var(--gch-a-bg); cursor: pointer; box-sizing: border-box; transition: background-color 0.12s, box-shadow 0.12s; }
    .gch-mm-top { display: flex; align-items: center; gap: 4px; width: 100%; min-width: 0; }
    .gch-mm-a { display: none; color: var(--gch-muted); font-size: calc(10.5px * var(--gch-fs-map)); line-height: 1.3; padding-top: 4px; border-top: 1px solid var(--gch-border); white-space: pre-line; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: var(--gch-mm-a-lines, 3); }
    .gch-mm-a:empty { display: none !important; }
    .gch-mm-body[data-mm-mode="short"] .gch-mm-item { flex: 1 1 0; max-height: var(--gch-mm-card-max, 145px); flex-direction: column; align-items: stretch; justify-content: flex-start; gap: 4px; padding: 6px 7px 6px 10px; border-radius: 7px; }
    .gch-mm-body[data-mm-mode="short"] .gch-mm-top { align-items: flex-start; }
    .gch-mm-body[data-mm-mode="short"] .gch-mm-q { white-space: normal; display: -webkit-box; font-weight: 600; -webkit-line-clamp: var(--gch-mm-q-lines, 2); -webkit-box-orient: vertical; line-height: 1.28; }
    .gch-mm-body[data-mm-mode="short"][data-show-a="1"] .gch-mm-a { display: -webkit-box; }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-item { flex: 0 0 var(--gch-mm-row-h); height: var(--gch-mm-row-h); }
    .gch-mm-item::before { content: ""; display: none; position: absolute; left: 2px; width: 3px; top: var(--gch-w-top, 0%); height: var(--gch-w-h, 0%); border-radius: 999px; background: var(--gch-active); pointer-events: none; transition: width 0.1s; }
    .gch-mm-item.gch-in-view { background: var(--gch-inview-bg) !important; }
    .gch-mm-item.gch-in-view::before { display: block; }
    #gch-minimap.gch-scrubbing .gch-mm-item.gch-in-view::before { width: 4.5px; }
    .gch-mm-item:hover { background: var(--gch-btn-hover); box-shadow: inset 0 0 0 1px var(--gch-border); }
    .gch-mm-item.gch-cached { opacity: 0.58; outline: 1px dashed var(--gch-border); outline-offset: -1px; }
    .gch-mm-item.gch-missing { opacity: 0.68; background: var(--gch-danger-bg); box-shadow: inset 2.5px 0 0 var(--gch-danger); }
    .gch-mm-item.gch-missing .gch-mm-q { text-decoration: line-through; }
    .gch-mm-item.gch-pinned { opacity: 1 !important; background: var(--gch-inview-bg) !important; box-shadow: inset 0 0 0 1.5px var(--gch-active) !important; }
    .gch-mm-q { flex: 1 1 auto; min-width: 0; margin-right: 2px; color: var(--gch-text); font-size: calc(11.5px * var(--gch-fs-map)); line-height: 1.22; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gch-mm-pill { display: inline-flex; align-items: center; gap: 2px; flex: 0 0 auto; padding: 0 4px; border-radius: 4px; font: 500 calc(9.5px * var(--gch-fs-map))/1.22 ui-monospace, monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .gch-mm-pill svg { width: calc(9.5px * var(--gch-fs-map)); height: calc(9.5px * var(--gch-fs-map)); flex-shrink: 0; }
    .gch-mm-code { background: var(--gch-code-bg); color: var(--gch-active); }
    .gch-mm-img { background: var(--gch-img-bg); color: var(--gch-img-fg); }
    .gch-mm-vid { background: var(--gch-vid-bg); color: var(--gch-vid-fg); }
    .gch-mm-file { background: var(--gch-file-bg); color: var(--gch-file-fg); }
    .gch-mm-miss { background: var(--gch-danger-bg); color: var(--gch-danger-t); font-weight: 700; }
    #gch-mm-tip { position: fixed; z-index: 2147483001; display: none; width: 460px; max-width: 52vw; max-height: 74vh; overflow: hidden; padding: 13px 15px; border-radius: 12px; background: var(--gch-tip-bg); color: var(--gch-text); border: 1px solid var(--gch-border); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38); pointer-events: none; font-family: system-ui, -apple-system, sans-serif; box-sizing: border-box; contain: layout style; }
    #gch-mm-tip.gch-show { display: block; }
    #gch-mm-tip.gch-tip-compact { width: auto; max-width: 320px; padding: 8px 11px; }
    #gch-mm-tip.gch-reader { top: 8px !important; bottom: 8px !important; height: calc(100vh - 16px) !important; max-height: none !important; right: var(--gch-dock-w) !important; left: auto !important; width: min(52vw, calc(100vw - var(--gch-dock-w) - 16px)) !important; max-width: none !important; padding: 0 !important; border-radius: 12px 0 0 12px; border-right: 0; display: none; flex-direction: column; overflow-y: hidden; pointer-events: none; }
    #gch-mm-tip.gch-reader.gch-show { display: flex; }
    #gch-mm-tip.gch-reader.gch-reader-pinned { pointer-events: auto; overflow-y: auto; box-shadow: -8px 0 32px rgba(0, 0, 0, 0.44); }
    .gch-rd-hdr { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 8px 14px; background: var(--gch-code-hdr); border-bottom: 1px solid var(--gch-border); font-size: 11.5px; color: var(--gch-muted); flex-shrink: 0; }
    .gch-rd-idx { font-weight: 700; color: var(--gch-text); font-variant-numeric: tabular-nums; }
    .gch-rd-stats { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 500; color: var(--gch-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .gch-rd-model { color: var(--gch-text); font-weight: 600; }
    .gch-rd-stats svg, .gch-tip-meta svg { flex-shrink: 0; opacity: 0.8; }
    .gch-rd-miss { padding: 1px 6px; border-radius: 4px; background: var(--gch-danger-bg); color: var(--gch-danger-t); font-weight: 600; font-size: 11px; }
    .gch-rd-hint { color: var(--gch-active); font-weight: 500; font-size: 11px; white-space: nowrap; }
    .gch-rd-actions { margin-left: auto; display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; }
    .gch-rd-copy { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 7px; border: 1px solid var(--gch-border); border-radius: 5px; background: var(--gch-sidebar-bg); color: var(--gch-text); font: 500 11px/1 system-ui, sans-serif; cursor: pointer; white-space: nowrap; transition: background-color 0.12s, color 0.12s, border-color 0.12s; }
    .gch-rd-copy svg { flex-shrink: 0; opacity: 0.85; }
    .gch-rd-copy:hover { background: var(--gch-btn-hover); color: var(--gch-active); border-color: var(--gch-active); }
    .gch-rd-copy.gch-copied { background: var(--gch-code-bg); color: var(--gch-active); border-color: var(--gch-active); }
    #gch-mm-tip.gch-reader:not(.gch-reader-pinned) .gch-rd-copy { opacity: 0.55; }
    .gch-rd-body { padding: 14px 16px 24px; display: flex; flex-direction: column; gap: 12px; }
    .gch-rd-q { color: var(--gch-text); font-size: clamp(13.5px, calc(14px * var(--gch-fs-map)), 19px); font-weight: 600; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
    .gch-rd-div { height: 1px; background: var(--gch-border); flex-shrink: 0; }
    .gch-rd-a { display: flex; flex-direction: column; gap: 8px; }
    .gch-rd-p { color: var(--gch-text); opacity: 0.92; font-size: clamp(13px, calc(13.5px * var(--gch-fs-map)), 18.5px); line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
    .gch-rd-code { border: 1px solid var(--gch-border); border-radius: 8px; overflow: hidden; background: var(--gch-sidebar-bg); }
    .gch-rd-code-hdr { display: flex; align-items: center; justify-content: space-between; padding: 4px 10px; background: var(--gch-code-hdr); border-bottom: 1px solid var(--gch-border); font: 500 11px/1.2 ui-monospace, monospace; color: var(--gch-muted); }
    .gch-rd-code pre { margin: 0; padding: 10px 12px; overflow-x: auto; font: 400 12px/1.45 ui-monospace, SFMono-Regular, Consolas, monospace; color: var(--gch-text); white-space: pre; }
    .gch-rd-imgs { display: flex; flex-wrap: wrap; gap: 8px; }
    .gch-rd-imgs img { max-width: 100%; max-height: 260px; border-radius: 8px; border: 1px solid var(--gch-border); object-fit: contain; background: var(--gch-a-bg); }
    .gch-rd-files { display: flex; flex-wrap: wrap; gap: 6px; }
    .gch-rd-file { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--gch-border); background: var(--gch-a-bg); font-size: 11.5px; color: var(--gch-text); box-sizing: border-box; }
    .gch-rd-file-name { font-weight: 600; max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gch-rd-file-meta { font: 500 10.5px/1 ui-monospace, monospace; color: var(--gch-muted); white-space: nowrap; }
    .gch-rd-file-btn { display: inline-flex; align-items: center; gap: 3px; height: 22px; padding: 0 7px; border: 1px solid var(--gch-border); border-radius: 5px; background: var(--gch-sidebar-bg); color: var(--gch-text); font: 500 10.5px/1 system-ui, sans-serif; cursor: pointer; white-space: nowrap; }
    .gch-rd-file-btn:hover { background: var(--gch-btn-hover); color: var(--gch-active); border-color: var(--gch-active); }
    .gch-tip-title { color: var(--gch-text); font-size: clamp(14px, calc(14.5px * var(--gch-fs-map)), 20px); font-weight: 700; line-height: 1.35; margin-bottom: 4px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .gch-tip-title:last-child { margin-bottom: 0; }
    .gch-tip-meta { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; font-size: 11px; font-weight: 600; color: var(--gch-active); margin-bottom: 6px; letter-spacing: 0.1px; font-variant-numeric: tabular-nums; }
    .gch-tip-q { color: var(--gch-text); font-size: clamp(13.5px, calc(14px * var(--gch-fs-map)), 19px); font-weight: 600; line-height: 1.38; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid var(--gch-border); display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
    .gch-tip-q:last-child { padding-bottom: 0; margin-bottom: 0; border-bottom: 0; }
    .gch-tip-a { color: var(--gch-muted); font-size: clamp(13px, calc(13.5px * var(--gch-fs-map)), 18.5px); line-height: 1.44; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 16; -webkit-box-orient: vertical; overflow: hidden; }
    .gch-tip-codes { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; }
    #gch-mm-tip .gch-mm-pill { gap: 4px; padding: 2px 7px; font-size: clamp(11px, calc(11.5px * var(--gch-fs-map)), 16px); }
    #gch-mm-tip .gch-mm-pill svg { width: clamp(11px, calc(12px * var(--gch-fs-map)), 16px); height: clamp(11px, calc(12px * var(--gch-fs-map)), 16px); }
    [data-gch-flash="1"] { position: relative !important; border-radius: 16px; }
    [data-gch-flash="1"]::after { content: ""; position: absolute; inset: -6px -10px; border-radius: 16px; pointer-events: none; z-index: 6; background: linear-gradient(135deg, rgba(66, 133, 244, 0.22) 0%, rgba(168, 85, 247, 0.18) 52%, rgba(34, 211, 238, 0.2) 100%); box-shadow: 0 0 0 2px rgba(138, 180, 248, 0.85), 0 0 26px rgba(138, 180, 248, 0.42), inset 0 0 28px rgba(138, 180, 248, 0.2); animation: gch-msg-glow 2.2s cubic-bezier(0.4, 0, 0.2, 1) forwards; }
    body:not(.dark-theme) [data-gch-flash="1"]::after { background: linear-gradient(135deg, rgba(26, 115, 232, 0.16) 0%, rgba(124, 58, 237, 0.13) 52%, rgba(0, 172, 193, 0.15) 100%); box-shadow: 0 0 0 2px rgba(26, 115, 232, 0.78), 0 0 22px rgba(26, 115, 232, 0.3), inset 0 0 24px rgba(26, 115, 232, 0.15); }
    @keyframes gch-msg-glow { 0% { opacity: 0; transform: scale(0.992); } 12% { opacity: 1; transform: scale(1); } 26% { opacity: 0.16; } 44% { opacity: 0.96; } 60% { opacity: 0.16; } 78% { opacity: 0.9; } 100% { opacity: 0; transform: scale(1); } }
    #gch-trash-menu { position: fixed; z-index: 2147483002; width: 248px; padding: 8px; border-radius: 10px; background: var(--gch-tip-bg); color: var(--gch-text); border: 1px solid var(--gch-border); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42); display: flex; flex-direction: column; gap: 6px; font-family: system-ui, -apple-system, sans-serif; font-size: 12px; box-sizing: border-box; }
    .gch-tm-warn { font-size: 11.5px; line-height: 1.4; color: var(--gch-text); padding: 2px 2px 4px; }
    .gch-tm-btn { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; padding: 6px 9px; border: 1px solid var(--gch-border); border-radius: 7px; background: var(--gch-a-bg); color: var(--gch-text); font: 500 12px/1.25 system-ui, sans-serif; cursor: pointer; text-align: left; box-sizing: border-box; }
    .gch-tm-btn:hover { background: var(--gch-btn-hover); }
    .gch-tm-danger { border-color: color-mix(in srgb, var(--gch-danger) 45%, transparent); background: var(--gch-danger-bg); color: var(--gch-danger-t); font-weight: 600; }
    .gch-tm-danger:hover { filter: brightness(1.08); }
    .gch-tm-sub { font-size: 10.5px; opacity: 0.8; font-weight: 400; white-space: nowrap; }
    #gch-hist-search { display: none; align-items: center; gap: 4px; height: 28px; padding: 0 6px; border-bottom: 1px solid var(--gch-border); background: var(--gch-sidebar-bg); flex-shrink: 0; box-sizing: border-box; }
    #gch-hist-search.gch-show { display: flex; }
    #gch-hist-search input { flex: 1 1 auto; min-width: 0; height: 20px; padding: 0 6px; border: 1px solid var(--gch-border); border-radius: 5px; background: var(--gch-a-bg); color: var(--gch-text); font: 400 11px/1 system-ui, sans-serif; outline: none; box-sizing: border-box; }
    #gch-hist-search input:focus { border-color: var(--gch-active); }
    #gch-hist-search input::placeholder { color: var(--gch-muted); }
    .gch-hs-clr { display: none; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--gch-muted); font: 600 11px/1 system-ui, sans-serif; cursor: pointer; flex-shrink: 0; }
    .gch-hs-clr.gch-show { display: inline-flex; }
    .gch-hs-clr:hover { background: var(--gch-btn-hover); color: var(--gch-text); }
    mark.gch-hl { background: color-mix(in srgb, var(--gch-warn) 34%, transparent); color: inherit; padding: 0 1px; border-radius: 3px; }
    body.dark-theme mark.gch-hl { background: color-mix(in srgb, var(--gch-warn) 30%, transparent); }
  `;
  (document.head || document.documentElement).appendChild(style);
  syncPennantStyle(initialLeftW, true);

  // --- 2. Unified IndexedDB Vault (gch_vault_v1), Migration, WebP Image Queue, GC & Pure-JS ZIP Codec ---
  function idbReq(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function idbTxDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  }

  function capMap(map, max) {
    while (map.size > max) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }
  function capSet(set, max) {
    while (set.size > max) {
      const oldest = set.values().next().value;
      if (oldest === undefined) break;
      set.delete(oldest);
    }
  }

  function buildMetaFromChat(chatRec, prevMeta = null) {
    const turns = visibleTurns(Array.isArray(chatRec.turns) ? chatRec.turns : []); // DT Master BUGFIX
    const lastTurn = turns.length ? turns[turns.length - 1] : null;
    let missingCount = 0;
    let approxBytes = 0;
    for (const tr of turns) {
      if (tr.missing) missingCount++;
      approxBytes += (tr.qFull?.length || tr.q?.length || 0) + (tr.aFull?.length || tr.a?.length || 0) + 256;
    }
    return {
      chatId: chatRec.chatId,
      title: chatRec.title || prevMeta?.title || '',
      path: chatRec.path || prevMeta?.path || '',
      updatedAt: chatRec.updatedAt || Date.now(),
      count: turns.length,
      missingCount,
      bytes: approxBytes,
      fullyIndexed: Boolean(chatRec.fullyIndexed || prevMeta?.fullyIndexed),
      last: lastTurn ? {
        id: lastTurn.id,
        q: lastTurn.q || '',
        a: lastTurn.a || '',
        c: Array.isArray(lastTurn.c) ? lastTurn.c : [],
        f: Array.isArray(lastTurn.f) ? lastTurn.f : [],
        i: lastTurn.i || 0,
        v: lastTurn.v || 0,
        genSec: lastTurn.genSec || 0,
        genChars: lastTurn.genChars || (lastTurn.aFull || lastTurn.a || '').length,
        genModel: lastTurn.genModel || '',
        missing: Boolean(lastTurn.missing),
      } : null,
    };
  }

  async function migrateLegacyLocalStorage(db) {
    const legacyKeysToRemove = [];
    const chatsToImport = new Map();

    try {
      const idxRaw = localStorage.getItem(LEGACY_INDEX_KEY);
      if (idxRaw) {
        let idx = null;
        try { idx = JSON.parse(idxRaw); } catch {}
        if (idx && typeof idx === 'object') {
          legacyKeysToRemove.push(LEGACY_INDEX_KEY);
          for (const [chatId, info] of Object.entries(idx)) {
            const chatKey = LEGACY_CHAT_PREFIX + chatId;
            const itemsRaw = localStorage.getItem(chatKey);
            let rawItems = [];
            let parsedOk = !itemsRaw;
            if (itemsRaw) {
              try { rawItems = JSON.parse(itemsRaw); parsedOk = true; } catch {}
            }
            if (itemsRaw && parsedOk) legacyKeysToRemove.push(chatKey);
            if ((!Array.isArray(rawItems) || !rawItems.length) && info?.last) rawItems = [info.last];
            if (Array.isArray(rawItems) && rawItems.length) {
              chatsToImport.set(chatId, { ts: info?.ts || Date.now(), items: rawItems });
            }
          }
        }
      }

      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(LEGACY_CHAT_PREFIX)) continue;
        const chatId = k.slice(LEGACY_CHAT_PREFIX.length);
        if (!chatId) continue;
        try {
          const rawItems = JSON.parse(localStorage.getItem(k) || '[]');
          if (!legacyKeysToRemove.includes(k)) legacyKeysToRemove.push(k);
          if (!chatsToImport.has(chatId) && Array.isArray(rawItems) && rawItems.length) {
            chatsToImport.set(chatId, { ts: Date.now(), items: rawItems });
          }
        } catch {}
      }

      const v1Raw = localStorage.getItem(LEGACY_CACHE_KEY);
      if (v1Raw) {
        let v1 = null;
        try { v1 = JSON.parse(v1Raw); } catch {}
        if (v1 && typeof v1 === 'object') {
          legacyKeysToRemove.push(LEGACY_CACHE_KEY);
          for (const [chatId, entry] of Object.entries(v1)) {
            if (chatsToImport.has(chatId)) continue;
            if (Array.isArray(entry?.items) && entry.items.length) {
              chatsToImport.set(chatId, { ts: entry.ts || Date.now(), items: entry.items });
            }
          }
        }
      }
    } catch {}

    if (!legacyKeysToRemove.length) return;

    const tx = db.transaction(['meta', 'chats'], 'readwrite');
    const metaStore = tx.objectStore('meta');
    const chatStore = tx.objectStore('chats');

    for (const [chatId, entry] of chatsToImport.entries()) {
      const seen = new Set();
      const turns = [];
      for (const it of entry.items) {
        if (!it?.id || seen.has(it.id)) continue;
        seen.add(it.id);
        turns.push({
          id: it.id,
          origId: it.id,
          q: it.q || '',
          qFull: it.q || '',
          a: it.a || '',
          aFull: it.a || '',
          codes: [],
          c: Array.isArray(it.c) ? it.c : [],
          images: [],
          i: it.i || 0,
          v: it.v || 0,
          missing: false,
          ts: entry.ts || Date.now(),
          _legacy: true,
        });
      }
      if (!turns.length) continue;
      const chatRec = { chatId, title: '', updatedAt: entry.ts || Date.now(), turns };
      const metaRec = buildMetaFromChat(chatRec);
      chatStore.put(chatRec);
      metaStore.put(metaRec);
    }

    await new Promise((resolve, reject) => {
      tx.oncomplete = () => {
        for (const k of legacyKeysToRemove) {
          try { localStorage.removeItem(k); } catch {}
        }
        resolve();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  function openVaultDb() {
    if (VAULT.dbPromise) return VAULT.dbPromise;
    VAULT.dbPromise = (async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'chatId' });
          if (!d.objectStoreNames.contains('chats')) d.createObjectStore('chats', { keyPath: 'chatId' });
          if (!d.objectStoreNames.contains('images')) d.createObjectStore('images', { keyPath: 'hash' });
          if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'key' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });

      try { await migrateLegacyLocalStorage(db); } catch {}

      const tx = db.transaction('meta', 'readonly');
      const allMeta = await idbReq(tx.objectStore('meta').getAll());
      VAULT.metaMap.clear();
      for (const m of allMeta || []) {
        if (m?.chatId) VAULT.metaMap.set(m.chatId, m);
      }
      VAULT.db = db;
      db.onclose = () => { if (VAULT.db === db) { VAULT.db = null; VAULT.dbPromise = null; } };
      db.onversionchange = () => { try { db.close(); } catch {} };
      VAULT.ready = true;
      return db;
    })().catch((err) => {
      VAULT.db = null;
      VAULT.dbPromise = null;
      recordDbgErr('openVault', err);
      throw err;
    });
    return VAULT.dbPromise;
  }

  function trimChatMem(keepId = '') {
    if (VAULT.chatMem.size <= MAX_CHAT_MEM) return;
    const curId = getChatId();
    for (const key of VAULT.chatMem.keys()) {
      if (VAULT.chatMem.size <= MAX_CHAT_MEM) break;
      if (key === keepId || key === curId || key === HIST.chatId || VAULT.dirtyChatSaves.has(key)) continue;
      VAULT.chatMem.delete(key);
      DBG.memEvicts++;
    }
  }

  function setChatMem(id, rec) {
    if (!id || !rec) return;
    if (VAULT.chatMem.has(id)) VAULT.chatMem.delete(id);
    VAULT.chatMem.set(id, rec);
    trimChatMem(id);
  }

  async function loadChatFromVault(chatId) {
    if (!chatId) return null;
    if (VAULT.chatMem.has(chatId)) {
      const hit = VAULT.chatMem.get(chatId);
      setChatMem(chatId, hit);
      return hit;
    }
    if (VAULT.chatLoadInflight.has(chatId)) return VAULT.chatLoadInflight.get(chatId);

    const p = (async () => {
      try {
        const db = await openVaultDb();
        const tx = db.transaction('chats', 'readonly');
        const rec = await idbReq(tx.objectStore('chats').get(chatId));
        const normalized = rec || null;
        if (normalized) setChatMem(chatId, normalized);
        return normalized;
      } catch {
        return null;
      } finally {
        VAULT.chatLoadInflight.delete(chatId);
      }
    })();

    VAULT.chatLoadInflight.set(chatId, p);
    return p;
  }

  function getCachedChatTurnsSync(chatId) {
    if (!chatId) return [];
    const rec = VAULT.chatMem.get(chatId);
    if (rec && Array.isArray(rec.turns)) return rec.turns;
    if (VAULT.metaMap.has(chatId) && !VAULT.chatLoadInflight.has(chatId)) {
      loadChatFromVault(chatId).then((loaded) => {
        if (loaded && getChatId() === chatId) scheduleSync();
      });
    }
    return [];
  }

  async function flushVaultNow() {
    clearTimeout(VAULT.flushTimer);
    VAULT.flushTimer = 0;
    if (!VAULT.dirtyChatSaves.size) return;

    const batch = Array.from(VAULT.dirtyChatSaves.entries());
    VAULT.dirtyChatSaves.clear();
    const tFlush = performance.now();
    try {
      const db = VAULT.db || await openVaultDb();
      const tx = db.transaction(['meta', 'chats'], 'readwrite');
      const metaStore = tx.objectStore('meta');
      const chatStore = tx.objectStore('chats');
      for (const [, { chatRec, metaRec }] of batch) {
        chatStore.put(chatRec);
        metaStore.put(metaRec);
      }
      await idbTxDone(tx);
      VAULT.flushRetryStreak = 0;
      DBG.lastFlushMs = +(performance.now() - tFlush).toFixed(1);
      const wal = readGenWal();
      if (wal) {
        const hit = batch.find(([cid]) => cid === wal.chatId);
        const turns = hit?.[1]?.chatRec?.turns;
        if (Array.isArray(turns) && turns.some((tr) => !tr.missing && (tr.genSec > 0 || tr.genModel) && (tr.id === wal.turnId || (wal.qHash && ensureTurnHashes(tr)._qh === wal.qHash)))) {
          clearGenWal();
        }
      }
      trimChatMem();
    } catch (err) {
      for (const [cid, payload] of batch) {
        if (!VAULT.dirtyChatSaves.has(cid)) VAULT.dirtyChatSaves.set(cid, payload);
      }
      VAULT.lastSavedChatSig = '';
      DBG.flushRetries++;
      recordDbgErr('flushVault', err);
      const isQuota = /QuotaExceeded/i.test(String(err?.name || err));
      if (isQuota) {
        setStatus(t('quotaWarn'), 4500);
      } else if (++VAULT.flushRetryStreak <= 3 && !VAULT.flushTimer) {
        VAULT.flushTimer = setTimeout(flushVaultNow, 4000 * VAULT.flushRetryStreak);
      }
    }
  }

  function queueVaultSave(chatRec, fullyIndexed = false, immediate = false) {
    if (!chatRec?.chatId || !chatRec.turns?.length) return;
    VAULT.deletedChats.delete(chatRec.chatId);
    const prevMeta = VAULT.metaMap.get(chatRec.chatId);
    const mergedTitle = chatRec.title || prevMeta?.title || '';
    const curPath = (getChatId() === chatRec.chatId && location.pathname.includes(chatRec.chatId)) ? location.pathname : '';
    const mergedPath = chatRec.path || curPath || prevMeta?.path || '';
    const finalChat = {
      chatId: chatRec.chatId,
      title: mergedTitle,
      path: mergedPath,
      updatedAt: chatRec.updatedAt || Date.now(),
      turns: chatRec.turns,
    };
    const metaRec = buildMetaFromChat({ ...finalChat, fullyIndexed: fullyIndexed || prevMeta?.fullyIndexed }, prevMeta);
    VAULT.dirtyChatSaves.set(finalChat.chatId, { chatRec: finalChat, metaRec });
    setChatMem(finalChat.chatId, finalChat);
    VAULT.metaMap.set(finalChat.chatId, metaRec);
    VAULT.metaRev++;

    if (immediate) {
      flushVaultNow();
    } else {
      clearTimeout(VAULT.flushTimer);
      VAULT.flushTimer = setTimeout(flushVaultNow, 1200);
    }
  }

  async function runImageGC() {
    try {
      const db = await openVaultDb();
      const hasFiles = db.objectStoreNames.contains('files');
      const tx = db.transaction(hasFiles ? ['chats', 'images', 'files'] : ['chats', 'images'], 'readwrite');
      const chatStore = tx.objectStore('chats');
      const imgStore = tx.objectStore('images');
      const used = new Set();
      const liveChatIds = new Set();
      const activeCid = getChatId();
      if (activeCid && !VAULT.deletedChats.has(activeCid)) liveChatIds.add(activeCid);

      await new Promise((resolve, reject) => {
        const cur = chatStore.openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c) { resolve(); return; }
          if (c.value?.chatId) liveChatIds.add(c.value.chatId);
          const turns = c.value?.turns;
          if (Array.isArray(turns)) {
            for (const tr of turns) {
              if (Array.isArray(tr.images)) {
                for (const im of tr.images) if (im?.hash) used.add(im.hash);
              }
            }
          }
          c.continue();
        };
        cur.onerror = () => reject(cur.error);
      });

      const allKeys = await idbReq(imgStore.getAllKeys());
      for (const hash of allKeys || []) {
        if (!used.has(hash)) imgStore.delete(hash);
      }
      if (hasFiles) {
        const fStore = tx.objectStore('files');
        const allFileKeys = await idbReq(fStore.getAllKeys());
        for (const fk of allFileKeys || []) {
          const cid = String(fk || '').split('|')[0];
          if (cid && cid !== 'none' && !liveChatIds.has(cid)) fStore.delete(fk);
        }
      }
      await idbTxDone(tx);
    } catch {}
  }

  function setFileMem(key, rec) {
    if (!key || !rec) return;
    if (VAULT.fileMem.has(key)) VAULT.fileMem.delete(key);
    VAULT.fileMem.set(key, rec);
    while (VAULT.fileMem.size > 16) {
      const oldest = VAULT.fileMem.keys().next().value;
      if (oldest === key) break;
      VAULT.fileMem.delete(oldest);
    }
  }

  function isTextLikeFile(fileName = '', mime = '') {
    const m = String(mime || '').toLowerCase();
    if (m.startsWith('text/')) return true;
    if (/json|javascript|ecmascript|xml|yaml|yml|csv|sql|x-sh|x-python|svg|rfc822|message\/rfc822/i.test(m)) return true;
    return /\.(txt|md|markdown|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|c|cpp|h|hpp|cs|php|sh|bash|zsh|ps1|bat|cmd|json|jsonl|yaml|yml|toml|ini|cfg|conf|xml|html|htm|mhtml|css|scss|less|sql|csv|tsv|svg|log|env|gitignore|dockerfile|makefile|user\.js)$/i.test(fileName || '');
  }

  function inferExtTag(fileName = '', mime = '') {
    const fn = String(fileName || '').trim();
    if (/\.user\.js$/i.test(fn)) return 'JS';
    const m = fn.match(/\.([a-zA-Z0-9]{1,6})$/);
    if (m) return m[1].toUpperCase();
    const mm = String(mime || '').toLowerCase();
    if (mm.includes('pdf')) return 'PDF';
    if (mm.includes('zip')) return 'ZIP';
    if (mm.includes('json')) return 'JSON';
    if (mm.includes('html') || mm.includes('rfc822')) return 'HTML';
    if (mm.startsWith('text/')) return 'TXT';
    return 'FILE';
  }

  async function loadFileFromVault(key) {
    if (!key) return null;
    if (VAULT.fileMem.has(key)) return VAULT.fileMem.get(key);
    if (VAULT.fileInflight.has(key)) return VAULT.fileInflight.get(key);
    const p = (async () => {
      try {
        const db = await openVaultDb();
        if (!db.objectStoreNames.contains('files')) return null;
        const tx = db.transaction('files', 'readonly');
        const rec = await idbReq(tx.objectStore('files').get(key));
        if (rec && (typeof rec.text === 'string' || rec.blob)) setFileMem(key, rec);
        return rec || null;
      } catch {
        return null;
      } finally {
        VAULT.fileInflight.delete(key);
      }
    })();
    VAULT.fileInflight.set(key, p);
    return p;
  }

  async function listChatFilesFromVault(chatId) {
    if (!chatId) return [];
    const out = [];
    try {
      const db = await openVaultDb();
      if (!db.objectStoreNames.contains('files')) return out;
      const tx = db.transaction('files', 'readonly');
      await new Promise((resolve) => {
        const cur = tx.objectStore('files').openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c) { resolve(); return; }
          const v = c.value;
          if (v && (v.chatId === chatId || String(v.key || '').startsWith(`${chatId}|`))) {
            out.push({
              key: v.key,
              chatId: v.chatId || chatId,
              turnId: v.turnId || 'none',
              role: v.role || 'model',
              name: v.fileName || 'file',
              mime: v.mime || (typeof v.text === 'string' ? 'text/plain' : 'application/octet-stream'),
              bytes: Number(v.bytes || v.blob?.size || v.text?.length || 0),
              lines: Number(v.lines || 0),
              hasText: typeof v.text === 'string',
            });
          }
          c.continue();
        };
        cur.onerror = () => resolve();
      });
    } catch {}
    return out;
  }

  function linkFileToCachedTurn(chatId, turnId, fileMeta, retry = true) {
    if (!chatId || !turnId || turnId === 'none' || !fileMeta?.key) return;
    const rec = VAULT.chatMem.get(chatId);
    const turn = rec?.turns?.find((tr) => tr.id === turnId && !tr.missing);
    if (!turn) {
      if (retry) setTimeout(() => linkFileToCachedTurn(chatId, turnId, fileMeta, false), 900);
      return;
    }
    if (!Array.isArray(turn.files)) turn.files = [];
    const existingIdx = turn.files.findIndex((x) => x.key === fileMeta.key || (x.name === fileMeta.name && x.role === fileMeta.role));
    if (existingIdx >= 0) turn.files[existingIdx] = { ...turn.files[existingIdx], ...fileMeta };
    else turn.files.push(fileMeta);
    const ext = inferExtTag(fileMeta.name, fileMeta.mime);
    if (!Array.isArray(turn.f)) turn.f = [];
    if (!turn.f.some(([k]) => k === ext)) turn.f.push([ext, 1]);
    VAULT.lastSavedChatSig = '';
    queueVaultSave(rec, false, false);
    if (getChatId() === chatId) scheduleSync();
  }

  async function saveFileToVault(rec) {
    if (!rec?.key) return;
    const ep = VAULT.epoch;
    if (rec.chatId && VAULT.deletedChats.has(rec.chatId)) return;
    const hasText = typeof rec.text === 'string';
    const hasBlob = typeof Blob !== 'undefined' && rec.blob instanceof Blob;
    if (!hasText && !hasBlob) return;
    const normalized = {
      ...rec,
      role: rec.role || 'model',
      mime: rec.mime || (hasText ? 'text/plain' : (rec.blob?.type || 'application/octet-stream')),
      bytes: Number(rec.bytes || (hasBlob ? rec.blob.size : 0) || (hasText ? new Blob([rec.text]).size : 0)),
      lines: Number(rec.lines || (hasText ? countLines(rec.text) : 0)),
      updatedAt: rec.updatedAt || Date.now(),
    };
    setFileMem(normalized.key, normalized);
    try {
      const db = await openVaultDb();
      if (ep !== VAULT.epoch || (normalized.chatId && VAULT.deletedChats.has(normalized.chatId))) return;
      if (!db.objectStoreNames.contains('files')) return;
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').put(normalized);
      await idbTxDone(tx);
      if (normalized.chatId && normalized.turnId && normalized.turnId !== 'none') {
        linkFileToCachedTurn(normalized.chatId, normalized.turnId, {
          key: normalized.key,
          name: normalized.fileName || 'file',
          role: normalized.role,
          mime: normalized.mime,
          bytes: normalized.bytes,
          lines: normalized.lines,
          hasText,
        });
      }
    } catch (err) {
      recordDbgErr('saveFile', err);
    }
  }

  function shouldStageUserFileEvent(kind, target) {
    if (!target || target.nodeType !== 1) return kind === 'drop';
    if (target.closest?.('#gch-minimap, #gch-mm-tip, #gch-trash-menu, bard-sidenav, [data-test-id="side-nav"]')) return false;
    if (kind === 'paste') return Boolean(target.closest?.(`${INPUT_ROOT_SEL}, [contenteditable="true"], textarea`));
    return true;
  }

  function stagePendingUserFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const now = Date.now();
    VAULT.pendingUserFiles = VAULT.pendingUserFiles.filter((x) => (now - x.at) < 300_000);
    const cid = getChatId() || '__new__';
    for (const f of Array.from(fileList)) {
      if (!f || !f.name || !f.size) continue;
      if ((f.type || '').startsWith('image/')) continue;
      if (f.size > USER_FILE_MAX_BYTES) continue;
      if (VAULT.pendingUserFiles.some((x) => x.name === f.name && x.size === f.size && (now - x.at) < 3000)) continue;
      VAULT.pendingUserFiles.push({ file: f, name: f.name, mime: f.type || '', size: f.size, chatId: cid, at: now });
      if (VAULT.pendingUserFiles.length > 16) VAULT.pendingUserFiles.shift();
    }
  }

  function isAllowedFileUrl(url) {
    if (!url || typeof url !== 'string' || url.length < 2 || url.length > 2400 || /[\s"'<>]/.test(url)) return false;
    if (/^blob:/i.test(url)) return true;
    if (url.startsWith('//')) return false;
    if (url.startsWith('/')) return true;
    if (!/^https:\/\//i.test(url)) return false;
    try {
      const u = new URL(url);
      if (u.origin === location.origin) return true;
      if (u.protocol !== 'https:') return false;
      const h = u.hostname.toLowerCase();
      return ['googleusercontent.com', 'googleapis.com', 'usercontent.google.com', 'gemini.google.com']
        .some((d) => h === d || h.endsWith(`.${d}`));
    } catch {
      return false;
    }
  }

  function snapshotPendingUserFilesOnSend(cid, prevTurnId = '') {
    const key = cid || '__new__';
    const now = Date.now();
    const fresh = VAULT.pendingUserFiles.filter((x) => (now - x.at) < 300_000 && (x.chatId === key || x.chatId === '__new__' || !cid));
    if (!fresh.length) return;
    VAULT.pendingUserFiles = VAULT.pendingUserFiles.filter((x) => !fresh.includes(x));
    const stamped = fresh.map((x) => ({ ...x, prevTurnId: prevTurnId || '', sentAt: now }));
    const prev = VAULT.inflightUserFiles.get(key) || [];
    VAULT.inflightUserFiles.set(key, [...prev, ...stamped]);
  }

  function splitReadyInflightUserFiles(list, turnId, now = Date.now()) {
    const ready = [];
    const deferred = [];
    for (const item of list || []) {
      if (!item || (now - (item.sentAt || item.at || now)) > 90_000) continue;
      if (item.prevTurnId && turnId === item.prevTurnId) deferred.push(item);
      else ready.push(item);
    }
    return { ready, deferred };
  }

  async function persistInflightUserFilesToTurn(chatId, turnId) {
    if (!chatId || !turnId) return;
    const keyHit = VAULT.inflightUserFiles.has(chatId) ? chatId : (VAULT.inflightUserFiles.has('__new__') ? '__new__' : '');
    if (!keyHit) return;
    const { ready, deferred } = splitReadyInflightUserFiles(VAULT.inflightUserFiles.get(keyHit), turnId);
    if (deferred.length) VAULT.inflightUserFiles.set(keyHit, deferred);
    else VAULT.inflightUserFiles.delete(keyHit);
    if (!ready.length) return;
    for (const item of ready) {
      try {
        const f = item.file;
        if (!f) continue;
        const asText = isTextLikeFile(item.name, item.mime) && item.size <= USER_TEXT_MAX_BYTES;
        let text = null;
        let blob = null;
        let lines = 0;
        if (asText) {
          text = await f.text();
          lines = countLines(text);
        } else {
          blob = f.slice(0, f.size, item.mime || 'application/octet-stream');
        }
        const key = `${chatId}|${turnId}|user|${item.name}`;
        await saveFileToVault({
          key,
          chatId,
          turnId,
          role: 'user',
          fileName: item.name,
          mime: item.mime || (asText ? 'text/plain' : 'application/octet-stream'),
          text,
          blob,
          bytes: item.size,
          lines,
          updatedAt: Date.now(),
        });
      } catch (err) {
        recordDbgErr('userFileSave', err);
      }
    }
  }

  async function cacheRemoteFileToVault({ chatId, turnId, role, fileName, url }) {
    if (!chatId || !url || !fileName) return;
    const ep = VAULT.epoch;
    if (VAULT.deletedChats.has(chatId)) return;
    const uKey = `${chatId}|${role}|${fileName}|${url}`;
    if (VAULT.harvestedFileUrls.has(uKey)) return;
    VAULT.harvestedFileUrls.add(uKey);
    capSet(VAULT.harvestedFileUrls, 400);
    try {
      const wantText = isTextLikeFile(fileName, '');
      const resolved = await resolveCapturedFilePayload({ url, via: 'domLink' }, { maxAutoBytes: USER_FILE_MAX_BYTES, userInitiated: false, wantBlob: !wantText });
      if (ep !== VAULT.epoch || VAULT.deletedChats.has(chatId)) return;
      if (!resolved || resolved.tooLarge) return;
      const asText = wantText && typeof resolved.text === 'string';
      const rawBlob = !asText ? (resolved.blob instanceof Blob ? resolved.blob : null) : null;
      if (!asText && !rawBlob) return;
      const key = `${chatId}|${turnId || 'studio'}|${role}|${fileName}`;
      await saveFileToVault({
        key,
        chatId,
        turnId: turnId || 'studio',
        role,
        fileName,
        mime: asText ? 'text/plain' : (rawBlob.type || 'application/octet-stream'),
        text: asText ? resolved.text : null,
        blob: rawBlob,
        bytes: resolved.bytes || (rawBlob ? rawBlob.size : new Blob([resolved.text || '']).size),
        lines: asText ? countLines(resolved.text) : 0,
        updatedAt: Date.now(),
      });
    } catch {}
  }

  function harvestStudioSidebarFiles(chatId) {
    if (!chatId) return;
    processFileViewers(document, false);
    const panel = document.querySelector('[data-testid="artifact-panel-body"], [data-test-id="studio-sidebar"], [data-testid="studio-sidebar"]')
      || document.querySelector('[data-testid="chat-split-layout"][data-panel-open="true"]');
    if (!panel) return;
    for (const a of panel.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || a.href || '';
      if (!isAllowedFileUrl(href) || /\/app\/|\/library|\/scheduled|\/customize|SignOutOptions/i.test(href)) continue;
      const name = (a.getAttribute('download') || a.getAttribute('title') || a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!name || name.length > 140) continue;
      cacheRemoteFileToVault({ chatId, turnId: 'studio', role: 'user', fileName: name, url: href });
    }
  }

  async function deleteChatFromVault(chatId) {
    if (!chatId) return;
    VAULT.deletedChats.add(chatId);
    capSet(VAULT.deletedChats, 64);
    VAULT.metaRev++;
    VAULT.dirtyChatSaves.delete(chatId);
    VAULT.chatMem.delete(chatId);
    VAULT.metaMap.delete(chatId);
    for (const k of Array.from(VAULT.fileMem.keys())) {
      if (k.startsWith(`${chatId}|`)) VAULT.fileMem.delete(k);
    }
    VAULT.lastSavedChatSig = '';
    MM.lastNavSig = '';
    MM.lastCachedNavSig = '';
    try {
      const db = await openVaultDb();
      const stores = db.objectStoreNames.contains('files') ? ['meta', 'chats', 'files'] : ['meta', 'chats'];
      const tx = db.transaction(stores, 'readwrite');
      tx.objectStore('meta').delete(chatId);
      tx.objectStore('chats').delete(chatId);
      if (stores.includes('files')) {
        const fStore = tx.objectStore('files');
        const keys = await idbReq(fStore.getAllKeys());
        for (const fk of keys || []) {
          if (String(fk).startsWith(`${chatId}|`)) fStore.delete(fk);
        }
      }
      await idbTxDone(tx);
      await flushVaultNow();
      await runImageGC();
    } catch {}
  }

  async function clearEntireVault() {
    VAULT.epoch++;
    VAULT.metaRev++;
    VAULT.deletedChats.clear();
    VAULT.dirtyChatSaves.clear();
    clearTimeout(VAULT.flushTimer);
    VAULT.flushTimer = 0;
    VAULT.chatMem.clear();
    VAULT.metaMap.clear();
    VAULT.fileMem.clear();
    VAULT.filePendingLarge.clear();
    VAULT.pendingUserFiles = [];
    VAULT.inflightUserFiles.clear();
    VAULT.harvestedFileUrls.clear();
    VAULT.urlToHash.clear();
    VAULT.queuedImgKeys.clear();
    VAULT.imageQueue.length = 0;
    VAULT.lastSavedChatSig = '';
    MM.lastNavSig = '';
    MM.lastCachedNavSig = '';
    try {
      const db = await openVaultDb();
      const stores = db.objectStoreNames.contains('files') ? ['meta', 'chats', 'images', 'files'] : ['meta', 'chats', 'images'];
      const tx = db.transaction(stores, 'readwrite');
      for (const st of stores) tx.objectStore(st).clear();
      await idbTxDone(tx);
    } catch {}
  }

  async function getVaultStats() {
    let chatCount = VAULT.metaMap.size;
    let totalBytes = 0;
    let allMetaSized = VAULT.metaMap.size > 0;
    for (const m of VAULT.metaMap.values()) {
      if (typeof m?.bytes === 'number') totalBytes += m.bytes;
      else { allMetaSized = false; break; }
    }
    try {
      const db = await openVaultDb();
      const hasFiles = db.objectStoreNames.contains('files');
      const stores = allMetaSized ? (hasFiles ? ['images', 'files'] : ['images']) : (hasFiles ? ['chats', 'images', 'files'] : ['chats', 'images']);
      const tx = db.transaction(stores, 'readonly');
      await new Promise((resolve) => {
        const cur = tx.objectStore('images').openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c) { resolve(); return; }
          totalBytes += Number(c.value?.size || c.value?.blob?.size || 0);
          c.continue();
        };
        cur.onerror = () => resolve();
      });
      if (hasFiles) {
        await new Promise((resolve) => {
          const cur = tx.objectStore('files').openCursor();
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) { resolve(); return; }
            totalBytes += Number(c.value?.bytes || c.value?.blob?.size || c.value?.text?.length || 0);
            c.continue();
          };
          cur.onerror = () => resolve();
        });
      }
      if (!allMetaSized) {
        let chatBytes = 0;
        await new Promise((resolve) => {
          const cur = tx.objectStore('chats').openCursor();
          let n = 0;
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) { chatCount = n; resolve(); return; }
            n++;
            const turns = c.value?.turns;
            if (Array.isArray(turns)) {
              for (const tr of turns) {
                chatBytes += (tr.qFull?.length || tr.q?.length || 0) + (tr.aFull?.length || tr.a?.length || 0) + 256;
              }
            }
            c.continue();
          };
          cur.onerror = () => resolve();
        });
        totalBytes += chatBytes;
      }
    } catch {}
    return { chatCount, mb: (totalBytes / (1024 * 1024)).toFixed(1) };
  }

  async function getImageBlobFromVault(hash) {
    if (!hash) return null;
    try {
      const db = await openVaultDb();
      const tx = db.transaction('images', 'readonly');
      const rec = await idbReq(tx.objectStore('images').get(hash));
      return rec?.blob || null;
    } catch {
      return null;
    }
  }

  async function hashArrayBuffer(buf) {
    try {
      if (crypto?.subtle?.digest) {
        const digest = await crypto.subtle.digest('SHA-256', buf);
        const bytes = new Uint8Array(digest);
        let hex = '';
        for (let i = 0; i < 8; i++) hex += bytes[i].toString(16).padStart(2, '0');
        return hex;
      }
    } catch {}
    const u8 = new Uint8Array(buf);
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < u8.length; i++) {
      h1 = Math.imul(h1 ^ u8[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ u8[i], 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  async function transcodeBlobToWebp(rawBlob) {
    let source = null;
    let srcW = 0;
    let srcH = 0;
    let bitmap = null;

    try {
      if (typeof createImageBitmap === 'function') {
        bitmap = await createImageBitmap(rawBlob);
        source = bitmap;
        srcW = bitmap.width;
        srcH = bitmap.height;
      }
    } catch {}

    if (!source) {
      const objUrl = URL.createObjectURL(rawBlob);
      try {
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Image decode error'));
          el.src = objUrl;
        });
        source = img;
        srcW = img.naturalWidth || img.width;
        srcH = img.naturalHeight || img.height;
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }

    if (srcW < 40 || srcH < 40) {
      bitmap?.close?.();
      return null;
    }

    const maxSide = Math.max(srcW, srcH);
    const scale = maxSide > 1280 ? (1280 / maxSide) : 1;
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap?.close?.();
      return null;
    }
    ctx.drawImage(source, 0, 0, w, h);
    bitmap?.close?.();

    const webpBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!webpBlob) return null;
    const buf = await webpBlob.arrayBuffer();
    const hash = await hashArrayBuffer(buf);
    return { hash, blob: webpBlob, width: w, height: h, size: webpBlob.size };
  }

  function linkImageToCachedTurn(chatId, turnId, imgMeta, retry = true) {
    const rec = VAULT.chatMem.get(chatId);
    const turn = rec?.turns?.find((tr) => tr.id === turnId && !tr.missing);
    if (!turn) {
      if (retry) setTimeout(() => linkImageToCachedTurn(chatId, turnId, imgMeta, false), 700);
      return;
    }
    if (!Array.isArray(turn.images)) turn.images = [];
    if (turn.images.some((im) => im.hash === imgMeta.hash && im.role === imgMeta.role)) return;
    turn.images.push(imgMeta);
    turn.i = Math.max(turn.i || 0, turn.images.length);
    queueVaultSave(rec, false, false);
    if (getChatId() === chatId) scheduleSync();
  }

  function enqueueImageCapture(chatId, turnId, url, role, alt) {
    if (!chatId || !turnId || !url) return;
    if (VAULT.urlToHash.has(url)) {
      linkImageToCachedTurn(chatId, turnId, { hash: VAULT.urlToHash.get(url), role, alt: alt || '' });
      return;
    }
    const key = `${chatId}|${turnId}|${role}|${url}`;
    if (VAULT.queuedImgKeys.has(key)) return;
    VAULT.queuedImgKeys.add(key);
    capSet(VAULT.queuedImgKeys, 800);
    VAULT.imageQueue.push({ chatId, turnId, url, role, alt: alt || '' });
    kickImageQueue();
  }

  function kickImageQueue() {
    if (VAULT.imageQueueBusy || !VAULT.imageQueue.length || !GenFlow.isIdle()) return;
    VAULT.imageQueueBusy = true;

    const run = async () => {
      try {
        while (VAULT.imageQueue.length && GenFlow.isIdle()) {
          const job = VAULT.imageQueue.shift();
          if (!job) break;
          const jobEpoch = VAULT.epoch;
          if (VAULT.deletedChats.has(job.chatId)) continue;
          let hash = VAULT.urlToHash.get(job.url);

          if (!hash) {
            try {
              const rawBlob = await fetchImageRawBlob(job.url);
              if (jobEpoch !== VAULT.epoch || VAULT.deletedChats.has(job.chatId)) continue;
              if (!GenFlow.isIdle()) {
                VAULT.imageQueue.unshift(job);
                break;
              }
              const encoded = await transcodeBlobToWebp(rawBlob);
              if (jobEpoch !== VAULT.epoch || VAULT.deletedChats.has(job.chatId)) continue;
              if (encoded) {
                const db = await openVaultDb();
                if (jobEpoch !== VAULT.epoch || VAULT.deletedChats.has(job.chatId)) continue;
                const tx = db.transaction('images', 'readwrite');
                const store = tx.objectStore('images');
                const existing = await idbReq(store.getKey(encoded.hash));
                if (!existing) {
                  store.put({
                    hash: encoded.hash,
                    blob: encoded.blob,
                    mime: encoded.blob?.type || 'image/webp',
                    width: encoded.width,
                    height: encoded.height,
                    size: encoded.size,
                    createdAt: Date.now(),
                    srcKey: job.url.slice(0, 160),
                  });
                }
                await idbTxDone(tx);
                if (jobEpoch !== VAULT.epoch || VAULT.deletedChats.has(job.chatId)) continue;
                hash = encoded.hash;
                VAULT.urlToHash.set(job.url, hash);
                capMap(VAULT.urlToHash, 600);
              }
            } catch (err) {
              let host = '';
              try { host = new URL(job.url, location.href).hostname; } catch {}
              recordDbgErr('imgCap', `${err?.message || err}${host ? ` @${host}` : ''}`);
            }
          }

          if (hash && jobEpoch === VAULT.epoch && !VAULT.deletedChats.has(job.chatId)) {
            linkImageToCachedTurn(job.chatId, job.turnId, { hash, role: job.role, alt: job.alt });
          }
          await sleepMs(60);
        }
      } finally {
        VAULT.imageQueueBusy = false;
      }
    };

    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => run());
    else setTimeout(run, 120);
  }

  const CRC32_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipBlob(entries) {
    const enc = new TextEncoder();
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

    const localParts = [];
    const cdParts = [];
    let offset = 0;
    let cdSize = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const data = entry.bytes;
      const crc = crc32(data);

      const lh = new Uint8Array(30 + nameBytes.length);
      const ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0x0800, true);
      ldv.setUint16(8, 0, true);
      ldv.setUint16(10, dosTime, true);
      ldv.setUint16(12, dosDate, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, data.length, true);
      ldv.setUint32(22, data.length, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cdv = new DataView(cd.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, dosTime, true);
      cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length, true);
      cdv.setUint32(24, data.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);

      localParts.push(lh, data);
      cdParts.push(cd);
      offset += lh.length + data.length;
      cdSize += cd.length;
    }

    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, entries.length, true);
    edv.setUint16(10, entries.length, true);
    edv.setUint32(12, cdSize, true);
    edv.setUint32(16, offset, true);
    edv.setUint16(20, 0, true);

    return new Blob([...localParts, ...cdParts, eocd], { type: 'application/zip' });
  }

  async function parseZipBuffer(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    const dec = new TextDecoder('utf-8');

    let eocdPos = -1;
    const minPos = Math.max(0, u8.length - 65557);
    for (let i = u8.length - 22; i >= minPos; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error('Invalid ZIP: EOCD not found');

    const totalEntries = dv.getUint16(eocdPos + 10, true);
    const cdOffset = dv.getUint32(eocdPos + 16, true);
    if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdOffset > u8.length) {
      throw new Error('Unsupported ZIP64 or invalid offset');
    }
    const files = new Map();
    let pos = cdOffset;

    for (let i = 0; i < totalEntries; i++) {
      if (pos + 46 > u8.length || dv.getUint32(pos, true) !== 0x02014b50) break;
      const method = dv.getUint16(pos + 10, true);
      const compSize = dv.getUint32(pos + 20, true);
      const nameLen = dv.getUint16(pos + 28, true);
      const extraLen = dv.getUint16(pos + 30, true);
      const commentLen = dv.getUint16(pos + 32, true);
      const localOffset = dv.getUint32(pos + 42, true);
      const name = dec.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;
      if (localOffset + 30 > u8.length || dv.getUint32(localOffset, true) !== 0x04034b50) continue;
      const lNameLen = dv.getUint16(localOffset + 26, true);
      const lExtraLen = dv.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      if (compSize === 0xffffffff || dataStart > u8.length || dataStart + compSize > u8.length) continue;
      const compSlice = u8.subarray(dataStart, dataStart + compSize);

      if (method === 0) {
        files.set(name, compSlice.slice());
      } else if (method === 8) {
        if (typeof DecompressionStream !== 'function') throw new Error('DecompressionStream unavailable');
        const inflated = await new Response(
          new Blob([compSlice]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
        ).arrayBuffer();
        files.set(name, new Uint8Array(inflated));
      }
    }

    return files;
  }

  async function exportVaultZip() {
    setStatus(t('zipExporting'));
    try {
      await flushVaultNow();
      const db = await openVaultDb();
      const hasFiles = db.objectStoreNames.contains('files');
      const tx = db.transaction(hasFiles ? ['meta', 'chats', 'images', 'files'] : ['meta', 'chats', 'images'], 'readonly');
      const [allMeta, allChats, allImages, allFiles] = await Promise.all([
        idbReq(tx.objectStore('meta').getAll()),
        idbReq(tx.objectStore('chats').getAll()),
        idbReq(tx.objectStore('images').getAll()),
        hasFiles ? idbReq(tx.objectStore('files').getAll()) : Promise.resolve([]),
      ]);

      const metaById = new Map((allMeta || []).map((m) => [m.chatId, m]));
      const usedHashes = new Set();
      const exportChats = (allChats || []).map((ch) => {
        const m = metaById.get(ch.chatId);
        const turns = (ch.turns || []).map((tr) => {
          const imgs = (tr.images || []).map((im) => {
            if (im?.hash) usedHashes.add(im.hash);
            return {
              hash: im.hash,
              file: `images/${im.hash}.webp`,
              role: im.role || 'model',
              alt: im.alt || '',
            };
          });
          return {
            id: tr.id,
            origId: tr.origId || tr.id,
            q: tr.q || '',
            qFull: tr.qFull || tr.q || '',
            a: tr.a || '',
            aFull: tr.aFull || tr.a || '',
            codes: Array.isArray(tr.codes) ? tr.codes : [],
            c: Array.isArray(tr.c) ? tr.c : [],
            f: Array.isArray(tr.f) ? tr.f : [],
            files: Array.isArray(tr.files) ? tr.files : [],
            images: imgs,
            i: tr.i || imgs.length,
            v: tr.v || 0,
            genSec: tr.genSec || 0,
            genChars: tr.genChars || 0,
            genModel: tr.genModel || '',
            missing: Boolean(tr.missing),
            ts: tr.ts || ch.updatedAt || Date.now(),
          };
        });
        return {
          chatId: ch.chatId,
          title: ch.title || m?.title || '',
          updatedAt: ch.updatedAt || m?.updatedAt || Date.now(),
          fullyIndexed: Boolean(m?.fullyIndexed),
          turns,
        };
      });

      const enc = new TextEncoder();
      const filesManifest = [];
      const fileEntries = [];
      let fileIdx = 0;
      for (const fr of allFiles || []) {
        if (!fr?.key) continue;
        const isText = typeof fr.text === 'string';
        let bytesArr = null;
        if (isText) {
          bytesArr = enc.encode(fr.text);
        } else if (fr.blob && typeof fr.blob.arrayBuffer === 'function') {
          bytesArr = new Uint8Array(await fr.blob.arrayBuffer());
        }
        if (!bytesArr) continue;
        const safeName = String(fr.fileName || 'file.bin').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80) || 'file.bin';
        const zipPath = `files/${String(++fileIdx).padStart(4, '0')}_${safeName}`;
        filesManifest.push({
          key: fr.key,
          chatId: fr.chatId || '',
          turnId: fr.turnId || 'none',
          role: fr.role || 'model',
          fileName: fr.fileName || safeName,
          mime: fr.mime || (isText ? 'text/plain' : 'application/octet-stream'),
          bytes: bytesArr.length,
          lines: fr.lines || 0,
          isText,
          zipPath,
          updatedAt: fr.updatedAt || Date.now(),
        });
        fileEntries.push({ name: zipPath, bytes: bytesArr });
      }

      const payload = {
        format: 'gemini-power-ui-backup',
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        pluginVersion: PLUGIN_VERSION,
        chats: exportChats,
        files: filesManifest,
      };

      const entries = [
        { name: 'backup.json', bytes: enc.encode(JSON.stringify(payload, null, 2)) },
      ];
      let imgExported = 0;
      for (const im of allImages || []) {
        if (!im?.hash || !im.blob) continue;
        if (!usedHashes.has(im.hash)) continue;
        const buf = await im.blob.arrayBuffer();
        entries.push({ name: `images/${im.hash}.webp`, bytes: new Uint8Array(buf) });
        imgExported++;
      }
      for (const fe of fileEntries) entries.push(fe);

      downloadBlob(buildZipBlob(entries), `gemini-power-ui-backup-${new Date().toISOString().slice(0, 10)}.zip`);
      setStatus(t('zipExported', exportChats.length, imgExported, fileEntries.length), 3200);
    } catch {
      setStatus(t('zipInvalid'), 3000);
    }
  }

  function mergeImportedTurns(localTurns, importedTurns) {
    const cleanLoc = [];
    const seenLoc = new Set();
    for (const tr of localTurns || []) {
      if (!tr?.id || seenLoc.has(tr.id)) continue;
      seenLoc.add(tr.id);
      cleanLoc.push(tr);
    }

    const cleanImpList = [];
    const seenImp = new Set();
    for (const imp of importedTurns || []) {
      if (!imp?.id || seenImp.has(imp.id)) continue;
      seenImp.add(imp.id);
      cleanImpList.push({
        id: imp.id,
        origId: imp.origId || imp.id,
        q: imp.q || (imp.qFull || '').slice(0, MAX_PROMPT_PREVIEW),
        qFull: imp.qFull || imp.q || '',
        a: imp.a || (imp.aFull || '').slice(0, MAX_REPLY_PREVIEW),
        aFull: imp.aFull || imp.a || '',
        codes: Array.isArray(imp.codes) ? imp.codes : [],
        c: Array.isArray(imp.c) ? imp.c : [],
        f: Array.isArray(imp.f) ? imp.f : [],
        files: Array.isArray(imp.files) ? imp.files : [],
        images: Array.isArray(imp.images) ? imp.images.map((im) => ({ hash: im.hash, role: im.role || 'model', alt: im.alt || '' })).filter((im) => im.hash) : [],
        i: imp.i || 0,
        v: imp.v || 0,
        genSec: imp.genSec || 0,
        genChars: imp.genChars || 0,
        genModel: imp.genModel || '',
        missing: Boolean(imp.missing),
        ts: imp.ts || Date.now(),
      });
    }

    if (!cleanLoc.length) return cleanImpList;
    if (!cleanImpList.length) return cleanLoc;

    const byId = new Map();
    for (const tr of cleanLoc) byId.set(tr.id, tr);
    for (const imp of cleanImpList) {
      const cur = byId.get(imp.id);
      if (!cur) {
        byId.set(imp.id, imp);
      } else {
        const impTs = imp.ts || 0;
        const curTs = cur.ts || 0;
        const impBetter = impTs !== curTs
          ? (impTs > curTs)
          : ((imp.aFull || '').length > (cur.aFull || '').length);
        const winner = impBetter ? imp : cur;
        const loser = impBetter ? cur : imp;
        const mergedImgs = [...(winner.images || [])];
        for (const im of loser.images || []) {
          if (!mergedImgs.some((x) => x.hash === im.hash && x.role === im.role)) mergedImgs.push(im);
        }
        const mergedFiles = [...(winner.files || [])];
        for (const fm of loser.files || []) {
          if (fm?.key && !mergedFiles.some((x) => x.key === fm.key)) mergedFiles.push(fm);
        }
        const mergedF = (Array.isArray(winner.f) && winner.f.length) ? winner.f : (Array.isArray(loser.f) ? loser.f : []);
        const orig = winner.origId || winner.id;
        const isArchiveSnap = winner.id !== orig;
        byId.set(imp.id, {
          ...winner,
          origId: orig,
          f: mergedF,
          images: mergedImgs,
          files: mergedFiles,
          i: Math.max(winner.i || 0, mergedImgs.length),
          genSec: winner.genSec || loser.genSec || 0,
          genChars: winner.genChars || loser.genChars || 0,
          genModel: winner.genModel || loser.genModel || '',
          missing: isArchiveSnap ? true : Boolean(cur.missing && imp.missing),
        });
      }
    }

    // Pick whichever list reaches further back in chat history as the chronological spine
    const impIdxMap = new Map(cleanImpList.map((x, idx) => [x.id, idx]));
    const firstLocLive = cleanLoc.find((x) => !x.missing) || cleanLoc[0];
    const firstLocInImp = impIdxMap.get(firstLocLive.id);
    const hasOverlap = cleanLoc.some((x) => impIdxMap.has(x.id));
    let useImpSpine = false;
    if (firstLocInImp !== undefined && firstLocInImp > 0) {
      useImpSpine = true;
    } else if (!hasOverlap) {
      const impFirstTs = cleanImpList[0].ts || 0;
      const locFirstTs = cleanLoc[0].ts || 0;
      useImpSpine = impFirstTs > 0 && (locFirstTs === 0 || impFirstTs < locFirstTs);
    }

    const spine = useImpSpine ? cleanImpList : cleanLoc;
    const other = useImpSpine ? cleanLoc : cleanImpList;
    const spinePos = new Map(spine.map((x, idx) => [x.id, idx]));

    const prefix = [];
    const afterMap = new Map();
    let lastAnchor = -1;
    for (const tr of other) {
      const p = spinePos.get(tr.id);
      if (p !== undefined) {
        lastAnchor = p;
        continue;
      }
      if (lastAnchor === -1) {
        prefix.push(tr.id);
      } else {
        let bucket = afterMap.get(lastAnchor);
        if (!bucket) { bucket = []; afterMap.set(lastAnchor, bucket); }
        bucket.push(tr.id);
      }
    }

    const orderedIds = [...prefix];
    for (let i = 0; i < spine.length; i++) {
      orderedIds.push(spine[i].id);
      const extras = afterMap.get(i);
      if (extras) orderedIds.push(...extras);
    }
    return orderedIds.map((id) => byId.get(id)).filter(Boolean);
  }

  async function importVaultFile(file) {
    if (!file) return;
    setStatus(t('zipImporting'));
    try {
      const buf = await file.arrayBuffer();
      const isZip = file.name.toLowerCase().endsWith('.zip') || (buf.byteLength >= 4 && new DataView(buf).getUint32(0, true) === 0x04034b50);
      let data = null;
      const imageEntries = new Map();
      const zipFileEntries = new Map();

      if (isZip) {
        const files = await parseZipBuffer(buf);
        const jsonBytes = files.get('backup.json');
        if (!jsonBytes) throw new Error('backup.json missing');
        data = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
        for (const [name, bytes] of files.entries()) {
          const m = name.match(/^images\/([a-f0-9]+)\.webp$/i);
          if (m) imageEntries.set(m[1].toLowerCase(), bytes);
          else if (name.startsWith('files/')) zipFileEntries.set(name, bytes);
        }
      } else {
        data = JSON.parse(new TextDecoder('utf-8').decode(buf));
      }

      if (!data || data.format !== 'gemini-power-ui-backup' || !Array.isArray(data.chats)) {
        setStatus(t('zipInvalid'), 3000);
        return;
      }

      await flushVaultNow();
      const db = await openVaultDb();

      let addedImages = 0;
      if (imageEntries.size) {
        const imgTx = db.transaction('images', 'readwrite');
        const imgStore = imgTx.objectStore('images');
        for (const [hash, bytes] of imageEntries.entries()) {
          const exists = await idbReq(imgStore.getKey(hash));
          if (!exists) {
            const blob = new Blob([bytes], { type: 'image/webp' });
            imgStore.put({ hash, blob, mime: 'image/webp', width: 0, height: 0, size: blob.size, createdAt: Date.now(), srcKey: 'import' });
            addedImages++;
          }
        }
        await idbTxDone(imgTx);
      }

      let addedFiles = 0;
      if (Array.isArray(data.files) && data.files.length && db.objectStoreNames.contains('files')) {
        const dec = new TextDecoder('utf-8');
        const fTx = db.transaction('files', 'readwrite');
        const fStore = fTx.objectStore('files');
        for (const fm of data.files) {
          if (!fm?.key || !fm.zipPath) continue;
          const rawBytes = zipFileEntries.get(fm.zipPath);
          if (!rawBytes) continue;
          const exists = await idbReq(fStore.getKey(fm.key));
          if (!exists) {
            const asText = Boolean(fm.isText);
            const text = asText ? dec.decode(rawBytes) : null;
            const blob = asText ? null : new Blob([rawBytes], { type: fm.mime || 'application/octet-stream' });
            fStore.put({
              key: fm.key,
              chatId: fm.chatId || '',
              turnId: fm.turnId || 'none',
              role: fm.role || 'model',
              fileName: fm.fileName || 'file',
              mime: fm.mime || (asText ? 'text/plain' : 'application/octet-stream'),
              text,
              blob,
              bytes: rawBytes.length,
              lines: fm.lines || (asText ? countLines(text) : 0),
              updatedAt: fm.updatedAt || Date.now(),
            });
            addedFiles++;
          }
        }
        await idbTxDone(fTx);
      }

      let addedOrUpdatedChats = 0;
      for (const impChat of data.chats) {
        if (!impChat?.chatId || !Array.isArray(impChat.turns)) continue;
        const localRec = await loadChatFromVault(impChat.chatId);
        const mergedTurns = localRec ? mergeImportedTurns(localRec.turns, impChat.turns) : mergeImportedTurns([], impChat.turns);
        if (!mergedTurns.length) continue;

        const nextChat = {
          chatId: impChat.chatId,
          title: impChat.title || localRec?.title || '',
          updatedAt: Math.max(impChat.updatedAt || 0, localRec?.updatedAt || 0) || Date.now(),
          turns: mergedTurns,
        };
        queueVaultSave(nextChat, Boolean(impChat.fullyIndexed), false);
        addedOrUpdatedChats++;
      }

      VAULT.pausedSaveChatId = '';
      await flushVaultNow();
      VAULT.lastSavedChatSig = '';
      MM.lastNavSig = '';
      MM.lastRenderSig = '';
      syncNavCards(getChatId() || '', MM.itemsById.size, true);
      if (HIST.mode) renderHistorySidebar();
      else scheduleSync();
      setStatus(t('zipImported', addedOrUpdatedChats, addedImages, addedFiles), 3200);
    } catch {
      setStatus(t('zipInvalid'), 3000);
    }
  }

  function triggerZipImportDialog() {
    if (!HIST.zipInputEl) {
      HIST.zipInputEl = document.createElement('input');
      HIST.zipInputEl.type = 'file';
      HIST.zipInputEl.accept = '.zip,.json';
      HIST.zipInputEl.style.display = 'none';
      HIST.zipInputEl.addEventListener('change', () => {
        const file = HIST.zipInputEl.files?.[0];
        HIST.zipInputEl.value = '';
        if (file) importVaultFile(file);
      });
      document.body.appendChild(HIST.zipInputEl);
    }
    HIST.zipInputEl.click();
  }

  // --- 3. Web Audio cues, Generation Watcher, Default Model Lock & 5h/Weekly Usage Line ---
  function getAudioCtx() {
    if (!GEN.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) GEN.audioCtx = new Ctx();
    }
    if (GEN.audioCtx?.state === 'suspended') GEN.audioCtx.resume().catch(() => {});
    return GEN.audioCtx;
  }

  function playSound(kind, id) {
    const notes = SOUNDS[kind]?.[id];
    if (!notes) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const schedule = () => {
      if (!ctx || ctx.state === 'closed') return;
      const now = ctx.currentTime + 0.015;
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = n.type || 'sine';
        const t0 = now + (n.t || 0);
        const t1 = t0 + n.d;
        osc.frequency.setValueAtTime(n.f, t0);
        if (n.f2) osc.frequency.exponentialRampToValueAtTime(n.f2, t1);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(n.v || 0.14, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t1);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t1 + 0.02);
      }
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(schedule).catch(() => {});
    } else {
      schedule();
    }
  }

  function isVisibleEl(el) {
    if (!el || el.hidden) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
  }

  function isStopButtonEl(btn) {
    if (!btn) return false;
    if (btn.matches?.(INPUT_STOP_SEL)) return true;
    for (const sp of btn.querySelectorAll?.('span') || []) {
      const s = (sp.textContent || '').trim();
      if (s === 'stop' || s === 'stop_circle' || s === 'stop_fill') return true;
    }
    return false;
  }

  function isRespBusy(respEl) {
    if (!respEl) return false;
    const st = respEl.getAttribute('data-turn-status');
    if (st === 'settled' || st === 'error') return false;
    if (st) return true;
    for (const el of respEl.querySelectorAll('[aria-busy="true"]')) {
      if (!el.closest(`${FILE_VIEWER_SEL}, ${FILE_CHIP_SEL}, ${CODE_BLOCK_SEL}, [data-testid="ice-code-block"]`)) return true;
    }
    return false;
  }

  function isStopButtonVisible() {
    const dock = document.querySelector(INPUT_ROOT_SEL);
    if (!dock) return false;
    for (const btn of dock.querySelectorAll('button')) {
      if (isStopButtonEl(btn) && isVisibleEl(btn)) return true;
    }
    return false;
  }

  function isGeminiGenerating() {
    if (isStopButtonVisible()) return true;
    return isRespBusy(getLastModelResponse());
  }

  function clearAnswerNowLift() {
    if (!GEN.liftedAnswerEl) return;
    delete GEN.liftedAnswerEl.dataset.gchLift;
    GEN.liftedAnswerEl.style.removeProperty('--gch-lift-y');
    GEN.liftedAnswerEl = null;
  }

  function liftAnswerNow(force = false) {
    const now = Date.now();
    if (!force && now - GEN.lastLiftCheckAt < 1400) return;
    GEN.lastLiftCheckAt = now;

    let target = (GEN.liftedAnswerEl?.isConnected && GEN.liftedAnswerEl.offsetHeight > 0) ? GEN.liftedAnswerEl : null;
    if (!target) {
      const lastResp = getLastModelResponse();
      if (!lastResp) { clearAnswerNowLift(); return; }
      for (const el of lastResp.querySelectorAll('button, [role="button"]')) {
        if (el.closest('div[data-testid="code-block"], [data-testid="chat-response-action-bar"], [data-test-id="generated-file-chip"]')) continue;
        const tStr = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!tStr || tStr.length > 48 || !ANSWER_NOW_RE.test(tStr)) continue;
        if (el.offsetWidth > 0 && el.offsetHeight > 0) {
          target = el;
          break;
        }
      }
    }
    if (!target) {
      clearAnswerNowLift();
      return;
    }

    const input = document.querySelector('[data-chat-composer-dock] form > div') || document.querySelector(INPUT_ROOT_SEL);
    if (!input) return;
    const inputRect = input.getBoundingClientRect();
    if (inputRect.height === 0) return;

    if (GEN.liftedAnswerEl && GEN.liftedAnswerEl !== target) clearAnswerNowLift();
    const chatZoom = CFG.scales.chat || 1;
    const curLift = parseFloat(target.style.getPropertyValue('--gch-lift-y')) || 0;
    const rawBottom = target.getBoundingClientRect().bottom + curLift * chatZoom;
    const needed = Math.max(0, Math.ceil((rawBottom - (inputRect.top - 14)) / chatZoom));

    if (needed > 0) {
      target.dataset.gchLift = '1';
      target.style.setProperty('--gch-lift-y', `${needed}px`);
      GEN.liftedAnswerEl = target;
    } else {
      clearAnswerNowLift();
    }
  }

  function disconnectLiveCodeObs() {
    GEN.liveCodeObs?.disconnect();
    GEN.liveCodeObs = null;
    GEN.liveCodeTurnEl = null;
    clearTimeout(GEN.liveCodeTimer);
    GEN.liveCodeTimer = 0;
  }

  function scheduleLiveCodeProcess() {
    if (GEN.liveCodeTimer) return;
    GEN.liveCodeTimer = setTimeout(() => {
      GEN.liveCodeTimer = 0;
      if (GenFlow.isActive()) processLiveStreamingCode();
    }, 140);
  }

  function ensureLiveCodeObs() {
    const lastTurn = getLastDomTurnEl();
    if (!lastTurn || lastTurn === GEN.liveCodeTurnEl) return;
    disconnectLiveCodeObs();
    GEN.liveCodeTurnEl = lastTurn;
    GEN.liveCodeObs = new MutationObserver((muts) => {
      scheduleLiveCodeProcess();
      if (!GenFlow.isActive()) return;
      const attrFlip = muts.some((m) => m.type === 'attributes');
      if (attrFlip || !isRespBusy(getLastModelResponse())) {
        if (document.hidden) queueMicrotask(checkGenerationState);
        else scheduleGenCheck();
      }
    });
    GEN.liveCodeObs.observe(lastTurn, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-turn-status', 'aria-busy'],
    });
  }

  function stopStreamPoll() {
    disconnectLiveCodeObs();
    if (GEN.streamPollTimer) {
      clearInterval(GEN.streamPollTimer);
      GEN.streamPollTimer = null;
    }
    if (U.charIdleId && typeof cancelIdleCallback === 'function') {
      cancelIdleCallback(U.charIdleId);
      U.charIdleId = 0;
    }
  }

  function processLiveStreamingCode() {
    const lastTurn = getLastDomTurnEl();
    if (lastTurn) {
      if (lastTurn !== GEN.liveCodeTurnEl && GenFlow.isActive()) ensureLiveCodeObs();
      getStandaloneCodeBlocks(lastTurn).forEach((cb) => processCodeBlock(cb, true, false));
      if (lastTurn.querySelector(FILE_CHIP_SEL)) autoOpenFileChips(lastTurn);
    }
    processFileViewers(document, false);
  }

  function startStreamPoll() {
    ensureLiveCodeObs();
    processLiveStreamingCode();
    if (GEN.streamPollTimer) return;
    GEN.streamPollTimer = setInterval(() => {
      checkGenerationState();
      tickUsageLive();
      processLiveStreamingCode();
    }, 1000);
  }

  function clearPendingSendScroll() {
    if (GEN.sendScrollTimer) { clearTimeout(GEN.sendScrollTimer); GEN.sendScrollTimer = 0; }
    GEN.sendScrollPrevId = '';
  }

  function getLastDomTurnEl() {
    const sc = getScroller();
    const list = sc ? sc.querySelectorAll(TURN_SEL) : null;
    return list?.length ? list[list.length - 1] : null;
  }

  function scrollChatToBottom(force = false) {
    if (MM.batchIndexJob || HIST.mode) return;
    const nowTs = Date.now();
    if (!force && nowTs - GEN.lastScrollBottomAt < 1000) return;
    const host = getActualScrollHost(getScroller());
    if (!host) return;
    const initDelta = Math.max(0, host.scrollHeight - host.clientHeight) - host.scrollTop;
    if (initDelta <= 6) return;
    GEN.lastScrollBottomAt = nowTs;
    cancelJumpAnim();
    let rafId = 0; let settleTimer = 0;
    let lastTime = performance.now();
    const startTime = lastTime;
    const stop = () => {
      cancelAnimationFrame(rafId); clearTimeout(settleTimer);
      host.removeEventListener('wheel', stop);
      host.removeEventListener('pointerdown', stop);
      host.removeEventListener('touchstart', stop);
      if (MM.jumpAnimCancel === stop) MM.jumpAnimCancel = null;
    };
    MM.jumpAnimCancel = stop;
    host.addEventListener('wheel', stop, { once: true, passive: true });
    host.addEventListener('pointerdown', stop, { once: true, passive: true });
    host.addEventListener('touchstart', stop, { once: true, passive: true });
    const tick = (now) => {
      if (!host.isConnected) { stop(); return; }
      const dt = Math.min(50, Math.max(4, now - lastTime)) / 1000;
      lastTime = now;
      const targetTop = Math.max(0, host.scrollHeight - host.clientHeight);
      const delta = targetTop - host.scrollTop;
      if (delta <= 3 || (now - startTime) > 750) {
        if (delta > 3) host.scrollTop = targetTop;
        scheduleScrollIndicator();
        settleTimer = setTimeout(() => {
          if (MM.jumpAnimCancel !== stop || !host.isConnected) return;
          const endTop = Math.max(0, host.scrollHeight - host.clientHeight);
          if (endTop > host.scrollTop + 12) host.scrollTop = endTop;
          scheduleScrollIndicator();
          stop();
        }, 360);
        return;
      }
      const alpha = 1 - Math.exp(-12 * dt);
      host.scrollTop += Math.max(2, delta * alpha);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function armSendAutoScroll() {
    if (MM.batchIndexJob || HIST.mode || GenFlow.isActive()) return;
    clearPendingSendScroll();
    const host = getActualScrollHost(getScroller());
    if (!host) return;
    const prevIds = new Set(Array.from(host.querySelectorAll(TURN_SEL), (n) => n.id));
    GEN.sendScrollPrevId = getLastDomTurnEl()?.id || '';
    const distFromBottom = Math.max(0, host.scrollHeight - host.clientHeight) - host.scrollTop;
    if (distFromBottom > 180) scrollChatToBottom(true);

    let aborted = false;
    const detach = () => {
      host.removeEventListener('wheel', onUser);
      host.removeEventListener('pointerdown', onUser);
      host.removeEventListener('touchstart', onUser);
    };
    const onUser = () => { aborted = true; clearPendingSendScroll(); detach(); };
    host.addEventListener('wheel', onUser, { once: true, passive: true });
    host.addEventListener('pointerdown', onUser, { once: true, passive: true });
    host.addEventListener('touchstart', onUser, { once: true, passive: true });

    const deadline = Date.now() + 2600;
    const checkMounted = () => {
      GEN.sendScrollTimer = 0;
      if (aborted || GEN.userStopped || MM.batchIndexJob || HIST.mode || !host.isConnected) { detach(); return; }
      const lastEl = getLastDomTurnEl();
      if (lastEl && lastEl.id && !prevIds.has(lastEl.id)) {
        detach(); GEN.sendScrollPrevId = '';
        requestAnimationFrame(() => {
          if (aborted || GEN.userStopped || !host.isConnected || !lastEl.isConnected) return;
          const sR = host.getBoundingClientRect();
          const tR = lastEl.getBoundingClientRect();
          const distNow = Math.max(0, host.scrollHeight - host.clientHeight) - host.scrollTop;
          if (tR.top > sR.bottom - 72 || tR.bottom < sR.top + 36 || distNow > 90) {
            scrollChatToBottom(true);
          }
        });
        return;
      }
      if (Date.now() < deadline) GEN.sendScrollTimer = setTimeout(checkMounted, 120);
      else { detach(); GEN.sendScrollPrevId = ''; }
    };
    GEN.sendScrollTimer = setTimeout(checkMounted, 140);
  }

  const GenFlow = {
    isActive: () => GEN.state === 'busy' || GEN.state === 'finishing',
    isIdle: () => GEN.state === 'idle',
    clearTimers() {
      clearTimeout(GEN.doneTimer); GEN.doneTimer = null;
      clearTimeout(GEN.initBusyTimer); GEN.initBusyTimer = null;
      clearTimeout(GEN.checkTimer); GEN.checkTimer = null;
    },
    markUserStop() {
      if (!GenFlow.isActive()) return;
      GEN.userStopped = true;
      GenFlow.clearTimers();
      stopStreamPoll();
      GEN.state = 'idle';
      GEN.endedAt = Date.now();
      GEN.finishingAt = 0;
      clearPendingSendScroll();
      cancelJumpAnim();
      clearTimeout(U.doneTimer); U.doneTimer = 0;
      const cid = getChatId() || '';
      clearBgWorking(cid);
      clearChatGenStart(cid);
      if (U.mode !== 'idle') {
        U.mode = 'idle';
        U.gen = null;
      }
      if (U.anchor) {
        clearPillLiveAttrs(U.anchor);
        U.hoverEdge = '';
      }
      syncPillTypingState();
      if (isUsageBarOn() && U.ui) renderUsage();
      syncWorkingNavRows();
      kickImageQueue();
      setTimeout(syncPillTypingState, 80);
      setTimeout(syncPillTypingState, 260);
    },
    handleStopTarget(target) {
      const btn = target?.closest?.('button');
      if (!btn || !btn.closest(INPUT_ROOT_SEL)) return;
      if (isStopButtonEl(btn)) GenFlow.markUserStop();
    },
    resetForChatChange(chatSwitched) {
      stopStreamPoll();
      clearPendingSendScroll();
      clearTimeout(GEN.clearStartTimer); GEN.clearStartTimer = 0;
      GEN.userStopped = false;
      GEN.lastLivePromptSig = '';
      GEN.routeChangedAt = Date.now();
      if (!chatSwitched) return;
      GenFlow.clearTimers();
      clearTimeout(U.doneTimer); U.doneTimer = 0;
      GEN.state = 'init';
      if (U.mode !== 'idle') { U.mode = 'idle'; U.gen = null; renderUsage(); }
      GEN.suppressSoundUntil = Date.now() + 3500;
      syncWorkingNavRows();
    },
    toIdle(fromInit = false) {
      clearTimeout(GEN.initBusyTimer); GEN.initBusyTimer = null;
      clearTimeout(GEN.doneTimer); GEN.doneTimer = null;
      GEN.state = 'idle';
      const cid = getChatId();
      if (cid) {
        const lastT = getLastDomTurnEl();
        const owner = lastT ? getTurnOwnerChatId(lastT) : null;
        if (lastT && (!owner || owner === cid)) {
          clearChatGenStart(cid);
          clearBgWorking(cid);
        } else if (fromInit && (GEN.activeStarts.has(cid) || GEN.bgWorking.has(cid))) {
          clearTimeout(GEN.clearStartTimer);
          GEN.clearStartTimer = setTimeout(() => {
            GEN.clearStartTimer = 0;
            if (getChatId() !== cid || !GenFlow.isIdle() || isGeminiGenerating()) return;
            const lt = getLastDomTurnEl();
            const ow = lt ? getTurnOwnerChatId(lt) : null;
            if (lt && (!ow || ow === cid)) {
              clearChatGenStart(cid);
              clearBgWorking(cid);
              syncWorkingNavRows();
            }
          }, 1000);
        }
      }
      if (fromInit || U.mode === 'live') {
        stopStreamPoll();
        if (U.mode === 'live') { U.mode = 'idle'; U.gen = null; renderUsage(); }
      }
      syncWorkingNavRows();
      kickImageQueue();
    },
    toBusy(fromUserSend = true) {
      clearTimeout(GEN.doneTimer); GEN.doneTimer = null;
      clearTimeout(GEN.initBusyTimer); GEN.initBusyTimer = null;
      clearTimeout(GEN.clearStartTimer); GEN.clearStartTimer = 0;
      const wasActive = GenFlow.isActive();
      const cid = getChatId() || '';
      const userSentHere = Boolean(fromUserSend && GEN.lastUserSendChatId === (cid || '__new__') && (Date.now() - GEN.lastUserSendAt) < 12_000);
      GEN.state = 'busy';
      GEN.finishingAt = 0;
      if (!wasActive) {
        GEN.userStopped = false;
        if (userSentHere && CFG.sndStart > 0 && !MM.batchIndexJob && Date.now() >= GEN.suppressSoundUntil) {
          playSound('start', CFG.sndStart);
        }
        startUsageLive(userSentHere);
        syncWorkingNavRows();
        if (userSentHere) {
          scrollChatToBottom(false);
          scheduleSync();
        }
      }
      startStreamPoll();
    },
    toFinishing() {
      if (GEN.state !== 'busy') return;
      GEN.state = 'finishing';
      GEN.finishingAt = Date.now();
      clearTimeout(GEN.doneTimer);
      const settledHidden = document.hidden && getLastModelResponse()?.getAttribute('data-turn-status') === 'settled';
      const settleMs = settledHidden ? 450 : 1400;
      GEN.doneTimer = setTimeout(() => {
        GEN.doneTimer = null;
        if (GEN.state !== 'finishing') return;
        if (isGeminiGenerating()) {
          GEN.state = 'busy';
      GEN.finishingAt = 0;
          startStreamPoll();
          return;
        }
        GEN.state = 'idle';
        GEN.endedAt = Date.now();
        stopStreamPoll();
        const wasStopped = GEN.userStopped;
        GEN.userStopped = false;
        const cid = getChatId() || '';
        clearBgWorking(cid);
        const lastResp = getLastModelResponse();
        const g = U.gen;
        const liveMs = g ? Math.max(0, Date.now() - g.start - settleMs) : 0;
        const isPhantomBlip = Boolean(g && !g.fromUserSend && liveMs < 2500 && !g.changed && lastResp?.getAttribute('data-turn-status') === 'settled');
        if (isPhantomBlip) {
          clearChatGenStart(cid);
          U.mode = 'idle';
          U.gen = null;
          if (isUsageBarOn() && U.ui) renderUsage();
          syncWorkingNavRows();
          kickImageQueue();
          return;
        }
        const hasOut = respHasRealContent(lastResp, g?.chars || countResponseChars(lastResp));
        if (!wasStopped && hasOut && CFG.sndDone > 0 && !MM.batchIndexJob && Date.now() >= GEN.suppressSoundUntil) {
          playSound('done', CFG.sndDone);
        }
        endUsageLive(wasStopped, settleMs);
        syncWorkingNavRows();
        syncPage(false);
        kickImageQueue();
      }, settleMs);
    },
    check() {
      if (location.pathname !== MM.currentPath) {
        handleRouteChange();
        return;
      }
      const cid = getChatId();
      const lastT = getLastDomTurnEl();
      const owner = lastT ? getTurnOwnerChatId(lastT) : null;
      const turnsOwned = Boolean(lastT && (!owner || !cid || owner === cid));
      const recentSend = Boolean(GEN.lastUserSendChatId === (cid || '__new__') && (Date.now() - GEN.lastUserSendAt) < 12_000);

      // While switching chats, wait for this chat's own turns before trusting shared composer dock's Stop button
      if (cid && !recentSend && !turnsOwned) return;

      const lastResp = getLastModelResponse();
      const stopVis = isStopButtonVisible();
      const respBusy = isRespBusy(lastResp);
      const busy = stopVis || respBusy;
      if (busy) liftAnswerNow(false);
      else clearAnswerNowLift();

      const sinceRoute = Date.now() - GEN.routeChangedAt;

      if (GEN.state === 'init') {
        if (!busy) {
          if (cid && !turnsOwned && sinceRoute < 4000) return;
          GenFlow.toIdle(true);
          return;
        }
        if (recentSend) {
          GenFlow.toBusy(true);
          return;
        }
        if (!(stopVis && respBusy) && sinceRoute < 1200) return;
        if (!GEN.initBusyTimer) {
          GEN.initBusyTimer = setTimeout(() => {
            GEN.initBusyTimer = null;
            if (GEN.state !== 'init' || location.pathname !== MM.currentPath) return;
            const sNow = isStopButtonVisible();
            const rNow = isRespBusy(getLastModelResponse());
            const confirmed = sNow && (rNow || (Date.now() - GEN.routeChangedAt) >= 1800);
            if (confirmed) GenFlow.toBusy(false);
            else if (!sNow && !rNow) GenFlow.toIdle(true);
          }, 700);
        }
        return;
      }

      if (busy) {
        if (GenFlow.isActive() || recentSend) {
          GenFlow.toBusy(recentSend);
          return;
        }
        // Unsolicited busy signal without a recent user send in this chat: require Stop button + sustained confirm
        if (!stopVis && !respBusy) return;
        if (!GEN.initBusyTimer) {
          GEN.initBusyTimer = setTimeout(() => {
            GEN.initBusyTimer = null;
            if (GEN.state !== 'idle' || location.pathname !== MM.currentPath) return;
            const sNow = isStopButtonVisible();
            const rNow = isRespBusy(getLastModelResponse());
            if (sNow && (rNow || (Date.now() - GEN.routeChangedAt) >= 3000)) {
              GenFlow.toBusy(false);
            }
          }, 750);
        }
        return;
      }

      if (GEN.state === 'idle' && GEN.initBusyTimer) {
        clearTimeout(GEN.initBusyTimer);
        GEN.initBusyTimer = null;
      }
      if (GEN.state === 'busy') {
        GenFlow.toFinishing();
      } else if (GEN.state === 'idle' && U.mode === 'live') {
        GenFlow.toIdle(false);
      }
    },
  };

  function checkGenerationState() {
    GenFlow.check();
  }

  function scheduleGenCheck() {
    if (GEN.checkTimer) return;
    GEN.checkTimer = setTimeout(() => {
      GEN.checkTimer = null;
      checkGenerationState();
    }, 220);
  }

  function readModelPill() {
    const btn = document.querySelector(MODEL_BTN_SEL);
    if (!btn) return { btn: null, primary: '', secondary: '', full: '' };
    const bdis = Array.from(btn.querySelectorAll('bdi'), (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    let primary = bdis[0] || '';
    let secondary = bdis.slice(1).join(' ');
    let full = [primary, secondary].filter(Boolean).join(' ');

    if (!full) {
      const clone = btn.cloneNode(true);
      clone.querySelectorAll('svg, [aria-hidden="true"]').forEach((n) => n.remove());
      const parts = [];
      const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const s = (node.nodeValue || '').trim();
        if (s) parts.push(s);
      }
      full = parts.join(' ').replace(/\s+/g, ' ').trim();
      primary = parts[0] || full;
      secondary = parts.slice(1).join(' ');
    }
    return { btn, primary, secondary, full };
  }

  function saveModelPreference(pill, notify = false) {
    if (!pill?.primary) return;
    const prevFull = CFG.savedModelPref.full;
    CFG.savedModelPref = { primary: pill.primary, secondary: pill.secondary || '', full: pill.full || pill.primary };
    GEN.lastObservedModelFull = CFG.savedModelPref.full;
    GM_setValue('modelPref', JSON.stringify(CFG.savedModelPref));
    U.model = CFG.savedModelPref.full;
    updateUsageButton();
    if (notify && (CFG.savedModelPref.full !== prevFull || isModelLockOn())) {
      setStatus(`🔒 ${t('modelSaved')}: ${CFG.savedModelPref.full}`, 2400);
    }
  }

  function clearModelTooltipNotes() {
    document.querySelectorAll('.gch-model-tip-note').forEach((n) => n.remove());
  }

  function decorateModelTooltip() {
    if (!GEN.modelBtnHovered || !isModelLockOn()) {
      clearModelTooltipNotes();
      return;
    }
    const label = CFG.savedModelPref.full
      ? `🔒 ${t('modLocked')}: ${CFG.savedModelPref.full} (${t('modChangeHint')})`
      : `🔒 ${t('modLocked')} (${t('modelNone')})`;

    const surfaces = document.querySelectorAll('[role="tooltip"]');
    for (const surf of surfaces) {
      const r = surf.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      let note = surf.querySelector('.gch-model-tip-note');
      if (!note) {
        note = document.createElement('span');
        note.className = 'gch-model-tip-note';
        surf.appendChild(note);
      }
      if (note.textContent !== label) note.textContent = label;
    }
  }

  function setModelBtnHover(active) {
    if (GEN.modelBtnHovered === active) return;
    GEN.modelBtnHovered = active;
    GEN.modelTipObs?.disconnect();
    GEN.modelTipObs = null;

    if (!active) {
      clearModelTooltipNotes();
      return;
    }
    if (!isModelLockOn()) return;

    if (document.body) {
      GEN.modelTipObs = new MutationObserver(() => {
        if (GEN.modelBtnHovered && isModelLockOn()) decorateModelTooltip();
      });
      GEN.modelTipObs.observe(document.body, { childList: true, subtree: false });
    }
    decorateModelTooltip();
    setTimeout(decorateModelTooltip, 120);
    setTimeout(decorateModelTooltip, 320);
  }

  function isMenuItemLocked(el) {
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return true;
    for (const ic of el.querySelectorAll('span')) {
      const s = (ic.textContent || '').trim();
      if (s === 'lock' || s === 'lock_outline') return true;
    }
    return false;
  }

  function getMenuItemTextParts(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('svg, [aria-hidden="true"]').forEach((n) => n.remove());
    const parts = [];
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const s = (n.nodeValue || '').trim();
      if (s) parts.push(s);
    }
    return parts;
  }

  function getMenuItemCleanText(el) {
    return getMenuItemTextParts(el).join(' ').replace(/\s+/g, ' ').trim();
  }

  function getMenuItemPrimaryText(el) {
    const bdi = el?.querySelector?.('bdi');
    if (bdi) {
      const s = (bdi.textContent || '').replace(/\s+/g, ' ').trim();
      if (s) return s;
    }
    const parts = getMenuItemTextParts(el);
    return (parts[0] || '').replace(/\s+/g, ' ').trim();
  }

  function findModelMenuItem(items, target) {
    const unlocked = items.filter((el) => !isMenuItemLocked(el));
    const normT = String(target || '').toLowerCase().trim();
    if (!normT) return null;
    return unlocked.find((el) => getMenuItemPrimaryText(el).toLowerCase() === normT)
      || unlocked.find((el) => matchesModelToken(getMenuItemPrimaryText(el), target))
      || unlocked.find((el) => matchesModelToken(getMenuItemCleanText(el), target))
      || null;
  }

  function findVisibleMenuItems() {
    const out = [];
    for (const el of document.querySelectorAll(MENU_ITEM_SEL)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(el);
    }
    return out;
  }

  function matchesModelToken(itemText, target) {
    if (!itemText || !target) return false;
    const normItem = itemText.toLowerCase();
    const normTarget = target.toLowerCase().trim();
    if (normItem === normTarget) return true;
    const esc = normTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[\\s\\d·•\\-/(])${esc}($|[\\s·•\\-/)])`, 'i').test(normItem);
  }

  async function waitForMenuItems(minCount = 1, timeoutMs = 800, excludeSet = null) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const items = findVisibleMenuItems().filter((el) => !excludeSet || !excludeSet.has(el));
      if (items.length >= minCount) return items;
      await sleepMs(45);
    }
    return [];
  }

  function closeAnyOverlayMenu() {
    if (!findVisibleMenuItems().length) return;
    const backdrop = document.querySelector('[data-base-ui-backdrop]');
    if (backdrop) backdrop.click();
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }

  async function enforceDefaultModel(force = false) {
    if (!isModelLockOn() || GEN.modelEnforcing || MM.batchIndexJob || GenFlow.isActive()) return;
    if (!CFG.savedModelPref?.primary) return;
    if (!force && GEN.modelLockPathTried === location.pathname) return;

    const cur = readModelPill();
    if (!cur.btn) return;

    const wantP = CFG.savedModelPref.primary.toLowerCase();
    const wantS = (CFG.savedModelPref.secondary || '').toLowerCase();
    const needPrimary = cur.primary.toLowerCase() !== wantP;
    const needSecondary = Boolean(wantS && cur.secondary.toLowerCase() !== wantS);

    if (!needPrimary && !needSecondary) {
      GEN.modelLockPathTried = location.pathname;
      return;
    }

    const attemptPath = location.pathname;
    let sawAnyItems = false;
    GEN.modelEnforcing = true;
    document.body?.classList.add('gch-silent-menu');

    try {
      if (needPrimary) {
        cur.btn.click();
        const items = await waitForMenuItems(1, 850);
        if (items.length) sawAnyItems = true;
        const match = findModelMenuItem(items, CFG.savedModelPref.primary);
        if (match) {
          match.click();
          await sleepMs(260);
        } else {
          closeAnyOverlayMenu();
        }
      }

      const after = readModelPill();
      if (wantS && after.btn && after.secondary.toLowerCase() !== wantS) {
        if (!findVisibleMenuItems().length) {
          after.btn.click();
          await waitForMenuItems(1, 800);
        }
        const rootItems = findVisibleMenuItems();
        const subTrigger = rootItems.find((el) => (
          !isMenuItemLocked(el) && (
            el.getAttribute('aria-haspopup') === 'menu'
            || el.hasAttribute('aria-controls')
            || Array.from(el.querySelectorAll('span')).some((s) => /^(arrow_right|chevron_right|keyboard_arrow_right)$/.test((s.textContent || '').trim()))
            || REASONING_MENU_RE.test(getMenuItemCleanText(el))
          )
        ));

        if (subTrigger) {
          const prevSet = new Set(rootItems);
          subTrigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
          subTrigger.click();
          const subItems = await waitForMenuItems(1, 650, prevSet);
          if (subItems.length) sawAnyItems = true;
          const secMatch = findModelMenuItem(subItems, CFG.savedModelPref.secondary);
          if (secMatch) {
            secMatch.click();
            await sleepMs(180);
          }
        }
      }

      closeAnyOverlayMenu();
      const finalPill = readModelPill();
      if (finalPill.full) {
        U.model = finalPill.full;
        GEN.lastObservedModelFull = finalPill.full;
      }
      if (sawAnyItems || ++GEN.modelLockRetries >= 2) {
        GEN.modelLockPathTried = attemptPath;
      }
    } finally {
      await sleepMs(60);
      document.body?.classList.remove('gch-silent-menu');
      GEN.modelEnforcing = false;
    }
  }

  function scheduleModelEnforce(delayMs = 450, force = false) {
    if (!isModelLockOn() || !CFG.savedModelPref?.primary) return;
    clearTimeout(GEN.modelEnforceTimer);
    GEN.modelEnforceTimer = setTimeout(() => {
      GEN.modelEnforceTimer = 0;
      enforceDefaultModel(force);
    }, delayMs);
  }

  function getCurrentUser() {
    const signOutLink = document.querySelector('a[href*="SignOutOptions"]');
    const href = signOutLink?.href || '';

    let index = '0';
    let m = location.pathname.match(/^\/u\/(\d+)/);
    if (!m) {
      const base = document.querySelector('base');
      m = (base?.getAttribute('href') || '').match(/\/u\/(\d+)\/?/);
    }
    if (!m) {
      const au = new URLSearchParams(location.search).get('authuser');
      if (au && /^\d+$/.test(au)) m = [null, au];
    }
    if (!m) m = href.match(/\/u\/(\d+)/);
    if (m) index = m[1];

    const usagePath = (index === '0' && !m) ? '/usage' : `/u/${index}/usage`;
    const aria = signOutLink?.getAttribute('aria-label') || '';
    const emailMatch = aria.match(/\(([^)]+@[^)]+)\)/);
    return { index, usagePath, email: emailMatch ? emailMatch[1].trim() : '' };
  }

  function fmtPct(v) {
    const n = clamp100(v);
    if (n < 0.05) return '0';
    return n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n));
  }

  function fmtDur(ms) {
    const m = Math.round(ms / 60_000);
    if (!Number.isFinite(m) || m < 1) return '';
    const l = getLang2();
    const uM = l === 'ru' ? 'м' : l === 'uk' ? 'хв' : l === 'zh' ? '分' : 'm';
    const uH = l === 'ru' ? 'ч' : l === 'uk' ? 'г' : l === 'zh' ? '时' : 'h';
    const uD = l === 'ru' || l === 'uk' ? 'д' : l === 'zh' ? '天' : l === 'de' ? 'T' : 'd';
    if (m < 60) return `${m}${uM}`;
    const h = Math.floor(m / 60);
    if (h < 24) {
      const rm = m % 60;
      return rm ? `${h}${uH} ${rm}${uM}` : `${h}${uH}`;
    }
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return rh ? `${d}${uD} ${rh}${uH}` : `${d}${uD}`;
  }

  function fmtSec(sec) {
    const l = getLang2();
    const uS = l === 'ru' || l === 'uk' ? 'с' : l === 'zh' ? '秒' : 's';
    const uM = l === 'ru' || l === 'uk' ? 'м' : l === 'zh' ? '分' : 'm';
    if (sec < 60) return `${sec}${uS}`;
    return `${Math.floor(sec / 60)}${uM} ${sec % 60}${uS}`;
  }

  function fmtLocalClock(ts) {
    try { return new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit' }).format(ts); } catch { return ''; }
  }

  function fmtLocalDateTime(ts) {
    try {
      return new Intl.DateTimeFormat(getLocale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ts);
    } catch { return ''; }
  }

  function usageLevel(pct) {
    return pct >= USAGE_CFG.dangerPct ? 'danger' : pct >= USAGE_CFG.warnPct ? 'warn' : 'ok';
  }

  function computeUsage(data) {
    if (!data) return null;
    if (data.isFree || data.subscriptionTier === 'FREE') {
      return { tier: 'FREE', isFree: true, session: { pct: 0, level: 'ok', isFree: true }, weekly: { pct: 0, level: 'ok', isFree: true } };
    }
    const raw = String(data.subscriptionTier || 'PRO').toUpperCase();
    const tier = /TIER2|ULTRA/.test(raw) ? 'ULTRA' : /TIER1|PRO/.test(raw) ? 'PRO' : 'FREE';
    const pools = Array.isArray(data.pools) ? data.pools : [];
    const parsePool = (type, winMs) => {
      const p = pools.find((x) => x?.poolType === type);
      if (!p) return null;
      const pct = clamp100((Number(p.percentageUsed) || 0) * 100);
      const resetAt = Date.parse(p.gxu?.windowRefreshesAt || '');
      const hasReset = Number.isFinite(resetAt);
      const elapsed = hasReset ? clamp01(Math.max(0, Date.now() - (resetAt - winMs)) / winMs) : null;
      return { pct, level: usageLevel(pct), resetAt: hasReset ? resetAt : null, elapsed };
    };
    return { tier, isFree: false, session: parsePool('GXU_FIVE_HOURLY', USAGE_CFG.sessionMs), weekly: parsePool('GXU_WEEKLY', USAGE_CFG.weeklyMs) };
  }

  // Walk small /usage JSON tree so feature-gate wrappers (e.g. can_see_usage_limits) never break lookup
  function findUsageInfo(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 8) return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = findUsageInfo(item, depth + 1);
        if (hit) return hit;
      }
      return null;
    }
    if (node.getUsageInfo && typeof node.getUsageInfo === 'object') return node.getUsageInfo;
    if (typeof node.subscriptionTier === 'string' && Array.isArray(node.pools)) return node;
    for (const val of Object.values(node)) {
      const hit = findUsageInfo(val, depth + 1);
      if (hit) return hit;
    }
    return null;
  }

  function extractBalancedJson(str, startIdx) {
    const open = str[startIdx];
    if (open !== '{' && open !== '[') return null;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = startIdx; i < str.length; i++) {
      const ch = str[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') {
        depth--;
        if (depth === 0) return { text: str.slice(startIdx, i + 1), end: i + 1 };
      }
    }
    return null;
  }

  function extractRelayChunks(html) {
    let chunk = '';
    let chunkScripts = 0;
    const streamChunks = new Map();
    for (const m of html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)) {
      const body = (m[1] || '').trim();
      if (!body.startsWith('{') || !body.includes('"chunk"')) continue;
      chunkScripts++;
      try {
        const env = JSON.parse(body);
        const sid = env.streamId ?? env.id ?? `s${chunkScripts}`;
        let part = '';
        for (const ev of env.events || []) {
          if (ev.kind === 'chunk' && typeof ev.chunk === 'string') part += ev.chunk;
        }
        if (part) {
          chunk += part;
          streamChunks.set(sid, (streamChunks.get(sid) || '') + part);
        }
      } catch {}
    }
    return { chunk, chunkScripts, streamChunks };
  }

  function parseUsageHtml(html) {
    const { chunk, chunkScripts, streamChunks } = extractRelayChunks(html);

    let info = null;
    let parseErr = null;
    let viewerNull = false;
    const parsedRoots = [];

    const scanJsonValues = (text) => {
      let pos = 0;
      while (pos < text.length) {
        while (pos < text.length && text[pos] !== '{' && text[pos] !== '[') pos++;
        if (pos >= text.length) break;
        const blk = extractBalancedJson(text, pos);
        if (!blk) break;
        try {
          const val = JSON.parse(blk.text);
          parsedRoots.push(val);
          if (!info) info = findUsageInfo(val);
          if (Array.isArray(val) && val.some((i) => i?.data && i.data.viewer === null)) viewerNull = true;
          else if (val?.data && val.data.viewer === null) viewerNull = true;
        } catch (e) {
          if (!parseErr) parseErr = String(e);
        }
        pos = blk.end;
      }
    };

    for (const sc of streamChunks.values()) {
      scanJsonValues(sc);
      if (info) break;
    }
    if (!info && chunk) scanJsonValues(chunk);

    if (!info) {
      for (const hay of [chunk, html]) {
        if (!hay) continue;
        const idx = hay.indexOf('"getUsageInfo"');
        if (idx < 0) continue;
        const brace = hay.indexOf('{', idx + 14);
        if (brace < 0 || brace - idx > 24) continue;
        const blk = extractBalancedJson(hay, brace);
        if (blk) {
          try {
            const obj = JSON.parse(blk.text);
            if (obj && typeof obj === 'object') { info = obj; parseErr = null; break; }
          } catch (e) { if (!parseErr) parseErr = String(e); }
        }
      }
    }

    if (info) parseErr = null;
    if (!viewerNull && chunk && /"viewer"\s*:\s*null/.test(chunk)) viewerNull = true;
    const hasDataFetchExc = html.includes('DATA_FETCHING_EXCEPTION');
    return { chunk, chunkScripts, arr: parsedRoots, info, parseErr, viewerNull, hasDataFetchExc };
  }

  async function fetchUsageData(force = false) {
    if (!isUsageBarOn()) return U.data;
    const freshUser = getCurrentUser();
    const switched = !U.user || U.user.usagePath !== freshUser.usagePath;
    U.user = freshUser;

    if (switched) {
      U.data = null; U.view = null; U.lastFetchAt = 0; U.error = null; U.inflight = null; U.fetchGen++;
      force = true;
    }
    if (!force && U.data && Date.now() - U.lastFetchAt < USAGE_CFG.minGapMs) return U.data;
    if (U.inflight) return U.inflight;

    const myGen = U.fetchGen;
    const url = U.user?.usagePath || '/usage';

    U.inflight = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), USAGE_CFG.timeoutMs);
      try {
        const res = await fetch(url, { credentials: 'include', signal: ctrl.signal });
        if (myGen !== U.fetchGen) return U.data;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const html = await res.text();
        if (myGen !== U.fetchGen) return U.data;

        const parsed = parseUsageHtml(html);
        if (!parsed.chunk) throw new Error('No usage chunk');
        if (parsed.parseErr) throw new Error(parsed.parseErr);
        let info = parsed.info;
        if (!info) {
          if (parsed.viewerNull || parsed.hasDataFetchExc) info = { subscriptionTier: 'FREE', isFree: true, pools: [] };
          else throw new Error('getUsageInfo missing');
        }
        U.data = info;
        U.lastFetchAt = Date.now();
        U.error = null;
        U.errRetryAt = 0;
      } catch (err) {
        if (myGen !== U.fetchGen) return U.data;
        U.error = err?.name === 'AbortError' ? 'Timeout' : String(err?.message || err);
        U.errRetryAt = Date.now() + 12_000;
        recordDbgErr('fetchUsage', U.error);
      } finally {
        clearTimeout(timer);
        if (myGen === U.fetchGen) U.inflight = null;
      }
      return U.data;
    })();
    return U.inflight;
  }

  function detectActiveModel(force = false) {
    const now = Date.now();
    if (!force && now - U.modelAt < 2500) return U.model;
    U.modelAt = now;
    const pill = readModelPill();
    if (pill.full) U.model = pill.full;
    return U.model;
  }

  const USAGE_CHAR_SKIP_SEL = `[data-testid="ice-code-block"], [data-test-id="generated-file-chip"], ${FILE_VIEWER_SEL}, ${FILE_PREVIEW_SEL}, [data-testid="chat-response-action-bar"], [data-hide-from-message-actions], [data-suppress-highlight-to-ask]`;

  function fmtShortAgo(ms) {
    if (ms < 10_000) return getLang2() === 'ru' ? 'сейчас' : 'now';
    const sec = Math.max(1, Math.round(ms / 1000));
    const ru = getLang2() === 'ru';
    if (sec < 60) return `${sec}${ru ? 'с' : 's'}`;
    if (sec < 3600) return `${Math.round(sec / 60)}${ru ? 'м' : 'm'}`;
    return `${Math.round(sec / 3600)}${ru ? 'ч' : 'h'}`;
  }

  function fitInPillText(fullText, compactText, availPx, maxPx = 15, minPx = 10) {
    if (!fullText) return { text: '', fs: maxPx };
    if (!availPx || availPx < 80) return { text: fullText, fs: Math.min(maxPx, 12) };
    if (!GEN.measureCtx) {
      const c = document.createElement('canvas');
      GEN.measureCtx = c.getContext('2d');
    }
    if (!GEN.measureCtx) return { text: fullText, fs: Math.min(maxPx, 12.5) };
    const measureAt = (str, px) => {
      GEN.measureCtx.font = `500 ${px}px "Google Sans Flex", "Google Sans", system-ui, -apple-system, sans-serif`;
      return GEN.measureCtx.measureText(str).width;
    };
    const safeW = Math.max(60, availPx - 12);
    const wFullMax = measureAt(fullText, maxPx);
    if (wFullMax <= safeW) return { text: fullText, fs: maxPx };
    const scaledFull = Math.floor((maxPx * (safeW / wFullMax)) * 2) / 2;
    if (scaledFull >= 11.5) return { text: fullText, fs: Math.max(minPx, scaledFull) };
    if (compactText && compactText !== fullText) {
      const wCompMax = measureAt(compactText, maxPx);
      if (wCompMax <= safeW) return { text: compactText, fs: maxPx };
      const scaledComp = Math.floor((maxPx * (safeW / wCompMax)) * 2) / 2;
      return { text: compactText, fs: Math.max(minPx, Math.min(maxPx, scaledComp)) };
    }
    return { text: fullText, fs: Math.max(minPx, scaledFull) };
  }

  function makeEdgeHit(kind) {
    const edge = document.createElement('div');
    edge.id = kind === 'top' ? 'gch-u-top' : 'gch-u-bot';
    edge.className = `gch-u-edge gch-u-${kind}`;
    edge.setAttribute('role', 'button');
    edge.tabIndex = 0;

    const setHover = (on) => {
      U.hoverEdge = on ? kind : (U.hoverEdge === kind ? '' : U.hoverEdge);
      if (U.anchor) {
        if (U.hoverEdge) U.anchor.dataset.gchHov = U.hoverEdge;
        else delete U.anchor.dataset.gchHov;
      }
      renderUsage();
    };
    edge.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') setHover(true); });
    edge.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') setHover(false); });
    edge.addEventListener('focus', () => setHover(true));
    edge.addEventListener('blur', () => setHover(false));
    edge.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    edge.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        window.open(U.user?.usagePath || '/usage', '_blank', 'noopener');
        return;
      }
      triggerUsageRefresh();
    });
    edge.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        triggerUsageRefresh();
      }
    });

    return { el: edge };
  }

  function makeInnerBar(kind) {
    const bar = document.createElement('div');
    bar.className = `gch-u-bar gch-u-bar-${kind} gch-u-loading`;
    const fill = document.createElement('div');
    fill.className = 'gch-u-fill';
    const tick = document.createElement('div');
    tick.className = 'gch-u-tick';
    tick.style.display = 'none';
    bar.append(fill, tick);
    return { bar, fill, tick };
  }

  function buildUsageUI() {
    const fx = document.createElement('div');
    fx.className = 'gch-u-fx';
    const rainbow = document.createElement('div');
    rainbow.className = 'gch-u-rainbow';
    const glowTop = document.createElement('div');
    glowTop.className = 'gch-u-glow gch-u-glow-top';
    const glowBot = document.createElement('div');
    glowBot.className = 'gch-u-glow gch-u-glow-bot';
    const barTop = makeInnerBar('top');
    const barBot = makeInnerBar('bot');
    fx.append(rainbow, glowTop, glowBot, barTop.bar, barBot.bar);

    const stack = document.createElement('div');
    stack.className = 'gch-u-stack';
    const rowTop = document.createElement('div');
    rowTop.className = 'gch-u-line gch-u-row-top';
    const rowBot = document.createElement('div');
    rowBot.className = 'gch-u-line gch-u-row-bot';
    stack.append(rowTop, rowBot);

    const cap = document.createElement('div');
    cap.className = 'gch-u-cap';
    const top = { ...makeEdgeHit('top'), ...barTop, glow: glowTop, row: rowTop };
    const bot = { ...makeEdgeHit('bot'), ...barBot, glow: glowBot, row: rowBot };
    return { fx, stack, cap, top, bot };
  }

  function buildPoolSegments(label, pool, clockFn, isFree, includeAge = true) {
    if (isFree) return [{ text: `${label}: Free` }, { text: t('dynQuota') }];
    if (!pool) {
      const segs = [{ text: `${label}: --%` }];
      if (U.error) segs.push({ text: t('err') });
      else if (!U.data) segs.push({ text: t('loadLim') });
      return segs;
    }
    const segs = [{ text: `${label}: ${fmtPct(pool.pct)}%` }];
    if (pool.resetAt) {
      const dur = fmtDur(pool.resetAt - Date.now());
      const clk = clockFn(pool.resetAt);
      segs.push({ icon: ICON_RESET, text: dur ? `${dur}${clk ? ` (${clk})` : ''}` : t('soon') });
    }
    if (pool.elapsed != null) {
      segs.push({ icon: ICON_HOURGLASS, text: `${Math.round(pool.elapsed * 100)}%` });
    }
    if (includeAge) {
      if (U.manualBusy) segs.push({ icon: ICON_RESET, text: t('sync') });
      else if (U.error) segs.push({ icon: ICON_RESET, text: t('err') });
      else if (U.lastFetchAt) segs.push({ text: fmtShortAgo(Date.now() - U.lastFetchAt) });
    }
    return segs;
  }

  function segsToPlain(segs) {
    return segs.map((s) => (s.icon ? `WW ${s.text}` : s.text)).join(' · ');
  }

  function fillPoolLineEl(el, segs, lv, fontSizePx) {
    const frag = document.createDocumentFragment();
    segs.forEach((s, idx) => {
      if (idx > 0) {
        const dot = document.createElement('span');
        dot.className = 'gch-u-dot';
        dot.textContent = '·';
        frag.appendChild(dot);
      }
      const seg = document.createElement('span');
      seg.className = 'gch-u-seg';
      if (s.icon) seg.appendChild(makeSvg(s.icon, Math.max(10, Math.round(fontSizePx * 0.96)), 2));
      seg.appendChild(document.createTextNode(s.text));
      frag.appendChild(seg);
    });
    el.dataset.lv = lv || 'ok';
    el.style.fontSize = `${fontSizePx}px`;
    el.replaceChildren(frag);
  }

  function fitPoolLine(fullSegs, compactSegs, availPx, maxPx = 12, minPx = 9.5) {
    const fullStr = segsToPlain(fullSegs);
    const compStr = segsToPlain(compactSegs);
    const fit = fitInPillText(fullStr, compStr, availPx, maxPx, minPx);
    return { segs: fit.text === compStr ? compactSegs : fullSegs, fs: fit.fs };
  }

  const USAGE_RAMPS = {
    topDark: [[0, [59, 130, 246]], [35, [34, 211, 238]], [55, [52, 211, 153]], [70, [250, 204, 21]], [82, [249, 115, 22]], [93, [239, 68, 68]], [100, [251, 113, 133]]],
    topLight: [[0, [26, 115, 232]], [35, [0, 172, 193]], [55, [16, 185, 129]], [70, [234, 179, 8]], [82, [234, 88, 12]], [93, [217, 48, 37]], [100, [185, 28, 28]]],
    botDark: [[0, [139, 92, 246]], [35, [232, 121, 249]], [58, [236, 72, 153]], [75, [249, 115, 22]], [89, [239, 68, 68]], [100, [251, 113, 133]]],
    botLight: [[0, [124, 58, 237]], [35, [217, 70, 239]], [58, [219, 39, 119]], [75, [234, 88, 12]], [89, [217, 48, 37]], [100, [190, 18, 60]]],
  };

  function isDarkThemeActive() {
    const b = document.body;
    if (b?.classList.contains('dark-theme')) return true;
    if (b?.classList.contains('light-theme')) return false;
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  }

  function sampleUsageRamp(stops, pct) {
    const p = clamp100(pct);
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, c0] = stops[i];
      const [p1, c1] = stops[i + 1];
      if (p <= p1) {
        const f = p1 === p0 ? 0 : (p - p0) / (p1 - p0);
        const r = Math.round(c0[0] + (c1[0] - c0[0]) * f);
        const g = Math.round(c0[1] + (c1[1] - c0[1]) * f);
        const b = Math.round(c0[2] + (c1[2] - c0[2]) * f);
        return `rgb(${r}, ${g}, ${b})`;
      }
    }
    const last = stops[stops.length - 1][1];
    return `rgb(${last[0]}, ${last[1]}, ${last[2]})`;
  }

  function applyEdgePool(slot, pool, isLoading, isLive, kind = 'top') {
    const pct = pool && !pool.isFree ? pool.pct : 0;
    const lv = U.error ? 'danger' : (pool?.level || 'ok');
    const dark = isDarkThemeActive();
    const elap = (pool && pool.elapsed != null && !pool.isFree) ? (pool.elapsed * 100).toFixed(2) : '';
    const sig = `${pct.toFixed(2)}|${lv}|${isLoading ? 1 : 0}|${isLive ? 1 : 0}|${dark ? 1 : 0}|${U.error ? 1 : 0}|${elap}`;
    if (slot._sig === sig) return;
    slot._sig = sig;

    slot.bar.classList.toggle('gch-u-loading', isLoading && !isLive);
    slot.el.dataset.lv = lv;
    slot.bar.dataset.lv = lv;
    slot.glow.dataset.lv = lv;

    if (U.error) {
      for (const p of ['--u-a', '--u-m', '--u-b']) slot.bar.style.removeProperty(p);
      slot.glow.style.removeProperty('--u-a');
      slot.glow.style.removeProperty('--u-b');
    } else {
      const stops = USAGE_RAMPS[`${kind}${dark ? 'Dark' : 'Light'}`] || USAGE_RAMPS.topDark;
      const cA = sampleUsageRamp(stops, Math.max(0, pct - 34));
      const cM = sampleUsageRamp(stops, Math.max(0, pct - 14));
      const cB = sampleUsageRamp(stops, pct);
      slot.bar.style.setProperty('--u-a', cA);
      slot.bar.style.setProperty('--u-m', cM);
      slot.bar.style.setProperty('--u-b', cB);
      slot.glow.style.setProperty('--u-a', cB);
      slot.glow.style.setProperty('--u-b', cM);
    }

    slot.fill.style.width = `${pct}%`;
    slot.fill.style.opacity = pct > 0 ? '1' : '0';
    slot.glow.classList.toggle('gch-u-full', pct >= 96);
    slot.glow.style.width = pct > 0 ? (pct >= 96 ? '100%' : `min(100%, calc(${pct}% + 34px))`) : '0px';
    slot.glow.style.opacity = pct > 0 && !isLive ? '1' : '0';
    slot.tick.style.display = elap ? '' : 'none';
    if (elap) slot.tick.style.left = `${elap}%`;
  }

  async function triggerUsageRefresh() {
    if (!U.ui || !isUsageBarOn() || U.manualBusy) return;
    U.manualBusy = true;
    renderUsage();
    try { await refreshUsage(true); } finally { U.manualBusy = false; renderUsage(); }
  }

  function measurePillInsets(host) {
    const hRect = host.getBoundingClientRect();
    const totalW = Math.round(hRect.width || host.clientWidth || 600);
    const isExt = hRect.height > 78;
    const pi = host.querySelector('[data-test-id="prompt-input"]');
    const piR = pi ? pi.getBoundingClientRect() : null;

    const allBtns = [];
    for (const b of host.querySelectorAll('button, [role="button"]')) {
      if (b.classList.contains('gch-u-edge')) continue;
      if (b.closest('[data-testid="attachment-tile"], [data-test-id="attachment-tile"]')) continue;
      const r = b.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.width > totalW * 0.85) continue;
      allBtns.push({ el: b, r, midY: (r.top + r.bottom) * 0.5, isModel: b.matches(MODEL_BTN_SEL), isStop: isStopButtonEl(b) });
    }

    const rows = [];
    for (const item of allBtns) {
      let grp = rows.find((g) => Math.abs(item.midY - g.midY) <= Math.max(20, g.maxH * 0.72));
      if (!grp) {
        grp = { items: [], midY: item.midY, top: item.r.top, bottom: item.r.bottom, maxH: item.r.height, hasModel: false, hasStop: false };
        rows.push(grp);
      }
      grp.items.push(item);
      grp.top = Math.min(grp.top, item.r.top);
      grp.bottom = Math.max(grp.bottom, item.r.bottom);
      grp.maxH = Math.max(grp.maxH, item.r.height);
      grp.midY = (grp.top + grp.bottom) * 0.5;
      if (item.isModel) grp.hasModel = true;
      if (item.isStop) grp.hasStop = true;
    }

    const computeRowGap = (row) => {
      const ivs = row.items.map((it) => [it.r.left, it.r.right]);
      const anchor = row.items.find((x) => x.isModel) || row.items[0];
      if (anchor) {
        let cur = anchor.el.parentElement;
        let rowBox = null;
        while (cur && cur !== host) {
          const cr = cur.getBoundingClientRect();
          if (cr.height > 0 && cr.height <= 64 && cr.width >= totalW * 0.65 && (!pi || !cur.contains(pi))) {
            rowBox = cur;
          }
          cur = cur.parentElement;
        }
        if (rowBox) {
          const tolY = Math.max(22, row.maxH * 0.8);
          for (const el of rowBox.querySelectorAll('div, span')) {
            if (el.classList.contains('gch-u-edge') || el.classList.contains('gch-u-fx') || el.classList.contains('gch-u-stack') || el.classList.contains('gch-u-cap')) continue;
            const cr = el.getBoundingClientRect();
            if (cr.width <= 16 || cr.width >= totalW * 0.42 || cr.height < 20 || cr.height > 48) continue;
            if (Math.abs((cr.top + cr.bottom) * 0.5 - row.midY) > tolY) continue;
            if (ivs.some(([a, b]) => cr.left >= a - 2 && cr.right <= b + 2)) continue;
            const cs = getComputedStyle(el);
            const hasBg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
            const hasBd = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopColor !== 'rgba(0, 0, 0, 0)' && cs.borderTopColor !== 'transparent';
            if (hasBg || hasBd) ivs.push([cr.left, cr.right]);
          }
        }
      }
      if (!ivs.length) return { gapW: Math.max(120, totalW - 280), leftEdge: hRect.left + 54, rightEdge: hRect.right - 230 };
      ivs.sort((a, b) => a[0] - b[0]);
      const merged = [ivs[0].slice()];
      for (let i = 1; i < ivs.length; i++) {
        const last = merged[merged.length - 1];
        if (ivs[i][0] <= last[1] + 4) last[1] = Math.max(last[1], ivs[i][1]);
        else merged.push(ivs[i].slice());
      }
      let bestL = hRect.left + 44;
      let bestR = hRect.right - 44;
      let bestGap = -1;
      const tryGap = (gL, gR) => {
        const w = gR - gL;
        if (w > bestGap) { bestGap = w; bestL = gL; bestR = gR; }
      };
      tryGap(hRect.left + 12, merged[0][0]);
      for (let i = 0; i < merged.length - 1; i++) tryGap(merged[i][1], merged[i + 1][0]);
      tryGap(merged[merged.length - 1][1], hRect.right - 12);
      return { gapW: Math.max(0, bestGap), leftEdge: bestL, rightEdge: bestR };
    };

    let targetRow = null;
    if (rows.length) {
      if (!isExt) {
        targetRow = rows.find((r) => r.hasModel) || rows[0];
      } else {
        const belowPi = piR && piR.height > 0 ? rows.filter((r) => r.midY >= piR.bottom - 4) : rows;
        const pool = belowPi.length ? belowPi : rows;
        targetRow = pool.find((r) => r.hasModel) || pool.find((r) => r.hasStop);
        if (!targetRow) {
          let bestW = -1;
          for (const r of pool) {
            const g = computeRowGap(r);
            if (g.gapW > bestW) { bestW = g.gapW; targetRow = r; }
          }
        }
      }
    }

    let inL = 54;
    let inR = 230;
    let botH = 40;
    let botPad = 10;

    if (targetRow) {
      const gap = computeRowGap(targetRow);
      const pad = gap.gapW >= 150 ? 12 : 6;
      if (gap.gapW >= 64) {
        inL = Math.max(16, Math.round(gap.leftEdge - hRect.left + pad));
        inR = Math.max(16, Math.round(hRect.right - gap.rightEdge + pad));
      } else {
        inL = Math.min(52, Math.round(totalW * 0.12));
        inR = Math.min(200, Math.max(48, totalW - inL - 120));
      }
      botH = Math.max(32, Math.min(48, Math.round((targetRow.bottom - targetRow.top) + 4)));
      const maxBotPad = Math.max(6, Math.round(hRect.height - botH - 4));
      botPad = Math.max(4, Math.min(maxBotPad, Math.round(hRect.bottom - (targetRow.midY + botH * 0.5))));
    }

    return { inL, inR, totalW, slotW: Math.max(60, totalW - inL - inR), botPad, botH, isExt };
  }

  function renderUsage() {
    const ui = U.ui;
    if (!ui || !isUsageBarOn()) return;
    const v = (U.view = computeUsage(U.data));
    const ses = v?.session;
    const wk = v?.weekly;
    const loading = (!U.data && !U.error) || U.manualBusy;
    const isLive = U.mode === 'live';

    if (U.anchor) {
      if (isLive) U.anchor.dataset.gchPillLive = '1';
      else delete U.anchor.dataset.gchPillLive;
    }
    applyEdgePool(ui.top, ses, loading, isLive, 'top');
    applyEdgePool(ui.bot, wk, loading, isLive, 'bot');

    const g = U.gen;
    const topFullSegs = buildPoolSegments(t('h5'), ses, fmtLocalClock, v?.isFree, true);
    const topCompSegs = buildPoolSegments(t('h5'), ses, fmtLocalClock, v?.isFree, false);
    const botSegs = buildPoolSegments(t('weekFull'), wk, fmtLocalDateTime, v?.isFree, false);

    let liveFull = '';
    let liveComp = '';
    if ((U.mode === 'live' || U.mode === 'done') && g) {
      const sec = U.mode === 'live'
        ? Math.max(0, Math.floor((Date.now() - g.start) / 1000))
        : (g.sec || Math.max(1, Math.round((g.end - g.start) / 1000)));
      const cStr = g.chars ? `${g.chars.toLocaleString(getLocale())} ${t('chars')}` : '';
      const mStr = g.model || '';
      if (U.mode === 'live') {
        liveFull = [mStr, `${t('gen')} ${fmtSec(sec)}`, cStr].filter(Boolean).join(' · ');
        liveComp = [`${t('gen')} ${fmtSec(sec)}`, cStr].filter(Boolean).join(' · ');
      } else {
        const dStr = g.syncing ? t('sync') : (g.delta > 0.04 ? `+${fmtPct(g.delta)}%` : '');
        liveFull = [mStr, `${t('done')} ${fmtSec(sec)}`, cStr, dStr].filter(Boolean).join(' · ');
        liveComp = [`${t('done')} ${fmtSec(sec)}`, cStr, dStr].filter(Boolean).join(' · ');
      }
    }

    if (U.anchor) {
      if (U.anchor.dataset.gchPillHost !== '1') U.anchor.dataset.gchPillHost = '1';
      if (U.hoverEdge || liveFull) {
        const { inL, inR, slotW, botPad, botH, isExt } = measurePillInsets(U.anchor);
        if (isExt) U.anchor.dataset.gchPillExt = '1';
        else delete U.anchor.dataset.gchPillExt;
        const ik = `${isExt ? 1 : 0}:${inL}:${inR}:${botPad}:${botH}`;
        if (U.insetsKey !== ik || !U.anchor.style.getPropertyValue('--gch-u-in-l')) {
          U.insetsKey = ik;
          U.anchor.style.setProperty('--gch-u-in-l', `${inL}px`);
          U.anchor.style.setProperty('--gch-u-in-r', `${inR}px`);
          U.anchor.style.setProperty('--gch-u-bot-pad', `${botPad}px`);
          U.anchor.style.setProperty('--gch-u-bot-h', `${botH}px`);
        }

        if (U.hoverEdge) {
          U.anchor.dataset.gchHov = U.hoverEdge;
          const topLv = ui.top.el.dataset.lv || 'ok';
          const botLv = ui.bot.el.dataset.lv || 'ok';
          const avail = Math.max(60, slotW - 8);
          const topFit = fitPoolLine(topFullSegs, topCompSegs, avail, 12, 9.5);
          const botFit = fitPoolLine(botSegs, botSegs, avail, 12, 9.5);
          const sharedFs = Math.min(topFit.fs, botFit.fs);
          fillPoolLineEl(ui.top.row, topFit.segs, topLv, sharedFs);
          fillPoolLineEl(ui.bot.row, botFit.segs, botLv, sharedFs);
        }

        if (liveFull) {
          const liveFit = fitInPillText(liveFull, liveComp, slotW, isExt ? 12.5 : 14.5, 10);
          const pi = U.anchor.querySelector('[data-test-id="prompt-input"]');
          if ((pi?.textContent || '').trim()) U.anchor.dataset.gchPillTyping = '1';
          else delete U.anchor.dataset.gchPillTyping;
          U.anchor.dataset.gchPillCap = '1';
          ui.cap.textContent = liveFit.text;
          ui.cap.style.fontSize = `${liveFit.fs}px`;
        }
      }
      if (!liveFull && U.anchor.dataset.gchPillCap === '1') {
        delete U.anchor.dataset.gchPillCap;
        delete U.anchor.dataset.gchPillTyping;
        ui.cap.textContent = '';
      }
    }

    ui.top.el.setAttribute('aria-label', topFullSegs.map((s) => s.text).join(' · '));
    ui.bot.el.setAttribute('aria-label', botSegs.map((s) => s.text).join(' · '));
  }

  async function refreshUsage(force = false) {
    if (!isUsageBarOn() || !U.ui || (!force && document.hidden)) return U.data;
    const data = await fetchUsageData(Boolean(force));
    renderUsage();
    return data;
  }

  function getLastModelResponse() {
    const sc = getScroller();
    const resps = sc ? sc.querySelectorAll(MODEL_RESP_SEL) : [];
    return resps.length ? resps[resps.length - 1] : null;
  }

  function countResponseChars(respEl) {
    const md = respEl?.querySelector('[data-model-response-turn-id]') || respEl;
    if (!md) return 0;
    let len = (md.textContent || '').trim().length;
    for (const node of md.querySelectorAll(USAGE_CHAR_SKIP_SEL)) {
      if (node.parentElement?.closest(USAGE_CHAR_SKIP_SEL)) continue;
      len -= (node.textContent || '').length;
    }
    return Math.max(0, len);
  }

  function countUsageChars(g) {
    const resp = getLastModelResponse();
    if (!resp) return 0;
    const c = countResponseChars(resp);
    if (g && resp === g.prevResp) {
      if (!g.changed && c === g.prevLen && !isRespBusy(resp)) return 0;
      g.changed = true;
    }
    return c;
  }

  function writeGenWal(meta) {
    if (!meta?.chatId) return;
    try { sessionStorage.setItem(GEN_WAL_KEY, JSON.stringify(meta)); } catch {}
  }

  function readGenWal() {
    try {
      const raw = sessionStorage.getItem(GEN_WAL_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !obj.chatId || (Date.now() - (obj.at || 0)) > 120_000) {
        sessionStorage.removeItem(GEN_WAL_KEY);
        return null;
      }
      return obj;
    } catch { return null; }
  }

  function clearGenWal() {
    try { sessionStorage.removeItem(GEN_WAL_KEY); } catch {}
  }

  function loadGenStarts() {
    GEN.activeStarts.clear();
    GEN.bgWorking.clear();
    const now = Date.now();
    try {
      const raw = sessionStorage.getItem(GEN_STARTS_KEY);
      const obj = raw ? JSON.parse(raw) : null;
      if (obj && typeof obj === 'object') {
        for (const [cid, entry] of Object.entries(obj)) {
          if (cid && entry?.start && (now - entry.start) < BG_WORK_TTL_MS) GEN.activeStarts.set(cid, entry);
        }
      }
    } catch {}
    try {
      const rawBg = sessionStorage.getItem(GEN_BG_WORK_KEY);
      const objBg = rawBg ? JSON.parse(rawBg) : null;
      if (objBg && typeof objBg === 'object') {
        for (const [cid, entry] of Object.entries(objBg)) {
          if (cid && entry?.startedAt && (now - entry.startedAt) < BG_WORK_TTL_MS) GEN.bgWorking.set(cid, entry);
        }
      }
    } catch {}
  }

  function saveGenStarts() {
    try {
      const now = Date.now();
      const out = {};
      for (const [cid, entry] of GEN.activeStarts.entries()) {
        if (entry?.start && (now - entry.start) < BG_WORK_TTL_MS) out[cid] = entry;
      }
      sessionStorage.setItem(GEN_STARTS_KEY, JSON.stringify(out));
    } catch {}
  }

  function saveBgWorking() {
    try {
      const now = Date.now();
      const out = {};
      for (const [cid, entry] of GEN.bgWorking.entries()) {
        if (entry?.startedAt && (now - entry.startedAt) < BG_WORK_TTL_MS) out[cid] = entry;
      }
      sessionStorage.setItem(GEN_BG_WORK_KEY, JSON.stringify(out));
    } catch {}
  }

  function captureLiveChatMeta(cid) {
    if (!cid) return {};
    const lastT = getLastDomTurnEl();
    const owner = lastT ? getTurnOwnerChatId(lastT) : null;
    if (!lastT || (owner && owner !== cid)) return {};
    const rawQ = normText(extractPromptFull(lastT));
    return {
      promptKey: rawQ.length >= 2 && !isPromptPlaceholder(rawQ) ? rawQ.slice(0, 36) : '',
      turnId: lastT.id || '',
      baseRespChars: countResponseChars(lastT.querySelector(MODEL_RESP_SEL)),
    };
  }

  function snapshotActiveChatStart(cid) {
    if (!cid) return;
    const entry = GEN.activeStarts.get(cid);
    if (!entry) return;
    const meta = captureLiveChatMeta(cid);
    if (meta.promptKey) entry.promptKey = meta.promptKey;
    if (meta.turnId) entry.turnId = meta.turnId;
    if (meta.baseRespChars > (entry.baseRespChars || 0)) entry.baseRespChars = meta.baseRespChars;
  }

  function markBgWorking(cid, startedAt = Date.now()) {
    if (!cid) return;
    const prev = GEN.bgWorking.get(cid);
    const saved = GEN.activeStarts.get(cid);
    const row = document.querySelector(`[data-test-id="side-nav"] a[data-conversation-id="c_${cid}"]`)?.closest('[data-test-id="conversation"], .gch-nav-row');
    const hadUnread = row ? isNavRowUnread(row, true) : false;
    const rState = row ? inspectNavRowReactState(row) : null;
    const live = captureLiveChatMeta(cid);
    const recentForCid = GEN.lastUserSendChatId === cid && (Date.now() - GEN.lastUserSendAt) < 15_000;
    const stalePrevTurn = Boolean(recentForCid && GEN.lastUserSendPrevTurnId && live.turnId === GEN.lastUserSendPrevTurnId);
    const promptKey = (stalePrevTurn ? GEN.lastUserSendPrompt : (live.promptKey || GEN.lastUserSendPrompt)) || saved?.promptKey || prev?.promptKey || '';
    const turnId = stalePrevTurn ? '' : (live.turnId || saved?.turnId || prev?.turnId || '');
    const prevTurnId = (recentForCid && GEN.lastUserSendPrevTurnId)
      || prev?.prevTurnId
      || (stalePrevTurn ? live.turnId : '')
      || VAULT.metaMap.get(cid)?.last?.id
      || '';
    const bgPath = (getChatId() === cid && location.pathname.includes(cid))
      ? location.pathname
      : (prev?.path || `${getAppPrefixPath()}${cid}`);
    GEN.bgWorking.set(cid, {
      startedAt: prev?.startedAt || saved?.start || startedAt,
      path: bgPath,
      sawSpinner: Boolean(prev?.sawSpinner),
      sawFiberBusy: Boolean(prev?.sawFiberBusy || rState?.busy),
      hadUnread,
      hadFiberUnread: Boolean(prev?.hadFiberUnread || rState?.unread),
      fiberStamp: prev?.fiberStamp || rState?.stamp || '',
      promptKey,
      turnId,
      prevTurnId,
      baseRespChars: 0,
      lastProbeAt: prev?.lastProbeAt || 0,
      lastTailLen: prev?.lastTailLen || 0,
      settledHits: 0,
    });
    saveBgWorking();
  }

  function clearBgWorking(cid) {
    if (!cid || !GEN.bgWorking.has(cid)) return;
    GEN.bgWorking.delete(cid);
    saveBgWorking();
  }

  function recordClaimedStreamStart(cid, startedAt) {
    if (!startedAt) return;
    const now = Date.now();
    GEN.recentStreamStarts.push({ cid: cid || '', startedAt, at: now });
    while (GEN.recentStreamStarts.length > 16 || (GEN.recentStreamStarts.length && (now - GEN.recentStreamStarts[0].at) > 90_000)) {
      GEN.recentStreamStarts.shift();
    }
  }

  function completeBgWorking(cid, via = 'bg', notifySound = true) {
    if (!cid || !GEN.bgWorking.has(cid)) return false;
    const bg = GEN.bgWorking.get(cid);
    if (bg?.startedAt) recordClaimedStreamStart(cid, bg.startedAt);
    const sec = bg?.startedAt ? Math.max(1, Math.round((Date.now() - bg.startedAt) / 1000)) : 0;
    const entryTag = `${cid.slice(0, 6)}:${via}${sec ? `(${sec}s)` : ''}`;
    GEN.bgLastProbe = entryTag;
    GEN.bgDoneLog.push(entryTag);
    if (GEN.bgDoneLog.length > 4) GEN.bgDoneLog.shift();
    clearBgWorking(cid);
    clearChatGenStart(cid);
    syncWorkingNavRows();
    if (notifySound && cid !== getChatId() && CFG.sndDone > 0 && !MM.batchIndexJob) {
      playSound('done', CFG.sndDone);
    }
    return true;
  }

  function extractChatIdFromPayload(body, url = '') {
    const matchCid = (s) => {
      const mJson = s.match(/"(?:conversation|chat|thread)Id"\s*:\s*"(?:c_)?([a-zA-Z0-9_-]{8,32})"/i);
      if (mJson) return mJson[1];
      const mHex = s.match(/(?:^|["'\[,=%/\s])c_([a-f0-9]{10,24})(?=["'\]&,%/\s]|$)/i);
      if (mHex) return mHex[1];
      const mTok = s.match(/(?:^|["'\[,=%/])c_([a-zA-Z0-9]{12,24})(?=["'\]&,%/]|$)/);
      return mTok && /\d/.test(mTok[1]) ? mTok[1] : '';
    };
    const checkStr = (s) => {
      if (typeof s !== 'string' || !s.length) return '';
      const hit = matchCid(s);
      if (hit) return hit;
      const dec = s.includes('%') ? (() => { try { return decodeURIComponent(s); } catch { return ''; } })() : '';
      return dec ? matchCid(dec) : '';
    };
    if (typeof body === 'string') {
      const hit = checkStr(body);
      if (hit) return hit;
    } else if (body instanceof URLSearchParams) {
      const hit = checkStr(body.toString());
      if (hit) return hit;
    } else if (typeof FormData !== 'undefined' && body instanceof FormData) {
      for (const [, val] of body.entries()) {
        if (typeof val === 'string') {
          const hit = checkStr(val);
          if (hit) return hit;
        }
      }
    } else if (body && (body instanceof ArrayBuffer || ArrayBuffer.isView(body))) {
      try {
        const u8 = body instanceof ArrayBuffer ? new Uint8Array(body, 0, Math.min(8192, body.byteLength)) : new Uint8Array(body.buffer, body.byteOffset, Math.min(8192, body.byteLength));
        const hit = checkStr(new TextDecoder().decode(u8));
        if (hit) return hit;
      } catch {}
    }
    return checkStr(url) || getChatId(url) || '';
  }

  function isGenStreamUrl(rawUrl, allowGenericPost = false) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    let u;
    try { u = new URL(rawUrl, document.baseURI || location.href); } catch { return false; }
    const host = u.hostname.toLowerCase();
    const path = u.pathname;
    const isSameOrigin = u.origin === location.origin;
    const isAllowedOrigin = isSameOrigin || /(?:^|\.)(?:google|googleapis)\.com$/i.test(host);
    if (!isAllowedOrigin) return false;
    if (/\/usage(\b|[/?#])|\/log(?:s|event)?\b|jserror|telemetry|cspreport|play\.google|download|export|favicon|fonts\.|lh3\.google|googleusercontent\.com|gstatic\.com|\.(?:js|css|png|jpg|webp|svg|woff2?)$/i.test(path)) {
      if (!/executeGraphqlStream|StreamGenerate/i.test(path)) return false;
    }
    if (/executeGraphqlStream|StreamGenerate|BardFrontendService|graphql|assistant|batchexecute|generate|rpc|mutate|\/_\/|\/api\/|stream/i.test(path)) return true;
    return Boolean(allowGenericPost && isSameOrigin);
  }

  function recordBgStreamLog(tag, cid, elapsedMs, bytes, ok, statusTag = '') {
    const shortUrl = String(tag || '').slice(-18);
    const st = statusTag || (ok ? 'ok' : 'er');
    GEN.bgStreamLog.push(`${shortUrl}:${(cid || '?').slice(0, 6)}:${Math.round(elapsedMs / 1000)}s:${bytes}b:${st}`);
    if (GEN.bgStreamLog.length > 6) GEN.bgStreamLog.shift();
  }

  function pickBgIdForPerfStream(urlName, durationMs, entryStartEpoch, { curCid, bgEntries, fgStarts = [], claimedStarts = [], fgIdle = true } = {}) {
    if (!bgEntries?.length || durationMs < 2000) return '';
    if (!/executeGraphqlStream|StreamGenerate|BardFrontendService/i.test(urlName || '')) return '';
    let bestId = '';
    let bestDelta = Infinity;
    let secondDelta = Infinity;
    const cands = [];
    for (const [id, bg] of bgEntries) {
      if (id === curCid || !bg?.startedAt) continue;
      if (entryStartEpoch < bg.startedAt - 4000) continue;
      cands.push([id, bg]);
      const delta = Math.abs(entryStartEpoch - bg.startedAt);
      if (delta < bestDelta) {
        secondDelta = bestDelta;
        bestDelta = delta;
        bestId = id;
      } else if (delta < secondDelta) {
        secondDelta = delta;
      }
    }
    if (!bestId) return '';
    for (const fgTs of fgStarts) {
      if (!fgTs) continue;
      const fgDelta = Math.abs(entryStartEpoch - fgTs);
      if (fgDelta <= bestDelta + 1500) return '';
    }
    for (const cl of claimedStarts) {
      const clTs = typeof cl === 'number' ? cl : cl?.startedAt;
      if (!clTs) continue;
      const clDelta = Math.abs(entryStartEpoch - clTs);
      if (clDelta <= Math.max(4000, bestDelta + 2500)) return '';
    }
    if (cands.length > 1) {
      if (bestDelta > 12_000 || (secondDelta - bestDelta) < 3500) return '';
      return bestId;
    }
    if (bestDelta <= 25_000 || (fgIdle && entryStartEpoch >= cands[0][1].startedAt - 4000)) {
      return bestId;
    }
    return '';
  }

  function completeBgFromPerfStream(urlName, durationMs, startTimeMs) {
    if (!GEN.bgWorking.size || durationMs < 2000) return false;
    const curCid = getChatId() || '';
    const now = Date.now();
    const entryStartEpoch = Math.round((performance.timeOrigin || 0) + (startTimeMs || 0));
    const fgStarts = [];
    if (U.gen?.start && (!U.gen.chatId || U.gen.chatId === curCid)) fgStarts.push(U.gen.start);
    if (GEN.recentDone?.start && GEN.recentDone.chatId === curCid && (now - GEN.recentDone.at) < 30_000) fgStarts.push(GEN.recentDone.start);
    if (GEN.lastUserSendAt && GEN.lastUserSendChatId === (curCid || '__new__') && (now - GEN.lastUserSendAt) < 120_000) fgStarts.push(GEN.lastUserSendAt);
    const claimedStarts = GEN.recentStreamStarts.filter((x) => x && (now - x.at) < 60_000);
    const hitId = pickBgIdForPerfStream(urlName, durationMs, entryStartEpoch, {
      curCid,
      bgEntries: Array.from(GEN.bgWorking.entries()),
      fgStarts,
      claimedStarts,
      fgIdle: GenFlow.isIdle(),
    });
    if (!hitId) return false;
    const bg = GEN.bgWorking.get(hitId);
    if (!bg) return false;
    bg.streamEndedAt = now;
    bg.lastProbeAt = 0;
    probeBackgroundWorkingChats();
    return true;
  }

  function installBgStreamMonitor() {
    if (GEN.bgMonitorInstalled) return;
    GEN.bgMonitorInstalled = true;
    const pw = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    let seq = 0;

    const shortPath = (u) => {
      try {
        const parsed = new URL(u, document.baseURI || location.href);
        const seg = parsed.pathname.split('/').filter(Boolean).pop() || parsed.pathname;
        return parsed.origin === location.origin ? seg : `${parsed.hostname.split('.')[0]}/${seg}`;
      } catch { return u; }
    };

    const pruneActiveStreams = () => {
      const now = Date.now();
      for (const [cid, set] of GEN.activeStreams.entries()) {
        for (const r of Array.from(set)) {
          if ((now - (r.startedAt || 0)) >= BG_WORK_TTL_MS) set.delete(r);
        }
        if (!set.size) GEN.activeStreams.delete(cid);
      }
    };

    const trackStart = (cid) => {
      if (!cid) return null;
      pruneActiveStreams();
      const ref = { cid, tok: ++seq, startedAt: Date.now() };
      let set = GEN.activeStreams.get(cid);
      if (!set) { set = new Set(); GEN.activeStreams.set(cid, set); }
      set.add(ref);
      return ref;
    };

    const rebindStreamCid = (ref, nextCid) => {
      if (!ref || !nextCid || ref.cid === nextCid) return;
      const prevSet = GEN.activeStreams.get(ref.cid);
      if (prevSet) {
        prevSet.delete(ref);
        if (!prevSet.size) GEN.activeStreams.delete(ref.cid);
      }
      ref.cid = nextCid;
      let dst = GEN.activeStreams.get(nextCid);
      if (!dst) { dst = new Set(); GEN.activeStreams.set(nextCid, dst); }
      dst.add(ref);
    };

    const trackEnd = (ref, urlTag, reqStart, payloadBytes, via, ok, canCompleteBg = true, statusTag = '') => {
      const cid = ref?.cid || '';
      if (cid && ref) {
        const set = GEN.activeStreams.get(cid);
        if (set) {
          set.delete(ref);
          if (!set.size) GEN.activeStreams.delete(cid);
        }
      }
      const elapsed = Date.now() - reqStart;
      if (elapsed >= 1500) recordBgStreamLog(urlTag, cid, elapsed, payloadBytes, ok, statusTag);
      const curCid = getChatId() || '';
      if (!cid || !ok || elapsed < 1800 || payloadBytes < 64) return;
      if (canCompleteBg || cid === curCid) recordClaimedStreamStart(cid, reqStart);
      if (canCompleteBg && cid !== curCid && GEN.bgWorking.has(cid)) {
        completeBgWorking(cid, via, true);
      } else if ((cid === curCid || cid === '__new__') && GenFlow.isActive()) {
        queueMicrotask(checkGenerationState);
        setTimeout(checkGenerationState, 500);
      }
    };

    try {
      if (typeof PerformanceObserver === 'function') {
        const resObs = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if ((e.initiatorType === 'fetch' || e.initiatorType === 'xmlhttprequest') && e.duration >= 2000) {
              const tag = shortPath(e.name).slice(-22);
              GEN.bgPerfLog.push(`${e.initiatorType === 'fetch' ? 'f' : 'x'}:${tag}:${Math.round(e.duration / 1000)}s:${e.transferSize || 0}b`);
              if (GEN.bgPerfLog.length > 5) GEN.bgPerfLog.shift();
              completeBgFromPerfStream(e.name, e.duration, e.startTime);
            }
          }
        });
        resObs.observe({ type: 'resource', buffered: false });
      }
    } catch {}

    const patchXhrCtor = (XHR) => {
      if (!XHR?.prototype?.open || !XHR?.prototype?.send || XHR.prototype.__gchPatched) return;
      XHR.prototype.__gchPatched = true;
      const origOpen = XHR.prototype.open;
      const origSend = XHR.prototype.send;
      XHR.prototype.open = function (method, url) {
        this.__gchM = String(method || '').toUpperCase();
        this.__gchU = typeof url === 'string' ? url : String(url || '');
        return origOpen.apply(this, arguments);
      };
      XHR.prototype.send = function (body) {
        try {
          const recentSendNow = (Date.now() - GEN.lastUserSendAt) < 15_000;
          const isExplicitStream = /executeGraphqlStream|StreamGenerate|BardFrontendService/i.test(this.__gchU || '');
          const methodOk = this.__gchM === 'POST' || isExplicitStream;
          if (methodOk && isGenStreamUrl(this.__gchU, recentSendNow || GenFlow.isActive())) {
            const bodyCid = extractChatIdFromPayload(body, this.__gchU);
            const curCid = getChatId() || '';
            const streamCid = bodyCid || curCid || (recentSendNow ? '__new__' : '');
            const isStreamLike = isExplicitStream
              || /graphql/i.test(this.__gchU || '')
              || GenFlow.isActive()
              || (streamCid && (GEN.activeStarts.has(streamCid) || GEN.bgWorking.has(streamCid)))
              || recentSendNow;
            if (streamCid && isStreamLike) {
              const reqStart = Date.now();
              const ref = isExplicitStream ? trackStart(streamCid) : { cid: streamCid, tok: 0, startedAt: reqStart };
              const uTag = shortPath(this.__gchU);
              const endRe = /"hasNext"\s*:\s*false\b|"(?:SETTLED|COMPLETE|COMPLETED|FINISHED|FINAL)"/i;
              let done = false;
              let lastStatus = 0;
              let maxBytes = 0;
              let sawEnd = false;
              let boundFromResp = Boolean(bodyCid);
              const sampleProgress = () => {
                if (done) return;
                try {
                  if (this.status) lastStatus = this.status;
                  if (!this.responseType || this.responseType === 'text') {
                    const rt = this.responseText || '';
                    if (rt.length > maxBytes) {
                      maxBytes = rt.length;
                      const tail = rt.length > 2048 ? rt.slice(-2048) : rt;
                      if (!boundFromResp) {
                        const rCid = extractChatIdFromPayload(tail);
                        if (rCid) { boundFromResp = true; rebindStreamCid(ref, rCid); }
                      }
                      if (!sawEnd && endRe.test(tail)) sawEnd = true;
                    }
                  } else if (this.response?.byteLength > maxBytes) {
                    maxBytes = this.response.byteLength;
                  } else if (this.response?.size > maxBytes) {
                    maxBytes = this.response.size;
                  }
                } catch {}
              };
              const finishXhr = () => {
                if (done) return;
                sampleProgress();
                done = true;
                const finalStatus = this.status || 0;
                const normalOk = finalStatus >= 200 && finalStatus < 300;
                const cleanAbortEnd = !normalOk && finalStatus === 0 && lastStatus >= 200 && lastStatus < 300 && sawEnd && maxBytes >= 64;
                const ok = normalOk || cleanAbortEnd;
                const sTag = normalOk ? 'ok' : cleanAbortEnd ? 'okAb' : `er${finalStatus}/${lastStatus}`;
                const logBytes = ok ? Math.max(maxBytes, isExplicitStream ? 1000 : 0) : maxBytes;
                trackEnd(ref, uTag, reqStart, logBytes, cleanAbortEnd ? 'xhrEnd' : 'xhrDone', ok, isExplicitStream, sTag);
                if (!ok && finalStatus === 0 && lastStatus >= 200 && lastStatus < 300 && isExplicitStream) {
                  const bg = ref.cid && ref.cid !== (getChatId() || '') ? GEN.bgWorking.get(ref.cid) : null;
                  if (bg && (Date.now() - reqStart) >= 2000) {
                    bg.streamEndedAt = Date.now();
                    bg.lastProbeAt = 0;
                    setTimeout(probeBackgroundWorkingChats, 450);
                  }
                }
              };
              this.addEventListener('progress', sampleProgress);
              this.addEventListener('loadend', finishXhr, { once: true });
              this.addEventListener('readystatechange', () => {
                if (this.readyState === 2 || this.readyState === 3) sampleProgress();
                else if (this.readyState === 4) finishXhr();
              });
            }
          }
        } catch {}
        return origSend.apply(this, arguments);
      };
    };

    try { patchXhrCtor(pw.XMLHttpRequest); } catch {}
    try { if (window.XMLHttpRequest && window.XMLHttpRequest !== pw.XMLHttpRequest) patchXhrCtor(window.XMLHttpRequest); } catch {}

    try {
      if (typeof pw.fetch === 'function') {
        const origFetch = pw.fetch;
        pw.fetch = function (input, init) {
          let reqUrl = '';
          let method = 'GET';
          let bodyVal = null;
          let reqObj = null;
          try {
            reqObj = (typeof input === 'object' && input && typeof input.url === 'string') ? input : null;
            reqUrl = typeof input === 'string' ? input : (reqObj?.url || '');
            method = String(init?.method || reqObj?.method || 'GET').toUpperCase();
            bodyVal = init?.body ?? null;
          } catch {}
          let bodyTextPromise = null;
          const recentSendNow = (Date.now() - GEN.lastUserSendAt) < 15_000;
          const isExplicitStream = /executeGraphqlStream|StreamGenerate|BardFrontendService/i.test(reqUrl);
          const urlOk = method === 'POST' && isGenStreamUrl(reqUrl, recentSendNow || GenFlow.isActive()) && (isExplicitStream || /graphql|batchexecute|stream/i.test(reqUrl));
          if (urlOk && !bodyVal && reqObj && typeof reqObj.clone === 'function') {
            try { bodyTextPromise = reqObj.clone().text().catch(() => ''); } catch {}
          }
          const p = origFetch.apply(this, arguments);
          try {
            if (urlOk) {
              const streamCid = extractChatIdFromPayload(bodyVal, reqUrl) || getChatId() || (recentSendNow ? '__new__' : '');
              const isStreamLike = isExplicitStream
                || GenFlow.isActive()
                || (streamCid && (GEN.activeStarts.has(streamCid) || GEN.bgWorking.has(streamCid)))
                || recentSendNow;
              if (streamCid && isStreamLike) {
                const reqStart = Date.now();
                const ref = isExplicitStream ? trackStart(streamCid) : { cid: streamCid, tok: 0, startedAt: reqStart };
                if (bodyTextPromise && ref) {
                  bodyTextPromise.then((txt) => {
                    const parsedCid = extractChatIdFromPayload(txt, reqUrl);
                    if (parsedCid) rebindStreamCid(ref, parsedCid);
                  }).catch(() => {});
                }
                const uTag = shortPath(reqUrl);
                let finished = false;
                const finishOnce = (bytes, ok, allowBg = isExplicitStream) => {
                  if (finished) return;
                  finished = true;
                  trackEnd(ref, uTag, reqStart, Math.max(bytes, isExplicitStream && ok ? 1000 : 0), 'fetchDone', ok, allowBg);
                };
                p.then((res) => {
                  if (!res?.ok || !res.body) { finishOnce(0, false, false); return; }
                  const ct = res.headers?.get?.('content-type') || '';
                  const isStreamCt = /event-stream|multipart|ndjson/i.test(ct);
                  let clone;
                  try { clone = res.clone(); } catch { finishOnce(1000, true, isExplicitStream || isStreamCt); return; }
                  const reader = clone.body?.getReader?.();
                  if (!reader) { finishOnce(0, false, false); return; }
                  let totalBytes = 0;
                  let chunks = 0;
                  const drain = () => reader.read().then(({ done, value }) => {
                    if (value?.byteLength) { totalBytes += value.byteLength; chunks++; }
                    if (done) {
                      const allowBg = isExplicitStream || isStreamCt;
                      finishOnce(totalBytes, true, allowBg);
                      return;
                    }
                    return drain();
                  }).catch(() => finishOnce(totalBytes, false, false));
                  drain();
                }).catch(() => finishOnce(0, false, false));
              }
            }
          } catch {}
          return p;
        };
      }
    } catch {}
  }

  function inspectSsrTurnState(html, { promptKey = '', turnId = '', prevTurnId = '' } = {}) {
    const rawHtml = html || '';
    const inspectHtmlDomFallback = () => {
      const statuses = [...rawHtml.matchAll(/data-turn-status="([^"]+)"/gi)].map((m) => m[1].toLowerCase());
      const respIds = [...rawHtml.matchAll(/data-model-response-turn-id="([^"]+)"/gi)].map((m) => m[1].replace(/^r_/, ''));
      if (!statuses.length && !respIds.length) return null;
      const lastSt = statuses.length ? statuses[statuses.length - 1] : '';
      const lastRid = respIds.length ? respIds[respIds.length - 1] : '';
      if (prevTurnId && lastRid && lastRid === prevTurnId && !(turnId && turnId !== prevTurnId && respIds.includes(turnId))) {
        return null;
      }
      const matchedNew = Boolean(
        (turnId && respIds.includes(turnId))
        || (prevTurnId && lastRid && lastRid !== prevTurnId)
        || (!prevTurnId && promptKey && promptKey.length >= 8 && rawHtml.includes(promptKey))
      );
      if (!matchedNew) return null;
      if (lastSt === 'settled' || lastSt === 'error') {
        return { state: 'settled', respLen: 40, settled: true, hasContent: true };
      }
      if (lastSt) return { state: 'active', respLen: 0, settled: false, hasContent: false };
      return null;
    };

    const { chunk, chunkScripts, streamChunks } = extractRelayChunks(rawHtml);
    const dsCount = (rawHtml.match(/data-turn-status=/gi) || []).length;
    if (!chunk) {
      const domHit = inspectHtmlDomFallback();
      return domHit || { state: 'noChunk', respLen: 0, settled: false, hasContent: false, meta: `c:${chunkScripts},r:0,ref:0,ds:${dsCount}` };
    }

    const needles = [];
    if (turnId) needles.push(turnId);
    if (promptKey && (turnId || promptKey.length >= 8 || !prevTurnId)) {
      needles.push(promptKey);
      if (promptKey.length > 14) needles.push(promptKey.slice(0, 14));
    }

    // Parse balanced JSON roots per Relay stream first so interleaved streams never corrupt each other
    const roots = [];
    const parseStreamText = (text) => {
      let pos = 0;
      while (pos < text.length) {
        while (pos < text.length && text[pos] !== '{' && text[pos] !== '[') pos++;
        if (pos >= text.length) break;
        const blk = extractBalancedJson(text, pos);
        if (!blk) { pos++; continue; }
        try { roots.push(JSON.parse(blk.text)); } catch {}
        pos = blk.end;
      }
    };
    if (streamChunks.size > 0) {
      for (const sc of streamChunks.values()) parseStreamText(sc);
    }
    if (!roots.length) parseStreamText(chunk);

    if (!needles.length) {
      const domHit = inspectHtmlDomFallback();
      if (domHit) return domHit;
      if (!prevTurnId || !roots.length) return { state: 'noKey', respLen: 0, settled: false, hasContent: false, meta: `c:${chunkScripts},r:${roots.length},ref:0,ds:${dsCount}` };
    }
    if (!roots.length) {
      const domHit = inspectHtmlDomFallback();
      return domHit || { state: 'noTurn', respLen: 0, settled: false, hasContent: false, meta: `c:${chunkScripts},r:0,ref:0,ds:${dsCount}` };
    }

    // Index normalized Relay records by id / __id so { __ref } links resolve response text
    const refMap = new Map();
    const indexRefs = (node, depth = 0) => {
      if (!node || typeof node !== 'object' || depth > 14) return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) indexRefs(node[i], depth + 1);
        return;
      }
      const rid = typeof node.__id === 'string' ? node.__id : (typeof node.id === 'string' ? node.id : '');
      if (rid && rid.length >= 4 && !refMap.has(rid)) refMap.set(rid, node);
      for (const v of Object.values(node)) {
        if (v && typeof v === 'object') indexRefs(v, depth + 1);
      }
    };
    for (const root of roots) indexRefs(root, 0);

    const activeStatusRe = /^(?:GENERATING|STREAMING|IN_PROGRESS|PENDING|THINKING|RUNNING|PARTIAL)$/i;
    const settledStatusRe = /^(?:SETTLED|COMPLETE|COMPLETED|FINISHED|FINAL)$/i;
    const statusKeyRe = /status|state|phase/i;
    const ignoreStatusKeyRe = /(?:upload|file|attach|tool|citation|image|thumb|icon|media|download|safety|policy|auth|subscription|account|quota|feature|experiment|sync|cache|network|connection|presence|sidebar)/i;
    const textKeyRe = /(?:text|content|markdown|answer|body|chunk|message|response)/i;
    const skipStrRe = /^(?:https?:|data:|\/|[a-zA-Z0-9_=-]{24,})$/;
    const skipPrevId = Boolean(prevTurnId && prevTurnId !== turnId);
    let bestTurn = null;
    let bestRank = -1;
    let bestScore = Infinity;
    let anyHit = false;
    const considerTurn = (cand, size) => {
      if (!cand || size > 260) return;
      const rank = cand.active ? 3 : (cand.respLen > 0 ? 2 : 1);
      if (rank > bestRank || (rank === bestRank && size <= bestScore)) {
        bestRank = rank;
        bestScore = size;
        bestTurn = { active: cand.active, settled: cand.settled, respLen: cand.respLen };
      }
    };

    const summarize = (node, depth = 0, followedRefs = null, inIgnoredSub = false) => {
      if (!node || depth > 14) return { hit: false, size: 1, active: false, settled: false, respLen: 0 };
      if (typeof node === 'string') {
        const hit = needles.length > 0 && needles.some((k) => node.includes(k));
        if (hit) anyHit = true;
        return { hit, size: 1, active: false, settled: false, respLen: 0 };
      }
      if (typeof node !== 'object') return { hit: false, size: 1, active: false, settled: false, respLen: 0 };

      let hit = false;
      let size = 1;
      let active = false;
      let settled = false;
      let respLen = 0;

      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const ch = summarize(node[i], depth + 1, followedRefs, inIgnoredSub);
          if (ch.hit) hit = true;
          size += ch.size;
          if (ch.active) active = true;
          if (ch.settled) settled = true;
          respLen += ch.respLen;
        }
      } else {
        if (typeof node.__ref === 'string' && refMap.has(node.__ref)) {
          const seenR = followedRefs || new Set();
          if (!seenR.has(node.__ref) && depth < 12) {
            seenR.add(node.__ref);
            const ch = summarize(refMap.get(node.__ref), depth + 1, seenR, inIgnoredSub);
            return { hit: ch.hit, size: 1 + ch.size, active: ch.active, settled: ch.settled, respLen: ch.respLen };
          }
        }
        if (skipPrevId) {
          const ownId = typeof node.turnId === 'string' ? node.turnId : (typeof node.id === 'string' ? node.id : (typeof node.__id === 'string' ? node.__id : ''));
          if (ownId && (ownId === prevTurnId || ownId === `r_${prevTurnId}`)) {
            return { hit: false, size: 1, active: false, settled: false, respLen: 0 };
          }
        }
        for (const [k, v] of Object.entries(node)) {
          const subIgnored = inIgnoredSub || ignoreStatusKeyRe.test(k);
          if (typeof v === 'string') {
            size += 1;
            if (needles.length > 0 && needles.some((nd) => v.includes(nd))) {
              hit = true;
              anyHit = true;
              continue;
            }
            if (!subIgnored && statusKeyRe.test(k)) {
              if (activeStatusRe.test(v)) active = true;
              else if (settledStatusRe.test(v)) settled = true;
            } else if (!skipStrRe.test(v) && ((textKeyRe.test(k) && v.trim().length >= 2) || (v.length >= 24 && /\s/.test(v)))) {
              respLen += v.length;
            }
          } else {
            const ch = summarize(v, depth + 1, followedRefs, subIgnored);
            if (ch.hit) hit = true;
            size += ch.size;
            if (ch.active) active = true;
            if (ch.settled) settled = true;
            respLen += ch.respLen;
          }
        }
        // Only treat an object as a turn container once it also holds response content or a turn status
        if (hit && (respLen > 0 || active || settled)) {
          considerTurn({ active, settled, respLen }, size);
        }
      }
      return { hit, size, active, settled, respLen };
    };

    if (needles.length > 0) {
      for (const root of roots) summarize(root, 0, null, false);
    } else if (prevTurnId) {
      const findTrailingAfterPrev = (node, depth = 0) => {
        if (!node || typeof node !== 'object' || depth > 12 || bestTurn) return;
        if (Array.isArray(node)) {
          let prevIdx = -1;
          for (let i = 0; i < node.length; i++) {
            try { if (JSON.stringify(node[i]).includes(prevTurnId)) prevIdx = i; } catch {}
          }
          if (prevIdx >= 0 && node.length > prevIdx + 1) {
            const tail = summarize(node[node.length - 1], depth + 1, null, false);
            if (tail.respLen > 0 || tail.active || tail.settled) {
              bestTurn = { active: tail.active, settled: tail.settled, respLen: tail.respLen };
              return;
            }
          }
          for (let i = 0; i < node.length; i++) findTrailingAfterPrev(node[i], depth + 1);
          return;
        }
        for (const v of Object.values(node)) findTrailingAfterPrev(v, depth + 1);
      };
      for (const root of roots) findTrailingAfterPrev(root, 0);
    }

    if (!bestTurn) {
      const domHit = inspectHtmlDomFallback();
      if (domHit) return domHit;
      return { state: anyHit ? 'wait' : 'noTurn', respLen: 0, settled: false, hasContent: false, meta: `c:${chunkScripts},r:${roots.length},ref:${refMap.size},ds:${dsCount}` };
    }
    if (bestTurn.active) return { state: 'active', respLen: bestTurn.respLen, settled: false, hasContent: bestTurn.respLen > 0 };
    return { state: bestTurn.settled ? 'settled' : 'open', respLen: bestTurn.respLen, settled: bestTurn.settled, hasContent: bestTurn.respLen >= 2 };
  }

  async function probeBackgroundWorkingChats() {
    if (GEN.bgProbeBusy || !GEN.bgWorking.size) return;
    const now = Date.now();
    const curId = getChatId() || '';
    let targetId = '';
    let targetBg = null;
    for (const [id, bg] of GEN.bgWorking.entries()) {
      if (id === curId || !bg?.startedAt) continue;
      const elapsedMs = now - bg.startedAt;
      const streams = GEN.activeStreams.get(id);
      const hasFreshStream = Boolean(streams && Array.from(streams).some((r) => (now - (r.startedAt || now)) < 15_000));
      if (hasFreshStream && elapsedMs < 15_000) continue;
      if (elapsedMs < 8_000 || (now - (bg.lastProbeAt || 0)) < BG_PROBE_GAP_MS) continue;
      if (!targetBg || (bg.lastProbeAt || 0) < (targetBg.lastProbeAt || 0)) {
        targetId = id;
        targetBg = bg;
      }
    }
    if (!targetId || !targetBg) return;

    GEN.bgProbeBusy = true;
    targetBg.lastProbeAt = now;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    try {
      const url = targetBg.path || `${getAppPrefixPath()}${targetId}`;
      const res = await fetch(url, { credentials: 'include', signal: ctrl.signal });
      if (!res.ok || !GEN.bgWorking.has(targetId)) return;
      const html = await res.text();
      if (!GEN.bgWorking.has(targetId)) return;
      if (!html.includes(targetId) && !(targetBg.turnId && html.includes(targetBg.turnId))) {
        GEN.bgLastProbe = `${targetId.slice(0, 6)}:noId`;
        return;
      }

      const st = inspectSsrTurnState(html, { promptKey: targetBg.promptKey, turnId: targetBg.turnId, prevTurnId: targetBg.prevTurnId });
      if (st.state === 'noChunk' || st.state === 'noKey' || st.state === 'noTurn' || st.state === 'wait') {
        targetBg.settledHits = 0;
        GEN.bgLastProbe = `${targetId.slice(0, 6)}:${st.state}${st.meta ? `(${st.meta})` : ''}`;
        return;
      }
      if (st.state === 'active') {
        targetBg.settledHits = 0;
        targetBg.lastTailLen = st.respLen;
        GEN.bgLastProbe = `${targetId.slice(0, 6)}:active(${st.respLen})`;
        return;
      }

      const prevLen = targetBg.lastTailLen || 0;
      targetBg.lastTailLen = st.respLen;
      const grewNow = prevLen > 0 && st.respLen > prevLen + 8;
      if (grewNow) {
        targetBg.settledHits = 0;
        GEN.bgLastProbe = `${targetId.slice(0, 6)}:grow(${st.respLen})`;
        return;
      }

      const elapsedMs = now - targetBg.startedAt;
      const hasRealResp = st.hasContent && st.respLen >= 2;
      const unchangedTwice = prevLen > 0 && st.respLen >= 16 && Math.abs(st.respLen - prevLen) <= 4;
      const settledNormalized = st.settled && elapsedMs >= 10_000;
      const streamVerifiedSettled = Boolean(st.settled && elapsedMs >= 8_000 && targetBg.streamEndedAt && (now - targetBg.streamEndedAt) < 45_000);
      if ((st.settled && hasRealResp) || settledNormalized || streamVerifiedSettled || unchangedTwice) {
        targetBg.settledHits = (targetBg.settledHits || 0) + 1;
        GEN.bgLastProbe = `${targetId.slice(0, 6)}:${st.settled ? 'settled' : 'stable'}#${targetBg.settledHits}(${st.respLen})`;
        const fastSettled = st.settled && st.respLen >= 16 && elapsedMs >= 10_000;
        if (fastSettled || streamVerifiedSettled || (st.settled && hasRealResp && unchangedTwice) || targetBg.settledHits >= 2) {
          completeBgWorking(targetId, streamVerifiedSettled ? 'xhrSsrDone' : 'ssrDone', true);
        }
      } else {
        targetBg.settledHits = 0;
        GEN.bgLastProbe = `${targetId.slice(0, 6)}:${st.state}(${st.respLen})`;
      }
    } catch {
      GEN.bgLastProbe = `${targetId.slice(0, 6)}:err`;
    } finally {
      clearTimeout(timer);
      GEN.bgProbeBusy = false;
    }
  }

  function recordChatGenStart(cid, force = false, promptText = '') {
    const key = cid || '__new__';
    if (force) {
      if (cid) {
        if (VAULT.pausedSaveChatId === cid) VAULT.pausedSaveChatId = '';
        VAULT.deletedChats.delete(cid);
      }
      GEN.lastUserSendAt = Date.now();
      GEN.lastUserSendChatId = key;
      const rawP = normText(promptText || document.querySelector('[data-chat-composer-dock] [data-test-id="prompt-input"]')?.textContent || '');
      GEN.lastUserSendPrompt = rawP.length >= 2 ? rawP.slice(0, 36) : '';
      GEN.lastUserSendPrevTurnId = getLastDomTurnEl()?.id || '';
      snapshotPendingUserFilesOnSend(cid, GEN.lastUserSendPrevTurnId);
      GEN.suppressSoundUntil = 0;
      if (CFG.sndStart > 0 || CFG.sndDone > 0) getAudioCtx();
    }
    const prev = GEN.activeStarts.get(key);
    if (!force && prev && (Date.now() - prev.start) < BG_WORK_TTL_MS) return;
    GEN.activeStarts.set(key, {
      start: Date.now(),
      model: detectActiveModel(true),
      basePct: U.view?.session?.pct ?? null,
      promptKey: GEN.lastUserSendPrompt || '',
    });
    saveGenStarts();
  }

  function clearChatGenStart(cid) {
    if (!cid || !GEN.activeStarts.has(cid)) return;
    GEN.activeStarts.delete(cid);
    saveGenStarts();
  }

  function attachGenStatsToLastTurn(sec, chars, model = '') {
    const cid = getChatId();
    if (!cid || !(sec > 0 || chars > 0 || model)) return;
    const scroller = getScroller();
    const turns = scroller ? scroller.querySelectorAll(TURN_SEL) : [];
    const lastTurnEl = turns.length ? turns[turns.length - 1] : null;
    const lastTurnId = lastTurnEl ? lastTurnEl.id : '';
    const qFull = lastTurnEl ? extractPromptFull(lastTurnEl) : '';
    const qHash = qFull ? fnv64Str(normText(qFull)) : '';
    GEN.lastMeta = { chatId: cid, turnId: lastTurnId, qHash, sec, chars, model, at: Date.now() };
    writeGenWal(GEN.lastMeta);
    if (lastTurnEl) {
      const memo = MM.turnMemo.get(lastTurnEl);
      if (memo?.data) {
        if (sec > 0) memo.data.genSec = sec;
        if (chars > 0) memo.data.genChars = chars;
        if (model) memo.data.genModel = model;
      }
    }
    const rec = VAULT.chatMem.get(cid);
    if (rec?.turns && (lastTurnId || qHash)) {
      let tr = lastTurnId ? rec.turns.find((x) => x.id === lastTurnId && !x.missing) : null;
      if (!tr && qHash) {
        for (let k = rec.turns.length - 1; k >= 0; k--) {
          const cand = rec.turns[k];
          if (!cand.missing && ensureTurnHashes(cand)._qh === qHash) { tr = cand; break; }
        }
      }
      if (tr) {
        if (sec > 0) tr.genSec = sec;
        if (chars > 0) tr.genChars = chars;
        if (model) tr.genModel = model;
        const liveIt = MM.itemsById.get(lastTurnId) || MM.itemsById.get(tr.id);
        if (liveIt) {
          if (sec > 0) liveIt.genSec = sec;
          if (chars > 0) liveIt.genChars = chars;
          if (model) liveIt.genModel = model;
        }
        VAULT.lastSavedChatSig = '';
        queueVaultSave(rec, false, true);
      }
    }
  }

  function flushPendingGenOnPageHide() {
    if (U.mode === 'live' && U.gen && !GEN.userStopped) {
      const g = U.gen;
      const sec = Math.max(1, Math.round((Date.now() - g.start) / 1000));
      const chars = countUsageChars(g) || g.chars || 0;
      if (respHasRealContent(getLastModelResponse(), chars)) {
        attachGenStatsToLastTurn(sec, chars, g.model || detectActiveModel(true));
      }
    } else if (GEN.lastMeta) {
      writeGenWal(GEN.lastMeta);
    }
    flushVaultNow();
  }

  function startUsageLive(fromUserSend = false) {
    clearTimeout(U.doneTimer);
    GEN.lastMeta = null;
    clearGenWal();
    const cid = getChatId() || '';
    const saved = (cid && GEN.activeStarts.get(cid)) || (!cid && GEN.activeStarts.get('__new__')) || null;
    const validSaved = (!fromUserSend && saved && (Date.now() - saved.start) < BG_WORK_TTL_MS) ? saved : null;
    const curTurnId = getLastDomTurnEl()?.id || '';
    const resumeRecent = !fromUserSend && !validSaved && GEN.recentDone
      && GEN.recentDone.chatId === cid
      && (!curTurnId || !GEN.recentDone.turnId || GEN.recentDone.turnId === curTurnId)
      && (Date.now() - GEN.recentDone.at) < 12_000
      ? GEN.recentDone : null;
    const freshStart = fromUserSend && GEN.lastUserSendChatId === (cid || '__new__') && (Date.now() - GEN.lastUserSendAt) < 12_000
      ? GEN.lastUserSendAt : Date.now();
    const start = validSaved ? validSaved.start : (resumeRecent ? resumeRecent.start : freshStart);
    const model = validSaved?.model || resumeRecent?.model || detectActiveModel(true);
    const basePct = validSaved?.basePct ?? resumeRecent?.basePct ?? U.view?.session?.pct ?? null;
    if (cid) {
      const liveMeta = captureLiveChatMeta(cid);
      const stalePrev = Boolean(GEN.lastUserSendPrevTurnId && liveMeta.turnId === GEN.lastUserSendPrevTurnId);
      const mergedMeta = stalePrev
        ? { promptKey: GEN.lastUserSendPrompt || saved?.promptKey || '', turnId: '' }
        : { ...liveMeta, promptKey: liveMeta.promptKey || GEN.lastUserSendPrompt || saved?.promptKey || '' };
      GEN.activeStarts.set(cid, { start, model, basePct, ...mergedMeta });
      saveGenStarts();
    }
    const lastResp = getLastModelResponse();
    const alreadyBusy = isRespBusy(lastResp);
    const prevLen = lastResp && !alreadyBusy ? countResponseChars(lastResp) : 0;
    U.mode = 'live';
    U.lastCharAt = 0;
    U.gen = {
      chatId: cid,
      fromUserSend: Boolean(fromUserSend),
      start, end: 0, sec: 0, chars: 0, model,
      basePct,
      syncing: false, delta: null,
      prevResp: alreadyBusy || prevLen === 0 ? null : lastResp,
      prevLen,
      changed: Boolean(alreadyBusy || (fromUserSend && prevLen === 0)),
    };
    if (isUsageBarOn() && U.ui) renderUsage();
  }

  function tickUsageLive() {
    if (U.mode !== 'live' || !U.gen) return;
    if (isUsageBarOn() && U.ui) renderUsage();
    const now = Date.now();
    if (now - U.lastCharAt < 2500 || U.charIdleId) return;
    U.lastCharAt = now;
    const measure = () => {
      U.charIdleId = 0;
      if (U.mode !== 'live' || !U.gen) return;
      snapshotActiveChatStart(U.gen.chatId || getChatId());
      const c = countUsageChars(U.gen);
      if (c > 0) U.gen.chars = c;
      if (isUsageBarOn() && U.ui) renderUsage();
    };
    if (typeof requestIdleCallback === 'function') U.charIdleId = requestIdleCallback(measure);
    else measure();
  }

  function respHasRealContent(respEl, chars) {
    if (chars > 0) return true;
    if (!respEl) return false;
    if (respEl.querySelector(`${CODE_BLOCK_SEL}, [data-test-id="generated-file-chip"], video`)) return true;
    for (const img of respEl.querySelectorAll('img')) {
      if (img.getAttribute('aria-hidden') === 'true' || img.closest(MEDIA_EXCLUDE_SEL)) continue;
      const src = img.currentSrc || img.getAttribute('src') || '';
      if (src && !/favicon|gstatic\.com\/lamda|googleusercontent\.com\/ogw|avatar/i.test(src)) return true;
    }
    return false;
  }

  async function endUsageLive(wasStopped = false, settleOffsetMs = 0) {
    const g = U.gen;
    if (U.mode !== 'live' || !g) return;
    const rawEnd = (!wasStopped && GEN.finishingAt > g.start) ? GEN.finishingAt : Date.now();
    g.end = rawEnd;
    const rawMs = Math.max(1000, (g.end - g.start) - (wasStopped || GEN.finishingAt > g.start ? 0 : settleOffsetMs));
    GEN.finishingAt = 0;
    g.sec = Math.max(1, Math.round(rawMs / 1000));
    const endCid = g.chatId || getChatId() || '';
    if (!wasStopped && endCid) {
      GEN.recentDone = {
        chatId: endCid,
        turnId: getLastDomTurnEl()?.id || '',
        start: g.start,
        model: g.model,
        basePct: g.basePct,
        at: g.end,
      };
    }
    clearChatGenStart(endCid);
    const finalChars = countUsageChars(g);
    if (finalChars > 0) g.chars = finalChars;
    const lastResp = getLastModelResponse();
    const isStopNotice = Boolean(wasStopped && lastResp && g.chars <= 64 && /(вы остановили|you stopped|response stopped)/i.test(lastResp.textContent || ''));
    const hasOut = !isStopNotice && respHasRealContent(lastResp, g.chars);
    if (hasOut) {
      attachGenStatsToLastTurn(g.sec, g.chars, g.model || detectActiveModel(true));
    }

    if (wasStopped || !isUsageBarOn() || !U.ui) {
      U.mode = 'idle';
      U.gen = null;
      syncPillTypingState();
      if (isUsageBarOn() && U.ui) renderUsage();
      return;
    }
    g.syncing = true;
    U.mode = 'done';
    renderUsage();

    const alive = () => isUsageBarOn() && U.gen === g && U.mode === 'done';
    for (const wait of [1200, 2200, 3200]) {
      await sleepMs(wait);
      if (!alive()) return;
      await fetchUsageData(true);
      if (!alive()) return;
      const after = computeUsage(U.data)?.session?.pct;
      if (g.basePct != null && after != null && after > g.basePct + 0.04) {
        g.delta = after - g.basePct;
        break;
      }
    }

    g.syncing = false;
    renderUsage();
    clearTimeout(U.doneTimer);
    U.doneTimer = setTimeout(() => {
      if (U.gen === g && U.mode === 'done') {
        U.mode = 'idle';
        renderUsage();
      }
    }, USAGE_CFG.doneHoldMs);
  }

  function syncUsageWidth() {
    if (isUsageBarOn() && U.ui && (U.hoverEdge || U.mode !== 'idle')) renderUsage();
  }

  function syncPillTypingState(piEl = null) {
    if (!U.anchor?.isConnected) return;
    const pi = piEl || U.anchor.querySelector('[data-test-id="prompt-input"]');
    if (!pi) return;
    const hasTxt = Boolean((pi.textContent || '').trim());
    const wasTxt = U.anchor.dataset.gchPillTyping === '1';
    if (hasTxt !== wasTxt) {
      if (hasTxt) U.anchor.dataset.gchPillTyping = '1';
      else delete U.anchor.dataset.gchPillTyping;
    }
  }

  function clearPillLiveAttrs(el) {
    if (!el) return;
    delete el.dataset.gchPillLive;
    delete el.dataset.gchPillCap;
    delete el.dataset.gchHov;
  }

  function clearPillHostAttrs(el) {
    if (!el) return;
    delete el.dataset.gchPillHost;
    delete el.dataset.gchPillLive;
    delete el.dataset.gchPillCap;
    delete el.dataset.gchPillTyping;
    delete el.dataset.gchPillExt;
    delete el.dataset.gchHov;
  }

  function ensureUsageBar() {
    const show = isUsageBarOn();
    document.body?.classList.toggle('gch-usage-on', show);
    if (!show) {
      U.pillRO?.disconnect();
      U.pillRO = null;
      if (U.ui) {
        for (const n of [U.ui.fx, U.ui.stack, U.ui.cap, U.ui.top.el, U.ui.bot.el]) n.hidden = true;
      }
      clearPillHostAttrs(U.anchor);
      U.anchor = null;
      return;
    }

    const pi = document.querySelector('[data-chat-composer-dock] form [data-test-id="prompt-input"]');
    const host = pi?.closest('form')?.querySelector(':scope > div');
    if (!host) return;
    if (U.anchor && U.anchor !== host) {
      U.pillRO?.disconnect();
      U.pillRO = null;
      clearPillHostAttrs(U.anchor);
      U.insetsKey = '';
    }
    if (U.anchor !== host) {
      U.anchor = host;
      U.pillLastDim = '';
      if (host.dataset.gchPillLeave !== '1') {
        host.dataset.gchPillLeave = '1';
        host.addEventListener('pointerleave', () => {
          if (!U.hoverEdge) return;
          U.hoverEdge = '';
          delete host.dataset.gchHov;
          renderUsage();
        }, { passive: true });
      }
      if (typeof ResizeObserver === 'function') {
        U.pillRO?.disconnect();
        U.pillRO = new ResizeObserver(() => {
          if (U.pillRoRaf || !isUsageBarOn() || !U.ui || (!U.hoverEdge && U.mode === 'idle')) return;
          U.pillRoRaf = requestAnimationFrame(() => {
            U.pillRoRaf = 0;
            if (!U.anchor?.isConnected) return;
            const dim = `${U.anchor.offsetWidth}x${U.anchor.offsetHeight}`;
            if (dim === U.pillLastDim) return;
            U.pillLastDim = dim;
            if (U.hoverEdge || U.mode !== 'idle') renderUsage();
          });
        });
        U.pillRO.observe(host);
      }
    }
    host.dataset.gchPillHost = '1';

    const midCol = Array.from(host.children).find((c) => c.contains(pi));
    if (midCol && midCol.dataset.gchPillMid !== '1') midCol.dataset.gchPillMid = '1';

    const firstInit = !U.ui;
    if (firstInit) U.ui = buildUsageUI();
    for (const n of [U.ui.fx, U.ui.stack, U.ui.cap, U.ui.top.el, U.ui.bot.el]) n.hidden = false;

    if (U.ui.fx.parentElement !== host) host.insertBefore(U.ui.fx, host.firstChild);
    for (const n of [U.ui.stack, U.ui.cap, U.ui.top.el, U.ui.bot.el]) {
      if (n.parentElement !== host) host.appendChild(n);
    }

    if (firstInit || (!U.data && !U.inflight && (!U.error || Date.now() >= U.errRetryAt))) {
      renderUsage();
      refreshUsage(true);
    } else if (U.mode !== 'idle' || U.hoverEdge || !U.ui.top._sig) {
      renderUsage();
    }
  }

  function checkUsageResetStale() {
    if (!isUsageBarOn() || !U.ui || U.mode === 'live') return;
    const now = Date.now();
    const stale = [U.view?.session, U.view?.weekly].some(
      (p) => p?.resetAt && now > p.resetAt + 2000 && U.lastFetchAt < p.resetAt
    );
    if (stale) refreshUsage(true);
  }


  // --- 4. Text scales, resizable left sidebar & top-menu spoiler ---
  function applyTextScales(force = false) {
    const sig = `${CFG.scales.left}:${CFG.scales.chat}:${CFG.scales.map}:${Boolean(MM.scaleLabels.left)}`;
    if (!force && sig === MM.lastScaleSig) return;
    MM.lastScaleSig = sig;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--gch-fs-left', String(CFG.scales.left));
    rootStyle.setProperty('--gch-fs-chat', String(CFG.scales.chat));
    rootStyle.setProperty('--gch-fs-map', String(CFG.scales.map));
    document.body?.classList.toggle('gch-fs-left-on', CFG.scales.left !== 1);
    document.body?.classList.toggle('gch-fs-chat-on', CFG.scales.chat !== 1);

    for (const key of ['left', 'chat', 'map']) {
      const lbl = MM.scaleLabels[key];
      if (!lbl) continue;
      lbl.classList.toggle('gch-mod', CFG.scales[key] !== 1);
      lbl.title = `${lbl.dataset.baseTip} (${Math.round(CFG.scales[key] * 100)}%)`;
    }
  }

  function changeScale(key, delta) {
    CFG.scales[key] = delta === 0 ? 1 : clampScale(CFG.scales[key] + delta);
    const gmKey = key === 'left' ? 'fsLeft' : key === 'chat' ? 'fsChat' : 'fsMap';
    GM_setValue(gmKey, CFG.scales[key]);
    applyTextScales();
    if (key === 'map') {
      updateMinimapLayout();
      if (!HIST.mode) scheduleScrollIndicator();
    } else if (key === 'left') {
      updateLeftPanLayout(false);
      syncPennantStyle(0, true);
    }
  }

  function isSidenavCollapsed(sidenav = MM.boundSidenavEl) {
    if (!sidenav) return false;
    return sidenav.classList.contains('collapsed')
      || sidenav.querySelector('[data-test-id="side-nav"]')?.dataset.collapsed === 'true';
  }

  function updateTopSpoilerButton() {
    if (!MM.topSpoilerBtn) return;
    const path = MM.topSpoilerBtn.querySelector('path');
    if (path) path.setAttribute('d', CFG.navTopCompact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP);
    MM.topSpoilerBtn.title = CFG.navTopCompact ? t('tipTopExp') : t('tipTopCol');
    MM.topSpoilerBtn.setAttribute('aria-label', MM.topSpoilerBtn.title);
    MM.topSpoilerBtn.setAttribute('aria-expanded', CFG.navTopCompact ? 'false' : 'true');
  }

  function applyLeftSidebarLayout(force = false) {
    if (!document.body) return;
    const modsOn = hasLeftLayoutMods();
    const collapsed = isSidenavCollapsed();
    const sig = `${modsOn ? 1 : 0}:${CFG.savedLeftWidth}:${CFG.navTopCompact ? 1 : 0}:${collapsed ? 1 : 0}:${window.innerWidth}`;
    if (!force && sig === MM.lastLeftSig) return;
    MM.lastLeftSig = sig;

    document.body.classList.toggle('gch-left-mod', modsOn);
    if (!modsOn) {
      document.body.classList.remove('gch-left-w', 'gch-left-narrow');
      disableLeftPan();
      return;
    }

    const hasCustom = CFG.savedLeftWidth > 0;
    document.body.classList.toggle('gch-left-w', hasCustom);

    let effW = 288;
    if (hasCustom) {
      effW = Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), CFG.savedLeftWidth));
      document.documentElement.style.setProperty('--gch-left-w', `${effW}px`);
    } else if (MM.boundSidenavEl && !collapsed) {
      const w = MM.boundSidenavEl.getBoundingClientRect().width;
      if (w > 120) effW = w;
    }

    document.body.classList.toggle('gch-left-narrow', effW < NARROW_LEFT_THRESHOLD);
    document.body.classList.toggle('gch-top-compact', CFG.navTopCompact);
    updateTopSpoilerButton();
    syncPennantStyle(effW, true);
  }

  function ensureLeftSidebarControls(sidenav) {
    if (!sidenav) return;
    applyLeftSidebarLayout();
    if (!hasLeftLayoutMods()) return;
    if (sidenav.dataset.gchPosDone !== '1') {
      sidenav.dataset.gchPosDone = '1';
      if (getComputedStyle(sidenav).position === 'static') sidenav.style.position = 'relative';
    }

    if (!sidenav.querySelector('#gch-left-resizer')) {
      sidenav.appendChild(bindDragResizer({
        id: 'gch-left-resizer',
        canStart: () => hasLeftLayoutMods() && !isSidenavCollapsed(sidenav),
        getStartW: () => sidenav.getBoundingClientRect().width,
        onStart: () => document.body?.classList.add('gch-left-resizing', 'gch-left-w'),
        onMove: (startW, dx) => {
          const nextW = Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), Math.round(startW + dx)));
          CFG.savedLeftWidth = nextW;
          document.documentElement.style.setProperty('--gch-left-w', `${nextW}px`);
          document.body?.classList.toggle('gch-left-narrow', nextW < NARROW_LEFT_THRESHOLD);
          syncPennantStyle(nextW, false);
        },
        onEnd: () => {
          document.body?.classList.remove('gch-left-resizing');
          GM_setValue('leftWidth', CFG.savedLeftWidth);
          syncPennantStyle(CFG.savedLeftWidth, true);
          syncUsageWidth();
        },
        onReset: () => {
          CFG.savedLeftWidth = 0; GM_setValue('leftWidth', 0);
          applyLeftSidebarLayout(true); syncUsageWidth();
        },
      }));
    }

    const sideNav = sidenav.querySelector('[data-test-id="side-nav"]');
    const secNav = sideNav?.querySelector('a[href*="/library"]')?.closest('nav');
    if (secNav && secNav.dataset.gchTopNav !== '1') secNav.dataset.gchTopNav = '1';

    const newChatRow = sideNav?.querySelector('a[data-test-id="new-chat-button"]')?.parentElement;
    if (newChatRow && secNav && !newChatRow.querySelector('#gch-top-spoiler-btn')) {
      newChatRow.dataset.gchTopRow = '1';
      MM.topSpoilerBtn = document.createElement('button');
      MM.topSpoilerBtn.id = 'gch-top-spoiler-btn';
      MM.topSpoilerBtn.className = 'gch-left-spoiler-btn';
      MM.topSpoilerBtn.type = 'button';
      MM.topSpoilerBtn.appendChild(makeSvg(CFG.navTopCompact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP, 15, 2));
      MM.topSpoilerBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        CFG.navTopCompact = !CFG.navTopCompact;
        GM_setValue('navTopCompact', CFG.navTopCompact);
        applyLeftSidebarLayout(true);
      });
      newChatRow.appendChild(MM.topSpoilerBtn);
      updateTopSpoilerButton();
    }

    // Make only the bottom chat list under "Все" scroll while keeping top menu, Блокноты, and "Все" header fixed
    const nativeNav = sideNav?.querySelector(NAV_CONV_SEL)?.parentElement;
    const vp = nativeNav?.closest('[data-id$="-viewport"]');
    if (nativeNav && vp && vp.dataset.gchSnVp !== '1') {
      const chain = [];
      let cur = nativeNav;
      while (cur && cur !== vp) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      // chain from bottom: [nav, display:contents, flex-col, scrollInner, #_r_45_-content, section, minHeight0, gridWrap, col3, col1]
      if (cur === vp && chain.length >= 9) {
        vp.dataset.gchSnVp = '1';
        const sb = vp.nextElementSibling;
        if (sb && /-scrollbar$/.test(sb.getAttribute('data-id') || '')) sb.dataset.gchSnSbHide = '1';
        const colOuter = chain[chain.length - 1];
        const col3 = chain[chain.length - 2];
        const chatsGridWrap = chain[chain.length - 3];
        const chatsInnerWrap = chain[chain.length - 4];
        const chatsSection = chain[chain.length - 5];
        const chatsContent = chain[chain.length - 6];
        const chatsScroll = chain[chain.length - 7];
        if (colOuter) colOuter.dataset.gchSnCol = '1';
        if (col3) {
          col3.dataset.gchSnCol = '1';
          for (const ch of col3.children) {
            if (ch !== chatsGridWrap) ch.dataset.gchSnFixed = '1';
          }
        }
        if (chatsGridWrap) chatsGridWrap.dataset.gchSnChatsSec = '1';
        if (chatsInnerWrap) chatsInnerWrap.dataset.gchSnChatsSec = '1';
        if (chatsSection) chatsSection.dataset.gchSnChatsSec = '1';
        if (chatsContent) chatsContent.dataset.gchSnChatsBody = '1';
        if (chatsScroll) chatsScroll.dataset.gchSnScroll = '1';
      }
    }
    ensureLeftInlineControls(sideNav);
    updateLeftPanLayout(false);
  }

  // --- 5. Turn ownership, Live-Spine Missing/Edited Merge & Left-Sidebar Cards ---
  function getTurnOwnerChatId(turnEl) {
    const cachedOwner = turnEl.dataset.gchOwner;
    if (cachedOwner) return cachedOwner;
    const host = turnEl.querySelector('[jslog*="BardVeMetadataKey:"]');
    const jslog = host?.getAttribute('jslog');
    if (!jslog) return null;
    const m = jslog.match(/BardVeMetadataKey:([A-Za-z0-9+/=_-]+)/);
    if (!m) return null;
    try {
      const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const raw = atob(pad);
      const cm = raw.match(/"c_([a-zA-Z0-9_-]+)"/);
      if (cm) {
        turnEl.dataset.gchOwner = cm[1];
        return cm[1];
      }
    } catch {}
    return null;
  }

  function isGenPlaceholder(s) {
    const n = normText(s);
    return !n || n === 'Generating…' || n === 'Генерация…' || n === t('genEll');
  }

  function isPromptPlaceholder(s) {
    const n = normText(s);
    return !n || n === 'Prompt' || n === 'Запрос' || n === t('prompt');
  }

  function isEmptyGhostTurn(tr) {
    if (!tr || tr._legacy) return false;
    const noQ = isPromptPlaceholder(tr.qFull || tr.q);
    const noA = isGenPlaceholder(tr.aFull || tr.a);
    const noMedia = !(tr.i || tr.v || tr.images?.length || tr.c?.length || tr.f?.length);
    return noQ && noA && noMedia;
  }

  function isMentionOnlyDiff(a, b) {
    const stripAt = (s) => normText(s).replace(/(^|\s)@(?=\S)/g, '$1');
    return stripAt(a) === stripAt(b);
  }

  function carryCachedImages(liveTurn, prevTurn) {
    let out = liveTurn;
    if (prevTurn?.images?.length) {
      const nextImgs = [...(out.images || [])];
      for (const im of prevTurn.images) {
        if (im?.hash && !nextImgs.some((x) => x.hash === im.hash && x.role === im.role)) nextImgs.push(im);
      }
      out = { ...out, images: nextImgs, i: Math.max(out.i || 0, nextImgs.length) };
    }
    if (prevTurn?.files?.length) {
      const nextFiles = [...(out.files || [])];
      for (const fm of prevTurn.files) {
        if (fm?.key && !nextFiles.some((x) => x.key === fm.key)) nextFiles.push(fm);
      }
      out = { ...out, files: nextFiles };
    }
    return out;
  }

  // O(1) cached content fingerprints (no full-body JSON.stringify or regex scans in render loops)
  function ensureTurnHashes(tr) {
    if (!tr) return tr;
    if (!tr._qh) tr._qh = fnv64Str(normText(tr.qFull || tr.q || ''));
    if (!tr._ah) {
      const aSrc = typeof tr._sourceFreeAnswerV1 === 'string' ? tr._sourceFreeAnswerV1 : (tr.aFull || tr.a || '');
      tr._ah = fnv64Str(normText(aSrc));
    }
    return tr;
  }
  function turnCompactSig(tr, isLive) {
    ensureTurnHashes(tr);
    const fSig = Array.isArray(tr.f) && tr.f.length ? tr.f.map((x) => `${x[0]}${x[1]}`).join(',') : '';
    return `${tr.id}:${isLive ? 1 : 0}:${tr.missing ? 1 : 0}:${tr._qh}:${tr._ah}:${tr.i || 0}:${tr.v || 0}:${tr.images?.length || 0}:${tr.files?.length || 0}:${fSig}:${tr.genSec || 0}:${tr.genModel || ''}`;
  }
  function archiveKey(tr) {
    ensureTurnHashes(tr);
    const imgKey = tr.images?.length ? tr.images.map((im) => im.hash).join(',') : '';
    return `${tr.origId || tr.id}|${tr._qh}|${tr._ah}|${tr.i || 0}|${tr.v || 0}|${imgKey}`;
  }
  function containsSavedMedia(active, archived) {
    return (active.i || 0) === (archived.i || 0) && (active.v || 0) === (archived.v || 0) &&
      (archived.images || []).every((im) => im.hash && (active.images || []).some((x) => x.hash === im.hash && x.role === im.role));
  }
  function stripMarkdownTableLines(s) {
    return normText(String(s || '').replace(/^\|[^\n]*\|\s*$/gm, ''));
  }
  function isTableOnlyDrop(longer, shorter) {
    if (!longer || !shorter || longer._legacy || shorter._legacy) return false;
    const aLong = longer.aFull || '';
    const aShort = shorter.aFull || '';
    if (aLong.length <= aShort.length + 40) return false;
    if (!/(^|\n)\|[^\n]+\|/.test(aLong)) return false;
    return stripMarkdownTableLines(aLong) === stripMarkdownTableLines(aShort);
  }
  function isStreamingContinuation(older, newer) {
    if (!older || !newer || older._legacy || newer._legacy) return false;
    ensureTurnHashes(older);
    ensureTurnHashes(newer);
    if (older._qh !== newer._qh) return false;
    const aOld = normText(older.aFull || older.a || '');
    const aNew = normText(newer.aFull || newer.a || '');
    if (!aOld || aNew.length <= aOld.length) return false;
    if (aNew.startsWith(aOld)) return true;
    if (aOld.length >= 40) {
      const headLen = Math.max(32, Math.floor(aOld.length * 0.85));
      if (aNew.startsWith(aOld.slice(0, headLen))) return true;
      const probe = aOld.slice(0, Math.min(aOld.length, 160));
      if (aNew.length > aOld.length * 1.15 && aNew.includes(probe)) return true;
    }
    return false;
  }
  function visibleTurns(turns) {
    const active = new Map();
    for (const tr of turns) {
      if (!tr.missing && tr.id === (tr.origId || tr.id)) {
        ensureTurnHashes(tr);
        active.set(tr.id, tr);
      }
    }
    return turns.filter((tr) => {
      if (tr.missing && isEmptyGhostTurn(tr)) return false;
      const orig = tr.origId || tr.id;
      if (!tr.missing || tr.id === orig) return true;
      const cur = active.get(orig);
      if (!cur || tr._legacy || cur._legacy) return true;
      ensureTurnHashes(tr);
      if (tr._qh === cur._qh && tr._ah === cur._ah && containsSavedMedia(cur, tr)) return false;
      if (isStreamingContinuation(tr, cur)) return false;
      if (tr._qh === cur._qh && (isTableOnlyDrop(tr, cur) || isTableOnlyDrop(cur, tr))) return false;
      return true;
    });
  }
  function stripRedundantTurnFields(tr) {
    const hasFenced = typeof tr.aFull === 'string' && tr.aFull.includes('```');
    const needsTrim = ('_sourceFreeAnswerV1' in tr) || ('_hasMd' in tr) || ('_hasQ' in tr) || ('_hasReply' in tr) || ('_busy' in tr) || ('_streaming' in tr) || (hasFenced && Array.isArray(tr.codes) && tr.codes.length > 0);
    if (!needsTrim) return tr;
    const copy = { ...tr };
    delete copy._sourceFreeAnswerV1;
    delete copy._hasMd;
    delete copy._hasQ;
    delete copy._hasReply;
    delete copy._busy;
    delete copy._streaming;
    if (hasFenced) copy.codes = [];
    return copy;
  }

  // Live-spine merge: caches prompts immediately, archives every edited/replaced version, protects unloaded history
  function mergeTurnsWithDiff(cached, live, diffOpts, canMarkBottomMissingArg = false) {
    if (!cached.length) return live.map((tr) => stripRedundantTurnFields({ ...tr, origId: tr.origId || tr.id, missing: false }));
    if (!live.length) return cached;

    const opts = typeof diffOpts === 'object' && diffOpts !== null
      ? diffOpts
      : { allowMissing: Boolean(diffOpts), allowQEdit: Boolean(diffOpts), allowAEdit: Boolean(diffOpts), canMarkBottomMissing: Boolean(canMarkBottomMissingArg) };
    const { allowMissing = false, allowQEdit = false, allowAEdit = false, canMarkBottomMissing = false } = opts;

    const liveIds = new Set(live.map((x) => x.id));
    const livePos = new Map(live.map((x, idx) => [x.id, idx]));
    const firstLiveId = live[0].id;
    const lastLiveIdxInLive = live.length - 1;
    ensureTurnHashes(live[0]);

    const cleanCached = [];
    const seenCachedIds = new Set();
    const cachedLiveByOrig = new Map();
    for (const c of cached) {
      if (!c?.id) continue;
      if (isEmptyGhostTurn(c) && (c.missing || !liveIds.has(c.origId || c.id))) continue;
      const orig = c.origId || c.id;
      if (c.id === orig && liveIds.has(orig)) {
        const prev = cachedLiveByOrig.get(orig);
        if (!prev || (prev.missing && !c.missing) || ((c.aFull || '').length > (prev.aFull || '').length)) {
          cachedLiveByOrig.set(orig, c);
        }
      }
      if (seenCachedIds.has(c.id)) continue;
      seenCachedIds.add(c.id);
      cleanCached.push(c);
    }

    const anchorInCached = cleanCached.findIndex((c) => (c.origId || c.id) === firstLiveId && !c.missing);
    const activeCachedCount = cleanCached.reduce((n, x) => n + (x.missing ? 0 : 1), 0);
    const upperPrefix = [];
    const beforeLive = new Map();
    const afterLive = new Map();
    const pushMap = (map, idx, rec) => {
      let arr = map.get(idx);
      if (!arr) { arr = []; map.set(idx, arr); }
      arr.push(rec);
    };

    let lastSeenLiveIdx = -1;
    for (let i = 0; i < cleanCached.length; i++) {
      const c = cleanCached[i];
      const orig = c.origId || c.id;

      if (c.id === orig && liveIds.has(orig)) {
        lastSeenLiveIdx = livePos.get(orig);
        continue;
      }
      if (c.missing && c.id !== orig && livePos.has(orig)) {
        pushMap(beforeLive, livePos.get(orig), c);
        continue;
      }
      if ((anchorInCached !== -1 && i < anchorInCached) || lastSeenLiveIdx === -1) {
        if (anchorInCached === -1 && lastSeenLiveIdx === -1 && !c.missing) {
          ensureTurnHashes(c);
          if (isGenPlaceholder(c.aFull) && c._qh === live[0]._qh) continue;
          if (allowMissing && activeCachedCount === 1 && live.length === 1 && c._qh !== live[0]._qh) {
            upperPrefix.push({ ...c, origId: orig, missing: true });
            continue;
          }
        }
        upperPrefix.push(c);
        continue;
      }
      // Protect trailing cached turns from false missing flags when scrolled up / indexing
      if (isEmptyGhostTurn(c)) continue;
      ensureTurnHashes(c);
      const nextLive = lastSeenLiveIdx >= 0 && lastSeenLiveIdx + 1 < live.length ? live[lastSeenLiveIdx + 1] : null;
      if (nextLive) ensureTurnHashes(nextLive);
      if (nextLive && !c.missing && isGenPlaceholder(c.aFull) && c._qh === nextLive._qh) {
        continue;
      }
      const isTrailing = lastSeenLiveIdx === lastLiveIdxInLive;
      const shouldMarkMissing = allowMissing && (!isTrailing || canMarkBottomMissing);
      const rec = shouldMarkMissing ? (c.missing ? c : { ...c, origId: orig, missing: true }) : c;
      pushMap(afterLive, lastSeenLiveIdx, rec);
    }

    const out = [...upperPrefix];
    const nowTs = Date.now();
    const settlingLastTurn = (nowTs - GEN.endedAt) < 4500;
    const archiveKeys = new Set();
    for (const tr of cleanCached) {
      if (tr.missing && tr.id !== (tr.origId || tr.id)) archiveKeys.add(archiveKey(tr));
    }

    for (let i = 0; i < live.length; i++) {
      const L = live[i];
      const P = cachedLiveByOrig.get(L.id);
      let finalL = P ? carryCachedImages(L, P) : L;
      if (P && !finalL.genSec && P.genSec) finalL = { ...finalL, genSec: P.genSec };
      if (P && !finalL.genChars && P.genChars) finalL = { ...finalL, genChars: P.genChars };
      if (P && !finalL.genModel && P.genModel) finalL = { ...finalL, genModel: P.genModel };
      if (P && Array.isArray(P.f) && P.f.length && (!finalL.f || !finalL.f.length)) finalL = { ...finalL, f: P.f };

      // Preserve cached prompt if live DOM prompt isn't mounted yet
      const liveHasQ = Boolean(L._hasQ && !isPromptPlaceholder(L.qFull));
      if (P && !P._legacy && !liveHasQ && !isPromptPlaceholder(P.qFull)) {
        ensureTurnHashes(P);
        finalL = { ...finalL, q: P.q, qFull: P.qFull, _qh: P._qh, _hasQ: true };
      }

      // Preserve cached answer if live DOM answer isn't mounted yet
      const liveHasAnswer = Boolean(L._hasMd && !isGenPlaceholder(L.aFull));
      if (P && !P._legacy && !liveHasAnswer && !isGenPlaceholder(P.aFull)) {
        ensureTurnHashes(P);
        ensureTurnHashes(finalL);
        if (P._qh === finalL._qh || isMentionOnlyDiff(P.qFull, finalL.qFull)) {
          finalL = { ...finalL, a: P.a, aFull: P.aFull, codes: P.codes, c: P.c, f: P.f || finalL.f || [], _ah: P._ah, _hasMd: true };
        }
      }

      const prevEdits = beforeLive.get(i);
      if (prevEdits) {
        for (const snap of prevEdits) {
          if (!isStreamingContinuation(snap, finalL)) out.push(snap);
        }
      }

      if (P && !P.missing && !P._legacy && liveHasAnswer && isTableOnlyDrop(P, finalL)) {
        ensureTurnHashes(P);
        finalL = { ...finalL, a: P.a, aFull: P.aFull, _ah: P._ah };
      }

      const isLastLive = i === lastLiveIdxInLive;
      if ((allowQEdit || allowAEdit) && P && !P.missing && !P._legacy && !isEmptyGhostTurn(P)) {
        ensureTurnHashes(P);
        ensureTurnHashes(finalL);
        const qEdited = allowQEdit && !isPromptPlaceholder(P.qFull) && liveHasQ && P._qh !== finalL._qh && !isMentionOnlyDiff(P.qFull, finalL.qFull);
        const genStartTs = U.gen?.start || GEN.recentDone?.start || 0;
        const sameGenDraft = Boolean(isLastLive && settlingLastTurn && genStartTs && (P.ts || 0) >= genStartTs - 1000);
        const toolTrimOnly = (P.aFull || '').length > (finalL.aFull || '').length + 500 && /```python\n/i.test(P.aFull || '') && (finalL.aFull || '').length >= 24 && normText(P.aFull).includes(normText(finalL.aFull).slice(-80));
        const aEdited = allowAEdit && !sameGenDraft && !toolTrimOnly && (P.aFull || '').length > 15 && !isGenPlaceholder(P.aFull) && liveHasAnswer && P._ah !== finalL._ah && !isStreamingContinuation(P, finalL);
        if (qEdited || aEdited) {
          const key = archiveKey(P);
          if (!archiveKeys.has(key)) {
            archiveKeys.add(key);
            out.push(stripRedundantTurnFields({
              ...P,
              id: `${P.origId || P.id}__old_${nowTs}_${out.length}`,
              origId: P.origId || P.id,
              missing: true,
            }));
          }
          finalL = L;
        }
      }

      out.push(stripRedundantTurnFields({ ...finalL, origId: finalL.origId || finalL.id, missing: false }));

      const removedAfter = afterLive.get(i);
      if (removedAfter) out.push(...removedAfter);
    }

    return out;
  }

  function getNavItemChatId(item) {
    if (!item) return '';
    const a = item.querySelector('a[data-conversation-id], a[href]');
    let id = a?.dataset?.conversationId?.replace(/^c_/, '') || '';
    if (!id && a) id = getChatId(a.getAttribute('href') || '') || '';
    return id;
  }

  function getNavItemTitle(item) {
    if (!item) return '';
    const titleEl = item.querySelector('[data-test-id="conversation-title"]');
    const txt = (titleEl?.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt) return txt;
    const a = item.querySelector('a[href]');
    return (a?.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function getCurrentChatTitle(chatId) {
    if (chatId) {
      const link = document.querySelector(`[data-test-id="side-nav"] a[data-conversation-id="c_${chatId}"]`);
      if (link) {
        const title = getNavItemTitle(link.closest('[data-test-id="conversation"]') || link);
        if (title) return title;
      }
    }
    const docTitle = (document.title || '').replace(/\s*[-–—]\s*Google Gemini$/i, '').replace(/^Google Gemini$/i, '').trim();
    return docTitle || VAULT.metaMap.get(chatId)?.title || '';
  }

  function countTier(n) {
    if (n >= 30) return '5';
    if (n >= 16) return '4';
    if (n >= 8) return '3';
    if (n >= 3) return '2';
    return '1';
  }

  function getAppPrefixPath() {
    const m = location.pathname.match(/^(\/u\/\d+)/);
    return m ? `${m[1]}/app/` : '/app/';
  }

  function updateLeftInlineControls() {
    if (MM.lctrlAllBtn) {
      const tip = `${t('showAllCached')} (${VAULT.metaMap.size}): ${CFG.navShowAllCached ? t('on') : t('off')}`;
      setBtnMeta(MM.lctrlAllBtn, tip, { on: CFG.navShowAllCached });
    }
    if (MM.lctrlSortBtn) {
      const sortLabel = CFG.navSort === 'countDesc' ? t('sortCountDesc')
        : CFG.navSort === 'countAsc' ? t('sortCountAsc')
          : CFG.navSort === 'recent' ? t('sortRecent')
            : t('sortDefault');
      const tag = CFG.navSort === 'countDesc' ? '↓'
        : CFG.navSort === 'countAsc' ? '↑'
          : CFG.navSort === 'recent' ? '◷' : '';
      setBtnMeta(MM.lctrlSortBtn, `${t('sortChats')}: ${sortLabel}`, { on: CFG.navSort !== 'default', tag });
    }
    if (MM.lctrlGlideBtn) {
      const tip = `${t('leftGlide')}: ${CFG.navEdgeGlide ? t('on') : t('off')}`;
      setBtnMeta(MM.lctrlGlideBtn, tip, { on: CFG.navEdgeGlide });
    }
  }

  function ensureLeftInlineControls(sideNav) {
    if (!sideNav || !hasLeftLayoutMods()) return;
    let fBtn = null;
    for (const btn of sideNav.querySelectorAll('button[aria-haspopup="menu"]')) {
      for (const sp of btn.querySelectorAll('span')) {
        if ((sp.textContent || '').trim() === 'filter_alt') { fBtn = btn; break; }
      }
      if (fBtn) break;
    }
    if (!fBtn) return;

    // Walk up from filter_alt button to the header row containing both the "Все" collapse trigger and the filter button box
    let rightBox = fBtn;
    let hdr = null;
    for (let depth = 0; depth < 6 && rightBox?.parentElement; depth++) {
      const p = rightBox.parentElement;
      if (p.firstElementChild && p.firstElementChild !== rightBox && p.firstElementChild.tagName === 'BUTTON') {
        hdr = p;
        break;
      }
      rightBox = p;
    }
    if (!hdr || !rightBox) return;

    let wrap = hdr.querySelector('#gch-left-list-ctrls');
    if (wrap) {
      MM.lctrlAllBtn = wrap.querySelector('#gch-lctrl-all');
      MM.lctrlSortBtn = wrap.querySelector('#gch-lctrl-sort');
      MM.lctrlGlideBtn = wrap.querySelector('#gch-lctrl-glide');
      updateLeftInlineControls();
      return;
    }

    wrap = document.createElement('div');
    wrap.id = 'gch-left-list-ctrls';

    const mkBtn = (id, iconPath, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = id;
      b.className = 'gch-lctrl-btn';
      b.appendChild(makeSvg(iconPath, 14, 1.85));
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      });
      return b;
    };

    MM.lctrlAllBtn = mkBtn('gch-lctrl-all', ICON_STACK, () => {
      CFG.navShowAllCached = !CFG.navShowAllCached;
      GM_setValue('navShowAllCached', CFG.navShowAllCached);
      MM.lastCachedNavSig = '';
      updateLeftInlineControls();
      syncNavCards(getChatId() || '', MM.itemsById.size, true);
    });

    MM.lctrlSortBtn = mkBtn('gch-lctrl-sort', ICON_SORT, () => {
      const order = ['default', 'countDesc', 'countAsc', 'recent'];
      const next = order[(order.indexOf(CFG.navSort) + 1) % order.length];
      CFG.navSort = next;
      GM_setValue('navSort', next);
      MM.lastCachedNavSig = '';
      updateLeftInlineControls();
      syncNavCards(getChatId() || '', MM.itemsById.size, true);
    });

    MM.lctrlGlideBtn = mkBtn('gch-lctrl-glide', ICON_GLIDE, () => {
      CFG.navEdgeGlide = !CFG.navEdgeGlide;
      GM_setValue('navEdgeGlide', CFG.navEdgeGlide);
      updateLeftInlineControls();
      updateLeftPanLayout(false);
    });

    wrap.append(MM.lctrlAllBtn, MM.lctrlSortBtn, MM.lctrlGlideBtn);
    hdr.insertBefore(wrap, rightBox);
    updateLeftInlineControls();
  }

  function stopLeftPanAnim() {
    if (MM.lpanRaf) { cancelAnimationFrame(MM.lpanRaf); MM.lpanRaf = 0; }
    MM.lpanVel = 0;
    MM.lpanTargetVel = 0;
    MM.lpanLastTs = 0;
    if (MM.lpanVpEl) delete MM.lpanVpEl.dataset.gchGlideDir;
  }

  function stepLeftGlideRaf(now) {
    MM.lpanRaf = 0;
    const vp = MM.lpanVpEl;
    if (!vp?.isConnected || !hasLeftLayoutMods() || !CFG.navEdgeGlide || MM.batchIndexJob || isSidenavCollapsed()) {
      stopLeftPanAnim();
      return;
    }
    const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight);
    if (maxScroll <= 2) {
      stopLeftPanAnim();
      return;
    }
    const dt = MM.lpanLastTs ? Math.min(0.05, Math.max(0.004, (now - MM.lpanLastTs) / 1000)) : 0.016;
    MM.lpanLastTs = now;
    MM.lpanVel += (MM.lpanTargetVel - MM.lpanVel) * 0.24;

    if (Math.abs(MM.lpanVel) < 4 && MM.lpanTargetVel === 0) {
      stopLeftPanAnim();
      return;
    }

    if (Math.abs(vp.scrollTop - MM.lpanScrollF) > 2.5) MM.lpanScrollF = vp.scrollTop;
    const nextY = Math.max(0, Math.min(maxScroll, MM.lpanScrollF + MM.lpanVel * dt));
    MM.lpanScrollF = nextY;
    vp.scrollTop = nextY;

    const atTop = nextY <= 0.5 && MM.lpanVel < 0;
    const atBot = nextY >= maxScroll - 0.5 && MM.lpanVel > 0;
    if (atTop || atBot) {
      delete vp.dataset.gchGlideDir;
      MM.lpanVel = 0;
      if (MM.lpanTargetVel === 0 || (atTop && MM.lpanTargetVel < 0) || (atBot && MM.lpanTargetVel > 0)) {
        MM.lpanLastTs = 0;
        return;
      }
    } else {
      const dir = MM.lpanVel < -14 ? 'up' : MM.lpanVel > 14 ? 'down' : '';
      if (dir) vp.dataset.gchGlideDir = dir;
      else delete vp.dataset.gchGlideDir;
    }

    MM.lpanRaf = requestAnimationFrame(stepLeftGlideRaf);
  }

  function disableLeftPan() {
    stopLeftPanAnim();
    clearTimeout(MM.lpanTipTimer);
    MM.lpanTipTimer = 0;
    MM.lpanPendingItem = null;
    if (MM.lpanVpEl) {
      delete MM.lpanVpEl.dataset.gchLpan;
      delete MM.lpanVpEl.dataset.gchGlideDir;
    }
  }

  function bindLeftPanViewport(vp) {
    if (!vp) return;
    MM.lpanVpEl = vp;
    if (vp.dataset.gchLpanBound === '1') return;
    vp.dataset.gchLpanBound = '1';

    vp.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || vp.dataset.gchLpan !== '1' || !CFG.navEdgeGlide || !hasLeftLayoutMods() || MM.batchIndexJob || isSidenavCollapsed()) return;
      const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight);
      if (maxScroll <= 4) { stopLeftPanAnim(); return; }
      const rect = vp.getBoundingClientRect();
      if (rect.height < 60) return;
      const yNorm = clamp01((e.clientY - rect.top) / rect.height);
      const edgeFrac = 0.22;
      let target = 0;
      if (yNorm < edgeFrac && vp.scrollTop > 0.5) {
        const s = (edgeFrac - yNorm) / edgeFrac;
        target = -(32 + 920 * s * s);
      } else if (yNorm > 1 - edgeFrac && vp.scrollTop < maxScroll - 0.5) {
        const s = (yNorm - (1 - edgeFrac)) / edgeFrac;
        target = 32 + 920 * s * s;
      }
      MM.lpanTargetVel = target;
      if (target !== 0 && !MM.lpanRaf) {
        MM.lpanScrollF = vp.scrollTop;
        MM.lpanLastTs = 0;
        MM.lpanRaf = requestAnimationFrame(stepLeftGlideRaf);
      }
    }, { passive: true });

    vp.addEventListener('pointerdown', () => stopLeftPanAnim(), { passive: true });
    vp.addEventListener('pointerleave', () => {
      stopLeftPanAnim();
      clearTimeout(MM.lpanTipTimer);
      MM.lpanTipTimer = 0;
      MM.lpanPendingItem = null;
    }, { passive: true });
    vp.addEventListener('wheel', () => {
      MM.lpanVel = 0;
      MM.lpanTargetVel = 0;
      MM.lpanScrollF = vp.scrollTop;
      delete vp.dataset.gchGlideDir;
    }, { passive: true });
    vp.addEventListener('touchstart', () => stopLeftPanAnim(), { passive: true });
  }

  function updateLeftPanLayout(resetToTop = false) {
    const vp = MM.lpanVpEl?.isConnected
      ? MM.lpanVpEl
      : (MM.boundSidenavEl?.querySelector('[data-gch-sn-scroll="1"]') || document.querySelector('[data-test-id="side-nav"] [data-gch-sn-scroll="1"]'));
    if (!vp) {
      disableLeftPan();
      return;
    }
    if (resetToTop) {
      vp.scrollTop = 0;
      MM.lpanScrollF = 0;
    }
    if (!hasLeftLayoutMods() || !CFG.navEdgeGlide || MM.batchIndexJob || isSidenavCollapsed()) {
      disableLeftPan();
      return;
    }
    bindLeftPanViewport(vp);
    vp.dataset.gchLpan = '1';
  }

  function isBlueCssColor(str) {
    if (!str || str === 'none' || str === 'transparent') return false;
    const mRgb = str.match(/rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)(?:,\s*([\d.]+))?/);
    if (mRgb) {
      const a = mRgb[4] !== undefined ? parseFloat(mRgb[4]) : 1;
      return a > 0.25 && Number(mRgb[3]) > 110 && (Number(mRgb[3]) - Number(mRgb[1])) >= 25;
    }
    const mSrgb = str.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?/i);
    if (mSrgb) {
      const a = mSrgb[4] !== undefined ? parseFloat(mSrgb[4]) : 1;
      return a > 0.25 && Number(mSrgb[3]) > 0.43 && (Number(mSrgb[3]) - Number(mSrgb[1])) >= 0.1;
    }
    return false;
  }

  function inspectNavRowReactState(row) {
    const out = { busy: false, unread: false, stamp: '', keys: [] };
    if (!row) return out;
    const seen = new WeakSet();
    let visited = 0;
    const busyKeyRe = /(?:generat|stream|responding|inprogress|thinking|activeTurn|isLoadingResponse|isBusy)/i;
    const unreadKeyRe = /(?:unread|unseen|hasNew|badge|notificationDot)/i;
    const stampKeyRe = /(?:updatedAt|updateTime|lastModified|modifiedAt|lastResponseTime|lastTurnId|latestTurnId)/i;
    const activeValRe = /^(?:GENERATING|STREAMING|IN_PROGRESS|PENDING|THINKING|RUNNING)$/i;

    const scan = (val, depth) => {
      if (!val || typeof val !== 'object' || depth > 3 || visited > 75) return;
      if (val instanceof Node || val === window || seen.has(val)) return;
      seen.add(val);
      visited++;
      if (Array.isArray(val)) {
        for (let i = 0; i < Math.min(val.length, 8); i++) scan(val[i], depth + 1);
        return;
      }
      let ks;
      try { ks = Object.keys(val); } catch { return; }
      for (let i = 0; i < Math.min(ks.length, 28); i++) {
        const k = ks[i];
        if (k === 'children' || k === '_owner' || k === 'return' || k === 'child' || k === 'sibling' || k === 'stateNode') continue;
        let v;
        try { v = val[k]; } catch { continue; }
        if (typeof v === 'boolean') {
          if (busyKeyRe.test(k)) {
            if (v) out.busy = true;
            if (out.keys.length < 6) out.keys.push(`${k}:${v ? 1 : 0}`);
          } else if (unreadKeyRe.test(k)) {
            if (v) out.unread = true;
            if (out.keys.length < 6) out.keys.push(`${k}:${v ? 1 : 0}`);
          }
        } else if (typeof v === 'string' || typeof v === 'number') {
          if (busyKeyRe.test(k) && typeof v === 'string' && activeValRe.test(v)) {
            out.busy = true;
            if (out.keys.length < 6) out.keys.push(`${k}:${v.slice(0, 8)}`);
          } else if (!out.stamp && stampKeyRe.test(k) && String(v).length >= 4 && String(v).length <= 40) {
            out.stamp = `${k}=${String(v).slice(0, 24)}`;
          }
        } else if (v && typeof v === 'object' && depth < 3) {
          scan(v, depth + 1);
        }
      }
    };

    try {
      for (const el of [row, row.querySelector('a')]) {
        if (!el) continue;
        const own = Object.keys(el);
        const fKey = own.find((k) => k.startsWith('__reactFiber$'));
        let fib = fKey ? el[fKey] : null;
        let hops = 0;
        while (fib && hops < 10) {
          if (fib.memoizedProps) scan(fib.memoizedProps, 0);
          fib = fib.return;
          hops++;
        }
      }
    } catch {}
    return out;
  }

  function isNavRowUnread(row, ignoreActive = false) {
    if (!row) return false;
    if (row.querySelector('[data-test-id*="unread" i], [data-testid*="unread" i], [aria-label*="непрочит" i], [aria-label*="unread" i]')) return true;
    const isActive = !ignoreActive && Boolean(row.querySelector('a[aria-current="page"], a[data-status="active"]'));
    if (!isActive) {
      const titleEl = row.querySelector('[data-test-id="conversation-title"]');
      if (titleEl) {
        const fw = parseInt(getComputedStyle(titleEl).fontWeight, 10) || 400;
        if (fw >= 600 && !document.body?.classList.contains('gch-nav-gray')) return true;
      }
      for (const el of row.querySelectorAll('span, div, svg, circle')) {
        if (el.classList?.contains('gch-nav-row-title')) continue;
        const tag = el.tagName.toUpperCase();
        const txt = (el.textContent || '').trim();
        const isDotGlyph = txt === 'fiber_manual_record' || txt === 'circle' || txt === '•' || txt === '●';
        if ((tag === 'SPAN' || tag === 'DIV') && (el.childElementCount > 0 || (txt && !isDotGlyph))) {
          // Still inspect ::before / ::after pseudo-elements for small blue dots
          for (const ps of ['::before', '::after']) {
            const pcs = getComputedStyle(el, ps);
            if (!pcs || pcs.content === 'none' || pcs.content === 'normal') continue;
            const pw = parseFloat(pcs.width) || 0;
            const ph = parseFloat(pcs.height) || 0;
            if (pw >= 4 && pw <= 16 && ph >= 4 && ph <= 16 && Math.abs(pw - ph) <= 3 && isBlueCssColor(pcs.backgroundColor)) {
              return true;
            }
          }
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width >= 4 && r.width <= 16 && r.height >= 4 && r.height <= 16 && Math.abs(r.width - r.height) <= 3) {
          const cs = getComputedStyle(el);
          if (tag === 'SVG' || tag === 'CIRCLE') {
            const fill = cs.fill || el.getAttribute('fill') || '';
            if (isBlueCssColor(fill) || isBlueCssColor(cs.color) || isBlueCssColor(cs.backgroundColor)) return true;
          } else if (isDotGlyph && isBlueCssColor(cs.color)) {
            return true;
          } else if ((parseFloat(cs.borderTopLeftRadius) >= 2 || cs.borderRadius.includes('%')) && (isBlueCssColor(cs.backgroundColor) || isBlueCssColor(cs.borderTopColor))) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function hasRowNativeSpinner(row) {
    if (!row || !row.matches('[data-test-id="conversation"]')) return false;
    if (Array.from(row.querySelectorAll('[role="progressbar"], mat-progress-spinner, [aria-busy="true"], [data-test-id*="spinner" i], [data-testid*="spinner" i]')).some(isVisibleEl)) {
      return true;
    }
    for (const svg of row.querySelectorAll('svg')) {
      if (!isVisibleEl(svg)) continue;
      const cs = getComputedStyle(svg);
      if (cs.animationName && cs.animationName !== 'none') return true;
    }
    return false;
  }

  function applyNavCountVars(el, count) {
    if (count > 0) {
      delete el.dataset.gchUncached;
      const tier = countTier(count);
      if (el.dataset.gchTier !== tier) el.dataset.gchTier = tier;
      const cntStr = String(count);
      if (el.dataset.gchCntLbl !== cntStr) el.dataset.gchCntLbl = cntStr;
      // Size-aware logarithmic percentage reach (14%..74% of row width)
      const pct = +(14 + 60 * Math.min(1, Math.log10(1 + count / 3) / Math.log10(1 + 320 / 3))).toFixed(1);
      const pctStr = `${pct}%`;
      if (el.style.getPropertyValue('--gch-log-p') !== pctStr) el.style.setProperty('--gch-log-p', pctStr);
    } else {
      delete el.dataset.gchTier;
      delete el.dataset.gchCntLbl;
      el.style.removeProperty('--gch-log-p');
      if (VAULT.ready) el.dataset.gchUncached = '1';
      else delete el.dataset.gchUncached;
    }
  }

  function syncWorkingNavRows() {
    const sideNav = document.querySelector('[data-test-id="side-nav"]');
    if (!sideNav) return;
    const curId = getChatId() || '';
    const activeNow = GenFlow.isActive() && !GEN.userStopped;
    const now = Date.now();
    let bgDirty = false;
    for (const [bgId, info] of GEN.bgWorking.entries()) {
      if (!info?.startedAt || (now - info.startedAt) >= BG_WORK_TTL_MS) {
        GEN.bgWorking.delete(bgId);
        bgDirty = true;
      }
    }
    const completedBg = [];
    const rows = sideNav.querySelectorAll('[data-test-id="conversation"], .gch-nav-row');
    for (const row of rows) {
      const id = row.dataset.gchChatId || getNavItemChatId(row);
      if (!id) continue;
      const hasNativeSpin = hasRowNativeSpinner(row);
      let bgWorking = false;
      const bg = id !== curId ? GEN.bgWorking.get(id) : null;
      if (bg) {
        const rState = inspectNavRowReactState(row);
        if (rState.busy && !bg.sawFiberBusy) { bg.sawFiberBusy = true; bgDirty = true; }
        if (hasNativeSpin) {
          if (!bg.sawSpinner) { bg.sawSpinner = true; bgDirty = true; }
          bgWorking = true;
        } else if (bg.sawSpinner) {
          completedBg.push([id, 'spin']);
        } else if (bg.sawFiberBusy && !rState.busy) {
          completedBg.push([id, 'fiberDone']);
        } else if (!bg.hadFiberUnread && rState.unread && (now - bg.startedAt) >= 4000) {
          completedBg.push([id, 'fiberUnread']);
        } else if (bg.fiberStamp && rState.stamp && rState.stamp !== bg.fiberStamp && (now - bg.startedAt) >= 4000) {
          bg.fiberStamp = rState.stamp;
          bg.lastProbeAt = 0;
          bgDirty = true;
          bgWorking = true;
          probeBackgroundWorkingChats();
        } else if (!bg.hadUnread && (now - bg.startedAt) >= 4000 && isNavRowUnread(row)) {
          completedBg.push([id, 'unread']);
        } else {
          bgWorking = true;
        }
      }
      const workWhy = (activeNow && curId && id === curId) ? 'cur' : hasNativeSpin ? 'spin' : bgWorking ? 'bg' : '';
      if (workWhy) {
        if (row.dataset.gchWorking !== '1') row.dataset.gchWorking = '1';
        if (row.dataset.gchWorkWhy !== workWhy) row.dataset.gchWorkWhy = workWhy;
        let startTs = 0;
        if (id === curId && U.gen?.start) startTs = U.gen.start;
        else if (bgWorking && bg?.startedAt) startTs = bg.startedAt;
        else if (GEN.activeStarts.has(id)) startTs = GEN.activeStarts.get(id).start;
        else {
          if (!row.dataset.gchSpinStart) row.dataset.gchSpinStart = String(now);
          startTs = Number(row.dataset.gchSpinStart) || now;
        }
        const timeStr = fmtSec(Math.max(0, Math.floor((now - startTs) / 1000)));
        if (row.dataset.gchWorkTime !== timeStr) row.dataset.gchWorkTime = timeStr;
      } else {
        if (row.dataset.gchWorking) delete row.dataset.gchWorking;
        if (row.dataset.gchWorkWhy) delete row.dataset.gchWorkWhy;
        if (row.dataset.gchWorkTime) delete row.dataset.gchWorkTime;
        if (row.dataset.gchSpinStart) delete row.dataset.gchSpinStart;
      }
    }
    if (bgDirty) saveBgWorking();
    for (const [doneId, via] of completedBg) completeBgWorking(doneId, via, true);
  }

  function renderCachedSidenavList(nativeNav, liveChatId = '', liveCount = 0, force = false) {
    if (!nativeNav || !nativeNav.parentElement) return;
    const wantCustom = hasLeftLayoutMods() && !MM.batchIndexJob && VAULT.ready && VAULT.metaMap.size > 0
      && (CFG.navShowAllCached || CFG.navSort !== 'default');

    const setSentinelHidden = (hide) => {
      const p = nativeNav.parentElement;
      if (!p) return;
      for (const ch of p.children) {
        if (ch === nativeNav || ch.id === 'gch-cached-nav') continue;
        if (hide) ch.dataset.gchSentinelHidden = '1';
        else delete ch.dataset.gchSentinelHidden;
      }
    };

    const nativeItems = Array.from(nativeNav.querySelectorAll('[data-test-id="conversation"]'));
    if (!wantCustom) {
      delete nativeNav.dataset.gchNativeFlex;
      setSentinelHidden(false);
      for (const el of nativeItems) if (el.style.order) el.style.removeProperty('order');
      if (MM.cachedNavEl) {
        MM.cachedNavEl.remove();
        MM.cachedNavEl = null;
        MM.lastCachedNavSig = '';
      }
      updateLeftPanLayout(false);
      return;
    }

    const normId = (raw) => String(raw || '').replace(/^c_/, '').trim();
    const curId = normId(liveChatId || getChatId() || '');
    const sig = `${CFG.navSort}:${CFG.navShowAllCached ? 1 : 0}:${CFG.navCardMode}:${curId}:${liveCount}:${VAULT.metaMap.size}:${VAULT.metaRev}:${nativeItems.length}`;
    if (!force && sig === MM.lastCachedNavSig && nativeNav.dataset.gchNativeFlex === '1') return;
    MM.lastCachedNavSig = sig;

    const nativeElById = new Map();
    const merged = [];
    nativeItems.forEach((el, idx) => {
      const id = normId(getNavItemChatId(el));
      if (!id || nativeElById.has(id)) return;
      nativeElById.set(id, el);
      const isPin = Array.from(el.querySelectorAll('span')).some((s) => (s.textContent || '').trim() === 'push_pin');
      const meta = VAULT.metaMap.get(id);
      const cnt = (id === curId && liveCount > 0) ? liveCount : (meta?.count || 0);
      merged.push({
        id,
        isNative: true,
        el,
        count: cnt,
        updatedAt: meta?.updatedAt || 0,
        pinned: isPin,
        nativeIdx: idx,
      });
    });

    const prefix = getAppPrefixPath();
    if (CFG.navShowAllCached) {
      for (const meta of VAULT.metaMap.values()) {
        const id = normId(meta?.chatId);
        if (!id || nativeElById.has(id)) continue;
        const cnt = (id === curId && liveCount > 0) ? liveCount : (meta.count || 0);
        merged.push({
          id,
          isNative: false,
          title: meta.title || meta.last?.q || t('untitledChat'),
          href: (meta.path && meta.path.includes(id)) ? meta.path : `${prefix}${id}`,
          count: cnt,
          updatedAt: meta.updatedAt || 0,
          pinned: false,
          nativeIdx: 1e9,
        });
      }
    }

    if (CFG.navSort === 'countDesc') {
      merged.sort((a, b) => (b.count - a.count) || (b.updatedAt - a.updatedAt));
    } else if (CFG.navSort === 'countAsc') {
      merged.sort((a, b) => (a.count - b.count) || (b.updatedAt - a.updatedAt));
    } else if (CFG.navSort === 'recent') {
      merged.sort((a, b) => (b.updatedAt - a.updatedAt) || (a.nativeIdx - b.nativeIdx));
    } else {
      merged.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (a.nativeIdx !== b.nativeIdx) return a.nativeIdx - b.nativeIdx;
        return b.updatedAt - a.updatedAt;
      });
    }

    // Keep nativeNav in place with display:contents so every native chat preserves its real Gemini ... button, tooltip & menu!
    nativeNav.dataset.gchNativeFlex = '1';
    setSentinelHidden(true);

    const extraFrag = document.createDocumentFragment();
    let extraCount = 0;
    merged.forEach((item, rank) => {
      const ord = String(rank + 1);
      if (item.isNative) {
        item.el.style.order = ord;
        return;
      }
      extraCount++;
      const row = document.createElement('div');
      row.className = 'gch-nav-row';
      row.dataset.gchChatId = item.id;
      row.style.order = ord;
      applyNavCountVars(row, item.count);
      const a = document.createElement('a');
      a.href = item.href;
      a.dataset.conversationId = `c_${item.id}`;
      if (item.id === curId) a.setAttribute('aria-current', 'page');
      const titleSpan = document.createElement('span');
      titleSpan.className = 'gch-nav-row-title';
      titleSpan.dataset.testId = 'conversation-title';
      titleSpan.textContent = item.title;
      a.appendChild(titleSpan);
      row.appendChild(a);
      extraFrag.appendChild(row);
    });

    if (extraCount > 0) {
      if (!MM.cachedNavEl || MM.cachedNavEl.parentElement !== nativeNav.parentElement) {
        MM.cachedNavEl?.remove();
        MM.cachedNavEl = document.createElement('nav');
        MM.cachedNavEl.id = 'gch-cached-nav';
        MM.cachedNavEl.setAttribute('aria-label', t('archive'));
        nativeNav.insertAdjacentElement('afterend', MM.cachedNavEl);
      }
      const sortChanged = MM.cachedNavEl.dataset.gchSort !== CFG.navSort;
      MM.cachedNavEl.dataset.gchSort = CFG.navSort;
      MM.cachedNavEl.replaceChildren(extraFrag);
      requestAnimationFrame(() => updateLeftPanLayout(sortChanged));
    } else if (MM.cachedNavEl) {
      MM.cachedNavEl.remove();
      MM.cachedNavEl = null;
      requestAnimationFrame(() => updateLeftPanLayout(false));
    }
  }

  function syncNavCards(liveChatId = '', liveCount = 0, force = false) {
    const active = CFG.navCardMode > 0;
    document.body?.classList.toggle('gch-nav-cards', active);
    document.body?.classList.toggle('gch-nav-gray', CFG.navCardMode === 2);
    updateLeftInlineControls();

    const nativeNav = MM.boundNavListEl?.isConnected ? MM.boundNavListEl : document.querySelector(NAV_CONV_SEL)?.parentElement;
    if (nativeNav) renderCachedSidenavList(nativeNav, liveChatId, liveCount, force);

    const navItems = document.querySelectorAll(NAV_CONV_SEL);
    const navSig = `${CFG.navCardMode}:${VAULT.ready ? 1 : 0}:${navItems.length}:${liveChatId}:${liveCount}:${VAULT.metaMap.size}`;
    if (active && (force || navSig !== MM.lastNavSig)) {
      MM.lastNavSig = navSig;
      for (const item of navItems) {
        item.querySelector('.gch-nav-cnt')?.remove();
        const id = getNavItemChatId(item);
        if (!id) continue;

        const meta = VAULT.metaMap.get(id);
        const count = (id === liveChatId && liveCount > 0) ? liveCount : (meta?.count || 0);
        if (meta && !meta.title) {
          const navTitle = getNavItemTitle(item);
          if (navTitle) meta.title = navTitle;
        }
        applyNavCountVars(item, count);
      }
    }
    syncWorkingNavRows();
  }

  // --- 6. SVG helpers, Clipboard, Code Block Spoilers & Prompt Uncompacting ---
  function makeSvg(d, size = 18, strokeWidth = 1.75, filled = false) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', filled ? 'currentColor' : 'none');
    path.setAttribute('stroke', filled ? 'none' : 'currentColor');
    if (!filled) {
      path.setAttribute('stroke-width', String(strokeWidth));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
    }
    svg.appendChild(path);
    return svg;
  }

  function makeHideIcon(size = 15) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');

    const box = document.createElementNS(SVG_NS, 'path');
    box.setAttribute('d', ICON_HIDE_BOX); box.setAttribute('fill', 'none'); box.setAttribute('stroke', 'currentColor');
    box.setAttribute('stroke-width', '2'); box.setAttribute('stroke-linejoin', 'round');

    const bar = document.createElementNS(SVG_NS, 'path');
    bar.setAttribute('d', ICON_HIDE_BAR); bar.setAttribute('fill', 'none'); bar.setAttribute('stroke', 'currentColor');
    bar.setAttribute('stroke-width', '2.1'); bar.setAttribute('stroke-linecap', 'round');

    const tri = document.createElementNS(SVG_NS, 'path');
    tri.setAttribute('class', 'gch-hi-hov'); tri.setAttribute('d', ICON_HIDE_TRI); tri.setAttribute('fill', 'currentColor');

    svg.append(box, bar, tri);
    return svg;
  }

  async function copyToClipboard(text) {
    const str = String(text || '');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function makeMediaPill(kind, count, verbose = false) {
    const pill = document.createElement('span');
    pill.className = `gch-mm-pill ${kind === 'img' ? 'gch-mm-img' : 'gch-mm-vid'}`;
    const icon = makeSvg(kind === 'img' ? ICON_IMG : ICON_VID, 10, 2.2, kind === 'vid');
    const text = verbose ? `${count} ${kind === 'img' ? t('img') : t('vid')}` : String(count);
    pill.append(icon, document.createTextNode(text));
    return pill;
  }

  function makeFilePill(files) {
    const total = files.reduce((sum, [, n]) => sum + n, 0);
    const pill = document.createElement('span');
    pill.className = 'gch-mm-pill gch-mm-file';
    const label = files.length === 1
      ? (files[0][1] > 1 ? `${files[0][1]} ${files[0][0]}` : files[0][0])
      : files.length === 2
        ? `${total} ${files[0][0]}/${files[1][0]}`
        : `${total} ${files[0][0]}+${files.length - 1}`;
    pill.title = files.map(([ext, n]) => `${n} ${ext}`).join(' · ');
    pill.append(makeSvg(ICON_FILE, 10, 2.1, false), document.createTextNode(label));
    return pill;
  }

  function countLines(text) {
    if (!text) return 0;
    let n = 1;
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
    return text.endsWith('\n') ? n - 1 : n;
  }

  function formatCompactCount(n) {
    return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
  }

  function getStandaloneCodeBlocks(root = document, extraSel = '') {
    if (!root?.querySelectorAll) return [];
    const list = root.querySelectorAll(extraSel ? `${CODE_BLOCK_SEL}${extraSel}` : CODE_BLOCK_SEL);
    const out = [];
    for (const cb of list) if (!cb.closest('[data-testid="ice-code-block"]')) out.push(cb);
    return out;
  }

  function updateToggleAllButton() {
    if (!MM.toggleAllBtn) return;
    const blocks = [
      ...getStandaloneCodeBlocks(document, ':not([data-gch-short="1"])'),
      ...document.querySelectorAll('[data-gch-file-spoiler="1"]:not([data-gch-short="1"])'),
    ];
    const allOpen = blocks.length > 0 && blocks.every((b) => b.dataset.gchOpen === '1');
    const path = MM.toggleAllBtn.querySelector('path');
    if (path) path.setAttribute('d', allOpen ? ICON_COLLAPSE : ICON_EXPAND);
    MM.toggleAllBtn.classList.toggle('gch-on', allOpen);
    MM.toggleAllBtn.title = allOpen ? t('tipCodeCol') : t('tipCodeExp');
    MM.toggleAllBtn.setAttribute('aria-label', MM.toggleAllBtn.title);
  }

  function updateCodeBlockUI(block, open, lines) {
    const expandLabel = `${t('codeExp')} (${formatLines(lines)})`;
    const btn = block.querySelector('.gch-toggle-btn');
    if (btn) {
      const path = btn.querySelector('path');
      if (path) path.setAttribute('d', open ? ICON_COLLAPSE : ICON_EXPAND);
      btn.classList.toggle('gch-open', open);
      const label = open ? t('codeCol') : expandLabel;
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    const meta = block.querySelector('.gch-line-meta');
    if (meta) meta.textContent = `· ${formatLines(lines)}`;
    const zone = block.querySelector('.gch-expand-zone');
    if (zone) {
      zone.title = expandLabel;
      zone.setAttribute('aria-label', expandLabel);
    }
  }

  function toggleCodeBlock(block) {
    const isOpen = block.dataset.gchOpen === '1';
    if (isOpen) {
      delete block.dataset.gchOpen;
      if (block.getBoundingClientRect().top < 72) block.scrollIntoView({ block: 'nearest' });
    } else {
      block.dataset.gchOpen = '1';
    }
    updateCodeBlockUI(block, !isOpen, Number(block.dataset.gchLines) || 0);
    updateToggleAllButton();
    scheduleScrollIndicator();
  }

  function ensureCodeMetrics(code, pre) {
    if (MM.measuredLineHeight) return;
    const csCode = getComputedStyle(code);
    const csPre = getComputedStyle(pre);
    const lh = parseFloat(csCode.lineHeight) || parseFloat(csCode.fontSize) * 1.45;
    if (lh > 8 && lh < 60) {
      MM.measuredLineHeight = lh;
      MM.measuredPrePadTop = parseFloat(csPre.paddingTop) || 12;
      updateCollapsedHeightVar();
    }
  }

  function processCodeBlock(block, isStreamingBlock, forceRecalc) {
    if (!block || block.closest('[data-testid="ice-code-block"]')) return true;
    if (!forceRecalc && !isStreamingBlock && block.dataset.gchDone === '1') return true;
    const code = block.querySelector('code[data-testid="code-content"], pre code');
    const pre = block.querySelector('pre');
    if (!code || !pre) return false;

    const text = code.textContent || '';
    const lenStr = String(text.length);
    let btn = block.querySelector('.gch-toggle-btn');

    if (!forceRecalc && block.dataset.gchLen === lenStr && (block.dataset.gchShort === '1' || btn)) {
      if (!isStreamingBlock) block.dataset.gchDone = '1';
      return true;
    }
    block.dataset.gchLen = lenStr;

    const lines = countLines(text);
    block.dataset.gchLines = String(lines);
    block.dataset.gchSpoiler = '1';

    if (lines <= CFG.lineLimit) {
      block.dataset.gchShort = '1';
      btn?.remove();
      block.querySelector('.gch-top-btn')?.remove();
      block.querySelector('.gch-line-meta')?.remove();
      block.querySelector('.gch-expand-zone')?.remove();
      if (!isStreamingBlock) block.dataset.gchDone = '1';
      return true;
    }

    delete block.dataset.gchShort;
    ensureCodeMetrics(code, pre);

    const header = block.firstElementChild;
    const buttonsBox = header?.querySelector('div');
    if (!header || !buttonsBox) return false;

    if (!header.querySelector('.gch-line-meta')) {
      const meta = document.createElement('span');
      meta.className = 'gch-line-meta';
      header.insertBefore(meta, buttonsBox);
    }

    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gch-code-btn gch-toggle-btn';
      btn.appendChild(makeSvg(ICON_EXPAND, 20, 1.75));
      btn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        toggleCodeBlock(block);
      });
      buttonsBox.insertBefore(btn, buttonsBox.firstChild);
    }

    if (!buttonsBox.querySelector('.gch-top-btn')) {
      const topBtn = document.createElement('button');
      topBtn.type = 'button';
      topBtn.className = 'gch-code-btn gch-top-btn';
      topBtn.title = t('codeTop');
      topBtn.setAttribute('aria-label', topBtn.title);
      topBtn.appendChild(makeSvg(ICON_TOP, 19, 1.75));
      topBtn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        smoothScrollToElement(block, false);
      });
      buttonsBox.insertBefore(topBtn, btn);
    }

    if (!block.querySelector('.gch-expand-zone')) {
      const zone = document.createElement('div');
      zone.className = 'gch-expand-zone';
      zone.appendChild(makeSvg(ICON_CHEVRON_DOWN, 20, 2));
      zone.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (block.dataset.gchOpen !== '1') toggleCodeBlock(block);
      });
      block.appendChild(zone);
    }

    updateCodeBlockUI(block, block.dataset.gchOpen === '1', lines);
    if (!isStreamingBlock) block.dataset.gchDone = '1';
    return true;
  }

  function processUserQuery(bubble, forceRecalc = false) {
    if (!bubble) return;
    if (!forceRecalc && bubble.dataset.gchQDone === '1') return;
    const qContent = bubble.querySelector('[data-testid="user-prompt-content"]');
    const toggle = bubble.querySelector('button[data-testid="user-prompt-collapse-toggle"]');
    if (!qContent || !toggle || toggle.getAttribute('aria-expanded') === 'true') {
      bubble.dataset.gchQDone = '1';
      return;
    }
    if (forceRecalc) delete bubble.dataset.gchQFit;
    if (qContent.clientHeight === 0) return;

    if (!MM.measuredQueryLH) {
      const probe = qContent.querySelector('p') || qContent;
      const cs = getComputedStyle(probe);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45;
      if (lh > 10 && lh < 60) {
        MM.measuredQueryLH = lh;
        updateCollapsedHeightVar();
      }
    }

    if (qContent.scrollHeight <= qContent.clientHeight + 4) bubble.dataset.gchQFit = '1';
    else delete bubble.dataset.gchQFit;
    bubble.dataset.gchQDone = '1';
  }

  function getFilePreviewBox(viewer) {
    return viewer?.querySelector(FILE_PREVIEW_SEL) || viewer?.querySelector('pre')?.parentElement || null;
  }

  function getViewerFileName(viewer) {
    const tb = viewer?.querySelector(FILE_TOOLBAR_SEL);
    const titleEl = tb?.querySelector('[title]');
    const raw = (titleEl?.getAttribute('title') || viewer?.getAttribute('aria-label') || '').trim();
    return raw || 'file.txt';
  }

  function getViewerFileKey(viewer) {
    const cid = getChatId() || 'none';
    const turnId = viewer?.closest(TURN_SEL)?.id || 'none';
    return `${cid}|${turnId}|${getViewerFileName(viewer)}`;
  }

  function extractDomPreviewText(viewer) {
    const box = getFilePreviewBox(viewer);
    if (!box) return '';
    const pres = box.querySelectorAll('pre');
    if (pres.length === 1) return pres[0].textContent || '';
    if (pres.length > 1) {
      let out = '';
      for (let i = 0; i < pres.length; i++) {
        const chunk = pres[i].textContent || '';
        if (i > 0 && out && !out.endsWith('\n') && !chunk.startsWith('\n')) out += '\n';
        out += chunk;
      }
      return out;
    }
    const ta = box.querySelector('textarea');
    if (ta) return ta.value || '';
    const tbl = box.querySelector('table');
    if (tbl) {
      const rows = [];
      for (const tr of tbl.querySelectorAll('tr')) {
        const cells = Array.from(tr.querySelectorAll('th, td'), (c) => (c.textContent || '').replace(/\s+/g, ' ').trim());
        if (cells.length) rows.push(cells.join('\t'));
      }
      return rows.join('\n');
    }
    return box.textContent || '';
  }

  function probeViewerReactForDownload(viewer, domText) {
    const out = { fullText: null, downloadUrl: '', urlKeys: [] };
    const head = domText && domText.length >= 40 ? domText.slice(0, 48) : '';
    const seen = new WeakSet();
    let visited = 0;
    const skipUrlRe = /(drive-thirdparty\.googleusercontent\.com|gstatic\.com\/lamda|gstatic\.com\/bg3|fonts\.g|favicon|ogw\/)/i;

    const scanVal = (val, depth, keyName) => {
      if ((out.fullText && out.downloadUrl) || visited > 220 || !val) return;
      if (typeof val === 'string') {
        if (!out.fullText && head && val.length > domText.length + 100 && val.startsWith(head)) {
          out.fullText = val;
        } else if (!out.downloadUrl && val.length > 12 && isAllowedFileUrl(val) && !skipUrlRe.test(val)) {
          if (/download|export|file|content|media|contribution|senna|artifact|blob:/i.test(`${keyName || ''} ${val}`)) {
            out.downloadUrl = val;
            if (keyName) out.urlKeys.push(keyName);
          }
        }
        return;
      }
      if (depth >= 4 || typeof val !== 'object') return;
      if (val instanceof Node || val === window) return;
      if (seen.has(val)) return;
      seen.add(val);
      visited++;
      if (Array.isArray(val)) {
        for (let i = 0; i < Math.min(val.length, 24); i++) scanVal(val[i], depth + 1, keyName);
        return;
      }
      let keys;
      try { keys = Object.keys(val); } catch { return; }
      for (let i = 0; i < Math.min(keys.length, 36); i++) {
        const k = keys[i];
        if (k === 'children' || k === '_owner' || k === 'return' || k === 'sibling' || k === 'child' || k === 'stateNode') continue;
        try { scanVal(val[k], depth + 1, k); } catch {}
      }
    };

    try {
      const expBtn = viewer.querySelector(dtSel('viewer-export-button'));
      for (const el of [expBtn, viewer, getFilePreviewBox(viewer)]) {
        if (!el) continue;
        const own = Object.keys(el);
        const pKey = own.find((k) => k.startsWith('__reactProps$'));
        if (pKey) scanVal(el[pKey], 0, 'props');
        const fKey = own.find((k) => k.startsWith('__reactFiber$'));
        let fib = fKey ? el[fKey] : null;
        let hops = 0;
        while (fib && hops < 14 && !(out.fullText && out.downloadUrl)) {
          if (fib.memoizedProps) scanVal(fib.memoizedProps, 0, 'mProps');
          let st = fib.memoizedState;
          let sHops = 0;
          while (st && sHops < 6 && !(out.fullText && out.downloadUrl)) {
            if (st.memoizedState !== undefined) scanVal(st.memoizedState, 0, 'mState');
            st = st.next;
            sHops++;
          }
          fib = fib.return;
          hops++;
        }
      }
    } catch {}
    return out;
  }

  function parseContentLengthFromHeaders(raw) {
    if (!raw) return 0;
    const s = String(raw);
    if (/^\d+$/.test(s.trim())) return Number(s.trim()) || 0;
    const m = s.match(/^content-length\s*:\s*(\d+)/im);
    return m ? (Number(m[1]) || 0) : 0;
  }

  async function resolveCapturedFilePayload(cap, { maxAutoBytes = FILE_AUTO_MAX_BYTES, userInitiated = false, wantBlob = false } = {}) {
    if (!cap) return null;
    if (!wantBlob && cap.text) {
      const bytes = cap.bytes || new Blob([cap.text]).size;
      if (!userInitiated && bytes >= maxAutoBytes) return { tooLarge: true, bytes, text: cap.text, url: cap.url || '', via: cap.via || 'text' };
      return { text: cap.text, bytes, via: cap.via || 'text' };
    }
    if (cap.blob) {
      const bytes = cap.blob.size || 0;
      if (!userInitiated && bytes >= maxAutoBytes) return { tooLarge: true, bytes, blob: cap.blob, url: cap.url || '', via: cap.via || 'blob' };
      if (wantBlob) return { blob: cap.blob, bytes, via: cap.via || 'blob' };
      const text = await cap.blob.text();
      return { text, bytes: bytes || text.length, via: cap.via || 'blob' };
    }
    if (cap.url) {
      if (!userInitiated && !cap.url.startsWith('blob:')) {
        try {
          const hdrs = await fetchImageRawBlob(cap.url, true);
          const cl = parseContentLengthFromHeaders(hdrs);
          if (cl >= maxAutoBytes) return { tooLarge: true, bytes: cl, url: cap.url, via: cap.via || 'head' };
        } catch {}
      }
      const blob = await fetchImageRawBlob(cap.url, false);
      const bytes = blob?.size || 0;
      if (!userInitiated && bytes >= maxAutoBytes) return { tooLarge: true, bytes, blob, url: cap.url, via: cap.via || 'url' };
      if (wantBlob) return { blob, bytes, via: cap.via || 'url' };
      const text = await blob.text();
      return { text, bytes: bytes || text.length, via: cap.via || 'url' };
    }
    return null;
  }

  function findExportMenuItems(excludeSet = null) {
    const out = [];
    const seen = new Set();
    const sel = '[role="menu"] :is([role="menuitem"], [role="menuitemradio"], button, a), [role="listbox"] [role="option"]';
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el) || (excludeSet && excludeSet.has(el))) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        seen.add(el);
        out.push(el);
      }
    }
    return out;
  }

  async function captureGeneratedFileViaExport(viewer, domText = '') {
    const expBtn = viewer?.querySelector(dtSel('viewer-export-button'));
    if (!expBtn) {
      if (viewer) viewer.dataset.gchFileDiag = 'noExp';
      return null;
    }
    while (VAULT.fileCaptureBusy) await sleepMs(120);
    VAULT.fileCaptureBusy = true;

    const pw = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const pdoc = pw.document || document;
    const origCreateObj = pw.URL?.createObjectURL;
    const origAnchorClick = pw.HTMLAnchorElement?.prototype?.click;
    const origWinOpen = pw.open;
    const origFetch = pw.fetch;
    const blobByUrl = new Map();
    const head = domText && domText.length >= 40 ? domText.slice(0, 48) : '';
    let captured = null;
    let resolveCap = null;
    let iframeObs = null;
    let docClickCapture = null;
    const capPromise = new Promise((r) => { resolveCap = r; });
    const doneCap = (val) => {
      if (captured || !val) return;
      captured = val;
      if (resolveCap) { resolveCap(val); resolveCap = null; }
    };

    const dlRe = /(download|скачать|загрузить|сохранить|завантажити|herunterladen|descargar|下载|télécharger)/i;
    const dlExcludeRe = /(google\s*(drive|диск|docs|документ|sheets|таблиц)|в\s+документы|в\s+таблиц|на\s+(google\s*)?диск|to\s+(google\s*)?(drive|docs|sheets)|colab)/i;
    const dlIconRe = /(download|arrow_circle_down|save_alt|file_save|vertical_align_bottom)/i;
    document.body?.classList.add('gch-silent-menu');

    try {
      const prevItems = new Set(findExportMenuItems());
      expBtn.click();
      await sleepMs(90);
      let items = findExportMenuItems(prevItems);
      if (!items.length && expBtn.getAttribute('aria-expanded') !== 'true') {
        expBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        expBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        expBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        expBtn.click();
      }
      const t0 = Date.now();
      while (!items.length && Date.now() - t0 < 1400) {
        await sleepMs(50);
        items = findExportMenuItems(prevItems);
      }
      if (!items.length) {
        viewer.dataset.gchFileDiag = `noMenu(exp:${expBtn.getAttribute('aria-expanded')})`;
        closeAnyOverlayMenu();
        return null;
      }

      const dlItem = items.find((el) => {
        if (isMenuItemLocked(el)) return false;
        const txt = getMenuItemCleanText(el);
        if (dlExcludeRe.test(txt)) return false;
        return Array.from(el.querySelectorAll('span')).some((s) => dlIconRe.test((s.textContent || '').trim()));
      }) || items.find((el) => {
        if (isMenuItemLocked(el)) return false;
        const txt = getMenuItemCleanText(el);
        return !dlExcludeRe.test(txt) && dlRe.test(txt);
      });
      if (!dlItem) {
        viewer.dataset.gchFileDiag = `noDl[${items.slice(0, 4).map((x) => getMenuItemCleanText(x).slice(0, 18)).join('|')}]`;
        closeAnyOverlayMenu();
        return null;
      }

      // Direct <a href> inside menu item?
      const directA = dlItem.tagName === 'A' ? dlItem : dlItem.querySelector('a[href]');
      const directHref = directA ? (directA.getAttribute('href') || directA.href || '') : '';
      if (directHref && /^(https?:|blob:|\/)/i.test(directHref) && !directHref.endsWith('#')) {
        viewer.dataset.gchFileDiag = 'ok:menuHref';
        closeAnyOverlayMenu();
        return { url: directHref, via: 'menuHref' };
      }

      if (origCreateObj) {
        pw.URL.createObjectURL = function (obj) {
          const u = origCreateObj.apply(this, arguments);
          if (obj && typeof obj.size === 'number' && typeof obj.text === 'function') blobByUrl.set(u, obj);
          return u;
        };
      }
      if (origAnchorClick) {
        pw.HTMLAnchorElement.prototype.click = function () {
          const href = this.getAttribute('href') || this.href || '';
          if (href && /^(https?:|blob:|data:|\/)/i.test(href) && !href.endsWith('#')) {
            doneCap({ url: href, blob: blobByUrl.get(href) || null, filename: this.download || '', via: 'aClick' });
            return;
          }
          return origAnchorClick.apply(this, arguments);
        };
      }
      docClickCapture = (e) => {
        if (e.isTrusted) return;
        const a = e.target?.closest?.('a[href]');
        if (!a) return;
        const href = a.getAttribute('href') || a.href || '';
        if (href && /^(https?:|blob:|data:|\/)/i.test(href) && !href.endsWith('#')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          doneCap({ url: href, blob: blobByUrl.get(href) || null, filename: a.download || '', via: 'docA' });
        }
      };
      pdoc.addEventListener('click', docClickCapture, true);

      iframeObs = new MutationObserver((muts) => {
        for (const m of muts) {
          for (const node of m.addedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.tagName === 'IFRAME') {
              const src = node.getAttribute('src') || node.src || '';
              if (src && /^(https?:|blob:)/i.test(src)) {
                doneCap({ url: src, blob: blobByUrl.get(src) || null, via: 'iframe' });
                try { node.remove(); } catch {}
                return;
              }
            }
          }
        }
      });
      iframeObs.observe(pdoc.documentElement, { childList: true, subtree: true });

      if (origWinOpen) {
        pw.open = function (u) {
          if (typeof u === 'string' && /^(https?:|blob:|\/)/i.test(u)) {
            doneCap({ url: u, blob: blobByUrl.get(u) || null, via: 'winOpen' });
            return null;
          }
          return origWinOpen.apply(this, arguments);
        };
      }
      if (origFetch) {
        pw.fetch = function (input) {
          const p = origFetch.apply(this, arguments);
          try {
            const reqUrl = typeof input === 'string' ? input : (input?.url || '');
            p.then((res) => {
              if (!res || captured) return;
              const cd = res.headers?.get?.('content-disposition') || '';
              if (cd && /attachment/i.test(cd)) {
                res.clone().blob().then((b) => { if (b?.size > 0) doneCap({ url: reqUrl, blob: b, via: 'fetchCD' }); }).catch(() => {});
                return;
              }
              if (head && /download|export|file|content|media|contribution|googleusercontent|googleapis|batchexecute/i.test(reqUrl)) {
                res.clone().text().then((txt) => {
                  if (txt && txt.length > domText.length + 100 && txt.startsWith(head)) {
                    doneCap({ url: reqUrl, text: txt, bytes: new Blob([txt]).size, via: 'fetchTxt' });
                  }
                }).catch(() => {});
              }
            }).catch(() => {});
          } catch {}
          return p;
        };
      }

      dlItem.click();
      const timeoutP = sleepMs(6500).then(() => null);
      const res = await Promise.race([capPromise, timeoutP]);
      if (res) viewer.dataset.gchFileDiag = `ok:${res.via || 'cap'}`;
      else viewer.dataset.gchFileDiag = `timeout(dl:${getMenuItemCleanText(dlItem).slice(0, 16)})`;
      return res;
    } catch (err) {
      viewer.dataset.gchFileDiag = `err:${String(err?.message || err).slice(0, 32)}`;
      recordDbgErr('fileCap', err);
      return null;
    } finally {
      if (iframeObs) iframeObs.disconnect();
      if (docClickCapture) pdoc.removeEventListener('click', docClickCapture, true);
      if (origCreateObj) pw.URL.createObjectURL = origCreateObj;
      if (origAnchorClick) pw.HTMLAnchorElement.prototype.click = origAnchorClick;
      if (origWinOpen) pw.open = origWinOpen;
      if (origFetch) pw.fetch = origFetch;
      closeAnyOverlayMenu();
      await sleepMs(60);
      document.body?.classList.remove('gch-silent-menu');
      VAULT.fileCaptureBusy = false;
    }
  }

  function getFileToolbarHost(viewer) {
    const toolbar = viewer?.querySelector(FILE_TOOLBAR_SEL) || null;
    if (!toolbar) return { toolbar: null, anchor: null, btnHost: null };
    let anchor = toolbar.querySelector(FILE_ANCHOR_SEL);
    while (anchor && anchor.parentElement && anchor.parentElement !== toolbar && anchor.parentElement.tagName === 'SPAN') {
      anchor = anchor.parentElement;
    }
    return { toolbar, anchor, btnHost: anchor?.parentElement || toolbar };
  }

  function mountFullFileBody(viewer, preview, text) {
    if (!viewer) return null;
    const livePrev = preview?.isConnected ? preview : getFilePreviewBox(viewer);
    const tb = viewer.querySelector(FILE_TOOLBAR_SEL);
    const host = livePrev?.parentElement || tb?.parentElement || viewer;
    if (!host) return null;
    let fullBox = viewer.querySelector('.gch-file-full-body');
    if (!fullBox) {
      fullBox = document.createElement('div');
      fullBox.className = 'gch-file-full-body';
      fullBox.dataset.gchFileBody = '1';
      const pre = document.createElement('pre');
      const codeEl = document.createElement('code');
      pre.appendChild(codeEl);
      fullBox.appendChild(pre);
    }
    if (livePrev?.parentElement) {
      if (fullBox.parentElement !== livePrev.parentElement) livePrev.insertAdjacentElement('afterend', fullBox);
      delete livePrev.dataset.gchFileBody;
    } else if (tb?.parentElement) {
      if (fullBox.parentElement !== tb.parentElement) tb.insertAdjacentElement('afterend', fullBox);
    } else if (!fullBox.isConnected) {
      host.appendChild(fullBox);
    }
    const codeEl = fullBox.querySelector('pre code');
    if (codeEl && codeEl.textContent !== text) codeEl.textContent = text;
    viewer.dataset.gchFileHidePreview = '1';
    return fullBox;
  }

  function ensureFileExpandControls(viewer, toolbar, btnHost, anchor, bodyBox, lines) {
    if (lines <= CFG.lineLimit) {
      viewer.dataset.gchShort = '1';
      toolbar.querySelector('.gch-toggle-btn')?.remove();
      toolbar.querySelector('.gch-top-btn')?.remove();
      bodyBox.querySelector('.gch-expand-zone')?.remove();
      return;
    }
    delete viewer.dataset.gchShort;
    const pre = bodyBox.querySelector('pre');
    ensureCodeMetrics(pre?.querySelector('code') || pre || bodyBox.firstElementChild || bodyBox, pre || bodyBox);

    const copyBtnEl = toolbar.querySelector('.gch-file-copy-btn');
    if (!toolbar.querySelector('.gch-toggle-btn')) {
      const tBtn = document.createElement('button');
      tBtn.type = 'button';
      tBtn.className = 'gch-code-btn gch-toggle-btn';
      tBtn.appendChild(makeSvg(ICON_EXPAND, 19, 1.75));
      tBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFileViewer(viewer);
      });
      btnHost.insertBefore(tBtn, copyBtnEl || anchor || null);
    }
    if (!toolbar.querySelector('.gch-top-btn')) {
      const topBtn = document.createElement('button');
      topBtn.type = 'button';
      topBtn.className = 'gch-code-btn gch-top-btn';
      topBtn.title = t('codeTop');
      topBtn.setAttribute('aria-label', topBtn.title);
      topBtn.appendChild(makeSvg(ICON_TOP, 18, 1.75));
      topBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        smoothScrollToElement(viewer, false);
      });
      btnHost.insertBefore(topBtn, toolbar.querySelector('.gch-toggle-btn') || copyBtnEl || null);
    }
    if (!bodyBox.querySelector('.gch-expand-zone')) {
      const zone = document.createElement('div');
      zone.className = 'gch-expand-zone';
      zone.appendChild(makeSvg(ICON_CHEVRON_DOWN, 20, 2));
      zone.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (viewer.dataset.gchOpen !== '1') toggleFileViewer(viewer);
      });
      bodyBox.appendChild(zone);
    }
  }

  function updateFileViewerUI(viewer, open, lines) {
    const state = viewer.dataset.gchFileState || 'ready';
    const meta = viewer.querySelector('.gch-file-meta');
    const copyBtn = viewer.querySelector('.gch-file-copy-btn');
    const loadBtn = viewer.querySelector('.gch-file-load-btn');
    const btn = viewer.querySelector('.gch-toggle-btn');
    const zone = viewer.querySelector('.gch-expand-zone');

    if (state === 'loading') {
      if (meta) meta.textContent = `· ${t('fileLoading')}`;
      if (loadBtn) loadBtn.disabled = true;
      return;
    }
    if (state === 'large') {
      const kb = Number(viewer.dataset.gchFileKb) || 0;
      if (meta) meta.textContent = kb > 0 ? `· ${kb} KB` : `· ${t('fileLargeHint')}`;
      if (loadBtn) {
        loadBtn.disabled = false;
        loadBtn.textContent = kb > 0 ? `${t('fileLoadBtn')} (${kb} KB)` : t('fileLoadBtn');
      }
      if (copyBtn && !copyBtn.classList.contains('gch-copied')) {
        copyBtn.title = t('copyPreviewTip');
        copyBtn.setAttribute('aria-label', copyBtn.title);
        const lbl = copyBtn.querySelector('span');
        if (lbl) lbl.textContent = t('copyFile');
      }
      return;
    }

    loadBtn?.remove();
    const countText = formatLines(lines);
    const expandLabel = `${t('fileExp')} (${countText})`;
    if (btn) {
      const path = btn.querySelector('path');
      if (path) path.setAttribute('d', open ? ICON_COLLAPSE : ICON_EXPAND);
      btn.classList.toggle('gch-open', open);
      const label = open ? t('fileCol') : expandLabel;
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    if (meta) {
      meta.textContent = `· ${countText}`;
      meta.title = '';
    }
    if (copyBtn && !copyBtn.classList.contains('gch-copied')) {
      copyBtn.title = t('copyFileTip');
      copyBtn.setAttribute('aria-label', copyBtn.title);
      const lbl = copyBtn.querySelector('span');
      if (lbl) lbl.textContent = t('copyFile');
    }
    if (zone) {
      zone.title = expandLabel;
      zone.setAttribute('aria-label', expandLabel);
    }
  }

  function showLargeFileManualUI(viewer, toolbar, btnHost, anchor, fileKey, bytes = 0) {
    viewer.dataset.gchFileState = 'large';
    if (bytes > 0) viewer.dataset.gchFileHidePreview = '1';
    else delete viewer.dataset.gchFileHidePreview;
    viewer.dataset.gchFileKb = bytes > 0 ? String(Math.round(bytes / 1024)) : '0';
    viewer.dataset.gchShort = '1';
    viewer.querySelector('.gch-file-full-body')?.remove();
    toolbar.querySelector('.gch-toggle-btn')?.remove();
    toolbar.querySelector('.gch-top-btn')?.remove();

    const copyBtn = toolbar.querySelector('.gch-file-copy-btn');
    let loadBtn = toolbar.querySelector('.gch-file-load-btn');
    if (!loadBtn) {
      loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'gch-file-load-btn';
      loadBtn.title = t('fileLoadTip');
      loadBtn.setAttribute('aria-label', loadBtn.title);
      loadBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hydrateGeneratedFile(viewer, fileKey, getViewerFileName(viewer), { userInitiated: true });
      });
      btnHost.insertBefore(loadBtn, copyBtn || anchor || null);
    }
    updateFileViewerUI(viewer, false, 0);
  }

  function applyFullFileToViewer(viewer, text, bytes = 0, explicitLines = 0, syncGlobal = false) {
    if (!viewer?.isConnected || typeof text !== 'string') return;
    const lines = explicitLines || countLines(text);
    viewer.dataset.gchFileState = 'ready';
    viewer.dataset.gchFileFull = '1';
    viewer.dataset.gchFileLines = String(lines);
    viewer.dataset.gchFileKb = String(Math.round((bytes || text.length) / 1024));
    viewer.dataset.gchFileLen = `full:${text.length}`;
    const { toolbar, anchor, btnHost } = getFileToolbarHost(viewer);
    const fullBox = mountFullFileBody(viewer, getFilePreviewBox(viewer), text);
    if (fullBox && toolbar) ensureFileExpandControls(viewer, toolbar, btnHost, anchor, fullBox, lines);
    updateFileViewerUI(viewer, viewer.dataset.gchOpen === '1', lines);
    if (syncGlobal) updateToggleAllButton();
  }

  async function hydrateGeneratedFile(viewer, fileKey, fileName, { userInitiated = false } = {}) {
    if (!viewer?.isConnected) return null;
    const { toolbar, anchor, btnHost } = getFileToolbarHost(viewer);
    const preview = getFilePreviewBox(viewer);
    if (!toolbar || !preview) return null;

    const cached = VAULT.fileMem.get(fileKey) || await loadFileFromVault(fileKey);
    if (cached?.text && viewer.isConnected) {
      applyFullFileToViewer(viewer, cached.text, cached.bytes || cached.text.length, cached.lines || 0, true);
      return cached.text;
    }

    viewer.dataset.gchFileState = 'loading';
    viewer.dataset.gchFileHidePreview = '1';
    updateFileViewerUI(viewer, false, 0);

    try {
      let resolved = null;
      const pending = VAULT.filePendingLarge.get(fileKey);
      if (userInitiated && pending) {
        resolved = await resolveCapturedFilePayload(pending, { userInitiated: true });
        if (resolved?.text) VAULT.filePendingLarge.delete(fileKey);
      }
      if (!resolved) {
        const domText = extractDomPreviewText(viewer);
        const probed = probeViewerReactForDownload(viewer, domText);
        if (probed.fullText) {
          resolved = { text: probed.fullText, bytes: new Blob([probed.fullText]).size };
        } else if (probed.downloadUrl) {
          try {
            resolved = await resolveCapturedFilePayload({ url: probed.downloadUrl }, { maxAutoBytes: FILE_AUTO_MAX_BYTES, userInitiated });
          } catch {}
        }
      }
      if (!resolved) {
        const cap = await captureGeneratedFileViaExport(viewer, extractDomPreviewText(viewer));
        if (cap) resolved = await resolveCapturedFilePayload(cap, { maxAutoBytes: FILE_AUTO_MAX_BYTES, userInitiated });
      }

      if (!viewer.isConnected) return null;

      if (resolved?.tooLarge) {
        VAULT.filePendingLarge.set(fileKey, { blob: resolved.blob || null, text: resolved.text || '', url: resolved.url || '', bytes: resolved.bytes || 0 });
        capMap(VAULT.filePendingLarge, 24);
        const hostNow = getFileToolbarHost(viewer);
        if (hostNow.toolbar) showLargeFileManualUI(viewer, hostNow.toolbar, hostNow.btnHost, hostNow.anchor, fileKey, resolved.bytes || 0);
        return null;
      }

      if (resolved?.text) {
        const lines = countLines(resolved.text);
        const rec = {
          key: fileKey,
          chatId: getChatId() || 'none',
          turnId: viewer.closest(TURN_SEL)?.id || 'none',
          fileName,
          text: resolved.text,
          bytes: resolved.bytes || resolved.text.length,
          lines,
          updatedAt: Date.now(),
        };
        await saveFileToVault(rec);
        if (!viewer.isConnected) return resolved.text;
        applyFullFileToViewer(viewer, resolved.text, rec.bytes, lines, true);
        return resolved.text;
      }

      const hostFail = getFileToolbarHost(viewer);
      if (hostFail.toolbar) showLargeFileManualUI(viewer, hostFail.toolbar, hostFail.btnHost, hostFail.anchor, fileKey, 0);
      if (userInitiated) {
        const diag = viewer.dataset.gchFileDiag || '';
        showDbgNotice(diag ? `${t('toastPreviewCopied')} (${diag})` : t('toastPreviewCopied'), 4200);
      }
      return null;
    } catch (err) {
      const errMsg = String(err?.message || err).slice(0, 48);
      if (viewer) viewer.dataset.gchFileDiag = `hydErr:${errMsg.slice(0, 36)}`;
      recordDbgErr('hydrateFile', err);
      if (viewer.isConnected) {
        const hostErr = getFileToolbarHost(viewer);
        if (hostErr.toolbar) showLargeFileManualUI(viewer, hostErr.toolbar, hostErr.btnHost, hostErr.anchor, fileKey, 0);
      }
      if (userInitiated) showDbgNotice(`${t('toastPreviewCopied')} (${errMsg})`, 4200);
      return null;
    }
  }

  function toggleFileViewer(viewer) {
    const isOpen = viewer.dataset.gchOpen === '1';
    if (isOpen) {
      delete viewer.dataset.gchOpen;
      if (viewer.getBoundingClientRect().top < 72) viewer.scrollIntoView({ block: 'nearest' });
    } else {
      viewer.dataset.gchOpen = '1';
    }
    updateFileViewerUI(viewer, !isOpen, Number(viewer.dataset.gchFileLines) || 0);
    updateToggleAllButton();
    scheduleScrollIndicator();
  }

  function isDomTextTruncated(txt) {
    if (!txt) return false;
    if (txt.length >= 99_500) return true;
    return txt.length >= 30_000 && new Blob([txt]).size >= 98_000;
  }

  function processFileViewer(viewer, forceRecalc = false) {
    if (!viewer) return;
    const { toolbar, anchor, btnHost } = getFileToolbarHost(viewer);
    const preview = getFilePreviewBox(viewer);
    if (!toolbar || !preview) return;
    const domText = extractDomPreviewText(viewer);
    if (!domText.length) return;

    const fileName = getViewerFileName(viewer);
    const fileKey = getViewerFileKey(viewer);
    const isTruncatedDom = isDomTextTruncated(domText);
    const cachedFull = VAULT.fileMem.get(fileKey);
    const hasBtn = Boolean(toolbar.querySelector('.gch-file-copy-btn'));
    const curState = viewer.dataset.gchFileState || '';

    const hasBodyEl = Boolean(viewer.querySelector('[data-gch-file-body="1"]'));
    const needToggleBtn = (Number(viewer.dataset.gchFileLines) || 0) > CFG.lineLimit && !toolbar.querySelector('.gch-toggle-btn');
    if (!forceRecalc && hasBtn && hasBodyEl && !needToggleBtn) {
      if (curState === 'loading' || curState === 'large') return;
      if (cachedFull && viewer.dataset.gchFileLen === `full:${cachedFull.text.length}`) return;
      if (!isTruncatedDom && viewer.dataset.gchFileLen === `dom:${domText.length}`) return;
    }
    if (!forceRecalc && hasBtn && (curState === 'loading' || curState === 'large')) return;

    viewer.dataset.gchFileSpoiler = '1';
    const isFullScreen = Boolean(viewer.closest('[data-full-screen="true"], [role="dialog"]'));
    if (isFullScreen) viewer.dataset.gchOpen = '1';

    if (!toolbar.querySelector('.gch-file-meta')) {
      const meta = document.createElement('span');
      meta.className = 'gch-file-meta';
      btnHost.insertBefore(meta, anchor || btnHost.firstChild);
    }

    if (!hasBtn) {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'gch-file-copy-btn';
      const iconSvg = makeSvg(ICON_COPY, 15, 1.85);
      const labelEl = document.createElement('span');
      labelEl.textContent = t('copyFile');
      copyBtn.append(iconSvg, labelEl);
      let resetTimer = 0;
      copyBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const k = getViewerFileKey(viewer);
        let textToCopy = VAULT.fileMem.get(k)?.text || '';
        if (!textToCopy) {
          const domNow = extractDomPreviewText(viewer);
          if (!isDomTextTruncated(domNow)) textToCopy = domNow;
          else textToCopy = await hydrateGeneratedFile(viewer, k, getViewerFileName(viewer), { userInitiated: true }) || '';
        }
        if (!textToCopy) return;
        await copyToClipboard(textToCopy);
        setStatus(t('toastFileCopied'), 2200);
        copyBtn.classList.add('gch-copied');
        const path = iconSvg.querySelector('path');
        if (path) path.setAttribute('d', ICON_CHECK);
        labelEl.textContent = t('fileCopied');
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          copyBtn.classList.remove('gch-copied');
          if (path) path.setAttribute('d', ICON_COPY);
          labelEl.textContent = t('copyFile');
        }, 1500);
      });
      btnHost.insertBefore(copyBtn, anchor || null);
    }

    const fsBtn = toolbar.querySelector(FILE_FS_SEL);
    if (fsBtn && fsBtn.dataset.gchFsHook !== '1') {
      fsBtn.dataset.gchFsHook = '1';
      fsBtn.addEventListener('click', () => {
        viewer.dataset.gchOpen = '1';
        updateFileViewerUI(viewer, true, Number(viewer.dataset.gchFileLines) || 0);
      });
    }

    if (isTruncatedDom) {
      if (cachedFull?.text) {
        applyFullFileToViewer(viewer, cachedFull.text, cachedFull.bytes || cachedFull.text.length, cachedFull.lines || 0, false);
      } else if (viewer.dataset.gchFileAutoTried !== fileKey) {
        viewer.dataset.gchFileAutoTried = fileKey;
        hydrateGeneratedFile(viewer, fileKey, fileName, { userInitiated: false });
      }
      return;
    }

    // Non-truncated (<100 KB): full text is already in DOM preview
    delete viewer.dataset.gchFileHidePreview;
    viewer.querySelector('.gch-file-full-body')?.remove();
    preview.dataset.gchFileBody = '1';
    const lines = countLines(domText);
    viewer.dataset.gchFileState = 'ready';
    viewer.dataset.gchFileFull = '1';
    viewer.dataset.gchFileLines = String(lines);
    viewer.dataset.gchFileKb = String(Math.round(domText.length / 1024));
    viewer.dataset.gchFileLen = `dom:${domText.length}`;
    if (!cachedFull) {
      const turnIdNow = viewer.closest(TURN_SEL)?.id || 'none';
      const cidNow = getChatId() || 'none';
      loadFileFromVault(fileKey).then((existing) => {
        if (existing?.text === domText) return;
        saveFileToVault({
          key: fileKey,
          chatId: cidNow,
          turnId: turnIdNow,
          fileName,
          text: domText,
          bytes: domText.length,
          lines,
          updatedAt: Date.now(),
        });
      });
    }
    ensureFileExpandControls(viewer, toolbar, btnHost, anchor, preview, lines);
    updateFileViewerUI(viewer, viewer.dataset.gchOpen === '1', lines);
  }

  function getFileChipToggleKey(el, forceNoTurn = false) {
    const cid = getChatId() || 'none';
    const turnId = forceNoTurn ? 'none' : (el?.closest?.(TURN_SEL)?.id || 'none');
    const aria = (el?.getAttribute?.('aria-label') || '').trim();
    const name = aria || (el?.querySelector?.('[data-test-id="file-name"]')?.textContent || '').trim() || 'file';
    return `${cid}|${turnId}|${name.toLowerCase()}`;
  }

  function isFileChipUserClosed(el, key = '') {
    const k = key || getFileChipToggleKey(el);
    return VAULT.fileUserClosed.has(k) || VAULT.fileUserClosed.has(getFileChipToggleKey(el, true));
  }

  function scheduleAutoOpenChips(delayMs = 180) {
    if (VAULT.fileAutoTimer || MM.batchIndexJob || MM.activeHistoryJob || HIST.mode) return;
    VAULT.fileAutoTimer = setTimeout(() => {
      VAULT.fileAutoTimer = 0;
      const sc = MM.scrollerEl?.isConnected ? MM.scrollerEl : getScroller();
      if (sc) autoOpenFileChips(sc);
    }, delayMs);
  }

  function autoOpenFileChips(root = document) {
    if (!root?.querySelectorAll || MM.batchIndexJob || MM.activeHistoryJob || HIST.mode) return;
    const sc = MM.scrollerEl?.isConnected ? MM.scrollerEl : getScroller();
    if (!sc) return;
    const chips = root.querySelectorAll(FILE_CHIP_SEL);
    if (!chips.length) return;

    const sRect = sc.getBoundingClientRect();
    const allTurns = sc.querySelectorAll(TURN_SEL);
    const recentTurns = new Set(Array.from(allTurns).slice(-2));
    let openedOne = false;

    for (const chip of chips) {
      if (chip.dataset.gchAutoOpen === '1') continue;
      const key = getFileChipToggleKey(chip);
      if (VAULT.fileAutoOpened.has(key) || isFileChipUserClosed(chip, key)) continue;
      const openBtn = chip.querySelector(FILE_OPEN_BTN_SEL);
      if (!openBtn || openBtn.disabled || openBtn.getAttribute('aria-disabled') === 'true') continue;

      const turn = chip.closest(TURN_SEL);
      const isRecent = Boolean(turn && recentTurns.has(turn));
      if (!isRecent) {
        const r = chip.getBoundingClientRect();
        if (r.height <= 0 || r.top < sRect.top - 40 || r.top > sRect.bottom + 260) continue;
      }

      if (VAULT.fileCaptureBusy) {
        scheduleAutoOpenChips(450);
        return;
      }
      if (openedOne) {
        scheduleAutoOpenChips(260);
        return;
      }

      const prevFocus = document.activeElement;
      const restoreFocus = Boolean(prevFocus && (prevFocus.isContentEditable || prevFocus.tagName === 'TEXTAREA' || prevFocus.tagName === 'INPUT'));
      chip.dataset.gchAutoOpen = '1';
      VAULT.fileAutoOpened.add(key);
      openBtn.click();
      if (restoreFocus && prevFocus.isConnected && document.activeElement !== prevFocus) {
        try { prevFocus.focus({ preventScroll: true }); } catch {}
      }

      const scope = turn || document;
      setTimeout(() => processFileViewers(scope, false), 110);
      setTimeout(() => processFileViewers(scope, false), 380);
      setTimeout(() => processFileViewers(scope, false), 950);
      openedOne = true;
    }
  }

  function isCanvasExportButton(btn) {
    if (!btn || btn.tagName !== 'BUTTON') return false;
    if (btn.closest('#gch-minimap, #gch-mm-tip, #gch-trash-menu, bard-sidenav, [data-test-id="side-nav"], [data-chat-composer-dock]')) return false;
    if (btn.closest(FILE_VIEWER_SEL)) return false;
    if (btn.matches(dtSel('viewer-export-button'))) return true;
    if (btn.getAttribute('aria-haspopup') !== 'menu') return false;
    for (const sp of btn.querySelectorAll('span')) {
      const iconTxt = (sp.textContent || '').trim();
      if (iconTxt === 'file_export' || iconTxt === 'export_notes') return true;
    }
    const clean = getMenuItemCleanText(btn);
    return /^(экспортировать|export|експортувати|exportieren|exportar|导出|exporter)$/i.test(clean);
  }

  function findCanvasToolbarAndViewer(expBtn) {
    let anchor = expBtn;
    while (anchor.parentElement && anchor.parentElement.tagName === 'SPAN') anchor = anchor.parentElement;
    const viewerIconRe = /^(expand_content|open_in_full|fullscreen|close|undo|redo|cloud_done|ios_share|share)$/;
    let toolbar = null;
    let cur = anchor.parentElement;
    for (let d = 0; d < 5 && cur && cur !== document.body; d++) {
      if (cur.matches('article, main, [data-chat-scrollport]')) break;
      const btns = cur.querySelectorAll('button');
      if (btns.length >= 2 && btns.length <= 14) {
        let hasSiblingIcon = false;
        for (const b of btns) {
          if (b === expBtn) continue;
          const aria = b.getAttribute('aria-label') || '';
          if (/(close|закрыть|fullscreen|полноэкран|undo|отмен|redo|повтор|share|поделиться)/i.test(aria)) {
            hasSiblingIcon = true;
            break;
          }
          for (const sp of b.querySelectorAll('span')) {
            if (viewerIconRe.test((sp.textContent || '').trim())) { hasSiblingIcon = true; break; }
          }
          if (hasSiblingIcon) break;
        }
        if (hasSiblingIcon) {
          const r = cur.getBoundingClientRect();
          if (r.height === 0 || r.height <= 96) {
            toolbar = cur;
            if (cur.children.length >= 2 && cur.firstElementChild && !cur.firstElementChild.contains(expBtn)) break;
          }
        }
      }
      cur = cur.parentElement;
    }
    if (!toolbar) return null;

    let viewer = null;
    let vCur = toolbar.parentElement;
    const bodySel = '.cm-editor, .cm-content, .ProseMirror, [contenteditable="true"], [role="textbox"], textarea, pre, code';
    for (let d = 0; d < 6 && vCur && vCur !== document.body; d++) {
      if (vCur.matches('article, main, [data-chat-scrollport], section[data-test-id="model-response"]')) break;
      const bodyHit = Array.from(vCur.querySelectorAll(bodySel)).find((el) => !toolbar.contains(el));
      if (bodyHit) {
        viewer = vCur;
        break;
      }
      const otherKids = Array.from(vCur.children).filter((ch) => ch !== toolbar && !ch.contains(toolbar));
      if (otherKids.some((ch) => (ch.textContent || '').trim().length >= 8)) {
        viewer = vCur;
        break;
      }
      vCur = vCur.parentElement;
    }
    if (!viewer) return null;
    return { viewer, toolbar, anchor, btnHost: anchor.parentElement || toolbar };
  }

  function probeCanvasReactFullText(nodes, domText) {
    const sampleLines = String(domText || '')
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length >= 16);
    const needle = sampleLines[0]?.slice(0, 32) || '';
    const needle2 = sampleLines.length > 2 ? sampleLines[Math.floor(sampleLines.length / 2)].slice(0, 28) : '';
    const contentKeyRe = /^(?:content|text|code|markdown|body|value|source|documentText|rawContent|initialContent|fileContent|textContent)$/i;
    const seen = new WeakSet();
    let visited = 0;
    let best = '';

    const consider = (s, keyName) => {
      if (typeof s !== 'string') return;
      const len = s.length;
      if (len <= best.length || len < Math.max(16, domText.length)) return;
      if (len > 8_000_000) return;
      const matchesDom = needle && s.includes(needle) && (!needle2 || s.includes(needle2));
      const matchesKey = contentKeyRe.test(keyName || '') && (len >= domText.length + 20 || (domText.length === 0 && len >= 20)) && /\s/.test(s);
      if (matchesDom || matchesKey) best = s;
    };

    const scan = (val, depth, keyName) => {
      if (!val || visited > 260) return;
      if (typeof val === 'string') { consider(val, keyName); return; }
      if (depth >= 4 || typeof val !== 'object') return;
      if (val instanceof Node || val === window || seen.has(val)) return;
      seen.add(val);
      visited++;
      if (typeof val.toString === 'function' && val.constructor?.name === 'Text' && typeof val.lines === 'number' && typeof val.length === 'number') {
        try { consider(val.toString(), 'content'); } catch {}
        return;
      }
      if (Array.isArray(val)) {
        for (let i = 0; i < Math.min(val.length, 20); i++) scan(val[i], depth + 1, keyName);
        return;
      }
      let keys;
      try { keys = Object.keys(val); } catch { return; }
      for (let i = 0; i < Math.min(keys.length, 32); i++) {
        const k = keys[i];
        if (k === 'children' || k === '_owner' || k === 'return' || k === 'sibling' || k === 'child' || k === 'stateNode') continue;
        try { scan(val[k], depth + 1, k); } catch {}
      }
    };

    try {
      for (const el of nodes) {
        if (!el) continue;
        const own = Object.keys(el);
        const pKey = own.find((k) => k.startsWith('__reactProps$'));
        if (pKey) scan(el[pKey], 0, 'props');
        const fKey = own.find((k) => k.startsWith('__reactFiber$'));
        let fib = fKey ? el[fKey] : null;
        let hops = 0;
        while (fib && hops < 16) {
          if (fib.memoizedProps) scan(fib.memoizedProps, 0, 'mProps');
          let st = fib.memoizedState;
          let sHops = 0;
          while (st && sHops < 6) {
            if (st.memoizedState !== undefined) scan(st.memoizedState, 0, 'mState');
            st = st.next;
            sHops++;
          }
          fib = fib.return;
          hops++;
        }
      }
    } catch {}
    return best;
  }

  function extractCanvasViewerText(viewer, toolbar, expBtn) {
    if (!viewer) return '';
    // 1. CodeMirror 6 live document state (exact, un-virtualized full text)
    for (const cmEl of viewer.querySelectorAll('.cm-content, .cm-editor')) {
      if (toolbar?.contains(cmEl)) continue;
      try {
        const doc = cmEl.cmView?.view?.state?.doc || cmEl.cmTile?.view?.state?.doc;
        if (doc && typeof doc.toString === 'function') {
          const full = doc.toString();
          if (full) return full;
        }
      } catch {}
    }

    // 2. Direct textarea
    const ta = Array.from(viewer.querySelectorAll('textarea')).find((el) => !toolbar?.contains(el));
    if (ta && ta.value) return ta.value;

    // 3. Visible DOM body extraction
    const bodyEl = Array.from(viewer.querySelectorAll('.cm-content, .ProseMirror, [contenteditable="true"], [role="textbox"], pre'))
      .find((el) => !toolbar?.contains(el))
      || Array.from(viewer.children).find((ch) => ch !== toolbar && !ch.contains(toolbar) && (ch.textContent || '').trim().length > 0)
      || null;

    let domText = '';
    if (bodyEl) {
      const cmLines = bodyEl.querySelectorAll('.cm-line');
      if (cmLines.length) {
        domText = Array.from(cmLines, (l) => l.textContent || '').join('\n');
      } else if (bodyEl.tagName === 'PRE') {
        domText = bodyEl.textContent || '';
      } else {
        const pres = bodyEl.querySelectorAll('pre');
        if (pres.length) domText = Array.from(pres, (p) => p.textContent || '').join('\n');
        else domText = (typeof bodyEl.innerText === 'string' && bodyEl.innerText.length) ? bodyEl.innerText : (bodyEl.textContent || '');
      }
    }

    // 4. React fiber probe (recovers off-screen lines in virtualized editors)
    const fiberFull = probeCanvasReactFullText([bodyEl, viewer, expBtn], domText);
    return (fiberFull && fiberFull.length > domText.length) ? fiberFull : domText;
  }

  function processCanvasDocViewers(root = document) {
    if (!root?.querySelectorAll) return;
    const candidates = root.querySelectorAll(`${dtSel('viewer-export-button')}, button[aria-haspopup="menu"]`);
    for (const expBtn of candidates) {
      if (!isCanvasExportButton(expBtn)) continue;
      const found = findCanvasToolbarAndViewer(expBtn);
      if (!found) continue;
      const { viewer, toolbar, anchor, btnHost } = found;
      if (toolbar.querySelector('.gch-file-copy-btn')) continue;

      viewer.dataset.gchCanvasCopy = '1';
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'gch-file-copy-btn gch-canvas-copy-btn';
      copyBtn.title = t('copyFileTip');
      copyBtn.setAttribute('aria-label', copyBtn.title);
      const iconSvg = makeSvg(ICON_COPY, 15, 1.85);
      const labelEl = document.createElement('span');
      labelEl.textContent = t('copyFile');
      copyBtn.append(iconSvg, labelEl);
      let resetTimer = 0;
      copyBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const txt = extractCanvasViewerText(viewer, toolbar, expBtn);
        if (!txt) {
          showDbgNotice(t('toastPreviewCopied'), 3600);
          return;
        }
        await copyToClipboard(txt);
        setStatus(t('toastFileCopied'), 2200);
        copyBtn.classList.add('gch-copied');
        const path = iconSvg.querySelector('path');
        if (path) path.setAttribute('d', ICON_CHECK);
        labelEl.textContent = t('fileCopied');
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          copyBtn.classList.remove('gch-copied');
          if (path) path.setAttribute('d', ICON_COPY);
          labelEl.textContent = t('copyFile');
        }, 1500);
      });
      btnHost.insertBefore(copyBtn, anchor || null);
    }
  }

  function processFileViewers(root = document, forceRecalc = false) {
    if (!root?.querySelectorAll) return;
    for (const v of root.querySelectorAll(FILE_VIEWER_SEL)) processFileViewer(v, forceRecalc);
    processCanvasDocViewers(root);
  }

  // --- 7. Full Turn Extraction, Minimap, History Mode + Search, Reader 1-2-3 FSM & Two-Step Trash ---
  function getScroller() {
    return document.querySelector('[data-chat-scrollport]');
  }

  function hasLiveChat() {
    const sc = getScroller();
    return Boolean(getChatId() && sc && sc.querySelector(TURN_SEL));
  }

  function getActualScrollHost(base = null) {
    return base || getScroller();
  }

  function hasOlderTurnsPlaceholder(host) {
    const scope = host?.closest('[data-chat-container]') || host || getScroller();
    return Boolean(scope?.querySelector('[data-testid="older-turns-placeholder"]'));
  }

  function hasHistorySpinner(host) {
    const scope = host?.closest('[data-chat-container]') || host || document;
    for (const sp of scope.querySelectorAll('[role="progressbar"], [aria-busy="true"]')) {
      if (sp.closest('bard-sidenav, #gch-minimap, .gch-u-edge')) continue;
      const r = sp.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return true;
    }
    return false;
  }

  function scrollTopAndPokePlaceholder(host) {
    if (!host?.isConnected) return;
    host.scrollTop = 0;
    const ph = host.querySelector('[data-testid="older-turns-placeholder"]');
    if (ph) {
      try { ph.scrollIntoView({ block: 'start', behavior: 'instant' }); } catch { ph.scrollIntoView(true); }
      host.scrollTop = 0;
    }
    host.dispatchEvent(new Event('scroll', { bubbles: false }));
    host.dispatchEvent(new WheelEvent('wheel', { deltaY: -360, bubbles: true, cancelable: true }));
  }

  function nudgeScrollToTop(host, deepBounce = false) {
    if (!host) return;
    const maxScroll = Math.max(0, host.scrollHeight - host.clientHeight);
    if (deepBounce && maxScroll > 200) {
      // Move far below React's IntersectionObserver rootMargin and wait 180ms so IO observes exit -> re-enter
      host.scrollTop = Math.min(maxScroll, Math.max(1600, Math.round(host.clientHeight * 2.2)));
      host.dispatchEvent(new Event('scroll', { bubbles: false }));
      setTimeout(() => scrollTopAndPokePlaceholder(host), 180);
    } else {
      scrollTopAndPokePlaceholder(host);
    }
  }

  function isSkipWidget(el) {
    const dt = el.dataset?.testid || el.dataset?.testId || '';
    return dt === 'ice-code-block' || dt === 'code-block' || dt === 'generated-file-chip'
      || dt === 'inline-file-viewer-wrapper' || dt === 'senna-text-preview-container'
      || dt === 'chat-response-action-bar' || el.hasAttribute('data-hide-from-message-actions');
  }

  function textWithoutWidgets(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += n.nodeValue;
      else if (n.nodeType === 1 && !isSkipWidget(n)) out += textWithoutWidgets(n);
    }
    return out;
  }

  function wrapCodeFence(lang, raw) {
    const runs = String(raw || '').match(/`+/g);
    const fenceLen = runs ? Math.max(3, ...runs.map((r) => r.length + 1)) : 3;
    const fence = '`'.repeat(fenceLen);
    return `${fence}${lang || ''}\n${raw || ''}\n${fence}`;
  }

  function formatCodeFence(cb) {
    const lang = (cb.firstElementChild?.querySelector('span')?.textContent || '').trim();
    const raw = (cb.querySelector('code[data-testid="code-content"], pre code')?.textContent || '').replace(/\n$/, '');
    return wrapCodeFence(lang, raw);
  }

  function extractResponsePreview(md) {
    if (!md) return '';
    const parts = [];
    let total = 0;
    const walk = (node) => {
      if (total >= MAX_REPLY_PREVIEW || node.nodeType !== 1 || isSkipWidget(node)) return;
      const tag = node.tagName;
      if (tag === 'UL' || tag === 'OL') {
        const raw = node.textContent.trim();
        if (/\[[QAZ]\]/.test(raw)) return;
        for (const li of node.querySelectorAll(':scope > li')) {
          const s = textWithoutWidgets(li).replace(/\s+/g, ' ').trim();
          if (!s) continue;
          parts.push(`• ${s}`);
          total += s.length + 3;
          if (total >= MAX_REPLY_PREVIEW) return;
        }
        return;
      }
      if (tag === 'P' || /^H[1-6]$/.test(tag) || tag === 'BLOCKQUOTE') {
        const s = textWithoutWidgets(node).replace(/\s+/g, ' ').trim();
        if (!s || /^(Неопредел[ёе]нность|Uncertainty):/i.test(s)) return;
        parts.push(s);
        total += s.length + 1;
        return;
      }
      for (const ch of node.children) {
        walk(ch);
        if (total >= MAX_REPLY_PREVIEW) return;
      }
    };
    walk(md);
    const out = parts.join('\n') || textWithoutWidgets(md).replace(/\s+/g, ' ').trim();
    return out.length > MAX_REPLY_PREVIEW ? `${out.slice(0, MAX_REPLY_PREVIEW - 1).trimEnd()}…` : out;
  }

  function extractFullResponseMarkdown(md) {
    if (!md) return '';
    const blocks = [];
    const walk = (node) => {
      if (node.nodeType !== 1) return;
      const dt = node.dataset?.testid || node.dataset?.testId || '';
      if (dt === 'ice-code-block' || dt === 'generated-file-chip' || dt === 'inline-file-viewer-wrapper' || dt === 'senna-text-preview-container' || dt === 'chat-response-action-bar' || node.hasAttribute('data-hide-from-message-actions')) return;
      if (dt === 'code-block') { blocks.push(formatCodeFence(node)); return; }
      const tag = node.tagName;
      if (tag === 'UL' || tag === 'OL') {
        const lines = [];
        Array.from(node.querySelectorAll(':scope > li')).forEach((li, idx) => {
          const prefix = tag === 'OL' ? `${idx + 1}. ` : '• ';
          const s = textWithoutWidgets(li).replace(/\s+/g, ' ').trim();
          if (s) lines.push(prefix + s);
          for (const cb of getStandaloneCodeBlocks(li)) lines.push(formatCodeFence(cb));
        });
        if (lines.length) blocks.push(lines.join('\n'));
        return;
      }
      if (tag === 'TABLE') {
        const rows = [];
        node.querySelectorAll('tr').forEach((tr) => {
          const cells = Array.from(tr.querySelectorAll('th, td'), (c) => textWithoutWidgets(c).replace(/\s+/g, ' ').trim());
          if (cells.length) rows.push(`| ${cells.join(' | ')} |`);
        });
        if (rows.length) blocks.push(rows.join('\n'));
        return;
      }
      if (tag === 'P' || /^H[1-6]$/.test(tag) || tag === 'BLOCKQUOTE') {
        const txt = textWithoutWidgets(node).trim();
        if (!txt) return;
        if (/^H[1-6]$/.test(tag)) blocks.push(`${'#'.repeat(Number(tag[1]))} ${txt}`);
        else if (tag === 'BLOCKQUOTE') blocks.push(`> ${txt}`);
        else blocks.push(txt);
        return;
      }
      for (const ch of node.children) walk(ch);
    };
    walk(md);
    return blocks.join('\n\n').trim() || textWithoutWidgets(md).trim();
  }

  function extractPromptFull(turnEl) {
    const uq = turnEl.querySelector(USER_QUERY_SEL);
    if (!uq) return '';
    const qBox = uq.querySelector('[data-testid="user-prompt-content"]');
    if (qBox) {
      const ps = qBox.querySelectorAll('p');
      const txt = ps.length
        ? Array.from(ps, (p) => (p.textContent || '').trimEnd()).join('\n').trim()
        : (qBox.textContent || '').trim();
      if (txt) return txt;
    }
    const files = [];
    uq.querySelectorAll('[data-test-id="file-name"], [data-test-id="filename-label"]').forEach((el) => {
      const s = (el.textContent || '').trim();
      if (s && !files.includes(s)) files.push(s);
    });
    return files.join(', ');
  }

  function extractUserMediaCount(turnEl) {
    const uq = turnEl?.querySelector(USER_QUERY_SEL);
    if (!uq) return { i: 0, v: 0 };
    let i = 0; let v = 0;
    const seen = new Set();
    uq.querySelectorAll('img').forEach((img) => {
      if (img.getAttribute('aria-hidden') === 'true' || img.closest(MEDIA_EXCLUDE_SEL)) return;
      const src = img.currentSrc || img.getAttribute('src') || '';
      if (!src || seen.has(src) || /favicon|gstatic\.com\/lamda|googleusercontent\.com\/ogw|drive-thirdparty\.googleusercontent\.com|avatar/i.test(src)) return;
      const attrW = parseInt(img.getAttribute('width'), 10);
      const attrH = parseInt(img.getAttribute('height'), 10);
      if ((attrW > 0 && attrW < 40) || (attrH > 0 && attrH < 40)) return;
      if (img.naturalWidth > 0 && Math.max(img.naturalWidth, img.naturalHeight) < 40) return;
      seen.add(src);
      i++;
    });
    uq.querySelectorAll('[aria-label], [title]').forEach((el) => {
      if (VIDEO_FILE_RE.test(el.getAttribute('aria-label') || el.getAttribute('title') || '')) v++;
    });
    return { i, v };
  }

  function extractTurnMediaAndQueue(turnEl, chatId, turnId, queueImages) {
    const videoRoots = new Set();
    let userV = 0;
    let modelV = 0;
    const addVideoRoot = (el) => {
      for (const root of videoRoots) if (root.contains(el) || el.contains(root)) return;
      videoRoots.add(el);
      if (el.closest(USER_QUERY_SEL)) userV++;
      else modelV++;
    };

    turnEl.querySelectorAll(VIDEO_NODE_SEL).forEach((el) => {
      if (!el.closest(MEDIA_EXCLUDE_SEL)) addVideoRoot(el);
    });
    turnEl.querySelectorAll(`${USER_QUERY_SEL} [aria-label], ${USER_QUERY_SEL} [title]`).forEach((el) => {
      const label = el.getAttribute('aria-label') || el.getAttribute('title') || '';
      if (VIDEO_FILE_RE.test(label)) addVideoRoot(el);
    });

    const seenSrc = new Set();
    const knownImages = [];
    const pendingJobs = [];
    let userI = 0;
    let modelI = 0;

    turnEl.querySelectorAll('img').forEach((img) => {
      if (img.getAttribute('aria-hidden') === 'true') return;
      if (img.closest(MEDIA_EXCLUDE_SEL)) return;
      for (const root of videoRoots) if (root.contains(img)) return;

      const src = img.currentSrc || img.getAttribute('src') || '';
      if (!src || /favicon|gstatic\.com\/lamda|googleusercontent\.com\/ogw|drive-thirdparty\.googleusercontent\.com|avatar/i.test(src)) return;

      const role = img.closest(USER_QUERY_SEL) ? 'user' : 'model';
      if (/ytimg\.com/i.test(src)) {
        if (!seenSrc.has(src)) {
          seenSrc.add(src);
          if (role === 'user') userV++;
          else modelV++;
        }
        return;
      }

      const attrW = parseInt(img.getAttribute('width'), 10);
      const attrH = parseInt(img.getAttribute('height'), 10);
      if ((attrW > 0 && attrW < 40) || (attrH > 0 && attrH < 40)) return;
      if (img.naturalWidth > 0 && Math.max(img.naturalWidth, img.naturalHeight) < 40) return;

      if (seenSrc.has(src)) return;
      seenSrc.add(src);
      if (role === 'user') userI++;
      else modelI++;

      const alt = (img.getAttribute('alt') || '').trim().slice(0, 120);
      const knownHash = VAULT.urlToHash.get(src);
      if (knownHash) {
        knownImages.push({ hash: knownHash, role, alt });
      } else if (queueImages && chatId && turnId && (img.complete || src.startsWith('http'))) {
        pendingJobs.push({ src, role, alt });
      }
    });

    return { i: userI + modelI, v: userV + modelV, userI, userV, modelI, modelV, images: knownImages, pendingJobs };
  }

  function inferAttachmentType(el) {
    const rawType = (el.querySelector('[data-test-id="file-type"]')?.textContent || '').replace(/\s+/g, '').trim().toUpperCase();
    if (rawType && rawType.length <= 6) return rawType;
    const fileName = (el.querySelector('[data-test-id="file-name"]')?.textContent || el.getAttribute('aria-label') || '').trim();
    const extMatch = fileName.match(/\.([a-zA-Z0-9]{1,6})$/);
    if (extMatch) return extMatch[1].toUpperCase();
    const alt = (el.querySelector('img[data-test-id="file-icon"]')?.getAttribute('aria-label') || '').trim();
    const altType = alt.match(/\b(PDF|CSV|XLSX|XLS|DOCX|DOC|PPTX|PPT|ZIP|JSON|HTML|XML|TXT|MD|JS|TS|PY|SQL|PNG|JPG|SVG)\b/i);
    return altType ? altType[1].toUpperCase() : 'FILE';
  }

  function extractReplyAttachments(turnEl, chatId = '') {
    const counts = new Map();
    const addKind = (kind) => counts.set(kind, (counts.get(kind) || 0) + 1);
    const turnId = turnEl?.id || '';

    const uq = turnEl?.querySelector(USER_QUERY_SEL);
    if (uq) {
      const seenUser = new Set();
      uq.querySelectorAll('[data-test-id="file-name"], [data-test-id="filename-label"], [data-testid="attachment-tile"], [data-test-id="attachment-tile"]').forEach((el) => {
        const name = (el.getAttribute('title') || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!name || name.length > 140 || seenUser.has(name)) return;
        seenUser.add(name);
        addKind(inferExtTag(name));
        const link = el.tagName === 'A' ? el : (el.closest('a[href]') || el.querySelector('a[href]'));
        const href = link ? (link.getAttribute('href') || link.href || '') : '';
        if (chatId && isAllowedFileUrl(href)) {
          cacheRemoteFileToVault({ chatId, turnId, role: 'user', fileName: name, url: href });
        }
      });
    }

    const resp = turnEl?.querySelector(MODEL_RESP_SEL);
    if (resp) {
      resp.querySelectorAll('section[data-test-id="generated-file-chip"]').forEach((chip) => {
        addKind(inferAttachmentType(chip));
      });
      resp.querySelectorAll(FILE_VIEWER_SEL).forEach((v) => {
        addKind(inferExtTag(getViewerFileName(v)));
      });
    }
    return Array.from(counts.entries()).slice(0, 6);
  }

  function extractTurnData(turnEl, isStreamingTurn, chatId = '') {
    const id = turnEl.id;
    if (!id) return null;

    const codeNodes = getStandaloneCodeBlocks(turnEl);
    const replyFiles = extractReplyAttachments(turnEl, chatId);
    const fileSig = replyFiles.length ? replyFiles.map(([k, n]) => `${k}:${n}`).join(',') : '';
    const imgCountRaw = turnEl.querySelectorAll('img').length;
    const vidCountRaw = turnEl.querySelectorAll('video, iframe').length;
    const respSec = turnEl.querySelector(MODEL_RESP_SEL);
    const md = respSec?.querySelector('[data-model-response-turn-id]') || respSec;
    const blockHost = md?.firstElementChild?.firstElementChild || md;
    const topBlocks = blockHost ? blockHost.children : [];
    let nonSkipBlocks = 0;
    let totalBlockLen = 0;
    let tailSample = '';
    for (let b = topBlocks.length - 1; b >= 0; b--) {
      const ch = topBlocks[b];
      if (ch.querySelector?.(`[data-testid="ice-code-block"], ${FILE_VIEWER_SEL}`)) continue;
      nonSkipBlocks++;
      const s = ch.textContent || '';
      totalBlockLen += s.length;
      if (!tailSample && s.trim()) tailSample = `${s.length}:${edgeSample(s)}`;
    }
    let codeLenSum = 0;
    for (const cb of codeNodes) {
      codeLenSum += (cb.querySelector('code[data-testid="code-content"], pre code')?.textContent || '').length;
    }
    const qBox = turnEl.querySelector(`${USER_QUERY_SEL} [data-testid="user-prompt-content"]`);
    const qRaw = qBox ? (qBox.textContent || '') : '';
    const turnSt = respSec?.getAttribute('data-turn-status') || '';
    const memoKey = `${turnSt}|${topBlocks.length}:${nonSkipBlocks}:${totalBlockLen}|${tailSample}|${codeNodes.length}:${codeLenSum}|${fileSig}|${imgCountRaw}|${vidCountRaw}|${qRaw.length}:${edgeSample(qRaw)}`;

    const cached = MM.turnMemo.get(turnEl);
    if (!isStreamingTurn && cached && cached.key === memoKey) {
      return cached.data;
    }

    const qFull = extractPromptFull(turnEl);
    const cleanQ = qFull.replace(/\s+/g, ' ').slice(0, MAX_PROMPT_PREVIEW);
    const aShort = extractResponsePreview(md);
    const aFull = extractFullResponseMarkdown(md);

    const cShort = [];
    for (const cb of codeNodes) {
      if (cShort.length >= 4) break;
      const lang = (cb.firstElementChild?.querySelector('span')?.textContent || 'code').trim().slice(0, 12);
      const lines = Number(cb.dataset.gchLines) || countLines(cb.querySelector('code[data-testid="code-content"], pre code')?.textContent || '');
      if (lines > 0) cShort.push([lang, lines]);
    }

    const isBusyTurn = isRespBusy(respSec);
    const media = extractTurnMediaAndQueue(turnEl, chatId, id, !isStreamingTurn && !isBusyTurn);
    const qMediaFallback = media.userI ? t('imgWord') : media.userV ? t('vidWord') : '';
    const aMediaFallback = media.modelI ? t('imgWord') : media.modelV ? t('vidWord') : replyFiles.length ? t('fileWord') : '';
    const hasReply = Boolean((md && !isGenPlaceholder(aFull)) || cShort.length || replyFiles.length || media.modelI || media.modelV);
    if (!isStreamingTurn && !isBusyTurn && hasReply && media.pendingJobs.length) {
      for (const job of media.pendingJobs) enqueueImageCapture(chatId, id, job.src, job.role, job.alt);
    }
    const finalQFull = qFull || cleanQ || qMediaFallback || t('prompt');
    const finalAFull = aFull || aShort || aMediaFallback || '';

    const data = {
      id,
      origId: id,
      q: cleanQ || aShort.split('\n')[0] || qMediaFallback || aMediaFallback || t('prompt'),
      qFull: finalQFull,
      a: cleanQ ? (aShort || (cShort.length ? 'Code' : aMediaFallback)) : (aShort.includes('\n') ? aShort.slice(aShort.indexOf('\n') + 1) : aMediaFallback),
      aFull: finalAFull,
      codes: [],
      c: cShort,
      f: replyFiles,
      files: [],
      images: media.images,
      i: media.i,
      v: media.v,
      missing: false,
      ts: Date.now(),
      _qh: fnv64Str(normText(finalQFull)),
      _ah: fnv64Str(normText(finalAFull)),
      _hasQ: Boolean(qFull),
      _hasMd: Boolean(md && aFull),
      _hasReply: hasReply,
      _busy: isBusyTurn,
    };

    if (!isStreamingTurn && !isBusyTurn) MM.turnMemo.set(turnEl, { key: memoKey, data });
    return data;
  }

  // --- Hover-Pan & 4px Overview Rail helpers ---
  function renderOverviewRailTicks() {
    if (!MM.railMarksEl) return;
    const n = MM.orderedRowIds.length;
    if (!n || MM.mode !== 'pan') {
      MM.railMarksEl.replaceChildren();
      return;
    }
    const sourceMap = HIST.mode && HIST.view === 'turns' ? HIST.turnsById : MM.itemsById;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const id = MM.orderedRowIds[i];
      let cls = '';
      if (HIST.mode && HIST.view === 'chats') {
        const m = VAULT.metaMap.get(id);
        if (m?.missingCount > 0) cls = 'gch-mm-tick-x';
      } else {
        const it = sourceMap.get(id);
        if (!it) continue;
        if (it.missing) cls = 'gch-mm-tick-x';
        else if (Array.isArray(it.f) && it.f.length > 0) cls = 'gch-mm-tick-f';
        else if (Array.isArray(it.c) && it.c.length > 0) cls = 'gch-mm-tick-c';
        else if ((it.i || 0) > 0 || (it.v || 0) > 0) cls = 'gch-mm-tick-m';
      }
      if (!cls) continue;
      const tick = document.createElement('span');
      tick.className = `gch-mm-tick ${cls}`;
      tick.style.top = `${((i + 0.5) / n * 100).toFixed(2)}%`;
      frag.appendChild(tick);
    }
    MM.railMarksEl.replaceChildren(frag);
  }

  function applyPanRender() {
    if (!MM.listEl || !MM.viewportEl) return;
    if (MM.mode !== 'pan' || MM.maxPan <= 0) {
      MM.listEl.style.transform = '';
      delete MM.viewportEl.dataset.fade;
      return;
    }

    MM.panY = Math.max(0, Math.min(MM.maxPan, MM.panY));
    MM.listEl.style.transform = `translate3d(0, ${(-MM.panY).toFixed(1)}px, 0)`;

    const top = MM.panY > 3;
    const bottom = MM.panY < MM.maxPan - 3;
    const fade = top && bottom ? 'both' : top ? 'top' : bottom ? 'bottom' : '';
    if (MM.viewportEl.dataset.fade !== fade) {
      if (fade) MM.viewportEl.dataset.fade = fade;
      else delete MM.viewportEl.dataset.fade;
    }

    if (MM.railThumbEl && MM.vpH > 0) {
      const railH = MM.railH || MM.vpH;
      const thumbH = Math.max(18, Math.round((MM.vpH / (MM.vpH + MM.maxPan)) * railH));
      const travel = Math.max(0, railH - thumbH);
      const topPx = Math.round((MM.panY / Math.max(1, MM.maxPan)) * travel);
      MM.railThumbEl.style.height = `${thumbH}px`;
      MM.railThumbEl.style.transform = `translateY(${topPx}px)`;
    }
  }

  function stopPanAnim() {
    if (MM.panRaf) { cancelAnimationFrame(MM.panRaf); MM.panRaf = 0; }
  }

  function stepPanRaf() {
    MM.panRaf = 0;
    if (MM.mode !== 'pan' || HIST.pinnedTurnId) return;
    const diff = MM.panTarget - MM.panY;
    if (Math.abs(diff) <= 0.45) {
      MM.panY = MM.panTarget;
      applyPanRender();
      return;
    }
    MM.panY += diff * 0.24;
    applyPanRender();
    MM.panRaf = requestAnimationFrame(stepPanRaf);
  }

  function setPanTarget(y, immediate = false) {
    MM.panTarget = Math.max(0, Math.min(MM.maxPan, y));
    if (immediate) {
      stopPanAnim();
      MM.panY = MM.panTarget;
      applyPanRender();
    } else if (!MM.panRaf) {
      MM.panRaf = requestAnimationFrame(stepPanRaf);
    }
  }

  function panToTurn(id, immediate = false) {
    if (MM.mode !== 'pan' || !id || !MM.viewportEl || MM.maxPan <= 0) return;
    const idx = MM.orderedRowIds.indexOf(id);
    if (idx < 0) return;
    const vpH = MM.vpH || MM.viewportEl.clientHeight || 1;
    const step = MM.rowH + 1.5;
    setPanTarget(idx * step - (vpH - MM.rowH) / 2 + 4, immediate);
  }

  function updateMinimapLayout() {
    if (!MM.bodyEl || !MM.viewportEl || !MM.listEl || !MM.minimapEl?.classList.contains('gch-visible')) return;
    const n = MM.orderedRowIds.length;
    if (!n) {
      MM.mode = 'fill';
      MM.bodyEl.dataset.mmMode = 'fill';
      MM.maxPan = 0;
      MM.panY = 0;
      applyPanRender();
      return;
    }

    const vpRect = MM.viewportEl.getBoundingClientRect();
    const vpH = vpRect.height;
    const availH = vpH - 10;
    if (availH < 60) return;
    MM.vpTop = vpRect.top;
    MM.vpH = vpH;
    MM.leftPx = MM.minimapEl.getBoundingClientRect().left;
    MM.railH = MM.railEl ? (MM.railEl.clientHeight || vpH) : vpH;

    const fontPx = 11.5 * CFG.scales.map;
    MM.rowH = Math.max(18, Math.ceil(fontPx * 1.22 + 5));
    MM.bodyEl.style.setProperty('--gch-mm-row-h', `${MM.rowH}px`);

    const gap = 2;
    const perSlot = (availH - (n - 1) * gap) / n;
    const minFillH = MM.rowH;
    const allowShortCards = !(HIST.mode && HIST.view === 'chats');

    let nextMode = 'fill';
    if (allowShortCards && perSlot >= MM.rowH * 2.15) {
      nextMode = 'short';
      const cardMax = Math.round(145 * CFG.scales.map);
      MM.bodyEl.style.setProperty('--gch-mm-card-max', `${cardMax}px`);
      const effSlot = Math.min(perSlot, cardMax);
      const qLinePx = fontPx * 1.28;
      const aLinePx = 10.5 * CFG.scales.map * 1.3;
      const qLines = effSlot >= 115 * CFG.scales.map ? 3 : 2;
      const usedH = 14 + qLines * qLinePx + 8;
      const aLines = Math.max(0, Math.min(5, Math.floor((effSlot - usedH) / aLinePx)));
      MM.bodyEl.style.setProperty('--gch-mm-q-lines', String(qLines));
      MM.bodyEl.style.setProperty('--gch-mm-a-lines', String(Math.max(1, aLines)));
      MM.bodyEl.dataset.showA = aLines >= 1 ? '1' : '0';
    } else if (perSlot < minFillH) {
      nextMode = 'pan';
      delete MM.bodyEl.dataset.showA;
    } else {
      delete MM.bodyEl.dataset.showA;
    }

    const modeChanged = nextMode !== MM.mode;
    MM.mode = nextMode;
    MM.bodyEl.dataset.mmMode = nextMode;

    if (nextMode === 'pan') {
      const estH = n * MM.rowH + (n - 1) * 1.5 + 10;
      const totalH = Math.max(MM.listEl.scrollHeight || 0, estH);
      MM.maxPan = Math.max(0, Math.ceil(totalH - vpH));
      renderOverviewRailTicks();
      if (!MM.panHover && !HIST.pinnedTurnId) {
        const focusId = (!HIST.mode && MM.activeTurnId && MM.rowById.has(MM.activeTurnId))
          ? MM.activeTurnId
          : (HIST.mode && HIST.view === 'chats' ? MM.orderedRowIds[0] : MM.orderedRowIds[n - 1]);
        panToTurn(focusId, modeChanged || MM.panY > MM.maxPan);
      } else {
        setPanTarget(MM.panTarget, true);
      }
    } else {
      stopPanAnim();
      MM.panY = 0; MM.panTarget = 0; MM.maxPan = 0;
      applyPanRender();
    }
  }

  function applyDockLayout() {
    ensureMinimap();
    const liveChat = hasLiveChat();
    const canDockLive = Boolean(liveChat && MM.rowById.size && window.innerWidth >= MIN_VIEWPORT_FOR_DOCK);
    const shouldShowSidebar = HIST.mode || (canDockLive && !CFG.sidebarCollapsed);

    if (!shouldShowSidebar) {
      MM.minimapEl.classList.remove('gch-visible');
      MM.edgeDockEl.classList.add('gch-visible');
      document.body?.classList.remove('gch-docked');
      document.documentElement.style.setProperty('--gch-dock-w', '0px');
      unpin();
      closeTrashMenu();
      hideTip(true);
      syncUsageWidth();
      return;
    }

    const maxW = getMaxSidebarWidth();
    const width = Math.max(MIN_MAP_WIDTH, Math.min(maxW, CFG.savedWidth || DEFAULT_MAP_WIDTH));
    document.documentElement.style.setProperty('--gch-dock-w', `${width}px`);
    const dockIntoApp = Boolean(document.querySelector('main.chat-app') && window.innerWidth >= MIN_VIEWPORT_FOR_DOCK);
    document.body?.classList.toggle('gch-docked', dockIntoApp);
    MM.minimapEl.classList.add('gch-visible');
    MM.edgeDockEl.classList.remove('gch-visible');
    syncUsageWidth();
    updateMinimapLayout();
  }

  function setSidebarCollapsed(collapsed) {
    if (collapsed) {
      HIST.navSeq++;
      unpin();
      closeTrashMenu();
      if (HIST.mode) {
        HIST.mode = false;
        updateHistoryButton();
        syncHistorySearchUI();
      }
    }
    CFG.sidebarCollapsed = collapsed;
    GM_setValue('sidebarCollapsed', collapsed);
    applyDockLayout();
    if (!collapsed && !HIST.mode) {
      MM.lastRenderSig = '';
      syncPage(false);
    }
  }

  // --- Full-Height Interactive Reader & 1-2-3 Click State Machine ---
  function revokeReaderUrls() {
    for (const u of HIST.activeObjectUrls) {
      try { URL.revokeObjectURL(u); } catch {}
    }
    HIST.activeObjectUrls = [];
  }

  function ensureTip() {
    if (MM.tipEl) return;
    MM.tipEl = document.createElement('div');
    MM.tipEl.id = 'gch-mm-tip';
    document.body.appendChild(MM.tipEl);
  }

  function resetTipMode() {
    if (!MM.tipEl) return;
    revokeReaderUrls();
    MM.tipEl.classList.remove('gch-reader', 'gch-reader-pinned', 'gch-tip-compact');
  }

  function setHighlightedText(el, text, qLower, maxMarks = 48) {
    const raw = String(text || '');
    if (!qLower || !raw) { el.textContent = raw; return 0; }
    const low = raw.toLowerCase();
    let idx = low.indexOf(qLower);
    if (idx < 0) { el.textContent = raw; return 0; }
    const frag = document.createDocumentFragment();
    let pos = 0; let hits = 0;
    const qLen = qLower.length;
    while (idx >= 0 && hits < maxMarks) {
      if (idx > pos) frag.appendChild(document.createTextNode(raw.slice(pos, idx)));
      const mk = document.createElement('mark');
      mk.className = 'gch-hl';
      mk.textContent = raw.slice(idx, idx + qLen);
      frag.appendChild(mk);
      pos = idx + qLen;
      hits++;
      idx = low.indexOf(qLower, pos);
    }
    if (pos < raw.length) frag.appendChild(document.createTextNode(raw.slice(pos)));
    el.replaceChildren(frag);
    return hits;
  }

  function renderMarkdownResponseDom(container, text, qLower = '') {
    const raw = String(text || '');
    if (!raw) return;
    const fenceRe = /(^|\n)(`{3,})([^\n`]*)\n([\s\S]*?)(?:\n)?\2(?=$|\n)/g;
    let last = 0;
    let m;

    const addProse = (segment) => {
      const cleaned = segment.trim();
      if (!cleaned) return;
      const p = document.createElement('div');
      p.className = 'gch-rd-p';
      setHighlightedText(p, cleaned, qLower);
      container.appendChild(p);
    };

    while ((m = fenceRe.exec(raw)) !== null) {
      const blockStart = m.index + (m[1] ? m[1].length : 0);
      if (blockStart > last) addProse(raw.slice(last, blockStart));
      const lang = (m[3] || 'code').trim();
      const codeStr = (m[4] || '').replace(/\n$/, '');
      const box = document.createElement('div');
      box.className = 'gch-rd-code';
      const hdr = document.createElement('div');
      hdr.className = 'gch-rd-code-hdr';
      const lSpan = document.createElement('span'); lSpan.textContent = lang || 'code';
      const cSpan = document.createElement('span'); cSpan.textContent = formatLines(countLines(codeStr));
      hdr.append(lSpan, cSpan);
      const pre = document.createElement('pre');
      const codeEl = document.createElement('code');
      setHighlightedText(codeEl, codeStr, qLower, 32);
      pre.appendChild(codeEl);
      box.append(hdr, pre);
      container.appendChild(box);
      last = fenceRe.lastIndex;
    }
    if (last < raw.length) addProse(raw.slice(last));
  }

  function appendReaderImages(parent, imgMetaList, renderToken) {
    if (!Array.isArray(imgMetaList) || !imgMetaList.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'gch-rd-imgs';
    parent.appendChild(wrap);

    for (const im of imgMetaList) {
      if (!im?.hash) continue;
      getImageBlobFromVault(im.hash).then((blob) => {
        if (!blob || renderToken !== HIST.readerRenderSeq || !wrap.isConnected) return;
        const url = URL.createObjectURL(blob);
        HIST.activeObjectUrls.push(url);
        const img = document.createElement('img');
        img.src = url;
        img.alt = im.alt || '';
        wrap.appendChild(img);
      });
    }
  }

  function renderReaderFilesInto(slot, list, renderToken) {
    if (!slot) return;
    if (!Array.isArray(list) || !list.length) { slot.style.display = 'none'; return; }
    slot.style.display = 'flex';
    const frag = document.createDocumentFragment();
    for (const fm of list) {
      if (!fm?.key) continue;
      const card = document.createElement('div');
      card.className = 'gch-rd-file';
      const nameEl = document.createElement('span');
      nameEl.className = 'gch-rd-file-name';
      nameEl.textContent = fm.name || 'file';
      nameEl.title = fm.name || 'file';
      const kbVal = fm.bytes ? `${Math.max(1, Math.round(fm.bytes / 1024))} KB` : '';
      const metaEl = document.createElement('span');
      metaEl.className = 'gch-rd-file-meta';
      metaEl.textContent = [fm.role === 'user' ? t('userFileTag') : t('aiFileTag'), kbVal, fm.lines > 0 ? formatLines(fm.lines) : ''].filter(Boolean).join(' · ');
      card.append(makeSvg(ICON_FILE, 13, 1.9), nameEl, metaEl);
      if (fm.hasText !== false && isTextLikeFile(fm.name, fm.mime)) {
        const cpBtn = document.createElement('button');
        cpBtn.type = 'button';
        cpBtn.className = 'gch-rd-file-btn';
        cpBtn.textContent = t('copyFile');
        cpBtn.addEventListener('click', async (e) => {
          e.preventDefault(); e.stopPropagation();
          const rec = await loadFileFromVault(fm.key);
          const txt = typeof rec?.text === 'string' ? rec.text : (rec?.blob ? await rec.blob.text() : '');
          if (txt) { await copyToClipboard(txt); setStatus(t('toastFileCopied'), 2000); }
        });
        card.appendChild(cpBtn);
      }
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'gch-rd-file-btn';
      dlBtn.textContent = t('dlFile');
      dlBtn.addEventListener('click', async (e) => {
        e.preventDefault(); e.stopPropagation();
        if (renderToken !== HIST.readerRenderSeq && !slot.isConnected) return;
        const rec = await loadFileFromVault(fm.key);
        if (!rec) return;
        const blob = rec.blob instanceof Blob ? rec.blob : new Blob([rec.text || ''], { type: rec.mime || 'text/plain;charset=utf-8' });
        downloadBlob(blob, rec.fileName || fm.name || 'file.bin');
      });
      card.appendChild(dlBtn);
      frag.appendChild(card);
    }
    slot.replaceChildren(frag);
  }

  function appendTurnStatsNodes(parent, turn) {
    if (!turn) return false;
    const chars = turn.genChars || (turn.aFull || turn.a || '').length;
    let added = false;
    if (turn.genModel) {
      const mSpan = document.createElement('span');
      mSpan.className = 'gch-rd-model';
      mSpan.textContent = turn.genModel;
      parent.appendChild(mSpan);
      added = true;
    }
    if (turn.genSec > 0) {
      if (added) parent.appendChild(document.createTextNode(' · '));
      parent.append(makeSvg(ICON_CLOCK, 11.5, 2), document.createTextNode(fmtSec(turn.genSec)));
      added = true;
    }
    if (chars > 0) {
      if (added) parent.appendChild(document.createTextNode(' · '));
      parent.appendChild(document.createTextNode(`${chars.toLocaleString(getLocale())} ${t('chars')}`));
      added = true;
    }
    return added;
  }

  function makeReaderCopyBtn(label, tip, getText, toastKey) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gch-rd-copy';
    btn.title = tip;
    btn.setAttribute('aria-label', tip);
    const iconSvg = makeSvg(ICON_COPY, 12, 1.9);
    const lblEl = document.createElement('span');
    lblEl.textContent = label;
    btn.append(iconSvg, lblEl);
    let resetTimer = 0;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      copyToClipboard(getText());
      setStatus(t(toastKey), 2000);
      btn.classList.add('gch-copied');
      const path = iconSvg.querySelector('path');
      if (path) path.setAttribute('d', ICON_CHECK);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        btn.classList.remove('gch-copied');
        if (path) path.setAttribute('d', ICON_COPY);
      }, 1200);
    });
    return btn;
  }

  function showReaderPopup(turn, indexNum, totalNum, pinned, isChatPreview = false, explicitChatId = '') {
    if (!turn) return;
    ensureTip();
    clearTimeout(MM.navTipReleaseTimer);
    MM.navTipReleaseTimer = 0;
    document.body?.classList.remove('gch-nav-tip-on');
    revokeReaderUrls();
    const mySeq = ++HIST.readerRenderSeq;

    MM.tipEl.classList.remove('gch-tip-compact');
    MM.tipEl.classList.add('gch-reader', 'gch-show');
    MM.tipEl.classList.toggle('gch-reader-pinned', Boolean(pinned));
    MM.tipEl.style.left = '';
    MM.tipEl.style.right = '';
    MM.tipEl.style.top = '';

    const frag = document.createDocumentFragment();

    const hdr = document.createElement('div');
    hdr.className = 'gch-rd-hdr';
    const idxEl = document.createElement('span');
    idxEl.className = 'gch-rd-idx';
    idxEl.textContent = totalNum > 0 ? `#${indexNum} / ${totalNum}` : `#${indexNum}`;
    hdr.appendChild(idxEl);

    const stEl = document.createElement('span');
    stEl.className = 'gch-rd-stats';
    if (appendTurnStatsNodes(stEl, turn)) hdr.appendChild(stEl);

    if (turn.missing) {
      const miss = document.createElement('span');
      miss.className = 'gch-rd-miss';
      miss.textContent = t('missingBadge');
      hdr.appendChild(miss);
    }

    const actions = document.createElement('div');
    actions.className = 'gch-rd-actions';
    const hint = document.createElement('span');
    hint.className = 'gch-rd-hint';
    if (isChatPreview) {
      hint.textContent = t('hintClickOpen');
      actions.appendChild(hint);
    } else {
      hint.textContent = pinned ? t('hintPinned') : t('hintClickPin');
      const qText = () => (!isPromptPlaceholder(turn.qFull) ? turn.qFull : (turn.q || turn.qFull || ''));
      const aText = () => turn.aFull || turn.a || '';
      const bothText = () => [qText().trim(), aText().trim()].filter(Boolean).join('\n\n---\n\n');
      actions.append(
        hint,
        makeReaderCopyBtn(t('copyPrompt'), t('copyPromptTip'), qText, 'toastPromptCopied'),
        makeReaderCopyBtn(t('copyAnswer'), t('copyAnswerTip'), aText, 'toastAnswerCopied'),
        makeReaderCopyBtn(t('copyBoth'), t('copyBothTip'), bothText, 'toastBothCopied'),
      );
    }
    hdr.appendChild(actions);
    frag.appendChild(hdr);

    const body = document.createElement('div');
    body.className = 'gch-rd-body';

    const hlQuery = HIST.mode ? HIST.query.trim().toLowerCase() : '';
    const qEl = document.createElement('div');
    qEl.className = 'gch-rd-q';
    setHighlightedText(qEl, (!isPromptPlaceholder(turn.qFull) ? turn.qFull : turn.q) || t('prompt'), hlQuery);
    body.appendChild(qEl);

    const userImgs = (turn.images || []).filter((im) => im.role === 'user');
    appendReaderImages(body, userImgs, mySeq);
    const readerCid = explicitChatId || ((HIST.mode && HIST.chatId) ? HIST.chatId : (isChatPreview ? '' : (getChatId() || '')));
    const turnFiles = Array.isArray(turn.files) ? turn.files : [];
    const userFilesSlot = document.createElement('div');
    userFilesSlot.className = 'gch-rd-files';
    body.appendChild(userFilesSlot);
    renderReaderFilesInto(userFilesSlot, turnFiles.filter((f) => f.role === 'user'), mySeq);

    const div = document.createElement('div');
    div.className = 'gch-rd-div';
    body.appendChild(div);

    const aWrap = document.createElement('div');
    aWrap.className = 'gch-rd-a';
    const fullAnswer = turn.aFull || turn.a || '';
    renderMarkdownResponseDom(aWrap, fullAnswer, hlQuery);

    if (Array.isArray(turn.codes) && turn.codes.length && !fullAnswer.includes('```')) {
      for (const c of turn.codes) {
        const box = document.createElement('div');
        box.className = 'gch-rd-code';
        const cHdr = document.createElement('div');
        cHdr.className = 'gch-rd-code-hdr';
        const lS = document.createElement('span'); lS.textContent = c.lang || 'code';
        const nS = document.createElement('span'); nS.textContent = formatLines(c.lines || countLines(c.code));
        cHdr.append(lS, nS);
        const pre = document.createElement('pre');
        const codeEl = document.createElement('code');
        setHighlightedText(codeEl, c.code || '', hlQuery, 32);
        pre.appendChild(codeEl);
        box.append(cHdr, pre);
        aWrap.appendChild(box);
      }
    }

    const modelImgs = (turn.images || []).filter((im) => im.role !== 'user');
    appendReaderImages(aWrap, modelImgs, mySeq);
    const modelFilesSlot = document.createElement('div');
    modelFilesSlot.className = 'gch-rd-files';
    aWrap.appendChild(modelFilesSlot);
    renderReaderFilesInto(modelFilesSlot, turnFiles.filter((f) => f.role !== 'user'), mySeq);

    if (readerCid && turn.id) {
      const origTid = turn.origId || turn.id;
      const includeStudio = indexNum >= totalNum;
      listChatFilesFromVault(readerCid).then((allChatFiles) => {
        if (mySeq !== HIST.readerRenderSeq) return;
        const forTurn = allChatFiles.filter((f) => f.turnId === turn.id || f.turnId === origTid || (includeStudio && f.turnId === 'studio'));
        if (!forTurn.length) return;
        const uList = forTurn.filter((f) => f.role === 'user');
        const mList = forTurn.filter((f) => f.role !== 'user');
        if (uList.length && userFilesSlot.isConnected) renderReaderFilesInto(userFilesSlot, uList, mySeq);
        if (mList.length && modelFilesSlot.isConnected) renderReaderFilesInto(modelFilesSlot, mList, mySeq);
      });
    }
    body.appendChild(aWrap);
    frag.appendChild(body);

    MM.tipEl.replaceChildren(frag);
    const firstMark = hlQuery ? MM.tipEl.querySelector('mark.gch-hl') : null;
    if (firstMark) {
      const mTop = firstMark.getBoundingClientRect().top - MM.tipEl.getBoundingClientRect().top;
      MM.tipEl.scrollTop = Math.max(0, mTop - 72);
    } else {
      MM.tipEl.scrollTop = 0;
    }
  }

  function updatePinnedRowVisual() {
    if (!MM.listEl) return;
    MM.listEl.querySelectorAll('.gch-mm-item.gch-pinned').forEach((r) => r.classList.remove('gch-pinned'));
    if (HIST.pinnedTurnId) {
      const row = MM.rowById.get(HIST.pinnedTurnId);
      if (row) row.classList.add('gch-pinned');
    }
  }

  function onPinnedPointerMove(e) {
    if (!HIST.pinnedTurnId || e.buttons !== 0) return;
    const inPopup = Boolean(MM.tipEl && MM.tipEl.contains(e.target));
    const inSidebar = Boolean(MM.minimapEl && MM.minimapEl.contains(e.target));
    if (inPopup || inSidebar) {
      clearTimeout(HIST.unpinTimer);
      HIST.unpinTimer = 0;
    } else if (!HIST.unpinTimer) {
      HIST.unpinTimer = setTimeout(unpin, 150);
    }
  }

  function onPinnedPointerDown(e) {
    if (!HIST.pinnedTurnId) return;
    const inPopup = Boolean(MM.tipEl && MM.tipEl.contains(e.target));
    const inSidebar = Boolean(MM.minimapEl && MM.minimapEl.contains(e.target));
    if (!inPopup && !inSidebar) unpin();
  }

  function onPinnedKeyDown(e) {
    if (e.key === 'Escape' && HIST.pinnedTurnId) unpin();
  }

  function bindAutoUnpinListeners(enable) {
    document.removeEventListener('pointermove', onPinnedPointerMove);
    document.removeEventListener('pointerdown', onPinnedPointerDown, true);
    window.removeEventListener('keydown', onPinnedKeyDown, true);
    if (enable) {
      document.addEventListener('pointermove', onPinnedPointerMove, { passive: true });
      document.addEventListener('pointerdown', onPinnedPointerDown, { capture: true, passive: true });
      window.addEventListener('keydown', onPinnedKeyDown, { capture: true, passive: true });
    }
  }

  function unpin() {
    clearTimeout(HIST.unpinTimer);
    HIST.unpinTimer = 0;
    if (!HIST.pinnedTurnId && (!MM.tipEl || !MM.tipEl.classList.contains('gch-reader'))) return;
    HIST.pinnedTurnId = null;
    bindAutoUnpinListeners(false);
    updatePinnedRowVisual();
    revokeReaderUrls();
    if (MM.tipEl) {
      MM.tipEl.classList.remove('gch-show', 'gch-reader', 'gch-reader-pinned', 'gch-tip-compact');
    }
  }

  function handleReaderClickFSM(turnId, turn, indexNum, totalNum) {
    if (!turn) return;
    if (HIST.pinnedTurnId === turnId) {
      unpin();
      return;
    }
    HIST.pinnedTurnId = turnId;
    if (MM.mode === 'pan') setPanTarget(MM.panY, true);
    updatePinnedRowVisual();
    showReaderPopup(turn, indexNum, totalNum, true, false);
    bindAutoUnpinListeners(true);
  }

  // --- History Mode Search & Sidebar Rendering ---
  function turnMatchesQuery(tr, qLower) {
    if (!qLower) return true;
    if ((tr.qFull || tr.q || '').toLowerCase().includes(qLower)) return true;
    if ((tr.aFull || tr.a || '').toLowerCase().includes(qLower)) return true;
    if (Array.isArray(tr.codes)) {
      for (const c of tr.codes) {
        if ((c.code || '').toLowerCase().includes(qLower) || (c.lang || '').toLowerCase().includes(qLower)) return true;
      }
    }
    return false;
  }

  function syncHistorySearchUI() {
    if (!HIST.searchEl || !HIST.searchInput || !HIST.searchClear) return;
    HIST.searchEl.classList.toggle('gch-show', HIST.mode);
    if (!HIST.mode) return;
    const ru = getLang2() === 'ru';
    HIST.searchInput.placeholder = HIST.view === 'turns'
      ? (ru ? 'Фильтр сообщений в чате…' : 'Filter turns in this chat…')
      : (ru ? 'Поиск по всем чатам и текстам…' : 'Search all chats & full text…');
    if (HIST.searchInput.value !== HIST.query) HIST.searchInput.value = HIST.query;
    HIST.searchClear.classList.toggle('gch-show', Boolean(HIST.query));
  }

  async function runHistoryChatSearch(rawQuery) {
    const seq = ++HIST.searchSeq;
    const qLower = rawQuery.trim().toLowerCase();
    if (!qLower) {
      HIST.chatMatches = null;
      if (HIST.mode) renderHistorySidebar();
      return;
    }

    const hits = new Map();
    try {
      const db = await openVaultDb();
      const tx = db.transaction('chats', 'readonly');
      await new Promise((resolve) => {
        const cur = tx.objectStore('chats').openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c || seq !== HIST.searchSeq) { resolve(); return; }
          const rec = c.value;
          const m = VAULT.metaMap.get(rec.chatId);
          const titleStr = (rec.title || m?.title || '').toLowerCase();
          const titleHit = titleStr.includes(qLower);
          let matchCount = 0;
          let matchedTurn = null;
          let matchedIdx = 0;
          const turns = visibleTurns(Array.isArray(rec.turns) ? rec.turns : []); // DT Master BUGFIX
          for (let i = 0; i < turns.length; i++) {
            if (turnMatchesQuery(turns[i], qLower)) {
              matchCount++;
              matchedTurn = turns[i];
              matchedIdx = i + 1;
            }
          }
          if (titleHit || matchCount > 0) {
            hits.set(rec.chatId, {
              count: matchCount,
              turn: matchedTurn || (turns.length ? turns[turns.length - 1] : null),
              idx: matchedTurn ? matchedIdx : turns.length,
              total: turns.length,
            });
          }
          c.continue();
        };
        cur.onerror = () => resolve();
      });
    } catch {}

    if (seq !== HIST.searchSeq) return;
    HIST.chatMatches = hits;
    if (HIST.mode && HIST.view === 'chats') renderHistorySidebar();
  }

  function scheduleHistorySearch() {
    clearTimeout(HIST.searchTimer);
    if (HIST.searchClear) HIST.searchClear.classList.toggle('gch-show', Boolean(HIST.query));
    if (HIST.view === 'turns') {
      renderHistorySidebar();
      return;
    }
    if (!HIST.query.trim()) {
      HIST.searchSeq++;
      HIST.chatMatches = null;
      renderHistorySidebar();
      return;
    }
    HIST.searchTimer = setTimeout(() => runHistoryChatSearch(HIST.query), 140);
  }

  function updateHistoryButton() {
    if (!MM.historyBtn) return;
    MM.historyBtn.classList.toggle('gch-on', HIST.mode);
    MM.historyBtn.title = t('tipHistoryMode');
    MM.historyBtn.setAttribute('aria-label', MM.historyBtn.title);
  }

  function renderHistorySubBar() {
    if (!MM.histBarEl) return;
    if (!HIST.mode) {
      MM.histBarEl.classList.remove('gch-show');
      MM.histBarEl.replaceChildren();
      return;
    }
    MM.histBarEl.classList.add('gch-show');
    const frag = document.createDocumentFragment();

    if (HIST.view === 'chats') {
      if (hasLiveChat()) {
        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'gch-hb-back';
        backBtn.textContent = t('backChat');
        backBtn.addEventListener('click', () => exitHistoryMode());
        frag.appendChild(backBtn);
      }
      const lbl = document.createElement('span');
      lbl.className = 'gch-hb-label';
      lbl.textContent = `${t('archive')} · ${VAULT.metaMap.size}`;
      frag.appendChild(lbl);
    } else {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'gch-hb-back';
      backBtn.textContent = `${t('backChats')} (${VAULT.metaMap.size})`;
      backBtn.addEventListener('click', () => {
        HIST.navSeq++;
        unpin();
        HIST.view = 'chats';
        HIST.chatId = '';
        if (HIST.query.trim()) runHistoryChatSearch(HIST.query);
        else renderHistorySidebar();
      });
      const lbl = document.createElement('span');
      lbl.className = 'gch-hb-label';
      const meta = VAULT.metaMap.get(HIST.chatId);
      lbl.textContent = meta?.title || meta?.last?.q || t('untitledChat');
      lbl.title = lbl.textContent;
      frag.append(backBtn, lbl);
    }

    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'gch-hb-zip';
    expBtn.textContent = 'ZIP ↓';
    expBtn.title = t('zipExportTip');
    expBtn.addEventListener('click', () => exportVaultZip());

    const impBtn = document.createElement('button');
    impBtn.type = 'button';
    impBtn.className = 'gch-hb-zip';
    impBtn.textContent = 'ZIP ↑';
    impBtn.title = t('zipImportTip');
    impBtn.addEventListener('click', () => triggerZipImportDialog());

    const fbBtn = document.createElement('a');
    fbBtn.className = 'gch-hb-zip gch-hb-fb';
    fbBtn.href = FEEDBACK_TG_URL;
    fbBtn.target = '_blank';
    fbBtn.rel = 'noopener noreferrer';
    fbBtn.title = t('tipFeedback');
    fbBtn.setAttribute('aria-label', fbBtn.title);
    fbBtn.appendChild(makeSvg(ICON_FEEDBACK, 11.5, 1.9));

    frag.append(expBtn, impBtn, fbBtn);
    MM.histBarEl.replaceChildren(frag);
  }

  async function openHistoryChat(chatId) {
    if (!chatId) return;
    const seq = ++HIST.navSeq;
    unpin();
    HIST.chatId = chatId;
    HIST.view = 'turns';
    const rec = await loadChatFromVault(chatId);
    if (seq !== HIST.navSeq || !HIST.mode || HIST.view !== 'turns' || HIST.chatId !== chatId) return;
    HIST.turns = visibleTurns(Array.isArray(rec?.turns) ? rec.turns : []); // DT Master BUGFIX
    HIST.turnsById = new Map(HIST.turns.map((tr) => [tr.id, tr]));
    renderHistorySidebar();
  }

  function renderHistorySidebar() {
    ensureMinimap();
    updateHistoryButton();
    renderHistorySubBar();
    syncHistorySearchUI();
    updatePartialCacheBar();
    MM.rowById.clear();
    MM.inViewRows.clear();
    MM.orderedRowIds = [];

    const qLower = HIST.query.trim().toLowerCase();
    const noMatchTxt = getLang2() === 'ru' ? 'Ничего не найдено' : 'No matches found';

    if (HIST.view === 'chats') {
      let metas = Array.from(VAULT.metaMap.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      if (qLower && HIST.chatMatches) {
        metas = metas.filter((m) => HIST.chatMatches.has(m.chatId));
      } else if (qLower) {
        metas = metas.filter((m) =>
          (m.title || '').toLowerCase().includes(qLower)
          || (m.last?.q || '').toLowerCase().includes(qLower)
          || (m.last?.a || '').toLowerCase().includes(qLower)
        );
      }

      if (!metas.length) {
        const empty = document.createElement('div');
        empty.className = 'gch-mm-empty';
        empty.textContent = qLower ? noMatchTxt : t('emptyArchive');
        MM.listEl.replaceChildren(empty);
        applyDockLayout();
        return;
      }

      const frag = document.createDocumentFragment();
      for (let i = 0; i < metas.length; i++) {
        const m = metas[i];
        const hit = qLower ? HIST.chatMatches?.get(m.chatId) : null;
        const row = document.createElement('div');
        row.className = 'gch-mm-item';
        row.dataset.id = m.chatId;
        row.dataset.histChat = '1';
        row.dataset.idx = String(i);

        const top = document.createElement('div');
        top.className = 'gch-mm-top';
        const qEl = document.createElement('span');
        qEl.className = 'gch-mm-q';
        setHighlightedText(qEl, m.title || m.last?.q || t('untitledChat'), qLower, 6);
        top.appendChild(qEl);

        if (hit && hit.count > 0) {
          const hp = document.createElement('span');
          hp.className = 'gch-mm-pill gch-mm-img';
          hp.textContent = `⌕${hit.count}`;
          top.appendChild(hp);
        }
        if (m.missingCount > 0) {
          const mp = document.createElement('span');
          mp.className = 'gch-mm-pill gch-mm-miss';
          mp.textContent = `✕${m.missingCount}`;
          top.appendChild(mp);
        }
        const cp = document.createElement('span');
        cp.className = 'gch-mm-pill gch-mm-code';
        cp.textContent = String(m.count || 0);
        top.appendChild(cp);

        row.appendChild(top);
        MM.rowById.set(m.chatId, row);
        MM.orderedRowIds.push(m.chatId);
        frag.appendChild(row);
      }
      MM.listEl.replaceChildren(frag);
      applyDockLayout();
      return;
    }

    // historyView === 'turns'
    const matched = [];
    for (let i = 0; i < HIST.turns.length; i++) {
      if (!qLower || turnMatchesQuery(HIST.turns[i], qLower)) {
        matched.push({ item: HIST.turns[i], origIdx: i });
      }
    }

    if (!matched.length) {
      const empty = document.createElement('div');
      empty.className = 'gch-mm-empty';
      empty.textContent = qLower ? noMatchTxt : t('emptyArchive');
      MM.listEl.replaceChildren(empty);
      applyDockLayout();
      return;
    }

    const frag = document.createDocumentFragment();
    for (let i = 0; i < matched.length; i++) {
      const { item, origIdx } = matched[i];
      const row = buildTurnRowDom(item, i, { histTurn: true, origIdx, qLower });
      MM.rowById.set(item.id, row);
      MM.orderedRowIds.push(item.id);
      frag.appendChild(row);
    }

    MM.listEl.replaceChildren(frag);
    applyDockLayout();
  }

  async function enterHistoryMode(preferChatId = '') {
    const seq = ++HIST.navSeq;
    unpin();
    closeTrashMenu();
    HIST.mode = true;
    CFG.sidebarCollapsed = false;
    GM_setValue('sidebarCollapsed', false);

    try { await openVaultDb(); } catch {}
    if (seq !== HIST.navSeq || !HIST.mode) return;

    const targetId = preferChatId && VAULT.metaMap.has(preferChatId) ? preferChatId : '';
    if (targetId) {
      await openHistoryChat(targetId);
    } else {
      HIST.view = 'chats';
      HIST.chatId = '';
      if (HIST.query.trim()) runHistoryChatSearch(HIST.query);
      else renderHistorySidebar();
    }
  }

  function exitHistoryMode() {
    HIST.navSeq++;
    unpin();
    closeTrashMenu();
    HIST.mode = false;
    HIST.query = '';
    HIST.chatMatches = null;
    updateHistoryButton();
    if (MM.histBarEl) MM.histBarEl.classList.remove('gch-show');
    syncHistorySearchUI();

    if (!hasLiveChat()) {
      CFG.sidebarCollapsed = true;
      applyDockLayout();
      return;
    }
    MM.lastRenderSig = '';
    syncPage(false);
  }

  // --- Reworked Two-Step Trash Dropdown Menu ---
  function closeTrashMenu() {
    if (HIST.trashMenuEl) {
      HIST.trashMenuEl.remove();
      HIST.trashMenuEl = null;
    }
    document.removeEventListener('pointerdown', onTrashOutsideDown, true);
    window.removeEventListener('keydown', onTrashEsc, true);
  }

  function onTrashOutsideDown(e) {
    if (!HIST.trashMenuEl) return;
    if (HIST.trashMenuEl.contains(e.target) || (MM.clearBtn && MM.clearBtn.contains(e.target))) return;
    closeTrashMenu();
  }

  function onTrashEsc(e) {
    if (e.key === 'Escape') closeTrashMenu();
  }

  function getActiveTargetChatId() {
    if (HIST.mode && HIST.view === 'turns' && HIST.chatId) return HIST.chatId;
    return getChatId() || '';
  }

  function renderTrashStep1() {
    if (!HIST.trashMenuEl) return;
    const t0 = performance.now();
    const targetId = getActiveTargetChatId();

    const frag = document.createDocumentFragment();
    if (targetId && VAULT.metaMap.has(targetId)) {
      const btnCur = document.createElement('button');
      btnCur.type = 'button';
      btnCur.className = 'gch-tm-btn';
      btnCur.textContent = t('trashClearCur');
      btnCur.addEventListener('click', async () => {
        closeTrashMenu();
        unpin();
        await deleteChatFromVault(targetId);
        if (!HIST.mode && targetId === getChatId()) VAULT.pausedSaveChatId = targetId;
        MM.lastRenderSig = '';
        if (HIST.mode) {
          if (HIST.view === 'turns' && HIST.chatId === targetId) {
            HIST.view = 'chats';
            HIST.chatId = '';
          }
          if (HIST.query.trim() && HIST.view === 'chats') runHistoryChatSearch(HIST.query);
          else renderHistorySidebar();
        } else {
          syncPage(false, true, false, true);
        }
        syncNavCards(getChatId() || '', MM.itemsById.size, true);
        setStatus(t('clearedChat'), 2200);
      });
      frag.appendChild(btnCur);
    }

    const btnAll = document.createElement('button');
    btnAll.type = 'button';
    btnAll.className = 'gch-tm-btn gch-tm-danger';
    const lbl = document.createElement('span');
    lbl.textContent = t('trashDelAll');
    const sub = document.createElement('span');
    sub.className = 'gch-tm-sub';
    sub.textContent = `${VAULT.metaMap.size} ${t('chatsWord')}`;
    btnAll.append(lbl, sub);
    btnAll.addEventListener('click', () => renderTrashStep2());
    frag.appendChild(btnAll);

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'gch-tm-btn';
    btnCancel.textContent = t('trashCancel');
    btnCancel.addEventListener('click', closeTrashMenu);
    frag.appendChild(btnCancel);

    HIST.trashMenuEl.replaceChildren(frag);
    DBG.lastTrashMs = +(performance.now() - t0).toFixed(2);
  }

  function renderTrashStep2() {
    if (!HIST.trashMenuEl) return;
    const menuRef = HIST.trashMenuEl;
    const frag = document.createDocumentFragment();

    const warn = document.createElement('div');
    warn.className = 'gch-tm-warn';
    warn.textContent = t('trashWarn', VAULT.metaMap.size, '…');
    frag.appendChild(warn);
    getVaultStats().then((stats) => {
      if (HIST.trashMenuEl === menuRef && warn.isConnected) {
        warn.textContent = t('trashWarn', stats.chatCount, stats.mb);
      }
    });

    const btnBackup = document.createElement('button');
    btnBackup.type = 'button';
    btnBackup.className = 'gch-tm-btn';
    btnBackup.textContent = t('trashBackupFirst');
    btnBackup.addEventListener('click', () => exportVaultZip());
    frag.appendChild(btnBackup);

    const btnYes = document.createElement('button');
    btnYes.type = 'button';
    btnYes.className = 'gch-tm-btn gch-tm-danger';
    btnYes.textContent = t('trashConfirmAll');
    btnYes.addEventListener('click', async () => {
      closeTrashMenu();
      unpin();
      await clearEntireVault();
      VAULT.pausedSaveChatId = getChatId() || '';
      HIST.query = '';
      HIST.chatMatches = null;
      MM.lastRenderSig = '';
      if (HIST.mode) {
        HIST.view = 'chats';
        HIST.chatId = '';
        HIST.turns = [];
        HIST.turnsById.clear();
        renderHistorySidebar();
      } else {
        syncPage(false, true, false, true);
      }
      syncNavCards('', 0, true);
      setStatus(t('clearedAll'), 2400);
    });
    frag.appendChild(btnYes);

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'gch-tm-btn';
    btnCancel.textContent = t('trashCancel');
    btnCancel.addEventListener('click', closeTrashMenu);
    frag.appendChild(btnCancel);

    HIST.trashMenuEl.replaceChildren(frag);
  }

  function toggleTrashMenu() {
    if (HIST.trashMenuEl) {
      closeTrashMenu();
      return;
    }
    if (!MM.clearBtn) return;
    HIST.trashMenuEl = document.createElement('div');
    HIST.trashMenuEl.id = 'gch-trash-menu';
    document.body.appendChild(HIST.trashMenuEl);

    const r = MM.clearBtn.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - 256, r.left));
    HIST.trashMenuEl.style.left = `${Math.round(left)}px`;
    HIST.trashMenuEl.style.top = `${Math.round(r.bottom + 5)}px`;

    document.addEventListener('pointerdown', onTrashOutsideDown, { capture: true, passive: true });
    window.addEventListener('keydown', onTrashEsc, { capture: true, passive: true });
    renderTrashStep1();
  }

  // --- Standard Hover Preview Popup ---
  function fillTipContent(item, { titleText = '', prefix = '', metaText = '', statsTurn = null } = {}) {
    const frag = document.createDocumentFragment();
    if (titleText) {
      const tEl = document.createElement('div');
      tEl.className = 'gch-tip-title';
      tEl.textContent = titleText;
      frag.appendChild(tEl);
    }
    if (metaText || statsTurn) {
      const mEl = document.createElement('div');
      mEl.className = 'gch-tip-meta';
      if (metaText) mEl.appendChild(document.createTextNode(metaText));
      if (statsTurn) {
        const stSpan = document.createElement('span');
        stSpan.className = 'gch-rd-stats';
        if (appendTurnStatsNodes(stSpan, statsTurn)) {
          if (metaText) mEl.appendChild(document.createTextNode(' · '));
          mEl.appendChild(stSpan);
        }
      }
      if (mEl.childNodes.length) frag.appendChild(mEl);
    }

    if (item) {
      const qEl = document.createElement('div');
      qEl.className = 'gch-tip-q';
      qEl.textContent = prefix + item.q;
      frag.appendChild(qEl);

      if (item.a) {
        const aEl = document.createElement('div');
        aEl.className = 'gch-tip-a';
        aEl.textContent = item.a;
        frag.appendChild(aEl);
      }

      const imgCount = item.i || 0;
      const vidCount = item.v || 0;
      const files = Array.isArray(item.f) ? item.f : [];
      const codes = Array.isArray(item.c) ? item.c : [];
      if (imgCount || vidCount || files.length || codes.length) {
        const row = document.createElement('div');
        row.className = 'gch-tip-codes';
        if (imgCount) row.appendChild(makeMediaPill('img', imgCount, true));
        if (vidCount) row.appendChild(makeMediaPill('vid', vidCount, true));
        for (const [ext, cnt] of files) row.appendChild(makeFilePill([[ext, cnt]]));
        for (const [lang, lines] of codes) {
          const badge = document.createElement('span');
          badge.className = 'gch-mm-pill gch-mm-code';
          badge.textContent = `${lang} · ${formatLines(lines)}`;
          row.appendChild(badge);
        }
        frag.appendChild(row);
      }
    }

    MM.tipEl.replaceChildren(frag);
  }

  function showTip(itemEl) {
    if (!MM.minimapEl || MM.isScrubbing || HIST.pinnedTurnId || MM.minimapEl.classList.contains('gch-resizing')) return;
    const id = itemEl.dataset.id;

    if (HIST.mode) {
      if (HIST.view === 'chats') {
        const hit = HIST.query.trim() ? HIST.chatMatches?.get(id) : null;
        if (hit?.turn) {
          showReaderPopup(hit.turn, hit.idx || 1, hit.total || 1, false, true, id);
          return;
        }
        const memChat = VAULT.chatMem.get(id);
        if (memChat?.turns?.length) {
          const visible = visibleTurns(memChat.turns);
          if (visible.length) {
            showReaderPopup(visible[visible.length - 1], visible.length, visible.length, false, true, id);
            return;
          }
        }
        const meta = VAULT.metaMap.get(id);
        if (!meta?.last) return;
        const synthTurn = {
          id: meta.last.id || id,
          q: meta.last.q,
          qFull: meta.last.q,
          a: meta.last.a,
          aFull: meta.last.a,
          codes: [],
          c: meta.last.c || [],
          images: [],
          genSec: meta.last.genSec || 0,
          genChars: meta.last.genChars || 0,
          genModel: meta.last.genModel || '',
          missing: Boolean(meta.last.missing),
        };
        showReaderPopup(synthTurn, meta.count || 1, meta.count || 1, false, true, id);
        return;
      }
      const turn = HIST.turnsById.get(id);
      if (!turn) return;
      const origIdx = Number(itemEl.dataset.origIdx ?? itemEl.dataset.idx) + 1;
      showReaderPopup(turn, origIdx, HIST.turns.length, false);
      return;
    }

    const item = MM.itemsById.get(id);
    if (!item) return;
    if (item.missing) {
      const idx = Number(itemEl.dataset.idx) + 1;
      showReaderPopup(item, idx, MM.orderedRowIds.length, false);
      return;
    }

    ensureTip();
    resetTipMode();
    clearTimeout(MM.navTipReleaseTimer);
    MM.navTipReleaseTimer = 0;
    document.body?.classList.remove('gch-nav-tip-on');
    const isCached = itemEl.classList.contains('gch-cached');
    const turnNum = Number(itemEl.dataset.idx) + 1;
    fillTipContent(item, { prefix: isCached ? t('cached') : '', metaText: `#${turnNum} / ${MM.orderedRowIds.length}`, statsTurn: item });
    MM.tipEl.classList.add('gch-show');

    const iRect = itemEl.getBoundingClientRect();
    const mLeft = MM.leftPx || MM.minimapEl.getBoundingClientRect().left;
    const tipH = MM.tipEl.offsetHeight || 240;
    const top = Math.max(12, Math.min(window.innerHeight - tipH - 12, iRect.top));
    MM.tipEl.style.left = 'auto';
    MM.tipEl.style.right = `${Math.round(window.innerWidth - mLeft + 8)}px`;
    MM.tipEl.style.top = `${Math.round(top)}px`;
  }

  function showNavTip(navItem, chatId) {
    if (!hasLeftTips() || !navItem?.isConnected || HIST.pinnedTurnId) return;
    const entry = chatId ? VAULT.metaMap.get(chatId) : null;
    const titleText = getNavItemTitle(navItem);
    if (!entry?.last && !titleText) return;

    ensureTip();
    resetTipMode();
    if (entry?.last) {
      const n = entry.count || 1;
      const metaText = `${t('lastMsg')} · ${t('total')} ${n}`;
      fillTipContent(entry.last, { titleText, metaText });
    } else {
      MM.tipEl.classList.add('gch-tip-compact');
      fillTipContent(null, { titleText, metaText: VAULT.ready ? t('navUncachedMeta') : '' });
    }
    MM.tipEl.classList.add('gch-show');

    const navRect = (MM.boundSidenavEl || navItem).getBoundingClientRect();
    const iRect = navItem.getBoundingClientRect();
    const tipH = MM.tipEl.offsetHeight || 64;
    const tipW = MM.tipEl.offsetWidth || 320;
    const top = Math.max(12, Math.min(window.innerHeight - tipH - 12, iRect.top));
    const left = Math.max(8, Math.min(window.innerWidth - tipW - 12, navRect.right + 10));
    MM.tipEl.style.right = 'auto';
    MM.tipEl.style.left = `${Math.round(left)}px`;
    MM.tipEl.style.top = `${Math.round(top)}px`;
  }

  function releaseNavTipSuppression(immediate = false) {
    clearTimeout(MM.navTipReleaseTimer);
    MM.navTipReleaseTimer = 0;
    if (immediate) {
      document.body?.classList.remove('gch-nav-tip-on');
    } else {
      MM.navTipReleaseTimer = setTimeout(() => {
        MM.navTipReleaseTimer = 0;
        if (!MM.hoveredNavItem) document.body?.classList.remove('gch-nav-tip-on');
      }, 450);
    }
  }

  function hideTip(immediateRelease = false) {
    if (HIST.pinnedTurnId) return;
    MM.hoveredNavItem = null;
    revokeReaderUrls();
    if (MM.tipEl) MM.tipEl.classList.remove('gch-show', 'gch-reader', 'gch-reader-pinned', 'gch-tip-compact');
    releaseNavTipSuppression(immediateRelease);
  }

  function setStatus(text, autoClearMs = 0) {
    clearTimeout(MM.statusClearTimer);
    if (!MM.statusEl) return;
    if (!text) {
      MM.statusEl.textContent = '';
      MM.statusEl.classList.remove('gch-show');
      return;
    }
    MM.statusEl.textContent = text;
    MM.statusEl.classList.add('gch-show');
    if (autoClearMs > 0) MM.statusClearTimer = setTimeout(() => setStatus(''), autoClearMs);
  }

  function updatePartialCacheBar(chatId = getChatId(), domCount = MM.lastDomTurnCount, totalVisible = MM.itemsById.size) {
    const meta = chatId ? VAULT.metaMap.get(chatId) : null;
    const hasOlderDom = hasOlderTurnsPlaceholder(MM.scrollerEl);
    const fully = Boolean(meta?.fullyIndexed);
    const likelyPartial = Boolean(
      chatId && !HIST.mode && !MM.activeHistoryJob && !MM.batchIndexJob && !fully && (hasOlderDom || domCount >= 10 || totalVisible >= 10)
    );
    if (MM.partialBarEl) {
      MM.partialBarEl.classList.toggle('gch-show', likelyPartial);
      if (likelyPartial) {
        MM.partialBarEl.textContent = t('partialCacheBar');
        MM.partialBarEl.title = t('partialCacheTip');
      }
    }
    if (MM.indexBtn) {
      MM.indexBtn.classList.toggle('gch-partial-dot', likelyPartial);
      MM.indexBtn.title = fully ? t('fullyCachedTip') : (likelyPartial ? t('partialCacheTip') : t('tipIdx'));
      MM.indexBtn.setAttribute('aria-label', MM.indexBtn.title);
    }
  }

  function setBtnMeta(btn, title, { on, tag, text } = {}) {
    if (!btn) return;
    if (on !== undefined) btn.classList.toggle('gch-on', Boolean(on));
    if (tag !== undefined) {
      if (tag) btn.dataset.tag = String(tag);
      else delete btn.dataset.tag;
    }
    if (text !== undefined) btn.textContent = text;
    if (title !== undefined) {
      btn.title = title;
      btn.setAttribute('aria-label', title);
    }
  }

  function makeCtrlBtn({ id, cls, icon, iconSize = 13.5, stroke = 1.85, node, text, title, onClick, onContext }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    if (id) btn.id = id;
    btn.className = cls ? `gch-ctrl-btn ${cls}` : 'gch-ctrl-btn';
    if (node) btn.appendChild(node);
    else if (icon) btn.appendChild(makeSvg(icon, iconSize, stroke));
    else if (text !== undefined) btn.textContent = text;
    if (title) setBtnMeta(btn, title);
    if (onClick) btn.addEventListener('click', onClick);
    if (onContext) btn.addEventListener('contextmenu', onContext);
    return btn;
  }

  function updateDisclaimerButton() {
    setBtnMeta(MM.disclaimerBtn, `${t('tipDisc')}: ${!CFG.showDisclaimer ? t('on') : t('off')}`, { on: !CFG.showDisclaimer });
  }
  function updateLinesButton() {
    setBtnMeta(MM.linesBtn, `${t('tipLines')}: ${CFG.lineLimit}`, { text: `${CFG.lineLimit}L` });
  }
  function updateWideButton() {
    setBtnMeta(MM.wideBtn, `${t('tipWide')}: ${CFG.wideChat ? t('on') : t('off')}`, { on: CFG.wideChat });
  }
  function updateUsageButton() {
    const modeName = CFG.usageMode === 1 ? t('usageOnly') : CFG.usageMode === 2 ? t('usageLock') : CFG.usageMode === 3 ? t('lockOnly') : t('off');
    const modelLine = isModelLockOn() ? `\n${t('modelSaved')}: ${CFG.savedModelPref.full || t('modelNone')}` : '';
    setBtnMeta(MM.usageBtn, `${t('tipUsage')}: ${modeName}${modelLine}\n${t('usageHint')}`, {
      on: CFG.usageMode > 0,
      tag: CFG.usageMode === 2 ? 'L' : CFG.usageMode === 3 ? 'M' : '',
    });
  }
  function updateNavCardsButton() {
    const state = CFG.navCardMode === 1 ? t('color') : CFG.navCardMode === 2 ? t('gray') : t('off');
    setBtnMeta(MM.navCardsBtn, `${t('tipCards')}: ${state}`, { on: CFG.navCardMode > 0, tag: CFG.navCardMode === 2 ? 'G' : '' });
  }
  function updateLeftModsButton() {
    const state = CFG.leftModMode === 3 ? t('modsAll') : CFG.leftModMode === 1 ? t('modsOnly') : CFG.leftModMode === 2 ? t('tipsOnly') : t('off');
    setBtnMeta(MM.leftModsBtn, `${t('tipLeftMods')}: ${state}`, {
      on: CFG.leftModMode > 0,
      tag: CFG.leftModMode === 1 ? 'M' : CFG.leftModMode === 2 ? 'T' : '',
    });
  }
  function updateSoundButton(btn, kind, val) {
    const name = kind === 'start' ? t('tipSndStart') : t('tipSndDone');
    setBtnMeta(btn, `${name}: ${val > 0 ? `#${val}` : t('off')} (${t('tipSndHint')})`, { on: val > 0, tag: val > 0 ? String(val) : '' });
  }

  function buildSizeControl(key, iconPath, filled, tipText, iconSize = 12) {
    const group = document.createElement('div');
    group.className = 'gch-sz-group';
    const lbl = document.createElement('button');
    lbl.type = 'button'; lbl.className = 'gch-sz-lbl';
    lbl.appendChild(makeSvg(iconPath, iconSize, 2, filled));
    lbl.dataset.baseTip = tipText;
    lbl.setAttribute('aria-label', tipText);
    lbl.addEventListener('click', () => changeScale(key, 0));
    MM.scaleLabels[key] = lbl;

    const mkStep = (sym, delta) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'gch-sz-btn';
      setBtnMeta(b, `${tipText}: ${sym}`, { text: sym });
      b.addEventListener('click', () => changeScale(key, delta));
      return b;
    };
    group.append(lbl, mkStep('−', -SCALE_STEP), mkStep('+', SCALE_STEP));
    return group;
  }

  function scrubToClientY(clientY) {
    if (HIST.mode || !MM.scrollerEl || !MM.viewportEl || !MM.listEl) return;
    const vpRect = MM.viewportEl.getBoundingClientRect();
    let y;
    if (MM.mode === 'pan' && MM.maxPan > 0) {
      const dz = Math.min(PAN_DEADZONE, vpRect.height * 0.25);
      const panFrac = clamp01((clientY - vpRect.top - dz) / Math.max(1, vpRect.height - dz * 2));
      setPanTarget(panFrac * MM.maxPan, true);
      y = clientY - vpRect.top + MM.panY;
    } else {
      y = clientY - vpRect.top;
    }

    const rows = MM.listEl.querySelectorAll('.gch-mm-item');
    if (!rows.length) return;

    let targetRow = rows[rows.length - 1];
    for (const r of rows) {
      if (y <= r.offsetTop + r.offsetHeight) { targetRow = r; break; }
    }

    const frac = clamp01((y - targetRow.offsetTop) / Math.max(1, targetRow.offsetHeight));
    const turnEl = document.getElementById(targetRow.dataset.id);
    if (!turnEl) {
      if (targetRow.classList.contains('gch-cached')) MM.scrollerEl.scrollTop = 0;
      return;
    }

    const sRect = MM.scrollerEl.getBoundingClientRect();
    const tRect = turnEl.getBoundingClientRect();
    MM.scrollerEl.scrollTop = Math.max(0, MM.scrollerEl.scrollTop + (tRect.top - sRect.top) + frac * tRect.height - 12);
  }

  function bindDragResizer({ id, cls, canStart, getStartW, onStart, onMove, onEnd, onReset }) {
    const el = document.createElement('div');
    if (id) el.id = id;
    if (cls) el.className = cls;
    el.title = t('tipResize');
    let startX = 0; let startW = 0; let dragging = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (canStart && !canStart())) return;
      e.preventDefault();
      dragging = true; startX = e.clientX; startW = getStartW();
      onStart(); hideTip(true);
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => { if (dragging) onMove(startW, e.clientX - startX); });
    const finish = (e) => {
      if (!dragging) return;
      dragging = false;
      try { el.releasePointerCapture(e.pointerId); } catch {}
      onEnd();
    };
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('dblclick', onReset);
    return el;
  }

  function buildMinimapResizer() {
    return bindDragResizer({
      cls: 'gch-mm-resizer',
      getStartW: () => MM.minimapEl.getBoundingClientRect().width,
      onStart: () => MM.minimapEl.classList.add('gch-resizing'),
      onMove: (startW, dx) => {
        const nextW = Math.max(MIN_MAP_WIDTH, Math.min(getMaxSidebarWidth(), Math.round(startW - dx)));
        CFG.savedWidth = nextW;
        document.documentElement.style.setProperty('--gch-dock-w', `${nextW}px`);
      },
      onEnd: () => {
        MM.minimapEl.classList.remove('gch-resizing');
        GM_setValue('mapWidth', CFG.savedWidth);
        syncUsageWidth();
      },
      onReset: () => { CFG.savedWidth = 0; GM_setValue('mapWidth', 0); applyDockLayout(); },
    });
  }

  function buildMinimapHeader() {
    const header = document.createElement('div');
    header.className = 'gch-mm-header';

    MM.indexBtn = makeCtrlBtn({
      icon: ICON_INDEX, stroke: 1.9, title: t('tipIdx'),
      onClick: () => { if (MM.batchIndexJob) cancelBatchIndex(); else if (MM.activeHistoryJob?.kind === 'index') cancelHistoryJob(); else indexFullChat(); },
    });
    MM.indexAllBtn = makeCtrlBtn({
      icon: ICON_INDEX_ALL, iconSize: 13, stroke: 1.9, title: t('tipIdxAll'),
      onClick: () => { if (MM.batchIndexJob) cancelBatchIndex(); else indexAllChats(); },
    });
    MM.clearBtn = makeCtrlBtn({
      icon: ICON_TRASH, iconSize: 13, stroke: 1.8, title: t('tipClear'),
      onClick: (e) => { e.preventDefault(); e.stopPropagation(); toggleTrashMenu(); },
    });
    MM.historyBtn = makeCtrlBtn({
      id: 'gch-history-btn', cls: 'gch-ctrl-gap', icon: ICON_HISTORY,
      onClick: () => { if (HIST.mode) exitHistoryMode(); else enterHistoryMode(getChatId() || ''); },
    });
    MM.linesBtn = makeCtrlBtn({
      cls: 'gch-lines-btn',
      onClick: () => {
        const val = parseInt(prompt(t('askLines'), String(CFG.lineLimit)), 10);
        if (!Number.isFinite(val) || val < 1 || val > 200) return;
        CFG.lineLimit = val; GM_setValue('lineLimit', val);
        updateCollapsedHeightVar(); updateLinesButton();
        getStandaloneCodeBlocks().forEach((b) => { delete b.dataset.gchDone; });
        processFileViewers(document, true);
        document.querySelectorAll('[data-testid="user-prompt-bubble"]').forEach((b) => { delete b.dataset.gchQDone; delete b.dataset.gchQFit; });
        syncPage(true);
      },
    });
    MM.toggleAllBtn = makeCtrlBtn({
      icon: ICON_EXPAND, iconSize: 14, stroke: 1.9,
      onClick: () => {
        getStandaloneCodeBlocks(document, ':not([data-gch-done="1"])').forEach((b) => processCodeBlock(b, false, false));
        processFileViewers(document, false);
        const blocks = getStandaloneCodeBlocks(document, ':not([data-gch-short="1"])');
        const viewers = Array.from(document.querySelectorAll('[data-gch-file-spoiler="1"]:not([data-gch-short="1"])'));
        const openAll = [...blocks, ...viewers].some((b) => b.dataset.gchOpen !== '1');
        blocks.forEach((b) => {
          if (openAll) b.dataset.gchOpen = '1'; else delete b.dataset.gchOpen;
          updateCodeBlockUI(b, openAll, Number(b.dataset.gchLines) || 0);
        });
        viewers.forEach((v) => {
          if (openAll) v.dataset.gchOpen = '1'; else delete v.dataset.gchOpen;
          updateFileViewerUI(v, openAll, Number(v.dataset.gchFileLines) || 0);
        });
        updateToggleAllButton(); scheduleScrollIndicator();
      },
    });
    MM.wideBtn = makeCtrlBtn({
      icon: ICON_WIDE, stroke: 1.9,
      onClick: () => {
        CFG.wideChat = !CFG.wideChat; GM_setValue('wideChat', CFG.wideChat);
        document.body?.classList.toggle('gch-wide', CFG.wideChat); updateWideButton();
        document.querySelectorAll('[data-testid="user-prompt-bubble"]').forEach((b) => { delete b.dataset.gchQDone; processUserQuery(b, true); });
        scheduleScrollIndicator();
      },
    });
    MM.startSndBtn = makeCtrlBtn({
      icon: ICON_SND_START, stroke: 1.8,
      onClick: () => {
        CFG.sndStart = (CFG.sndStart + 1) % 5; GM_setValue('sndStart', CFG.sndStart);
        updateSoundButton(MM.startSndBtn, 'start', CFG.sndStart);
        if (CFG.sndStart > 0) playSound('start', CFG.sndStart);
      },
    });
    MM.doneSndBtn = makeCtrlBtn({
      icon: ICON_SND_DONE, stroke: 1.8,
      onClick: () => {
        CFG.sndDone = (CFG.sndDone + 1) % 5; GM_setValue('sndDone', CFG.sndDone);
        updateSoundButton(MM.doneSndBtn, 'done', CFG.sndDone);
        if (CFG.sndDone > 0) playSound('done', CFG.sndDone);
      },
    });
    const hideBtn = makeCtrlBtn({
      cls: 'gch-hide-btn', node: makeHideIcon(15), title: t('tipHide'),
      onClick: () => setSidebarCollapsed(true),
    });
    updateHistoryButton(); updateLinesButton(); updateToggleAllButton(); updateWideButton();
    updateSoundButton(MM.startSndBtn, 'start', CFG.sndStart); updateSoundButton(MM.doneSndBtn, 'done', CFG.sndDone);
    header.append(MM.indexBtn, MM.indexAllBtn, MM.clearBtn, MM.historyBtn, MM.linesBtn, MM.toggleAllBtn, MM.wideBtn, MM.startSndBtn, MM.doneSndBtn, hideBtn);
    return header;
  }

  function buildMinimapSizesBar() {
    const sizesBar = document.createElement('div');
    sizesBar.className = 'gch-mm-sizes';

    MM.navCardsBtn = makeCtrlBtn({
      text: '#',
      onClick: () => {
        CFG.navCardMode = (CFG.navCardMode + 1) % 3; GM_setValue('navCardMode', CFG.navCardMode);
        updateNavCardsButton(); syncNavCards(getChatId() || '', MM.itemsById.size, true);
      },
    });
    MM.leftModsBtn = makeCtrlBtn({
      icon: ICON_LEFT_MODS, stroke: 1.8,
      onClick: () => {
        CFG.leftModMode = ({ 3: 1, 1: 2, 2: 0, 0: 3 })[CFG.leftModMode] ?? 3;
        GM_setValue('leftModMode', CFG.leftModMode); updateLeftModsButton(); hideTip(true);
        MM.lastCachedNavSig = '';
        if (MM.boundSidenavEl) ensureLeftSidebarControls(MM.boundSidenavEl); else applyLeftSidebarLayout(true);
        if (!hasLeftLayoutMods()) disableLeftPan();
        syncNavCards(getChatId() || '', MM.itemsById.size, true);
        updateLeftInlineControls();
        syncUsageWidth();
      },
    });
    MM.usageBtn = makeCtrlBtn({
      icon: ICON_USAGE, stroke: 1.9,
      onClick: () => {
        CFG.usageMode = (CFG.usageMode + 1) % 4; GM_setValue('usageMode', CFG.usageMode);
        if (isModelLockOn() && !CFG.savedModelPref.primary) { const cur = readModelPill(); if (cur.primary) saveModelPreference(cur, true); }
        if (!isModelLockOn()) clearModelTooltipNotes();
        updateUsageButton(); ensureUsageBar();
        if (isModelLockOn() && CFG.savedModelPref.primary) scheduleModelEnforce(250, true);
      },
      onContext: (e) => {
        e.preventDefault();
        const cur = readModelPill();
        if (!cur.primary) return;
        if (!isModelLockOn()) { CFG.usageMode = CFG.usageMode === 1 ? 2 : 3; GM_setValue('usageMode', CFG.usageMode); ensureUsageBar(); }
        saveModelPreference(cur, true); GEN.modelLockPathTried = location.pathname;
      },
    });
    MM.disclaimerBtn = makeCtrlBtn({
      cls: 'gch-ctrl-gap', icon: ICON_DISCLAIMER,
      onClick: () => {
        CFG.showDisclaimer = !CFG.showDisclaimer; GM_setValue('showDisclaimer', CFG.showDisclaimer);
        document.body?.classList.toggle('gch-hide-disclaimer', !CFG.showDisclaimer); updateDisclaimerButton();
      },
    });
    updateNavCardsButton(); updateLeftModsButton(); updateUsageButton(); updateDisclaimerButton();

    sizesBar.append(
      MM.navCardsBtn, MM.leftModsBtn, MM.usageBtn, MM.disclaimerBtn,
      buildSizeControl('left', ICON_GEMINI, true, t('tipLeftSz'), 15),
      buildSizeControl('chat', ICON_TEXT, false, t('tipChatSz'), 12),
      buildSizeControl('map', ICON_SIDEBAR, false, t('tipMapSz'), 12),
    );
    return sizesBar;
  }

  function buildHistorySearchBox() {
    HIST.searchEl = document.createElement('div');
    HIST.searchEl.id = 'gch-hist-search';
    HIST.searchInput = document.createElement('input');
    HIST.searchInput.type = 'text';
    HIST.searchInput.autocomplete = 'off';
    HIST.searchInput.spellcheck = false;
    HIST.searchInput.addEventListener('input', () => {
      HIST.query = HIST.searchInput.value;
      scheduleHistorySearch();
    });
    HIST.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && HIST.query) {
        e.stopPropagation();
        HIST.query = '';
        HIST.searchInput.value = '';
        scheduleHistorySearch();
      }
    });
    HIST.searchClear = document.createElement('button');
    HIST.searchClear.type = 'button';
    HIST.searchClear.className = 'gch-hs-clr';
    HIST.searchClear.textContent = '✕';
    HIST.searchClear.addEventListener('click', () => {
      HIST.query = '';
      HIST.searchInput.value = '';
      scheduleHistorySearch();
      HIST.searchInput.focus();
    });
    HIST.searchEl.append(HIST.searchInput, HIST.searchClear);
    return HIST.searchEl;
  }

  function bindMinimapViewportEvents() {
    let ptrDown = false;
    let ptrStartY = 0;

    MM.viewportEl.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      const rect = MM.viewportEl.getBoundingClientRect();
      MM.vpTop = rect.top;
      MM.vpH = rect.height;
      MM.leftPx = MM.minimapEl.getBoundingClientRect().left;
      if (MM.railEl) MM.railH = MM.railEl.clientHeight || rect.height;
      MM.panHover = true;
      MM.bodyEl.classList.add('gch-pan-hover');
    });
    MM.viewportEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.pointerType === 'touch') return;
      ptrDown = true;
      ptrStartY = e.clientY;
      if (MM.mode === 'pan') setPanTarget(MM.panY, true);
    });
    MM.viewportEl.addEventListener('pointermove', (e) => {
      if (ptrDown) {
        if (!HIST.mode && !MM.isScrubbing && Math.abs(e.clientY - ptrStartY) >= 5) {
          MM.isScrubbing = true;
          cancelJumpAnim();
          cancelHistoryJob();
          unpin();
          hideTip(true);
          MM.minimapEl.classList.add('gch-scrubbing');
          try { MM.viewportEl.setPointerCapture(e.pointerId); } catch {}
        }
        if (MM.isScrubbing) scrubToClientY(e.clientY);
        return;
      }
      if (e.pointerType === 'touch' || HIST.pinnedTurnId) return;
      if (MM.mode === 'pan' && MM.maxPan > 0 && MM.vpH > 0) {
        const dz = Math.min(PAN_DEADZONE, MM.vpH * 0.25);
        const frac = clamp01((e.clientY - MM.vpTop - dz) / Math.max(1, MM.vpH - dz * 2));
        setPanTarget(frac * MM.maxPan, false);
      }
    });
    const endScrub = (e) => {
      if (!ptrDown) return;
      ptrDown = false;
      if (MM.isScrubbing) {
        MM.isScrubbing = false;
        MM.suppressClickUntil = Date.now() + 80;
        MM.minimapEl.classList.remove('gch-scrubbing');
        try { MM.viewportEl.releasePointerCapture(e.pointerId); } catch {}
      }
    };
    MM.viewportEl.addEventListener('pointerup', endScrub);
    MM.viewportEl.addEventListener('pointercancel', endScrub);

    MM.viewportEl.addEventListener('click', (e) => {
      if (Date.now() < MM.suppressClickUntil) return;
      const item = e.target.closest('.gch-mm-item');
      if (!item) return;
      const id = item.dataset.id;

      if (HIST.mode) {
        if (HIST.view === 'chats') {
          openHistoryChat(id);
        } else {
          const turn = HIST.turnsById.get(id);
          const origIdx = Number(item.dataset.origIdx ?? item.dataset.idx) + 1;
          handleReaderClickFSM(id, turn, origIdx, HIST.turns.length);
        }
        return;
      }

      const liveItem = MM.itemsById.get(id);
      if (liveItem?.missing) {
        handleReaderClickFSM(id, liveItem, Number(item.dataset.idx) + 1, MM.orderedRowIds.length);
        return;
      }

      unpin();
      hideTip(true);
      navigateToTurn(id);
    });

    MM.viewportEl.addEventListener('mouseover', (e) => {
      if (HIST.pinnedTurnId || MM.isScrubbing) return;
      const item = e.target.closest('.gch-mm-item');
      if (!item || item === MM.pendingTipEl) return;
      MM.pendingTipEl = item;
      clearTimeout(MM.tipTimer);
      const delay = MM.mode === 'pan' && Math.abs(MM.panTarget - MM.panY) > 12 ? 95 : 35;
      MM.tipTimer = setTimeout(() => {
        MM.tipTimer = 0;
        if (MM.panHover && MM.pendingTipEl?.isConnected && !HIST.pinnedTurnId && !MM.isScrubbing) showTip(MM.pendingTipEl);
      }, delay);
    });
    MM.viewportEl.addEventListener('mouseleave', () => {
      MM.panHover = false;
      MM.pendingTipEl = null;
      clearTimeout(MM.tipTimer);
      MM.tipTimer = 0;
      MM.bodyEl.classList.remove('gch-pan-hover');
      if (MM.mode === 'pan') setPanTarget(MM.panY, true);
      if (!HIST.pinnedTurnId) hideTip(true);
    });
  }

  function buildMinimapBody() {
    MM.bodyEl = document.createElement('div');
    MM.bodyEl.className = 'gch-mm-body';

    MM.railEl = document.createElement('div');
    MM.railEl.className = 'gch-mm-rail';
    MM.railMarksEl = document.createElement('div');
    MM.railMarksEl.className = 'gch-mm-rail-marks';
    MM.railThumbEl = document.createElement('div');
    MM.railThumbEl.className = 'gch-mm-rail-thumb';
    MM.railEl.append(MM.railMarksEl, MM.railThumbEl);

    MM.viewportEl = document.createElement('div');
    MM.viewportEl.className = 'gch-mm-viewport';

    MM.listEl = document.createElement('div');
    MM.listEl.className = 'gch-mm-list';
    MM.viewportEl.appendChild(MM.listEl);
    MM.bodyEl.append(MM.railEl, MM.viewportEl);

    bindMinimapViewportEvents();
    return MM.bodyEl;
  }

  function buildReopenButton() {
    MM.edgeDockEl = document.createElement('div');
    MM.edgeDockEl.id = 'gch-edge-dock';

    MM.reopenBtn = document.createElement('button');
    MM.reopenBtn.id = 'gch-reopen-btn';
    MM.reopenBtn.type = 'button';
    MM.reopenBtn.title = t('tipOpen');
    MM.reopenBtn.setAttribute('aria-label', MM.reopenBtn.title);
    MM.reopenBtn.appendChild(makeSvg(ICON_SHOW, 16, 2));
    MM.reopenBtn.addEventListener('click', () => {
      if (hasLiveChat()) {
        HIST.mode = false;
        setSidebarCollapsed(false);
      } else {
        enterHistoryMode('');
      }
    });

    const fb = document.createElement('a');
    fb.id = 'gch-feedback-btn';
    fb.href = FEEDBACK_TG_URL;
    fb.target = '_blank';
    fb.rel = 'noopener noreferrer';
    fb.title = t('tipFeedback');
    fb.setAttribute('aria-label', fb.title);
    fb.appendChild(makeSvg(ICON_FEEDBACK, 12.5, 1.8));

    MM.edgeDockEl.append(MM.reopenBtn, fb);
    return MM.edgeDockEl;
  }

  function ensureMinimap() {
    if (MM.minimapEl || !document.body) return;

    MM.minimapEl = document.createElement('aside');
    MM.minimapEl.id = 'gch-minimap';
    MM.minimapEl.setAttribute('aria-label', t('tipOpen'));

    MM.histBarEl = document.createElement('div');
    MM.histBarEl.id = 'gch-hist-bar';

    MM.statusEl = document.createElement('div');
    MM.statusEl.className = 'gch-mm-status';
    MM.statusEl.addEventListener('click', () => {
      if (MM.batchIndexJob) cancelBatchIndex();
      else cancelHistoryJob();
    });

    MM.partialBarEl = document.createElement('button');
    MM.partialBarEl.id = 'gch-partial-bar';
    MM.partialBarEl.type = 'button';
    MM.partialBarEl.textContent = t('partialCacheBar');
    MM.partialBarEl.title = t('partialCacheTip');
    MM.partialBarEl.addEventListener('click', () => indexFullChat());

    MM.minimapEl.append(
      buildMinimapResizer(),
      buildMinimapHeader(),
      buildMinimapSizesBar(),
      MM.histBarEl,
      buildHistorySearchBox(),
      MM.statusEl,
      MM.partialBarEl,
      buildMinimapBody(),
    );
    document.body.appendChild(MM.minimapEl);
    applyTextScales(true);
    document.body.appendChild(buildReopenButton());
  }
  function cancelJumpAnim() {
    if (MM.jumpAnimCancel) { MM.jumpAnimCancel(); MM.jumpAnimCancel = null; }
  }

  function clearMessageGlow() {
    clearTimeout(MM.flashTimer);
    MM.flashTimer = 0;
    if (MM.flashEl) {
      delete MM.flashEl.dataset.gchFlash;
      MM.flashEl = null;
    }
  }

  function triggerMessageGlow(el) {
    if (!el?.isConnected) return;
    clearMessageGlow();
    MM.flashEl = el;
    // Force animation restart when re-clicking the same message
    void el.offsetWidth;
    el.dataset.gchFlash = '1';
    MM.flashTimer = setTimeout(() => {
      if (MM.flashEl === el) clearMessageGlow();
    }, 2250);
  }

  function smoothScrollToElement(el, flash = true) {
    cancelJumpAnim();
    const scroller = getActualScrollHost(MM.scrollerEl);
    if (!scroller) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (flash) triggerMessageGlow(el);
      return;
    }

    let rafId = 0; let settleTimer = 0; let doneTimer = 0; let glowFired = false;
    let lastTime = performance.now();
    const startTime = lastTime;

    const stop = () => {
      cancelAnimationFrame(rafId); clearTimeout(settleTimer); clearTimeout(doneTimer);
      scroller.removeEventListener('wheel', stop);
      scroller.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', stop);
      if (MM.jumpAnimCancel === stop) MM.jumpAnimCancel = null;
    };
    MM.jumpAnimCancel = stop;

    scroller.addEventListener('wheel', stop, { once: true, passive: true });
    scroller.addEventListener('pointerdown', stop, { once: true, passive: true });
    window.addEventListener('keydown', stop, { once: true, passive: true });

    const getDelta = () => el.getBoundingClientRect().top - (scroller.getBoundingClientRect().top + 12);
    if (flash) {
      if (Math.abs(getDelta()) < 140) {
        triggerMessageGlow(el);
        glowFired = true;
      } else {
        clearMessageGlow();
      }
    }
    const finish = () => {
      if (flash && !glowFired && el.isConnected) {
        triggerMessageGlow(el);
        glowFired = true;
      }
      settleTimer = setTimeout(() => {
        if (!el.isConnected) return;
        const rem = getDelta();
        if (Math.abs(rem) > 4) scroller.scrollTop += rem;
        scheduleScrollIndicator();
      }, 130);
      doneTimer = setTimeout(stop, 200);
    };

    const tick = (now) => {
      if (!el.isConnected) { stop(); return; }
      const dt = Math.min(50, Math.max(4, now - lastTime)) / 1000;
      lastTime = now;

      const delta = getDelta();
      const atTop = delta < 0 && scroller.scrollTop <= 1;
      const atBottom = delta > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;

      if (atTop || atBottom || Math.abs(delta) <= 2 || (now - startTime) > 720) {
        if (!atTop && !atBottom && Math.abs(delta) > 1) scroller.scrollTop += delta;
        scheduleScrollIndicator();
        finish();
        return;
      }

      const alpha = 1 - Math.exp(-12 * dt);
      const step = Math.sign(delta) * Math.max(2, Math.abs(delta * alpha));
      scroller.scrollTop += Math.abs(step) > Math.abs(delta) ? delta : step;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function cancelHistoryJob(keepStatus = false) {
    if (MM.activeHistoryJob) { MM.activeHistoryJob.stop(); MM.activeHistoryJob = null; }
    MM.indexBtn?.classList.remove('gch-busy');
    if (!keepStatus && !MM.batchIndexJob) setStatus('');
    updatePartialCacheBar();
  }

  function readDomHistoryState() {
    const sc = getScroller();
    const nodes = sc ? sc.querySelectorAll(TURN_SEL) : [];
    return { count: nodes.length, firstId: nodes[0]?.id || '' };
  }

  async function scrollHistoryToTop({ host, maxAttempts, maxStagnant, sleep, shouldStop, onTick }) {
    let prev = readDomHistoryState();
    let stagnant = 0;
    let doneTicks = 0;
    let attempts = 0;
    nudgeScrollToTop(host, false);
    while (!shouldStop()) {
      await sleep(750);
      if (shouldStop()) return { count: prev.count, completed: false, stopped: true };
      const curHost = getActualScrollHost(getScroller()) || host;
      const cur = readDomHistoryState();
      const hasOlder = hasOlderTurnsPlaceholder(curHost);
      const spinning = hasHistorySpinner(curHost);

      if (cur.count > prev.count || (cur.firstId && cur.firstId !== prev.firstId)) {
        prev = cur;
        stagnant = 0;
        doneTicks = 0;
        syncPage(false, false, false, true);
      } else if (!hasOlder && !spinning && cur.count > 0 && curHost.scrollTop <= 8) {
        doneTicks++;
        if (doneTicks >= 2) {
          if (onTick) onTick(cur.count);
          return { count: cur.count, completed: true, stopped: false };
        }
      } else {
        doneTicks = 0;
        if (!spinning) stagnant++;
      }

      if (onTick && onTick(cur.count) === true) return { count: cur.count, completed: false, stopped: true };
      if (++attempts > maxAttempts || stagnant >= maxStagnant) {
        return { count: cur.count, completed: !hasOlder && cur.count > 0, stopped: false };
      }
      const needBounce = hasOlder && stagnant >= 2 && (stagnant % 2 === 0);
      nudgeScrollToTop(curHost, needBounce);
    }
    return { count: prev.count, completed: false, stopped: true };
  }

  function runHistoryLoader({ kind, maxAttempts, maxStagnant, onTick, onFinish }) {
    cancelHistoryJob(true);
    MM.scrollerEl = getScroller();
    const host = getActualScrollHost(MM.scrollerEl);
    if (!host) { setStatus(''); return; }
    if (kind === 'index') { MM.indexBtn?.classList.add('gch-busy'); setStatus(t('indexing')); }
    updatePartialCacheBar();

    const onUserInterrupt = (event) => { if (event.isTrusted) cancelHistoryJob(); };
    host.addEventListener('wheel', onUserInterrupt, { passive: true });

    let timer = 0; let wake = null;
    const job = {
      kind,
      stop() {
        clearTimeout(timer); timer = 0;
        if (wake) { wake(); wake = null; }
        host.removeEventListener('wheel', onUserInterrupt);
      },
    };
    MM.activeHistoryJob = job;

    const sleep = (ms) => new Promise((resolve) => {
      if (MM.activeHistoryJob !== job) { resolve(); return; }
      wake = resolve;
      timer = setTimeout(() => { timer = 0; wake = null; resolve(); }, ms);
    });

    scrollHistoryToTop({
      host,
      maxAttempts,
      maxStagnant,
      sleep,
      shouldStop: () => MM.activeHistoryJob !== job,
      onTick,
    }).then(({ count, completed, stopped }) => {
      if (stopped || MM.activeHistoryJob !== job) return;
      cancelHistoryJob(true);
      if (onFinish) onFinish(count, completed);
    });
  }

  function navigateToTurn(id) {
    if (!id) return;
    cancelHistoryJob();
    cancelJumpAnim();

    const target = document.getElementById(id);
    if (target) {
      smoothScrollToElement(target, true);
      return;
    }

    setStatus(t('loadingHist'));
    runHistoryLoader({
      kind: 'jump',
      maxAttempts: 90,
      maxStagnant: 12,
      onTick() {
        const found = document.getElementById(id);
        if (!found) return false;
        cancelHistoryJob();
        smoothScrollToElement(found, true);
        return true;
      },
      onFinish() { setStatus(''); },
    });
  }

  async function warmTurnsChunked(chatId, shouldStop) {
    const sc = getScroller();
    if (!sc || !chatId) return;
    const els = Array.from(sc.querySelectorAll(TURN_SEL));
    let i = 0;
    while (i < els.length) {
      if (shouldStop && shouldStop()) return;
      const t0 = performance.now();
      while (i < els.length && (performance.now() - t0) < 12) {
        const el = els[i++];
        if (!el.isConnected || el.querySelector(PROMPT_EDIT_SEL)) continue;
        const owner = getTurnOwnerChatId(el);
        if (owner && owner !== chatId) continue;
        const uqb = el.querySelector('[data-testid="user-prompt-bubble"]');
        if (uqb) processUserQuery(uqb, false);
        getStandaloneCodeBlocks(el, ':not([data-gch-done="1"])').forEach((cb) => processCodeBlock(cb, false, false));
        if (el.querySelector(FILE_VIEWER_SEL)) processFileViewers(el, false);
        extractTurnData(el, false, chatId);
      }
      if (i < els.length) await new Promise((r) => requestAnimationFrame(r));
    }
  }

  function indexFullChat() {
    const cidIdx = getChatId();
    if (cidIdx) {
      if (VAULT.pausedSaveChatId === cidIdx) VAULT.pausedSaveChatId = '';
      VAULT.deletedChats.delete(cidIdx);
    }
    MM.scrollerEl = getScroller();
    if (!MM.scrollerEl) return;

    const returnId = MM.activeTurnId || getLastDomTurnEl()?.id || '';
    runHistoryLoader({
      kind: 'index',
      maxAttempts: 180,
      maxStagnant: 14,
      onTick(count) {
        setStatus(`↑ ${count} (${t('escStop')})`);
        return false;
      },
      async onFinish(count, completed) {
        const cid = getChatId();
        await warmTurnsChunked(cid, () => getChatId() !== cid);
        if (getChatId() !== cid) return;
        syncPage(false, true, completed);
        flushVaultNow();
        if (returnId) {
          const el = document.getElementById(returnId);
          if (el) smoothScrollToElement(el, false);
        }
        setStatus(completed ? `${t('indexed')}: ${count}` : `${t('stopped')}: ${count}`, 2400);
      },
    });
  }

  function cancelBatchIndex(silent = false) {
    if (!MM.batchIndexJob) return;
    const job = MM.batchIndexJob;
    MM.batchIndexJob = null;
    job.stop();
    MM.indexAllBtn?.classList.remove('gch-busy');
    if (!silent) setStatus(t('stopped'), 2000);
  }

  function findSidebarLinkByChatId(id) {
    const byAttr = document.querySelector(`[data-test-id="side-nav"] a[data-conversation-id="c_${id}"]`);
    if (byAttr) return byAttr;
    for (const a of document.querySelectorAll('[data-test-id="side-nav"] [data-test-id="conversation"] a[href]')) {
      if (getChatId(a.getAttribute('href') || '') === id) return a;
    }
    return null;
  }

  async function ensureSidebarLink(id, sleep, isCancelled) {
    let link = findSidebarLinkByChatId(id);
    if (link) return link;
    if (isSidenavCollapsed()) {
      const expandBtn = document.querySelector(
        'button[data-test-id="side-nav-sparkle-button"], button[data-test-id="side-nav-open-button"]'
      );
      if (expandBtn) expandBtn.click();
    }
    const start = Date.now();
    while (!isCancelled() && Date.now() - start < 2600) {
      await sleep(160);
      link = findSidebarLinkByChatId(id);
      if (link) return link;
    }
    return null;
  }

  async function scrollSidenavToLoadAll(sleep, isCancelled) {
    const nativeNav = MM.boundNavListEl?.isConnected ? MM.boundNavListEl : document.querySelector(NAV_CONV_SEL)?.parentElement;
    if (!nativeNav) return;
    disableLeftPan();
    delete nativeNav.dataset.gchNativeFlex;
    nativeNav.querySelectorAll('[data-test-id="conversation"]').forEach((el) => { if (el.style.order) el.style.removeProperty('order'); });
    for (const ch of nativeNav.parentElement?.children || []) delete ch.dataset.gchSentinelHidden;
    if (MM.cachedNavEl) MM.cachedNavEl.style.display = 'none';
    const vp = nativeNav.closest('[data-gch-sn-scroll="1"]')
      || nativeNav.closest('[data-id$="-viewport"]')
      || document.querySelector('[data-test-id="side-nav"] [data-id$="-viewport"]');
    if (!vp) return;
    let prevCount = nativeNav.querySelectorAll('[data-test-id="conversation"]').length;
    let stagnant = 0;
    for (let step = 0; step < 60 && !isCancelled(); step++) {
      setStatus(`${t('loadingLeftList')} (${prevCount})`);
      vp.scrollTop = vp.scrollHeight;
      vp.dispatchEvent(new Event('scroll', { bubbles: false }));
      await sleep(550);
      if (isCancelled()) break;
      const curCount = nativeNav.querySelectorAll('[data-test-id="conversation"]').length;
      if (curCount > prevCount) {
        prevCount = curCount;
        stagnant = 0;
      } else if (++stagnant >= 4) {
        break;
      }
    }
    vp.scrollTop = 0;
  }

  async function indexAllChats() {
    if (MM.batchIndexJob) { cancelBatchIndex(); return; }
    cancelHistoryJob();
    cancelJumpAnim();

    const initialCount = document.querySelectorAll(NAV_CONV_SEL).length;
    if (!initialCount) { setStatus(t('openLeft'), 2600); return; }
    if (!confirm(t('askAll', Math.max(initialCount, VAULT.metaMap.size)))) return;
    VAULT.pausedSaveChatId = '';
    VAULT.deletedChats.clear();

    let cancelled = false; let sleepResolve = null; let sleepTimer = 0;
    const sleep = (ms) => new Promise((resolve) => {
      if (cancelled) { resolve(); return; }
      sleepResolve = resolve;
      sleepTimer = setTimeout(() => { sleepResolve = null; resolve(); }, ms);
    });
    const onEsc = (e) => { if (e.key === 'Escape') cancelBatchIndex(); };
    window.addEventListener('keydown', onEsc, { passive: true });

    MM.batchIndexJob = {
      stop() {
        cancelled = true;
        clearTimeout(sleepTimer);
        if (sleepResolve) { sleepResolve(); sleepResolve = null; }
        window.removeEventListener('keydown', onEsc);
        if (MM.cachedNavEl) MM.cachedNavEl.style.display = '';
        MM.lastCachedNavSig = '';
        syncNavCards(getChatId() || '', MM.itemsById.size, true);
      },
    };
    MM.indexAllBtn?.classList.add('gch-busy');

    try {
    await scrollSidenavToLoadAll(sleep, () => cancelled);
    if (cancelled) return;

    const entries = [];
    const seen = new Set();
    document.querySelectorAll(NAV_CONV_SEL).forEach((item) => {
      const id = getNavItemChatId(item);
      if (!id || seen.has(id)) return;
      seen.add(id);
      entries.push(id);
    });
    // Index uncached & partially cached chats first
    entries.sort((a, b) => {
      const ma = VAULT.metaMap.get(a);
      const mb = VAULT.metaMap.get(b);
      const sa = !ma ? 0 : (!ma.fullyIndexed ? 1 : 2);
      const sb = !mb ? 0 : (!mb.fullyIndexed ? 1 : 2);
      return sa - sb;
    });

    const originId = getChatId();
    let indexedCount = 0;

    for (let idx = 0; idx < entries.length && !cancelled; idx++) {
      const id = entries[idx];
      GEN.suppressSoundUntil = Date.now() + 25000;
      setStatus(`⏳ ${idx + 1}/${entries.length}… (${t('escStop')})`);

      if (getChatId() !== id) {
        const link = await ensureSidebarLink(id, sleep, () => cancelled);
        if (cancelled) break;
        if (!link) continue;
        link.click();
      }

      const waitStart = Date.now();
      let mounted = false;
      while (!cancelled && Date.now() - waitStart < 10000) {
        if (getChatId() === id) {
          const firstTurn = getScroller()?.querySelector(TURN_SEL);
          if (firstTurn) {
            const owner = getTurnOwnerChatId(firstTurn);
            if (owner === id || (!owner && Date.now() - waitStart > 2200)) { mounted = true; break; }
          }
        }
        await sleep(250);
      }
      if (cancelled) break;
      if (!mounted || getChatId() !== id) continue;

      await loadChatFromVault(id);
      await sleep(450);
      if (cancelled) break;

      const host = getActualScrollHost(getScroller());
      let batchCompleted = false;
      if (host) {
        const res = await scrollHistoryToTop({
          host,
          maxAttempts: 120,
          maxStagnant: 12,
          sleep,
          shouldStop: () => cancelled || getChatId() !== id,
          onTick(count) {
            setStatus(`⏳ ${idx + 1}/${entries.length} · ${count} (${t('escStop')})`);
            return false;
          },
        });
        batchCompleted = res.completed;
      }

      if (cancelled) break;
      if (getChatId() === id) {
        await warmTurnsChunked(id, () => cancelled || getChatId() !== id);
        if (cancelled || getChatId() !== id) break;
        syncPage(false, true, Boolean(batchCompleted));
        await flushVaultNow();
        indexedCount++;
      }
      await sleep(300);
    }

    if (!cancelled) {
      if (originId && getChatId() !== originId) {
        const backLink = await ensureSidebarLink(originId, sleep, () => cancelled);
        backLink?.click();
      }
      cancelBatchIndex(true);
      setStatus(`${t('indexed')}: ${indexedCount}`, 3500);
    }
    } finally {
      if (MM.batchIndexJob) cancelBatchIndex(true);
    }
  }

  function scheduleScrollIndicator() {
    if (!MM.scrollRaf) MM.scrollRaf = requestAnimationFrame(updateScrollIndicator);
  }

  function updateScrollIndicator() {
    MM.scrollRaf = 0;
    if (HIST.mode || !MM.scrollerEl || !MM.listEl || !MM.rowById.size) return;
    const turns = MM.scrollerEl.querySelectorAll(TURN_SEL);
    if (!turns.length) return;

    const sRect = MM.scrollerEl.getBoundingClientRect();
    let lo = 0; let hi = turns.length - 1; let startIdx = turns.length;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const r = turns[mid].getBoundingClientRect();
      if (r.bottom > sRect.top) { startIdx = mid; hi = mid - 1; }
      else { lo = mid + 1; }
    }
    if (startIdx >= turns.length) startIdx = turns.length - 1;

    const nextInView = new Set();
    let firstId = '';

    for (let i = startIdx; i < turns.length; i++) {
      const turnNode = turns[i];
      const r = turnNode.getBoundingClientRect();
      if (r.height <= 0) continue;
      if (r.top >= sRect.bottom) break;

      const row = MM.rowById.get(turnNode.id);
      if (!row) continue;

      const startFrac = clamp01((sRect.top - r.top) / r.height);
      const endFrac = clamp01((sRect.bottom - r.top) / r.height);
      let topPct = startFrac * 100;
      let hPct = Math.max(0, (endFrac - startFrac) * 100);

      if (startFrac > 0 && endFrac < 1 && hPct < 20) {
        hPct = 20; topPct = Math.min(100 - hPct, topPct);
      } else if (hPct < 10) {
        hPct = 10; if (startFrac > 0.5) topPct = Math.max(0, 100 - hPct);
      }
      if (topPct < 6 && topPct + hPct > 94) { topPct = 8; hPct = 84; }

      row.style.setProperty('--gch-w-top', `${topPct.toFixed(1)}%`);
      row.style.setProperty('--gch-w-h', `${hPct.toFixed(1)}%`);
      row.classList.add('gch-in-view');
      nextInView.add(row);

      if (!firstId) firstId = turnNode.id;
    }

    for (const oldRow of MM.inViewRows) {
      if (!nextInView.has(oldRow)) {
        oldRow.classList.remove('gch-in-view');
        oldRow.style.removeProperty('--gch-w-top');
        oldRow.style.removeProperty('--gch-w-h');
      }
    }
    MM.inViewRows.clear();
    for (const r of nextInView) MM.inViewRows.add(r);

    if (firstId && firstId !== MM.activeTurnId) {
      MM.activeTurnId = firstId;
      if (MM.mode === 'pan' && !MM.panHover && !MM.isScrubbing && !HIST.pinnedTurnId) {
        panToTurn(firstId, false);
      }
    }
    if (!MM.activeHistoryJob && !MM.batchIndexJob && MM.scrollerEl.querySelector(FILE_CHIP_SEL)) {
      scheduleAutoOpenChips(140);
    }
  }

  function updateRowBadges(row, item) {
    const top = row.querySelector('.gch-mm-top') || row;
    const qEl = top.querySelector('.gch-mm-q');
    if (qEl && qEl.textContent !== item.q) qEl.textContent = item.q;
    const aEl = row.querySelector('.gch-mm-a');
    if (aEl && aEl.textContent !== (item.a || '')) aEl.textContent = item.a || '';

    top.querySelectorAll('.gch-mm-pill').forEach((p) => p.remove());
    if (item.missing) {
      const mPill = document.createElement('span');
      mPill.className = 'gch-mm-pill gch-mm-miss';
      mPill.textContent = '✕';
      top.appendChild(mPill);
    }
    if (item.i > 0) top.appendChild(makeMediaPill('img', item.i));
    if (item.v > 0) top.appendChild(makeMediaPill('vid', item.v));
    if (Array.isArray(item.f) && item.f.length) top.appendChild(makeFilePill(item.f));
    if (Array.isArray(item.c) && item.c.length) {
      const totalLines = item.c.reduce((sum, [, n]) => sum + n, 0);
      const badge = document.createElement('span');
      badge.className = 'gch-mm-pill gch-mm-code';
      badge.textContent = formatCompactCount(totalLines);
      top.appendChild(badge);
    }
  }

  function buildTurnRowDom(item, idx, { isLive = true, histTurn = false, origIdx = -1, qLower = '' } = {}) {
    const row = document.createElement('div');
    const cls = ['gch-mm-item'];
    if (item.missing) cls.push('gch-missing');
    else if (!histTurn && !isLive) cls.push('gch-cached');
    if (HIST.pinnedTurnId === item.id) cls.push('gch-pinned');
    row.className = cls.join(' ');
    row.dataset.id = item.id;
    row.dataset.idx = String(idx);
    if (histTurn) {
      row.dataset.histTurn = '1';
      if (origIdx >= 0) row.dataset.origIdx = String(origIdx);
    }
    const top = document.createElement('div');
    top.className = 'gch-mm-top';
    const qEl = document.createElement('span');
    qEl.className = 'gch-mm-q';
    top.appendChild(qEl);
    const aEl = document.createElement('div');
    aEl.className = 'gch-mm-a';
    row.append(top, aEl);
    updateRowBadges(row, item);
    if (qLower) {
      setHighlightedText(qEl, item.q, qLower, 6);
      setHighlightedText(aEl, item.a || '', qLower, 8);
    }
    return row;
  }

  function renderMinimap(visibleItems, liveIds, renderSig) {
    ensureMinimap();
    MM.itemsById.clear();
    for (const item of visibleItems) MM.itemsById.set(item.id, item);

    if (HIST.mode) return;
    if (renderSig === MM.lastRenderSig) {
      if (!MM.minimapEl.classList.contains('gch-visible') && !CFG.sidebarCollapsed) applyDockLayout();
      scheduleScrollIndicator();
      return;
    }
    const tRen = performance.now();
    const items = visibleItems;
    const sig = renderSig;
    MM.lastRenderSig = sig;
    MM.rowById.clear();
    MM.inViewRows.clear();
    MM.orderedRowIds = [];

    const frag = document.createDocumentFragment();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const row = buildTurnRowDom(item, i, { isLive: liveIds.has(item.id) });
      MM.rowById.set(item.id, row);
      MM.orderedRowIds.push(item.id);
      frag.appendChild(row);
    }

    MM.listEl.replaceChildren(frag);
    applyDockLayout();
    scheduleScrollIndicator();
    DBG.lastRenderMs = +(performance.now() - tRen).toFixed(1);
  }

  // --- 8. Scoped observers, instant flash-free left hover & live model pill observer ---
  function onTurnIntersect(entries) {
    const chatId = getChatId();
    if (!chatId) return;
    const streaming = GenFlow.isActive();
    const lastTurn = streaming ? getLastDomTurnEl() : null;
    let needSync = false;
    let needRetry = false;

    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const turn = entry.target;
      if (!turn.isConnected) continue;
      const owner = getTurnOwnerChatId(turn);
      if (owner && owner !== chatId) continue;

      const uqb = turn.querySelector('[data-testid="user-prompt-bubble"]');
      if (uqb) processUserQuery(uqb, false);
      if (streaming && turn === lastTurn) continue;

      getStandaloneCodeBlocks(turn, ':not([data-gch-done="1"])').forEach((cb) => {
        if (!processCodeBlock(cb, false, false)) needRetry = true;
      });
      if (turn.querySelector(FILE_CHIP_SEL)) autoOpenFileChips(turn);
      if (turn.querySelector(FILE_VIEWER_SEL) || turn.querySelector('button[aria-haspopup="menu"]')) processFileViewers(turn, false);
      if (!MM.turnMemo.has(turn) && !turn.querySelector(PROMPT_EDIT_SEL)) {
        extractTurnData(turn, false, chatId);
        needSync = true;
      }
    }

    if (needSync) scheduleSync();
    else if (needRetry) setTimeout(scheduleSync, 350);
  }

  function bindSidenavHover(sidenav) {
    if (sidenav.dataset.gchHoverBound === '1') return;
    sidenav.dataset.gchHoverBound = '1';

    sidenav.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch' || !hasLeftTips() || HIST.pinnedTurnId || isSidenavCollapsed(sidenav)) return;
      // Yield completely to Gemini's native ... button tooltip & open action menu
      if (e.target.closest('button[data-test-id="actions-menu-button"]') || document.querySelector('[role="menu"]')) {
        clearTimeout(MM.lpanTipTimer);
        MM.lpanTipTimer = 0;
        MM.lpanPendingItem = null;
        hideTip(true);
        return;
      }
      const item = e.target.closest('[data-test-id="conversation"], .gch-nav-row');
      const inConvList = Boolean(item || (MM.boundNavListEl && MM.boundNavListEl.contains(e.target)) || (MM.cachedNavEl && MM.cachedNavEl.contains(e.target)));

      if (inConvList) {
        clearTimeout(MM.navTipReleaseTimer);
        MM.navTipReleaseTimer = 0;
        document.body?.classList.add('gch-nav-tip-on');
      }

      if (!item) {
        if (MM.hoveredNavItem) {
          MM.hoveredNavItem = null;
          if (MM.tipEl && !HIST.pinnedTurnId) MM.tipEl.classList.remove('gch-show', 'gch-tip-compact');
        }
        if (!inConvList) releaseNavTipSuppression(false);
        return;
      }

      if (item === MM.hoveredNavItem) return;
      MM.hoveredNavItem = item;
      clearTimeout(MM.lpanTipTimer);
      MM.lpanTipTimer = 0;
      MM.lpanPendingItem = item;
      const fastGlide = MM.lpanVpEl?.dataset.gchLpan === '1' && Math.abs(MM.lpanVel) > 120;
      if (fastGlide) {
        MM.lpanTipTimer = setTimeout(() => {
          MM.lpanTipTimer = 0;
          if (MM.lpanPendingItem === item && item.isConnected && !HIST.pinnedTurnId) {
            showNavTip(item, getNavItemChatId(item));
          }
        }, 85);
      } else {
        showNavTip(item, getNavItemChatId(item));
      }
    }, { passive: true });

    sidenav.addEventListener('pointerleave', () => {
      clearTimeout(MM.lpanTipTimer);
      MM.lpanTipTimer = 0;
      MM.lpanPendingItem = null;
      hideTip(false);
    }, { passive: true });
    sidenav.addEventListener('click', () => hideTip(false), true);
    sidenav.addEventListener('scroll', () => hideTip(false), { capture: true, passive: true });
  }

  function ensureModelPillObserver() {
    const btn = document.querySelector(MODEL_BTN_SEL);
    if (!btn || btn === GEN.boundModelBtnEl) return;
    GEN.modelPillObs?.disconnect();
    GEN.boundModelBtnEl = btn;
    GEN.lastObservedModelFull = readModelPill().full;

    GEN.modelPillObs = new MutationObserver(() => {
      if (GEN.modelEnforcing) return;
      const pill = readModelPill();
      if (!pill.primary || pill.full === GEN.lastObservedModelFull) return;
      GEN.lastObservedModelFull = pill.full;
      U.model = pill.full;
      if (Date.now() - GEN.lastModelBtnClickAt <= 30_000) {
        saveModelPreference(pill, true);
        GEN.modelLockPathTried = location.pathname;
      }
    });
    GEN.modelPillObs.observe(btn, { childList: true, subtree: true, characterData: true });
  }

  function ensureScopedObservers() {
    const scroller = getScroller();
    if (scroller && scroller !== MM.boundScrollerEl) {
      MM.scrollerObs?.disconnect();
      MM.turnIO?.disconnect();
      MM.boundScrollerEl = scroller;
      MM.boundTurnHostEl = null;

      scroller.addEventListener('scroll', () => {
        scheduleScrollIndicator();
        if (scroller.scrollTop < 360 && scroller.querySelectorAll(TURN_SEL).length !== MM.lastDomTurnCount) {
          scheduleSync();
        }
      }, { passive: true });

      MM.turnIO = new IntersectionObserver(onTurnIntersect, { root: scroller, rootMargin: '500px 0px' });
    }
    if (scroller) {
      const turnHost = scroller.querySelector(TURN_SEL)?.parentElement || scroller;
      if (turnHost !== MM.boundTurnHostEl) {
        MM.scrollerObs?.disconnect();
        MM.boundTurnHostEl = turnHost;
        MM.scrollerObs = new MutationObserver(scheduleSync);
        MM.scrollerObs.observe(turnHost, { childList: true, subtree: false });
      }
    }

    const navList = document.querySelector(NAV_CONV_SEL)?.parentElement || null;
    if (navList && navList !== MM.boundNavListEl) {
      MM.navObs?.disconnect();
      MM.boundNavListEl = navList;
      MM.navObs = new MutationObserver(() => syncNavCards(getChatId() || '', MM.itemsById.size, true));
      MM.navObs.observe(navList, { childList: true, subtree: false });
    }
    const sidenav = document.querySelector('bard-sidenav');
    if (sidenav) {
      if (sidenav !== MM.boundSidenavEl) {
        MM.sidenavClassObs?.disconnect();
        MM.boundSidenavEl = sidenav;
        bindSidenavHover(sidenav);
        MM.sidenavClassObs = new MutationObserver(() => {
          hideTip(false);
          setTimeout(() => {
            ensureLeftSidebarControls(sidenav);
            syncNavCards(getChatId() || '', MM.itemsById.size, true);
          }, 220);
        });
        MM.sidenavClassObs.observe(sidenav, { attributes: true, attributeFilter: ['class'] });
        const snInner = sidenav.querySelector('[data-test-id="side-nav"]');
        if (snInner) MM.sidenavClassObs.observe(snInner, { attributes: true, attributeFilter: ['data-collapsed'] });
        if (typeof ResizeObserver === 'function') {
          MM.sidenavRO?.disconnect();
          MM.sidenavRO = new ResizeObserver(() => {
            if (!isSidenavCollapsed(sidenav)) syncPennantStyle(0, false);
          });
          MM.sidenavRO.observe(snInner || sidenav);
        }
      }
      ensureLeftSidebarControls(sidenav);
    }

    const inputRoot = document.querySelector(INPUT_ROOT_SEL);
    if (inputRoot && inputRoot !== MM.boundInputEl) {
      MM.inputObs?.disconnect();
      MM.boundInputEl = inputRoot;
      MM.inputObs = new MutationObserver((muts) => {
        if (MM.dbgBusy) return;
        const onlyOwn = muts.length > 0 && muts.every((m) => {
          const el = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
          return Boolean(el?.closest?.('.gch-u-fx, .gch-u-stack, .gch-u-cap, .gch-u-edge'));
        });
        if (onlyOwn) return;
        syncPillTypingState();
        if (document.hidden && GenFlow.isActive()) queueMicrotask(checkGenerationState);
        else scheduleGenCheck();
      });
      MM.inputObs.observe(inputRoot, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['aria-label', 'disabled', 'data-testid', 'data-test-id', 'hidden', 'style', 'class'],
      });
    }

    ensureModelPillObserver();
  }

  // --- 9. Main sync loop ---
  function handleRouteChange() {
    const prevChatId = getChatId(MM.currentPath);
    const nextChatId = getChatId(location.pathname);
    if (!prevChatId && nextChatId && GEN.activeStarts.has('__new__')) {
      const pendingNew = GEN.activeStarts.get('__new__');
      GEN.activeStarts.delete('__new__');
      if (pendingNew && (Date.now() - pendingNew.start) < 25_000 && !GEN.activeStarts.has(nextChatId)) {
        GEN.activeStarts.set(nextChatId, pendingNew);
      }
      saveGenStarts();
    }
    if (!prevChatId && nextChatId && VAULT.inflightUserFiles.has('__new__')) {
      const pf = VAULT.inflightUserFiles.get('__new__');
      VAULT.inflightUserFiles.delete('__new__');
      if (pf?.length) VAULT.inflightUserFiles.set(nextChatId, [...(VAULT.inflightUserFiles.get(nextChatId) || []), ...pf]);
    }
    if (!prevChatId && nextChatId && GEN.activeStreams.has('__new__')) {
      const newSet = GEN.activeStreams.get('__new__');
      GEN.activeStreams.delete('__new__');
      let dst = GEN.activeStreams.get(nextChatId);
      if (!dst) { dst = new Set(); GEN.activeStreams.set(nextChatId, dst); }
      for (const ref of newSet) { ref.cid = nextChatId; dst.add(ref); }
    }
    const isNewChatPromote = Boolean(
      !prevChatId && nextChatId && (
        GenFlow.isActive()
        || GEN.lastUserSendChatId === '__new__'
        || GEN.activeStarts.has(nextChatId)
      )
    );
    if (isNewChatPromote && GEN.activeStreams.has('__new__')) {
      const moved = GEN.activeStreams.get('__new__');
      GEN.activeStreams.delete('__new__');
      let dst = GEN.activeStreams.get(nextChatId);
      if (!dst) { dst = new Set(); GEN.activeStreams.set(nextChatId, dst); }
      for (const ref of moved) { ref.cid = nextChatId; dst.add(ref); }
    }
    if (!prevChatId && nextChatId && GEN.lastUserSendChatId === '__new__') {
      GEN.lastUserSendChatId = nextChatId;
    } else if (prevChatId !== nextChatId && !isNewChatPromote) {
      // Preserve active generation glow in sidebar when switching away to another chat
      const prevWasBusy = Boolean(
        prevChatId && !GEN.userStopped && (
          GenFlow.isActive()
          || (GEN.lastUserSendChatId === prevChatId && (Date.now() - GEN.lastUserSendAt) < 12_000)
        )
      );
      if (prevWasBusy) markBgWorking(prevChatId, U.gen?.start || GEN.lastUserSendAt || Date.now());
      GEN.lastUserSendAt = 0;
      GEN.lastUserSendChatId = '';
    }
    if (isNewChatPromote && U.gen && !U.gen.chatId) U.gen.chatId = nextChatId;
    MM.currentPath = location.pathname;
    GEN.modelLockPathTried = '';
    GEN.modelLockRetries = 0;
    if (prevChatId !== nextChatId) {
      VAULT.pausedSaveChatId = '';
      MM.dirtyEditTurnId = '';
      MM.dirtyEditTurnUntil = 0;
    }
    cancelHistoryJob();
    cancelJumpAnim();
    clearAnswerNowLift();
    if (!isNewChatPromote) GenFlow.resetForChatChange(prevChatId !== nextChatId);
    unpin();
    closeTrashMenu();
    hideTip(true);
    MM.activeTurnId = '';
    MM.lastDomTurnCount = 0;
    MM.lastRenderSig = '';
    VAULT.lastSavedChatSig = '';
    clearTimeout(VAULT.fileAutoTimer);
    VAULT.fileAutoTimer = 0;
    if (prevChatId !== nextChatId) VAULT.fileAutoOpened.clear();
    if (nextChatId) loadChatFromVault(nextChatId).then(() => scheduleSync());
    scheduleModelEnforce(550);
  }

  function buildStreamingTurnData(el) {
    const qFull = extractPromptFull(el);
    const uMedia = extractUserMediaCount(el);
    const qFallback = uMedia.i ? t('imgWord') : uMedia.v ? t('vidWord') : '';
    const finalQFull = qFull || qFallback || t('prompt');
    const cleanQ = finalQFull.replace(/\s+/g, ' ').slice(0, MAX_PROMPT_PREVIEW);
    const data = {
      id: el.id,
      origId: el.id,
      q: cleanQ,
      qFull: finalQFull,
      a: '',
      aFull: '',
      codes: [],
      c: [],
      f: [],
      images: [],
      i: uMedia.i,
      v: uMedia.v,
      missing: false,
      ts: Date.now(),
      _qh: fnv64Str(normText(finalQFull)),
      _ah: fnv64Str(''),
      _hasQ: Boolean(qFull),
      _hasMd: false,
      _streaming: true,
    };
    GEN.lastLivePromptSig = `${el.id}:${data._qh}:${uMedia.i}:${uMedia.v}`;
    return data;
  }

  function applyPendingGenMeta(el, data, chatId, isLast, streaming) {
    if (!data._hasReply || (data._busy && streaming) || !GEN.lastMeta) return { data, stamped: false };
    if (GEN.lastMeta.chatId !== chatId || (Date.now() - GEN.lastMeta.at) >= 120_000) return { data, stamped: false };
    const isMetaTarget = GEN.lastMeta.turnId === el.id
      || (isLast && (
        (GEN.lastMeta.qHash && data._qh === GEN.lastMeta.qHash)
        || !GEN.lastMeta.turnId
        || !document.getElementById(GEN.lastMeta.turnId)
      ));
    if (!isMetaTarget) return { data, stamped: false };

    const nextData = {
      ...data,
      genSec: GEN.lastMeta.sec || data.genSec || 0,
      genChars: GEN.lastMeta.chars || data.genChars || 0,
      genModel: GEN.lastMeta.model || data.genModel || '',
    };
    const memo = MM.turnMemo.get(el);
    if (memo?.data) {
      memo.data.genSec = nextData.genSec;
      memo.data.genChars = nextData.genChars;
      memo.data.genModel = nextData.genModel;
    }
    GEN.lastMeta = null;
    return { data: nextData, stamped: true };
  }

  function extractLiveTurns(turnEls, chatId, cachedById, streaming, forceCodeRecalc, eagerAll) {
    const eagerStart = eagerAll ? 0 : Math.max(0, turnEls.length - (streaming ? 1 : 2));
    const liveTurns = [];
    const liveIds = new Set();
    let hasChatOwner = false;
    let hasForeignOwner = false;
    let genStatsStamped = false;
    const nowExtract = Date.now();

    for (let i = 0; i < turnEls.length; i++) {
      const el = turnEls[i];
      if (MM.turnIO && !MM.observedTurns.has(el)) {
        MM.observedTurns.add(el);
        MM.turnIO.observe(el);
      }

      const owner = getTurnOwnerChatId(el);
      if (owner && owner !== chatId) { hasForeignOwner = true; continue; }
      if (owner === chatId) hasChatOwner = true;

      if (el.querySelector(PROMPT_EDIT_SEL)) {
        const prevEdit = cachedById.get(el.id);
        if (prevEdit) { liveTurns.push(prevEdit); liveIds.add(prevEdit.id); }
        continue;
      }

      const isLast = i === turnEls.length - 1;
      const isLiveTurn = streaming && isLast;
      const isRecent = i >= eagerStart;

      if (isRecent || forceCodeRecalc) {
        const uqb = el.querySelector('[data-testid="user-prompt-bubble"]');
        if (uqb) processUserQuery(uqb, forceCodeRecalc);
      }

      if (isLast && el.id && (VAULT.inflightUserFiles.has(chatId) || VAULT.inflightUserFiles.has('__new__'))) {
        persistInflightUserFilesToTurn(chatId, el.id);
      }
      if (isLiveTurn && !forceCodeRecalc && !eagerAll) {
        getStandaloneCodeBlocks(el).forEach((cb) => processCodeBlock(cb, true, false));
        const data = buildStreamingTurnData(el);
        if (!isEmptyGhostTurn(data) || cachedById.has(el.id)) {
          liveTurns.push(data);
          liveIds.add(data.id);
        }
      } else if (isRecent || eagerAll || (MM.dirtyEditTurnId && el.id === MM.dirtyEditTurnId && nowExtract < MM.dirtyEditTurnUntil)) {
        getStandaloneCodeBlocks(el, forceCodeRecalc ? '' : ':not([data-gch-done="1"])').forEach((cb) => processCodeBlock(cb, false, forceCodeRecalc));
        let data = extractTurnData(el, false, chatId);
        if (data) {
          if (isEmptyGhostTurn(data) && !cachedById.has(el.id)) continue;
          const applied = applyPendingGenMeta(el, data, chatId, isLast, streaming);
          data = applied.data;
          if (applied.stamped) genStatsStamped = true;
          liveTurns.push(data);
          liveIds.add(data.id);
        }
      } else {
        getStandaloneCodeBlocks(el, ':not([data-gch-done="1"])').forEach((cb) => processCodeBlock(cb, false, false));
        const memo = MM.turnMemo.get(el);
        const prevCached = cachedById.get(el.id);
        const cachedOk = Boolean(prevCached && !prevCached._legacy && Array.isArray(prevCached.f) && !prevCached.f.some(([k]) => k === 'FILE') && !isPromptPlaceholder(prevCached.qFull));
        const fastData = memo?.data || (cachedOk ? prevCached : null) || extractTurnData(el, false, chatId);
        if (fastData) { liveTurns.push(fastData); liveIds.add(fastData.id); }
      }
    }

    return { liveTurns, liveIds, hasChatOwner, hasForeignOwner, genStatsStamped };
  }

  function commitVaultDiff(chatId, cached, liveTurns, { hasChatOwner, hasForeignOwner = false, hasOpenPromptEdit, cachedLoaded, streaming, deferSave, markFullyIndexed, genStatsStamped }) {
    const domOwned = !hasForeignOwner && (cached.length === 0 || hasChatOwner || (Date.now() - GEN.routeChangedAt) > 2500);
    const canDiffBase = !hasOpenPromptEdit && domOwned && cachedLoaded && !MM.activeHistoryJob && !MM.batchIndexJob;
    let canMarkBottomMissing = false;
    if (canDiffBase) {
      const hostForBottom = getActualScrollHost(MM.scrollerEl);
      canMarkBottomMissing = !hostForBottom || (hostForBottom.scrollHeight - hostForBottom.scrollTop - hostForBottom.clientHeight < 600);
    }

    const merged = mergeTurnsWithDiff(cached, liveTurns, {
      allowMissing: canDiffBase,
      allowQEdit: canDiffBase,
      allowAEdit: canDiffBase && !streaming && GenFlow.isIdle(),
      canMarkBottomMissing,
    });
    const savePaused = Boolean(VAULT.pausedSaveChatId && VAULT.pausedSaveChatId === chatId && !markFullyIndexed && !genStatsStamped);
    const canSave = !savePaused && !deferSave && !hasOpenPromptEdit && liveTurns.length > 0 && cachedLoaded && domOwned;
    const saveSig = canSave ? merged.map((x) => turnCompactSig(x, false)).join('|') : VAULT.lastSavedChatSig;

    if (canSave && (saveSig !== VAULT.lastSavedChatSig || markFullyIndexed || genStatsStamped)) {
      VAULT.lastSavedChatSig = saveSig;
      const prevMeta = VAULT.metaMap.get(chatId);
      const contentChanged = merged.length !== cached.length || merged.some((m, idx) => {
        const c = cached[idx];
        return !c || m.id !== c.id || ensureTurnHashes(m)._qh !== ensureTurnHashes(c)._qh || ensureTurnHashes(m)._ah !== ensureTurnHashes(c)._ah;
      });
      const nextUpdatedAt = (contentChanged || genStatsStamped || !prevMeta?.updatedAt) ? Date.now() : prevMeta.updatedAt;
      queueVaultSave({
        chatId,
        title: getCurrentChatTitle(chatId),
        updatedAt: nextUpdatedAt,
        turns: merged,
      }, markFullyIndexed, Boolean(markFullyIndexed || genStatsStamped));
    }
    if (!streaming && GEN.lastMeta && GEN.lastMeta.chatId === chatId && (Date.now() - GEN.lastMeta.at) < 15_000) {
      setTimeout(scheduleSync, 500);
    }
    return merged;
  }

  function syncPage(forceCodeRecalc = false, eagerAll = false, markFullyIndexed = false, deferSave = false) {
    const tSync = performance.now();
    document.body?.classList.toggle('gch-wide', CFG.wideChat);
    document.body?.classList.toggle('gch-hide-disclaimer', !CFG.showDisclaimer);
    applyTextScales(false);

    if (location.pathname !== MM.currentPath) handleRouteChange();

    ensureScopedObservers();
    ensureUsageBar();
    if (isModelLockOn() && CFG.savedModelPref.primary && GEN.modelLockPathTried !== location.pathname) {
      scheduleModelEnforce(450);
    }

    const chatId = getChatId();
    MM.scrollerEl = getScroller();
    if (!chatId || !MM.scrollerEl) {
      checkGenerationState();
      applyDockLayout();
      syncNavCards();
      return;
    }

    const turnEls = MM.scrollerEl.querySelectorAll(TURN_SEL);
    MM.lastDomTurnCount = turnEls.length;
    if (!turnEls.length) {
      checkGenerationState();
      const visOnly = visibleTurns(getCachedChatTurnsSync(chatId));
      if (visOnly.length) renderMinimap(visOnly, new Set(), visOnly.map((x) => turnCompactSig(x, false)).join('|'));
      else applyDockLayout();
      syncNavCards(chatId, visOnly.length);
      return;
    }

    const firstOwner = getTurnOwnerChatId(turnEls[0]);
    const lastOwner = getTurnOwnerChatId(turnEls[turnEls.length - 1]);
    if ((firstOwner && firstOwner !== chatId) || (lastOwner && lastOwner !== chatId)) {
      scheduleSync();
      return;
    }

    checkGenerationState();

    const streaming = GenFlow.isActive();
    const hasOpenPromptEdit = Boolean(MM.scrollerEl.querySelector(PROMPT_EDIT_SEL));
    const cached = getCachedChatTurnsSync(chatId);
    const cachedLoaded = VAULT.ready && (!VAULT.metaMap.has(chatId) || VAULT.chatMem.has(chatId));
    if (!cachedLoaded) DBG.vaultGuardSkips++;
    const cachedById = new Map(cached.map((x) => [x.id, x]));

    const { liveTurns, liveIds, hasChatOwner, hasForeignOwner, genStatsStamped } = extractLiveTurns(
      turnEls, chatId, cachedById, streaming, forceCodeRecalc, eagerAll
    );

    if (!streaming) {
      autoOpenFileChips(MM.scrollerEl);
      processFileViewers(document, forceCodeRecalc);
      updateToggleAllButton();
    }

    const autoFull = Boolean(!markFullyIndexed && (Date.now() - GEN.routeChangedAt) >= 1500 && !hasOlderTurnsPlaceholder(MM.scrollerEl) && turnEls.length > 0 && turnEls.length < 10 && cached.length <= turnEls.length && !MM.activeHistoryJob && !MM.batchIndexJob);
    const merged = commitVaultDiff(chatId, cached, liveTurns, {
      hasChatOwner, hasForeignOwner, hasOpenPromptEdit, cachedLoaded, streaming, deferSave, markFullyIndexed: Boolean(markFullyIndexed || autoFull), genStatsStamped,
    });
    const visible = visibleTurns(merged);
    const renderSig = visible.map((x) => turnCompactSig(x, liveIds.has(x.id))).join('|');
    renderMinimap(visible, liveIds, renderSig);
    updatePartialCacheBar(chatId, turnEls.length, visible.length);
    syncNavCards(chatId, visible.length);

    const syncMs = performance.now() - tSync;
    DBG.syncCount++;
    DBG.lastSyncMs = +syncMs.toFixed(1);
    DBG.totalSyncMs += syncMs;
    if (syncMs > DBG.maxSyncMs) DBG.maxSyncMs = +syncMs.toFixed(1);
  }
  function scheduleSync() {
    if (MM.scanTimer) return;
    MM.scanTimer = setTimeout(() => {
      MM.scanTimer = null;
      syncPage(false);
    }, 300);
  }

  // --- 9b. Privacy-Safe One-Key Debug Report (Alt+Shift+D) ---
  function showDbgNotice(msg, ms = 2600) {
    if (MM.minimapEl?.classList.contains('gch-visible')) {
      setStatus(msg, ms);
      return;
    }
    ensureTip();
    resetTipMode();
    MM.tipEl.classList.add('gch-show', 'gch-tip-compact');
    MM.tipEl.style.left = 'auto';
    MM.tipEl.style.right = '14px';
    MM.tipEl.style.top = '14px';
    const d = document.createElement('div');
    d.className = 'gch-tip-q';
    d.textContent = msg;
    MM.tipEl.replaceChildren(d);
    clearTimeout(MM.statusClearTimer);
    if (ms > 0) {
      MM.statusClearTimer = setTimeout(() => {
        if (!HIST.pinnedTurnId && MM.tipEl) MM.tipEl.classList.remove('gch-show', 'gch-tip-compact');
      }, ms);
    }
  }

  function redactEmails(s) {
    return String(s || '').replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]');
  }

  async function probeUsageEndpoint() {
    const user = getCurrentUser();
    const path = user.usagePath || '/usage';
    try {
      const ctrl = new AbortController();
      const tmr = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(path, { credentials: 'include', signal: ctrl.signal });
      clearTimeout(tmr);
      const html = await res.text();
      const { chunk, chunkScripts, info, parseErr, viewerNull, hasDataFetchExc } = parseUsageHtml(html);
      const pools = Array.isArray(info?.pools)
        ? info.pools.map((p) => `${p.poolType === 'GXU_FIVE_HOURLY' ? '5h' : p.poolType === 'GXU_WEEKLY' ? 'wk' : p.poolType}:${+(Number(p.percentageUsed || 0) * 100).toFixed(1)}%`)
        : null;
      if (info && !parseErr) {
        return { ok: true, st: res.status, tier: info.subscriptionTier ?? null, pools };
      }
      const hay = chunk || html;
      const hints = [];
      for (const kw of ['getUsageInfo', 'subscriptionTier', 'GXU_FIVE_HOURLY', 'DATA_FETCHING_EXCEPTION']) {
        const pos = hay.indexOf(kw);
        if (pos >= 0 && hints.length < 3) hints.push(`${kw}:${redactEmails(hay.slice(Math.max(0, pos - 20), pos + 90)).replace(/\s+/g, ' ')}`);
      }
      return { ok: false, st: res.status, path, htmlLen: html.length, chunkScripts, chunkLen: chunk.length, parseErr, viewerNull, hasDataFetchExc, hints };
    } catch (err) {
      return { ok: false, path, err: String(err?.message || err) };
    }
  }

  async function collectVaultDebugSnapshot(cid, kb) {
    const base = {
      meta: VAULT.metaMap.size, cid, ready: VAULT.ready, mem: VAULT.chatMem.size,
      evict: DBG.memEvicts, dirty: VAULT.dirtyChatSaves.size, guard: DBG.vaultGuardSkips, retry: DBG.flushRetries,
    };
    if (!cid) return base;

    const tIdb = performance.now();
    let rec = VAULT.chatMem.get(cid) || null;
    if (!rec) { try { rec = await loadChatFromVault(cid); } catch {} }
    const idbMs = +(performance.now() - tIdb).toFixed(1);
    const turns = Array.isArray(rec?.turns) ? rec.turns : [];
    const vis = visibleTurns(turns);
    let qB = 0; let aB = 0; let cB = 0;
    for (const tr of turns) {
      qB += (tr.qFull || '').length;
      aB += (tr.aFull || '').length;
      if (Array.isArray(tr.codes)) for (const c of tr.codes) cB += (c.code || '').length;
    }
    const activeById = new Map(turns.filter((tr) => !tr.missing && tr.id === (tr.origId || tr.id)).map((tr) => [tr.id, tr]));
    const missAudit = turns.filter((tr) => tr.missing).slice(-4).map((m) => {
      ensureTurnHashes(m);
      const orig = m.origId || m.id;
      const liveM = activeById.get(orig);
      if (liveM) ensureTurnHashes(liveM);
      return `${m.id.slice(0, 12)} live:${liveM ? 1 : 0}${liveM ? ` qEq:${m._qh === liveM._qh ? 1 : 0} aEq:${m._ah === liveM._ah ? 1 : 0}` : ''} q:${m.qFull?.length || 0}${liveM ? `/${liveM.qFull?.length || 0}` : ''} a:${m.aFull?.length || 0}${liveM ? `/${liveM.aFull?.length || 0}` : ''}`;
    });
    const chatFiles = await listChatFilesFromVault(cid);
    const chatFilesKb = kb(chatFiles.reduce((s, f) => s + (f.bytes || 0), 0));
    return {
      ...base,
      idbMs,
      files: `${chatFiles.length}(${chatFilesKb}KB,u:${chatFiles.filter((f) => f.role === 'user').length},ai:${chatFiles.filter((f) => f.role !== 'user').length})`,
      fullIdx: Boolean(VAULT.metaMap.get(cid)?.fullyIndexed),
      partialBar: Boolean(MM.partialBarEl?.classList.contains('gch-show')),
      turns: `${vis.length}/${turns.length}`,
      miss: turns.filter((tr) => tr.missing).length,
      leaks: turns.filter((tr) => '_hasMd' in tr || '_hasQ' in tr || '_hasReply' in tr || '_busy' in tr || '_streaming' in tr).length,
      kb: { q: kb(qB), a: kb(aB), c: kb(cB) },
      tail: turns.slice(-5).map((tr, k) => {
        const pos = turns.length - Math.min(5, turns.length) + k;
        const fStr = Array.isArray(tr.f) && tr.f.length ? ` f:${tr.f.map(([x, n]) => (n > 1 ? `${n}${x}` : x)).join(',')}` : '';
        const mStr = (tr.i || tr.images?.length) ? ` i:${tr.i || 0}/${tr.images?.length || 0}` : '';
        const tStr = tr.genSec > 0 ? ` t:${tr.genSec}s` : '';
        const mdStr = tr.genModel ? ` m:${tr.genModel}` : '';
        return `#${pos} ${tr.id.slice(0, 10)}${tr.missing ? '[X]' : ''} q:${(tr.qFull || '').length} a:${(tr.aFull || '').length}${tStr}${mdStr}${fStr}${mStr}`;
      }),
      missAudit,
    };
  }

  async function runVaultSelfTests() {
    let zipOk = false; let guardOk = false;
    try {
      const sample = new TextEncoder().encode('{"ok":true}');
      const zBuf = await buildZipBlob([{ name: 'backup.json', bytes: sample }]).arrayBuffer();
      const parsed = await parseZipBuffer(zBuf);
      zipOk = new TextDecoder().decode(parsed.get('backup.json') || new Uint8Array()) === '{"ok":true}';
      const z2Buf = await buildZipBlob([
        { name: 'backup.json', bytes: new TextEncoder().encode('{"schemaVersion":2,"files":[{"zipPath":"files/0001_a.txt"}]}') },
        { name: 'files/0001_a.txt', bytes: new TextEncoder().encode('Привет файл') },
        { name: 'files/0002_b.bin', bytes: new Uint8Array([0, 255, 42, 13]) },
      ]).arrayBuffer();
      const p2 = await parseZipBuffer(z2Buf);
      const z2Txt = new TextDecoder().decode(p2.get('files/0001_a.txt') || new Uint8Array());
      const z2Bin = p2.get('files/0002_b.bin');
      zipOk = zipOk && z2Txt === 'Привет файл' && z2Bin?.length === 4 && z2Bin[1] === 255 && z2Bin[3] === 13;
      const badBuf = zBuf.slice(0);
      const bdv = new DataView(badBuf);
      bdv.setUint32(bdv.getUint32(badBuf.byteLength - 6, true) + 20, 0x7fffffff, true);
      guardOk = (await parseZipBuffer(badBuf)).size === 0;
    } catch {}
    const mTest1 = mergeImportedTurns(
      [{ id: 't62', origId: 't62', q: '62', qFull: '62', a: 'a', aFull: 'a', missing: false, ts: 200 },
       { id: 't63', origId: 't63', q: '63', qFull: '63', a: 'a', aFull: 'a', missing: false, ts: 201 },
       { id: 't1', origId: 't1', q: '1', qFull: '1', a: 'a', aFull: 'a', missing: true, ts: 100 }],
      [{ id: 't1', origId: 't1', q: '1', qFull: '1', a: 'a', aFull: 'a', missing: false, ts: 100 },
       { id: 't62', origId: 't62', q: '62', qFull: '62', a: 'a', aFull: 'a', missing: false, ts: 150 }]
    );
    const sVis = visibleTurns([
      { id: 'x__old_1', origId: 'x', q: 'q', qFull: 'prompt text', a: 'code', aFull: '```python\nprint(1234567890)\nprint(1234567890)\n```', missing: true },
      { id: 'x__old_2', origId: 'x', q: 'q', qFull: 'prompt text', a: 'diff', aFull: 'Completely different regenerated response text that was replaced', missing: true },
      { id: 'x', origId: 'x', q: 'q', qFull: 'prompt text', a: 'done', aFull: '```python\nprint(1234567890)\nprint(1234567890)\n```\n\nFinal answer text here', missing: false },
    ]);
    const gVis = visibleTurns([
      { id: 'g1', origId: 'g1', q: 'Запрос', qFull: 'Запрос', a: '', aFull: '', missing: true },
      { id: 'g2', origId: 'g2', q: 'Запрос', qFull: 'Запрос', a: 'Real answer', aFull: 'Real answer', missing: true },
    ]);
    const prevGenEnd = GEN.endedAt;
    GEN.endedAt = Date.now();
    const eTest = mergeTurnsWithDiff(
      [{ id: 'e1', origId: 'e1', q: 'Old prompt', qFull: 'Old prompt', a: 'Old complete answer text here', aFull: 'Old complete answer text here', missing: false, ts: Date.now() - 60000 }],
      [{ id: 'e1', origId: 'e1', q: 'Edited prompt', qFull: 'Edited prompt', a: 'New complete answer text here', aFull: 'New complete answer text here', missing: false, ts: Date.now(), _hasQ: true, _hasMd: true }],
      true, true
    );
    GEN.endedAt = prevGenEnd;
    const dOpt = { allowMissing: true, allowQEdit: true, allowAEdit: false, canMarkBottomMissing: true };
    const me1 = mergeTurnsWithDiff(
      [{ id: 'p0', origId: 'p0', q: 'Prev', qFull: 'Prev', a: 'Ans', aFull: 'Ans', missing: false, ts: 100 }],
      [{ id: 'p0', origId: 'p0', q: 'Prev', qFull: 'Prev', a: 'Ans', aFull: 'Ans', missing: false, ts: 100, _hasQ: true, _hasMd: true },
       { id: 'v1', origId: 'v1', q: 'Draft 1', qFull: 'Draft 1', a: '', aFull: '', missing: false, ts: 200, _hasQ: true, _hasMd: false }],
      dOpt
    );
    const me2 = mergeTurnsWithDiff(
      me1,
      [{ id: 'p0', origId: 'p0', q: 'Prev', qFull: 'Prev', a: 'Ans', aFull: 'Ans', missing: false, ts: 100, _hasQ: true, _hasMd: true },
       { id: 'v1', origId: 'v1', q: 'Draft 2', qFull: 'Draft 2', a: '', aFull: '', missing: false, ts: 210, _hasQ: true, _hasMd: false }],
      dOpt
    );
    const me3 = mergeTurnsWithDiff(
      me2,
      [{ id: 'p0', origId: 'p0', q: 'Prev', qFull: 'Prev', a: 'Ans', aFull: 'Ans', missing: false, ts: 100, _hasQ: true, _hasMd: true },
       { id: 'v3', origId: 'v3', q: 'Draft 3', qFull: 'Draft 3', a: '', aFull: '', missing: false, ts: 220, _hasQ: true, _hasMd: false }],
      dOpt
    );
    const meVis = visibleTurns(me3);
    const baseGs = { id: 'gs1', origId: 'gs1', q: 'Q', qFull: 'Q', a: 'Answer body', aFull: 'Answer body', missing: false, ts: 100 };
    const stampedGs = { ...baseGs, genSec: 42, genModel: 'Neon Высокий' };
    const keptGs = mergeTurnsWithDiff([stampedGs], [{ ...baseGs, _hasQ: true, _hasMd: true }], true, true);
    const rampOk = sampleUsageRamp(USAGE_RAMPS.topDark, 0) !== sampleUsageRamp(USAGE_RAMPS.topDark, 63)
      && sampleUsageRamp(USAGE_RAMPS.topDark, 63) !== sampleUsageRamp(USAGE_RAMPS.topDark, 95);

    const fsmOk = typeof GenFlow.isActive === 'function'
      && typeof GenFlow.isIdle === 'function'
      && typeof GenFlow.markUserStop === 'function'
      && (GenFlow.isActive() !== GenFlow.isIdle() || GEN.state === 'init');

    return {
      zip: zipOk, guard: guardOk,
      order: mTest1.map((x) => x.id).join(',') === 't1,t62,t63' && mTest1.every((x) => !x.missing),
      stream: sVis.map((x) => x.id).join(',') === 'x__old_2,x',
      ghost: gVis.map((x) => x.id).join(',') === 'g2',
      editArch: eTest.length === 2 && eTest[0].missing === true && eTest[0].qFull === 'Old prompt' && eTest[1].missing === false && eTest[1].qFull === 'Edited prompt',
      multiEdit: meVis.length === 4 && meVis[1].missing && meVis[1].qFull === 'Draft 1' && meVis[2].missing && meVis[2].qFull === 'Draft 2' && !meVis[3].missing && meVis[3].qFull === 'Draft 3',
      genStats: rampOk && turnCompactSig(baseGs, false) !== turnCompactSig(stampedGs, false) && keptGs.length === 1 && keptGs[0].genSec === 42 && keptGs[0].genModel === 'Neon Высокий',
      genFsm: fsmOk,
      hl: (() => {
        const d = document.createElement('div');
        const n = setHighlightedText(d, 'Alpha <script> alpha ALPHA', 'alpha');
        return n === 3 && d.querySelectorAll('mark.gch-hl').length === 3 && d.querySelector('script') === null;
      })(),
      usageParse: (() => {
        const p1 = JSON.stringify({ events: [{ kind: 'chunk', chunk: '[{"a":1}]' }] });
        const p2 = JSON.stringify({ events: [{ kind: 'chunk', chunk: '[{"data":{"rpcs":{"getUsageInfo":{"subscriptionTier":"TIER1","pools":[{"poolType":"GXU_FIVE_HOURLY","percentageUsed":0.36}]}}}}]' }] });
        const res = parseUsageHtml(`<script>${p1}</script><script>${p2}</script>`);
        return Boolean(res.info && !res.parseErr && res.info.subscriptionTier === 'TIER1' && res.info.pools?.[0]?.percentageUsed === 0.36);
      })(),
    };
  }

  async function runUnifiedSelfTests() {
    const checks = {};
    const add = (stage, name, ok, detail = '') => {
      if (!checks[stage]) checks[stage] = {};
      checks[stage][name] = ok ? true : (detail || false);
    };

    // Stage 1: DOM hooks, CSS performance & sidebar integrity (read-only)
    const sc = getScroller();
    const nav = document.querySelector('[data-test-id="side-nav"]');
    const pi = document.querySelector('[data-chat-composer-dock] form [data-test-id="prompt-input"]');
    const pill = readModelPill();
    add('S1_dom', 'hooks', Boolean(sc && nav && pi && pill.btn), `sc:${Boolean(sc)} nav:${Boolean(nav)} pi:${Boolean(pi)} mdl:${Boolean(pill.btn)}`);
    const cssTxt = `${style.textContent || ''}\n${MM.pennantStyleEl?.textContent || ''}`;
    const badKf = (cssTxt.match(/@keyframes\s+[^{]+\{[^}]*\}/g) || []).some((k) => k.includes('background-position'));
    add('S1_dom', 'gpuOnlyCss', !badKf && !cssTxt.includes('back' + 'drop-filter'));
    const customOn = hasLeftLayoutMods() && (CFG.navShowAllCached || CFG.navSort !== 'default');
    const visSpins = nav ? Array.from(nav.querySelectorAll('[role="progressbar"]')).filter(isVisibleEl).length : 0;
    add('S1_dom', 'noLeftSpinner', !customOn || visSpins === 0, `visible:${visSpins}`);
    const topBarStyle = U.ui?.top?.bar ? getComputedStyle(U.ui.top.bar) : null;
    add('S1_dom', 'organicPillBars', !isUsageBarOn() || (topBarStyle?.left === '0px' && topBarStyle?.right === '0px'), topBarStyle ? `L:${topBarStyle.left} R:${topBarStyle.right}` : 'off');

    // Stage 2: Visual geometry (pixel-locked bar taper & width cap, tail fade, file spoiler mount, pill hover geometry)
    const curGeo = MM.pennantGeo || buildPennantGeo(270);
    const curTicks = curGeo.ticks;
    const midIdx = Math.floor(curTicks.length / 2);
    const wideGeo = buildPennantGeo(500);
    const narrowGeo = buildPennantGeo(180);
    const taperOk = curTicks.length >= 20
      && curTicks[0][2] <= 3.05 && wideGeo.ticks[0][2] <= 3.05
      && wideGeo.ticks.length > narrowGeo.ticks.length
      && curTicks[0][2] > curTicks[midIdx][2]
      && curTicks[midIdx][2] > curTicks[curTicks.length - 1][2]
      && curTicks[0][3] > curTicks[curTicks.length - 1][3];
    add('S2_visual', 'barTaper', taperOk, `${curTicks[0]?.[2]}->${curTicks[curTicks.length - 1]?.[2]}px@${curGeo.rowW}`);
    const workRuleOk = !cssTxt.includes('rgba(232, 121,' + ' 249, 0.28)') && cssTxt.includes('var(--gch-t-fg, var(--gch-active))') && cssTxt.includes(`scale(${curGeo.scaleStr})`) && cssTxt.includes('gch-work-march 0.5s');
    add('S2_visual', 'workGeoMotion', workRuleOk);
    const fadeRuleOk = cssTxt.includes('--gch-fade-w') && cssTxt.includes('z-index: 1 !important; opacity: 1 !important; transition: none !important;');
    add('S2_visual', 'barTailFade', fadeRuleOk);
    const fvBad = Array.from(document.querySelectorAll(FILE_VIEWER_SEL)).filter((v) => (
      v.dataset.gchFileState === 'ready'
      && (!v.querySelector('[data-gch-file-body="1"]') || ((Number(v.dataset.gchFileLines) || 0) > CFG.lineLimit && !v.querySelector('.gch-toggle-btn')))
    )).length;
    const mockViewer = document.createElement('div');
    const mockTb = document.createElement('div');
    mockTb.dataset.testId = 'generated-file-viewer-toolbar';
    mockViewer.appendChild(mockTb);
    const detachedPrev = document.createElement('div');
    const mountedFallback = mountFullFileBody(mockViewer, detachedPrev, 'line1\nline2');
    add('S2_visual', 'fileSpoilerMount', fvBad === 0 && Boolean(mountedFallback && mockViewer.querySelector('.gch-file-full-body')), `bad:${fvBad}`);

    let hovClean = true;
    let hovDetail = '';
    if (isUsageBarOn() && U.anchor?.isConnected && U.ui?.stack) {
      const prevHov = U.hoverEdge;
      try {
        U.hoverEdge = 'top';
        U.anchor.dataset.gchHov = 'top';
        renderUsage();
        const hR = U.anchor.getBoundingClientRect();
        const sR = U.ui.stack.getBoundingClientRect();
        const piR = pi ? pi.getBoundingClientRect() : null;
        const isExt = hR.height > 78;
        const inHost = sR.top >= hR.top - 1 && sR.bottom <= hR.bottom + 1 && sR.left >= hR.left && sR.right <= hR.right;
        const noTextHit = !isExt || !piR || piR.height === 0 || sR.top >= piR.bottom - 2;
        const rowCs = getComputedStyle(U.ui.top.row);
        const bareStyle = rowCs.borderTopWidth === '0px' && rowCs.boxShadow === 'none';
        hovClean = inHost && noTextHit && bareStyle;
        if (!hovClean) hovDetail = `in:${inHost} noTxt:${noTextHit} bare:${bareStyle}`;
      } finally {
        U.hoverEdge = prevHov;
        if (prevHov) U.anchor.dataset.gchHov = prevHov;
        else delete U.anchor.dataset.gchHov;
        renderUsage();
        MM.inputObs?.takeRecords?.();
      }
    }
    const mock3 = document.createElement('div');
    mock3.style.cssText = 'position:fixed;left:-2000px;top:0;width:720px;height:172px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;padding:14px 16px;';
    const mPi = document.createElement('div');
    mPi.dataset.testId = 'prompt-input';
    mPi.style.cssText = 'height:28px;';
    const mRow2 = document.createElement('div');
    mRow2.style.cssText = 'display:flex;align-items:center;justify-content:space-between;height:40px;';
    const mLeft = document.createElement('div');
    mLeft.style.cssText = 'display:flex;gap:8px;align-items:center;';
    const mPlus = document.createElement('button');
    mPlus.style.cssText = 'width:36px;height:36px;';
    const mChip = document.createElement('div');
    mChip.style.cssText = 'width:140px;height:36px;background:rgba(255,255,255,0.1);border-radius:18px;';
    mLeft.append(mPlus, mChip);
    const mRight = document.createElement('div');
    mRight.style.cssText = 'display:flex;gap:8px;align-items:center;';
    const mMod = document.createElement('button');
    mMod.dataset.testId = 'bard-mode-menu-button';
    mMod.style.cssText = 'width:130px;height:36px;';
    const mStop = document.createElement('button');
    mStop.style.cssText = 'width:36px;height:36px;';
    mRight.append(mMod, mStop);
    mRow2.append(mLeft, mRight);
    const mRow3 = document.createElement('div');
    mRow3.style.cssText = 'display:flex;gap:10px;height:40px;';
    for (let k = 0; k < 3; k++) {
      const ob = document.createElement('button');
      ob.style.cssText = 'flex:1;height:40px;';
      mRow3.appendChild(ob);
    }
    mock3.append(mPi, mRow2, mRow3);
    document.body.appendChild(mock3);
    const g3 = measurePillInsets(mock3);
    mock3.remove();
    const row3Ok = g3.isExt && g3.botPad >= 54 && g3.inL >= 200 && g3.inR >= 186 && g3.slotW >= 250;
    if (!row3Ok) hovDetail = `${hovDetail ? `${hovDetail} ` : ''}r3(p:${g3.botPad},l:${g3.inL},r:${g3.inR},w:${g3.slotW})`;
    add('S2_visual', 'limitsHoverGeom', hovClean && row3Ok, hovDetail);

    // Stage 3: Pure side-effect-free GenFlow, stream hook & SSR checks (0 writes to live GEN / U / sidebar)
    const mockPill = document.createElement('div');
    mockPill.dataset.gchPillCap = '1';
    mockPill.dataset.gchPillLive = '1';
    mockPill.dataset.gchHov = 'top';
    clearPillLiveAttrs(mockPill);
    add('S3_flow', 'stopPreservesPrompt', !mockPill.dataset.gchPillCap && !mockPill.dataset.gchPillLive && !mockPill.dataset.gchHov);
    const staleWorkRows = (GenFlow.isIdle() && GEN.bgWorking.size === 0)
      ? Array.from(document.querySelectorAll('[data-test-id="side-nav"] [data-gch-working="1"]'), (r) => `${(r.dataset.gchChatId || getNavItemChatId(r) || '?').slice(0, 6)}:${r.dataset.gchWorkWhy || '?'}`)
      : [];
    add('S3_flow', 'noStaleWorkingRow', staleWorkRows.length === 0, staleWorkRows.join(','));
    add('S3_flow', 'bgWorkTtl10m', BG_WORK_TTL_MS === 600_000 && fmtSec(125).includes('2'));
    const streamParseOk = isGenStreamUrl('/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate')
      && isGenStreamUrl('_/BardChatUi/data/executeGraphqlStream?dialog=1')
      && isGenStreamUrl('https://gemini.google.com/u/0/_/BardChatUi/data/executeGraphqlStream')
      && !isGenStreamUrl('/usage')
      && extractChatIdFromPayload('f.req=%5B%22c_abcdef123456%22%5D') === 'abcdef123456'
      && extractChatIdFromPayload('{"conversationId":"2b150ef075dbb8f6"}') === '2b150ef075dbb8f6';
    add('S3_flow', 'bgStreamHook', Boolean(GEN.bgMonitorInstalled && streamParseOk));
    const mockRow = document.createElement('div');
    const mockDot = document.createElement('span');
    mockDot.style.cssText = 'position:fixed;left:-999px;top:0;width:8px;height:8px;border-radius:50%;background:rgb(102,157,246);display:block;';
    mockRow.appendChild(mockDot);
    document.body.appendChild(mockRow);
    const dotDetected = isNavRowUnread(mockRow);
    mockRow.remove();
    add('S3_flow', 'bgUnreadDot', dotDetected);
    const fakeActiveHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: JSON.stringify([{ turnId: 't_live', prompt: 'Unique prompt needle here', status: 'STREAMING', text: '' }, { turnId: 't_other', status: 'COMPLETE', text: 'Unrelated completed turn text that is long enough to fool regex' }]) }] })}</script>`;
    const fakeDoneHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: JSON.stringify([{ turnId: 't_live', prompt: 'Unique prompt needle here', status: 'SETTLED', text: 'Final finished answer text from the model for this specific turn.' }]) }] })}</script>`;
    const fakeUniHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: '[{"prompt":"\\u041f\\u0440\\u0438\\u0432\\u0435\\u0442 \\u0442\\u0435\\u0441\\u0442","status":"SETTLED","answer":"\\u0413\\u043e\\u0442\\u043e\\u0432\\u043e!"}]' }] })}</script>`;
    const fakeRefHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: JSON.stringify([{ __id: 'resp_99', answer: 'Normalized Relay response text resolved via __ref!' }, { turnId: 't_ref', prompt: 'Ref needle prompt', status: 'COMPLETE', response: { __ref: 'resp_99' } }]) }] })}</script>`;
    const ssrAct = inspectSsrTurnState(fakeActiveHtml, { promptKey: 'Unique prompt needle here', turnId: 't_live' });
    const ssrFin = inspectSsrTurnState(fakeDoneHtml, { promptKey: 'Unique prompt needle here', turnId: 't_live' });
    const ssrUni = inspectSsrTurnState(fakeUniHtml, { promptKey: 'Привет тест', turnId: '' });
    const ssrRef = inspectSsrTurnState(fakeRefHtml, { promptKey: 'Ref needle prompt', turnId: 't_ref' });
    const fakeParentActHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: JSON.stringify([{ turnId: 't_pa', userQuery: { text: 'Parent active needle', status: 'SETTLED' }, modelResponse: { status: 'STREAMING', text: '' } }]) }] })}</script>`;
    const fakeParentRespHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: JSON.stringify([{ turnId: 't_pr', userQuery: { text: 'Parent resp needle', status: 'SETTLED' }, modelResponse: { status: 'SETTLED', answer: 'Full response text living on the parent turn container!' } }]) }] })}</script>`;
    const ssrPa = inspectSsrTurnState(fakeParentActHtml, { promptKey: 'Parent active needle', turnId: 't_pa' });
    const ssrPr = inspectSsrTurnState(fakeParentRespHtml, { promptKey: 'Parent resp needle', turnId: 't_pr' });
    add('S3_flow', 'bgSsrNoFalseDone', ssrAct.state === 'active' && ssrFin.state === 'settled' && ssrFin.respLen >= 40 && ssrUni.state === 'settled' && ssrUni.hasContent && ssrRef.state === 'settled' && ssrRef.respLen >= 40 && ssrPa.state === 'active' && ssrPr.state === 'settled' && ssrPr.respLen >= 40, `act:${ssrAct.state} fin:${ssrFin.state}/${ssrFin.respLen} uni:${ssrUni.state}/${ssrUni.respLen} ref:${ssrRef.state}/${ssrRef.respLen} pa:${ssrPa.state} pr:${ssrPr.state}/${ssrPr.respLen}`);
    const fileMergeTest = mergeTurnsWithDiff([{ id: 'tf1', origId: 'tf1', qFull: 'upload test', aFull: 'done answer text here', files: [{ key: 'c|tf1|user|a.txt', name: 'a.txt', role: 'user' }], _hasQ: true, _hasMd: true }], [{ id: 'tf1', origId: 'tf1', qFull: 'upload test', aFull: 'done answer text here', files: [], _hasQ: true, _hasMd: true }], { allowMissing: false, allowQEdit: false, allowAEdit: false });
    add('S3_flow', 'fileVaultMerge', Boolean(fileMergeTest[0]?.files?.length === 1 && fileMergeTest[0].files[0].role === 'user'));
    const nowT = Date.now();
    const psHit = pickBgIdForPerfStream('https://gemini.google.com/_/BardChatUi/data/executeGraphqlStream', 18000, nowT - 19000, { curCid: 'chatB', bgEntries: [['chatA', { startedAt: nowT - 20000 }]], fgStarts: [], fgIdle: true });
    const psBlockFg = pickBgIdForPerfStream('https://gemini.google.com/_/BardChatUi/data/executeGraphqlStream', 7000, nowT - 15000, { curCid: 'chatB', bgEntries: [['chatA', { startedAt: nowT - 20000 }]], fgStarts: [nowT - 14500], fgIdle: false });
    const psNoSteal = pickBgIdForPerfStream('https://gemini.google.com/_/BardChatUi/data/executeGraphqlStream', 18000, nowT - 20000, { curCid: 'chatC', bgEntries: [['chatB', { startedAt: nowT - 15000 }]], claimedStarts: [{ cid: 'chatA', startedAt: nowT - 20100 }], fgIdle: true });
    const psNoEarly = pickBgIdForPerfStream('https://gemini.google.com/_/BardChatUi/data/executeGraphqlStream', 18000, nowT - 20000, { curCid: 'chatC', bgEntries: [['chatB', { startedAt: nowT - 14000 }]], fgIdle: true });
    const psNoAmbig = pickBgIdForPerfStream('https://gemini.google.com/_/BardChatUi/data/executeGraphqlStream', 18000, nowT - 19000, { curCid: 'chatC', bgEntries: [['chatA', { startedAt: nowT - 20000 }], ['chatB', { startedAt: nowT - 18000 }]], fgIdle: true });
    const mockPend = document.createElement('div');
    mockPend.__reactFiber$test = { memoizedProps: { isPending: true, isLoading: true }, return: null };
    const pendNotBusy = !inspectNavRowReactState(mockPend).busy;
    add('S3_flow', 'perfStreamGuard', psHit === 'chatA' && psBlockFg === '' && psNoSteal === '' && psNoEarly === '' && psNoAmbig === '' && pendNotBusy, `hit:${psHit} blk:${psBlockFg} st:${psNoSteal} ea:${psNoEarly} am:${psNoAmbig} p:${pendNotBusy}`);
    const ufOld = splitReadyInflightUserFiles([{ name: 'doc.txt', prevTurnId: 't_old', sentAt: nowT }], 't_old', nowT);
    const ufNew = splitReadyInflightUserFiles([{ name: 'doc.txt', prevTurnId: 't_old', sentAt: nowT }], 't_new', nowT);
    const ufExp = splitReadyInflightUserFiles([{ name: 'doc.txt', prevTurnId: 't_old', sentAt: nowT - 100_000 }], 't_new', nowT);
    add('S3_flow', 'userFileTurnGuard', ufOld.ready.length === 0 && ufOld.deferred.length === 1 && ufNew.ready.length === 1 && ufExp.ready.length === 0);
    const urlGuardOk = !isAllowedFileUrl('//evil.com/x.js')
      && !isAllowedFileUrl('viewer-export-button')
      && !isAllowedFileUrl('inline-file-viewer-wrapper')
      && !isAllowedFileUrl('https://evil-gemini.google.com/x')
      && !isAllowedFileUrl('https://evil.com?next=gemini.google.com/x')
      && isAllowedFileUrl('https://lh3.googleusercontent.com/abc')
      && isAllowedFileUrl('/download/1')
      && isAllowedFileUrl('blob:https://gemini.google.com/1');
    add('S3_flow', 'urlAllowlist', urlGuardOk);
    const cidReal = extractChatIdFromPayload('{"c_clientContext":"x","conversationId":"2b150ef075dbb8f6"}') === '2b150ef075dbb8f6';
    const psFgClose = pickBgIdForPerfStream('https://gemini.google.com/_/BardChatUi/data/executeGraphqlStream', 18000, nowT - 20_000, { curCid: 'chatB', bgEntries: [['chatA', { startedAt: nowT - 20_200 }]], fgStarts: [nowT - 15_000], fgIdle: false }) === 'chatA';
    add('S3_flow', 'bgCidAndPerf', cidReal && psFgClose, `cid:${cidReal} fg5s:${psFgClose}`);
    const multiStreamHtml = `<script>${JSON.stringify({ streamId: 's1', events: [{ kind: 'chunk', chunk: '[{"turnId":"t_ms","prompt":"Multi stream needle",' }] })}</script><script>${JSON.stringify({ streamId: 's2', events: [{ kind: 'chunk', chunk: '{"other":1}' }] })}</script><script>${JSON.stringify({ streamId: 's1', events: [{ kind: 'chunk', chunk: '"status":"SETTLED","answer":"Completed answer across interleaved streams!"}]' }] })}</script>`;
    const nestedStatusHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: JSON.stringify([{ turnId: 't_up', prompt: 'Upload needle test', uploadState: 'COMPLETE', text: '' }]) }] })}</script>`;
    const domFallHtml = '<section data-test-id="model-response" data-turn-status="settled"><div data-model-response-turn-id="r_t_prev">Old</div></section><section data-test-id="model-response" data-turn-status="settled"><div data-model-response-turn-id="r_t_new">Done</div></section>';
    const ssrMs = inspectSsrTurnState(multiStreamHtml, { promptKey: 'Multi stream needle', turnId: 't_ms' });
    const ssrUp = inspectSsrTurnState(nestedStatusHtml, { promptKey: 'Upload needle test', turnId: 't_up' });
    const ssrDom = inspectSsrTurnState(domFallHtml, { promptKey: '', turnId: '', prevTurnId: 't_prev' });
    const srgbAlphaOk = !isBlueCssColor('color(srgb 0.1 0.4 0.9 / 0)') && isBlueCssColor('color(srgb 0.1 0.4 0.9 / 0.9)');
    add('S3_flow', 'bgSsrMultiAndAlpha', ssrMs.state === 'settled' && ssrMs.hasContent && !ssrUp.settled && ssrDom.state === 'settled' && srgbAlphaOk, `ms:${ssrMs.state} up:${ssrUp.settled} dom:${ssrDom.state} a:${srgbAlphaOk}`);
    const cyrSample = 'Привет мир тест! '.repeat(3500);
    const tsMerge = mergeImportedTurns(
      [{ id: 'tm1', origId: 'tm1', q: 'q', qFull: 'q', a: 'short new', aFull: 'short new', f: [['TXT', 1]], missing: false, ts: 2000 }],
      [{ id: 'tm1', origId: 'tm1', q: 'q', qFull: 'q', a: 'very long old answer text before edit', aFull: 'very long old answer text before edit', f: [], missing: false, ts: 1000 }]
    );
    const dlReTest = /(download|скачать|загрузить|сохранить|завантажити|herunterladen|descargar|下载|télécharger)/i;
    const dlExTest = /(google\s*(drive|диск|docs|документ|sheets|таблиц)|в\s+документы|в\s+таблиц|на\s+(google\s*)?диск|to\s+(google\s*)?(drive|docs|sheets)|colab)/i;
    const ruDlOk = ['Экспортировать в Документы', 'Сохранить на Google Диск', 'Загрузить'].find((s) => !dlExTest.test(s) && dlReTest.test(s)) === 'Загрузить';
    add('S3_flow', 'cyrTruncAndMerge', isDomTextTruncated(cyrSample) && tsMerge[0]?.aFull === 'short new' && tsMerge[0]?.f?.length === 1 && ruDlOk);
    const fencedNested = wrapCodeFence('js', "const s = '```md\nhi\n```';\nconsole.log(s);");
    const rdBox = document.createElement('div');
    renderMarkdownResponseDom(rdBox, `Intro\n\n${fencedNested}\n\nOutro`);
    const rdCodes = rdBox.querySelectorAll('.gch-rd-code pre code');
    const rdProse = rdBox.querySelectorAll('.gch-rd-p');
    const fenceOk = fencedNested.startsWith('````js') && rdCodes.length === 1 && rdCodes[0].textContent.includes('```md') && rdProse.length === 2;
    add('S3_flow', 'dynamicBacktickFence', fenceOk, `c:${rdCodes.length} p:${rdProse.length}`);
    const mkMItem = (title, desc) => {
      const d = document.createElement('div');
      const s1 = document.createElement('span'); s1.textContent = title;
      const s2 = document.createElement('span'); s2.textContent = desc;
      d.append(s1, s2);
      return d;
    };
    const mThink = mkMItem('Thinking', 'Best for complex Pro tasks');
    const mPro = mkMItem('Pro', 'Highest reasoning capability');
    const modelPickOk = findModelMenuItem([mThink, mPro], 'Pro') === mPro;
    const capM = new Map([['a', 1], ['b', 2], ['c', 3]]);
    capMap(capM, 2);
    const capOk = capM.size === 2 && !capM.has('a') && capM.has('c');
    add('S3_flow', 'modelMatchAndCap', modelPickOk && capOk, `m:${modelPickOk} c:${capOk}`);
    const mockSide = document.createElement('div');
    mockSide.style.cssText = 'position:fixed;left:-2000px;top:0;width:720px;height:60px;box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:0 16px;';
    const sb1 = document.createElement('button'); sb1.style.cssText = 'width:36px;height:36px;';
    const sb2 = document.createElement('button'); sb2.style.cssText = 'width:120px;height:36px;';
    mockSide.append(sb1, sb2);
    document.body.appendChild(mockSide);
    const gSide = measurePillInsets(mockSide);
    mockSide.remove();
    const edgeGapOk = gSide.inL >= 170 && gSide.inR <= 40 && gSide.slotW >= 460;
    add('S2_visual', 'singleSidePillGap', edgeGapOk, `l:${gSide.inL},r:${gSide.inR},w:${gSide.slotW}`);
    const mockMm = document.createElement('div'); mockMm.id = 'gch-minimap';
    const mockMmChild = document.createElement('div'); mockMm.appendChild(mockMmChild);
    const mockTa = document.createElement('textarea');
    const mockPlain = document.createElement('div');
    const dpOk = !shouldStageUserFileEvent('drop', mockMmChild)
      && shouldStageUserFileEvent('drop', mockPlain)
      && !shouldStageUserFileEvent('paste', mockPlain)
      && shouldStageUserFileEvent('paste', mockTa);
    add('S3_flow', 'dropPasteScope', dpOk);
    const mockChip = document.createElement('div');
    mockChip.setAttribute('aria-label', 'TestFile.user.js');
    const fsK = getFileChipToggleKey(mockChip, true);
    const hadFsK = VAULT.fileUserClosed.has(fsK);
    VAULT.fileUserClosed.add(fsK);
    const fsCloseOk = isFileChipUserClosed(mockChip, `${getChatId() || 'none'}|t_mock|testfile.user.js`);
    if (!hadFsK) VAULT.fileUserClosed.delete(fsK);
    add('S3_flow', 'fullscreenCloseKey', fsCloseOk);
    const ssrNoHtml = `<script>${JSON.stringify({ events: [{ kind: 'chunk', chunk: '{"a":1}' }] })}</script>`;
    const ssrNo = inspectSsrTurnState(ssrNoHtml, { promptKey: 'missingNeedle', turnId: 't_miss' });
    const tblFull = { id: 'tb1', origId: 'tb1', q: 'q', qFull: 'q', a: 'Intro', aFull: 'Intro\n\n| Col1 | Col2 |\n| Val1 | Long table cell value 1234567890 |\n\nOutro', missing: false, _hasQ: true, _hasMd: true };
    const tblShort = { id: 'tb1', origId: 'tb1', q: 'q', qFull: 'q', a: 'Intro', aFull: 'Intro\n\nOutro', missing: false, _hasQ: true, _hasMd: true };
    const tblMerged = mergeTurnsWithDiff([tblFull], [tblShort], { allowMissing: true, allowQEdit: true, allowAEdit: true });
    const tblGuardOk = tblMerged.length === 1 && tblMerged[0].aFull === tblFull.aFull;
    const ssrMetaOk = ssrNo.state === 'noTurn' && /^c:1,r:1,ref:0,ds:0$/.test(ssrNo.meta || '') && tblGuardOk;
    add('S3_flow', 'ssrDiagShape', ssrMetaOk, `${ssrNo.meta || 'none'} tbl:${tblGuardOk}`);
    const mockCv = document.createElement('div');
    const mockCvTb = document.createElement('div');
    const mockCvTitle = document.createElement('div'); mockCvTitle.textContent = 'Work Process Log';
    const mockCvBtns = document.createElement('div');
    const mockCvUndo = document.createElement('button'); mockCvUndo.type = 'button';
    const mockCvUndoIc = document.createElement('span'); mockCvUndoIc.textContent = 'undo'; mockCvUndo.appendChild(mockCvUndoIc);
    const mockCvExpWrap = document.createElement('span');
    const mockCvExp = document.createElement('button'); mockCvExp.type = 'button'; mockCvExp.setAttribute('aria-haspopup', 'menu');
    const mockCvExpIc = document.createElement('span'); mockCvExpIc.textContent = 'file_export';
    const mockCvExpLbl = document.createElement('span'); mockCvExpLbl.textContent = 'Экспортировать';
    mockCvExp.append(mockCvExpIc, mockCvExpLbl);
    mockCvExpWrap.appendChild(mockCvExp);
    mockCvBtns.append(mockCvUndo, mockCvExpWrap);
    mockCvTb.append(mockCvTitle, mockCvBtns);
    const mockCvBody = document.createElement('div'); mockCvBody.className = 'cm-content';
    const mockL1 = document.createElement('div'); mockL1.className = 'cm-line'; mockL1.textContent = 'Line 1 visible preview sample text';
    const mockL2 = document.createElement('div'); mockL2.className = 'cm-line'; mockL2.textContent = 'Line 2 visible preview sample text';
    mockCvBody.append(mockL1, mockL2);
    mockCvBody.__reactProps$test = { content: 'Line 1 visible preview sample text\nLine 2 visible preview sample text\nLine 3 offscreen virtualized line' };
    mockCv.append(mockCvTb, mockCvBody);
    processCanvasDocViewers(mockCv);
    processCanvasDocViewers(mockCv);
    const cvBtns = mockCvTb.querySelectorAll('.gch-canvas-copy-btn');
    const cvTxt = extractCanvasViewerText(mockCv, mockCvTb, mockCvExp);
    const cvOk = cvBtns.length === 1 && cvTxt.includes('Line 3 offscreen virtualized line');
    add('S3_flow', 'canvasCopyBtn', cvOk, `n:${cvBtns.length} len:${cvTxt.length}`);

    // Stage 4: Vault, ZIP, Diff, Highlight & Usage Parser unit suite
    const unit = await runVaultSelfTests();
    for (const [k, v] of Object.entries(unit)) add('S4_core', k, Boolean(v));
    add('S4_core', 'vaultReady', Boolean(VAULT.ready && VAULT.metaMap.size >= 0));

    let pass = 0; let total = 0;
    const failed = [];
    for (const [st, group] of Object.entries(checks)) {
      for (const [k, v] of Object.entries(group)) {
        total++;
        if (v === true) pass++;
        else failed.push(`${st}.${k}${typeof v === 'string' ? `(${v})` : ''}`);
      }
    }
    return { score: `${pass}/${total}`, pass, total, failed, checks };
  }

  async function deliverDebugReport(report, now, testRes) {
    const json = '{\n' + Object.entries(report).map(([k, val]) => `  ${JSON.stringify(k)}: ${JSON.stringify(val)}`).join(',\n') + '\n}';
    console.log('[Gemini Power UI Debug]', report);
    const copied = await copyToClipboard(json);
    if (!copied) {
      downloadBlob(new Blob([json], { type: 'application/json' }), `gemini-power-ui-debug-${new Date(now).toISOString().slice(0, 10)}.json`);
    }
    const ru = getLang2() === 'ru';
    const act = copied ? (ru ? 'скопировано' : 'copied') : (ru ? 'скачано' : 'downloaded');
    if (testRes?.failed?.length) {
      showDbgNotice(`⚠ Debug ${testRes.score} (${act}): ${testRes.failed.slice(0, 3).join(', ')}`, 4500);
    } else if (testRes) {
      showDbgNotice(`✓ Debug + Tests ${testRes.score} PASS (${act}, Alt+Shift+D)`, 3800);
    } else {
      showDbgNotice(copied ? t('dbgCopied') : t('dbgDownloaded'), 3000);
    }
  }

  async function collectAndCopyDebugReport() {
    if (MM.dbgBusy) return;
    MM.dbgBusy = true;
    showDbgNotice(t('dbgCollecting'), 0);
    try {
      const now = Date.now();
      const cid = getChatId();
      const scroller = getScroller();
      const domTurns = scroller ? Array.from(scroller.querySelectorAll(TURN_SEL)) : [];
      const lastDom = domTurns.length ? domTurns[domTurns.length - 1] : null;
      const lastMd = lastDom?.querySelector(`${MODEL_RESP_SEL} [data-model-response-turn-id]`);
      const lastMdTags = lastMd
        ? [...new Set(Array.from(lastMd.querySelectorAll('[data-testid], [data-test-id]'), (e) => e.dataset.testid || e.dataset.testId))].slice(0, 14)
        : [];

      const tDom = performance.now();
      let domCodeChars = 0;
      for (const el of domTurns) {
        for (const cb of getStandaloneCodeBlocks(el)) {
          domCodeChars += (cb.querySelector('code[data-testid="code-content"], pre code')?.textContent || '').length;
        }
      }
      const domCodeReadMs = +(performance.now() - tDom).toFixed(1);

      const kb = (n) => +(n / 1024).toFixed(1);
      const vaultInfo = await collectVaultDebugSnapshot(cid, kb);
      const testRes = await runUnifiedSelfTests();
      const usageProbe = await probeUsageEndpoint();
      const pill = readModelPill();
      const ltMs = DBG.longTasks.map((x) => Math.round(x.ms));
      const topLt = [...ltMs].sort((a, b) => b - a).slice(0, 5);
      const workRows = Array.from(document.querySelectorAll('[data-test-id="side-nav"] [data-gch-working="1"]'), (r) => {
        const rid = (r.dataset.gchChatId || getNavItemChatId(r) || '?').slice(0, 6);
        return `${rid}:${r.dataset.gchWorkWhy || '?'}`;
      });
      const genFlags = `${GEN.state}${isStopButtonVisible() ? '+stop' : ''}${isRespBusy(getLastModelResponse()) ? '+busy' : ''}`;
      const report = {
        v: PLUGIN_VERSION,
        at: `${location.pathname} (${getLocale()}/${document.body?.classList.contains('dark-theme') ? 'dark' : 'light'} ${window.innerWidth}x${window.innerHeight}@${+(window.devicePixelRatio || 1).toFixed(2)})`,
        tests: { score: testRes.score, failed: testRes.failed, checks: testRes.checks },
        cfg: { lim: CFG.lineLimit, wide: CFG.wideChat, uMode: CFG.usageMode, nav: CFG.navCardMode, lMod: CFG.leftModMode, sort: `${CFG.navSort}:${CFG.navShowAllCached ? 1 : 0}:${CFG.navEdgeGlide ? 1 : 0}`, mm: `${MM.mode}:${MM.maxPan}`, sc: [CFG.scales.left, CFG.scales.chat, CFG.scales.map], lock: CFG.savedModelPref.full || '' },
        dom: {
          hooks: [Boolean(scroller), Boolean(MM.boundNavListEl?.isConnected), Boolean(MM.boundSidenavEl?.isConnected), Boolean(MM.boundInputEl?.isConnected), Boolean(pill.btn)].map(Number).join(''),
          model: [pill.primary, pill.secondary].filter(Boolean).join(' '),
          gen: genFlags,
          turns: domTurns.length,
          olderPh: hasOlderTurnsPlaceholder(scroller),
          codeKB: kb(domCodeChars),
          codeMs: domCodeReadMs,
          uncached: document.querySelectorAll(`${NAV_CONV_SEL}[data-gch-uncached="1"]`).length,
          fileLines: [
            ...Array.from(document.querySelectorAll(FILE_VIEWER_SEL), (v) => {
              const st = v.dataset.gchFileState || 'init';
              const dg = v.dataset.gchFileDiag ? `,d:${v.dataset.gchFileDiag}` : '';
              return `${Number(v.dataset.gchFileLines) || 0}(st:${st},full:${v.dataset.gchFileFull || 0},kb:${v.dataset.gchFileKb || 0}${dg})`;
            }),
            ...Array.from(document.querySelectorAll('[data-gch-canvas-copy="1"]'), () => 'canvas(copy:1)'),
          ],
          cNav: `nat:${document.querySelectorAll(NAV_CONV_SEL).length}+ext:${MM.cachedNavEl ? MM.cachedNavEl.children.length : 0}${MM.lpanVpEl?.dataset.gchLpan === '1' ? ' glide:on' : ''}`,
          bgW: `${GEN.bgWorking.size}/s:${GEN.activeStreams.size}${workRows.length ? ` rows:[${workRows.join(',')}]` : ''}${GEN.bgLastProbe ? ` (${GEN.bgLastProbe})` : ''}${GEN.bgDoneLog.length ? ` done:[${GEN.bgDoneLog.join(',')}]` : ''}${GEN.bgStreamLog.length ? ` net:[${GEN.bgStreamLog.slice(-3).join(',')}]` : ''}${GEN.bgPerfLog.length ? ` perf:[${GEN.bgPerfLog.slice(-3).join(',')}]` : ''}${(() => {
            const sample = document.querySelector('[data-test-id="side-nav"] [data-gch-working="1"]') || document.querySelector(NAV_CONV_SEL);
            if (!sample) return '';
            const fs = inspectNavRowReactState(sample);
            const u = isNavRowUnread(sample) ? 1 : 0;
            return ` row0(u:${u},b:${fs.busy ? 1 : 0},fu:${fs.unread ? 1 : 0}${fs.keys.length ? `,k:${fs.keys.slice(0, 4).join('/')}` : ''})`;
          })()}`,

          imgQ: VAULT.imageQueue.length,
          imgHosts: [...new Set(Array.from(scroller?.querySelectorAll('img') || [], (im) => {
            if (im.getAttribute('aria-hidden') === 'true' || im.closest(MEDIA_EXCLUDE_SEL)) return '';
            try { return new URL(im.currentSrc || im.src, location.href).hostname; } catch { return ''; }
          }).filter(Boolean))].slice(0, 6),
          lastId: lastDom?.id?.slice(0, 12) || null,
          tags: lastMdTags,
        },
        perf: {
          sync: `${DBG.syncCount}x last:${DBG.lastSyncMs} avg:${DBG.syncCount ? +(DBG.totalSyncMs / DBG.syncCount).toFixed(1) : 0} max:${DBG.maxSyncMs}ms`,
          flushMs: DBG.lastFlushMs,
          renMs: DBG.lastRenderMs,
          trashMs: DBG.lastTrashMs,
          bgSkip: DBG.bgTicksSkipped,
          lt: { n: ltMs.length, max: topLt[0] || 0, top: topLt },
        },
        usage: {
          mode: U.mode,
          inPill: Boolean(U.ui?.top?.el.isConnected && U.ui?.bot?.el.isConnected && U.ui?.fx?.isConnected && U.ui?.stack?.isConnected),
          genChars: U.gen?.chars ?? null,
          err: U.error,
          ageS: U.lastFetchAt ? Math.round((now - U.lastFetchAt) / 1000) : null,
          s5h: U.view?.session ? +U.view.session.pct.toFixed(1) : null,
          wk: U.view?.weekly ? +U.view.weekly.pct.toFixed(1) : null,
          probe: usageProbe,
        },
        vault: vaultInfo,
        errors: DBG.errors.map((e) => `${e.where}:${e.msg} (${Math.round((now - e.ts) / 1000)}s)`),
      };

      await deliverDebugReport(report, now, testRes);
    } catch (err) {
      recordDbgErr('collectDebug', err);
      showDbgNotice(t('dbgFailed'), 3000);
    } finally {
      MM.inputObs?.takeRecords?.();
      MM.dbgBusy = false;
    }
  }

  // --- 10. Zero-overhead cold-start bootstrap & always-on stub/error page support ---
  function applyEarlyBodyClasses() {
    if (!document.body) return;
    document.body.classList.toggle('gch-wide', CFG.wideChat);
    document.body.classList.toggle('gch-nav-cards', CFG.navCardMode > 0);
    document.body.classList.toggle('gch-nav-gray', CFG.navCardMode === 2);
    document.body.classList.toggle('gch-left-mod', hasLeftLayoutMods());
    document.body.classList.toggle('gch-usage-on', isUsageBarOn());
    document.body.classList.toggle('gch-hide-disclaimer', !CFG.showDisclaimer);
    document.body.classList.toggle('gch-top-compact', CFG.navTopCompact);
    if (initialDockW > 0 && document.querySelector('main.chat-app')) document.body.classList.add('gch-docked');
    if (hasLeftLayoutMods() && initialLeftW > 0) {
      document.body.classList.add('gch-left-w');
      document.body.classList.toggle('gch-left-narrow', initialLeftW < NARROW_LEFT_THRESHOLD);
    }
  }

  function mountAlwaysOnEdgeTab() {
    if (!document.body) return;
    ensureMinimap();
    if (!MM.minimapEl.classList.contains('gch-visible')) {
      MM.edgeDockEl.classList.add('gch-visible');
    }
  }

  function observeLongTasks() {
    try {
      if (typeof PerformanceObserver !== 'function') return;
      const ltObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration < 50) continue;
          DBG.longTasks.push({ ms: +entry.duration.toFixed(1), ts: Date.now() });
          if (DBG.longTasks.length > 12) DBG.longTasks.shift();
        }
      });
      ltObs.observe({ entryTypes: ['longtask'] });
    } catch {}
  }

  function captureModelPickFallback() {
    setTimeout(() => {
      if (GEN.modelEnforcing) return;
      const pill = readModelPill();
      if (pill.primary && pill.full !== CFG.savedModelPref.full) {
        saveModelPreference(pill, true);
        GEN.modelLockPathTried = location.pathname;
      }
    }, 360);
  }

  function bindGlobalInputs() {
    const unlockAudio = () => { if (CFG.sndStart > 0 || CFG.sndDone > 0) getAudioCtx(); };
    window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { once: true, capture: true, passive: true });
    window.addEventListener('pagehide', flushPendingGenOnPageHide);

    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest?.(MODEL_BTN_SEL)) setModelBtnHover(true);
    }, { capture: true, passive: true });
    document.addEventListener('pointerout', (e) => {
      if (!GEN.modelBtnHovered) return;
      const btn = e.target.closest?.(MODEL_BTN_SEL);
      if (btn && (!e.relatedTarget || !btn.contains(e.relatedTarget))) setModelBtnHover(false);
    }, { capture: true, passive: true });
    document.addEventListener('pointerdown', (e) => {
      GenFlow.handleStopTarget(e.target);
      const navLink = (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) ? e.target.closest?.('[data-test-id="side-nav"] a[href]') : null;
      if (navLink) {
        const curId = getChatId();
        const destId = getChatId(navLink.getAttribute('href') || '');
        if (curId && destId !== curId && !GEN.userStopped && (GenFlow.isActive() || (GEN.lastUserSendChatId === curId && (Date.now() - GEN.lastUserSendAt) < 12_000))) {
          snapshotActiveChatStart(curId);
          markBgWorking(curId, U.gen?.start || GEN.lastUserSendAt || Date.now());
        }
      }
      if (GEN.modelEnforcing) return;
      if (e.target.closest?.(MODEL_BTN_SEL)) {
        GEN.lastModelBtnClickAt = Date.now();
        setModelBtnHover(false);
      }
    }, { capture: true, passive: true });

    window.addEventListener('keydown', (e) => {
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyD') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        collectAndCopyDebugReport();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') GenFlow.handleStopTarget(document.activeElement);
      if (!e.isComposing && e.keyCode !== 229 && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Enter' && e.target?.closest?.('[data-test-id="prompt-input"]')) {
        const ed = e.target.closest('[data-test-id="prompt-input"]');
        const edTxt = (ed?.textContent || '').trim();
        const hasAttach = VAULT.pendingUserFiles.length > 0 || Boolean(ed?.closest('form')?.querySelector('[data-testid="attachment-tile"], [data-test-id="attachment-tile"]'));
        if (ed && (edTxt || hasAttach)) {
          recordChatGenStart(getChatId(), true, edTxt);
          armSendAutoScroll();
          setTimeout(scheduleSync, 220);
          setTimeout(scheduleSync, 750);
        }
      } else if (!e.isComposing && e.keyCode !== 229 && e.key === 'Enter' && e.target?.closest?.(PROMPT_EDIT_SEL)) {
        const editTurn = e.target.closest?.(TURN_SEL);
        if (editTurn) {
          MM.turnMemo.delete(editTurn);
          MM.dirtyEditTurnId = editTurn.id || '';
          MM.dirtyEditTurnUntil = Date.now() + 15_000;
        }
        setTimeout(scheduleSync, 260);
        setTimeout(scheduleSync, 850);
      }
      if (GEN.modelEnforcing) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyM') {
        GEN.lastModelBtnClickAt = Date.now();
      } else if ((e.key === 'Enter' || e.key === ' ') && Date.now() - GEN.lastModelBtnClickAt <= 30_000) {
        const item = document.activeElement?.closest(MENU_ITEM_SEL);
        if (item && !isMenuItemLocked(item)) captureModelPickFallback();
      }
    }, { capture: true });

    document.addEventListener('input', (e) => {
      const pi = e.target?.closest?.('[data-test-id="prompt-input"]');
      if (!pi) return;
      if (isUsageBarOn() && (!U.anchor?.isConnected || !U.anchor.contains(pi) || U.anchor.dataset.gchPillHost !== '1')) ensureUsageBar();
      syncPillTypingState(pi);
      if (isUsageBarOn() && U.hoverEdge) renderUsage();
    }, { capture: true, passive: true });

    document.addEventListener('focusin', (e) => {
      const pi = e.target?.closest?.('[data-test-id="prompt-input"]');
      if (!pi) return;
      syncPillTypingState(pi);
      let needRender = false;
      if (U.hoverEdge) {
        U.hoverEdge = '';
        if (U.anchor) delete U.anchor.dataset.gchHov;
        needRender = true;
      }
      if (U.mode === 'done') {
        clearTimeout(U.doneTimer); U.doneTimer = 0;
        U.mode = 'idle';
        U.gen = null;
        needRender = true;
      }
      if (needRender && isUsageBarOn() && U.ui) renderUsage();
    }, { capture: true, passive: true });

    window.addEventListener('blur', () => {
      if (U.hoverEdge) {
        U.hoverEdge = '';
        if (U.anchor) delete U.anchor.dataset.gchHov;
        renderUsage();
      }
    }, { passive: true });

    document.addEventListener('change', (e) => {
      const inp = e.target;
      if (inp && inp.tagName === 'INPUT' && inp.type === 'file' && inp.id !== 'gch-zip-imp' && inp !== HIST.zipInputEl && inp.files?.length) {
        stagePendingUserFiles(inp.files);
      }
    }, { capture: true, passive: true });

    document.addEventListener('drop', (e) => {
      if (e.dataTransfer?.files?.length && shouldStageUserFileEvent('drop', e.target)) {
        stagePendingUserFiles(e.dataTransfer.files);
      }
    }, { capture: true, passive: true });

    document.addEventListener('paste', (e) => {
      if (e.clipboardData?.files?.length && shouldStageUserFileEvent('paste', e.target)) {
        stagePendingUserFiles(e.clipboardData.files);
      }
    }, { capture: true, passive: true });

    document.addEventListener('click', (e) => {
      GenFlow.handleStopTarget(e.target);
      if (e.target.closest?.(STUDIO_BTN_SEL)) {
        const cidNow = getChatId();
        if (cidNow) {
          setTimeout(() => { if (getChatId() === cidNow) harvestStudioSidebarFiles(cidNow); }, 350);
          setTimeout(() => { if (getChatId() === cidNow) harvestStudioSidebarFiles(cidNow); }, 1000);
          setTimeout(() => { if (getChatId() === cidNow) harvestStudioSidebarFiles(cidNow); }, 2200);
        }
      }
      const closeViewer = e.target.closest?.(FILE_CLOSE_BTN_SEL)?.closest?.(FILE_VIEWER_SEL);
      if (closeViewer) { VAULT.fileUserClosed.add(getFileChipToggleKey(closeViewer)); capSet(VAULT.fileUserClosed, 200); }
      const manualChip = e.isTrusted ? e.target.closest?.(FILE_OPEN_BTN_SEL)?.closest?.(FILE_CHIP_SEL) : null;
      if (manualChip) {
        VAULT.fileUserClosed.delete(getFileChipToggleKey(manualChip));
        VAULT.fileUserClosed.delete(getFileChipToggleKey(manualChip, true));
      }
      if (e.target.closest?.(`${FILE_CHIP_SEL}, ${FILE_VIEWER_SEL}`)) {
        setTimeout(() => processFileViewers(document, false), 150);
        setTimeout(() => processFileViewers(document, false), 550);
        setTimeout(() => processFileViewers(document, false), 1200);
      }
      const formBtn = e.target.closest?.('[data-chat-composer-dock] form button');
      if (formBtn && !GenFlow.isActive() && !isStopButtonEl(formBtn) && formBtn.getAttribute('aria-disabled') !== 'true' && !formBtn.matches(MODEL_BTN_SEL)) {
        const icTxt = Array.from(formBtn.querySelectorAll('span'), (s) => (s.textContent || '').trim()).join(' ');
        const aria = formBtn.getAttribute('aria-label') || '';
        if (formBtn.type === 'submit' || /send|arrow_upward|отправить/i.test(`${icTxt} ${aria}`)) {
          recordChatGenStart(getChatId(), true);
          armSendAutoScroll();
          setTimeout(scheduleSync, 220);
          setTimeout(scheduleSync, 750);
        }
      } else {
        const editBtn = e.target.closest?.(`${USER_QUERY_SEL} button`);
        if (editBtn && editBtn.closest(USER_QUERY_SEL)?.querySelector(PROMPT_EDIT_SEL) && editBtn.getAttribute('aria-disabled') !== 'true') {
          const editTurn = editBtn.closest(TURN_SEL);
          if (editTurn) {
            MM.turnMemo.delete(editTurn);
            MM.dirtyEditTurnId = editTurn.id || '';
            MM.dirtyEditTurnUntil = Date.now() + 15_000;
          }
          setTimeout(scheduleSync, 260);
          setTimeout(scheduleSync, 850);
          if (/update|обновить|сохранить|save|send|отправить/i.test(editBtn.textContent || editBtn.getAttribute('aria-label') || '')) {
            recordChatGenStart(getChatId(), true);
            armSendAutoScroll();
          }
        }
      }
      if (GEN.modelEnforcing || Date.now() - GEN.lastModelBtnClickAt > 30_000) return;
      const item = e.target.closest?.(MENU_ITEM_SEL);
      if (!item || isMenuItemLocked(item)) return;
      captureModelPickFallback();
    }, { capture: true, passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { flushVaultNow(); return; }
      checkGenerationState();
      scheduleSync();
      if (isUsageBarOn()) {
        ensureUsageBar();
        refreshUsage(false);
      }
    }, { passive: true });

    window.addEventListener('resize', () => {
      closeTrashMenu();
      hideTip(true);
      applyDockLayout();
      applyLeftSidebarLayout(true);
      syncUsageWidth();
      updateMinimapLayout();
      updateLeftPanLayout(false);
      if (!HIST.mode) scheduleScrollIndicator();
      if (GenFlow.isActive()) liftAnswerNow(true);
    }, { passive: true });
    window.addEventListener('popstate', scheduleSync);
  }

  function pollActivePageHealth() {
    if (document.hidden) {
      const pendingSend = Boolean(GEN.lastUserSendAt && (Date.now() - GEN.lastUserSendAt) < 15_000);
      if (GenFlow.isActive() || pendingSend) checkGenerationState();
      if (GEN.bgWorking.size) {
        syncWorkingNavRows();
        probeBackgroundWorkingChats();
      }
      if (!GenFlow.isActive() && !GEN.bgWorking.size && !pendingSend) DBG.bgTicksSkipped++;
      return;
    }
    if (location.pathname !== MM.currentPath) { scheduleSync(); return; }
    if (GenFlow.isActive() || GEN.bgWorking.size || document.querySelector('[data-gch-working="1"]')) syncWorkingNavRows();
    if (GEN.bgWorking.size) probeBackgroundWorkingChats();
    if (isUsageBarOn()) {
      if (!U.ui?.top?.el.isConnected || !U.ui?.bot?.el.isConnected || !U.anchor?.isConnected) ensureUsageBar();
      else if (U.user && U.user.usagePath !== getCurrentUser().usagePath) refreshUsage(true);
    }
    if (GenFlow.isActive()) {
      const scBusy = getScroller();
      const tsBusy = scBusy ? scBusy.querySelectorAll(TURN_SEL) : null;
      const lastBusy = tsBusy?.length ? tsBusy[tsBusy.length - 1] : null;
      if (lastBusy && !lastBusy.querySelector(PROMPT_EDIT_SEL)) {
        const qBusy = extractPromptFull(lastBusy);
        const uBusy = extractUserMediaCount(lastBusy);
        const sigBusy = `${lastBusy.id}:${fnv64Str(normText(qBusy || (uBusy.i ? t('imgWord') : uBusy.v ? t('vidWord') : t('prompt'))))}:${uBusy.i}:${uBusy.v}`;
        if (sigBusy !== GEN.lastLivePromptSig) scheduleSync();
      }
      return;
    }
    const scroller = getScroller();
    const domTurns = scroller ? scroller.querySelectorAll(TURN_SEL).length : 0;
    const navList = document.querySelector(NAV_CONV_SEL)?.parentElement || null;
    const inputRoot = document.querySelector(INPUT_ROOT_SEL);
    const modelBtn = document.querySelector(MODEL_BTN_SEL);
    if (Array.from(document.querySelectorAll(FILE_VIEWER_SEL)).some((v) => (
      v.dataset.gchFileSpoiler !== '1'
      || (v.dataset.gchFileState === 'ready' && (!v.querySelector('[data-gch-file-body="1"]') || ((Number(v.dataset.gchFileLines) || 0) > CFG.lineLimit && !v.querySelector('.gch-toggle-btn'))))
    ))) processFileViewers(document, false);
    else processCanvasDocViewers(document);
    if (scroller?.querySelector(`${FILE_CHIP_SEL}:not([data-gch-auto-open="1"])`)) autoOpenFileChips(scroller);
    const pendingMeta = Boolean(GEN.lastMeta && GEN.lastMeta.chatId === getChatId() && (Date.now() - GEN.lastMeta.at) < 120_000);
    if (pendingMeta || scroller !== MM.boundScrollerEl || domTurns !== MM.lastDomTurnCount || navList !== MM.boundNavListEl || inputRoot !== MM.boundInputEl || modelBtn !== GEN.boundModelBtnEl) {
      scheduleSync();
    }
  }

  function startHealthPolls() {
    setInterval(pollActivePageHealth, 1000);
    setInterval(() => {
      if (isUsageBarOn() && !document.hidden && !GenFlow.isActive()) refreshUsage(false);
    }, USAGE_CFG.pollMs);
    setInterval(() => {
      if (isUsageBarOn() && !document.hidden && U.ui?.top?.el.isConnected) {
        renderUsage();
        checkUsageResetStale();
      }
    }, 15_000);
  }

  function waitInitialReady() {
    let tries = 0;
    const probe = () => {
      const hasTurns = Boolean(getScroller()?.querySelector(TURN_SEL));
      const hasNav = Boolean(document.querySelector(NAV_CONV_SEL));
      const hasInput = Boolean(document.querySelector(INPUT_ROOT_SEL));
      if (hasTurns || hasNav || hasInput || ++tries >= 10) {
        syncPage(false);
        if (isModelLockOn() && CFG.savedModelPref.primary) scheduleModelEnforce(500);
      } else {
        setTimeout(probe, 400);
      }
    };
    probe();
  }

  function boot() {
    if (MM.booted) return;
    MM.booted = true;
    loadGenStarts();
    const walMeta = readGenWal();
    if (walMeta) GEN.lastMeta = walMeta;
    applyEarlyBodyClasses();
    mountAlwaysOnEdgeTab();

    openVaultDb().then(() => {
      const cid = getChatId();
      if (cid) loadChatFromVault(cid).then(() => scheduleSync());
      syncNavCards(cid || '', MM.itemsById.size, true);
      if (HIST.mode) renderHistorySidebar();
    }).catch(() => {});

    installBgStreamMonitor();
    observeLongTasks();
    bindGlobalInputs();
    startHealthPolls();
    waitInitialReady();
  }
  installBgStreamMonitor();

  const onDomReady = () => {
    applyEarlyBodyClasses();
    setTimeout(() => {
      mountAlwaysOnEdgeTab();
      boot();
    }, 250);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
  } else {
    onDomReady();
  }
})();
