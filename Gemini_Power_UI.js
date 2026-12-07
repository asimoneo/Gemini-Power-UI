// ==UserScript==
// @name         Gemini Power UI: Adaptive Minimap, Code Spoilers, Usage Bar & Model Lock
// @name:ru      Gemini Power UI: Адаптивная миникарта, спойлеры кода, лимиты и фиксация модели
// @namespace    https://github.com/asimoneo/gemini-power-ui
// @version      1.4.0
// @description  Unified IndexedDB vault (full chats, code & WebP images), embedded offline History Mode, missing/edited turn tracking, zero-dependency ZIP backup/import, adaptive minimap, code & prompt spoilers, default model lock, 5h/weekly usage bar, and left-sidebar makeover.
// @description:ru Единая база IndexedDB (полные чаты, код и WebP-картинки), встроенный режим Истории, трекинг удалённых/изменённых сообщений, ZIP бэкап/импорт без библиотек, адаптивная миникарта, спойлеры кода и запросов, фиксация модели, полоска лимитов 5ч/неделя и ресайз левой панели.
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
// @connect      googleusercontent.com
// @connect      gstatic.com
// ==/UserScript==
/*
 * ============================================================================
 * SECURITY & PERMISSIONS AUDIT / АУДИТ РАЗРЕШЕНИЙ И БЕЗОПАСНОСТИ (v1.4.0)
 * ============================================================================
 * [EN] GM_xmlhttpRequest (@connect googleusercontent.com, gstatic.com):
 *   - Purpose: Used exclusively to download images from the user's own Gemini
 *     chats (lh3.googleusercontent.com, *.gstatic.com) bypassing <canvas> CORS
 *     tainting so images can be compressed to WebP, cached locally in IndexedDB,
 *     and packaged into images/ inside .zip backups.
 *   - Guarantee: Zero external servers, zero telemetry, zero outbound data
 *     transmission. GM_xmlhttpRequest is NEVER called outside gmFetchImageBlob().
 *   - Exact line references in the assembled v1.4.0 file:
 *       * Declaration: function gmFetchImageBlob(url) -> Line 51
 *       * Sole call site: inside fetchImageRawBlob(url) -> Line 69
 *
 * [RU] GM_xmlhttpRequest (@connect googleusercontent.com, gstatic.com):
 *   - Назначение: Используется исключительно для загрузки изображений из ваших
 *     собственных чатов Gemini (lh3.googleusercontent.com, *.gstatic.com) в обход
 *     CORS-ограничений <canvas>, чтобы сжать их в WebP, сохранить локально в
 *     IndexedDB и упаковать в images/ внутри .zip бэкапов.
 *   - Гарантия: Никаких сторонних серверов, телеметрии и отправки данных наружу.
 *     GM_xmlhttpRequest НЕ вызывается нигде за пределами gmFetchImageBlob().
 *   - Точные номера строк в собранном файле v1.4.0:
 *       * Объявление: function gmFetchImageBlob(url) -> Строка 51
 *       * Единственный вызов: внутри fetchImageRawBlob(url) -> Строка 69
 * ============================================================================
 */

(() => {
  'use strict';
  function gmFetchImageBlob(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest unavailable'));
        return;
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        onload: (res) => (res.status >= 200 && res.status < 300 && res.response ? resolve(res.response) : reject(new Error(`HTTP ${res.status}`))),
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Timeout')),
        timeout: 15000,
      });
    });
  }
  async function fetchImageRawBlob(url) {
    if (/^https:\/\/([^/]+\.)?(googleusercontent|gstatic)\.com\//i.test(url)) return gmFetchImageBlob(url);
    if (/^(blob:|data:)/i.test(url)) {
      const res = await fetch(url);
      return res.blob();
    }
    throw new Error('Disallowed image origin');
  }

  const PLUGIN_VERSION = '1.4.0';
  const DB_NAME = 'gch_vault_v1';
  const DB_VERSION = 1;
  const MAX_CHAT_MEM = 8;
  const LEGACY_CACHE_KEY = 'gch_minimap_cache_v1';
  const LEGACY_INDEX_KEY = 'gch_mm_index_v2';
  const LEGACY_CHAT_PREFIX = 'gch_mm_chat_';
  const GEN_WAL_KEY = 'gch_pending_gen_v1';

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
  const ICON_IMG = 'M3 5H21V19H3Z M4 16L9 11L13 15L16 12L20 16';
  const ICON_VID = 'M7 5L19 12L7 19Z';
  const ICON_FILE = 'M14 3H7A2 2 0 0 0 5 5V19A2 2 0 0 0 7 21H17A2 2 0 0 0 19 19V8Z M14 3V8H19';
  const ICON_GEMINI = 'M12 1.5C12.8 7.6 16.4 11.2 22.5 12C16.4 12.8 12.8 16.4 12 22.5C11.2 16.4 7.6 12.8 1.5 12C7.6 11.2 11.2 7.6 12 1.5Z';
  const ICON_TEXT = 'M5 6H19M12 6V19M9 19H15';
  const ICON_SIDEBAR = 'M3 5H21V19H3Z M14 5V19 M16.8 9H18.8 M16.8 12H18.8 M16.8 15H18.8';
  const ICON_HISTORY = 'M3.5 12A8.5 8.5 0 1 0 6 6L3.5 8.5 M3.5 4.5V8.5H7.5 M12 7.5V12L15 13.8';
  const ICON_GEO = 'M12 21S6 14.6 6 10A6 6 0 0 1 18 10C18 14.6 12 21 12 21Z M12 12A2 2 0 1 0 12 8A2 2 0 0 0 12 12Z';
  const ICON_HIDE_BOX = 'M6.5 4.5H17.5A3 3 0 0 1 20.5 7.5V16.5A3 3 0 0 1 17.5 19.5H6.5A3 3 0 0 1 3.5 16.5V7.5A3 3 0 0 1 6.5 4.5Z';
  const ICON_HIDE_BAR = 'M16.2 8.2V15.8';
  const ICON_HIDE_TRI = 'M9.2 9.2L13.6 12L9.2 14.8Z';
  const ICON_COPY = 'M9 9H19V19H9Z M5 15H4A1 1 0 0 1 3 14V4A1 1 0 0 1 4 3H14A1 1 0 0 1 15 4V5';
  const ICON_CHECK = 'M5 13L9.5 17.5L19 7.5';
  const ICON_RESET = 'M20.5 12A8.5 8.5 0 1 1 18 6L20.5 8.5 M20.5 4V8.5H16';
  const ICON_HOURGLASS = 'M6.5 3.5H17.5M6.5 20.5H17.5M7.5 3.5V6.5C7.5 8.8 10.2 10.6 12 12C10.2 13.4 7.5 15.2 7.5 17.5V20.5M16.5 3.5V6.5C16.5 8.8 13.8 10.6 12 12C13.8 13.4 16.5 15.2 16.5 17.5V20.5';
  const ICON_CLOCK = 'M12 3.5A8.5 8.5 0 1 0 12 20.5A8.5 8.5 0 1 0 12 3.5Z M12 7.5V12L15 13.8';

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
  const SKIP_UNCLAMP_TAGS = new Set(['TABLE', 'IMG', 'SVG', 'BUTTON', 'A', 'SPAN', 'CODE']);
  const VIDEO_FILE_RE = /\.(mp4|mov|webm|mkv|avi|m4v)(\b|$)/i;
  const ANSWER_NOW_RE = /(ответить сразу|answer now|skip thinking|відповісти зараз|sofort antworten|responder ahora|立即回答|今すぐ回答)/i;
  const NOTEBOOKS_TITLE_RE = /^(блокноты|нотатки|notebooks|projects|проекты|notizbücher|cuadernos|笔记本)$/i;
  const REASONING_MENU_RE = /(уровень рассужд|reasoning|thinking level|рівень міркув|denkstufe|razonamiento|推理)/i;
  const MODEL_BTN_SEL = 'button.input-area-switch, [data-test-id="bard-mode-menu-button"], bard-mode-switcher button';
  const TURN_SEL = '.conversation-container[id]';
  const PROMPT_EDIT_SEL = 'user-query textarea, user-query [contenteditable="true"]';
  const MENU_ITEM_SEL = '.cdk-overlay-container [role="menuitem"], .cdk-overlay-container [role="menuitemradio"], .cdk-overlay-container .mat-mdc-menu-item';
  const FILE_PREVIEW_PENDING_SEL = 'generated-file-senna-preview:not([data-gch-copy="1"]), generated-file-senna-preview[data-gch-lines-pending="1"]';
  const INPUT_ROOT_SEL = '.input-buttons-wrapper-bottom, .send-button-container, .trailing-actions-wrapper';
  const NAV_CONV_SEL = 'bard-sidenav gem-nav-list-item[data-test-id="conversation"]';
  const INPUT_AREA_SEL = 'input-area-v2, .input-area-container, .send-button-container';
  const INPUT_STOP_SEL = [
    '.send-button.stop',
    'button.stop',
    '[data-test-id="stop-button"]',
    'mat-icon[fonticon="stop"]',
    'mat-icon[data-mat-icon-name="stop"]',
    'button[aria-label*="Stop" i]',
    'button[aria-label*="Остановить" i]',
  ].join(',');
  const VIDEO_NODE_SEL = [
    'video',
    'iframe[src*="youtube"]',
    'iframe[src*="youtu.be"]',
    'iframe[src*="vimeo"]',
    'youtube-block',
    'youtube-card',
    '[data-test-id*="youtube"]',
    '[data-test-id*="video"]',
  ].join(',');
  const MEDIA_EXCLUDE_SEL = [
    'message-actions',
    'sources-list',
    'link-block',
    'response-container-header',
    'freemium-rag-disclaimer',
    'model-response-disclaimers',
    'sensitive-memories-banner',
    'generated-file',
    'mat-icon',
    'gem-icon',
    '.luminous-actions-container',
    '.sparkle-image',
    '.mavatar-image',
  ].join(',');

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
      tipResize: 'Drag to resize (double-click to reset)',
      tipLeftSz: 'Left Gemini bar size (click to reset)', tipChatSz: 'Chat text size (click to reset)',
      tipMapSz: 'Right minimap size (click to reset)', tipTopExp: 'Expand top menu (2 per row)',
      tipTopCol: 'Collapse top menu into 1 icon row', tipNbExp: 'Expand Notebooks',
      tipNbCol: 'Collapse Notebooks', tipHist: 'Gemini Apps Activity', tipLoc: 'Location',
      tipLocAct: 'Click to update location', codeTop: 'Return to start of code block',
      codeExp: 'Expand code', codeCol: 'Collapse code',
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
      zipExported: (c, i) => `✓ Exported: ${c} chats, ${i} images`,
      zipImporting: '⏳ Importing backup…',
      zipImported: (c, i) => `✓ Imported: +${c} chats, +${i} images`,
      zipInvalid: '✕ Invalid backup file',
      untitledChat: 'Untitled chat',
      dbgCollecting: '⏳ Collecting debug report…',
      dbgCopied: '✓ Debug report copied (Alt+Shift+D)',
      dbgDownloaded: '✓ Debug report downloaded (Alt+Shift+D)',
      dbgFailed: '✕ Debug capture failed',
      copyFile: 'Copy',
      copyFileTip: 'Copy full file contents',
      fileCopied: 'Copied',
      toastFileCopied: '✓ File copied',
      toastFileCopiedTrunc: '✓ Copied (preview truncated by Gemini)',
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
      tipResize: 'Потяните для изменения ширины (2× клик — сброс)',
      tipLeftSz: 'Левая панель Gemini (клик — сброс)', tipChatSz: 'Текст чата (клик — сброс)',
      tipMapSz: 'Правый сайдбар-миникарта (клик — сброс)', tipTopExp: 'Развернуть верхнее меню (2 в ряд)',
      tipTopCol: 'Свернуть верхнее меню в 1 строку иконок', tipNbExp: 'Развернуть Блокноты',
      tipNbCol: 'Свернуть Блокноты', tipHist: 'История действий в Gemini', tipLoc: 'Местоположение',
      tipLocAct: 'Клик — обновить геолокацию', codeTop: 'К началу блока кода',
      codeExp: 'Развернуть код', codeCol: 'Свернуть код',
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
      zipExported: (c, i) => `✓ Экспорт: ${c} чатов, ${i} изобр.`,
      zipImporting: '⏳ Импорт бэкапа…',
      zipImported: (c, i) => `✓ Импорт: +${c} чатов, +${i} изобр.`,
      zipInvalid: '✕ Некорректный файл бэкапа',
      untitledChat: 'Чат без названия',
      dbgCollecting: '⏳ Сбор отчёта отладки…',
      dbgCopied: '✓ Отчёт отладки скопирован (Alt+Shift+D)',
      dbgDownloaded: '✓ Отчёт отладки скачан (Alt+Shift+D)',
      dbgFailed: '✕ Ошибка сбора отладки',
      copyFile: 'Копировать',
      copyFileTip: 'Скопировать содержимое файла',
      fileCopied: 'Скопировано',
      toastFileCopied: '✓ Файл скопирован',
      toastFileCopiedTrunc: '✓ Скопировано (превью обрезано Gemini)',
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
    lineLimit: Math.max(1, Number(GM_getValue('lineLimit', 10)) || 10),
    savedWidth: Math.max(0, Number(GM_getValue('mapWidth', 0)) || 0),
    savedLeftWidth: Math.max(0, Number(GM_getValue('leftWidth', 0)) || 0),
    navTopCompact: Boolean(GM_getValue('navTopCompact', false)),
    navNbCompact: Boolean(GM_getValue('navNbCompact', false)),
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
  };

  const GEN = {
    state: 'init',
    endedAt: 0,
    lastMeta: null,
    userStopped: false,
    lastLivePromptSig: '',
    suppressSoundUntil: 0,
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
    chatMatches: null,
  };

  const MM = {
    booted: false,
    currentPath: location.pathname,
    dbgBusy: false,
    measuredLineHeight: 0,
    measuredPrePadTop: 12,
    measuredQueryLH: 0,
    topRightDone: false,
    jumpAnimCancel: null,
    isScrubbing: false,
    suppressClickUntil: 0,
    batchIndexJob: null,
    lastNavSig: '',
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
    inputObs: null,
    turnIO: null,
    boundScrollerEl: null,
    boundNavListEl: null,
    boundSidenavEl: null,
    boundInputEl: null,
    boundTurnHostEl: null,
    lastDomTurnCount: 0,
    minimapEl: null,
    reopenBtn: null,
    topSpoilerBtn: null,
    nbSpoilerBtn: null,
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
    body.gch-docked [data-gch-tr-shift="1"] { transform: translateX(calc(-1 * var(--gch-dock-w))) !important; }
    body.gch-silent-menu .cdk-overlay-pane:has([role="menu"], .mat-mdc-menu-panel), body.gch-silent-menu .cdk-overlay-backdrop { opacity: 0 !important; transition: none !important; }
    .gch-model-tip-note { display: block; margin-top: 4px; padding-top: 4px; border-top: 1px solid color-mix(in srgb, currentColor 22%, transparent); font-size: 0.9em; font-weight: 500; opacity: 0.88; white-space: normal; }
    body:not(.gch-left-mod) #gch-left-resizer, body:not(.gch-left-mod) #gch-top-spoiler-btn, body:not(.gch-left-mod) #gch-nb-spoiler-btn, body:not(.gch-left-mod) #gch-nav-history-btn, body:not(.gch-left-mod) #gch-nav-geo-btn, bard-sidenav.collapsed #gch-left-resizer, bard-sidenav.collapsed #gch-top-spoiler-btn, bard-sidenav.collapsed #gch-nb-spoiler-btn, bard-sidenav.collapsed #gch-nav-history-btn, bard-sidenav.collapsed #gch-nav-geo-btn { display: none !important; }
    body.gch-left-mod.gch-left-w bard-sidenav-container { --bard-sidenav-open-width: var(--gch-left-w) !important; }
    body.gch-left-mod.gch-left-w bard-sidenav:not(.collapsed), body.gch-left-mod.gch-left-w bard-sidenav:not(.collapsed) side-navigation-content, body.gch-left-mod.gch-left-w bard-sidenav:not(.collapsed) .sidenav-with-history-container { width: var(--gch-left-w) !important; min-width: var(--gch-left-w) !important; max-width: var(--gch-left-w) !important; }
    body.gch-left-resizing bard-sidenav, body.gch-left-resizing bard-sidenav * { transition: none !important; user-select: none !important; }
    #gch-left-resizer { position: absolute; top: 0; right: 0; bottom: 0; width: 6px; cursor: ew-resize; z-index: 30; }
    #gch-left-resizer::after { content: ""; position: absolute; right: 1px; top: 0; bottom: 0; width: 2px; background: transparent; transition: background-color 0.15s; }
    #gch-left-resizer:hover::after, body.gch-left-resizing #gch-left-resizer::after { background: var(--gch-active); }
    .gch-native-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--gch-muted); cursor: pointer; flex-shrink: 0; transition: background-color 0.15s, color 0.15s; }
    .gch-native-icon-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); }
    .gch-native-icon-btn:active { transform: scale(0.94); }
    body.gch-left-mod.gch-hist-moved bard-sidenav:not(.collapsed) gem-nav-list-item[data-test-id="desktop-bard-activity-control"] { display: none !important; }
    body.gch-left-mod.gch-geo-moved bard-sidenav:not(.collapsed) location-footer { display: none !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) .mavatar-footer-right { display: inline-flex !important; align-items: center !important; gap: 2px !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) .top-action-list, body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-hdr="1"] { position: relative !important; overflow: visible !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) .top-action-list gem-nav-list-item[data-test-id="new-chat-button"] :is(a, button) { padding-right: 36px !important; }
    .gch-left-spoiler-btn { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); z-index: 8; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--gch-muted); cursor: pointer; transition: background-color 0.15s, color 0.15s; }
    .gch-left-spoiler-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); }
    body.gch-left-mod.gch-top-compact #gch-top-spoiler-btn, body.gch-left-mod.gch-nb-compact #gch-nb-spoiler-btn { color: var(--gch-active); background: var(--gch-code-bg); }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 3px !important; padding: 2px 8px 4px !important; }
    body.gch-left-mod.gch-left-narrow bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded { grid-template-columns: minmax(0, 1fr) !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded > :is(gem-nav-list-item, div) { min-width: 0 !important; width: 100% !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded :is(a, button).mat-mdc-list-item { padding: 0 8px !important; min-height: 36px !important; height: 36px !important; border-radius: 10px !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .leading-icon-container { margin-right: 7px !important; margin-inline-end: 7px !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .trailing-content, body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .hovered-trailing-content { display: none !important; }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded { display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important; align-items: center !important; justify-content: space-between !important; gap: 4px !important; padding: 2px 10px 4px !important; }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded > :is(gem-nav-list-item, div) { flex: 1 1 0 !important; width: auto !important; min-width: 0 !important; }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded :is(a, button).mat-mdc-list-item { justify-content: center !important; padding: 0 !important; min-height: 34px !important; height: 34px !important; border-radius: 10px !important; }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .mdc-list-item__content { display: none !important; }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .leading-icon-container { margin: 0 !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-hdr="1"] { padding-right: 36px !important; cursor: pointer; }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 3px !important; padding: 2px 8px 4px !important; }
    body.gch-left-mod.gch-left-narrow bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] { grid-template-columns: minmax(0, 1fr) !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] > :is(gem-nav-list-item, div, a, button) { min-width: 0 !important; width: 100% !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] :is(a, button).mat-mdc-list-item { padding: 0 8px !important; min-height: 34px !important; height: 34px !important; border-radius: 10px !important; }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] .leading-icon-container { margin-right: 7px !important; margin-inline-end: 7px !important; }
    body.gch-left-mod.gch-nb-compact bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-body="1"] { display: none !important; }
    body.gch-docked infinite-scroller[data-test-id="chat-history-container"] { scrollbar-width: none !important; }
    body.gch-docked infinite-scroller[data-test-id="chat-history-container"]::-webkit-scrollbar { display: none !important; width: 0 !important; }
    body.gch-hide-disclaimer hallucination-disclaimer, body.gch-hide-disclaimer .hallucination-disclaimer { display: none !important; }
    body.gch-hide-disclaimer input-container { padding-bottom: 28px !important; }
    body.gch-nav-tip-on .cdk-overlay-container mat-tooltip-component, body.gch-nav-tip-on .cdk-overlay-container .mdc-tooltip, body.gch-nav-tip-on .cdk-overlay-container .mat-mdc-tooltip-panel { display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }
    bard-sidenav gem-nav-list-item[data-gch-tier="1"] { --gch-t-fg: #5f6368; --gch-t-bg: rgba(95, 99, 104, 0.08); --gch-t-stripe: rgba(95, 99, 104, 0.16); --gch-t-bd: rgba(95, 99, 104, 0.18); }
    bard-sidenav gem-nav-list-item[data-gch-tier="2"] { --gch-t-fg: #1a73e8; --gch-t-bg: rgba(26, 115, 232, 0.09); --gch-t-stripe: rgba(26, 115, 232, 0.17); --gch-t-bd: rgba(26, 115, 232, 0.22); }
    bard-sidenav gem-nav-list-item[data-gch-tier="3"] { --gch-t-fg: #188038; --gch-t-bg: rgba(24, 128, 56, 0.09); --gch-t-stripe: rgba(24, 128, 56, 0.17); --gch-t-bd: rgba(24, 128, 56, 0.22); }
    bard-sidenav gem-nav-list-item[data-gch-tier="4"] { --gch-t-fg: #c26401; --gch-t-bg: rgba(227, 116, 0, 0.1); --gch-t-stripe: rgba(227, 116, 0, 0.18); --gch-t-bd: rgba(227, 116, 0, 0.24); }
    bard-sidenav gem-nav-list-item[data-gch-tier="5"] { --gch-t-fg: #c5221f; --gch-t-bg: rgba(217, 48, 37, 0.1); --gch-t-stripe: rgba(217, 48, 37, 0.19); --gch-t-bd: rgba(217, 48, 37, 0.25); }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="1"] { --gch-t-fg: #9aa0a6; --gch-t-bg: rgba(154, 160, 166, 0.08); --gch-t-stripe: rgba(154, 160, 166, 0.16); --gch-t-bd: rgba(154, 160, 166, 0.18); }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="2"] { --gch-t-fg: #8ab4f8; --gch-t-bg: rgba(138, 180, 248, 0.1); --gch-t-stripe: rgba(138, 180, 248, 0.18); --gch-t-bd: rgba(138, 180, 248, 0.22); }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="3"] { --gch-t-fg: #81c995; --gch-t-bg: rgba(129, 201, 149, 0.1); --gch-t-stripe: rgba(129, 201, 149, 0.18); --gch-t-bd: rgba(129, 201, 149, 0.22); }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="4"] { --gch-t-fg: #fdd663; --gch-t-bg: rgba(253, 214, 99, 0.1); --gch-t-stripe: rgba(253, 214, 99, 0.18); --gch-t-bd: rgba(253, 214, 99, 0.24); }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="5"] { --gch-t-fg: #f28b82; --gch-t-bg: rgba(242, 139, 130, 0.11); --gch-t-stripe: rgba(242, 139, 130, 0.2); --gch-t-bd: rgba(242, 139, 130, 0.26); }
    body.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="1"] { --gch-t-fg: #70757a; --gch-bw-fill: rgba(0, 0, 0, 0.045); }
    body.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="2"] { --gch-t-fg: #5f6368; --gch-bw-fill: rgba(0, 0, 0, 0.065); }
    body.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="3"] { --gch-t-fg: #3c4043; --gch-bw-fill: rgba(0, 0, 0, 0.09); }
    body.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="4"] { --gch-t-fg: #202124; --gch-bw-fill: rgba(0, 0, 0, 0.12); }
    body.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="5"] { --gch-t-fg: #000000; --gch-bw-fill: rgba(0, 0, 0, 0.155); }
    body.dark-theme.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="1"] { --gch-t-fg: #8e918f; --gch-bw-fill: rgba(255, 255, 255, 0.045); }
    body.dark-theme.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="2"] { --gch-t-fg: #adb1b6; --gch-bw-fill: rgba(255, 255, 255, 0.07); }
    body.dark-theme.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="3"] { --gch-t-fg: #c8ccd1; --gch-bw-fill: rgba(255, 255, 255, 0.1); }
    body.dark-theme.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="4"] { --gch-t-fg: #e8eaed; --gch-bw-fill: rgba(255, 255, 255, 0.13); }
    body.dark-theme.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="5"] { --gch-t-fg: #ffffff; --gch-bw-fill: rgba(255, 255, 255, 0.165); }
    body.gch-nav-cards.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="4"] .title-text { font-weight: 500 !important; }
    body.gch-nav-cards.gch-nav-gray bard-sidenav gem-nav-list-item[data-gch-tier="5"] .title-text { font-weight: 600 !important; }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] { display: block !important; margin: 0 0 2px 0 !important; }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item { border-radius: 7px !important; border: 1px solid transparent !important; background-color: var(--gch-a-bg) !important; min-height: 28px !important; height: auto !important; padding: 4px 8px !important; overflow: hidden !important; box-sizing: border-box !important; transition: border-color 0.12s, background-color 0.12s !important; }
    body.gch-nav-cards:not(.gch-nav-gray) bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"][data-gch-tier] > :is(a, button).mat-mdc-list-item { background-color: var(--gch-t-bg) !important; background-image: repeating-linear-gradient(90deg, var(--gch-t-stripe) 0 2px, transparent 2px 6px) !important; background-size: min(calc(100% - 8px), calc(var(--gch-cnt, 0) * 6px)) 100% !important; background-position: 4px 0 !important; background-repeat: no-repeat !important; border-color: var(--gch-t-bd) !important; }
    body.gch-nav-cards.gch-nav-gray bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item { background-color: transparent !important; border-color: transparent !important; }
    body.gch-nav-cards.gch-nav-gray bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"][data-gch-tier] > :is(a, button).mat-mdc-list-item { background-image: linear-gradient(90deg, var(--gch-bw-fill) 0%, var(--gch-bw-fill) calc(100% - 10px), transparent 100%) !important; background-size: var(--gch-bw-pct, 0%) 100% !important; background-position: left top !important; background-repeat: no-repeat !important; }
    body.gch-nav-cards.gch-nav-gray bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item:hover { background-color: var(--gch-a-bg) !important; border-color: var(--gch-border) !important; }
    body.gch-nav-cards:not(.gch-nav-gray) bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item:hover { border-color: var(--gch-t-fg, var(--gch-border)) !important; }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item:is(.selected, .mdc-list-item--activated, [aria-current="page"]), body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"].selected > :is(a, button).mat-mdc-list-item { border-color: var(--gch-t-fg, var(--gch-active)) !important; box-shadow: inset 2.5px 0 0 var(--gch-t-fg, var(--gch-active)) !important; }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"][data-gch-uncached="1"] > :is(a, button).mat-mdc-list-item { background-color: transparent !important; border: 1px dashed color-mix(in srgb, var(--gch-muted) 42%, transparent) !important; }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"][data-gch-uncached="1"] .title-text { opacity: 0.74; }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"][data-gch-uncached="1"]:hover .title-text { opacity: 1; }
    user-query-content { --max-lines-for-collapse-count: var(--gch-line-limit) !important; }
    user-query-content .user-query-bubble-with-background.luminous-collapsed, user-query-content .user-query-bubble-with-background.luminous-collapsed .horizontal-container { max-height: none !important; }
    user-query-content .query-text.collapsed { -webkit-line-clamp: var(--gch-line-limit) !important; max-height: var(--gch-q-collapsed-h) !important; overflow: hidden !important; }
    user-query-content[data-gch-q-fit="1"] .query-text.collapsed { -webkit-line-clamp: unset !important; max-height: none !important; display: block !important; overflow: visible !important; }
    user-query-content[data-gch-q-fit="1"] .luminous-toggle-container { display: none !important; }
    infinite-scroller[data-test-id="chat-history-container"] { padding-bottom: max(calc(var(--input-container-height, 84px) + 28px), 108px) !important; scroll-padding-bottom: max(calc(var(--input-container-height, 84px) + 28px), 108px) !important; }
    infinite-scroller[data-test-id="chat-history-container"] > .conversation-container:last-of-type { margin-bottom: 12px !important; }
    [data-gch-lift="1"] { position: relative !important; z-index: 150 !important; transform: translateY(calc(-1 * var(--gch-lift-y, 0px))) !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important; }
    body.gch-fs-left-on bard-sidenav :is(gem-nav-list-item, .expandable-section-header-row, location-footer, sidenav-mavatar-footer) { zoom: var(--gch-fs-left); }
    body.gch-fs-chat-on :is(user-query, model-response) { zoom: var(--gch-fs-chat); }
    body.gch-wide #chat-history, body.gch-wide infinite-scroller[data-test-id="chat-history-container"] { max-width: none !important; width: 100% !important; margin-inline: 0 !important; box-sizing: border-box !important; }
    body.gch-wide #chat-history { padding-inline: 0 !important; }
    body.gch-wide #chat-history :is( .conversation-container, user-query, user-query-content, model-response, model-response > div, response-container, .response-container, .presented-response-container, .response-container-content, .response-content, model-response-content, .collapsible-content-wrapper, structured-content-container, structured-content-container > .container, message-content, .markdown-main-panel, response-element, code-block, .code-block, .formatted-code-block-internal-container, .animated-opacity, pre ) { max-width: none !important; width: 100% !important; box-sizing: border-box !important; }
    body.gch-wide #chat-history :is(.user-query-container, .query-content) { max-width: none !important; }
    body.gch-wide #chat-history .conversation-container { padding-inline: 0 !important; margin-inline: 0 !important; }
    body.gch-wide #chat-history .markdown-main-panel > :is(p, ul, ol, h1, h2, h3, h4, blockquote, div, response-element) { max-width: none !important; margin-inline: 0 !important; }
    body.gch-wide [data-gch-unclamp="1"] { max-width: none !important; width: 100% !important; align-self: stretch !important; margin-inline: 0 !important; box-sizing: border-box !important; }
    body.gch-wide [data-gch-unpad="1"] { padding-left: 0 !important; padding-right: 0 !important; }
    body.gch-wide [data-gch-ungrid="1"] { grid-template-columns: minmax(0, 1fr) !important; justify-items: stretch !important; }
    body.gch-wide [data-gch-ungrid="1"] > :is(div, model-response, user-query, response-container, message-content, structured-content-container) { grid-column: 1 / -1 !important; max-width: none !important; }
    body.gch-wide [data-gch-ungrid="2"] { grid-template-columns: auto minmax(0, 1fr) !important; }
    body.gch-wide infinite-scroller[data-test-id="chat-history-container"] { padding-inline: 24px !important; }
    .conversation-container { content-visibility: auto; contain-intrinsic-size: auto 480px; }
    .conversation-container.gch-has-open { content-visibility: visible !important; contain: none !important; }
    code-block { scroll-margin-top: 8px; }
    code-block:not([data-gch-open="1"]):not([data-gch-short="1"]) { contain: layout style paint; }
    code-block .animated-opacity { position: relative; }
    code-block:not([data-gch-open="1"]):not([data-gch-short="1"]) pre { max-height: var(--gch-collapsed-h) !important; overflow: hidden !important; -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%); mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%); }
    code-block[data-gch-open="1"], code-block[data-gch-open="1"] > .code-block, code-block[data-gch-open="1"] .formatted-code-block-internal-container, code-block[data-gch-open="1"] .animated-opacity { overflow: clip !important; contain: none !important; }
    code-block[data-gch-open="1"] .code-block-decoration { position: sticky !important; top: 0 !important; z-index: 20 !important; background: var(--gch-code-hdr) !important; border-bottom: 1px solid var(--gch-border); }
    .gch-expand-zone { position: absolute; left: 0; right: 0; bottom: 0; height: 36px; z-index: 5; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 4px; cursor: pointer; color: var(--gch-text); opacity: 0.45; transition: opacity 0.15s, color 0.15s; box-sizing: border-box; }
    .gch-expand-zone svg { transition: transform 0.15s; pointer-events: none; }
    .gch-expand-zone:hover { opacity: 0.95; color: var(--gch-active); }
    .gch-expand-zone:hover svg { transform: translateY(1px); }
    code-block[data-gch-open="1"] .gch-expand-zone, code-block[data-gch-short="1"] .gch-expand-zone { display: none !important; }
    .code-block-decoration { display: flex !important; align-items: center !important; }
    .gch-line-meta { margin-left: 8px; margin-right: auto; font: 400 12px/1 system-ui, -apple-system, sans-serif; font-variant-numeric: tabular-nums; color: var(--gch-muted); white-space: nowrap; pointer-events: none; }
    .code-block-decoration .buttons { display: inline-flex !important; align-items: center !important; }
    .gch-code-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; margin: 0 2px; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; flex-shrink: 0; transition: background-color 0.15s, color 0.15s; }
    .gch-code-btn:hover { background-color: var(--gch-btn-hover); }
    .gch-toggle-btn.gch-open { color: var(--gch-active); }
    code-block:not([data-gch-open="1"]) .gch-top-btn { display: none !important; }
    .gch-file-copy-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--gch-border); border-radius: 999px; background: var(--gch-a-bg); color: var(--gch-text); font: 500 13px/1 system-ui, -apple-system, sans-serif; cursor: pointer; flex-shrink: 0; white-space: nowrap; transition: background-color 0.15s, color 0.15s, border-color 0.15s; }
    .gch-file-copy-btn:hover { background: var(--gch-btn-hover); border-color: var(--gch-active); color: var(--gch-active); }
    .gch-file-copy-btn.gch-copied { background: var(--gch-code-bg); border-color: var(--gch-active); color: var(--gch-active); }
    .gch-file-copy-btn svg { flex-shrink: 0; }
    .gch-file-meta { font: 400 12px/1 system-ui, -apple-system, sans-serif; font-variant-numeric: tabular-nums; color: var(--gch-muted); white-space: nowrap; flex-shrink: 0; pointer-events: none; }
    @media (max-width: 600px) { .gch-file-copy-btn { width: 32px; padding: 0; } .gch-file-copy-btn span { display: none; } }
    input-area-v2.gch-pill-host { position: relative !important; }
    input-area-v2.gch-pill-host > .input-area { position: relative; z-index: 1; }
    input-area-v2.gch-pill-host .text-input-field-main-area { transition: opacity 0.14s ease; }
    input-area-v2.gch-pill-host:not(.gch-pill-ext):is(.gch-u-hov-top, .gch-u-hov-bot) .text-input-field-main-area { opacity: 0 !important; }
    input-area-v2.gch-pill-caption rich-textarea .ql-editor.ql-blank::before { content: var(--gch-ph) !important; color: var(--gch-ph-c, var(--gch-text)) !important; font-size: var(--gch-ph-fs, inherit) !important; inset-inline-end: 6px !important; opacity: 0.92 !important; font-variant-numeric: tabular-nums; }
    .gch-u-fx, .gch-u-fx *, .gch-u-stack, .gch-u-stack *, .gch-u-ext, .gch-u-ext *, .gch-u-edge { box-sizing: border-box; }
    .gch-u-fx[hidden], .gch-u-stack[hidden], .gch-u-ext[hidden], .gch-u-edge[hidden] { display: none !important; }
    .gch-u-fx { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; z-index: 0; }
    .gch-u-rainbow { position: absolute; inset: 0; opacity: 0; transition: opacity 0.45s ease; background: linear-gradient(90deg, rgba(66, 133, 244, 0.16) 0%, rgba(155, 114, 203, 0.2) 28%, rgba(217, 101, 112, 0.18) 55%, rgba(251, 188, 4, 0.15) 78%, rgba(66, 133, 244, 0.16) 100%); background-size: 200% 100%; }
    body.dark-theme .gch-u-rainbow { background: linear-gradient(90deg, rgba(66, 133, 244, 0.22) 0%, rgba(155, 114, 203, 0.26) 28%, rgba(217, 101, 112, 0.23) 55%, rgba(251, 188, 4, 0.18) 78%, rgba(66, 133, 244, 0.22) 100%); background-size: 200% 100%; }
    input-area-v2.gch-pill-live .gch-u-rainbow { opacity: 1; animation: gch-u-flow 2.8s linear infinite; }
    .gch-u-glow { position: absolute; left: 0; width: 0; max-width: 100%; height: 58%; min-height: 34px; max-height: 120px; opacity: 0; pointer-events: none; transition: width 0.4s cubic-bezier(0.2, 0, 0, 1), opacity 0.3s, filter 0.2s; -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 42px), transparent 100%); mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 42px), transparent 100%); }
    .gch-u-glow.gch-u-full { -webkit-mask-image: none; mask-image: none; }
    .gch-u-glow-top { top: 0; --u-a: #1a73e8; --u-b: #00acc1; background: linear-gradient(to bottom, color-mix(in srgb, var(--u-a) 22%, transparent) 0%, color-mix(in srgb, var(--u-b) 13%, transparent) 24%, color-mix(in srgb, var(--u-b) 6%, transparent) 54%, color-mix(in srgb, var(--u-b) 2%, transparent) 80%, transparent 100%); }
    .gch-u-glow-bot { bottom: 0; --u-a: #7c3aed; --u-b: #d946ef; background: linear-gradient(to top, color-mix(in srgb, var(--u-a) 21%, transparent) 0%, color-mix(in srgb, var(--u-b) 12%, transparent) 24%, color-mix(in srgb, var(--u-b) 5.5%, transparent) 54%, color-mix(in srgb, var(--u-b) 1.8%, transparent) 80%, transparent 100%); }
    body.dark-theme .gch-u-glow-top { --u-a: #3b82f6; --u-b: #22d3ee; }
    body.dark-theme .gch-u-glow-bot { --u-a: #8b5cf6; --u-b: #e879f9; }
    .gch-u-glow[data-lv="warn"], .gch-u-bar[data-lv="warn"] { --u-a: #e37400; --u-b: #fbbc04; }
    body.dark-theme .gch-u-glow[data-lv="warn"], body.dark-theme .gch-u-bar[data-lv="warn"] { --u-a: #f59e0b; --u-b: #fde047; }
    .gch-u-glow[data-lv="danger"], .gch-u-bar[data-lv="danger"] { --u-a: #d93025; --u-b: #f43f5e; }
    body.dark-theme .gch-u-glow[data-lv="danger"], body.dark-theme .gch-u-bar[data-lv="danger"] { --u-a: #ef4444; --u-b: #fb7185; }
    input-area-v2.gch-u-hov-top .gch-u-glow-top, input-area-v2.gch-u-hov-bot .gch-u-glow-bot { filter: brightness(1.18); }
    input-area-v2.gch-pill-live .gch-u-glow { opacity: 0 !important; }
    .gch-u-bar { position: absolute; left: 0; right: 0; height: 3px; background: color-mix(in srgb, var(--gch-text) 10%, transparent); transition: height 0.16s, background-color 0.16s; pointer-events: none; }
    .gch-u-bar-top { top: 0; --u-a: #1a73e8; --u-b: #00acc1; }
    .gch-u-bar-bot { bottom: 0; --u-a: #7c3aed; --u-b: #d946ef; }
    body.dark-theme .gch-u-bar-top { --u-a: #3b82f6; --u-b: #22d3ee; }
    body.dark-theme .gch-u-bar-bot { --u-a: #8b5cf6; --u-b: #e879f9; }
    input-area-v2.gch-u-hov-top .gch-u-bar-top, input-area-v2.gch-u-hov-bot .gch-u-bar-bot { height: 4.5px; background: color-mix(in srgb, var(--gch-text) 16%, transparent); }
    .gch-u-fill { position: relative; height: 100%; width: 0; max-width: 100%; overflow: hidden; background: linear-gradient(90deg, var(--u-a) 0%, var(--u-m, var(--u-b)) 55%, var(--u-b) 100%); transition: width 0.35s cubic-bezier(0.2, 0, 0, 1), opacity 0.2s, background 0.35s ease; }
    .gch-u-bar-top .gch-u-fill { border-radius: 0 0 999px 0; }
    .gch-u-bar-bot .gch-u-fill { border-radius: 0 999px 0 0; }
    input-area-v2.gch-pill-live .gch-u-fill { background: color-mix(in srgb, var(--gch-text) 22%, transparent) !important; }
    .gch-u-fill::after { content: ""; position: absolute; inset: 0; opacity: 0; pointer-events: none; background: repeating-linear-gradient(90deg, transparent 0 9px, rgba(255, 255, 255, 0.88) 9px 12px, transparent 12px 20px); background-size: 20px 100%; transition: opacity 0.25s; }
    input-area-v2.gch-pill-live .gch-u-fill::after { opacity: 1; animation: gch-u-dots 0.85s linear infinite; }
    .gch-u-tick { position: absolute; width: 2px; border-radius: 999px; background: var(--gch-text); opacity: 0.78; transform: translateX(-1px); pointer-events: none; transition: left 0.35s cubic-bezier(0.2, 0, 0, 1); }
    .gch-u-bar-top .gch-u-tick { top: 0; height: 5px; }
    .gch-u-bar-bot .gch-u-tick { bottom: 0; height: 5px; }
    .gch-u-bar.gch-u-loading .gch-u-fill { width: 100% !important; opacity: 0.42 !important; background: linear-gradient(90deg, var(--gch-track) 0%, var(--gch-muted) 50%, var(--gch-track) 100%); background-size: 200% 100%; animation: gch-u-flow 1.4s linear infinite; }
    @keyframes gch-u-flow { to { background-position: -200% 0; } }
    @keyframes gch-u-dots { from { background-position: 0 0; } to { background-position: 20px 0; } }
    .gch-u-line { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, sans-serif; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--gch-text); }
    .gch-u-line svg { flex-shrink: 0; opacity: 0.78; }
    .gch-u-line .gch-u-seg { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
    .gch-u-line .gch-u-dot { opacity: 0.45; }
    .gch-u-line[data-lv="warn"] { color: var(--gch-warn-t); }
    .gch-u-line[data-lv="danger"] { color: var(--gch-danger-t); }
    .gch-u-stack { position: absolute; top: 5px; bottom: 5px; left: var(--gch-u-in-l, 56px); right: var(--gch-u-in-r, 210px); display: flex; flex-direction: column; justify-content: center; gap: 2px; opacity: 0; pointer-events: none; transition: opacity 0.14s ease; z-index: 6; overflow: hidden; }
    input-area-v2.gch-pill-host:not(.gch-pill-ext):is(.gch-u-hov-top, .gch-u-hov-bot) .gch-u-stack { opacity: 1; }
    .gch-u-stack .gch-u-line, .gch-u-ext .gch-u-line { font-size: 12px; line-height: 15px; }
    .gch-u-stack .gch-u-line { opacity: 0.74; transition: opacity 0.12s; }
    input-area-v2.gch-u-hov-top .gch-u-stack .gch-u-row-top, input-area-v2.gch-u-hov-bot .gch-u-stack .gch-u-row-bot { opacity: 1; }
    .gch-u-ext { position: absolute; left: 0; right: 0; display: flex; justify-content: center; opacity: 0; pointer-events: none; transition: opacity 0.14s ease; z-index: 7; }
    .gch-u-ext-top { top: 9px; padding-inline: 24px 48px; }
    .gch-u-ext-bot { bottom: 13px; left: var(--gch-u-in-l, 56px); right: var(--gch-u-in-r, 210px); }
    .gch-u-ext .gch-u-line { padding: 0; background: none; }
    input-area-v2.gch-pill-ext:is(.gch-u-hov-top, .gch-u-hov-bot) .gch-u-ext { opacity: 0.76; }
    input-area-v2.gch-pill-ext.gch-u-hov-top .gch-u-ext-top, input-area-v2.gch-pill-ext.gch-u-hov-bot .gch-u-ext-bot { opacity: 1; }
    .gch-u-edge { position: absolute; left: 16px; right: 16px; height: 18px; z-index: 8; cursor: pointer; outline: none; user-select: none; }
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
    #gch-reopen-btn { position: fixed; top: 50%; right: 0; transform: translateY(-50%); z-index: 2147483000; display: none; align-items: center; justify-content: center; width: 20px; height: 54px; padding: 0; border: 1px solid var(--gch-border); border-right: 0; border-radius: 10px 0 0 10px; background: var(--gch-sidebar-bg); color: var(--gch-muted); cursor: pointer; opacity: 0.72; transition: width 0.15s, opacity 0.15s, color 0.15s, background-color 0.15s; }
    #gch-reopen-btn.gch-visible { display: flex; }
    #gch-reopen-btn:hover { width: 26px; opacity: 1; color: var(--gch-active); background: var(--gch-code-hdr); }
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
    .gch-tip-title { color: var(--gch-text); font-size: clamp(14px, calc(14.5px * var(--gch-fs-map)), 20px); font-weight: 700; line-height: 1.35; margin-bottom: 4px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .gch-tip-title:last-child { margin-bottom: 0; }
    .gch-tip-meta { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; font-size: 11px; font-weight: 600; color: var(--gch-active); margin-bottom: 6px; letter-spacing: 0.1px; font-variant-numeric: tabular-nums; }
    .gch-tip-q { color: var(--gch-text); font-size: clamp(13.5px, calc(14px * var(--gch-fs-map)), 19px); font-weight: 600; line-height: 1.38; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid var(--gch-border); display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
    .gch-tip-q:last-child { padding-bottom: 0; margin-bottom: 0; border-bottom: 0; }
    .gch-tip-a { color: var(--gch-muted); font-size: clamp(13px, calc(13.5px * var(--gch-fs-map)), 18.5px); line-height: 1.44; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 16; -webkit-box-orient: vertical; overflow: hidden; }
    .gch-tip-codes { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; }
    #gch-mm-tip .gch-mm-pill { gap: 4px; padding: 2px 7px; font-size: clamp(11px, calc(11.5px * var(--gch-fs-map)), 16px); }
    #gch-mm-tip .gch-mm-pill svg { width: clamp(11px, calc(12px * var(--gch-fs-map)), 16px); height: clamp(11px, calc(12px * var(--gch-fs-map)), 16px); }
    .gch-flash { outline: 2px solid var(--gch-active) !important; outline-offset: 4px; border-radius: 8px; }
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
        legacyKeysToRemove.push(LEGACY_INDEX_KEY);
        const idx = JSON.parse(idxRaw) || {};
        for (const [chatId, info] of Object.entries(idx)) {
          const chatKey = LEGACY_CHAT_PREFIX + chatId;
          const itemsRaw = localStorage.getItem(chatKey);
          if (itemsRaw) legacyKeysToRemove.push(chatKey);
          let rawItems = [];
          try { rawItems = JSON.parse(itemsRaw || '[]'); } catch {}
          if ((!Array.isArray(rawItems) || !rawItems.length) && info?.last) rawItems = [info.last];
          if (Array.isArray(rawItems) && rawItems.length) {
            chatsToImport.set(chatId, { ts: info?.ts || Date.now(), items: rawItems });
          }
        }
      }

      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(LEGACY_CHAT_PREFIX)) continue;
        if (!legacyKeysToRemove.includes(k)) legacyKeysToRemove.push(k);
        const chatId = k.slice(LEGACY_CHAT_PREFIX.length);
        if (!chatId || chatsToImport.has(chatId)) continue;
        try {
          const rawItems = JSON.parse(localStorage.getItem(k) || '[]');
          if (Array.isArray(rawItems) && rawItems.length) {
            chatsToImport.set(chatId, { ts: Date.now(), items: rawItems });
          }
        } catch {}
      }

      const v1Raw = localStorage.getItem(LEGACY_CACHE_KEY);
      if (v1Raw) {
        legacyKeysToRemove.push(LEGACY_CACHE_KEY);
        const v1 = JSON.parse(v1Raw) || {};
        for (const [chatId, entry] of Object.entries(v1)) {
          if (chatsToImport.has(chatId)) continue;
          if (Array.isArray(entry?.items) && entry.items.length) {
            chatsToImport.set(chatId, { ts: entry.ts || Date.now(), items: entry.items });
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
    const prevMeta = VAULT.metaMap.get(chatRec.chatId);
    const mergedTitle = chatRec.title || prevMeta?.title || '';
    const finalChat = {
      chatId: chatRec.chatId,
      title: mergedTitle,
      updatedAt: chatRec.updatedAt || Date.now(),
      turns: chatRec.turns,
    };
    const metaRec = buildMetaFromChat({ ...finalChat, fullyIndexed: fullyIndexed || prevMeta?.fullyIndexed }, prevMeta);
    VAULT.dirtyChatSaves.set(finalChat.chatId, { chatRec: finalChat, metaRec });
    setChatMem(finalChat.chatId, finalChat);
    VAULT.metaMap.set(finalChat.chatId, metaRec);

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
      const tx = db.transaction(['chats', 'images'], 'readwrite');
      const chatStore = tx.objectStore('chats');
      const imgStore = tx.objectStore('images');
      const used = new Set();

      await new Promise((resolve, reject) => {
        const cur = chatStore.openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c) { resolve(); return; }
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
      await idbTxDone(tx);
    } catch {}
  }

  async function deleteChatFromVault(chatId) {
    if (!chatId) return;
    VAULT.dirtyChatSaves.delete(chatId);
    VAULT.chatMem.delete(chatId);
    VAULT.metaMap.delete(chatId);
    VAULT.lastSavedChatSig = '';
    MM.lastNavSig = '';
    try {
      const db = await openVaultDb();
      const tx = db.transaction(['meta', 'chats'], 'readwrite');
      tx.objectStore('meta').delete(chatId);
      tx.objectStore('chats').delete(chatId);
      await idbTxDone(tx);
      await runImageGC();
    } catch {}
  }

  async function clearEntireVault() {
    VAULT.dirtyChatSaves.clear();
    clearTimeout(VAULT.flushTimer);
    VAULT.flushTimer = 0;
    VAULT.chatMem.clear();
    VAULT.metaMap.clear();
    VAULT.urlToHash.clear();
    VAULT.queuedImgKeys.clear();
    VAULT.imageQueue.length = 0;
    VAULT.lastSavedChatSig = '';
    MM.lastNavSig = '';
    try {
      const db = await openVaultDb();
      const tx = db.transaction(['meta', 'chats', 'images'], 'readwrite');
      tx.objectStore('meta').clear();
      tx.objectStore('chats').clear();
      tx.objectStore('images').clear();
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
      const stores = allMetaSized ? ['images'] : ['chats', 'images'];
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

  function linkImageToCachedTurn(chatId, turnId, imgMeta) {
    const rec = VAULT.chatMem.get(chatId);
    if (!rec?.turns) return;
    // DT Master BUGFIX — archived versions precede the current record; never attach a live capture to them.
    const turn = rec.turns.find((tr) => tr.id === turnId && !tr.missing);
    if (!turn) return;
    if (!Array.isArray(turn.images)) turn.images = [];
    if (turn.images.some((im) => im.hash === imgMeta.hash && im.role === imgMeta.role)) return;
    turn.images.push(imgMeta);
    turn.i = Math.max(turn.i || 0, turn.images.length);
    queueVaultSave(rec, false, false);
    if (getChatId() === chatId) scheduleSync(); // DT Master BUGFIX — refresh view when a recovered image is linked.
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
          let hash = VAULT.urlToHash.get(job.url);

          if (!hash) {
            try {
              const rawBlob = await fetchImageRawBlob(job.url);
              if (!GenFlow.isIdle()) {
                VAULT.imageQueue.unshift(job);
                break;
              }
              const encoded = await transcodeBlobToWebp(rawBlob);
              if (encoded) {
                hash = encoded.hash;
                VAULT.urlToHash.set(job.url, hash);
                const db = await openVaultDb();
                const tx = db.transaction('images', 'readwrite');
                const store = tx.objectStore('images');
                const existing = await idbReq(store.getKey(hash));
                if (!existing) {
                  store.put({
                    hash,
                    blob: encoded.blob,
                    mime: 'image/webp',
                    width: encoded.width,
                    height: encoded.height,
                    size: encoded.size,
                    createdAt: Date.now(),
                    srcKey: job.url.slice(0, 160),
                  });
                }
                await idbTxDone(tx);
              }
            } catch {}
          }

          if (hash) {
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
      const tx = db.transaction(['meta', 'chats', 'images'], 'readonly');
      const [allMeta, allChats, allImages] = await Promise.all([
        idbReq(tx.objectStore('meta').getAll()),
        idbReq(tx.objectStore('chats').getAll()),
        idbReq(tx.objectStore('images').getAll()),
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

      const payload = {
        format: 'gemini-power-ui-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        pluginVersion: PLUGIN_VERSION,
        chats: exportChats,
      };

      const entries = [
        { name: 'backup.json', bytes: new TextEncoder().encode(JSON.stringify(payload, null, 2)) },
      ];
      let imgExported = 0;
      for (const im of allImages || []) {
        if (!im?.hash || !im.blob) continue;
        if (!usedHashes.has(im.hash)) continue;
        const buf = await im.blob.arrayBuffer();
        entries.push({ name: `images/${im.hash}.webp`, bytes: new Uint8Array(buf) });
        imgExported++;
      }

      downloadBlob(buildZipBlob(entries), `gemini-power-ui-backup-${new Date().toISOString().slice(0, 10)}.zip`);
      setStatus(t('zipExported', exportChats.length, imgExported), 3000);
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
        const impBetter = (imp.ts > (cur.ts || 0)) || ((imp.aFull || '').length > (cur.aFull || '').length);
        const winner = impBetter ? imp : cur;
        const loser = impBetter ? cur : imp;
        const mergedImgs = [...(winner.images || [])];
        for (const im of loser.images || []) {
          if (!mergedImgs.some((x) => x.hash === im.hash && x.role === im.role)) mergedImgs.push(im);
        }
        const orig = winner.origId || winner.id;
        const isArchiveSnap = winner.id !== orig;
        byId.set(imp.id, {
          ...winner,
          origId: orig,
          images: mergedImgs,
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

      if (isZip) {
        const files = await parseZipBuffer(buf);
        const jsonBytes = files.get('backup.json');
        if (!jsonBytes) throw new Error('backup.json missing');
        data = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
        for (const [name, bytes] of files.entries()) {
          const m = name.match(/^images\/([a-f0-9]+)\.webp$/i);
          if (m) imageEntries.set(m[1].toLowerCase(), bytes);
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

      await flushVaultNow();
      VAULT.lastSavedChatSig = '';
      MM.lastNavSig = '';
      MM.lastRenderSig = '';
      syncNavCards(getChatId() || '', MM.itemsById.size, true);
      if (HIST.mode) renderHistorySidebar();
      else scheduleSync();
      setStatus(t('zipImported', addedOrUpdatedChats, addedImages), 3200);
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

    const now = ctx.currentTime + 0.01;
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
  }

  function isVisibleEl(el) {
    if (!el || el.hidden) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
  }

  function isGeminiGenerating() {
    const input = document.querySelector(INPUT_AREA_SEL);
    if (input) {
      for (const stopEl of input.querySelectorAll(INPUT_STOP_SEL)) {
        if (stopEl.closest('speech-dictation-mic-button')) continue;
        if (isVisibleEl(stopEl)) return true;
      }
      if (input.querySelector('.send-button-container, .input-buttons-wrapper-bottom, .mic-button-container')) {
        return false;
      }
    }
    const lastResp = getLastModelResponse();
    return Boolean(lastResp?.querySelector('message-content [aria-busy="true"]'));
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
        if (el.closest('code-block, message-actions, generated-file')) continue;
        const tStr = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!tStr || tStr.length > 48 || !ANSWER_NOW_RE.test(tStr)) continue;
        if (el.offsetWidth > 0 && el.offsetHeight > 0) {
          target = el.closest('gem-button') || el;
          break;
        }
      }
    }
    if (!target) {
      clearAnswerNowLift();
      return;
    }

    const input = document.querySelector('input-area-v2, .input-area, .input-area-container');
    if (!input) return;
    const inputRect = input.getBoundingClientRect();
    if (inputRect.height === 0) return;

    if (GEN.liftedAnswerEl && GEN.liftedAnswerEl !== target) clearAnswerNowLift();
    const curLift = parseFloat(target.style.getPropertyValue('--gch-lift-y')) || 0;
    const rawBottom = target.getBoundingClientRect().bottom + curLift;
    const needed = Math.max(0, Math.ceil(rawBottom - (inputRect.top - 14)));

    if (needed > 0) {
      target.dataset.gchLift = '1';
      target.style.setProperty('--gch-lift-y', `${needed}px`);
      GEN.liftedAnswerEl = target;
    } else {
      clearAnswerNowLift();
    }
  }

  function stopStreamPoll() {
    if (GEN.streamPollTimer) {
      clearInterval(GEN.streamPollTimer);
      GEN.streamPollTimer = null;
    }
    if (U.charIdleId && typeof cancelIdleCallback === 'function') {
      cancelIdleCallback(U.charIdleId);
      U.charIdleId = 0;
    }
  }

  function startStreamPoll() {
    if (GEN.streamPollTimer) return;
    GEN.streamPollTimer = setInterval(() => {
      checkGenerationState();
      tickUsageLive();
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
    if (MM.batchIndexJob || HIST.mode) return;
    clearPendingSendScroll();
    const host = getActualScrollHost(getScroller());
    if (!host) return;
    const prevId = getLastDomTurnEl()?.id || '';
    GEN.sendScrollPrevId = prevId;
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
      if (aborted || MM.batchIndexJob || HIST.mode || !host.isConnected) { detach(); return; }
      const lastEl = getLastDomTurnEl();
      if (lastEl && lastEl.id !== prevId) {
        detach(); GEN.sendScrollPrevId = '';
        requestAnimationFrame(() => {
          if (aborted || !host.isConnected || !lastEl.isConnected) return;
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
      if (GenFlow.isActive()) GEN.userStopped = true;
    },
    handleStopTarget(target) {
      const hit = target?.closest?.(INPUT_STOP_SEL);
      if (hit && !hit.closest('speech-dictation-mic-button')) GenFlow.markUserStop();
    },
    resetForChatChange(chatSwitched) {
      stopStreamPoll();
      clearPendingSendScroll();
      GEN.userStopped = false;
      GEN.lastLivePromptSig = '';
      if (!chatSwitched) return;
      GenFlow.clearTimers();
      clearTimeout(U.doneTimer); U.doneTimer = 0;
      GEN.state = 'init';
      if (U.mode !== 'idle') { U.mode = 'idle'; U.gen = null; }
      GEN.suppressSoundUntil = Date.now() + 1200;
    },
    toIdle(fromInit = false) {
      clearTimeout(GEN.initBusyTimer); GEN.initBusyTimer = null;
      clearTimeout(GEN.doneTimer); GEN.doneTimer = null;
      GEN.state = 'idle';
      if (fromInit || U.mode === 'live') {
        stopStreamPoll();
        if (U.mode === 'live') { U.mode = 'idle'; U.gen = null; renderUsage(); }
      }
      kickImageQueue();
    },
    toBusy(fromUserSend = true) {
      clearTimeout(GEN.doneTimer); GEN.doneTimer = null;
      clearTimeout(GEN.initBusyTimer); GEN.initBusyTimer = null;
      const wasActive = GenFlow.isActive();
      GEN.state = 'busy';
      if (!wasActive) {
        GEN.userStopped = false;
        if (fromUserSend && CFG.sndStart > 0 && !MM.batchIndexJob && Date.now() >= GEN.suppressSoundUntil) {
          playSound('start', CFG.sndStart);
        }
        startUsageLive();
        if (fromUserSend) {
          scrollChatToBottom(false);
          scheduleSync();
        }
      }
      startStreamPoll();
    },
    toFinishing() {
      if (GEN.state !== 'busy') return;
      GEN.state = 'finishing';
      clearTimeout(GEN.doneTimer);
      GEN.doneTimer = setTimeout(() => {
        GEN.doneTimer = null;
        if (GEN.state !== 'finishing') return;
        if (isGeminiGenerating()) {
          GEN.state = 'busy';
          startStreamPoll();
          return;
        }
        GEN.state = 'idle';
        GEN.endedAt = Date.now();
        stopStreamPoll();
        const wasStopped = GEN.userStopped;
        GEN.userStopped = false;
        const lastResp = getLastModelResponse();
        const hasOut = respHasRealContent(lastResp, U.gen?.chars || countResponseChars(lastResp));
        if (!wasStopped && hasOut && CFG.sndDone > 0 && !MM.batchIndexJob && Date.now() >= GEN.suppressSoundUntil) {
          playSound('done', CFG.sndDone);
        }
        endUsageLive(wasStopped);
        syncPage(false);
        kickImageQueue();
      }, 700);
    },
    check() {
      const busy = isGeminiGenerating();
      if (busy) liftAnswerNow(false);
      else clearAnswerNowLift();

      if (GEN.state === 'init') {
        if (!busy) {
          GenFlow.toIdle(true);
          return;
        }
        if (!GEN.initBusyTimer) {
          GEN.initBusyTimer = setTimeout(() => {
            GEN.initBusyTimer = null;
            if (GEN.state !== 'init') return;
            if (isGeminiGenerating()) GenFlow.toBusy(false);
            else GenFlow.toIdle(true);
          }, 450);
        }
        return;
      }

      if (busy) {
        GenFlow.toBusy(true);
        return;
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
    const pEl = btn.querySelector('.picker-primary-text');
    const sEl = btn.querySelector('.picker-secondary-text');
    let primary = (pEl?.textContent || '').replace(/\s+/g, ' ').trim();
    let secondary = (sEl?.textContent || '').replace(/\s+/g, ' ').trim();
    let full = [primary, secondary].filter(Boolean).join(' ');

    if (!full) {
      const clone = btn.cloneNode(true);
      clone.querySelectorAll('mat-icon, svg, [aria-hidden="true"], .mat-mdc-button-touch-target').forEach((n) => n.remove());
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
    document.querySelectorAll('.cdk-overlay-container .gch-model-tip-note').forEach((n) => n.remove());
  }

  function decorateModelTooltip() {
    if (!GEN.modelBtnHovered || !isModelLockOn()) {
      clearModelTooltipNotes();
      return;
    }
    const label = CFG.savedModelPref.full
      ? `🔒 ${t('modLocked')}: ${CFG.savedModelPref.full} (${t('modChangeHint')})`
      : `🔒 ${t('modLocked')} (${t('modelNone')})`;

    const surfaces = document.querySelectorAll(
      '.cdk-overlay-container mat-tooltip-component .mdc-tooltip__surface, .cdk-overlay-container .mdc-tooltip__surface, .cdk-overlay-container .mat-mdc-tooltip-surface'
    );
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

    const overlay = document.querySelector('.cdk-overlay-container');
    if (overlay) {
      GEN.modelTipObs = new MutationObserver(() => {
        if (GEN.modelBtnHovered && isModelLockOn()) decorateModelTooltip();
      });
      GEN.modelTipObs.observe(overlay, { childList: true, subtree: true });
    }
    decorateModelTooltip();
    setTimeout(decorateModelTooltip, 120);
    setTimeout(decorateModelTooltip, 320);
  }

  function isMenuItemLocked(el) {
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return true;
    return Boolean(el.querySelector('mat-icon[fonticon="lock"], mat-icon[data-mat-icon-name="lock"], mat-icon[fonticon="lock_outline"]'));
  }

  function getMenuItemCleanText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('mat-icon, svg, [aria-hidden="true"]').forEach((n) => n.remove());
    const parts = [];
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const s = (n.nodeValue || '').trim();
      if (s) parts.push(s);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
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
    const backdrop = document.querySelector('.cdk-overlay-backdrop');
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

    GEN.modelLockPathTried = location.pathname;
    if (!needPrimary && !needSecondary) return;

    GEN.modelEnforcing = true;
    document.body?.classList.add('gch-silent-menu');

    try {
      if (needPrimary) {
        cur.btn.click();
        const items = await waitForMenuItems(1, 850);
        const match = items.find((el) => !isMenuItemLocked(el) && matchesModelToken(getMenuItemCleanText(el), CFG.savedModelPref.primary));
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
            || el.querySelector('mat-icon[fonticon*="arrow_right"], mat-icon[fonticon*="chevron_right"], .mat-mdc-menu-submenu-icon')
            || REASONING_MENU_RE.test(getMenuItemCleanText(el))
          )
        ));

        if (subTrigger) {
          const prevSet = new Set(rootItems);
          subTrigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
          subTrigger.click();
          const subItems = await waitForMenuItems(1, 650, prevSet);
          const secMatch = subItems.find((el) => !isMenuItemLocked(el) && matchesModelToken(getMenuItemCleanText(el), CFG.savedModelPref.secondary));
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

  function parseUsageHtml(html) {
    let chunk = '';
    let chunkScripts = 0;
    for (const m of html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)) {
      const body = (m[1] || '').trim();
      if (!body.startsWith('{') || !body.includes('"chunk"')) continue;
      chunkScripts++;
      try {
        for (const ev of JSON.parse(body).events || []) {
          if (ev.kind === 'chunk') chunk += ev.chunk;
        }
      } catch {}
    }
    let arr = null; let info = null; let parseErr = null;
    try {
      arr = chunk ? JSON.parse(chunk) : null;
      info = findUsageInfo(arr);
    } catch (e) { parseErr = String(e); }
    const viewerNull = Array.isArray(arr) ? arr.some((i) => i?.data && i.data.viewer === null) : null;
    const hasDataFetchExc = html.includes('DATA_FETCHING_EXCEPTION');
    return { chunk, chunkScripts, arr, info, parseErr, viewerNull, hasDataFetchExc };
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
      } catch (err) {
        if (myGen !== U.fetchGen) return U.data;
        U.error = err?.name === 'AbortError' ? 'Timeout' : String(err?.message || err);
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

  const USAGE_CHAR_SKIP_SEL = [
    'generated-file', 'generated-file-senna-preview', 'sources-carousel-inline',
    'sources-list', 'link-block', 'source-footnote', 'source-inline-chip',
    '.code-block-decoration', 'message-actions', 'response-container-header',
    'model-response-disclaimers', 'freemium-rag-disclaimer',
  ].join(',');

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
      U.anchor?.classList.toggle(`gch-u-hov-${kind}`, on);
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

    const extTop = document.createElement('div');
    extTop.className = 'gch-u-ext gch-u-ext-top';
    const extTopLine = document.createElement('div');
    extTopLine.className = 'gch-u-line';
    extTop.appendChild(extTopLine);

    const extBot = document.createElement('div');
    extBot.className = 'gch-u-ext gch-u-ext-bot';
    const extBotLine = document.createElement('div');
    extBotLine.className = 'gch-u-line';
    extBot.appendChild(extBotLine);

    const top = { ...makeEdgeHit('top'), ...barTop, glow: glowTop, row: rowTop, extLine: extTopLine };
    const bot = { ...makeEdgeHit('bot'), ...barBot, glow: glowBot, row: rowBot, extLine: extBotLine };
    return { fx, stack, extTop, extBot, top, bot };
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
    let inL = 56;
    let inR = 210;
    const lead = host.querySelector('.leading-actions-wrapper');
    if (lead) {
      const r = lead.getBoundingClientRect();
      if (r.width > 0 && r.right > hRect.left) inL = Math.max(44, Math.round(r.right - hRect.left + 10));
    }
    const trail = host.querySelector('.trailing-actions-wrapper');
    if (trail) {
      const r = trail.getBoundingClientRect();
      if (r.width > 0 && r.left < hRect.right) inR = Math.max(44, Math.round(hRect.right - r.left + 10));
    }
    const totalW = Math.round(hRect.width || host.clientWidth || 600);
    if (inL + inR > totalW - 140) {
      inL = Math.min(inL, 52);
      inR = Math.min(inR, Math.max(48, totalW - inL - 140));
    }
    return { inL, inR, totalW, slotW: Math.max(120, totalW - inL - inR) };
  }

  function renderUsage() {
    const ui = U.ui;
    if (!ui || !isUsageBarOn()) return;
    const v = (U.view = computeUsage(U.data));
    const ses = v?.session;
    const wk = v?.weekly;
    const loading = (!U.data && !U.error) || U.manualBusy;
    const isLive = U.mode === 'live';

    U.anchor?.classList.toggle('gch-pill-live', isLive);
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
        ? Math.floor((Date.now() - g.start) / 1000)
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
      if (U.hoverEdge || liveFull) {
        const isExt = Boolean(
          U.anchor.clientHeight > 78
          || U.anchor.querySelector('.text-input-field.height-expanded-past-single-line')
        );
        const { inL, inR, totalW, slotW } = measurePillInsets(U.anchor);
        U.anchor.classList.toggle('gch-pill-ext', isExt);
        const ik = `${inL}:${inR}`;
        if (U.insetsKey !== ik) {
          U.insetsKey = ik;
          U.anchor.style.setProperty('--gch-u-in-l', `${inL}px`);
          U.anchor.style.setProperty('--gch-u-in-r', `${inR}px`);
        }

        if (U.hoverEdge) {
          const topLv = ui.top.el.dataset.lv || 'ok';
          const botLv = ui.bot.el.dataset.lv || 'ok';
          const topFit = fitPoolLine(topFullSegs, topCompSegs, isExt ? Math.max(140, totalW - 88) : slotW, 12, 9.5);
          const botFit = fitPoolLine(botSegs, botSegs, isExt ? Math.max(120, slotW - 8) : slotW, 12, 9.5);
          const sharedFs = Math.min(topFit.fs, botFit.fs);
          fillPoolLineEl(isExt ? ui.top.extLine : ui.top.row, topFit.segs, topLv, sharedFs);
          fillPoolLineEl(isExt ? ui.bot.extLine : ui.bot.row, botFit.segs, botLv, sharedFs);
        }

        if (liveFull) {
          const liveFit = fitInPillText(liveFull, liveComp, slotW, 14.5, 10);
          U.anchor.classList.add('gch-pill-caption');
          U.anchor.style.setProperty('--gch-ph', JSON.stringify(liveFit.text));
          U.anchor.style.setProperty('--gch-ph-fs', `${liveFit.fs}px`);
          U.anchor.style.removeProperty('--gch-ph-c');
        }
      }
      if (!liveFull && U.anchor.classList.contains('gch-pill-caption')) {
        U.anchor.classList.remove('gch-pill-caption');
        U.anchor.style.removeProperty('--gch-ph');
        U.anchor.style.removeProperty('--gch-ph-fs');
        U.anchor.style.removeProperty('--gch-ph-c');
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
    const resps = document.querySelectorAll('#chat-history model-response');
    return resps.length ? resps[resps.length - 1] : null;
  }

  function countResponseChars(respEl) {
    const md = respEl?.querySelector('message-content .markdown') || respEl?.querySelector('message-content');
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
      if (!g.changed && c === g.prevLen && !resp.querySelector('[aria-busy="true"]')) return 0;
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

  function startUsageLive() {
    clearTimeout(U.doneTimer);
    GEN.lastMeta = null;
    clearGenWal();
    const model = detectActiveModel(true);
    const lastResp = getLastModelResponse();
    const alreadyBusy = Boolean(lastResp?.querySelector('[aria-busy="true"]'));
    const prevLen = lastResp && !alreadyBusy ? countResponseChars(lastResp) : 0;
    U.mode = 'live';
    U.lastCharAt = 0;
    U.gen = {
      start: Date.now(), end: 0, sec: 0, chars: 0, model,
      basePct: U.view?.session?.pct ?? null,
      syncing: false, delta: null,
      prevResp: alreadyBusy || prevLen === 0 ? null : lastResp,
      prevLen,
      changed: alreadyBusy || prevLen === 0,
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
    if (respEl.querySelector('code-block, generated-file, generated-file-senna-preview, video')) return true;
    for (const img of respEl.querySelectorAll('img')) {
      if (img.getAttribute('aria-hidden') === 'true' || img.closest(MEDIA_EXCLUDE_SEL)) continue;
      const src = img.currentSrc || img.getAttribute('src') || '';
      if (src && !/favicon|gstatic\.com\/lamda|googleusercontent\.com\/ogw|avatar/i.test(src)) return true;
    }
    return false;
  }

  async function endUsageLive(wasStopped = false) {
    const g = U.gen;
    if (U.mode !== 'live' || !g) return;
    g.end = Date.now();
    g.sec = Math.max(1, Math.round((g.end - g.start) / 1000));
    const finalChars = countUsageChars(g);
    if (finalChars > 0) g.chars = finalChars;
    const hasOut = respHasRealContent(getLastModelResponse(), g.chars);
    if (hasOut) {
      attachGenStatsToLastTurn(g.sec, g.chars, g.model || detectActiveModel(true));
    }

    if ((wasStopped && !hasOut) || !isUsageBarOn() || !U.ui) {
      U.mode = 'idle';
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

  function ensureUsageBar() {
    const show = isUsageBarOn();
    document.body?.classList.toggle('gch-usage-on', show);
    document.getElementById('gch-usage')?.remove();
    document.getElementById('gch-u-pop')?.remove();
    if (!show) {
      if (U.ui) {
        U.ui.fx.hidden = true;
        U.ui.stack.hidden = true;
        U.ui.extTop.hidden = true;
        U.ui.extBot.hidden = true;
        U.ui.top.el.hidden = true;
        U.ui.bot.el.hidden = true;
      }
      U.anchor?.classList.remove('gch-pill-host', 'gch-pill-live', 'gch-pill-caption', 'gch-pill-ext', 'gch-u-hov-top', 'gch-u-hov-bot');
      return;
    }

    const host = document.querySelector('input-area-v2');
    if (!host || !host.querySelector('rich-textarea, .ql-editor, [contenteditable="true"]')) return;
    if (U.anchor && U.anchor !== host) { U.anchor.classList.remove('gch-pill-host', 'gch-pill-live', 'gch-pill-caption', 'gch-pill-ext', 'gch-u-hov-top', 'gch-u-hov-bot'); U.insetsKey = ''; }
    U.anchor = host;
    host.classList.add('gch-pill-host');

    const firstInit = !U.ui;
    if (firstInit) U.ui = buildUsageUI();
    U.ui.fx.hidden = false;
    U.ui.stack.hidden = false;
    U.ui.extTop.hidden = false;
    U.ui.extBot.hidden = false;
    U.ui.top.el.hidden = false;
    U.ui.bot.el.hidden = false;

    if (U.ui.fx.parentElement !== host) host.insertBefore(U.ui.fx, host.firstChild);
    if (U.ui.stack.parentElement !== host) host.appendChild(U.ui.stack);
    if (U.ui.extTop.parentElement !== host) host.appendChild(U.ui.extTop);
    if (U.ui.extBot.parentElement !== host) host.appendChild(U.ui.extBot);
    if (U.ui.top.el.parentElement !== host) host.appendChild(U.ui.top.el);
    if (U.ui.bot.el.parentElement !== host) host.appendChild(U.ui.bot.el);

    if (firstInit || (!U.data && !U.inflight)) {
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


  // --- 4. Text scales, resizable left sidebar, Top/Notebooks spoilers, History & Geo icons ---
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
    }
  }

  function updateSpoilerBtn(btn, compact, expKey, colKey) {
    if (!btn) return;
    const path = btn.querySelector('path');
    if (path) path.setAttribute('d', compact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP);
    btn.title = compact ? t(expKey) : t(colKey);
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-expanded', compact ? 'false' : 'true');
  }
  const updateTopSpoilerButton = () => updateSpoilerBtn(MM.topSpoilerBtn, CFG.navTopCompact, 'tipTopExp', 'tipTopCol');
  const updateNbSpoilerButton = () => updateSpoilerBtn(MM.nbSpoilerBtn, CFG.navNbCompact, 'tipNbExp', 'tipNbCol');

  function applyLeftSidebarLayout(force = false) {
    if (!document.body) return;
    const modsOn = hasLeftLayoutMods();
    const collapsed = Boolean(MM.boundSidenavEl?.classList.contains('collapsed'));
    const sig = `${modsOn ? 1 : 0}:${CFG.savedLeftWidth}:${CFG.navTopCompact ? 1 : 0}:${CFG.navNbCompact ? 1 : 0}:${collapsed ? 1 : 0}:${window.innerWidth}`;
    if (!force && sig === MM.lastLeftSig) return;
    MM.lastLeftSig = sig;

    document.body.classList.toggle('gch-left-mod', modsOn);

    if (!modsOn) {
      document.body.classList.remove('gch-left-w', 'gch-left-narrow', 'gch-hist-moved', 'gch-geo-moved');
      return;
    }

    const hasCustom = CFG.savedLeftWidth > 0;
    document.body.classList.toggle('gch-left-w', hasCustom);

    let effW = 308;
    if (hasCustom) {
      effW = Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), CFG.savedLeftWidth));
      document.documentElement.style.setProperty('--gch-left-w', `${effW}px`);
    } else if (MM.boundSidenavEl && !collapsed) {
      const w = MM.boundSidenavEl.getBoundingClientRect().width;
      if (w > 120) effW = w;
    }

    document.body.classList.toggle('gch-left-narrow', effW < NARROW_LEFT_THRESHOLD);
    document.body.classList.toggle('gch-top-compact', CFG.navTopCompact);
    document.body.classList.toggle('gch-nb-compact', CFG.navNbCompact);
    updateTopSpoilerButton();
    updateNbSpoilerButton();
  }

  function extractGeoLines(sidenav) {
    const loc = sidenav?.querySelector('location-footer');
    if (!loc) return [];
    const lines = [];
    const walker = document.createTreeWalker(loc, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const parent = n.parentElement;
      if (parent?.closest('mat-icon, svg, [aria-hidden="true"]')) continue;
      const str = (n.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (str && !lines.includes(str)) lines.push(str);
    }
    return lines;
  }

  function showGeoTip(btn, sidenav) {
    if (!btn?.isConnected || !hasLeftLayoutMods() || HIST.pinnedTurnId) return;
    ensureTip();
    clearTimeout(MM.navTipReleaseTimer);
    MM.navTipReleaseTimer = 0;
    document.body?.classList.remove('gch-nav-tip-on');
    resetTipMode();

    const lines = extractGeoLines(sidenav);
    const frag = document.createDocumentFragment();
    const title = document.createElement('div');
    title.className = 'gch-tip-q';
    title.textContent = lines[0] || t('tipLoc');
    frag.appendChild(title);

    const sub = document.createElement('div');
    sub.className = 'gch-tip-a';
    const detail = lines.slice(1).join(' · ');
    const action = t('tipLocAct');
    sub.textContent = detail ? `${detail}\n${action}` : action;
    frag.appendChild(sub);

    MM.tipEl.replaceChildren(frag);
    MM.tipEl.classList.add('gch-show', 'gch-tip-compact');

    const navRect = (sidenav || btn).getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    const tipH = MM.tipEl.offsetHeight || 72;
    const top = Math.max(12, Math.min(window.innerHeight - tipH - 12, bRect.bottom - tipH));
    MM.tipEl.style.right = 'auto';
    MM.tipEl.style.left = `${Math.round(navRect.right + 10)}px`;
    MM.tipEl.style.top = `${Math.round(top)}px`;
  }

  function ensureRelocatedLeftButtons(sidenav) {
    if (!sidenav || !hasLeftLayoutMods() || sidenav.classList.contains('collapsed')) {
      document.body?.classList.remove('gch-hist-moved', 'gch-geo-moved');
      return;
    }

    const nativeHist = sidenav.querySelector('gem-nav-list-item[data-test-id="desktop-bard-activity-control"]')
      || sidenav.querySelector('mat-icon[fonticon="history"], mat-icon[data-mat-icon-name="history"]')?.closest('gem-nav-list-item');
    let histBtn = document.getElementById('gch-nav-history-btn');

    if (nativeHist && (!histBtn || !histBtn.isConnected)) {
      const navRight = sidenav.getBoundingClientRect().right || 340;
      let searchAnchor = null;
      const iconMatches = Array.from(
        document.querySelectorAll('bard-sidenav mat-icon[fonticon="search"], bard-sidenav mat-icon[data-mat-icon-name="search"], chat-app mat-icon[fonticon="search"], chat-app mat-icon[data-mat-icon-name="search"]'),
        (ic) => ic.closest('a, button')
      ).filter(Boolean);
      const hrefMatches = Array.from(document.querySelectorAll('bard-sidenav a[href*="/search"], chat-app a[href*="/search"]'));

      for (const el of [...iconMatches, ...hrefMatches]) {
        if (el.closest('#gch-minimap, #chat-history, input-container')) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.top >= -4 && r.top < 84 && r.left < navRight + 24) {
          searchAnchor = el.closest('gem-nav-list-item, gem-icon-button') || el;
          break;
        }
      }

      if (searchAnchor?.parentElement) {
        histBtn = document.createElement('button');
        histBtn.id = 'gch-nav-history-btn';
        histBtn.className = 'gch-native-icon-btn';
        histBtn.type = 'button';
        histBtn.title = t('tipHist');
        histBtn.setAttribute('aria-label', histBtn.title);
        histBtn.appendChild(makeSvg(ICON_HISTORY, 20, 1.85));
        histBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const btn = nativeHist.querySelector('button, a');
          if (btn) btn.click();
          else window.open('https://myactivity.google.com/product/gemini', '_blank', 'noopener');
        });
        searchAnchor.parentElement.insertBefore(histBtn, searchAnchor);
      }
    }
    document.body?.classList.toggle('gch-hist-moved', Boolean(nativeHist && histBtn?.isConnected));

    const locFooter = sidenav.querySelector('location-footer');
    const footerRight = sidenav.querySelector('sidenav-mavatar-footer .mavatar-footer-right');
    let geoBtn = footerRight?.querySelector('#gch-nav-geo-btn') || null;

    if (locFooter && footerRight && !geoBtn) {
      geoBtn = document.createElement('button');
      geoBtn.id = 'gch-nav-geo-btn';
      geoBtn.className = 'gch-native-icon-btn';
      geoBtn.type = 'button';
      geoBtn.setAttribute('aria-label', t('tipLoc'));
      geoBtn.appendChild(makeSvg(ICON_GEO, 19, 1.85));
      geoBtn.addEventListener('pointerenter', () => showGeoTip(geoBtn, sidenav));
      geoBtn.addEventListener('pointerleave', () => hideTip(true));
      geoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const upd = sidenav.querySelector('location-footer button, location-footer a');
        if (upd) {
          upd.click();
          setTimeout(() => {
            if (geoBtn.matches(':hover')) showGeoTip(geoBtn, sidenav);
          }, 900);
        }
      });
      footerRight.insertBefore(geoBtn, footerRight.firstChild);
    }
    document.body?.classList.toggle('gch-geo-moved', Boolean(locFooter && geoBtn?.isConnected));
  }

  function ensureNotebooksSpoiler(sidenav) {
    if (!sidenav || !hasLeftLayoutMods() || sidenav.classList.contains('collapsed')) return;
    const existingBtn = sidenav.querySelector('#gch-nb-spoiler-btn');
    if (existingBtn?.isConnected) {
      MM.nbSpoilerBtn = existingBtn;
      updateNbSpoilerButton();
      return;
    }

    let sec = null; let hdr = null; let body = null; let list = null;
    for (const ex of sidenav.querySelectorAll('expandable-section:not([data-test-id="chats-expandable-section"])')) {
      const titleEl = ex.querySelector('.expandable-section-title, .expandable-section-header');
      const txt = (titleEl?.textContent || '').replace(/\s+/g, ' ').trim();
      const hasNbIcon = Boolean(ex.querySelector('mat-icon[fonticon="notebook"], mat-icon[data-mat-icon-name="notebook"]'));
      if (hasNbIcon || NOTEBOOKS_TITLE_RE.test(txt)) {
        sec = ex;
        hdr = ex.querySelector('.expandable-section-header-row') || titleEl?.parentElement || ex.firstElementChild;
        body = ex.querySelector('[data-test-id="expandable-section-content"], .expandable-section-content') || hdr?.nextElementSibling;
        list = body?.querySelector('mat-nav-list') || body?.querySelector('gem-nav-list-item')?.parentElement || body;
        break;
      }
    }

    if (!sec) {
      const scroller = sidenav.querySelector('infinite-scroller') || sidenav;
      for (const el of scroller.querySelectorAll('span, div, p, h2, h3, button')) {
        if (el.children.length > 0) continue;
        if (el.closest('conversations-list, .top-action-list, .top-action-list-scrollable, gem-nav-list-item')) continue;
        const txt = (el.textContent || '').trim();
        if (!NOTEBOOKS_TITLE_RE.test(txt)) continue;

        let cur = el;
        while (cur && cur !== scroller) {
          const next = cur.nextElementSibling;
          if (next && !next.matches('expandable-section[data-test-id="chats-expandable-section"]') && next.querySelector('gem-nav-list-item, a, button')) {
            hdr = cur; body = next; sec = cur.parentElement;
            list = body.querySelector('mat-nav-list') || body.querySelector('gem-nav-list-item')?.parentElement || body;
            break;
          }
          cur = cur.parentElement;
        }
        if (sec) break;
      }
    }

    if (!sec || !hdr || !body) return;
    sec.dataset.gchNbSec = '1';
    hdr.dataset.gchNbHdr = '1';
    body.dataset.gchNbBody = '1';
    if (list) list.dataset.gchNbList = '1';

    const toggleNb = (e) => {
      if (!hasLeftLayoutMods()) return;
      e.preventDefault();
      e.stopPropagation();
      CFG.navNbCompact = !CFG.navNbCompact;
      GM_setValue('navNbCompact', CFG.navNbCompact);
      applyLeftSidebarLayout();
    };

    MM.nbSpoilerBtn = document.createElement('button');
    MM.nbSpoilerBtn.id = 'gch-nb-spoiler-btn';
    MM.nbSpoilerBtn.className = 'gch-left-spoiler-btn';
    MM.nbSpoilerBtn.type = 'button';
    MM.nbSpoilerBtn.appendChild(makeSvg(CFG.navNbCompact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP, 15, 2));
    MM.nbSpoilerBtn.addEventListener('click', toggleNb);
    hdr.appendChild(MM.nbSpoilerBtn);

    if (hdr.dataset.gchNbClick !== '1') {
      hdr.dataset.gchNbClick = '1';
      hdr.addEventListener('click', (e) => {
        if (!hasLeftLayoutMods()) return;
        if (e.target.closest('button, a') && !e.target.closest('#gch-nb-spoiler-btn')) return;
        toggleNb(e);
      });
    }
    updateNbSpoilerButton();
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
        canStart: () => hasLeftLayoutMods() && !sidenav.classList.contains('collapsed'),
        getStartW: () => sidenav.getBoundingClientRect().width,
        onStart: () => document.body?.classList.add('gch-left-resizing', 'gch-left-w'),
        onMove: (startW, dx) => {
          const nextW = Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), Math.round(startW + dx)));
          CFG.savedLeftWidth = nextW;
          document.documentElement.style.setProperty('--gch-left-w', `${nextW}px`);
          document.body?.classList.toggle('gch-left-narrow', nextW < NARROW_LEFT_THRESHOLD);
        },
        onEnd: () => {
          document.body?.classList.remove('gch-left-resizing');
          GM_setValue('leftWidth', CFG.savedLeftWidth);
          syncUsageWidth(); if (CFG.wideChat) unclampChatLayout();
        },
        onReset: () => {
          CFG.savedLeftWidth = 0; GM_setValue('leftWidth', 0);
          applyLeftSidebarLayout(); syncUsageWidth(); if (CFG.wideChat) unclampChatLayout();
        },
      }));
    }

    const topList = sidenav.querySelector('.top-action-list');
    if (topList && !topList.querySelector('#gch-top-spoiler-btn')) {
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
        applyLeftSidebarLayout();
      });
      topList.appendChild(MM.topSpoilerBtn);
      updateTopSpoilerButton();
    }

    ensureNotebooksSpoiler(sidenav);
    ensureRelocatedLeftButtons(sidenav);
  }

  function shiftTopRightControls(dockW, force = false) {
    if (!dockW || !document.body?.classList.contains('gch-docked')) return;
    if (MM.topRightDone && !force && document.querySelector('[data-gch-tr-shift="1"]')) return;

    const edge = window.innerWidth - dockW - 4;
    const stopTags = new Set(['BODY', 'MAIN', 'CHAT-APP', 'CHAT-WINDOW', 'BARD-SIDENAV-CONTENT', 'SIDE-NAVIGATION-V2']);
    const candidates = document.querySelectorAll(
      'top-bar-actions button, .top-bar button, .boqOnegoogleliteOgbOneGoogleBar a, chat-window > :not(chat-window-content):not(input-container) button'
    );
    let foundAny = false;

    for (const el of candidates) {
      if (el.closest('#gch-minimap, #gch-reopen-btn, .gch-u-edge, bard-sidenav, #chat-history, [data-gch-tr-shift="1"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.top < -4 || r.top > 76 || r.right <= edge) continue;

      let target = el;
      while (target.parentElement && !stopTags.has(target.parentElement.tagName)) {
        const pr = target.parentElement.getBoundingClientRect();
        if (pr.width > 0 && pr.width <= 320 && pr.height > 0 && pr.height <= 80 && pr.top < 76) target = target.parentElement;
        else break;
      }
      target.dataset.gchTrShift = '1';
      foundAny = true;
    }
    if (foundAny) MM.topRightDone = true;
  }

  function collectConstrained(el, baseWidth, skipPad, ops) {
    if (!el || SKIP_UNCLAMP_TAGS.has(el.tagName)) return;
    if (el.dataset.gchWideChecked === '1') return;
    const cs = getComputedStyle(el);
    if (cs.display === 'inline') return;
    const r = el.getBoundingClientRect();

    let unclamp = false; let unpad = false; let ungrid = '';
    if (cs.maxWidth !== 'none' || (r.width > 120 && r.width < baseWidth - 80)) unclamp = true;
    if (!skipPad) {
      const pl = parseFloat(cs.paddingLeft) || 0;
      const pr = parseFloat(cs.paddingRight) || 0;
      if (pl > 40 || pr > 40) unpad = true;
    }
    if (cs.display === 'grid' && cs.gridTemplateColumns && cs.gridTemplateColumns !== 'none') {
      const cols = cs.gridTemplateColumns.split(' ').map(parseFloat).filter((n) => Number.isFinite(n));
      if (cols.length >= 3) ungrid = '1';
      else if (cols.length === 2 && cols[0] <= 80 && cols[1] < baseWidth - 140) ungrid = '2';
      else if (cols.length >= 1 && Math.max(...cols) < baseWidth - 60) ungrid = '1';
    }
    ops.push([el, unclamp, unpad, ungrid]);
  }

  function unclampChatLayout(focusTurn = null) {
    if (!CFG.wideChat || !MM.scrollerEl) return;
    const history = document.getElementById('chat-history');
    const targets = [];
    if (focusTurn && focusTurn.dataset.gchWideDone !== '1') targets.push(focusTurn);
    else if (!focusTurn) {
      const lastTurn = MM.scrollerEl.querySelector('.conversation-container:last-of-type:not([data-gch-wide-done="1"])');
      if (lastTurn) targets.push(lastTurn);
    }
    const needHist = Boolean(history && history !== MM.scrollerEl && history.dataset.gchWideChecked !== '1');
    const needScroller = MM.scrollerEl.dataset.gchWideChecked !== '1';
    if (!targets.length && !needHist && !needScroller) return;

    const baseWidth = MM.scrollerEl.clientWidth - 48;
    if (baseWidth < 240) return;

    const ops = [];
    const seen = new Set();
    const visit = (el, skipPad) => {
      if (!el || seen.has(el)) return;
      seen.add(el);
      collectConstrained(el, baseWidth, skipPad, ops);
    };

    if (needHist) visit(history, false);
    if (needScroller) visit(MM.scrollerEl, true);

    const markedTurns = [];
    for (const turn of targets) {
      const probe = turn.querySelector('model-response .markdown-main-panel p, model-response .markdown-main-panel ul, model-response .markdown-main-panel');
      if (!probe) continue;
      let el = probe;
      while (el && el !== MM.scrollerEl && el !== document.body) {
        visit(el, false);
        el = el.parentElement;
      }
      markedTurns.push(turn);
    }

    for (const [el, unclamp, unpad, ungrid] of ops) {
      el.dataset.gchWideChecked = '1';
      if (unclamp) el.dataset.gchUnclamp = '1';
      if (unpad) el.dataset.gchUnpad = '1';
      if (ungrid) el.dataset.gchUngrid = ungrid;
    }
    for (const turn of markedTurns) turn.dataset.gchWideDone = '1';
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
    if (!prevTurn?.images?.length) return liveTurn;
    const nextImgs = [...(liveTurn.images || [])];
    for (const im of prevTurn.images) {
      if (im?.hash && !nextImgs.some((x) => x.hash === im.hash && x.role === im.role)) nextImgs.push(im);
    }
    return { ...liveTurn, images: nextImgs, i: Math.max(liveTurn.i || 0, nextImgs.length) };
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
    return `${tr.id}:${isLive ? 1 : 0}:${tr.missing ? 1 : 0}:${tr._qh}:${tr._ah}:${tr.i || 0}:${tr.v || 0}:${tr.images?.length || 0}:${fSig}:${tr.genSec || 0}:${tr.genModel || ''}`;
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

      const isLastLive = i === lastLiveIdxInLive;
      if ((allowQEdit || allowAEdit) && P && !P.missing && !P._legacy && !isEmptyGhostTurn(P)) {
        ensureTurnHashes(P);
        ensureTurnHashes(finalL);
        const qEdited = allowQEdit && !isPromptPlaceholder(P.qFull) && liveHasQ && P._qh !== finalL._qh && !isMentionOnlyDiff(P.qFull, finalL.qFull);
        const sameGenDraft = Boolean(isLastLive && settlingLastTurn && U.gen?.start && (P.ts || 0) >= U.gen.start - 1000);
        const aEdited = allowAEdit && !sameGenDraft && (P.aFull || '').length > 15 && !isGenPlaceholder(P.aFull) && liveHasAnswer && P._ah !== finalL._ah && !isStreamingContinuation(P, finalL);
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
    let id = item.dataset.conversationId?.replace(/^c_/, '') || '';
    if (!id) {
      const href = item.querySelector('a[href]')?.getAttribute('href') || '';
      id = getChatId(href) || '';
    }
    return id;
  }

  function getNavItemTitle(item) {
    if (!item) return '';
    const titleEl = item.querySelector('.title-text');
    const txt = (titleEl?.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt) return txt;
    const a = item.querySelector('a[aria-label], button[aria-label]');
    return (a?.getAttribute('aria-label') || item.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
  }

  function getCurrentChatTitle(chatId) {
    if (chatId) {
      const byAttr = document.querySelector(`bard-sidenav gem-nav-list-item[data-conversation-id="c_${chatId}"]`);
      if (byAttr) {
        const title = getNavItemTitle(byAttr);
        if (title) return title;
      }
      for (const item of document.querySelectorAll(NAV_CONV_SEL)) {
        if (getNavItemChatId(item) === chatId) {
          const title = getNavItemTitle(item);
          if (title) return title;
        }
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

  function syncNavCards(liveChatId = '', liveCount = 0, force = false) {
    const active = CFG.navCardMode > 0;
    document.body?.classList.toggle('gch-nav-cards', active);
    document.body?.classList.toggle('gch-nav-gray', CFG.navCardMode === 2);
    if (!active) return;

    const navItems = document.querySelectorAll(NAV_CONV_SEL);
    const navSig = `${CFG.navCardMode}:${VAULT.ready ? 1 : 0}:${navItems.length}:${liveChatId}:${liveCount}:${VAULT.metaMap.size}`;
    if (!force && navSig === MM.lastNavSig) return;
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

      if (count > 0) {
        delete item.dataset.gchUncached;
        const tier = countTier(count);
        if (item.dataset.gchTier !== tier) item.dataset.gchTier = tier;
        const cntStr = String(count);
        if (item.style.getPropertyValue('--gch-cnt') !== cntStr) item.style.setProperty('--gch-cnt', cntStr);
        const bwPct = `${Math.min(100, Math.round(12 + (Math.min(count, 45) - 1) * (88 / 44)))}%`;
        if (item.style.getPropertyValue('--gch-bw-pct') !== bwPct) item.style.setProperty('--gch-bw-pct', bwPct);
      } else {
        delete item.dataset.gchTier;
        item.style.removeProperty('--gch-cnt');
        item.style.removeProperty('--gch-bw-pct');
        if (VAULT.ready) item.dataset.gchUncached = '1';
        else delete item.dataset.gchUncached;
      }
    }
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

  function syncTurnOpenClass(block) {
    const turn = block.closest('.conversation-container');
    if (turn) turn.classList.toggle('gch-has-open', Boolean(turn.querySelector('code-block[data-gch-open="1"]')));
  }

  function updateToggleAllButton() {
    if (!MM.toggleAllBtn) return;
    const blocks = Array.from(document.querySelectorAll('code-block:not([data-gch-short="1"])'));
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
    syncTurnOpenClass(block);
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
    if (!forceRecalc && !isStreamingBlock && block.dataset.gchDone === '1') return true;
    const code = block.querySelector('pre code[data-test-id="code-content"], pre code');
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

    const header = block.querySelector('.code-block-decoration');
    const buttonsBox = header?.querySelector('.buttons');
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
      const copyBtn = buttonsBox.querySelector('[data-test-id="gem-copy-button"], .copy-button');
      buttonsBox.insertBefore(btn, copyBtn || buttonsBox.firstChild);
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

    const container = pre.parentElement;
    if (container && !container.querySelector('.gch-expand-zone')) {
      const zone = document.createElement('div');
      zone.className = 'gch-expand-zone';
      zone.appendChild(makeSvg(ICON_CHEVRON_DOWN, 20, 2));
      zone.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (block.dataset.gchOpen !== '1') toggleCodeBlock(block);
      });
      container.appendChild(zone);
    }

    updateCodeBlockUI(block, block.dataset.gchOpen === '1', lines);
    if (!isStreamingBlock) block.dataset.gchDone = '1';
    return true;
  }

  function processUserQuery(uqc, forceRecalc = false) {
    if (!uqc) return;
    if (!forceRecalc && uqc.dataset.gchQDone === '1') return;
    const qText = uqc.querySelector('.query-text');
    if (!qText) return;
    if (!qText.classList.contains('collapsed')) {
      uqc.dataset.gchQDone = '1';
      return;
    }
    if (forceRecalc) delete uqc.dataset.gchQFit;
    if (qText.clientHeight === 0) return;

    if (!MM.measuredQueryLH) {
      const cs = getComputedStyle(qText);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45;
      if (lh > 10 && lh < 60) {
        MM.measuredQueryLH = lh;
        updateCollapsedHeightVar();
      }
    }

    if (qText.scrollHeight <= qText.clientHeight + 4) uqc.dataset.gchQFit = '1';
    else delete uqc.dataset.gchQFit;
    uqc.dataset.gchQDone = '1';
  }

  function extractGeneratedFileText(previewEl) {
    const content = previewEl?.querySelector('.content');
    if (!content) return null;
    const pre = content.querySelector('pre.text-content, pre');
    if (pre) return pre.textContent || '';
    const grid = content.querySelector('table.sheet-grid');
    if (grid) {
      const rows = [];
      for (const tr of grid.querySelectorAll('tr')) {
        const cells = Array.from(tr.querySelectorAll('th, td'), (c) => (c.textContent || '').replace(/\s+/g, ' ').trim());
        if (cells.length) rows.push(cells.join('\t'));
      }
      return rows.join('\n');
    }
    return null;
  }

  function updateGeneratedFileLineMeta(preview) {
    const titleBar = preview.querySelector('.title-container');
    if (!titleBar) return;
    const text = extractGeneratedFileText(preview);
    if (!text) {
      preview.dataset.gchLinesPending = '1';
      return;
    }
    const lenStr = String(text.length);
    let meta = titleBar.querySelector('.gch-file-meta');
    if (meta && preview.dataset.gchFileLen === lenStr) {
      delete preview.dataset.gchLinesPending;
      return;
    }
    preview.dataset.gchFileLen = lenStr;
    delete preview.dataset.gchLinesPending;
    const lines = countLines(text);
    preview.dataset.gchFileLines = String(lines);
    const truncated = Boolean(preview.querySelector('.content .text-truncated'));
    if (!meta) {
      meta = document.createElement('span');
      meta.className = 'gch-file-meta';
      const wrap = titleBar.querySelector('.title-wrapper');
      if (wrap) wrap.appendChild(meta);
      else {
        const anchor = titleBar.querySelector('.gch-file-copy-btn, gem-button, gem-icon-button');
        if (anchor) titleBar.insertBefore(meta, anchor);
        else titleBar.appendChild(meta);
      }
    }
    meta.textContent = truncated ? `· ≥ ${formatLines(lines)}` : `· ${formatLines(lines)}`;
    const parentTurn = preview.closest(TURN_SEL);
    const curItem = parentTurn ? MM.itemsById.get(parentTurn.id) : null;
    if (curItem && (!Array.isArray(curItem.f) || !curItem.f.length || curItem.f.some(([k]) => k === 'FILE'))) {
      scheduleSync();
    }
  }

  function processGeneratedFilePreviews(root = document) {
    if (!root?.querySelectorAll) return;
    const previews = root.querySelectorAll(FILE_PREVIEW_PENDING_SEL);
    for (const preview of previews) {
      const titleBar = preview.querySelector('.title-container');
      const content = preview.querySelector('.content');
      if (!titleBar || !content || content.querySelector('.pages')) continue;
      if (!content.querySelector('pre.text-content, pre, table.sheet-grid')) continue;

      if (!titleBar.querySelector('.gch-file-copy-btn')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gch-file-copy-btn';
        btn.title = t('copyFileTip');
        btn.setAttribute('aria-label', btn.title);
        const iconSvg = makeSvg(ICON_COPY, 16, 1.85);
        const labelEl = document.createElement('span');
        labelEl.textContent = t('copyFile');
        btn.append(iconSvg, labelEl);

        let resetTimer = 0;
        btn.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const text = extractGeneratedFileText(preview);
          if (text === null) return;
          await copyToClipboard(text);
          const truncated = Boolean(preview.querySelector('.content .text-truncated'));
          setStatus(t(truncated ? 'toastFileCopiedTrunc' : 'toastFileCopied'), 2400);
          btn.classList.add('gch-copied');
          const path = iconSvg.querySelector('path');
          if (path) path.setAttribute('d', ICON_CHECK);
          labelEl.textContent = t('fileCopied');
          clearTimeout(resetTimer);
          resetTimer = setTimeout(() => {
            btn.classList.remove('gch-copied');
            if (path) path.setAttribute('d', ICON_COPY);
            labelEl.textContent = t('copyFile');
          }, 1500);
        });

        const anchor = titleBar.querySelector('gem-button[fonticonname="file_export"], gem-button, gem-icon-button');
        if (anchor) titleBar.insertBefore(btn, anchor);
        else titleBar.appendChild(btn);
      }
      preview.dataset.gchCopy = '1';
      updateGeneratedFileLineMeta(preview);
    }
  }

  // --- 7. Full Turn Extraction, Minimap, History Mode + Search, Reader 1-2-3 FSM & Two-Step Trash ---
  function getScroller() {
    return document.querySelector('infinite-scroller[data-test-id="chat-history-container"]')
      || document.querySelector('#chat-history');
  }

  function hasLiveChat() {
    return Boolean(getChatId() && getScroller() && document.querySelectorAll('#chat-history .conversation-container[id]').length > 0);
  }

  function getActualScrollHost(base = null) {
    const list = [
      base,
      document.querySelector('infinite-scroller[data-test-id="chat-history-container"]'),
      document.querySelector('#chat-history'),
      base?.parentElement,
    ].filter(Boolean);
    for (const el of list) {
      if (el.scrollHeight > el.clientHeight + 8) {
        const ov = getComputedStyle(el).overflowY;
        if (ov === 'auto' || ov === 'scroll' || ov === 'overlay') return el;
      }
    }
    return list[0] || null;
  }

  function hasHistorySpinner(host) {
    const scope = host?.closest('chat-window-content') || host || document;
    for (const sp of scope.querySelectorAll('mat-progress-spinner, [role="progressbar"], .loading-history-spinner')) {
      if (sp.closest('bard-sidenav, #gch-minimap, .gch-u-edge')) continue;
      const r = sp.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return true;
    }
    return false;
  }

  function nudgeScrollToTop(host, aggressive = false) {
    if (!host) return;
    const maxScroll = Math.max(0, host.scrollHeight - host.clientHeight);
    if (aggressive && maxScroll > 40 && host.scrollTop <= 4) {
      host.scrollTop = Math.min(140, Math.max(40, Math.floor(maxScroll * 0.12)));
      host.dispatchEvent(new Event('scroll', { bubbles: false }));
      requestAnimationFrame(() => {
        if (!host.isConnected) return;
        host.scrollTop = 0;
        host.dispatchEvent(new Event('scroll', { bubbles: false }));
        host.dispatchEvent(new WheelEvent('wheel', { deltaY: -360, bubbles: true, cancelable: true }));
      });
    } else {
      host.scrollTop = 0;
      host.dispatchEvent(new Event('scroll', { bubbles: false }));
      host.dispatchEvent(new WheelEvent('wheel', { deltaY: -360, bubbles: true, cancelable: true }));
    }
  }

  const SKIP_MD_TAGS = new Set([
    'SOURCES-CAROUSEL-INLINE', 'SOURCES-LIST', 'LINK-BLOCK', 'MESSAGE-ACTIONS',
    'RESPONSE-CONTAINER-HEADER', 'FREEMIUM-RAG-DISCLAIMER', 'MODEL-RESPONSE-DISCLAIMERS',
    'SENSITIVE-MEMORIES-BANNER', 'SOURCE-FOOTNOTE', 'CITATION-PILL', 'SOURCE-INLINE-CHIP',
  ]);

  function textWithoutWidgets(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += n.nodeValue;
      else if (n.nodeType === 1 && !SKIP_MD_TAGS.has(n.tagName) && n.tagName !== 'CODE-BLOCK' && n.tagName !== 'RESPONSE-ELEMENT') {
        out += textWithoutWidgets(n);
      }
    }
    return out;
  }

  function extractResponsePreview(md) {
    if (!md) return '';
    const parts = [];
    let total = 0;
    for (const child of md.children) {
      if (child.tagName === 'RESPONSE-ELEMENT' || SKIP_MD_TAGS.has(child.tagName)) continue;
      if (child.tagName === 'UL' || child.tagName === 'OL') {
        const raw = child.textContent.trim();
        if (/\[[QAZ]\]/.test(raw)) continue;
        const lis = Array.from(child.querySelectorAll(':scope > li'))
          .map((li) => textWithoutWidgets(li).replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        for (const li of lis) {
          parts.push(`• ${li}`);
          total += li.length + 3;
          if (total >= MAX_REPLY_PREVIEW) break;
        }
      } else {
        const s = textWithoutWidgets(child).replace(/\s+/g, ' ').trim();
        if (!s || /^(Неопредел[ёе]нность|Uncertainty):/i.test(s)) continue;
        parts.push(s);
        total += s.length + 1;
      }
      if (total >= MAX_REPLY_PREVIEW) break;
    }
    const out = parts.join('\n') || textWithoutWidgets(md).replace(/\s+/g, ' ').trim();
    return out.length > MAX_REPLY_PREVIEW ? `${out.slice(0, MAX_REPLY_PREVIEW - 1).trimEnd()}…` : out;
  }

  function extractFullResponseMarkdown(md) {
    if (!md) return '';
    const blocks = [];
    const walk = (node) => {
      if (node.nodeType === 3) {
        const s = (node.nodeValue || '').trim();
        if (s) blocks.push(s);
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (SKIP_MD_TAGS.has(tag)) return;
      const fenceCode = (cb) => {
        const lang = (cb.querySelector('.code-block-decoration > span')?.textContent || '').trim();
        const raw = (cb.querySelector('pre code')?.textContent || '').replace(/\n$/, '');
        return `\`\`\`${lang}\n${raw}\n\`\`\``;
      };
      if (tag === 'CODE-BLOCK') { blocks.push(fenceCode(node)); return; }
      if (tag === 'RESPONSE-ELEMENT') { const cb = node.querySelector('code-block'); if (cb) walk(cb); return; }
      if (tag === 'UL' || tag === 'OL') {
        const lines = [];
        Array.from(node.querySelectorAll(':scope > li')).forEach((li, idx) => {
          const prefix = tag === 'OL' ? `${idx + 1}. ` : '• ';
          const s = textWithoutWidgets(li).replace(/\s+/g, ' ').trim();
          if (s) lines.push(prefix + s);
          li.querySelectorAll('code-block').forEach((cb) => lines.push(fenceCode(cb)));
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
      if (node.querySelector('code-block')) {
        for (const ch of node.childNodes) walk(ch);
        return;
      }
      const txt = textWithoutWidgets(node).trim();
      if (!txt) return;
      if (/^H[1-6]$/.test(tag)) blocks.push(`${'#'.repeat(Number(tag[1]))} ${txt}`);
      else if (tag === 'BLOCKQUOTE') blocks.push(`> ${txt}`);
      else blocks.push(txt);
    };

    for (const child of md.children) walk(child);
    return blocks.join('\n\n').trim() || textWithoutWidgets(md).trim();
  }

  function extractPromptNodeText(node) {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    if (node.classList?.contains('screen-reader-user-query-label') || node.classList?.contains('cdk-visually-hidden')) return '';
    if (node.dataset?.atMentionChip === 'true' || node.classList?.contains('query-mention-chip')) {
      const lbl = (node.querySelector('.query-mention-chip-title')?.textContent || node.textContent || '').trim();
      if (!lbl) return '';
      return lbl.startsWith('@') ? lbl : `@${lbl}`;
    }
    let out = '';
    for (const ch of node.childNodes) out += extractPromptNodeText(ch);
    return out;
  }

  function extractPromptFull(turnEl) {
    const qLines = turnEl.querySelectorAll('user-query .query-text-line');
    if (qLines.length) {
      const joined = Array.from(qLines, (n) => extractPromptNodeText(n).trimEnd()).join('\n').trim();
      if (joined) return joined;
    }
    const qBox = turnEl.querySelector('user-query .query-text');
    if (qBox) {
      const txt = extractPromptNodeText(qBox).replace(/^(Ваш запрос|Your prompt)\s*/i, '').trim();
      if (txt) return txt;
    }
    const fileLabels = [];
    turnEl.querySelectorAll('user-query .file-preview-container [data-test-id="filename-label"]').forEach((el) => {
      const s = (el.textContent || '').trim();
      if (s && !fileLabels.includes(s)) fileLabels.push(s);
    });
    return fileLabels.join(', ');
  }

  function extractUserMediaCount(turnEl) {
    const uq = turnEl?.querySelector('user-query');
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
    uq.querySelectorAll('.file-preview-container [aria-label], .file-preview-container [title]').forEach((el) => {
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
      if (el.closest('user-query')) userV++;
      else modelV++;
    };

    turnEl.querySelectorAll(VIDEO_NODE_SEL).forEach((el) => {
      if (!el.closest(MEDIA_EXCLUDE_SEL)) addVideoRoot(el);
    });
    turnEl.querySelectorAll('user-query .file-preview-container [aria-label], user-query .file-preview-container [title]').forEach((el) => {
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

      const role = img.closest('user-query') ? 'user' : 'model';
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
      } else if (queueImages && chatId && turnId) {
        pendingJobs.push({ src, role, alt });
      }
    });

    return { i: userI + modelI, v: userV + modelV, userI, userV, modelI, modelV, images: knownImages, pendingJobs };
  }

  function inferAttachmentType(el) {
    const typeEl = el.querySelector('.file-type-lr');
    const rawType = (typeEl?.textContent || '').replace(/\s+/g, '').trim().toUpperCase();
    if (rawType && rawType.length <= 6) return rawType;

    const nameEl = el.querySelector('.title[title], .file-name-lr[title], .title, .file-name-lr');
    const fileName = (nameEl?.getAttribute('title') || nameEl?.textContent || '').trim();
    const extMatch = fileName.match(/\.([a-zA-Z0-9]{1,6})$/);
    if (extMatch) return extMatch[1].toUpperCase();

    const icon = el.querySelector('img.file-icon, img.file-icon-lr');
    const src = icon?.getAttribute('src') || '';
    const alt = (icon?.getAttribute('alt') || '').trim();
    const altType = alt.match(/\b(PDF|CSV|XLSX|XLS|DOCX|DOC|PPTX|PPT|ZIP|JSON|HTML|XML|TXT|MD|JS|TS|PY|SQL|PNG|JPG|SVG)\b/i);
    if (altType) return altType[1].toUpperCase();
    if (/\/pdf\b/i.test(src) || el.querySelector('.pages')) return 'PDF';
    if (/spreadsheet|sheet|csv/i.test(src) || el.querySelector('table.sheet-grid')) return 'SHEET';
    if (/document|word/i.test(src)) return 'DOC';
    if (/presentation|slides/i.test(src)) return 'PPT';
    if (/zip|archive/i.test(src)) return 'ZIP';
    if (/text\/code/i.test(src)) return 'CODE';
    if (/text\/plain/i.test(src)) return 'TXT';
    return 'FILE';
  }

  function extractReplyAttachments(turnEl) {
    const resp = turnEl.querySelector('model-response');
    if (!resp) return [];
    const counts = new Map();
    const seen = new Set();
    const addNode = (el) => {
      for (const prev of seen) if (prev.contains(el) || el.contains(prev)) return;
      seen.add(el);
      const kind = inferAttachmentType(el);
      counts.set(kind, (counts.get(kind) || 0) + 1);
    };
    resp.querySelectorAll('generated-file').forEach(addNode);
    resp.querySelectorAll('generated-file-senna-preview').forEach(addNode);
    return Array.from(counts.entries()).slice(0, 6);
  }

  function extractTurnData(turnEl, isStreamingTurn, chatId = '') {
    const id = turnEl.id;
    if (!id) return null;

    const codeNodes = turnEl.querySelectorAll('code-block');
    const replyFiles = extractReplyAttachments(turnEl);
    const fileSig = replyFiles.length ? replyFiles.map(([k, n]) => `${k}:${n}`).join(',') : '';
    const imgCountRaw = turnEl.querySelectorAll('img').length;
    const vidCountRaw = turnEl.querySelectorAll('video, iframe').length;
    const md = turnEl.querySelector('model-response message-content .markdown');
    const mdKids = md ? md.childElementCount : 0;
    const qBox = turnEl.querySelector('user-query .query-text');
    const qRaw = qBox ? (qBox.textContent || '') : '';
    const qMentions = qBox ? qBox.querySelectorAll('[data-at-mention-chip="true"], .query-mention-chip').length : 0;
    const mdLen = md ? (md.textContent || '').length : 0;
    const mdFirst = md?.firstElementChild?.textContent || '';
    const mdLast = md?.lastElementChild?.textContent || '';
    const memoKey = `${mdKids}|${mdLen}|${codeNodes.length}|${fileSig}|${imgCountRaw}|${vidCountRaw}|${qMentions}|${qRaw.length}:${edgeSample(qRaw)}|${mdFirst.length}:${edgeSample(mdFirst)}|${mdLast.length}:${edgeSample(mdLast)}`;

    const cached = MM.turnMemo.get(turnEl);
    if (!isStreamingTurn && cached && cached.key === memoKey) {
      return cached.data;
    }

    const qFull = extractPromptFull(turnEl);
    const cleanQ = qFull.replace(/\s+/g, ' ').slice(0, MAX_PROMPT_PREVIEW);
    const aShort = extractResponsePreview(md);
    const aFull = extractFullResponseMarkdown(md);

    const cShort = [];
    codeNodes.forEach((cb) => {
      if (cShort.length >= 4) return;
      const lang = (cb.querySelector('.code-block-decoration > span')?.textContent || 'code').trim().slice(0, 12);
      const lines = Number(cb.dataset.gchLines) || countLines(cb.querySelector('pre code')?.textContent || '');
      if (lines > 0) cShort.push([lang, lines]);
    });

    const isBusyTurn = Boolean(turnEl.querySelector('[aria-busy="true"]'));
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
      MM.reopenBtn.classList.add('gch-visible');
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
    MM.reopenBtn.classList.remove('gch-visible');
    if (dockIntoApp) shiftTopRightControls(width);
    syncUsageWidth();
    updateMinimapLayout();
  }

  function setSidebarCollapsed(collapsed) {
    if (collapsed) {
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
    const fenceRe = /```([^\n`]*)\n([\s\S]*?)```/g;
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
      if (m.index > last) addProse(raw.slice(last, m.index));
      const lang = (m[1] || 'code').trim();
      const codeStr = (m[2] || '').replace(/\n$/, '');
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

  function showReaderPopup(turn, indexNum, totalNum, pinned, isChatPreview = false) {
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
    if (!HIST.pinnedTurnId) return;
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

    frag.append(expBtn, impBtn);
    MM.histBarEl.replaceChildren(frag);
  }

  async function openHistoryChat(chatId) {
    if (!chatId) return;
    unpin();
    HIST.chatId = chatId;
    HIST.view = 'turns';
    const rec = await loadChatFromVault(chatId);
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
    unpin();
    closeTrashMenu();
    HIST.mode = true;
    CFG.sidebarCollapsed = false;
    GM_setValue('sidebarCollapsed', false);

    try { await openVaultDb(); } catch {}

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
        MM.lastRenderSig = '';
        if (HIST.mode) {
          if (HIST.view === 'turns' && HIST.chatId === targetId) {
            HIST.view = 'chats';
            HIST.chatId = '';
          }
          if (HIST.query.trim() && HIST.view === 'chats') runHistoryChatSearch(HIST.query);
          else renderHistorySidebar();
        } else {
          syncPage(false, true);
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
        syncPage(false, true);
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
          showReaderPopup(hit.turn, hit.idx || 1, hit.total || 1, false, true);
          return;
        }
        const memChat = VAULT.chatMem.get(id);
        if (memChat?.turns?.length) {
          const visible = visibleTurns(memChat.turns);
          if (visible.length) {
            showReaderPopup(visible[visible.length - 1], visible.length, visible.length, false, true);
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
        showReaderPopup(synthTurn, meta.count || 1, meta.count || 1, false, true);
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
    const top = Math.max(12, Math.min(window.innerHeight - tipH - 12, iRect.top));
    MM.tipEl.style.right = 'auto';
    MM.tipEl.style.left = `${Math.round(navRect.right + 10)}px`;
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
    const fully = Boolean(meta?.fullyIndexed);
    const likelyPartial = Boolean(
      chatId && !HIST.mode && !MM.activeHistoryJob && !MM.batchIndexJob && !fully && (domCount >= 10 || totalVisible >= 10)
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
        shiftTopRightControls(CFG.savedWidth, true);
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
        document.querySelectorAll('code-block[data-gch-done="1"]').forEach((b) => { delete b.dataset.gchDone; });
        document.querySelectorAll('user-query-content').forEach((uqc) => { delete uqc.dataset.gchQDone; delete uqc.dataset.gchQFit; });
        syncPage(true);
      },
    });
    MM.toggleAllBtn = makeCtrlBtn({
      icon: ICON_EXPAND, iconSize: 14, stroke: 1.9,
      onClick: () => {
        document.querySelectorAll('code-block:not([data-gch-done="1"])').forEach((b) => processCodeBlock(b, false, false));
        const blocks = Array.from(document.querySelectorAll('code-block:not([data-gch-short="1"])'));
        const openAll = blocks.some((b) => b.dataset.gchOpen !== '1');
        blocks.forEach((b) => {
          if (openAll) b.dataset.gchOpen = '1'; else delete b.dataset.gchOpen;
          syncTurnOpenClass(b); updateCodeBlockUI(b, openAll, Number(b.dataset.gchLines) || 0);
        });
        updateToggleAllButton(); scheduleScrollIndicator();
      },
    });
    MM.wideBtn = makeCtrlBtn({
      icon: ICON_WIDE, stroke: 1.9,
      onClick: () => {
        CFG.wideChat = !CFG.wideChat; GM_setValue('wideChat', CFG.wideChat);
        document.body?.classList.toggle('gch-wide', CFG.wideChat); updateWideButton();
        if (CFG.wideChat) unclampChatLayout();
        document.querySelectorAll('user-query-content').forEach((uqc) => { delete uqc.dataset.gchQDone; processUserQuery(uqc, true); });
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
        if (MM.boundSidenavEl) ensureLeftSidebarControls(MM.boundSidenavEl); else applyLeftSidebarLayout();
        syncUsageWidth(); if (CFG.wideChat) unclampChatLayout();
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
    return MM.reopenBtn;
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

  function smoothScrollToElement(el, flash = true) {
    cancelJumpAnim();
    const scroller = getActualScrollHost(MM.scrollerEl);
    if (!scroller) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (CFG.wideChat && el.classList.contains('conversation-container')) unclampChatLayout(el);
    if (flash) el.classList.add('gch-flash');

    let rafId = 0; let settleTimer = 0; let flashTimer = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const stop = () => {
      cancelAnimationFrame(rafId); clearTimeout(settleTimer); clearTimeout(flashTimer);
      scroller.removeEventListener('wheel', stop);
      scroller.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', stop);
      if (flash) el.classList.remove('gch-flash');
      if (MM.jumpAnimCancel === stop) MM.jumpAnimCancel = null;
    };
    MM.jumpAnimCancel = stop;

    scroller.addEventListener('wheel', stop, { once: true, passive: true });
    scroller.addEventListener('pointerdown', stop, { once: true, passive: true });
    window.addEventListener('keydown', stop, { once: true, passive: true });

    const getDelta = () => el.getBoundingClientRect().top - (scroller.getBoundingClientRect().top + 12);
    const finish = () => {
      if (CFG.wideChat && el.classList.contains('conversation-container')) unclampChatLayout(el);
      settleTimer = setTimeout(() => {
        if (!el.isConnected) return;
        const rem = getDelta();
        if (Math.abs(rem) > 4) scroller.scrollTop += rem;
        scheduleScrollIndicator();
      }, 130);
      flashTimer = setTimeout(stop, flash ? 900 : 180);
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
    const nodes = document.querySelectorAll('#chat-history .conversation-container[id]');
    return { count: nodes.length, firstId: nodes[0]?.id || '' };
  }

  async function scrollHistoryToTop({ host, maxAttempts, maxStagnant, sleep, shouldStop, onTick }) {
    let prev = readDomHistoryState();
    let stagnant = 0;
    let attempts = 0;
    nudgeScrollToTop(host, true);
    while (!shouldStop()) {
      await sleep(650);
      if (shouldStop()) return { count: prev.count, completed: false, stopped: true };
      const curHost = getActualScrollHost(getScroller()) || host;
      const cur = readDomHistoryState();
      if (cur.count > prev.count || (cur.firstId && cur.firstId !== prev.firstId)) {
        prev = cur;
        stagnant = 0;
        syncPage(false, false, false, true);
      } else if (!hasHistorySpinner(curHost) && cur.count > 0 && curHost.scrollTop <= 4) {
        stagnant++;
      } else {
        stagnant = 0;
      }
      if (onTick && onTick(cur.count) === true) return { count: cur.count, completed: false, stopped: true };
      if (++attempts > maxAttempts || stagnant >= maxStagnant) {
        return { count: cur.count, completed: stagnant >= maxStagnant, stopped: false };
      }
      nudgeScrollToTop(curHost, stagnant >= 1);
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
      maxAttempts: 45,
      maxStagnant: 6,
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
        const uqc = el.querySelector('user-query-content');
        if (uqc) processUserQuery(uqc, false);
        el.querySelectorAll('code-block:not([data-gch-done="1"])').forEach((cb) => processCodeBlock(cb, false, false));
        extractTurnData(el, false, chatId);
      }
      if (i < els.length) await new Promise((r) => requestAnimationFrame(r));
    }
  }

  function indexFullChat() {
    MM.scrollerEl = getScroller();
    if (!MM.scrollerEl) return;

    const returnId = MM.activeTurnId || MM.scrollerEl.querySelector('.conversation-container[id]:last-of-type')?.id || '';
    runHistoryLoader({
      kind: 'index',
      maxAttempts: 90,
      maxStagnant: 6,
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
    MM.batchIndexJob.stop();
    MM.batchIndexJob = null;
    MM.indexAllBtn?.classList.remove('gch-busy');
    if (!silent) setStatus(t('stopped'), 2000);
  }

  function findSidebarLinkByChatId(id) {
    const byAttr = document.querySelector(`bard-sidenav gem-nav-list-item[data-conversation-id="c_${id}"] a[href]`);
    if (byAttr) return byAttr;
    for (const a of document.querySelectorAll('bard-sidenav gem-nav-list-item[data-test-id="conversation"] a[href]')) {
      if (getChatId(a.getAttribute('href') || '') === id) return a;
    }
    return null;
  }

  async function ensureSidebarLink(id, sleep, isCancelled) {
    let link = findSidebarLinkByChatId(id);
    if (link) return link;
    const expandBtn = document.querySelector(
      'button[data-test-id="side-nav-sparkle-button"], side-nav-sparkle-button button, chat-app-side-nav-menu-button button'
    );
    if (expandBtn) expandBtn.click();
    const start = Date.now();
    while (!isCancelled() && Date.now() - start < 2600) {
      await sleep(160);
      link = findSidebarLinkByChatId(id);
      if (link) return link;
    }
    return null;
  }

  async function indexAllChats() {
    if (MM.batchIndexJob) { cancelBatchIndex(); return; }
    cancelHistoryJob();
    cancelJumpAnim();

    const entries = [];
    const seen = new Set();
    document.querySelectorAll(NAV_CONV_SEL).forEach((item) => {
      const id = getNavItemChatId(item);
      if (!id || seen.has(id)) return;
      seen.add(id);
      entries.push(id);
    });

    if (!entries.length) { setStatus(t('openLeft'), 2600); return; }
    if (!confirm(t('askAll', entries.length))) return;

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
      },
    };
    MM.indexAllBtn?.classList.add('gch-busy');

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
          const firstTurn = document.querySelector('#chat-history .conversation-container[id]');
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
          maxAttempts: 85,
          maxStagnant: 6,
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
    const lastTurn = streaming ? MM.scrollerEl?.querySelector('.conversation-container:last-of-type') : null;
    let needSync = false;
    let needRetry = false;

    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const turn = entry.target;
      if (!turn.isConnected) continue;
      const owner = getTurnOwnerChatId(turn);
      if (owner && owner !== chatId) continue;

      const uqc = turn.querySelector('user-query-content');
      if (uqc) processUserQuery(uqc, false);
      if (streaming && turn === lastTurn) continue;

      turn.querySelectorAll('code-block:not([data-gch-done="1"])').forEach((cb) => {
        if (!processCodeBlock(cb, false, false)) needRetry = true;
      });
      if (turn.querySelector(FILE_PREVIEW_PENDING_SEL)) processGeneratedFilePreviews(turn);
      if (CFG.wideChat && turn.dataset.gchWideDone !== '1') unclampChatLayout(turn);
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
      if (e.pointerType === 'touch' || !hasLeftTips() || HIST.pinnedTurnId || sidenav.classList.contains('collapsed')) return;
      const inConvList = Boolean(e.target.closest('conversations-list'));
      const item = e.target.closest('gem-nav-list-item[data-test-id="conversation"]');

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
      showNavTip(item, getNavItemChatId(item));
    }, { passive: true });

    sidenav.addEventListener('pointerleave', () => hideTip(false), { passive: true });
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

    const navList = document.querySelector('bard-sidenav conversations-list mat-nav-list');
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
      }
      ensureLeftSidebarControls(sidenav);
    }

    const inputRoot = document.querySelector(INPUT_ROOT_SEL);
    if (inputRoot && inputRoot !== MM.boundInputEl) {
      MM.inputObs?.disconnect();
      MM.boundInputEl = inputRoot;
      MM.inputObs = new MutationObserver(scheduleGenCheck);
      MM.inputObs.observe(inputRoot, { childList: true, subtree: true });
    }

    ensureModelPillObserver();
  }

  // --- 9. Main sync loop ---
  function handleRouteChange() {
    const prevChatId = getChatId(MM.currentPath);
    const nextChatId = getChatId(location.pathname);
    MM.currentPath = location.pathname;
    GEN.modelLockPathTried = '';
    cancelHistoryJob();
    cancelJumpAnim();
    clearAnswerNowLift();
    GenFlow.resetForChatChange(prevChatId !== nextChatId);
    unpin();
    closeTrashMenu();
    hideTip(true);
    MM.activeTurnId = '';
    MM.lastDomTurnCount = 0;
    MM.lastRenderSig = '';
    VAULT.lastSavedChatSig = '';
    MM.topRightDone = false;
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
    let genStatsStamped = false;

    for (let i = 0; i < turnEls.length; i++) {
      const el = turnEls[i];
      if (MM.turnIO && !MM.observedTurns.has(el)) {
        MM.observedTurns.add(el);
        MM.turnIO.observe(el);
      }

      const owner = getTurnOwnerChatId(el);
      if (owner && owner !== chatId) continue;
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
        const uqc = el.querySelector('user-query-content');
        if (uqc) processUserQuery(uqc, forceCodeRecalc);
      }

      if (isLiveTurn && !forceCodeRecalc && !eagerAll) {
        const data = buildStreamingTurnData(el);
        if (!isEmptyGhostTurn(data) || cachedById.has(el.id)) {
          liveTurns.push(data);
          liveIds.add(data.id);
        }
      } else if (isRecent || eagerAll) {
        el.querySelectorAll(forceCodeRecalc ? 'code-block' : 'code-block:not([data-gch-done="1"])').forEach((cb) => processCodeBlock(cb, false, forceCodeRecalc));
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
        const memo = MM.turnMemo.get(el);
        const prevCached = cachedById.get(el.id);
        const cachedOk = Boolean(prevCached && !prevCached._legacy && Array.isArray(prevCached.f) && !prevCached.f.some(([k]) => k === 'FILE') && !isPromptPlaceholder(prevCached.qFull) && !(el.querySelector('user-query [data-at-mention-chip="true"], user-query .query-mention-chip') && !String(prevCached.qFull || '').includes('@')));
        const fastData = memo?.data || (cachedOk ? prevCached : null) || extractTurnData(el, false, chatId);
        if (fastData) { liveTurns.push(fastData); liveIds.add(fastData.id); }
      }
    }

    return { liveTurns, liveIds, hasChatOwner, genStatsStamped };
  }

  function commitVaultDiff(chatId, cached, liveTurns, { hasChatOwner, hasOpenPromptEdit, cachedLoaded, streaming, deferSave, markFullyIndexed, genStatsStamped }) {
    const domOwned = cached.length === 0 || hasChatOwner;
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
    const canSave = !deferSave && !hasOpenPromptEdit && liveTurns.length > 0 && cachedLoaded && domOwned;
    const saveSig = canSave ? merged.map((x) => turnCompactSig(x, false)).join('|') : VAULT.lastSavedChatSig;

    if (canSave && (saveSig !== VAULT.lastSavedChatSig || markFullyIndexed || genStatsStamped)) {
      VAULT.lastSavedChatSig = saveSig;
      queueVaultSave({
        chatId,
        title: getCurrentChatTitle(chatId),
        updatedAt: Date.now(),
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
    checkGenerationState();
    if (isModelLockOn() && CFG.savedModelPref.primary && GEN.modelLockPathTried !== location.pathname) {
      scheduleModelEnforce(450);
    }

    const chatId = getChatId();
    MM.scrollerEl = getScroller();
    if (!chatId || !MM.scrollerEl) {
      applyDockLayout();
      syncNavCards();
      return;
    }

    const turnEls = MM.scrollerEl.querySelectorAll(TURN_SEL);
    MM.lastDomTurnCount = turnEls.length;
    if (!turnEls.length) {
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

    const streaming = GenFlow.isActive();
    const hasOpenPromptEdit = Boolean(MM.scrollerEl.querySelector(PROMPT_EDIT_SEL));
    const cached = getCachedChatTurnsSync(chatId);
    const cachedLoaded = VAULT.ready && (!VAULT.metaMap.has(chatId) || VAULT.chatMem.has(chatId));
    if (!cachedLoaded) DBG.vaultGuardSkips++;
    const cachedById = new Map(cached.map((x) => [x.id, x]));

    const { liveTurns, liveIds, hasChatOwner, genStatsStamped } = extractLiveTurns(
      turnEls, chatId, cachedById, streaming, forceCodeRecalc, eagerAll
    );

    if (!streaming) {
      updateToggleAllButton();
      if (CFG.wideChat) unclampChatLayout();
      processGeneratedFilePreviews();
    }

    const merged = commitVaultDiff(chatId, cached, liveTurns, {
      hasChatOwner, hasOpenPromptEdit, cachedLoaded, streaming, deferSave, markFullyIndexed, genStatsStamped,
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
    return {
      ...base,
      idbMs,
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

    const prevSt = GEN.state;
    const prevStop = GEN.userStopped;
    GEN.state = 'busy'; GEN.userStopped = false;
    const bActive = GenFlow.isActive() && !GenFlow.isIdle();
    GEN.state = 'finishing';
    const fActive = GenFlow.isActive() && !GenFlow.isIdle();
    GenFlow.markUserStop();
    const stopMarked = GEN.userStopped === true;
    GEN.state = 'idle'; GEN.userStopped = false;
    GenFlow.markUserStop();
    const idleClean = !GenFlow.isActive() && GenFlow.isIdle() && GEN.userStopped === false;
    GEN.state = prevSt; GEN.userStopped = prevStop;

    return {
      zip: zipOk, guard: guardOk,
      order: mTest1.map((x) => x.id).join(',') === 't1,t62,t63' && mTest1.every((x) => !x.missing),
      stream: sVis.map((x) => x.id).join(',') === 'x__old_2,x',
      ghost: gVis.map((x) => x.id).join(',') === 'g2',
      editArch: eTest.length === 2 && eTest[0].missing === true && eTest[0].qFull === 'Old prompt' && eTest[1].missing === false && eTest[1].qFull === 'Edited prompt',
      multiEdit: meVis.length === 4 && meVis[1].missing && meVis[1].qFull === 'Draft 1' && meVis[2].missing && meVis[2].qFull === 'Draft 2' && !meVis[3].missing && meVis[3].qFull === 'Draft 3',
      genStats: rampOk && turnCompactSig(baseGs, false) !== turnCompactSig(stampedGs, false) && keptGs.length === 1 && keptGs[0].genSec === 42 && keptGs[0].genModel === 'Neon Высокий',
      genFsm: bActive && fActive && stopMarked && idleClean,
      hl: (() => {
        const d = document.createElement('div');
        const n = setHighlightedText(d, 'Alpha <script> alpha ALPHA', 'alpha');
        return n === 3 && d.querySelectorAll('mark.gch-hl').length === 3 && d.querySelector('script') === null;
      })(),
    };
  }

  async function deliverDebugReport(report, now) {
    const json = '{\n' + Object.entries(report).map(([k, val]) => `  ${JSON.stringify(k)}: ${JSON.stringify(val)}`).join(',\n') + '\n}';
    console.log('[Gemini Power UI Debug]', report);
    if (await copyToClipboard(json)) {
      showDbgNotice(t('dbgCopied'), 3000);
      return;
    }
    downloadBlob(new Blob([json], { type: 'application/json' }), `gemini-power-ui-debug-${new Date(now).toISOString().slice(0, 10)}.json`);
    showDbgNotice(t('dbgDownloaded'), 3000);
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
      const lastMd = lastDom?.querySelector('model-response message-content .markdown');
      const lastMdTags = lastMd
        ? [...new Set(Array.from(lastMd.querySelectorAll('*'), (e) => e.tagName.toLowerCase()).filter((tag) => tag.includes('-')))]
        : [];

      const tDom = performance.now();
      let domCodeChars = 0;
      for (const el of domTurns) {
        for (const c of el.querySelectorAll('code-block pre code')) domCodeChars += (c.textContent || '').length;
      }
      const domCodeReadMs = +(performance.now() - tDom).toFixed(1);

      const kb = (n) => +(n / 1024).toFixed(1);
      const vaultInfo = await collectVaultDebugSnapshot(cid, kb);
      vaultInfo.tests = await runVaultSelfTests();

      const usageProbe = await probeUsageEndpoint();
      const pill = readModelPill();
      const ltMs = DBG.longTasks.map((x) => Math.round(x.ms));
      const topLt = [...ltMs].sort((a, b) => b - a).slice(0, 5);
      const report = {
        v: PLUGIN_VERSION,
        at: `${location.pathname} (${getLocale()}/${document.body?.classList.contains('dark-theme') ? 'dark' : 'light'} ${window.innerWidth}x${window.innerHeight}@${+(window.devicePixelRatio || 1).toFixed(2)})`,
        cfg: { lim: CFG.lineLimit, wide: CFG.wideChat, uMode: CFG.usageMode, nav: CFG.navCardMode, lMod: CFG.leftModMode, mm: `${MM.mode}:${MM.maxPan}`, sc: [CFG.scales.left, CFG.scales.chat, CFG.scales.map], lock: CFG.savedModelPref.full || '' },
        dom: {
          hooks: [Boolean(scroller), Boolean(MM.boundNavListEl?.isConnected), Boolean(MM.boundSidenavEl?.isConnected), Boolean(MM.boundInputEl?.isConnected), Boolean(pill.btn)].map(Number).join(''),
          model: [pill.primary, pill.secondary].filter(Boolean).join(' '),
          gen: GEN.state,
          turns: domTurns.length,
          codeKB: kb(domCodeChars),
          codeMs: domCodeReadMs,
          uncached: document.querySelectorAll('bard-sidenav gem-nav-list-item[data-gch-uncached="1"]').length,
          fileLines: Array.from(document.querySelectorAll('generated-file-senna-preview'), (p) => Number(p.dataset.gchFileLines) || 0),
          imgQ: VAULT.imageQueue.length,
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

      await deliverDebugReport(report, now);
    } catch (err) {
      recordDbgErr('collectDebug', err);
      showDbgNotice(t('dbgFailed'), 3000);
    } finally {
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
    document.body.classList.toggle('gch-nb-compact', CFG.navNbCompact);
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
      MM.reopenBtn.classList.add('gch-visible');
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
      if (GEN.modelEnforcing) return;
      if (e.target.closest?.(MODEL_BTN_SEL)) {
        GEN.lastModelBtnClickAt = Date.now();
        setModelBtnHover(false);
      }
    }, { capture: true, passive: true });

    window.addEventListener('keydown', (e) => {
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyD') {
        e.preventDefault();
        collectAndCopyDebugReport();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') GenFlow.handleStopTarget(document.activeElement);
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Enter' && e.target?.closest?.('input-area-v2 .ql-editor')) {
        const ed = e.target.closest('.ql-editor');
        if (ed && !ed.classList.contains('ql-blank') && (ed.textContent || '').trim()) {
          armSendAutoScroll();
          setTimeout(scheduleSync, 220);
          setTimeout(scheduleSync, 750);
        }
      } else if (e.key === 'Enter' && e.target?.closest?.(PROMPT_EDIT_SEL)) {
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

    document.addEventListener('click', (e) => {
      GenFlow.handleStopTarget(e.target);
      const sendBtn = e.target.closest?.('input-area-v2 .send-button-container button, input-area-v2 .send-button:not(.stop) button');
      if (sendBtn && !sendBtn.closest('.stop') && sendBtn.getAttribute('aria-disabled') !== 'true') {
        armSendAutoScroll();
        setTimeout(scheduleSync, 220);
        setTimeout(scheduleSync, 750);
      } else {
        const editBtn = e.target.closest?.('user-query button');
        if (editBtn && editBtn.closest('user-query')?.querySelector(PROMPT_EDIT_SEL) && editBtn.getAttribute('aria-disabled') !== 'true') {
          setTimeout(scheduleSync, 260);
          setTimeout(scheduleSync, 850);
          if (/update|обновить|сохранить|save|send|отправить/i.test(editBtn.textContent || editBtn.getAttribute('aria-label') || '')) {
            armSendAutoScroll();
          }
        }
      }
      if (e.target.closest?.('generated-file, generated-file-senna-preview')) {
        setTimeout(() => processGeneratedFilePreviews(), 150);
        setTimeout(() => processGeneratedFilePreviews(), 550);
        setTimeout(() => processGeneratedFilePreviews(), 1200);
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
      if (!HIST.mode) scheduleScrollIndicator();
      if (GenFlow.isActive()) liftAnswerNow(true);
    }, { passive: true });
    window.addEventListener('popstate', scheduleSync);
  }

  function pollActivePageHealth() {
    if (document.hidden) { DBG.bgTicksSkipped++; return; }
    if (location.pathname !== MM.currentPath) { scheduleSync(); return; }
    if (isUsageBarOn()) {
      if (!U.ui?.top?.el.isConnected || !U.ui?.bot?.el.isConnected || !U.anchor?.isConnected) ensureUsageBar();
      else if (U.user && U.user.usagePath !== getCurrentUser().usagePath) refreshUsage(true);
    }
    if (hasLeftLayoutMods() && MM.boundSidenavEl && !MM.boundSidenavEl.classList.contains('collapsed')) {
      if (!document.getElementById('gch-nav-history-btn') || !MM.boundSidenavEl.querySelector('#gch-nav-geo-btn')) {
        ensureRelocatedLeftButtons(MM.boundSidenavEl);
      }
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
    const navList = document.querySelector('bard-sidenav conversations-list mat-nav-list');
    const inputRoot = document.querySelector(INPUT_ROOT_SEL);
    const modelBtn = document.querySelector(MODEL_BTN_SEL);
    if (document.querySelector(FILE_PREVIEW_PENDING_SEL)) processGeneratedFilePreviews();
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
      const hasTurns = Boolean(document.querySelector('#chat-history .conversation-container[id]'));
      const hasNav = Boolean(document.querySelector(NAV_CONV_SEL));
      const hasInput = Boolean(document.querySelector('input-area-v2'));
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

    observeLongTasks();
    bindGlobalInputs();
    startHealthPolls();
    waitInitialReady();
  }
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
