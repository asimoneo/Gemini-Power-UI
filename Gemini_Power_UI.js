// ==UserScript==
// @name         Gemini Power UI: Adaptive Minimap, Code Spoilers, Usage Bar & Model Lock
// @name:ru      Gemini Power UI: Адаптивная миникарта, спойлеры кода, лимиты и фиксация модели
// @namespace    https://github.com/asimoneo/Gemini-Power-UI
// @version      1.2.24
// @description  Docked adaptive chat minimap (rich short cards + scrollbar-free hover-pan), code & prompt spoilers, default model lock, 5h/weekly usage bar, resizable left sidebar with spoilers & instant chat previews, wide chat, and lag-free streaming. Fully vibecoded in Gemini web with Neon High.
// @description:ru Адаптивная правая миникарта (карточки для коротких чатов и Hover-Pan без скролла для длинных), спойлеры кода и запросов, фиксация модели по умолчанию, полоска лимитов 5ч/неделя, ресайз левой панели, превью чатов, широкий чат и ускорение. Полностью завайбкожено в Gemini Web на Neon High.
// @author       asimoneo
// @license      MIT
// @homepageURL  https://github.com/asimoneo/Gemini-Power-UI
// @supportURL   https://github.com/asimoneo/Gemini-Power-UI/issues
// @icon         https://www.google.com/s2/favicons?sz=64&domain=gemini.google.com
// @match        https://gemini.google.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @downloadURL https://update.greasyfork.org/scripts/606781/Gemini%20Power%20UI%3A%20Adaptive%20Minimap%2C%20Code%20Spoilers%2C%20Usage%20Bar%20%20Model%20Lock.user.js
// @updateURL https://update.greasyfork.org/scripts/606781/Gemini%20Power%20UI%3A%20Adaptive%20Minimap%2C%20Code%20Spoilers%2C%20Usage%20Bar%20%20Model%20Lock.meta.js
// ==/UserScript==

(() => {
  'use strict';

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
  const ICON_GEMINI = 'M12 1.5C12.8 7.6 16.4 11.2 22.5 12C16.4 12.8 12.8 16.4 12 22.5C11.2 16.4 7.6 12.8 1.5 12C7.6 11.2 11.2 7.6 12 1.5Z';
  const ICON_TEXT = 'M5 6H19M12 6V19M9 19H15';
  const ICON_SIDEBAR = 'M3 5H21V19H3Z M14 5V19 M16.8 9H18.8 M16.8 12H18.8 M16.8 15H18.8';
  const ICON_HISTORY = 'M3.5 12A8.5 8.5 0 1 0 6 6L3.5 8.5 M3.5 4.5V8.5H7.5 M12 7.5V12L15 13.8';
  const ICON_GEO = 'M12 21S6 14.6 6 10A6 6 0 0 1 18 10C18 14.6 12 21 12 21Z M12 12A2 2 0 1 0 12 8A2 2 0 0 0 12 12Z';
  const ICON_HIDE_BOX = 'M6.5 4.5H17.5A3 3 0 0 1 20.5 7.5V16.5A3 3 0 0 1 17.5 19.5H6.5A3 3 0 0 1 3.5 16.5V7.5A3 3 0 0 1 6.5 4.5Z';
  const ICON_HIDE_BAR = 'M16.2 8.2V15.8';
  const ICON_HIDE_TRI = 'M9.2 9.2L13.6 12L9.2 14.8Z';

  const LEGACY_CACHE_KEY = 'gch_minimap_cache_v1';
  const INDEX_KEY = 'gch_mm_index_v2';
  const CHAT_KEY_PREFIX = 'gch_mm_chat_';
  const MAX_CACHED_CHATS = 120;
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
  const TIER_LABELS = { PRO: 'Pro', ULTRA: 'Ultra', FREE: 'Free' };
  const SKIP_UNCLAMP_TAGS = new Set(['TABLE', 'IMG', 'SVG', 'BUTTON', 'A', 'SPAN', 'CODE']);
  const VIDEO_FILE_RE = /\.(mp4|mov|webm|mkv|avi|m4v)(\b|$)/i;
  const ANSWER_NOW_RE = /(ответить сразу|answer now|skip thinking|відповісти зараз|sofort antworten|responder ahora|立即回答|今すぐ回答)/i;
  const NOTEBOOKS_TITLE_RE = /^(блокноты|нотатки|notebooks|projects|проекты|notizbücher|cuadernos|笔记本)$/i;
  const REASONING_MENU_RE = /(уровень рассужд|reasoning|thinking level|рівень міркув|denkstufe|razonamiento|推理)/i;
  const MODEL_BTN_SEL = 'button.input-area-switch, [data-test-id="bard-mode-menu-button"], bard-mode-switcher button';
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
    'mat-icon',
    'gem-icon',
    '.luminous-actions-container',
    '.sparkle-image',
    '.mavatar-image',
  ].join(',');

  // 4 distinct Web Audio cues per event (index 0 = off)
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

  // --- Compact Multilingual Core (Intl APIs + lean dictionary) ---
  const DICT = {
    en: {
      h5: '5h', wk: 'Wk', weekFull: 'Weekly', reset: 'resets', soon: 'soon', at: 'at',
      elapsed: 'elapsed', gen: 'Generating', genEll: 'Generating…', done: 'Done',
      responding: 'responding', chars: 'chars', sync: 'syncing…', err: 'failed',
      retry: 'retry', updatedNow: 'updated now', loadLim: 'Syncing usage…',
      dynQuota: 'dynamic quota', std: 'Standard', img: 'img', vid: 'vid',
      imgWord: 'Image', vidWord: 'Video', prompt: 'Prompt', cached: '[cached] ',
      lastMsg: 'Last message', total: 'total', on: 'ON', off: 'OFF',
      color: 'Color stripes', gray: 'B&W fill', modsAll: 'Mods + Previews', modsOnly: 'Layout mods only',
      tipsOnly: 'Hover previews only', usageOnly: 'Usage bar', usageLock: 'Usage + Model lock',
      lockOnly: 'Model lock only', modelSaved: 'Default model', modelNone: 'pick any model in menu',
      modLocked: 'Pre-selected by mod', modChangeHint: 'pick another in menu to change',
      usageHint: 'Click: cycle · Right-click: pin current model · Or pick in Gemini menu',
      clickUsage: 'Click to refresh · Ctrl+click for /usage',
      tipCards: 'Left chat size indicator', tipLeftMods: 'Left sidebar mods & tooltips',
      tipUsage: 'Usage bar & default model lock', tipDisc: 'Hide disclaimer under input',
      tipWide: 'Wide chat', tipLines: 'Line limit (code & prompts)',
      tipCodeExp: 'Expand all code blocks', tipCodeCol: 'Collapse all code blocks',
      tipSndStart: 'Start-work sound', tipSndDone: 'Finished-work sound',
      tipSndHint: 'click to cycle 1–4 / off', tipIdx: 'Index current chat into cache',
      tipIdxAll: 'Index ALL sidebar chats (can take several minutes)',
      tipClear: 'Clear minimap cache for this chat', tipHide: 'Close sidebar',
      tipOpen: 'Open dialogue minimap', tipResize: 'Drag to resize (double-click to reset)',
      tipLeftSz: 'Left Gemini bar size (click to reset)', tipChatSz: 'Chat text size (click to reset)',
      tipMapSz: 'Right minimap size (click to reset)', tipTopExp: 'Expand top menu (2 per row)',
      tipTopCol: 'Collapse top menu into 1 icon row', tipNbExp: 'Expand Notebooks',
      tipNbCol: 'Collapse Notebooks', tipHist: 'Gemini Apps Activity', tipLoc: 'Location',
      tipLocAct: 'Click to update location', codeTop: 'Return to start of code block',
      codeExp: 'Expand code', codeCol: 'Collapse code',
      askLines: 'Lines to show in collapsed code blocks and long user prompts?',
      askClear: 'Clear cached minimap history for this chat?', cleared: '✓ Cache cleared',
      loadingHist: '↑ Loading history… (cancel)', indexing: '↑ Indexing… (cancel)',
      indexed: '✓ Indexed', openLeft: 'Open left sidebar to list chats',
      stopped: 'Batch indexing stopped', escStop: 'Esc to stop',
      askAll: (n) => `Index all ${n} chats from the left sidebar into cache?\n\nThis opens each chat one by one and loads its full earlier history (several minutes). Press Esc or click status to stop.`,
    },
    ru: {
      h5: '5ч', wk: 'Нед.', weekFull: 'Неделя', reset: 'сброс', soon: 'скоро', at: 'в',
      elapsed: 'окна', gen: 'Генерация', genEll: 'Генерация…', done: 'Готово',
      responding: 'отвечает', chars: 'симв.', sync: 'синхр.…', err: 'ошибка',
      retry: 'повтор', updatedNow: 'обн. только что', loadLim: 'Загрузка лимитов…',
      dynQuota: 'динамическая квота', std: 'Стандарт', img: 'изобр.', vid: 'видео',
      imgWord: 'Изображение', vidWord: 'Видео', prompt: 'Запрос', cached: '[кэш] ',
      lastMsg: 'Последнее сообщение', total: 'всего', on: 'ВКЛ', off: 'ВЫКЛ',
      color: 'Цветные полосы', gray: 'Ч/Б заливка', modsAll: 'Моды + Превью', modsOnly: 'Только моды панели',
      tipsOnly: 'Только превью чатов', usageOnly: 'Полоска лимитов', usageLock: 'Лимиты + Фиксация модели',
      lockOnly: 'Только фиксация модели', modelSaved: 'Модель по умолчанию', modelNone: 'выберите модель в меню',
      modLocked: 'Выбрано модом', modChangeHint: 'смените в меню для обновления',
      usageHint: 'Клик: режим · ПКМ: закрепить текущую модель · Или выберите в меню Gemini',
      clickUsage: 'Клик — обновить · Ctrl+клик — /usage',
      tipCards: 'Индикатор размера чатов слева', tipLeftMods: 'Моды и превью левой панели',
      tipUsage: 'Лимиты (5ч/нед.) и модель по умолчанию', tipDisc: 'Скрывать дисклеймер под строкой ввода',
      tipWide: 'Широкий чат', tipLines: 'Лимит строк (код и длинные запросы)',
      tipCodeExp: 'Развернуть все блоки кода', tipCodeCol: 'Свернуть все блоки кода',
      tipSndStart: 'Звук старта ответа', tipSndDone: 'Звук завершения ответа',
      tipSndHint: 'клик — переключить 1–4 / выкл', tipIdx: 'Проиндексировать весь текущий чат в кэш',
      tipIdxAll: 'Проиндексировать ВСЕ чаты слева (может занять несколько минут)',
      tipClear: 'Очистить кэш миникарты для этого чата', tipHide: 'Закрыть боковую панель',
      tipOpen: 'Открыть миникарту диалога', tipResize: 'Потяните для изменения ширины (2× клик — сброс)',
      tipLeftSz: 'Левая панель Gemini (клик — сброс)', tipChatSz: 'Текст чата (клик — сброс)',
      tipMapSz: 'Правый сайдбар-миникарта (клик — сброс)', tipTopExp: 'Развернуть верхнее меню (2 в ряд)',
      tipTopCol: 'Свернуть верхнее меню в 1 строку иконок', tipNbExp: 'Развернуть Блокноты',
      tipNbCol: 'Свернуть Блокноты', tipHist: 'История действий в Gemini', tipLoc: 'Местоположение',
      tipLocAct: 'Клик — обновить геолокацию', codeTop: 'К началу блока кода',
      codeExp: 'Развернуть код', codeCol: 'Свернуть код',
      askLines: 'Сколько первых строк показывать в свёрнутом блоке кода и длинных сообщениях?',
      askClear: 'Очистить кэш истории миникарты для этого чата?', cleared: '✓ Кэш очищен',
      loadingHist: '↑ Подгрузка истории… (отмена)', indexing: '↑ Индексация… (отмена)',
      indexed: '✓ В кэше', openLeft: 'Откройте левую панель со списком чатов',
      stopped: 'Индексация остановлена', escStop: 'Esc — стоп',
      askAll: (n) => `Проиндексировать все ${n} чатов из левой панели?\n\nСкрипт будет по очереди открывать каждый чат и подгружать всю раннюю историю (несколько минут). Остановить можно клавишей Esc или кликом по статусу.`,
    },
    uk: { h5: '5г', wk: 'Тиж.', reset: 'скидання', gen: 'Генерація', done: 'Готово', responding: 'відповідає', chars: 'симв.', updatedNow: 'щойно', modLocked: 'Обрано модом', on: 'УВІМК', off: 'ВИМК' },
    de: { h5: '5h', wk: 'Wo.', reset: 'Reset', gen: 'Generiert', done: 'Fertig', responding: 'antwortet', chars: 'Zeichen', updatedNow: 'gerade eben', modLocked: 'Vom Mod gewählt', on: 'AN', off: 'AUS' },
    es: { h5: '5h', wk: 'Sem.', reset: 'reinicio', gen: 'Generando', done: 'Listo', responding: 'responde', chars: 'caract.', updatedNow: 'ahora', modLocked: 'Preseleccionado por mod', on: 'ON', off: 'OFF' },
    zh: { h5: '5小时', wk: '周', reset: '重置', gen: '生成中', done: '完成', responding: '响应中', chars: '字', updatedNow: '刚刚更新', modLocked: '插件已锁定默认', on: '开', off: '关' },
  };

  const getLocale = () => (document.documentElement.lang || navigator.language || 'en');
  const getLang2 = () => getLocale().toLowerCase().slice(0, 2);
  const t = (key, ...args) => {
    const lang = getLang2();
    const val = (DICT[lang] && DICT[lang][key] !== undefined) ? DICT[lang][key] : DICT.en[key];
    return typeof val === 'function' ? val(...args) : (val ?? key);
  };

  let cachedRtfLang = '';
  let cachedRtf = null;
  function fmtRelAgo(ms) {
    if (ms < 10_000) return t('updatedNow');
    const locale = getLocale();
    if (cachedRtfLang !== locale) {
      cachedRtfLang = locale;
      try {
        cachedRtf = new Intl.RelativeTimeFormat(locale, { numeric: 'always', style: 'short' });
      } catch { cachedRtf = null; }
    }
    const sec = Math.max(1, Math.round(ms / 1000));
    const [val, unit] = sec < 60
      ? [-sec, 'second']
      : sec < 3600
        ? [-Math.round(sec / 60), 'minute']
        : [-Math.round(sec / 3600), 'hour'];
    if (cachedRtf) {
      try { return cachedRtf.format(val, unit); } catch {}
    }
    return `${Math.abs(val)}${unit[0]} ago`;
  }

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

  function parseJsonPref(raw, fallback) {
    if (!raw) return fallback;
    try { return JSON.parse(raw) || fallback; } catch { return fallback; }
  }

  // Persisted settings
  let lineLimit = Math.max(1, Number(GM_getValue('lineLimit', 10)) || 10);
  let savedWidth = Math.max(0, Number(GM_getValue('mapWidth', 0)) || 0);
  let savedLeftWidth = Math.max(0, Number(GM_getValue('leftWidth', 0)) || 0);
  let navTopCompact = Boolean(GM_getValue('navTopCompact', false));
  let navNbCompact = Boolean(GM_getValue('navNbCompact', false));
  let sidebarCollapsed = Boolean(GM_getValue('sidebarCollapsed', false));
  let wideChat = GM_getValue('wideChat', true) !== false;
  let showDisclaimer = Boolean(GM_getValue('showDisclaimer', false));
  let sndStart = clampSound(GM_getValue('sndStart', 0));
  let sndDone = clampSound(GM_getValue('sndDone', 0));

  // navCardMode: 0=Off, 1=Color stripes, 2=Clean B&W proportional fill (no lines)
  const storedCardMode = GM_getValue('navCardMode', null);
  let navCardMode = storedCardMode !== null
    ? (Number(storedCardMode) % 3)
    : (GM_getValue('showNavCards', GM_getValue('showNavCounts', true)) !== false ? 1 : 0);

  // leftModMode bitmask: 0=Off, 1=Layout mods, 2=Left tooltips, 3=Both
  const storedLeftMode = GM_getValue('leftModMode', null);
  let leftModMode = storedLeftMode !== null
    ? (Number(storedLeftMode) & 3)
    : ((GM_getValue('showLeftMods', true) !== false ? 1 : 0) | (GM_getValue('showNavCards', true) !== false ? 2 : 0));

  // usageMode: 0=Off, 1=Usage bar, 2=Usage bar + Model lock, 3=Model lock only
  const storedUsageMode = GM_getValue('usageMode', null);
  let usageMode = storedUsageMode !== null
    ? (Number(storedUsageMode) % 4)
    : (GM_getValue('showUsageBar', true) !== false ? 1 : 0);

  let savedModelPref = parseJsonPref(GM_getValue('modelPref', ''), { primary: '', secondary: '', full: '' });
  const scales = {
    left: clampScale(GM_getValue('fsLeft', 1)),
    chat: clampScale(GM_getValue('fsChat', 1)),
    map: clampScale(GM_getValue('fsMap', 1)),
  };

  const hasLeftLayoutMods = () => (leftModMode & 1) !== 0;
  const hasLeftTips = () => (leftModMode & 2) !== 0;
  const isUsageBarOn = () => usageMode === 1 || usageMode === 2;
  const isModelLockOn = () => usageMode === 2 || usageMode === 3;

  // Runtime state
  let booted = false;
  let currentPath = location.pathname;
  let audioCtx = null;
  let genState = 'init';
  let suppressSoundUntil = 0;
  let doneDebounceTimer = null;
  let genCheckTimer = null;
  let streamPollTimer = null;

  let indexDb = null;
  let indexDirty = false;
  let cacheSaveTimer = null;
  let lastSavedChatSig = '';
  const chatCacheMem = new Map();
  const dirtyChatIds = new Set();

  let measuredLineHeight = 0;
  let measuredPrePadTop = 12;
  let measuredQueryLH = 0;
  let topRightDone = false;
  let liftedAnswerEl = null;
  let lastLiftCheckAt = 0;
  let jumpAnimCancel = null;
  let isScrubbing = false;
  let suppressClickUntil = 0;
  let batchIndexJob = null;
  let lastNavSig = '';
  let navTipReleaseTimer = 0;
  let hoveredNavItem = null;

  let modelLockPathTried = '';
  let modelEnforcing = false;
  let modelEnforceTimer = 0;
  let modelBtnHovered = false;
  let modelTipObs = null;
  let modelPillObs = null;
  let boundModelBtnEl = null;
  let lastObservedModelFull = '';

  // Adaptive minimap (1A short cards + 2A hover-pan + 4px overview rail)
  let mmMode = 'fill';
  let mmRowH = 21;
  let mmPanY = 0;
  let mmPanTarget = 0;
  let mmMaxPan = 0;
  let mmPanHover = false;
  let mmPanRaf = 0;
  let orderedRowIds = [];

  let scrollerObs = null;
  let navObs = null;
  let sidenavClassObs = null;
  let inputObs = null;
  let turnIO = null;
  let boundScrollerEl = null;
  let boundNavListEl = null;
  let boundSidenavEl = null;
  let boundInputEl = null;

  let minimapEl = null;
  let reopenBtn = null;
  let topSpoilerBtn = null;
  let nbSpoilerBtn = null;
  let disclaimerBtn = null;
  let linesBtn = null;
  let toggleAllBtn = null;
  let wideBtn = null;
  let usageBtn = null;
  let navCardsBtn = null;
  let leftModsBtn = null;
  let indexAllBtn = null;
  let startSndBtn = null;
  let doneSndBtn = null;
  let indexBtn = null;
  let mmBodyEl = null;
  let mmRailEl = null;
  let mmRailMarksEl = null;
  let mmRailThumbEl = null;
  let mmViewportEl = null;
  let listEl = null;
  let statusEl = null;
  let tipEl = null;
  let scrollerEl = null;
  let scanTimer = null;
  let statusClearTimer = null;
  let scrollRaf = 0;
  let activeTurnId = '';
  let activeHistoryJob = null;
  let lastRenderSig = '';
  const scaleLabels = {};
  const itemsById = new Map();
  const rowById = new Map();
  const inViewRows = new Set();
  const turnMemo = new WeakMap();
  const observedTurns = new WeakSet();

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
    hovered: false,
    mode: 'idle',
    gen: null,
    doneTimer: 0,
    model: 'Gemini',
    modelAt: 0,
    lastCharAt: 0,
    charIdleId: 0,
  };

  function getChatId(pathname = location.pathname) {
    const m = pathname.match(/\/(?:app|gem\/[^/]+|notebook)\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
  }

  function updateCollapsedHeightVar() {
    const rootStyle = document.documentElement.style;
    const lh = measuredLineHeight || 20.5;
    const qLh = measuredQueryLH || 24;
    rootStyle.setProperty('--gch-line-limit', String(lineLimit));
    rootStyle.setProperty('--gch-collapsed-h', `${Math.ceil(lh * lineLimit + measuredPrePadTop + 6)}px`);
    rootStyle.setProperty('--gch-q-collapsed-h', `${Math.ceil(qLh * lineLimit + 2)}px`);
  }

  function getMaxSidebarWidth() {
    return Math.max(MIN_MAP_WIDTH, Math.min(MAX_MAP_WIDTH, Math.floor(window.innerWidth * 0.42)));
  }

  function getMaxLeftWidth() {
    return Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, Math.floor(window.innerWidth * 0.42)));
  }

  const initialDockW = (getChatId() && !sidebarCollapsed && window.innerWidth >= MIN_VIEWPORT_FOR_DOCK)
    ? Math.max(MIN_MAP_WIDTH, Math.min(getMaxSidebarWidth(), savedWidth || DEFAULT_MAP_WIDTH))
    : 0;
  const initialLeftW = (hasLeftLayoutMods() && savedLeftWidth > 0)
    ? Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), savedLeftWidth))
    : 0;

  // --- 1. CSS-first ---
  const style = document.createElement('style');
  style.id = 'gch-styles';
  style.textContent = `
    :root {
      --gch-dock-w: ${initialDockW}px;
      --gch-left-w: ${initialLeftW ? `${initialLeftW}px` : '308px'};
      --gch-line-limit: ${lineLimit};
      --gch-collapsed-h: ${Math.ceil(lineLimit * 20.5 + 18)}px;
      --gch-q-collapsed-h: ${Math.ceil(lineLimit * 24 + 2)}px;
      --gch-fs-left: ${scales.left};
      --gch-fs-chat: ${scales.chat};
      --gch-fs-map: ${scales.map};
      --gch-mm-row-h: 21px;
      --gch-mm-card-max: 145px;
      --gch-mm-q-lines: 2;
      --gch-mm-a-lines: 3;
      --gch-sidebar-bg: #f0f4f9;
      --gch-tip-bg: rgba(248, 249, 250, 0.98);
      --gch-code-hdr: #e9eef6;
      --gch-border: rgba(0, 0, 0, 0.12);
      --gch-text: #1f1f1f;
      --gch-muted: #5f6368;
      --gch-a-bg: rgba(0, 0, 0, 0.045);
      --gch-active: #1a73e8;
      --gch-inview-bg: rgba(26, 115, 232, 0.1);
      --gch-code-bg: rgba(26, 115, 232, 0.15);
      --gch-img-bg: rgba(24, 128, 56, 0.13);
      --gch-img-fg: #188038;
      --gch-vid-bg: rgba(132, 48, 206, 0.13);
      --gch-vid-fg: #8430ce;
      --gch-btn-hover: rgba(0, 0, 0, 0.09);
      --gch-track: rgba(0, 0, 0, 0.09);
      --gch-warn: #e37400;
      --gch-warn-t: #b06000;
      --gch-danger: #d93025;
      --gch-danger-t: #b3261e;
    }
    body.dark-theme {
      --gch-sidebar-bg: #1e1f20;
      --gch-tip-bg: rgba(30, 31, 32, 0.98);
      --gch-code-hdr: #282a2c;
      --gch-border: rgba(255, 255, 255, 0.11);
      --gch-text: #e3e3e3;
      --gch-muted: #9aa0a6;
      --gch-a-bg: rgba(255, 255, 255, 0.055);
      --gch-active: #8ab4f8;
      --gch-inview-bg: rgba(138, 180, 248, 0.12);
      --gch-code-bg: rgba(138, 180, 248, 0.18);
      --gch-img-bg: rgba(129, 201, 149, 0.18);
      --gch-img-fg: #81c995;
      --gch-vid-bg: rgba(197, 138, 249, 0.18);
      --gch-vid-fg: #c58af9;
      --gch-btn-hover: rgba(255, 255, 255, 0.11);
      --gch-track: rgba(255, 255, 255, 0.12);
      --gch-warn: #fdd663;
      --gch-warn-t: #fdd663;
      --gch-danger: #f28b82;
      --gch-danger-t: #f28b82;
    }

    body.gch-docked main.chat-app {
      width: calc(100vw - var(--gch-dock-w)) !important;
      max-width: calc(100vw - var(--gch-dock-w)) !important;
      box-sizing: border-box !important;
    }
    body.gch-docked .boqOnegoogleliteOgbOneGoogleBar {
      right: var(--gch-dock-w) !important;
    }
    body.gch-docked [data-gch-tr-shift="1"] {
      transform: translateX(calc(-1 * var(--gch-dock-w))) !important;
    }

    /* Silent overlay mask during automated default-model switching (tooltips untouched) */
    body.gch-silent-menu .cdk-overlay-pane:has([role="menu"], .mat-mdc-menu-panel),
    body.gch-silent-menu .cdk-overlay-backdrop {
      opacity: 0 !important;
      transition: none !important;
    }

    /* Mod note injected cleanly inside Gemini's native model-switcher tooltip */
    .gch-model-tip-note {
      display: block;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px solid color-mix(in srgb, currentColor 22%, transparent);
      font-size: 0.9em;
      font-weight: 500;
      opacity: 0.88;
      white-space: normal;
    }

    /* ── Left-sidebar layout mods (strictly gated behind body.gch-left-mod) ── */
    body:not(.gch-left-mod) #gch-left-resizer,
    body:not(.gch-left-mod) #gch-top-spoiler-btn,
    body:not(.gch-left-mod) #gch-nb-spoiler-btn,
    body:not(.gch-left-mod) #gch-nav-history-btn,
    body:not(.gch-left-mod) #gch-nav-geo-btn,
    bard-sidenav.collapsed #gch-left-resizer,
    bard-sidenav.collapsed #gch-top-spoiler-btn,
    bard-sidenav.collapsed #gch-nb-spoiler-btn,
    bard-sidenav.collapsed #gch-nav-history-btn,
    bard-sidenav.collapsed #gch-nav-geo-btn {
      display: none !important;
    }

    body.gch-left-mod.gch-left-w bard-sidenav-container {
      --bard-sidenav-open-width: var(--gch-left-w) !important;
    }
    body.gch-left-mod.gch-left-w bard-sidenav:not(.collapsed),
    body.gch-left-mod.gch-left-w bard-sidenav:not(.collapsed) side-navigation-content,
    body.gch-left-mod.gch-left-w bard-sidenav:not(.collapsed) .sidenav-with-history-container {
      width: var(--gch-left-w) !important;
      min-width: var(--gch-left-w) !important;
      max-width: var(--gch-left-w) !important;
    }
    body.gch-left-resizing bard-sidenav,
    body.gch-left-resizing bard-sidenav * {
      transition: none !important;
      user-select: none !important;
    }
    #gch-left-resizer {
      position: absolute; top: 0; right: 0; bottom: 0; width: 6px; cursor: ew-resize; z-index: 30;
    }
    #gch-left-resizer::after {
      content: ""; position: absolute; right: 1px; top: 0; bottom: 0; width: 2px;
      background: transparent; transition: background-color 0.15s;
    }
    #gch-left-resizer:hover::after,
    body.gch-left-resizing #gch-left-resizer::after {
      background: var(--gch-active);
    }

    .gch-native-icon-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%;
      background: transparent; color: var(--gch-muted); cursor: pointer; flex-shrink: 0;
      transition: background-color 0.15s, color 0.15s;
    }
    .gch-native-icon-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); }
    .gch-native-icon-btn:active { transform: scale(0.94); }
    body.gch-left-mod.gch-hist-moved bard-sidenav:not(.collapsed) gem-nav-list-item[data-test-id="desktop-bard-activity-control"] {
      display: none !important;
    }
    body.gch-left-mod.gch-geo-moved bard-sidenav:not(.collapsed) location-footer {
      display: none !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) .mavatar-footer-right {
      display: inline-flex !important; align-items: center !important; gap: 2px !important;
    }

    body.gch-left-mod bard-sidenav:not(.collapsed) .top-action-list,
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-hdr="1"] {
      position: relative !important;
      overflow: visible !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) .top-action-list gem-nav-list-item[data-test-id="new-chat-button"] :is(a, button) {
      padding-right: 36px !important;
    }
    .gch-left-spoiler-btn {
      position: absolute; right: 10px; top: 50%; transform: translateY(-50%); z-index: 8;
      display: inline-flex; align-items: center; justify-content: center;
      width: 24px; height: 24px; padding: 0; border: 0; border-radius: 50%;
      background: transparent; color: var(--gch-muted); cursor: pointer;
      transition: background-color 0.15s, color 0.15s;
    }
    .gch-left-spoiler-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); }
    body.gch-left-mod.gch-top-compact #gch-top-spoiler-btn,
    body.gch-left-mod.gch-nb-compact #gch-nb-spoiler-btn {
      color: var(--gch-active); background: var(--gch-code-bg);
    }

    /* Compact left top menu */
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded {
      display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 3px !important; padding: 2px 8px 4px !important;
    }
    body.gch-left-mod.gch-left-narrow bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded {
      grid-template-columns: minmax(0, 1fr) !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded > :is(gem-nav-list-item, div) {
      min-width: 0 !important; width: 100% !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded :is(a, button).mat-mdc-list-item {
      padding: 0 8px !important; min-height: 36px !important; height: 36px !important; border-radius: 10px !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .leading-icon-container {
      margin-right: 7px !important; margin-inline-end: 7px !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .trailing-content,
    body.gch-left-mod bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .hovered-trailing-content {
      display: none !important;
    }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded {
      display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important;
      align-items: center !important; justify-content: space-between !important;
      gap: 4px !important; padding: 2px 10px 4px !important;
    }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded > :is(gem-nav-list-item, div) {
      flex: 1 1 0 !important; width: auto !important; min-width: 0 !important;
    }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded :is(a, button).mat-mdc-list-item {
      justify-content: center !important; padding: 0 !important; min-height: 34px !important; height: 34px !important; border-radius: 10px !important;
    }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .mdc-list-item__content {
      display: none !important;
    }
    body.gch-left-mod.gch-top-compact bard-sidenav:not(.collapsed) mat-nav-list.top-action-list-scrollable.top-nav-expanded .leading-icon-container {
      margin: 0 !important;
    }

    /* Notebooks spoiler */
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-hdr="1"] {
      padding-right: 36px !important; cursor: pointer;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] {
      display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 3px !important; padding: 2px 8px 4px !important;
    }
    body.gch-left-mod.gch-left-narrow bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] {
      grid-template-columns: minmax(0, 1fr) !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] > :is(gem-nav-list-item, div, a, button) {
      min-width: 0 !important; width: 100% !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] :is(a, button).mat-mdc-list-item {
      padding: 0 8px !important; min-height: 34px !important; height: 34px !important; border-radius: 10px !important;
    }
    body.gch-left-mod bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-list="1"] .leading-icon-container {
      margin-right: 7px !important; margin-inline-end: 7px !important;
    }
    body.gch-left-mod.gch-nb-compact bard-sidenav:not(.collapsed) [data-gch-nb-sec="1"] [data-gch-nb-body="1"] {
      display: none !important;
    }

    /* Hide native chat scrollbar strictly while minimap sidebar is visible */
    body.gch-docked infinite-scroller[data-test-id="chat-history-container"] { scrollbar-width: none !important; }
    body.gch-docked infinite-scroller[data-test-id="chat-history-container"]::-webkit-scrollbar { display: none !important; width: 0 !important; }

    /* Disclaimer hiding + floating pill breathing room when both disclaimer & usage bar are off */
    body.gch-hide-disclaimer hallucination-disclaimer,
    body.gch-hide-disclaimer .hallucination-disclaimer { display: none !important; }
    body.gch-hide-disclaimer:not(.gch-usage-on) input-container { padding-bottom: 16px !important; }

    /* Suppress Gemini's native chat-title tooltip reliably across fast flicks */
    body.gch-nav-tip-on .cdk-overlay-container mat-tooltip-component,
    body.gch-nav-tip-on .cdk-overlay-container .mdc-tooltip,
    body.gch-nav-tip-on .cdk-overlay-container .mat-mdc-tooltip-panel {
      display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;
    }

    /* Left sidebar chat cards: Mode 1 = Color stripes */
    bard-sidenav gem-nav-list-item[data-gch-tier="1"] {
      --gch-t-fg: #5f6368; --gch-t-bg: rgba(95, 99, 104, 0.08); --gch-t-stripe: rgba(95, 99, 104, 0.16); --gch-t-bd: rgba(95, 99, 104, 0.18);
    }
    bard-sidenav gem-nav-list-item[data-gch-tier="2"] {
      --gch-t-fg: #1a73e8; --gch-t-bg: rgba(26, 115, 232, 0.09); --gch-t-stripe: rgba(26, 115, 232, 0.17); --gch-t-bd: rgba(26, 115, 232, 0.22);
    }
    bard-sidenav gem-nav-list-item[data-gch-tier="3"] {
      --gch-t-fg: #188038; --gch-t-bg: rgba(24, 128, 56, 0.09); --gch-t-stripe: rgba(24, 128, 56, 0.17); --gch-t-bd: rgba(24, 128, 56, 0.22);
    }
    bard-sidenav gem-nav-list-item[data-gch-tier="4"] {
      --gch-t-fg: #c26401; --gch-t-bg: rgba(227, 116, 0, 0.1); --gch-t-stripe: rgba(227, 116, 0, 0.18); --gch-t-bd: rgba(227, 116, 0, 0.24);
    }
    bard-sidenav gem-nav-list-item[data-gch-tier="5"] {
      --gch-t-fg: #c5221f; --gch-t-bg: rgba(217, 48, 37, 0.1); --gch-t-stripe: rgba(217, 48, 37, 0.19); --gch-t-bd: rgba(217, 48, 37, 0.25);
    }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="1"] {
      --gch-t-fg: #9aa0a6; --gch-t-bg: rgba(154, 160, 166, 0.08); --gch-t-stripe: rgba(154, 160, 166, 0.16); --gch-t-bd: rgba(154, 160, 166, 0.18);
    }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="2"] {
      --gch-t-fg: #8ab4f8; --gch-t-bg: rgba(138, 180, 248, 0.1); --gch-t-stripe: rgba(138, 180, 248, 0.18); --gch-t-bd: rgba(138, 180, 248, 0.22);
    }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="3"] {
      --gch-t-fg: #81c995; --gch-t-bg: rgba(129, 201, 149, 0.1); --gch-t-stripe: rgba(129, 201, 149, 0.18); --gch-t-bd: rgba(129, 201, 149, 0.22);
    }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="4"] {
      --gch-t-fg: #fdd663; --gch-t-bg: rgba(253, 214, 99, 0.1); --gch-t-stripe: rgba(253, 214, 99, 0.18); --gch-t-bd: rgba(253, 214, 99, 0.24);
    }
    body.dark-theme bard-sidenav gem-nav-list-item[data-gch-tier="5"] {
      --gch-t-fg: #f28b82; --gch-t-bg: rgba(242, 139, 130, 0.11); --gch-t-stripe: rgba(242, 139, 130, 0.2); --gch-t-bd: rgba(242, 139, 130, 0.26);
    }

    /* Mode 2 = Line-free B&W soft proportional fill */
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

    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] {
      display: block !important; margin: 0 0 2px 0 !important;
    }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item {
      border-radius: 7px !important; border: 1px solid transparent !important;
      background-color: var(--gch-a-bg) !important; min-height: 28px !important; height: auto !important;
      padding: 4px 8px !important; overflow: hidden !important; box-sizing: border-box !important;
      transition: border-color 0.12s, background-color 0.12s !important;
    }
    body.gch-nav-cards:not(.gch-nav-gray) bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"][data-gch-tier] > :is(a, button).mat-mdc-list-item {
      background-color: var(--gch-t-bg) !important;
      background-image: repeating-linear-gradient(90deg, var(--gch-t-stripe) 0 2px, transparent 2px 6px) !important;
      background-size: min(calc(100% - 8px), calc(var(--gch-cnt, 0) * 6px)) 100% !important;
      background-position: 4px 0 !important;
      background-repeat: no-repeat !important;
      border-color: var(--gch-t-bd) !important;
    }
    body.gch-nav-cards.gch-nav-gray bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item {
      background-color: transparent !important;
      border-color: transparent !important;
    }
    body.gch-nav-cards.gch-nav-gray bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"][data-gch-tier] > :is(a, button).mat-mdc-list-item {
      background-image: linear-gradient(90deg, var(--gch-bw-fill) 0%, var(--gch-bw-fill) calc(100% - 10px), transparent 100%) !important;
      background-size: var(--gch-bw-pct, 0%) 100% !important;
      background-position: left top !important;
      background-repeat: no-repeat !important;
    }
    body.gch-nav-cards.gch-nav-gray bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item:hover {
      background-color: var(--gch-a-bg) !important;
      border-color: var(--gch-border) !important;
    }
    body.gch-nav-cards:not(.gch-nav-gray) bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item:hover {
      border-color: var(--gch-t-fg, var(--gch-border)) !important;
    }
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"] > :is(a, button).mat-mdc-list-item:is(.selected, .mdc-list-item--activated, [aria-current="page"]),
    body.gch-nav-cards bard-sidenav conversations-list gem-nav-list-item[data-test-id="conversation"].selected > :is(a, button).mat-mdc-list-item {
      border-color: var(--gch-t-fg, var(--gch-active)) !important;
      box-shadow: inset 2.5px 0 0 var(--gch-t-fg, var(--gch-active)) !important;
    }

    /* User prompts: follow shared lineLimit */
    user-query-content { --max-lines-for-collapse-count: var(--gch-line-limit) !important; }
    user-query-content .user-query-bubble-with-background.luminous-collapsed,
    user-query-content .user-query-bubble-with-background.luminous-collapsed .horizontal-container { max-height: none !important; }
    user-query-content .query-text.collapsed {
      -webkit-line-clamp: var(--gch-line-limit) !important; max-height: var(--gch-q-collapsed-h) !important; overflow: hidden !important;
    }
    user-query-content[data-gch-q-fit="1"] .query-text.collapsed {
      -webkit-line-clamp: unset !important; max-height: none !important; display: block !important; overflow: visible !important;
    }
    user-query-content[data-gch-q-fit="1"] .luminous-toggle-container { display: none !important; }

    /* Keep "Answer now" and reply footer clear of the input pill */
    infinite-scroller[data-test-id="chat-history-container"] {
      padding-bottom: max(calc(var(--input-container-height, 140px) + 72px), 212px) !important;
      scroll-padding-bottom: max(calc(var(--input-container-height, 140px) + 72px), 212px) !important;
    }
    body.gch-usage-on infinite-scroller[data-test-id="chat-history-container"] {
      padding-bottom: max(calc(var(--input-container-height, 140px) + 88px), 228px) !important;
      scroll-padding-bottom: max(calc(var(--input-container-height, 140px) + 88px), 228px) !important;
    }
    infinite-scroller[data-test-id="chat-history-container"] > .conversation-container:last-of-type { margin-bottom: 24px !important; }
    [data-gch-lift="1"] {
      position: relative !important; z-index: 150 !important;
      transform: translateY(calc(-1 * var(--gch-lift-y, 0px))) !important;
      opacity: 1 !important; visibility: visible !important; pointer-events: auto !important;
    }

    /* Zone text size controls */
    body.gch-fs-left-on bard-sidenav :is(gem-nav-list-item, .expandable-section-header-row, location-footer, sidenav-mavatar-footer) {
      zoom: var(--gch-fs-left);
    }
    body.gch-fs-chat-on :is(user-query, model-response) { zoom: var(--gch-fs-chat); }

    /* Wide chat */
    body.gch-wide #chat-history,
    body.gch-wide infinite-scroller[data-test-id="chat-history-container"] {
      max-width: none !important; width: 100% !important; margin-inline: 0 !important; box-sizing: border-box !important;
    }
    body.gch-wide #chat-history { padding-inline: 0 !important; }
    body.gch-wide #chat-history :is(
      .conversation-container, user-query, user-query-content, model-response, model-response > div,
      response-container, .response-container, .presented-response-container, .response-container-content,
      .response-content, model-response-content, .collapsible-content-wrapper, structured-content-container,
      structured-content-container > .container, message-content, .markdown-main-panel, response-element,
      code-block, .code-block, .formatted-code-block-internal-container, .animated-opacity, pre
    ) { max-width: none !important; width: 100% !important; box-sizing: border-box !important; }
    body.gch-wide #chat-history :is(.user-query-container, .query-content) { max-width: none !important; }
    body.gch-wide #chat-history .conversation-container { padding-inline: 0 !important; margin-inline: 0 !important; }
    body.gch-wide #chat-history .markdown-main-panel > :is(p, ul, ol, h1, h2, h3, h4, blockquote, div, response-element) {
      max-width: none !important; margin-inline: 0 !important;
    }
    body.gch-wide [data-gch-unclamp="1"] {
      max-width: none !important; width: 100% !important; align-self: stretch !important; margin-inline: 0 !important; box-sizing: border-box !important;
    }
    body.gch-wide [data-gch-unpad="1"] { padding-left: 0 !important; padding-right: 0 !important; }
    body.gch-wide [data-gch-ungrid="1"] { grid-template-columns: minmax(0, 1fr) !important; justify-items: stretch !important; }
    body.gch-wide [data-gch-ungrid="1"] > :is(div, model-response, user-query, response-container, message-content, structured-content-container) {
      grid-column: 1 / -1 !important; max-width: none !important;
    }
    body.gch-wide [data-gch-ungrid="2"] { grid-template-columns: auto minmax(0, 1fr) !important; }
    body.gch-wide infinite-scroller[data-test-id="chat-history-container"] { padding-inline: 24px !important; }

    /* Isolate off-screen turns & collapsed code blocks */
    .conversation-container { content-visibility: auto; contain-intrinsic-size: auto 480px; }
    .conversation-container.gch-has-open { content-visibility: visible !important; contain: none !important; }
    code-block { scroll-margin-top: 8px; }
    code-block:not([data-gch-open="1"]):not([data-gch-short="1"]) { contain: layout style paint; }
    code-block .animated-opacity { position: relative; }
    code-block:not([data-gch-open="1"]):not([data-gch-short="1"]) pre {
      max-height: var(--gch-collapsed-h) !important; overflow: hidden !important;
      -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%);
      mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent 100%);
    }
    code-block[data-gch-open="1"],
    code-block[data-gch-open="1"] > .code-block,
    code-block[data-gch-open="1"] .formatted-code-block-internal-container,
    code-block[data-gch-open="1"] .animated-opacity { overflow: clip !important; contain: none !important; }
    code-block[data-gch-open="1"] .code-block-decoration {
      position: sticky !important; top: 0 !important; z-index: 20 !important;
      background: var(--gch-code-hdr) !important; border-bottom: 1px solid var(--gch-border);
    }
    .gch-expand-zone {
      position: absolute; left: 0; right: 0; bottom: 0; height: 36px; z-index: 5;
      display: flex; align-items: flex-end; justify-content: center; padding-bottom: 4px;
      cursor: pointer; color: var(--gch-text); opacity: 0.45; transition: opacity 0.15s, color 0.15s; box-sizing: border-box;
    }
    .gch-expand-zone svg { transition: transform 0.15s; pointer-events: none; }
    .gch-expand-zone:hover { opacity: 0.95; color: var(--gch-active); }
    .gch-expand-zone:hover svg { transform: translateY(1px); }
    code-block[data-gch-open="1"] .gch-expand-zone,
    code-block[data-gch-short="1"] .gch-expand-zone { display: none !important; }
    .code-block-decoration { display: flex !important; align-items: center !important; }
    .gch-line-meta {
      margin-left: 8px; margin-right: auto; font: 400 12px/1 system-ui, -apple-system, sans-serif;
      font-variant-numeric: tabular-nums; color: var(--gch-muted); white-space: nowrap; pointer-events: none;
    }
    .code-block-decoration .buttons { display: inline-flex !important; align-items: center !important; }
    .gch-code-btn {
      display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px;
      padding: 0; margin: 0 2px; border: 0; border-radius: 50%; background: transparent; color: inherit;
      cursor: pointer; flex-shrink: 0; transition: background-color 0.15s, color 0.15s;
    }
    .gch-code-btn:hover { background-color: var(--gch-btn-hover); }
    .gch-toggle-btn.gch-open { color: var(--gch-active); }
    code-block:not([data-gch-open="1"]) .gch-top-btn { display: none !important; }

    /* ── Lightweight Inline Usage Line under the input pill ── */
    #gch-usage, #gch-usage * { box-sizing: border-box; }
    #gch-usage[hidden], #gch-usage [hidden] { display: none !important; }
    #gch-usage {
      position: relative; width: 100%; max-width: var(--gch-usage-w, 760px);
      margin: 4px auto 4px; padding: 0 14px; z-index: 45;
      font-family: system-ui, -apple-system, sans-serif; font-variant-numeric: tabular-nums; user-select: none;
    }
    #gch-usage [data-lv="ok"]     { --u-c: var(--gch-active); }
    #gch-usage [data-lv="warn"]   { --u-c: var(--gch-warn); }
    #gch-usage [data-lv="danger"] { --u-c: var(--gch-danger); }
    .gch-u-strip {
      display: flex; flex-direction: column; gap: 4px; padding: 4px 10px;
      border-radius: 10px; cursor: pointer; outline: none; transition: background-color 0.15s;
    }
    .gch-u-strip:hover { background: var(--gch-a-bg); }
    .gch-u-bar { position: relative; height: 3px; border-radius: 999px; background: var(--gch-track); transition: height 0.15s; }
    .gch-u-strip:hover .gch-u-bar, #gch-usage.gch-u-live .gch-u-bar { height: 4px; }
    .gch-u-fill {
      height: 100%; width: 0; max-width: 100%; border-radius: 999px;
      background: var(--u-c, var(--gch-active)); transition: width 0.35s cubic-bezier(0.2, 0, 0, 1), opacity 0.2s, background-color 0.2s;
    }
    .gch-u-tick {
      position: absolute; top: -2px; bottom: -2px; width: 2px; border-radius: 999px;
      background: var(--gch-text); opacity: 0.65; transform: translateX(-1px); pointer-events: none; transition: left 0.35s cubic-bezier(0.2, 0, 0, 1);
    }
    #gch-usage.gch-u-live:not(.gch-u-hover-wk) .gch-u-fill {
      width: 100% !important; opacity: 1 !important;
      background: linear-gradient(90deg, #4285f4 0%, #9b72cb 36%, #d96570 68%, #4285f4 100%);
      background-size: 200% 100%; animation: gch-u-flow 1.5s linear infinite;
    }
    #gch-usage.gch-u-live:not(.gch-u-hover-wk) .gch-u-tick { display: none !important; }
    #gch-usage.gch-u-loading:not(.gch-u-live) .gch-u-fill {
      width: 100% !important; opacity: 0.4 !important;
      background: linear-gradient(90deg, var(--gch-track) 0%, var(--gch-muted) 50%, var(--gch-track) 100%);
      background-size: 200% 100%; animation: gch-u-flow 1.4s linear infinite;
    }
    @keyframes gch-u-flow { to { background-position: -200% 0; } }
    .gch-u-meta {
      display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      align-items: center; gap: 8px; font-size: 11.5px; line-height: 15px; color: var(--gch-muted); white-space: nowrap;
    }
    .gch-u-left { display: flex; align-items: center; gap: 5px; min-width: 0; }
    .gch-u-mid { justify-self: center; font-size: 10.5px; color: var(--gch-muted); opacity: 0.85; transition: color 0.15s, opacity 0.15s; }
    .gch-u-strip:hover .gch-u-mid { opacity: 1; color: var(--gch-text); }
    .gch-u-mid[data-err="1"] { color: var(--gch-danger-t); opacity: 1; }
    .gch-u-right { display: flex; align-items: center; justify-content: flex-end; gap: 5px; min-width: 0; transition: color 0.15s; }
    .gch-u-live-dot { display: none; width: 6px; height: 6px; border-radius: 50%; background: #9b72cb; flex-shrink: 0; animation: gch-u-pulse 1.2s ease-in-out infinite; }
    #gch-usage.gch-u-live .gch-u-live-dot { display: inline-block; }
    @keyframes gch-u-pulse { 0%, 100% { transform: scale(0.85); opacity: 0.65; } 50% { transform: scale(1.15); opacity: 1; } }
    .gch-u-main { color: var(--gch-text); font-weight: 500; flex-shrink: 0; }
    .gch-u-week { color: var(--gch-text); opacity: 0.88; font-weight: 500; flex-shrink: 0; }
    #gch-usage.gch-u-hover-wk .gch-u-week { color: var(--gch-active); opacity: 1; }
    #gch-usage.gch-u-hover-wk .gch-u-main { opacity: 0.72; }
    .gch-u-main[data-lv="warn"], .gch-u-week[data-lv="warn"] { color: var(--gch-warn-t) !important; }
    .gch-u-main[data-lv="danger"], .gch-u-week[data-lv="danger"] { color: var(--gch-danger-t) !important; font-weight: 600; }
    .gch-u-sep { opacity: 0.45; }
    .gch-u-sub, .gch-u-wk-sub { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .gch-u-sub[data-tone="err"] { color: var(--gch-danger-t); }
    .gch-u-sub[data-tone="delta"] { color: var(--gch-active); font-weight: 500; }
    @media (max-width: 580px) { .gch-u-sub, .gch-u-sep, .gch-u-wk-sub, .gch-u-wk-sep { display: none !important; } }

    /* Docked right sidebar */
    #gch-minimap {
      position: fixed; top: 0; right: 0; bottom: 0; width: var(--gch-dock-w); z-index: 120;
      display: none; flex-direction: column; background: var(--gch-sidebar-bg);
      border-left: 1px solid var(--gch-border); user-select: none; box-sizing: border-box;
      font-family: system-ui, -apple-system, sans-serif;
    }
    #gch-minimap.gch-visible { display: flex; }
    .gch-mm-resizer { position: absolute; left: -3px; top: 0; bottom: 0; width: 7px; cursor: ew-resize; z-index: 5; }
    .gch-mm-resizer::after { content: ""; position: absolute; left: 3px; top: 0; bottom: 0; width: 2px; background: transparent; transition: background-color 0.15s; }
    .gch-mm-resizer:hover::after, #gch-minimap.gch-resizing .gch-mm-resizer::after { background: var(--gch-active); }

    /* Uniform, aligned 2-row control bar */
    .gch-mm-header, .gch-mm-sizes { display: flex; align-items: center; gap: 3px; padding: 0 6px; flex-shrink: 0; box-sizing: border-box; }
    .gch-mm-header { padding-top: 6px; padding-bottom: 4px; }
    .gch-mm-sizes { padding-top: 0; padding-bottom: 6px; border-bottom: 1px solid var(--gch-border); }
    .gch-ctrl-gap { margin-right: auto; }
    .gch-ctrl-btn {
      position: relative; display: inline-flex; align-items: center; justify-content: center;
      width: 22px; height: 22px; padding: 0; border: 1px solid transparent; border-radius: 6px;
      background: var(--gch-a-bg); color: var(--gch-muted); font: 700 10.5px/1 ui-monospace, monospace;
      cursor: pointer; flex-shrink: 0; box-sizing: border-box; transition: background-color 0.12s, color 0.12s, border-color 0.12s;
    }
    .gch-ctrl-btn:hover { background: var(--gch-btn-hover); color: var(--gch-text); border-color: var(--gch-border); }
    .gch-ctrl-btn.gch-on, .gch-ctrl-btn.gch-busy { background: var(--gch-code-bg); color: var(--gch-active); }
    .gch-ctrl-btn.gch-lines-btn { width: auto; min-width: 28px; padding: 0 5px; color: var(--gch-text); font-size: 10px; font-variant-numeric: tabular-nums; }
    .gch-ctrl-btn[data-tag]::after {
      content: attr(data-tag); position: absolute; right: 1px; bottom: 0;
      font: 700 7.5px/1 ui-monospace, monospace; color: var(--gch-active); pointer-events: none;
    }
    .gch-hide-btn .gch-hi-hov { opacity: 0; transition: opacity 0.12s; }
    .gch-hide-btn:hover .gch-hi-hov { opacity: 1; }
    .gch-sz-group { display: inline-flex; align-items: center; height: 22px; padding: 0 2px; border-radius: 6px; background: var(--gch-a-bg); flex-shrink: 0; box-sizing: border-box; }
    .gch-sz-lbl { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--gch-muted); cursor: pointer; }
    .gch-sz-lbl:hover, .gch-sz-lbl.gch-mod { color: var(--gch-active); }
    .gch-sz-btn { width: 14px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--gch-text); font: 600 11px/1 system-ui, -apple-system, sans-serif; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .gch-sz-btn:hover { background: var(--gch-btn-hover); color: var(--gch-active); }

    #gch-reopen-btn {
      position: fixed; top: 50%; right: 0; transform: translateY(-50%); z-index: 120;
      display: none; align-items: center; justify-content: center; width: 20px; height: 54px; padding: 0;
      border: 1px solid var(--gch-border); border-right: 0; border-radius: 10px 0 0 10px;
      background: var(--gch-sidebar-bg); color: var(--gch-muted); cursor: pointer; opacity: 0.65;
      transition: width 0.15s, opacity 0.15s, color 0.15s, background-color 0.15s;
    }
    #gch-reopen-btn.gch-visible { display: flex; }
    #gch-reopen-btn:hover { width: 26px; opacity: 1; color: var(--gch-active); background: var(--gch-code-hdr); }

    .gch-mm-status {
      display: none; padding: 5px 8px; font-size: 11px; line-height: 1.25; color: var(--gch-active);
      border-bottom: 1px solid var(--gch-border); cursor: pointer; text-align: center; flex-shrink: 0;
    }
    .gch-mm-status.gch-show { display: block; }

    /* ── Adaptive 1A + 2A Minimap Body (Short Content-Rich Cards | Edge-to-Edge Fill | Hover-Pan + 4px Rail) ── */
    .gch-mm-body {
      position: relative; flex: 1 1 auto; min-height: 0; display: flex; align-items: stretch; overflow: hidden;
    }
    .gch-mm-rail {
      display: none; position: relative; flex: 0 0 4px; margin: 5px 0 6px 4px;
      border-radius: 999px; background: var(--gch-a-bg); overflow: hidden; pointer-events: none;
    }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-rail { display: block; }
    .gch-mm-rail-marks { position: absolute; inset: 0; pointer-events: none; }
    .gch-mm-tick {
      position: absolute; left: 0; right: 0; height: 2px; border-radius: 1px; opacity: 0.65;
    }
    .gch-mm-tick-c { background: var(--gch-active); }
    .gch-mm-tick-m { background: var(--gch-img-fg); }
    .gch-mm-rail-thumb {
      position: absolute; left: 0; right: 0; top: 0; height: 24px;
      border-radius: 999px; background: var(--gch-active); opacity: 0.68;
      transition: opacity 0.15s;
    }
    .gch-mm-body.gch-pan-hover .gch-mm-rail-thumb { opacity: 0.96; }

    .gch-mm-viewport {
      position: relative; flex: 1 1 auto; min-width: 0; height: 100%; overflow: hidden;
    }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-viewport[data-fade="top"] {
      -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 100%);
      mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 100%);
    }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-viewport[data-fade="bottom"] {
      -webkit-mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 16px), transparent 100%);
      mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 16px), transparent 100%);
    }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-viewport[data-fade="both"] {
      -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%);
      mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%);
    }

    .gch-mm-list {
      position: relative; height: 100%; display: flex; flex-direction: column;
      gap: 2px; padding: 4px 5px 6px 5px; box-sizing: border-box;
    }
    .gch-mm-body[data-mm-mode="short"] .gch-mm-list {
      gap: 4px; padding: 5px 6px 8px 6px;
    }
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-list {
      height: auto; gap: 1.5px; padding: 4px 5px 6px 4px; will-change: transform;
    }
    #gch-minimap.gch-scrubbing .gch-mm-viewport { cursor: grabbing; }

    .gch-mm-item {
      position: relative; overflow: hidden; flex: 1 1 0; min-height: 0;
      display: flex; align-items: center; gap: 4px;
      padding: 2px 6px 2px 9px; border-radius: 5px; border: 0;
      background: var(--gch-a-bg); cursor: pointer; box-sizing: border-box;
      transition: background-color 0.12s, box-shadow 0.12s;
    }
    .gch-mm-top {
      display: flex; align-items: center; gap: 4px; width: 100%; min-width: 0;
    }
    .gch-mm-a {
      display: none; color: var(--gch-muted);
      font-size: calc(10.5px * var(--gch-fs-map)); line-height: 1.3;
      padding-top: 4px; border-top: 1px solid var(--gch-border);
      white-space: pre-line; overflow: hidden;
      -webkit-box-orient: vertical; -webkit-line-clamp: var(--gch-mm-a-lines, 3);
    }
    .gch-mm-a:empty { display: none !important; }

    /* 1A: Content-rich capped short cards */
    .gch-mm-body[data-mm-mode="short"] .gch-mm-item {
      flex: 1 1 0; max-height: var(--gch-mm-card-max, 145px);
      flex-direction: column; align-items: stretch; justify-content: flex-start;
      gap: 4px; padding: 6px 7px 6px 10px; border-radius: 7px;
    }
    .gch-mm-body[data-mm-mode="short"] .gch-mm-top { align-items: flex-start; }
    .gch-mm-body[data-mm-mode="short"] .gch-mm-q {
      white-space: normal; display: -webkit-box; font-weight: 600;
      -webkit-line-clamp: var(--gch-mm-q-lines, 2); -webkit-box-orient: vertical; line-height: 1.28;
    }
    .gch-mm-body[data-mm-mode="short"][data-show-a="1"] .gch-mm-a { display: -webkit-box; }

    /* 2A: Hover-pan full-size single-line rows */
    .gch-mm-body[data-mm-mode="pan"] .gch-mm-item {
      flex: 0 0 var(--gch-mm-row-h); height: var(--gch-mm-row-h);
    }

    .gch-mm-item::before {
      content: ""; display: none; position: absolute; left: 2px; width: 3px;
      top: var(--gch-w-top, 0%); height: var(--gch-w-h, 0%);
      border-radius: 999px; background: var(--gch-active); pointer-events: none; transition: width 0.1s;
    }
    .gch-mm-item.gch-in-view { background: var(--gch-inview-bg) !important; }
    .gch-mm-item.gch-in-view::before { display: block; }
    #gch-minimap.gch-scrubbing .gch-mm-item.gch-in-view::before { width: 4.5px; }
    .gch-mm-item:hover { background: var(--gch-btn-hover); box-shadow: inset 0 0 0 1px var(--gch-border); }
    .gch-mm-item.gch-cached { opacity: 0.55; outline: 1px dashed var(--gch-border); outline-offset: -1px; }
    .gch-mm-q {
      flex: 1 1 auto; min-width: 0; margin-right: 2px; color: var(--gch-text);
      font-size: calc(11.5px * var(--gch-fs-map)); line-height: 1.22;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .gch-mm-pill {
      display: inline-flex; align-items: center; gap: 2px; flex: 0 0 auto;
      padding: 0 4px; border-radius: 4px;
      font: 500 calc(9.5px * var(--gch-fs-map))/1.22 ui-monospace, monospace;
      font-variant-numeric: tabular-nums; white-space: nowrap;
    }
    .gch-mm-pill svg { width: calc(9.5px * var(--gch-fs-map)); height: calc(9.5px * var(--gch-fs-map)); flex-shrink: 0; }
    .gch-mm-code { background: var(--gch-code-bg); color: var(--gch-active); }
    .gch-mm-img { background: var(--gch-img-bg); color: var(--gch-img-fg); }
    .gch-mm-vid { background: var(--gch-vid-bg); color: var(--gch-vid-fg); }

    /* Rich hover preview popup */
    #gch-mm-tip {
      position: fixed; z-index: 200; display: none; width: 460px; max-width: 52vw; max-height: 74vh;
      overflow: hidden; padding: 13px 15px; border-radius: 12px;
      background: var(--gch-tip-bg); border: 1px solid var(--gch-border);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38); pointer-events: none;
      font-family: system-ui, -apple-system, sans-serif; box-sizing: border-box;
    }
    #gch-mm-tip.gch-show { display: block; }
    #gch-mm-tip.gch-tip-compact { width: auto; max-width: 320px; padding: 8px 11px; }
    .gch-tip-title {
      color: var(--gch-text); font-size: clamp(14px, calc(14.5px * var(--gch-fs-map)), 20px);
      font-weight: 700; line-height: 1.35; margin-bottom: 4px;
      display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
    }
    .gch-tip-title:last-child { margin-bottom: 0; }
    .gch-tip-meta { font-size: 11px; font-weight: 600; color: var(--gch-active); margin-bottom: 6px; letter-spacing: 0.1px; }
    .gch-tip-q {
      color: var(--gch-text); font-size: clamp(13.5px, calc(14px * var(--gch-fs-map)), 19px);
      font-weight: 600; line-height: 1.38; padding-bottom: 8px; margin-bottom: 8px;
      border-bottom: 1px solid var(--gch-border);
      display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden;
    }
    .gch-tip-q:last-child { padding-bottom: 0; margin-bottom: 0; border-bottom: 0; }
    .gch-tip-a {
      color: var(--gch-muted); font-size: clamp(13px, calc(13.5px * var(--gch-fs-map)), 18.5px);
      line-height: 1.44; white-space: pre-line;
      display: -webkit-box; -webkit-line-clamp: 16; -webkit-box-orient: vertical; overflow: hidden;
    }
    .gch-tip-codes { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; }
    #gch-mm-tip .gch-mm-pill { gap: 4px; padding: 2px 7px; font-size: clamp(11px, calc(11.5px * var(--gch-fs-map)), 16px); }
    #gch-mm-tip .gch-mm-pill svg { width: clamp(11px, calc(12px * var(--gch-fs-map)), 16px); height: clamp(11px, calc(12px * var(--gch-fs-map)), 16px); }
    .gch-flash { outline: 2px solid var(--gch-active) !important; outline-offset: 4px; border-radius: 8px; }
  `;
  (document.head || document.documentElement).appendChild(style);

  // --- 2. Web Audio sound cues, generation watcher & "Answer now" lift ---
  function getAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx?.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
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

  function isGeminiGenerating() {
    const input = document.querySelector(INPUT_AREA_SEL);
    if (!input) return false;
    const stopEl = input.querySelector(INPUT_STOP_SEL);
    return Boolean(stopEl && !stopEl.hidden && stopEl.style.display !== 'none');
  }

  function clearAnswerNowLift() {
    if (!liftedAnswerEl) return;
    delete liftedAnswerEl.dataset.gchLift;
    liftedAnswerEl.style.removeProperty('--gch-lift-y');
    liftedAnswerEl = null;
  }

  function liftAnswerNow(force = false) {
    const now = Date.now();
    if (!force && now - lastLiftCheckAt < 650) return;
    lastLiftCheckAt = now;

    const input = document.querySelector('input-area-v2, .input-area, .input-area-container');
    if (!input) return;
    const inputRect = input.getBoundingClientRect();
    if (inputRect.height === 0) return;

    let target = (liftedAnswerEl?.isConnected && liftedAnswerEl.getBoundingClientRect().height > 0)
      ? liftedAnswerEl
      : null;

    if (!target) {
      const root = document.querySelector('chat-window') || document.body;
      for (const el of root.querySelectorAll('button, [role="button"]')) {
        if (el.closest('#gch-minimap, #gch-usage, bard-sidenav, input-area-v2')) continue;
        const tStr = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!tStr || tStr.length > 48 || !ANSWER_NOW_RE.test(tStr)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        target = el.closest('gem-button') || el;
        break;
      }
    }

    if (!target) {
      clearAnswerNowLift();
      return;
    }

    if (liftedAnswerEl && liftedAnswerEl !== target) clearAnswerNowLift();
    const curLift = parseFloat(target.style.getPropertyValue('--gch-lift-y')) || 0;
    const rawBottom = target.getBoundingClientRect().bottom + curLift;
    const needed = Math.max(0, Math.ceil(rawBottom - (inputRect.top - 14)));

    if (needed > 0) {
      target.dataset.gchLift = '1';
      target.style.setProperty('--gch-lift-y', `${needed}px`);
      liftedAnswerEl = target;
    } else {
      clearAnswerNowLift();
    }
  }

  function stopStreamPoll() {
    if (streamPollTimer) {
      clearInterval(streamPollTimer);
      streamPollTimer = null;
    }
    if (U.charIdleId && typeof cancelIdleCallback === 'function') {
      cancelIdleCallback(U.charIdleId);
      U.charIdleId = 0;
    }
  }

  function startStreamPoll() {
    if (streamPollTimer) return;
    streamPollTimer = setInterval(() => {
      checkGenerationState();
      tickUsageLive();
    }, 1000);
  }

  function checkGenerationState() {
    const busy = isGeminiGenerating();
    if (busy) liftAnswerNow(false);
    else clearAnswerNowLift();

    if (genState === 'init') {
      genState = busy ? 'busy' : 'idle';
      if (busy) {
        startUsageLive();
        startStreamPoll();
      }
      return;
    }

    if (busy) {
      clearTimeout(doneDebounceTimer);
      doneDebounceTimer = null;
      if (genState === 'idle') {
        genState = 'busy';
        if (sndStart > 0 && !batchIndexJob && Date.now() >= suppressSoundUntil) playSound('start', sndStart);
        startUsageLive();
      }
      startStreamPoll();
      return;
    }

    if (genState === 'busy' && !doneDebounceTimer) {
      doneDebounceTimer = setTimeout(() => {
        doneDebounceTimer = null;
        if (isGeminiGenerating()) return;
        if (genState === 'busy') {
          genState = 'idle';
          stopStreamPoll();
          if (sndDone > 0 && !batchIndexJob && Date.now() >= suppressSoundUntil) playSound('done', sndDone);
          endUsageLive();
          scheduleSync();
        }
      }, 800);
    }
  }

  function scheduleGenCheck() {
    if (genCheckTimer) return;
    genCheckTimer = setTimeout(() => {
      genCheckTimer = null;
      checkGenerationState();
    }, 220);
  }

  // --- 3. Flexible Default Model Lock, Native Tooltip Note & Lightweight 5h/Weekly Usage Line ---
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
    const prevFull = savedModelPref.full;
    savedModelPref = { primary: pill.primary, secondary: pill.secondary || '', full: pill.full || pill.primary };
    lastObservedModelFull = savedModelPref.full;
    GM_setValue('modelPref', JSON.stringify(savedModelPref));
    U.model = savedModelPref.full;
    updateUsageButton();
    if (notify && (savedModelPref.full !== prevFull || isModelLockOn())) {
      setStatus(`🔒 ${t('modelSaved')}: ${savedModelPref.full}`, 2400);
    }
  }

  function clearModelTooltipNotes() {
    document.querySelectorAll('.cdk-overlay-container .gch-model-tip-note').forEach((n) => n.remove());
  }

  function decorateModelTooltip() {
    if (!modelBtnHovered || !isModelLockOn()) {
      clearModelTooltipNotes();
      return;
    }
    const label = savedModelPref.full
      ? `🔒 ${t('modLocked')}: ${savedModelPref.full} (${t('modChangeHint')})`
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
    if (modelBtnHovered === active) return;
    modelBtnHovered = active;
    modelTipObs?.disconnect();
    modelTipObs = null;

    if (!active) {
      clearModelTooltipNotes();
      return;
    }
    if (!isModelLockOn()) return;

    const overlay = document.querySelector('.cdk-overlay-container');
    if (overlay) {
      modelTipObs = new MutationObserver(() => {
        if (modelBtnHovered && isModelLockOn()) decorateModelTooltip();
      });
      modelTipObs.observe(overlay, { childList: true, subtree: true });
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
    for (const el of document.querySelectorAll('.cdk-overlay-container [role="menuitem"], .cdk-overlay-container [role="menuitemradio"], .cdk-overlay-container .mat-mdc-menu-item')) {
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
    if (!isModelLockOn() || modelEnforcing || batchIndexJob || genState === 'busy') return;
    if (!savedModelPref?.primary) return;
    if (!force && modelLockPathTried === location.pathname) return;

    const cur = readModelPill();
    if (!cur.btn) return;

    const wantP = savedModelPref.primary.toLowerCase();
    const wantS = (savedModelPref.secondary || '').toLowerCase();
    const needPrimary = cur.primary.toLowerCase() !== wantP;
    const needSecondary = Boolean(wantS && cur.secondary.toLowerCase() !== wantS);

    modelLockPathTried = location.pathname;
    if (!needPrimary && !needSecondary) return;

    modelEnforcing = true;
    document.body?.classList.add('gch-silent-menu');

    try {
      if (needPrimary) {
        cur.btn.click();
        const items = await waitForMenuItems(1, 850);
        const match = items.find((el) => !isMenuItemLocked(el) && matchesModelToken(getMenuItemCleanText(el), savedModelPref.primary));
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
          const secMatch = subItems.find((el) => !isMenuItemLocked(el) && matchesModelToken(getMenuItemCleanText(el), savedModelPref.secondary));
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
        lastObservedModelFull = finalPill.full;
      }
    } finally {
      await sleepMs(60);
      document.body?.classList.remove('gch-silent-menu');
      modelEnforcing = false;
    }
  }

  function scheduleModelEnforce(delayMs = 450, force = false) {
    if (!isModelLockOn() || !savedModelPref?.primary) return;
    clearTimeout(modelEnforceTimer);
    modelEnforceTimer = setTimeout(() => {
      modelEnforceTimer = 0;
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
    const uM = l === 'ru' ? ' мин' : l === 'uk' ? ' хв' : l === 'zh' ? '分' : 'm';
    const uH = l === 'ru' ? ' ч' : l === 'uk' ? ' г' : l === 'zh' ? '时' : 'h';
    const uD = l === 'ru' || l === 'uk' ? ' д' : l === 'zh' ? '天' : l === 'de' ? 'T' : 'd';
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
    try {
      return new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit' }).format(ts);
    } catch { return ''; }
  }

  function fmtLocalDateTime(ts) {
    try {
      return new Intl.DateTimeFormat(getLocale(), {
        month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
      }).format(ts);
    } catch { return ''; }
  }

  function usageLevel(pct) {
    return pct >= USAGE_CFG.dangerPct ? 'danger' : pct >= USAGE_CFG.warnPct ? 'warn' : 'ok';
  }

  function computeUsage(data) {
    if (!data) return null;
    if (data.isFree || data.subscriptionTier === 'FREE') {
      return {
        tier: 'FREE', isFree: true,
        session: { pct: 0, level: 'ok', isFree: true },
        weekly: { pct: 0, level: 'ok', isFree: true },
      };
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

    return {
      tier, isFree: false,
      session: parsePool('GXU_FIVE_HOURLY', USAGE_CFG.sessionMs),
      weekly: parsePool('GXU_WEEKLY', USAGE_CFG.weeklyMs),
    };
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

        let fullChunk = '';
        for (const m of html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)) {
          const body = (m[1] || '').trim();
          if (!body.startsWith('{') || !body.includes('"chunk"')) continue;
          try {
            const parsed = JSON.parse(body);
            for (const ev of parsed.events || []) {
              if (ev.kind === 'chunk') fullChunk += ev.chunk;
            }
          } catch {}
        }
        if (!fullChunk) throw new Error('No usage chunk');

        const arr = JSON.parse(fullChunk);
        if (myGen !== U.fetchGen) return U.data;

        let info = (Array.isArray(arr) ? arr : [])
          .map((i) => i?.data?.viewer?.rpcs?.getUsageInfo)
          .find(Boolean);
        if (!info) {
          const isFree = (Array.isArray(arr) ? arr : []).some((i) => i?.data && i.data.viewer === null)
            || html.includes('DATA_FETCHING_EXCEPTION')
            || html.includes('gemini_out_of_quota_input_inline_upgrade_banner');
          if (isFree) info = { subscriptionTier: 'FREE', isFree: true, pools: [] };
          else throw new Error('getUsageInfo missing');
        }
        U.data = info;
        U.lastFetchAt = Date.now();
        U.error = null;
      } catch (err) {
        if (myGen !== U.fetchGen) return U.data;
        U.error = err?.name === 'AbortError' ? 'Timeout' : String(err?.message || err);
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

  function buildUsageUI() {
    const root = document.createElement('div');
    root.id = 'gch-usage';
    root.className = 'gch-u-loading';

    const strip = document.createElement('div');
    strip.className = 'gch-u-strip';
    strip.setAttribute('role', 'button');
    strip.tabIndex = 0;

    const bar = document.createElement('div');
    bar.className = 'gch-u-bar';
    const fill = document.createElement('div');
    fill.className = 'gch-u-fill';
    fill.dataset.lv = 'ok';
    const tick = document.createElement('div');
    tick.className = 'gch-u-tick';
    tick.style.display = 'none';
    bar.append(fill, tick);

    const meta = document.createElement('div');
    meta.className = 'gch-u-meta';

    const left = document.createElement('div');
    left.className = 'gch-u-left';
    const liveDot = document.createElement('span');
    liveDot.className = 'gch-u-live-dot';
    const main = document.createElement('span');
    main.className = 'gch-u-main';
    const sep = document.createElement('span');
    sep.className = 'gch-u-sep';
    sep.textContent = '·';
    const sub = document.createElement('span');
    sub.className = 'gch-u-sub';
    left.append(liveDot, main, sep, sub);

    const mid = document.createElement('span');
    mid.className = 'gch-u-mid';

    const right = document.createElement('div');
    right.className = 'gch-u-right';
    const week = document.createElement('span');
    week.className = 'gch-u-week';
    const wkSep = document.createElement('span');
    wkSep.className = 'gch-u-sep gch-u-wk-sep';
    wkSep.textContent = '·';
    const wkSub = document.createElement('span');
    wkSub.className = 'gch-u-wk-sub';
    right.append(week, wkSep, wkSub);

    meta.append(left, mid, right);
    strip.append(bar, meta);
    root.appendChild(strip);

    strip.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      U.hovered = true;
      root.classList.add('gch-u-hover-wk');
      renderUsage();
    });
    strip.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      U.hovered = false;
      root.classList.remove('gch-u-hover-wk');
      renderUsage();
    });
    strip.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey) {
        window.open(U.user?.usagePath || '/usage', '_blank', 'noopener');
        return;
      }
      triggerUsageRefresh();
    });
    strip.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerUsageRefresh();
      }
    });

    return { root, strip, fill, tick, main, sep, sub, mid, week, wkSep, wkSub };
  }

  async function triggerUsageRefresh() {
    if (!U.ui || !isUsageBarOn() || U.manualBusy) return;
    U.manualBusy = true;
    U.ui.mid.textContent = `↻ ${t('sync')}`;
    U.ui.mid.dataset.err = '';
    try {
      await refreshUsage(true);
    } finally {
      U.manualBusy = false;
      renderUsage();
    }
  }

  function renderUsage() {
    const ui = U.ui;
    if (!ui || !isUsageBarOn()) return;
    const v = (U.view = computeUsage(U.data));
    const ses = v?.session;
    const wk = v?.weekly;
    const g = U.gen;

    ui.root.classList.toggle('gch-u-loading', !U.data && !U.error);

    const activePool = (U.hovered && wk && !wk.isFree) ? wk : ses;
    const barPct = activePool && !activePool.isFree ? activePool.pct : 0;
    ui.fill.style.width = `${barPct}%`;
    ui.fill.style.opacity = barPct > 0 ? '1' : '0';
    ui.fill.dataset.lv = activePool?.level || 'ok';

    if (activePool && activePool.elapsed != null && !activePool.isFree) {
      ui.tick.style.display = '';
      ui.tick.style.left = `${activePool.elapsed * 100}%`;
    } else {
      ui.tick.style.display = 'none';
    }

    let mainTxt = '';
    let subTxt = '';
    let tone = '';
    let mainLv = 'ok';
    let wkTxt = '';
    let wkSubTxt = '';
    let wkLv = 'ok';

    if (U.mode === 'live' && g) {
      const sec = Math.floor((Date.now() - g.start) / 1000);
      mainTxt = `${t('gen')} ${fmtSec(sec)}`;
      subTxt = g.chars ? `${g.chars.toLocaleString(getLocale())} ${t('chars')}` : '';
      if (U.hovered && wk && !wk.isFree) {
        wkTxt = `${t('wk')}: ${fmtPct(wk.pct)}%`;
        wkLv = wk.level;
        const wd = wk.resetAt ? fmtDur(wk.resetAt - Date.now()) : '';
        wkSubTxt = wd ? `${t('reset')} ${wd}` : '';
      } else {
        wkTxt = `${U.model} ${t('responding')}`;
      }
    } else if (U.mode === 'done' && g) {
      const sec = Math.max(1, Math.round((g.end - g.start) / 1000));
      const cStr = g.chars ? `${g.chars.toLocaleString(getLocale())} ${t('chars')}` : '';
      mainTxt = `${t('done')} · ${fmtSec(sec)}`;
      if (g.syncing) {
        subTxt = cStr ? `${cStr} · ${t('sync')}` : t('sync');
      } else if (g.delta > 0.04) {
        subTxt = cStr ? `${cStr} · +${fmtPct(g.delta)}%` : `+${fmtPct(g.delta)}%`;
        tone = 'delta';
      } else {
        subTxt = cStr;
      }
      if (wk && !wk.isFree) {
        wkTxt = `${t('wk')}: ${fmtPct(wk.pct)}%`;
        wkLv = wk.level;
        const wd = wk.resetAt ? fmtDur(wk.resetAt - Date.now()) : '';
        wkSubTxt = wd || '';
      }
    } else if (!U.data && !U.error) {
      mainTxt = t('loadLim');
    } else if (v?.isFree) {
      mainTxt = 'Free';
      subTxt = U.error ? t('err') : t('dynQuota');
      if (U.error) { tone = 'err'; mainLv = 'danger'; }
      wkTxt = t('std');
    } else {
      mainTxt = ses ? `${t('h5')}: ${fmtPct(ses.pct)}%` : `${t('h5')}: --%`;
      mainLv = U.error ? 'danger' : (ses?.level || 'ok');
      if (U.error) {
        subTxt = t('err');
        tone = 'err';
      } else if (ses?.resetAt) {
        const d = fmtDur(ses.resetAt - Date.now());
        subTxt = d ? `${t('reset')} ${d}` : t('soon');
      }
      if (wk) {
        wkTxt = `${t('wk')}: ${fmtPct(wk.pct)}%`;
        wkLv = wk.level;
        if (wk.resetAt) {
          const wd = fmtDur(wk.resetAt - Date.now());
          wkSubTxt = wd ? `${t('reset')} ${wd}` : t('soon');
        }
      } else if (v?.tier && TIER_LABELS[v.tier]) {
        wkTxt = TIER_LABELS[v.tier];
      }
    }

    let midTxt = '';
    if (U.manualBusy) midTxt = `↻ ${t('sync')}`;
    else if (U.error) midTxt = `↻ ${t('retry')}`;
    else if (U.lastFetchAt) midTxt = fmtRelAgo(Date.now() - U.lastFetchAt);

    ui.main.textContent = mainTxt;
    ui.main.dataset.lv = mainLv;
    ui.sub.textContent = subTxt;
    ui.sub.dataset.tone = tone;
    ui.sub.hidden = !subTxt;
    ui.sep.hidden = !subTxt;

    ui.mid.textContent = midTxt;
    ui.mid.dataset.err = U.error ? '1' : '';

    ui.week.textContent = wkTxt;
    ui.week.dataset.lv = wkLv;
    ui.wkSub.textContent = wkSubTxt;
    ui.wkSub.hidden = !wkSubTxt;
    ui.wkSep.hidden = !wkSubTxt;

    const tipParts = [];
    if (v?.tier && TIER_LABELS[v.tier]) tipParts.push(`${TIER_LABELS[v.tier]}${U.user?.email ? ` (${U.user.email})` : ''}`);
    if (ses && !ses.isFree) {
      const sClk = ses.resetAt ? ` (${t('at')} ${fmtLocalClock(ses.resetAt)})` : '';
      const sEl = ses.elapsed != null ? ` · ${Math.round(ses.elapsed * 100)}% ${t('elapsed')}` : '';
      tipParts.push(`${t('h5')}: ${fmtPct(ses.pct)}%${sClk}${sEl}`);
    }
    if (wk && !wk.isFree) {
      const wClk = wk.resetAt ? ` (${t('at')} ${fmtLocalDateTime(wk.resetAt)})` : '';
      const wEl = wk.elapsed != null ? ` · ${Math.round(wk.elapsed * 100)}% ${t('elapsed')}` : '';
      tipParts.push(`${t('weekFull')}: ${fmtPct(wk.pct)}%${wClk}${wEl}`);
    }
    tipParts.push(t('clickUsage'));
    ui.strip.title = tipParts.join('\n');
  }

  async function refreshUsage(force = false) {
    if (!isUsageBarOn() || !U.ui || (!force && document.hidden)) return U.data;
    const data = await fetchUsageData(Boolean(force));
    renderUsage();
    return data;
  }

  function getLastMessageContent() {
    const resps = document.querySelectorAll('#chat-history model-response');
    if (!resps.length) return null;
    const msgs = resps[resps.length - 1].querySelectorAll('message-content');
    return msgs.length ? msgs[msgs.length - 1] : null;
  }

  function countUsageChars(g) {
    const el = getLastMessageContent();
    if (!el) return 0;
    const txt = (el.textContent || '').trim();
    if (g && el === g.prevEl && !g.changed) {
      if (txt === g.prevTxt) return 0;
      g.changed = true;
    }
    return txt.length;
  }

  function startUsageLive() {
    if (!isUsageBarOn() || !U.ui) return;
    clearTimeout(U.doneTimer);
    detectActiveModel(true);
    const prevEl = getLastMessageContent();
    U.mode = 'live';
    U.lastCharAt = 0;
    U.gen = {
      start: Date.now(), end: 0, chars: 0,
      basePct: U.view?.session?.pct ?? null,
      syncing: false, delta: null, prevEl,
      prevTxt: prevEl ? (prevEl.textContent || '').trim() : '',
      changed: false,
    };
    U.ui.root.classList.add('gch-u-live');
    renderUsage();
  }

  function tickUsageLive() {
    if (!isUsageBarOn() || U.mode !== 'live' || !U.gen) return;
    renderUsage();
    const now = Date.now();
    if (now - U.lastCharAt < 3000 || U.charIdleId) return;
    U.lastCharAt = now;
    const measure = () => {
      U.charIdleId = 0;
      if (U.mode !== 'live' || !U.gen) return;
      U.gen.chars = Math.max(U.gen.chars, countUsageChars(U.gen));
      renderUsage();
    };
    if (typeof requestIdleCallback === 'function') U.charIdleId = requestIdleCallback(measure);
    else measure();
  }

  async function endUsageLive() {
    const g = U.gen;
    if (!isUsageBarOn() || !U.ui || U.mode !== 'live' || !g) return;
    g.end = Date.now();
    g.chars = Math.max(g.chars, countUsageChars(g));
    g.syncing = true;
    U.mode = 'done';
    U.ui.root.classList.remove('gch-u-live');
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
    if (!isUsageBarOn() || !U.ui || !U.anchor?.isConnected) return;
    const w = U.anchor.offsetWidth;
    if (w >= 240) U.ui.root.style.setProperty('--gch-usage-w', `${w}px`);
  }

  function ensureUsageBar() {
    const show = isUsageBarOn();
    document.body?.classList.toggle('gch-usage-on', show);
    if (!show) {
      if (U.ui) U.ui.root.hidden = true;
      return;
    }

    const anchor = U.anchor?.isConnected ? U.anchor : document.querySelector('input-area-v2');
    if (!anchor) return;
    if (!anchor.querySelector('rich-textarea, .ql-editor, [contenteditable="true"]')) return;
    U.anchor = anchor;

    const container = anchor.closest('.input-area-container') || anchor.parentElement;
    if (!container) return;

    const firstInit = !U.ui;
    if (firstInit) U.ui = buildUsageUI();
    U.ui.root.hidden = false;

    const toggle = container.querySelector('chat-spark-toggle');
    if (toggle?.parentNode === container) {
      if (toggle.previousElementSibling !== U.ui.root) container.insertBefore(U.ui.root, toggle);
    } else if (anchor.nextElementSibling !== U.ui.root) {
      anchor.insertAdjacentElement('afterend', U.ui.root);
    }

    syncUsageWidth();
    if (firstInit || (!U.data && !U.inflight)) {
      renderUsage();
      refreshUsage(true);
    } else {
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

  let lastModelBtnClickAt = 0;

  // --- 4. Text scales, resizable left sidebar, Top/Notebooks spoilers, History & Geo icons ---
  function applyTextScales() {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--gch-fs-left', String(scales.left));
    rootStyle.setProperty('--gch-fs-chat', String(scales.chat));
    rootStyle.setProperty('--gch-fs-map', String(scales.map));
    document.body?.classList.toggle('gch-fs-left-on', scales.left !== 1);
    document.body?.classList.toggle('gch-fs-chat-on', scales.chat !== 1);

    for (const key of ['left', 'chat', 'map']) {
      const lbl = scaleLabels[key];
      if (!lbl) continue;
      lbl.classList.toggle('gch-mod', scales[key] !== 1);
      lbl.title = `${lbl.dataset.baseTip} (${Math.round(scales[key] * 100)}%)`;
    }
  }

  function changeScale(key, delta) {
    scales[key] = delta === 0 ? 1 : clampScale(scales[key] + delta);
    const gmKey = key === 'left' ? 'fsLeft' : key === 'chat' ? 'fsChat' : 'fsMap';
    GM_setValue(gmKey, scales[key]);
    applyTextScales();
    if (key === 'map') {
      updateMinimapLayout();
      scheduleScrollIndicator();
    }
  }

  function updateTopSpoilerButton() {
    if (!topSpoilerBtn) return;
    const path = topSpoilerBtn.querySelector('path');
    if (path) path.setAttribute('d', navTopCompact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP);
    topSpoilerBtn.title = navTopCompact ? t('tipTopExp') : t('tipTopCol');
    topSpoilerBtn.setAttribute('aria-label', topSpoilerBtn.title);
    topSpoilerBtn.setAttribute('aria-expanded', navTopCompact ? 'false' : 'true');
  }

  function updateNbSpoilerButton() {
    if (!nbSpoilerBtn) return;
    const path = nbSpoilerBtn.querySelector('path');
    if (path) path.setAttribute('d', navNbCompact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP);
    nbSpoilerBtn.title = navNbCompact ? t('tipNbExp') : t('tipNbCol');
    nbSpoilerBtn.setAttribute('aria-label', nbSpoilerBtn.title);
    nbSpoilerBtn.setAttribute('aria-expanded', navNbCompact ? 'false' : 'true');
  }

  function applyLeftSidebarLayout() {
    if (!document.body) return;
    const modsOn = hasLeftLayoutMods();
    document.body.classList.toggle('gch-left-mod', modsOn);

    if (!modsOn) {
      document.body.classList.remove('gch-left-w', 'gch-left-narrow', 'gch-hist-moved', 'gch-geo-moved');
      return;
    }

    const hasCustom = savedLeftWidth > 0;
    document.body.classList.toggle('gch-left-w', hasCustom);

    let effW = 308;
    if (hasCustom) {
      effW = Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), savedLeftWidth));
      document.documentElement.style.setProperty('--gch-left-w', `${effW}px`);
    } else if (boundSidenavEl && !boundSidenavEl.classList.contains('collapsed')) {
      const w = boundSidenavEl.getBoundingClientRect().width;
      if (w > 120) effW = w;
    }

    document.body.classList.toggle('gch-left-narrow', effW < NARROW_LEFT_THRESHOLD);
    document.body.classList.toggle('gch-top-compact', navTopCompact);
    document.body.classList.toggle('gch-nb-compact', navNbCompact);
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
    if (!btn?.isConnected || !hasLeftLayoutMods()) return;
    ensureTip();
    clearTimeout(navTipReleaseTimer);
    navTipReleaseTimer = 0;
    document.body?.classList.remove('gch-nav-tip-on');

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

    tipEl.replaceChildren(frag);
    tipEl.classList.add('gch-show', 'gch-tip-compact');

    const navRect = (sidenav || btn).getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    const tipH = tipEl.offsetHeight || 72;
    const top = Math.max(12, Math.min(window.innerHeight - tipH - 12, bRect.bottom - tipH));
    tipEl.style.right = 'auto';
    tipEl.style.left = `${Math.round(navRect.right + 10)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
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
      nbSpoilerBtn = existingBtn;
      updateNbSpoilerButton();
      return;
    }

    let sec = null;
    let hdr = null;
    let body = null;
    let list = null;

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
            hdr = cur;
            body = next;
            sec = cur.parentElement;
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
      navNbCompact = !navNbCompact;
      GM_setValue('navNbCompact', navNbCompact);
      applyLeftSidebarLayout();
    };

    nbSpoilerBtn = document.createElement('button');
    nbSpoilerBtn.id = 'gch-nb-spoiler-btn';
    nbSpoilerBtn.className = 'gch-left-spoiler-btn';
    nbSpoilerBtn.type = 'button';
    nbSpoilerBtn.appendChild(makeSvg(navNbCompact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP, 15, 2));
    nbSpoilerBtn.addEventListener('click', toggleNb);
    hdr.appendChild(nbSpoilerBtn);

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

    if (getComputedStyle(sidenav).position === 'static') {
      sidenav.style.position = 'relative';
    }

    if (!sidenav.querySelector('#gch-left-resizer')) {
      const resizer = document.createElement('div');
      resizer.id = 'gch-left-resizer';
      resizer.title = t('tipResize');

      let startX = 0;
      let startW = 0;
      let dragging = false;

      resizer.addEventListener('pointerdown', (e) => {
        if (!hasLeftLayoutMods() || e.button !== 0 || sidenav.classList.contains('collapsed')) return;
        e.preventDefault();
        dragging = true;
        startX = e.clientX;
        startW = sidenav.getBoundingClientRect().width;
        document.body?.classList.add('gch-left-resizing', 'gch-left-w');
        hideTip(true);
        resizer.setPointerCapture(e.pointerId);
      });
      resizer.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const nextW = Math.max(MIN_LEFT_WIDTH, Math.min(getMaxLeftWidth(), Math.round(startW + (e.clientX - startX))));
        savedLeftWidth = nextW;
        document.documentElement.style.setProperty('--gch-left-w', `${nextW}px`);
        document.body?.classList.toggle('gch-left-narrow', nextW < NARROW_LEFT_THRESHOLD);
      });
      const endResize = (e) => {
        if (!dragging) return;
        dragging = false;
        document.body?.classList.remove('gch-left-resizing');
        try { resizer.releasePointerCapture(e.pointerId); } catch {}
        GM_setValue('leftWidth', savedLeftWidth);
        syncUsageWidth();
        if (wideChat) unclampChatLayout();
      };
      resizer.addEventListener('pointerup', endResize);
      resizer.addEventListener('pointercancel', endResize);
      resizer.addEventListener('dblclick', () => {
        savedLeftWidth = 0;
        GM_setValue('leftWidth', 0);
        applyLeftSidebarLayout();
        syncUsageWidth();
        if (wideChat) unclampChatLayout();
      });

      sidenav.appendChild(resizer);
    }

    const topList = sidenav.querySelector('.top-action-list');
    if (topList && !topList.querySelector('#gch-top-spoiler-btn')) {
      topSpoilerBtn = document.createElement('button');
      topSpoilerBtn.id = 'gch-top-spoiler-btn';
      topSpoilerBtn.className = 'gch-left-spoiler-btn';
      topSpoilerBtn.type = 'button';
      topSpoilerBtn.appendChild(makeSvg(navTopCompact ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP, 15, 2));
      topSpoilerBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        navTopCompact = !navTopCompact;
        GM_setValue('navTopCompact', navTopCompact);
        applyLeftSidebarLayout();
      });
      topList.appendChild(topSpoilerBtn);
      updateTopSpoilerButton();
    }

    ensureNotebooksSpoiler(sidenav);
    ensureRelocatedLeftButtons(sidenav);
  }

  function shiftTopRightControls(dockW, force = false) {
    if (!dockW || !document.body?.classList.contains('gch-docked')) return;
    if (topRightDone && !force && document.querySelector('[data-gch-tr-shift="1"]')) return;

    const edge = window.innerWidth - dockW - 4;
    const stopTags = new Set(['BODY', 'MAIN', 'CHAT-APP', 'CHAT-WINDOW', 'BARD-SIDENAV-CONTENT', 'SIDE-NAVIGATION-V2']);
    const candidates = document.querySelectorAll(
      'top-bar-actions button, .top-bar button, .boqOnegoogleliteOgbOneGoogleBar a, chat-window > :not(chat-window-content):not(input-container) button'
    );
    let foundAny = false;

    for (const el of candidates) {
      if (el.closest('#gch-minimap, #gch-reopen-btn, #gch-usage, bard-sidenav, #chat-history, [data-gch-tr-shift="1"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.top < -4 || r.top > 76 || r.right <= edge) continue;

      let target = el;
      while (target.parentElement && !stopTags.has(target.parentElement.tagName)) {
        const pr = target.parentElement.getBoundingClientRect();
        if (pr.width > 0 && pr.width <= 320 && pr.height > 0 && pr.height <= 80 && pr.top < 76) {
          target = target.parentElement;
        } else {
          break;
        }
      }
      target.dataset.gchTrShift = '1';
      foundAny = true;
    }
    if (foundAny) topRightDone = true;
  }

  function collectConstrained(el, baseWidth, skipPad, ops) {
    if (!el || SKIP_UNCLAMP_TAGS.has(el.tagName)) return;
    if (el.dataset.gchWideChecked === '1') return;
    const cs = getComputedStyle(el);
    if (cs.display === 'inline') return;
    const r = el.getBoundingClientRect();

    let unclamp = false;
    let unpad = false;
    let ungrid = '';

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
    if (!wideChat || !scrollerEl) return;
    const baseWidth = scrollerEl.clientWidth - 48;
    if (baseWidth < 240) return;

    const ops = [];
    const seen = new Set();
    const visit = (el, skipPad) => {
      if (!el || seen.has(el)) return;
      seen.add(el);
      collectConstrained(el, baseWidth, skipPad, ops);
    };

    const history = document.getElementById('chat-history');
    if (history && history !== scrollerEl) visit(history, false);
    visit(scrollerEl, true);

    const targets = [];
    if (focusTurn && focusTurn.dataset.gchWideDone !== '1') {
      targets.push(focusTurn);
    } else if (!focusTurn) {
      const lastTurn = scrollerEl.querySelector('.conversation-container:last-of-type:not([data-gch-wide-done="1"])');
      if (lastTurn) targets.push(lastTurn);
    }

    const markedTurns = [];
    for (const turn of targets) {
      const probe = turn.querySelector('model-response .markdown-main-panel p, model-response .markdown-main-panel ul, model-response .markdown-main-panel');
      if (!probe) continue;
      let el = probe;
      while (el && el !== scrollerEl && el !== document.body) {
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
    for (const turn of markedTurns) {
      turn.dataset.gchWideDone = '1';
    }
  }

  // --- 5. Verified turn ownership & split localStorage cache ---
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

  function getIndexDb() {
    if (indexDb) return indexDb;

    try {
      indexDb = JSON.parse(localStorage.getItem(INDEX_KEY) || '{}') || {};
    } catch {
      indexDb = {};
    }

    const legacyRaw = localStorage.getItem(LEGACY_CACHE_KEY);
    if (legacyRaw) {
      try {
        const legacy = JSON.parse(legacyRaw) || {};
        const seen = new Set();
        const keys = Object.keys(legacy).sort((a, b) => (legacy[a]?.ts || 0) - (legacy[b]?.ts || 0));
        for (const id of keys) {
          const rawItems = legacy[id]?.items;
          if (!Array.isArray(rawItems) || !rawItems.length) continue;
          const items = rawItems.filter((it) => {
            if (!it?.id || seen.has(it.id)) return false;
            seen.add(it.id);
            return true;
          });
          if (!items.length) continue;
          if (!indexDb[id]) {
            indexDb[id] = {
              ts: legacy[id].ts || Date.now(),
              count: items.length,
              last: items[items.length - 1],
            };
            try { localStorage.setItem(CHAT_KEY_PREFIX + id, JSON.stringify(items)); } catch {}
          }
        }
        try { localStorage.setItem(INDEX_KEY, JSON.stringify(indexDb)); } catch {}
        localStorage.removeItem(LEGACY_CACHE_KEY);
      } catch {
        try { localStorage.removeItem(LEGACY_CACHE_KEY); } catch {}
      }
    }

    return indexDb;
  }

  function getChatItems(chatId) {
    if (!chatId) return [];
    if (chatCacheMem.has(chatId)) return chatCacheMem.get(chatId);
    getIndexDb();
    let items = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(CHAT_KEY_PREFIX + chatId) || '[]');
      if (Array.isArray(parsed)) items = parsed;
    } catch {}
    chatCacheMem.set(chatId, items);
    return items;
  }

  function evictOldestChats(limit, protectSet = null) {
    const idx = getIndexDb();
    const keys = Object.keys(idx);
    if (keys.length <= limit) return;
    keys
      .sort((a, b) => (idx[a]?.ts || 0) - (idx[b]?.ts || 0))
      .forEach((k) => {
        if (Object.keys(idx).length <= limit) return;
        if (protectSet?.has(k)) return;
        delete idx[k];
        chatCacheMem.delete(k);
        dirtyChatIds.delete(k);
        try { localStorage.removeItem(CHAT_KEY_PREFIX + k); } catch {}
        indexDirty = true;
      });
  }

  function flushCacheNow() {
    if (!indexDirty && !dirtyChatIds.size) return;
    clearTimeout(cacheSaveTimer);
    cacheSaveTimer = null;

    const idx = getIndexDb();
    evictOldestChats(MAX_CACHED_CHATS, dirtyChatIds);

    for (const id of Array.from(dirtyChatIds)) {
      const items = chatCacheMem.get(id);
      if (!items?.length) {
        delete idx[id];
        try { localStorage.removeItem(CHAT_KEY_PREFIX + id); } catch {}
        indexDirty = true;
      } else {
        const payload = JSON.stringify(items);
        try {
          localStorage.setItem(CHAT_KEY_PREFIX + id, payload);
        } catch {
          evictOldestChats(Math.max(10, Math.floor(Object.keys(idx).length / 2)), new Set([id]));
          try { localStorage.setItem(CHAT_KEY_PREFIX + id, payload); } catch {}
        }
      }
      dirtyChatIds.delete(id);
    }

    if (indexDirty) {
      indexDirty = false;
      try {
        localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
      } catch {
        evictOldestChats(Math.max(10, Math.floor(Object.keys(idx).length / 2)));
        try { localStorage.setItem(INDEX_KEY, JSON.stringify(idx)); } catch {}
      }
    }
  }

  function deleteChatCache(chatId) {
    if (!chatId) return;
    const idx = getIndexDb();
    delete idx[chatId];
    chatCacheMem.delete(chatId);
    dirtyChatIds.delete(chatId);
    try { localStorage.removeItem(CHAT_KEY_PREFIX + chatId); } catch {}
    indexDirty = true;
    lastSavedChatSig = '';
    lastNavSig = '';
    flushCacheNow();
  }

  function purgeForeignTurnDuplicates(chatId, verifiedIds) {
    if (!verifiedIds.size) return;
    const idx = getIndexDb();
    let changed = false;

    for (const otherId of Object.keys(idx)) {
      if (otherId === chatId) continue;
      const lastId = idx[otherId]?.last?.id;
      if (!chatCacheMem.has(otherId) && (!lastId || !verifiedIds.has(lastId))) continue;

      const items = getChatItems(otherId);
      const next = items.filter((it) => !verifiedIds.has(it.id));
      if (next.length !== items.length) {
        changed = true;
        if (next.length) {
          chatCacheMem.set(otherId, next);
          dirtyChatIds.add(otherId);
          idx[otherId] = { ts: idx[otherId].ts || Date.now(), count: next.length, last: next[next.length - 1] };
        } else {
          delete idx[otherId];
          chatCacheMem.delete(otherId);
          dirtyChatIds.delete(otherId);
          try { localStorage.removeItem(CHAT_KEY_PREFIX + otherId); } catch {}
        }
      }
    }
    if (changed) {
      indexDirty = true;
      lastNavSig = '';
      clearTimeout(cacheSaveTimer);
      cacheSaveTimer = setTimeout(flushCacheNow, 1500);
    }
  }

  function saveChatCache(chatId, items, sig) {
    if (!chatId || !items.length || sig === lastSavedChatSig) return;
    lastSavedChatSig = sig;
    const idx = getIndexDb();
    chatCacheMem.set(chatId, items);
    dirtyChatIds.add(chatId);
    idx[chatId] = { ts: Date.now(), count: items.length, last: items[items.length - 1] };
    indexDirty = true;
    clearTimeout(cacheSaveTimer);
    cacheSaveTimer = setTimeout(flushCacheNow, 1500);
  }

  function mergeTurns(cached, live) {
    if (!cached.length) return live;
    if (!live.length) return cached;

    const firstLiveIdx = cached.findIndex((c) => c.id === live[0].id);
    const liveIds = new Set(live.map((x) => x.id));
    const prefix = firstLiveIdx > 0
      ? cached.slice(0, firstLiveIdx).filter((x) => !liveIds.has(x.id))
      : firstLiveIdx === -1
        ? cached.filter((x) => !liveIds.has(x.id))
        : [];
    return [...prefix, ...live];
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

  function countTier(n) {
    if (n >= 30) return '5';
    if (n >= 16) return '4';
    if (n >= 8) return '3';
    if (n >= 3) return '2';
    return '1';
  }

  function syncNavCards(liveChatId = '', liveCount = 0, force = false) {
    const active = navCardMode > 0;
    document.body?.classList.toggle('gch-nav-cards', active);
    document.body?.classList.toggle('gch-nav-gray', navCardMode === 2);
    if (!active) return;

    const navItems = document.querySelectorAll('bard-sidenav gem-nav-list-item[data-test-id="conversation"]');
    const idx = getIndexDb();
    const navSig = `${navCardMode}:${navItems.length}:${liveChatId}:${liveCount}:${Object.keys(idx).length}`;
    if (!force && navSig === lastNavSig) return;
    lastNavSig = navSig;

    for (const item of navItems) {
      item.querySelector('.gch-nav-cnt')?.remove();
      const id = getNavItemChatId(item);
      if (!id) continue;

      const count = (id === liveChatId && liveCount > 0)
        ? liveCount
        : (idx[id]?.count || 0);

      if (count > 0) {
        const tier = countTier(count);
        if (item.dataset.gchTier !== tier) item.dataset.gchTier = tier;
        const cntStr = String(count);
        if (item.style.getPropertyValue('--gch-cnt') !== cntStr) {
          item.style.setProperty('--gch-cnt', cntStr);
        }
        const bwPct = `${Math.min(100, Math.round(12 + (Math.min(count, 45) - 1) * (88 / 44)))}%`;
        if (item.style.getPropertyValue('--gch-bw-pct') !== bwPct) {
          item.style.setProperty('--gch-bw-pct', bwPct);
        }
      } else {
        delete item.dataset.gchTier;
        item.style.removeProperty('--gch-cnt');
        item.style.removeProperty('--gch-bw-pct');
      }
    }
  }

  // --- 6. SVG helpers, code block spoilers & user-prompt line-limit uncompacting ---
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
    box.setAttribute('d', ICON_HIDE_BOX);
    box.setAttribute('fill', 'none');
    box.setAttribute('stroke', 'currentColor');
    box.setAttribute('stroke-width', '2');
    box.setAttribute('stroke-linejoin', 'round');

    const bar = document.createElementNS(SVG_NS, 'path');
    bar.setAttribute('d', ICON_HIDE_BAR);
    bar.setAttribute('fill', 'none');
    bar.setAttribute('stroke', 'currentColor');
    bar.setAttribute('stroke-width', '2.1');
    bar.setAttribute('stroke-linecap', 'round');

    const tri = document.createElementNS(SVG_NS, 'path');
    tri.setAttribute('class', 'gch-hi-hov');
    tri.setAttribute('d', ICON_HIDE_TRI);
    tri.setAttribute('fill', 'currentColor');

    svg.append(box, bar, tri);
    return svg;
  }

  function makeMediaPill(kind, count, verbose = false) {
    const pill = document.createElement('span');
    pill.className = `gch-mm-pill ${kind === 'img' ? 'gch-mm-img' : 'gch-mm-vid'}`;
    const icon = makeSvg(kind === 'img' ? ICON_IMG : ICON_VID, 10, 2.2, kind === 'vid');
    const text = verbose
      ? `${count} ${kind === 'img' ? t('img') : t('vid')}`
      : String(count);
    pill.append(icon, document.createTextNode(text));
    return pill;
  }

  function countLines(text) {
    if (!text) return 0;
    let n = 1;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) n++;
    }
    return text.endsWith('\n') ? n - 1 : n;
  }

  function formatCompactCount(n) {
    return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
  }

  function syncTurnOpenClass(block) {
    const turn = block.closest('.conversation-container');
    if (turn) {
      turn.classList.toggle('gch-has-open', Boolean(turn.querySelector('code-block[data-gch-open="1"]')));
    }
  }

  function updateToggleAllButton() {
    if (!toggleAllBtn) return;
    const blocks = Array.from(document.querySelectorAll('code-block:not([data-gch-short="1"])'));
    const allOpen = blocks.length > 0 && blocks.every((b) => b.dataset.gchOpen === '1');
    const path = toggleAllBtn.querySelector('path');
    if (path) path.setAttribute('d', allOpen ? ICON_COLLAPSE : ICON_EXPAND);
    toggleAllBtn.classList.toggle('gch-on', allOpen);
    toggleAllBtn.title = allOpen ? t('tipCodeCol') : t('tipCodeExp');
    toggleAllBtn.setAttribute('aria-label', toggleAllBtn.title);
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
      if (block.getBoundingClientRect().top < 72) {
        block.scrollIntoView({ block: 'nearest' });
      }
    } else {
      block.dataset.gchOpen = '1';
    }
    syncTurnOpenClass(block);
    updateCodeBlockUI(block, !isOpen, Number(block.dataset.gchLines) || 0);
    updateToggleAllButton();
    scheduleScrollIndicator();
  }

  function ensureCodeMetrics(code, pre) {
    if (measuredLineHeight) return;
    const csCode = getComputedStyle(code);
    const csPre = getComputedStyle(pre);
    const lh = parseFloat(csCode.lineHeight) || parseFloat(csCode.fontSize) * 1.45;
    if (lh > 8 && lh < 60) {
      measuredLineHeight = lh;
      measuredPrePadTop = parseFloat(csPre.paddingTop) || 12;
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

    if (lines <= lineLimit) {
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
        e.preventDefault();
        e.stopPropagation();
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
        e.preventDefault();
        e.stopPropagation();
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
        e.preventDefault();
        e.stopPropagation();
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

    if (!measuredQueryLH) {
      const cs = getComputedStyle(qText);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45;
      if (lh > 10 && lh < 60) {
        measuredQueryLH = lh;
        updateCollapsedHeightVar();
      }
    }

    if (qText.scrollHeight <= qText.clientHeight + 4) uqc.dataset.gchQFit = '1';
    else delete uqc.dataset.gchQFit;
    uqc.dataset.gchQDone = '1';
  }

  // --- 7. Adaptive 1A + 2A Minimap (Content-Rich Short Cards | Fill | Hover-Pan + 4px Rail) & Indexers ---
  function getScroller() {
    return document.querySelector('infinite-scroller[data-test-id="chat-history-container"]')
      || document.querySelector('#chat-history');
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
      if (sp.closest('bard-sidenav, #gch-minimap, #gch-usage')) continue;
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

  function textWithoutCode(node) {
    if (!node.querySelector('code-block')) return node.textContent || '';
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += n.nodeValue;
      else if (n.nodeType === 1 && n.tagName !== 'CODE-BLOCK' && n.tagName !== 'RESPONSE-ELEMENT') {
        out += textWithoutCode(n);
      }
    }
    return out;
  }

  function extractResponsePreview(md) {
    if (!md) return '';
    const parts = [];
    let total = 0;

    for (const child of md.children) {
      if (child.tagName === 'RESPONSE-ELEMENT') continue;
      if (child.tagName === 'UL' || child.tagName === 'OL') {
        const raw = child.textContent.trim();
        if (/\[[QAZ]\]/.test(raw)) continue;
        const lis = Array.from(child.querySelectorAll(':scope > li'))
          .map((li) => textWithoutCode(li).replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        for (const li of lis) {
          parts.push(`• ${li}`);
          total += li.length + 3;
          if (total >= MAX_REPLY_PREVIEW) break;
        }
      } else {
        const s = textWithoutCode(child).replace(/\s+/g, ' ').trim();
        if (!s || /^(Неопредел[ёе]нность|Uncertainty):/i.test(s)) continue;
        parts.push(s);
        total += s.length + 1;
      }
      if (total >= MAX_REPLY_PREVIEW) break;
    }

    const out = parts.join('\n') || textWithoutCode(md).replace(/\s+/g, ' ').trim();
    return out.length > MAX_REPLY_PREVIEW ? `${out.slice(0, MAX_REPLY_PREVIEW - 1).trimEnd()}…` : out;
  }

  function countTurnMedia(turnEl) {
    const videoRoots = new Set();
    let videos = 0;

    const addVideoRoot = (el) => {
      for (const root of videoRoots) {
        if (root.contains(el) || el.contains(root)) return;
      }
      videoRoots.add(el);
      videos++;
    };

    turnEl.querySelectorAll(VIDEO_NODE_SEL).forEach((el) => {
      if (!el.closest(MEDIA_EXCLUDE_SEL)) addVideoRoot(el);
    });

    turnEl.querySelectorAll('user-query .file-preview-container [aria-label], user-query .file-preview-container [title]').forEach((el) => {
      const label = el.getAttribute('aria-label') || el.getAttribute('title') || '';
      if (VIDEO_FILE_RE.test(label)) addVideoRoot(el);
    });

    const seenSrc = new Set();
    let images = 0;

    turnEl.querySelectorAll('img').forEach((img) => {
      if (img.getAttribute('aria-hidden') === 'true') return;
      if (img.closest(MEDIA_EXCLUDE_SEL)) return;
      for (const root of videoRoots) {
        if (root.contains(img)) return;
      }

      const src = img.currentSrc || img.getAttribute('src') || '';
      if (!src || /favicon|gstatic\.com\/lamda|googleusercontent\.com\/ogw|avatar/i.test(src)) return;

      if (/ytimg\.com/i.test(src)) {
        if (!seenSrc.has(src)) {
          seenSrc.add(src);
          videos++;
        }
        return;
      }

      const attrW = parseInt(img.getAttribute('width'), 10);
      const attrH = parseInt(img.getAttribute('height'), 10);
      if ((attrW > 0 && attrW < 40) || (attrH > 0 && attrH < 40)) return;
      if (img.naturalWidth > 0 && Math.max(img.naturalWidth, img.naturalHeight) < 40) return;

      if (seenSrc.has(src)) return;
      seenSrc.add(src);
      images++;
    });

    return { i: images, v: videos };
  }

  function extractPromptOnly(turnEl) {
    const qLines = turnEl.querySelectorAll('user-query .query-text-line');
    let q = '';
    if (qLines.length) {
      q = Array.from(qLines, (n) => n.textContent.trim()).filter(Boolean).join(' ');
    } else {
      const qBox = turnEl.querySelector('user-query .query-text');
      q = qBox ? qBox.textContent.replace(/^(Ваш запрос|Your prompt)\s*/i, '').trim() : '';
    }
    return q.replace(/\s+/g, ' ').slice(0, MAX_PROMPT_PREVIEW);
  }

  function extractTurnData(turnEl, isStreamingTurn) {
    const id = turnEl.id;
    if (!id) return null;

    const codeNodes = turnEl.querySelectorAll('code-block');
    const imgCountRaw = turnEl.querySelectorAll('img').length;
    const vidCountRaw = turnEl.querySelectorAll('video, iframe').length;
    const md = turnEl.querySelector('model-response message-content .markdown');
    const mdKids = md ? md.childElementCount : 0;
    const memoKey = `${codeNodes.length}:${imgCountRaw}:${vidCountRaw}:${mdKids}`;

    const cached = turnMemo.get(turnEl);
    if (!isStreamingTurn && cached && cached.key === memoKey) {
      return cached.data;
    }

    const cleanQ = extractPromptOnly(turnEl);
    const a = extractResponsePreview(md);

    const codes = [];
    codeNodes.forEach((cb) => {
      const lang = (cb.querySelector('.code-block-decoration > span')?.textContent || 'code').trim().slice(0, 12);
      const lines = Number(cb.dataset.gchLines) || countLines(cb.querySelector('pre code')?.textContent || '');
      if (lines > 0) codes.push([lang, lines]);
    });

    const media = countTurnMedia(turnEl);
    const mediaFallback = media.i ? t('imgWord') : media.v ? t('vidWord') : '';

    const data = {
      id,
      q: cleanQ || a.split('\n')[0] || mediaFallback || t('prompt'),
      a: cleanQ ? (a || (codes.length ? 'Code' : mediaFallback)) : (a.includes('\n') ? a.slice(a.indexOf('\n') + 1) : ''),
      c: codes.slice(0, 4),
      i: media.i,
      v: media.v,
    };

    if (!isStreamingTurn) turnMemo.set(turnEl, { key: memoKey, data });
    return data;
  }

  // --- 2A Hover-Pan & 4px Overview Rail helpers ---
  function renderOverviewRailTicks() {
    if (!mmRailMarksEl) return;
    const n = orderedRowIds.length;
    if (!n || mmMode !== 'pan') {
      mmRailMarksEl.replaceChildren();
      return;
    }
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const it = itemsById.get(orderedRowIds[i]);
      if (!it) continue;
      const hasCode = Array.isArray(it.c) && it.c.length > 0;
      const hasMedia = (it.i || 0) > 0 || (it.v || 0) > 0;
      if (!hasCode && !hasMedia) continue;
      const tick = document.createElement('span');
      tick.className = `gch-mm-tick ${hasCode ? 'gch-mm-tick-c' : 'gch-mm-tick-m'}`;
      tick.style.top = `${((i + 0.5) / n * 100).toFixed(2)}%`;
      frag.appendChild(tick);
    }
    mmRailMarksEl.replaceChildren(frag);
  }

  function applyPanRender() {
    if (!listEl || !mmViewportEl) return;
    if (mmMode !== 'pan' || mmMaxPan <= 0) {
      listEl.style.transform = '';
      delete mmViewportEl.dataset.fade;
      return;
    }

    mmPanY = Math.max(0, Math.min(mmMaxPan, mmPanY));
    listEl.style.transform = `translate3d(0, ${(-mmPanY).toFixed(1)}px, 0)`;

    const top = mmPanY > 3;
    const bottom = mmPanY < mmMaxPan - 3;
    const fade = top && bottom ? 'both' : top ? 'top' : bottom ? 'bottom' : '';
    if (fade) mmViewportEl.dataset.fade = fade;
    else delete mmViewportEl.dataset.fade;

    if (mmRailEl && mmRailThumbEl) {
      const vpH = mmViewportEl.clientHeight || 1;
      const totalH = vpH + mmMaxPan;
      const railH = mmRailEl.clientHeight || vpH;
      const thumbH = Math.max(18, Math.round((vpH / totalH) * railH));
      const travel = Math.max(0, railH - thumbH);
      const topPx = Math.round((mmPanY / Math.max(1, mmMaxPan)) * travel);
      mmRailThumbEl.style.height = `${thumbH}px`;
      mmRailThumbEl.style.transform = `translateY(${topPx}px)`;
    }
  }

  function stopPanAnim() {
    if (mmPanRaf) {
      cancelAnimationFrame(mmPanRaf);
      mmPanRaf = 0;
    }
  }

  function stepPanRaf() {
    mmPanRaf = 0;
    if (mmMode !== 'pan') return;
    const diff = mmPanTarget - mmPanY;
    if (Math.abs(diff) <= 0.45) {
      mmPanY = mmPanTarget;
      applyPanRender();
      return;
    }
    mmPanY += diff * 0.24;
    applyPanRender();
    mmPanRaf = requestAnimationFrame(stepPanRaf);
  }

  function setPanTarget(y, immediate = false) {
    mmPanTarget = Math.max(0, Math.min(mmMaxPan, y));
    if (immediate) {
      stopPanAnim();
      mmPanY = mmPanTarget;
      applyPanRender();
    } else if (!mmPanRaf) {
      mmPanRaf = requestAnimationFrame(stepPanRaf);
    }
  }

  function panToTurn(id, immediate = false) {
    if (mmMode !== 'pan' || !id || !mmViewportEl || mmMaxPan <= 0) return;
    const idx = orderedRowIds.indexOf(id);
    if (idx < 0) return;
    const vpH = mmViewportEl.clientHeight || 1;
    const step = mmRowH + 1.5;
    const target = idx * step - (vpH - mmRowH) / 2 + 4;
    setPanTarget(target, immediate);
  }

  // Dynamically selects 1A (short rich cards) / Fill / 2A (hover-pan + 4px rail) from live height & text scale
  function updateMinimapLayout() {
    if (!mmBodyEl || !mmViewportEl || !listEl || !minimapEl?.classList.contains('gch-visible')) return;
    const n = orderedRowIds.length;
    if (!n) return;

    const vpH = mmViewportEl.clientHeight;
    const availH = vpH - 10;
    if (availH < 60) return;

    const fontPx = 11.5 * scales.map;
    mmRowH = Math.max(18, Math.ceil(fontPx * 1.22 + 5));
    mmBodyEl.style.setProperty('--gch-mm-row-h', `${mmRowH}px`);

    const gap = 2;
    const perSlot = (availH - (n - 1) * gap) / n;
    const minFillH = Math.max(17, Math.floor(mmRowH * 0.88));

    let nextMode = 'fill';
    if (perSlot >= mmRowH * 2.15) {
      nextMode = 'short';
      const cardMax = Math.round(145 * scales.map);
      mmBodyEl.style.setProperty('--gch-mm-card-max', `${cardMax}px`);
      const effSlot = Math.min(perSlot, cardMax);
      const qLinePx = fontPx * 1.28;
      const aLinePx = 10.5 * scales.map * 1.3;
      const qLines = effSlot >= 115 * scales.map ? 3 : 2;
      const usedH = 14 + qLines * qLinePx + 8;
      const aLines = Math.max(0, Math.min(5, Math.floor((effSlot - usedH) / aLinePx)));
      mmBodyEl.style.setProperty('--gch-mm-q-lines', String(qLines));
      mmBodyEl.style.setProperty('--gch-mm-a-lines', String(Math.max(1, aLines)));
      mmBodyEl.dataset.showA = aLines >= 1 ? '1' : '0';
    } else if (perSlot < minFillH) {
      nextMode = 'pan';
      delete mmBodyEl.dataset.showA;
    } else {
      delete mmBodyEl.dataset.showA;
    }

    const modeChanged = nextMode !== mmMode;
    mmMode = nextMode;
    mmBodyEl.dataset.mmMode = nextMode;

    if (nextMode === 'pan') {
      const totalH = n * mmRowH + (n - 1) * 1.5 + 10;
      mmMaxPan = Math.max(0, Math.ceil(totalH - vpH));
      renderOverviewRailTicks();
      if (!mmPanHover) {
        const focusId = activeTurnId || orderedRowIds[n - 1];
        panToTurn(focusId, modeChanged);
      } else {
        setPanTarget(mmPanTarget, true);
      }
    } else {
      stopPanAnim();
      mmPanY = 0;
      mmPanTarget = 0;
      mmMaxPan = 0;
      applyPanRender();
    }
  }

  function applyDockLayout() {
    if (!minimapEl || !reopenBtn) return;
    const hasChat = Boolean(getChatId() && getScroller() && rowById.size);
    const tooNarrow = window.innerWidth < MIN_VIEWPORT_FOR_DOCK;

    if (!hasChat) {
      minimapEl.classList.remove('gch-visible');
      reopenBtn.classList.remove('gch-visible');
      document.body?.classList.remove('gch-docked');
      document.documentElement.style.setProperty('--gch-dock-w', '0px');
      hideTip(true);
      syncUsageWidth();
      return;
    }

    if (sidebarCollapsed || tooNarrow) {
      minimapEl.classList.remove('gch-visible');
      reopenBtn.classList.toggle('gch-visible', !tooNarrow);
      document.body?.classList.remove('gch-docked');
      document.documentElement.style.setProperty('--gch-dock-w', '0px');
      hideTip(true);
      syncUsageWidth();
      return;
    }

    const maxW = getMaxSidebarWidth();
    const width = Math.max(MIN_MAP_WIDTH, Math.min(maxW, savedWidth || DEFAULT_MAP_WIDTH));
    document.documentElement.style.setProperty('--gch-dock-w', `${width}px`);
    document.body?.classList.add('gch-docked');
    minimapEl.classList.add('gch-visible');
    reopenBtn.classList.remove('gch-visible');
    shiftTopRightControls(width);
    syncUsageWidth();
    updateMinimapLayout();
  }

  function setSidebarCollapsed(collapsed) {
    sidebarCollapsed = collapsed;
    GM_setValue('sidebarCollapsed', collapsed);
    applyDockLayout();
    if (!collapsed) scheduleScrollIndicator();
  }

  function ensureTip() {
    if (tipEl) return;
    tipEl = document.createElement('div');
    tipEl.id = 'gch-mm-tip';
    document.body.appendChild(tipEl);
  }

  function fillTipContent(item, { titleText = '', prefix = '', metaText = '' } = {}) {
    const frag = document.createDocumentFragment();
    if (titleText) {
      const tEl = document.createElement('div');
      tEl.className = 'gch-tip-title';
      tEl.textContent = titleText;
      frag.appendChild(tEl);
    }
    if (metaText) {
      const mEl = document.createElement('div');
      mEl.className = 'gch-tip-meta';
      mEl.textContent = metaText;
      frag.appendChild(mEl);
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
      const codes = Array.isArray(item.c) ? item.c : [];
      if (imgCount || vidCount || codes.length) {
        const row = document.createElement('div');
        row.className = 'gch-tip-codes';
        if (imgCount) row.appendChild(makeMediaPill('img', imgCount, true));
        if (vidCount) row.appendChild(makeMediaPill('vid', vidCount, true));
        for (const [lang, lines] of codes) {
          const badge = document.createElement('span');
          badge.className = 'gch-mm-pill gch-mm-code';
          badge.textContent = `${lang} · ${formatLines(lines)}`;
          row.appendChild(badge);
        }
        frag.appendChild(row);
      }
    }

    tipEl.replaceChildren(frag);
  }

  function showTip(itemEl) {
    if (!minimapEl || isScrubbing || minimapEl.classList.contains('gch-resizing')) return;
    const item = itemsById.get(itemEl.dataset.id);
    if (!item) return;
    ensureTip();

    clearTimeout(navTipReleaseTimer);
    navTipReleaseTimer = 0;
    document.body?.classList.remove('gch-nav-tip-on');
    tipEl.classList.remove('gch-tip-compact');
    const isCached = itemEl.classList.contains('gch-cached');
    fillTipContent(item, { prefix: isCached ? t('cached') : '' });
    tipEl.classList.add('gch-show');

    const mRect = minimapEl.getBoundingClientRect();
    const iRect = itemEl.getBoundingClientRect();
    const tipH = tipEl.offsetHeight || 240;
    const top = Math.max(12, Math.min(window.innerHeight - tipH - 12, iRect.top));
    tipEl.style.left = 'auto';
    tipEl.style.right = `${Math.round(window.innerWidth - mRect.left + 8)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
  }

  // Instant (0ms) left-sidebar popup for both cached (full preview) and uncached (compact full heading) chats
  function showNavTip(navItem, chatId) {
    if (!hasLeftTips() || !navItem?.isConnected) return;
    const entry = chatId ? getIndexDb()[chatId] : null;
    const titleText = getNavItemTitle(navItem);
    if (!entry?.last && !titleText) return;

    ensureTip();
    if (entry?.last) {
      tipEl.classList.remove('gch-tip-compact');
      const n = entry.count || 1;
      const metaText = `${t('lastMsg')} · ${t('total')} ${n}`;
      fillTipContent(entry.last, { titleText, metaText });
    } else {
      tipEl.classList.add('gch-tip-compact');
      fillTipContent(null, { titleText });
    }
    tipEl.classList.add('gch-show');

    const navRect = (boundSidenavEl || navItem).getBoundingClientRect();
    const iRect = navItem.getBoundingClientRect();
    const tipH = tipEl.offsetHeight || 64;
    const top = Math.max(12, Math.min(window.innerHeight - tipH - 12, iRect.top));
    tipEl.style.right = 'auto';
    tipEl.style.left = `${Math.round(navRect.right + 10)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
  }

  function releaseNavTipSuppression(immediate = false) {
    clearTimeout(navTipReleaseTimer);
    navTipReleaseTimer = 0;
    if (immediate) {
      document.body?.classList.remove('gch-nav-tip-on');
    } else {
      // 450ms cooldown prevents late-firing Angular native tooltips from flashing on fast flicks
      navTipReleaseTimer = setTimeout(() => {
        navTipReleaseTimer = 0;
        if (!hoveredNavItem) document.body?.classList.remove('gch-nav-tip-on');
      }, 450);
    }
  }

  function hideTip(immediateRelease = false) {
    hoveredNavItem = null;
    if (tipEl) tipEl.classList.remove('gch-show', 'gch-tip-compact');
    releaseNavTipSuppression(immediateRelease);
  }

  function setStatus(text, autoClearMs = 0) {
    clearTimeout(statusClearTimer);
    if (!statusEl) return;
    if (!text) {
      statusEl.textContent = '';
      statusEl.classList.remove('gch-show');
      return;
    }
    statusEl.textContent = text;
    statusEl.classList.add('gch-show');
    if (autoClearMs > 0) {
      statusClearTimer = setTimeout(() => setStatus(''), autoClearMs);
    }
  }

  function updateDisclaimerButton() {
    if (!disclaimerBtn) return;
    disclaimerBtn.classList.toggle('gch-on', !showDisclaimer);
    disclaimerBtn.title = `${t('tipDisc')}: ${!showDisclaimer ? t('on') : t('off')}`;
    disclaimerBtn.setAttribute('aria-label', disclaimerBtn.title);
  }

  function updateLinesButton() {
    if (!linesBtn) return;
    linesBtn.textContent = `${lineLimit}L`;
    linesBtn.title = `${t('tipLines')}: ${lineLimit}`;
    linesBtn.setAttribute('aria-label', linesBtn.title);
  }

  function updateWideButton() {
    if (!wideBtn) return;
    wideBtn.classList.toggle('gch-on', wideChat);
    wideBtn.title = `${t('tipWide')}: ${wideChat ? t('on') : t('off')}`;
    wideBtn.setAttribute('aria-label', wideBtn.title);
  }

  function updateUsageButton() {
    if (!usageBtn) return;
    usageBtn.classList.toggle('gch-on', usageMode > 0);
    if (usageMode === 2) usageBtn.dataset.tag = 'L';
    else if (usageMode === 3) usageBtn.dataset.tag = 'M';
    else delete usageBtn.dataset.tag;

    const modeName = usageMode === 1
      ? t('usageOnly')
      : usageMode === 2
        ? t('usageLock')
        : usageMode === 3
          ? t('lockOnly')
          : t('off');
    const modelLine = isModelLockOn()
      ? `\n${t('modelSaved')}: ${savedModelPref.full || t('modelNone')}`
      : '';
    usageBtn.title = `${t('tipUsage')}: ${modeName}${modelLine}\n${t('usageHint')}`;
    usageBtn.setAttribute('aria-label', usageBtn.title);
  }

  function updateNavCardsButton() {
    if (!navCardsBtn) return;
    navCardsBtn.classList.toggle('gch-on', navCardMode > 0);
    if (navCardMode === 2) navCardsBtn.dataset.tag = 'G';
    else delete navCardsBtn.dataset.tag;
    const state = navCardMode === 1 ? t('color') : navCardMode === 2 ? t('gray') : t('off');
    navCardsBtn.title = `${t('tipCards')}: ${state}`;
    navCardsBtn.setAttribute('aria-label', navCardsBtn.title);
  }

  function updateLeftModsButton() {
    if (!leftModsBtn) return;
    leftModsBtn.classList.toggle('gch-on', leftModMode > 0);
    if (leftModMode === 1) leftModsBtn.dataset.tag = 'M';
    else if (leftModMode === 2) leftModsBtn.dataset.tag = 'T';
    else delete leftModsBtn.dataset.tag;
    const state = leftModMode === 3
      ? t('modsAll')
      : leftModMode === 1
        ? t('modsOnly')
        : leftModMode === 2
          ? t('tipsOnly')
          : t('off');
    leftModsBtn.title = `${t('tipLeftMods')}: ${state}`;
    leftModsBtn.setAttribute('aria-label', leftModsBtn.title);
  }

  function updateSoundButton(btn, kind, val) {
    if (!btn) return;
    const name = kind === 'start' ? t('tipSndStart') : t('tipSndDone');
    const state = val > 0 ? `#${val}` : t('off');
    btn.classList.toggle('gch-on', val > 0);
    if (val > 0) btn.dataset.tag = String(val);
    else delete btn.dataset.tag;
    btn.title = `${name}: ${state} (${t('tipSndHint')})`;
    btn.setAttribute('aria-label', btn.title);
  }

  function buildSizeControl(key, iconPath, filled, tipText, iconSize = 12) {
    const group = document.createElement('div');
    group.className = 'gch-sz-group';

    const lbl = document.createElement('button');
    lbl.type = 'button';
    lbl.className = 'gch-sz-lbl';
    lbl.appendChild(makeSvg(iconPath, iconSize, 2, filled));
    lbl.dataset.baseTip = tipText;
    lbl.setAttribute('aria-label', tipText);
    lbl.addEventListener('click', () => changeScale(key, 0));
    scaleLabels[key] = lbl;

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'gch-sz-btn';
    minus.textContent = '−';
    minus.title = `${tipText}: −`;
    minus.setAttribute('aria-label', minus.title);
    minus.addEventListener('click', () => changeScale(key, -SCALE_STEP));

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'gch-sz-btn';
    plus.textContent = '+';
    plus.title = `${tipText}: +`;
    plus.setAttribute('aria-label', plus.title);
    plus.addEventListener('click', () => changeScale(key, SCALE_STEP));

    group.append(lbl, minus, plus);
    return group;
  }

  function scrubToClientY(clientY) {
    if (!scrollerEl || !mmViewportEl || !listEl) return;
    const vpRect = mmViewportEl.getBoundingClientRect();
    let y;
    if (mmMode === 'pan' && mmMaxPan > 0) {
      const dz = Math.min(PAN_DEADZONE, vpRect.height * 0.25);
      const panFrac = clamp01((clientY - vpRect.top - dz) / Math.max(1, vpRect.height - dz * 2));
      setPanTarget(panFrac * mmMaxPan, true);
      y = clientY - vpRect.top + mmPanY;
    } else {
      y = clientY - vpRect.top;
    }

    const rows = listEl.querySelectorAll('.gch-mm-item');
    if (!rows.length) return;

    let targetRow = rows[rows.length - 1];
    for (const r of rows) {
      if (y <= r.offsetTop + r.offsetHeight) {
        targetRow = r;
        break;
      }
    }

    const frac = clamp01((y - targetRow.offsetTop) / Math.max(1, targetRow.offsetHeight));
    const turnEl = document.getElementById(targetRow.dataset.id);
    if (!turnEl) {
      if (targetRow.classList.contains('gch-cached')) scrollerEl.scrollTop = 0;
      return;
    }

    const sRect = scrollerEl.getBoundingClientRect();
    const tRect = turnEl.getBoundingClientRect();
    const nextTop = scrollerEl.scrollTop + (tRect.top - sRect.top) + frac * tRect.height - 12;
    scrollerEl.scrollTop = Math.max(0, nextTop);
  }

  function ensureMinimap() {
    if (minimapEl) return;

    minimapEl = document.createElement('aside');
    minimapEl.id = 'gch-minimap';
    minimapEl.setAttribute('aria-label', t('tipOpen'));

    const resizer = document.createElement('div');
    resizer.className = 'gch-mm-resizer';
    resizer.title = t('tipResize');

    let startX = 0;
    let startW = 0;
    let dragging = false;

    resizer.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      startX = e.clientX;
      startW = minimapEl.getBoundingClientRect().width;
      minimapEl.classList.add('gch-resizing');
      hideTip(true);
      resizer.setPointerCapture(e.pointerId);
    });
    resizer.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const nextW = Math.max(MIN_MAP_WIDTH, Math.min(getMaxSidebarWidth(), Math.round(startW + (startX - e.clientX))));
      savedWidth = nextW;
      document.documentElement.style.setProperty('--gch-dock-w', `${nextW}px`);
    });
    const endResize = (e) => {
      if (!dragging) return;
      dragging = false;
      minimapEl.classList.remove('gch-resizing');
      try { resizer.releasePointerCapture(e.pointerId); } catch {}
      GM_setValue('mapWidth', savedWidth);
      shiftTopRightControls(savedWidth, true);
      syncUsageWidth();
    };
    resizer.addEventListener('pointerup', endResize);
    resizer.addEventListener('pointercancel', endResize);
    resizer.addEventListener('dblclick', () => {
      savedWidth = 0;
      GM_setValue('mapWidth', 0);
      applyDockLayout();
    });

    // Row 1: Indexing & cache (left) | Lines, code, wide, sounds, native-style hide (right)
    const header = document.createElement('div');
    header.className = 'gch-mm-header';

    indexBtn = document.createElement('button');
    indexBtn.type = 'button';
    indexBtn.className = 'gch-ctrl-btn';
    indexBtn.title = t('tipIdx');
    indexBtn.setAttribute('aria-label', indexBtn.title);
    indexBtn.appendChild(makeSvg(ICON_INDEX, 13.5, 1.9));
    indexBtn.addEventListener('click', () => {
      if (batchIndexJob) cancelBatchIndex();
      else if (activeHistoryJob?.kind === 'index') cancelHistoryJob();
      else indexFullChat();
    });

    indexAllBtn = document.createElement('button');
    indexAllBtn.type = 'button';
    indexAllBtn.className = 'gch-ctrl-btn';
    indexAllBtn.title = t('tipIdxAll');
    indexAllBtn.setAttribute('aria-label', indexAllBtn.title);
    indexAllBtn.appendChild(makeSvg(ICON_INDEX_ALL, 13, 1.9));
    indexAllBtn.addEventListener('click', () => {
      if (batchIndexJob) cancelBatchIndex();
      else indexAllChats();
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'gch-ctrl-btn gch-ctrl-gap';
    clearBtn.title = t('tipClear');
    clearBtn.setAttribute('aria-label', clearBtn.title);
    clearBtn.appendChild(makeSvg(ICON_TRASH, 13, 1.8));
    clearBtn.addEventListener('click', () => {
      const chatId = getChatId();
      if (!chatId) return;
      if (!confirm(t('askClear'))) return;
      deleteChatCache(chatId);
      lastRenderSig = '';
      syncPage(false, true);
      setStatus(t('cleared'), 2000);
    });

    linesBtn = document.createElement('button');
    linesBtn.type = 'button';
    linesBtn.className = 'gch-ctrl-btn gch-lines-btn';
    linesBtn.addEventListener('click', () => {
      const raw = prompt(t('askLines'), String(lineLimit));
      const val = parseInt(raw, 10);
      if (!Number.isFinite(val) || val < 1 || val > 200) return;
      lineLimit = val;
      GM_setValue('lineLimit', val);
      updateCollapsedHeightVar();
      updateLinesButton();
      document.querySelectorAll('code-block[data-gch-done="1"]').forEach((b) => { delete b.dataset.gchDone; });
      document.querySelectorAll('user-query-content').forEach((uqc) => {
        delete uqc.dataset.gchQDone;
        delete uqc.dataset.gchQFit;
      });
      syncPage(true);
    });
    updateLinesButton();

    toggleAllBtn = document.createElement('button');
    toggleAllBtn.type = 'button';
    toggleAllBtn.className = 'gch-ctrl-btn';
    toggleAllBtn.appendChild(makeSvg(ICON_EXPAND, 14, 1.9));
    toggleAllBtn.addEventListener('click', () => {
      document.querySelectorAll('code-block:not([data-gch-done="1"])').forEach((b) => processCodeBlock(b, false, false));
      const blocks = Array.from(document.querySelectorAll('code-block:not([data-gch-short="1"])'));
      const openAll = blocks.some((b) => b.dataset.gchOpen !== '1');
      blocks.forEach((b) => {
        if (openAll) b.dataset.gchOpen = '1';
        else delete b.dataset.gchOpen;
        syncTurnOpenClass(b);
        updateCodeBlockUI(b, openAll, Number(b.dataset.gchLines) || 0);
      });
      updateToggleAllButton();
      scheduleScrollIndicator();
    });
    updateToggleAllButton();

    wideBtn = document.createElement('button');
    wideBtn.type = 'button';
    wideBtn.className = 'gch-ctrl-btn';
    wideBtn.appendChild(makeSvg(ICON_WIDE, 13.5, 1.9));
    wideBtn.addEventListener('click', () => {
      wideChat = !wideChat;
      GM_setValue('wideChat', wideChat);
      document.body?.classList.toggle('gch-wide', wideChat);
      updateWideButton();
      if (wideChat) unclampChatLayout();
      document.querySelectorAll('user-query-content').forEach((uqc) => {
        delete uqc.dataset.gchQDone;
        processUserQuery(uqc, true);
      });
      scheduleScrollIndicator();
    });
    updateWideButton();

    startSndBtn = document.createElement('button');
    startSndBtn.type = 'button';
    startSndBtn.className = 'gch-ctrl-btn';
    startSndBtn.appendChild(makeSvg(ICON_SND_START, 13.5, 1.8));
    startSndBtn.addEventListener('click', () => {
      sndStart = (sndStart + 1) % 5;
      GM_setValue('sndStart', sndStart);
      updateSoundButton(startSndBtn, 'start', sndStart);
      if (sndStart > 0) playSound('start', sndStart);
    });
    updateSoundButton(startSndBtn, 'start', sndStart);

    doneSndBtn = document.createElement('button');
    doneSndBtn.type = 'button';
    doneSndBtn.className = 'gch-ctrl-btn';
    doneSndBtn.appendChild(makeSvg(ICON_SND_DONE, 13.5, 1.8));
    doneSndBtn.addEventListener('click', () => {
      sndDone = (sndDone + 1) % 5;
      GM_setValue('sndDone', sndDone);
      updateSoundButton(doneSndBtn, 'done', sndDone);
      if (sndDone > 0) playSound('done', sndDone);
    });
    updateSoundButton(doneSndBtn, 'done', sndDone);

    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'gch-ctrl-btn gch-hide-btn';
    hideBtn.title = t('tipHide');
    hideBtn.setAttribute('aria-label', hideBtn.title);
    hideBtn.appendChild(makeHideIcon(15));
    hideBtn.addEventListener('click', () => setSidebarCollapsed(true));

    header.append(indexBtn, indexAllBtn, clearBtn, linesBtn, toggleAllBtn, wideBtn, startSndBtn, doneSndBtn, hideBtn);

    // Row 2: [Cards (#): Color/B&W/Off] [Left mods+tips] [Usage+ModelLock] [Hide Disclaimer] | 3 icon +- text size groups
    const sizesBar = document.createElement('div');
    sizesBar.className = 'gch-mm-sizes';

    navCardsBtn = document.createElement('button');
    navCardsBtn.type = 'button';
    navCardsBtn.className = 'gch-ctrl-btn';
    navCardsBtn.textContent = '#';
    navCardsBtn.addEventListener('click', () => {
      navCardMode = (navCardMode + 1) % 3;
      GM_setValue('navCardMode', navCardMode);
      updateNavCardsButton();
      syncNavCards(getChatId() || '', itemsById.size, true);
    });
    updateNavCardsButton();

    leftModsBtn = document.createElement('button');
    leftModsBtn.type = 'button';
    leftModsBtn.className = 'gch-ctrl-btn';
    leftModsBtn.appendChild(makeSvg(ICON_LEFT_MODS, 13.5, 1.8));
    leftModsBtn.addEventListener('click', () => {
      const next = { 3: 1, 1: 2, 2: 0, 0: 3 };
      leftModMode = next[leftModMode] ?? 3;
      GM_setValue('leftModMode', leftModMode);
      updateLeftModsButton();
      hideTip(true);
      if (boundSidenavEl) ensureLeftSidebarControls(boundSidenavEl);
      else applyLeftSidebarLayout();
      syncUsageWidth();
      if (wideChat) unclampChatLayout();
    });
    updateLeftModsButton();

    usageBtn = document.createElement('button');
    usageBtn.type = 'button';
    usageBtn.className = 'gch-ctrl-btn';
    usageBtn.appendChild(makeSvg(ICON_USAGE, 13.5, 1.9));
    usageBtn.addEventListener('click', () => {
      usageMode = (usageMode + 1) % 4;
      GM_setValue('usageMode', usageMode);
      if (isModelLockOn() && !savedModelPref.primary) {
        const cur = readModelPill();
        if (cur.primary) saveModelPreference(cur, true);
      }
      if (!isModelLockOn()) clearModelTooltipNotes();
      updateUsageButton();
      ensureUsageBar();
      if (isModelLockOn() && savedModelPref.primary) {
        scheduleModelEnforce(250, true);
      }
    });
    // Right-click Limits button: immediately pin current model as default & enable Model Lock
    usageBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const cur = readModelPill();
      if (!cur.primary) return;
      if (!isModelLockOn()) {
        usageMode = usageMode === 1 ? 2 : 3;
        GM_setValue('usageMode', usageMode);
        ensureUsageBar();
      }
      saveModelPreference(cur, true);
      modelLockPathTried = location.pathname;
    });
    updateUsageButton();

    disclaimerBtn = document.createElement('button');
    disclaimerBtn.type = 'button';
    disclaimerBtn.className = 'gch-ctrl-btn gch-ctrl-gap';
    disclaimerBtn.appendChild(makeSvg(ICON_DISCLAIMER, 13.5, 1.85));
    disclaimerBtn.addEventListener('click', () => {
      showDisclaimer = !showDisclaimer;
      GM_setValue('showDisclaimer', showDisclaimer);
      document.body?.classList.toggle('gch-hide-disclaimer', !showDisclaimer);
      updateDisclaimerButton();
    });
    updateDisclaimerButton();

    sizesBar.append(
      navCardsBtn,
      leftModsBtn,
      usageBtn,
      disclaimerBtn,
      buildSizeControl('left', ICON_GEMINI, true, t('tipLeftSz'), 15),
      buildSizeControl('chat', ICON_TEXT, false, t('tipChatSz'), 12),
      buildSizeControl('map', ICON_SIDEBAR, false, t('tipMapSz'), 12),
    );

    statusEl = document.createElement('div');
    statusEl.className = 'gch-mm-status';
    statusEl.addEventListener('click', () => {
      if (batchIndexJob) cancelBatchIndex();
      else cancelHistoryJob();
    });

    // Adaptive minimap body: 4px overview rail + hover-pan viewport + item list
    mmBodyEl = document.createElement('div');
    mmBodyEl.className = 'gch-mm-body';

    mmRailEl = document.createElement('div');
    mmRailEl.className = 'gch-mm-rail';
    mmRailMarksEl = document.createElement('div');
    mmRailMarksEl.className = 'gch-mm-rail-marks';
    mmRailThumbEl = document.createElement('div');
    mmRailThumbEl.className = 'gch-mm-rail-thumb';
    mmRailEl.append(mmRailMarksEl, mmRailThumbEl);

    mmViewportEl = document.createElement('div');
    mmViewportEl.className = 'gch-mm-viewport';

    listEl = document.createElement('div');
    listEl.className = 'gch-mm-list';
    mmViewportEl.appendChild(listEl);
    mmBodyEl.append(mmRailEl, mmViewportEl);

    let ptrDown = false;
    let ptrStartY = 0;

    mmViewportEl.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      mmPanHover = true;
      mmBodyEl.classList.add('gch-pan-hover');
    });
    mmViewportEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.pointerType === 'touch') return;
      ptrDown = true;
      ptrStartY = e.clientY;
      // Freeze hover-pan immediately on mousedown so clicks never drift
      if (mmMode === 'pan') setPanTarget(mmPanY, true);
    });
    mmViewportEl.addEventListener('pointermove', (e) => {
      if (ptrDown) {
        if (!isScrubbing && Math.abs(e.clientY - ptrStartY) >= 5) {
          isScrubbing = true;
          cancelJumpAnim();
          cancelHistoryJob();
          hideTip(true);
          minimapEl.classList.add('gch-scrubbing');
          try { mmViewportEl.setPointerCapture(e.pointerId); } catch {}
        }
        if (isScrubbing) scrubToClientY(e.clientY);
        return;
      }
      if (e.pointerType === 'touch') return;
      if (mmMode === 'pan' && mmMaxPan > 0) {
        const rect = mmViewportEl.getBoundingClientRect();
        const dz = Math.min(PAN_DEADZONE, rect.height * 0.25);
        const frac = clamp01((e.clientY - rect.top - dz) / Math.max(1, rect.height - dz * 2));
        setPanTarget(frac * mmMaxPan, false);
      }
    });
    const endScrub = (e) => {
      if (!ptrDown) return;
      ptrDown = false;
      if (isScrubbing) {
        isScrubbing = false;
        suppressClickUntil = Date.now() + 80;
        minimapEl.classList.remove('gch-scrubbing');
        try { mmViewportEl.releasePointerCapture(e.pointerId); } catch {}
      }
    };
    mmViewportEl.addEventListener('pointerup', endScrub);
    mmViewportEl.addEventListener('pointercancel', endScrub);

    mmViewportEl.addEventListener('click', (e) => {
      if (Date.now() < suppressClickUntil) return;
      const item = e.target.closest('.gch-mm-item');
      if (!item) return;
      hideTip(true);
      navigateToTurn(item.dataset.id);
    });
    mmViewportEl.addEventListener('mouseover', (e) => {
      const item = e.target.closest('.gch-mm-item');
      if (item) showTip(item);
    });
    mmViewportEl.addEventListener('mouseleave', () => {
      mmPanHover = false;
      mmBodyEl.classList.remove('gch-pan-hover');
      // Freeze pan offset on horizontal exit so moving back to the chat never jerks
      if (mmMode === 'pan') setPanTarget(mmPanY, true);
      hideTip(true);
    });

    minimapEl.append(resizer, header, sizesBar, statusEl, mmBodyEl);
    document.body.appendChild(minimapEl);
    applyTextScales();

    reopenBtn = document.createElement('button');
    reopenBtn.id = 'gch-reopen-btn';
    reopenBtn.type = 'button';
    reopenBtn.title = t('tipOpen');
    reopenBtn.setAttribute('aria-label', reopenBtn.title);
    reopenBtn.appendChild(makeSvg(ICON_SHOW, 16, 2));
    reopenBtn.addEventListener('click', () => setSidebarCollapsed(false));
    document.body.appendChild(reopenBtn);
  }

  function cancelJumpAnim() {
    if (jumpAnimCancel) {
      jumpAnimCancel();
      jumpAnimCancel = null;
    }
  }

  function smoothScrollToElement(el, flash = true) {
    cancelJumpAnim();
    const scroller = getActualScrollHost(scrollerEl);
    if (!scroller) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (wideChat && el.classList.contains('conversation-container')) {
      unclampChatLayout(el);
    }
    if (flash) el.classList.add('gch-flash');

    let rafId = 0;
    let settleTimer = 0;
    let flashTimer = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const stop = () => {
      cancelAnimationFrame(rafId);
      clearTimeout(settleTimer);
      clearTimeout(flashTimer);
      scroller.removeEventListener('wheel', stop);
      scroller.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', stop);
      if (flash) el.classList.remove('gch-flash');
      if (jumpAnimCancel === stop) jumpAnimCancel = null;
    };
    jumpAnimCancel = stop;

    scroller.addEventListener('wheel', stop, { once: true, passive: true });
    scroller.addEventListener('pointerdown', stop, { once: true, passive: true });
    window.addEventListener('keydown', stop, { once: true, passive: true });

    const getDelta = () => el.getBoundingClientRect().top - (scroller.getBoundingClientRect().top + 12);

    const finish = () => {
      if (wideChat && el.classList.contains('conversation-container')) {
        unclampChatLayout(el);
      }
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
    if (activeHistoryJob) {
      activeHistoryJob.stop();
      activeHistoryJob = null;
    }
    indexBtn?.classList.remove('gch-busy');
    if (!keepStatus && !batchIndexJob) setStatus('');
  }

  function runHistoryLoader({ kind, maxAttempts, maxStagnant, onTick, onFinish }) {
    cancelHistoryJob();
    scrollerEl = getScroller();
    const host = getActualScrollHost(scrollerEl);
    if (!host) return;

    const getState = () => {
      const nodes = document.querySelectorAll('#chat-history .conversation-container[id]');
      return { count: nodes.length, firstId: nodes[0]?.id || '' };
    };

    let attempts = 0;
    let stagnant = 0;
    let prev = getState();
    const onUserInterrupt = () => cancelHistoryJob();
    host.addEventListener('wheel', onUserInterrupt, { once: true, passive: true });

    const job = {
      kind,
      stop() {
        clearInterval(timer);
        host.removeEventListener('wheel', onUserInterrupt);
      },
    };
    activeHistoryJob = job;

    const timer = setInterval(() => {
      if (activeHistoryJob !== job) {
        clearInterval(timer);
        return;
      }
      const curHost = getActualScrollHost(scrollerEl) || host;
      const cur = getState();
      if (cur.count > prev.count || (cur.firstId && cur.firstId !== prev.firstId)) {
        prev = cur;
        stagnant = 0;
        syncPage(false, kind === 'index');
      } else if (!hasHistorySpinner(curHost)) {
        stagnant++;
      }

      if (onTick && onTick(cur.count) === true) return;
      if (++attempts > maxAttempts || stagnant >= maxStagnant) {
        cancelHistoryJob(true);
        if (onFinish) onFinish(cur.count);
        return;
      }
      nudgeScrollToTop(curHost, stagnant >= 1);
    }, 650);

    nudgeScrollToTop(host, true);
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
      onFinish() {
        setStatus('');
      },
    });
  }

  function indexFullChat() {
    scrollerEl = getScroller();
    if (!scrollerEl) return;

    const returnId = activeTurnId || scrollerEl.querySelector('.conversation-container[id]:last-of-type')?.id || '';
    indexBtn?.classList.add('gch-busy');
    setStatus(t('indexing'));

    runHistoryLoader({
      kind: 'index',
      maxAttempts: 90,
      maxStagnant: 6,
      onTick(count) {
        setStatus(`↑ ${count} (${t('escStop')})`);
        return false;
      },
      onFinish(count) {
        syncPage(false, true);
        flushCacheNow();
        if (returnId) {
          const el = document.getElementById(returnId);
          if (el) smoothScrollToElement(el, false);
        }
        setStatus(`${t('indexed')}: ${count}`, 2400);
      },
    });
  }

  function cancelBatchIndex(silent = false) {
    if (!batchIndexJob) return;
    batchIndexJob.stop();
    batchIndexJob = null;
    indexAllBtn?.classList.remove('gch-busy');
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
    if (batchIndexJob) {
      cancelBatchIndex();
      return;
    }
    cancelHistoryJob();
    cancelJumpAnim();

    const entries = [];
    const seen = new Set();
    document.querySelectorAll('bard-sidenav gem-nav-list-item[data-test-id="conversation"]').forEach((item) => {
      const id = getNavItemChatId(item);
      if (!id || seen.has(id)) return;
      seen.add(id);
      entries.push(id);
    });

    if (!entries.length) {
      setStatus(t('openLeft'), 2600);
      return;
    }
    if (!confirm(t('askAll', entries.length))) return;

    let cancelled = false;
    let sleepResolve = null;
    let sleepTimer = 0;

    const sleep = (ms) => new Promise((resolve) => {
      if (cancelled) { resolve(); return; }
      sleepResolve = resolve;
      sleepTimer = setTimeout(() => {
        sleepResolve = null;
        resolve();
      }, ms);
    });

    const onEsc = (e) => {
      if (e.key === 'Escape') cancelBatchIndex();
    };
    window.addEventListener('keydown', onEsc, { passive: true });

    batchIndexJob = {
      stop() {
        cancelled = true;
        clearTimeout(sleepTimer);
        if (sleepResolve) { sleepResolve(); sleepResolve = null; }
        window.removeEventListener('keydown', onEsc);
      },
    };
    indexAllBtn?.classList.add('gch-busy');

    const originId = getChatId();
    let indexedCount = 0;

    for (let idx = 0; idx < entries.length && !cancelled; idx++) {
      const id = entries[idx];
      suppressSoundUntil = Date.now() + 25000;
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
            if (owner === id || (!owner && Date.now() - waitStart > 2200)) {
              mounted = true;
              break;
            }
          }
        }
        await sleep(250);
      }
      if (cancelled) break;
      if (!mounted || getChatId() !== id) continue;

      await sleep(450);
      if (cancelled) break;

      const host = getActualScrollHost(getScroller());
      if (host) {
        const readTurns = () => {
          const nodes = document.querySelectorAll('#chat-history .conversation-container[id]');
          return { count: nodes.length, firstId: nodes[0]?.id || '' };
        };
        let prev = readTurns();
        let stagnant = 0;
        let attempts = 0;

        while (!cancelled && attempts < 85 && stagnant < 6) {
          const curHost = getActualScrollHost(getScroller()) || host;
          nudgeScrollToTop(curHost, stagnant >= 1 || attempts === 0);
          await sleep(650);
          if (cancelled || getChatId() !== id) break;

          const cur = readTurns();
          if (cur.count > prev.count || (cur.firstId && cur.firstId !== prev.firstId)) {
            prev = cur;
            stagnant = 0;
            syncPage(false, true);
          } else if (!hasHistorySpinner(curHost)) {
            stagnant++;
          }
          attempts++;
          setStatus(`⏳ ${idx + 1}/${entries.length} · ${cur.count} (${t('escStop')})`);
        }
      }

      if (cancelled) break;
      if (getChatId() === id) {
        syncPage(false, true);
        flushCacheNow();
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
    if (!scrollRaf) scrollRaf = requestAnimationFrame(updateScrollIndicator);
  }

  function updateScrollIndicator() {
    scrollRaf = 0;
    if (!scrollerEl || !listEl || !rowById.size) return;
    const turns = scrollerEl.querySelectorAll('.conversation-container[id]');
    if (!turns.length) return;

    const sRect = scrollerEl.getBoundingClientRect();
    let lo = 0;
    let hi = turns.length - 1;
    let startIdx = turns.length;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const r = turns[mid].getBoundingClientRect();
      if (r.bottom > sRect.top) {
        startIdx = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    if (startIdx >= turns.length) startIdx = turns.length - 1;

    const nextInView = new Set();
    let firstId = '';

    for (let i = startIdx; i < turns.length; i++) {
      const turnNode = turns[i];
      const r = turnNode.getBoundingClientRect();
      if (r.height <= 0) continue;
      if (r.top >= sRect.bottom) break;

      const row = rowById.get(turnNode.id);
      if (!row) continue;

      const startFrac = clamp01((sRect.top - r.top) / r.height);
      const endFrac = clamp01((sRect.bottom - r.top) / r.height);
      let topPct = startFrac * 100;
      let hPct = Math.max(0, (endFrac - startFrac) * 100);

      if (startFrac > 0 && endFrac < 1 && hPct < 20) {
        hPct = 20;
        topPct = Math.min(100 - hPct, topPct);
      } else if (hPct < 10) {
        hPct = 10;
        if (startFrac > 0.5) topPct = Math.max(0, 100 - hPct);
      }
      if (topPct < 6 && topPct + hPct > 94) {
        topPct = 8;
        hPct = 84;
      }

      row.style.setProperty('--gch-w-top', `${topPct.toFixed(1)}%`);
      row.style.setProperty('--gch-w-h', `${hPct.toFixed(1)}%`);
      row.classList.add('gch-in-view');
      nextInView.add(row);

      if (!firstId) firstId = turnNode.id;
    }

    for (const oldRow of inViewRows) {
      if (!nextInView.has(oldRow)) {
        oldRow.classList.remove('gch-in-view');
        oldRow.style.removeProperty('--gch-w-top');
        oldRow.style.removeProperty('--gch-w-h');
      }
    }
    inViewRows.clear();
    for (const r of nextInView) inViewRows.add(r);

    if (firstId && firstId !== activeTurnId) {
      activeTurnId = firstId;
      if (mmMode === 'pan' && !mmPanHover && !isScrubbing) {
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
    if (item.i > 0) top.appendChild(makeMediaPill('img', item.i));
    if (item.v > 0) top.appendChild(makeMediaPill('vid', item.v));
    if (item.c.length) {
      const totalLines = item.c.reduce((sum, [, n]) => sum + n, 0);
      const badge = document.createElement('span');
      badge.className = 'gch-mm-pill gch-mm-code';
      badge.textContent = formatCompactCount(totalLines);
      top.appendChild(badge);
    }
  }

  function renderMinimap(items, liveIds, sig) {
    ensureMinimap();
    itemsById.clear();
    for (const item of items) itemsById.set(item.id, item);

    if (sig === lastRenderSig) {
      applyDockLayout();
      scheduleScrollIndicator();
      return;
    }
    lastRenderSig = sig;
    rowById.clear();
    inViewRows.clear();
    orderedRowIds = [];

    const frag = document.createDocumentFragment();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const isLive = liveIds.has(item.id);
      const row = document.createElement('div');
      row.className = `gch-mm-item${isLive ? '' : ' gch-cached'}`;
      row.dataset.id = item.id;
      row.dataset.idx = String(i);

      const top = document.createElement('div');
      top.className = 'gch-mm-top';
      const qEl = document.createElement('span');
      qEl.className = 'gch-mm-q';
      qEl.textContent = item.q;
      top.appendChild(qEl);

      const aEl = document.createElement('div');
      aEl.className = 'gch-mm-a';
      aEl.textContent = item.a || '';

      row.append(top, aEl);
      updateRowBadges(row, item);
      rowById.set(item.id, row);
      orderedRowIds.push(item.id);
      frag.appendChild(row);
    }

    listEl.replaceChildren(frag);
    applyDockLayout();
    scheduleScrollIndicator();
  }

  // --- 8. Scoped observers, instant flash-free left hover & live model pill observer ---
  function onTurnIntersect(entries) {
    const chatId = getChatId();
    if (!chatId) return;
    const streaming = genState === 'busy';
    const lastTurn = streaming ? scrollerEl?.querySelector('.conversation-container:last-of-type') : null;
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
      if (wideChat && turn.dataset.gchWideDone !== '1') {
        unclampChatLayout(turn);
      }
      if (!turnMemo.has(turn)) {
        extractTurnData(turn, false);
        needSync = true;
      }
    }

    if (needSync) scheduleSync();
    else if (needRetry) setTimeout(scheduleSync, 350);
  }

  function bindSidenavHover(sidenav) {
    if (sidenav.dataset.gchHoverBound === '1') return;
    sidenav.dataset.gchHoverBound = '1';

    // Instant (0ms) popup + continuous native tooltip suppression across fast flicks
    sidenav.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch' || !hasLeftTips() || sidenav.classList.contains('collapsed')) return;
      const inConvList = Boolean(e.target.closest('conversations-list'));
      const item = e.target.closest('gem-nav-list-item[data-test-id="conversation"]');

      if (inConvList) {
        clearTimeout(navTipReleaseTimer);
        navTipReleaseTimer = 0;
        document.body?.classList.add('gch-nav-tip-on');
      }

      if (!item) {
        if (hoveredNavItem) {
          hoveredNavItem = null;
          if (tipEl) tipEl.classList.remove('gch-show', 'gch-tip-compact');
        }
        if (!inConvList) releaseNavTipSuppression(false);
        return;
      }

      if (item === hoveredNavItem) return;
      hoveredNavItem = item;
      showNavTip(item, getNavItemChatId(item));
    }, { passive: true });

    sidenav.addEventListener('pointerleave', () => hideTip(false), { passive: true });
    sidenav.addEventListener('click', () => hideTip(false), true);
    sidenav.addEventListener('scroll', () => hideTip(false), { capture: true, passive: true });
  }

  function ensureModelPillObserver() {
    const btn = document.querySelector(MODEL_BTN_SEL);
    if (!btn || btn === boundModelBtnEl) return;
    modelPillObs?.disconnect();
    boundModelBtnEl = btn;
    lastObservedModelFull = readModelPill().full;

    // Live observer catches every manual model or reasoning change (mouse, submenu, or Ctrl+Shift+M)
    modelPillObs = new MutationObserver(() => {
      if (modelEnforcing) return;
      const pill = readModelPill();
      if (!pill.primary || pill.full === lastObservedModelFull) return;
      lastObservedModelFull = pill.full;
      U.model = pill.full;
      if (Date.now() - lastModelBtnClickAt <= 30_000) {
        saveModelPreference(pill, true);
        modelLockPathTried = location.pathname;
      }
    });
    modelPillObs.observe(btn, { childList: true, subtree: true, characterData: true });
  }

  function ensureScopedObservers() {
    const scroller = getScroller();
    if (scroller && scroller !== boundScrollerEl) {
      scrollerObs?.disconnect();
      turnIO?.disconnect();
      boundScrollerEl = scroller;

      scroller.addEventListener('scroll', scheduleScrollIndicator, { passive: true });
      scrollerObs = new MutationObserver(scheduleSync);
      scrollerObs.observe(scroller, { childList: true, subtree: false });

      turnIO = new IntersectionObserver(onTurnIntersect, {
        root: scroller,
        rootMargin: '500px 0px',
      });
    }

    const navList = document.querySelector('bard-sidenav conversations-list mat-nav-list');
    if (navList && navList !== boundNavListEl) {
      navObs?.disconnect();
      boundNavListEl = navList;
      navObs = new MutationObserver(() => syncNavCards(getChatId() || '', itemsById.size, true));
      navObs.observe(navList, { childList: true, subtree: false });
    }
    const sidenav = document.querySelector('bard-sidenav');
    if (sidenav) {
      if (sidenav !== boundSidenavEl) {
        sidenavClassObs?.disconnect();
        boundSidenavEl = sidenav;
        bindSidenavHover(sidenav);
        sidenavClassObs = new MutationObserver(() => {
          hideTip(false);
          setTimeout(() => {
            ensureLeftSidebarControls(sidenav);
            syncNavCards(getChatId() || '', itemsById.size, true);
          }, 220);
        });
        sidenavClassObs.observe(sidenav, { attributes: true, attributeFilter: ['class'] });
      }
      ensureLeftSidebarControls(sidenav);
    }

    const inputRoot = document.querySelector('.input-buttons-wrapper-bottom, .send-button-container, .trailing-actions-wrapper');
    if (inputRoot && inputRoot !== boundInputEl) {
      inputObs?.disconnect();
      boundInputEl = inputRoot;
      inputObs = new MutationObserver(scheduleGenCheck);
      inputObs.observe(inputRoot, { childList: true, subtree: true });
    }

    ensureModelPillObserver();
  }

  // --- 9. Main sync loop ---
  function syncPage(forceCodeRecalc = false, eagerAll = false) {
    document.body?.classList.toggle('gch-wide', wideChat);
    document.body?.classList.toggle('gch-hide-disclaimer', !showDisclaimer);
    applyTextScales();

    if (location.pathname !== currentPath) {
      const prevChatId = getChatId(currentPath);
      const nextChatId = getChatId(location.pathname);
      currentPath = location.pathname;
      modelLockPathTried = '';
      cancelHistoryJob();
      cancelJumpAnim();
      clearAnswerNowLift();
      stopStreamPoll();
      hideTip(true);
      activeTurnId = '';
      lastRenderSig = '';
      lastSavedChatSig = '';
      topRightDone = false;
      if (prevChatId && prevChatId !== nextChatId) {
        clearTimeout(doneDebounceTimer);
        doneDebounceTimer = null;
        genState = 'init';
        suppressSoundUntil = Date.now() + 1200;
      }
      scheduleModelEnforce(550);
    }

    ensureScopedObservers();
    ensureUsageBar();
    checkGenerationState();
    if (isModelLockOn() && savedModelPref.primary && modelLockPathTried !== location.pathname) {
      scheduleModelEnforce(450);
    }

    const chatId = getChatId();
    scrollerEl = getScroller();
    if (!chatId || !scrollerEl) {
      applyDockLayout();
      syncNavCards();
      return;
    }

    const turnEls = scrollerEl.querySelectorAll('.conversation-container[id]');
    if (!turnEls.length) {
      const cachedOnly = getChatItems(chatId);
      if (cachedOnly.length) {
        const sigOnly = cachedOnly.map((x) => `${x.id}:0:${x.q.length}:${x.a.length}:${x.c.length}:${x.i || 0}:${x.v || 0}`).join('|');
        renderMinimap(cachedOnly, new Set(), sigOnly);
      } else {
        applyDockLayout();
      }
      syncNavCards(chatId, cachedOnly.length);
      return;
    }

    const firstOwner = getTurnOwnerChatId(turnEls[0]);
    const lastOwner = getTurnOwnerChatId(turnEls[turnEls.length - 1]);
    if ((firstOwner && firstOwner !== chatId) || (lastOwner && lastOwner !== chatId)) {
      scheduleSync();
      return;
    }

    const streaming = genState === 'busy';
    const cached = getChatItems(chatId);
    const cachedById = new Map(cached.map((x) => [x.id, x]));
    const eagerStart = eagerAll ? 0 : Math.max(0, turnEls.length - 2);

    const liveTurns = [];
    const liveIds = new Set();
    const verifiedIds = new Set();

    for (let i = 0; i < turnEls.length; i++) {
      const el = turnEls[i];
      if (turnIO && !observedTurns.has(el)) {
        observedTurns.add(el);
        turnIO.observe(el);
      }

      const owner = getTurnOwnerChatId(el);
      if (owner && owner !== chatId) continue;
      if (owner === chatId) verifiedIds.add(el.id);

      const isLiveTurn = streaming && i === turnEls.length - 1;
      const isRecent = i >= eagerStart;

      if (isRecent || forceCodeRecalc) {
        const uqc = el.querySelector('user-query-content');
        if (uqc) processUserQuery(uqc, forceCodeRecalc);
      }

      if (isLiveTurn && !forceCodeRecalc && !eagerAll) {
        const existing = itemsById.get(el.id);
        const data = existing || {
          id: el.id,
          q: extractPromptOnly(el) || t('prompt'),
          a: t('genEll'),
          c: [],
          i: 0,
          v: 0,
        };
        liveTurns.push(data);
        liveIds.add(data.id);
      } else if (isRecent || eagerAll) {
        el.querySelectorAll('code-block').forEach((cb) => {
          processCodeBlock(cb, false, forceCodeRecalc);
        });
        const data = extractTurnData(el, false);
        if (data) {
          liveTurns.push(data);
          liveIds.add(data.id);
        }
      } else {
        const memo = turnMemo.get(el);
        const fastData = memo?.data || cachedById.get(el.id) || extractTurnData(el, false);
        if (fastData) {
          liveTurns.push(fastData);
          liveIds.add(fastData.id);
        }
      }
    }

    if (!streaming) {
      updateToggleAllButton();
      if (wideChat) unclampChatLayout();
    }

    purgeForeignTurnDuplicates(chatId, verifiedIds);

    const merged = mergeTurns(cached, liveTurns);
    const sig = merged.map((x) => `${x.id}:${liveIds.has(x.id) ? 1 : 0}:${x.q.length}:${x.a.length}:${x.c.length}:${x.i || 0}:${x.v || 0}`).join('|');

    if (liveTurns.length && !streaming) saveChatCache(chatId, merged, sig);
    renderMinimap(merged, liveIds, sig);
    syncNavCards(chatId, merged.length);
  }

  function scheduleSync() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      syncPage(false);
    }, 300);
  }

  // --- 10. Zero-overhead cold-start bootstrap, model memorization & native tooltip note ---
  function applyEarlyBodyClasses() {
    if (!document.body) return;
    document.body.classList.toggle('gch-wide', wideChat);
    document.body.classList.toggle('gch-nav-cards', navCardMode > 0);
    document.body.classList.toggle('gch-nav-gray', navCardMode === 2);
    document.body.classList.toggle('gch-left-mod', hasLeftLayoutMods());
    document.body.classList.toggle('gch-usage-on', isUsageBarOn());
    document.body.classList.toggle('gch-hide-disclaimer', !showDisclaimer);
    document.body.classList.toggle('gch-top-compact', navTopCompact);
    document.body.classList.toggle('gch-nb-compact', navNbCompact);
    if (initialDockW > 0) document.body.classList.add('gch-docked');
    if (hasLeftLayoutMods() && initialLeftW > 0) {
      document.body.classList.add('gch-left-w');
      document.body.classList.toggle('gch-left-narrow', initialLeftW < NARROW_LEFT_THRESHOLD);
    }
  }

  function boot() {
    if (booted) return;
    booted = true;
    applyEarlyBodyClasses();

    const unlockAudio = () => {
      if (sndStart > 0 || sndDone > 0) getAudioCtx();
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { once: true, capture: true, passive: true });
    window.addEventListener('pagehide', flushCacheNow);

    // Track hover on Gemini's model switcher button to append Model Lock status to its native tooltip
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest?.(MODEL_BTN_SEL)) setModelBtnHover(true);
    }, { capture: true, passive: true });
    document.addEventListener('pointerout', (e) => {
      if (!modelBtnHovered) return;
      const btn = e.target.closest?.(MODEL_BTN_SEL);
      if (btn && (!e.relatedTarget || !btn.contains(e.relatedTarget))) {
        setModelBtnHover(false);
      }
    }, { capture: true, passive: true });

    // Passive listener: stamp user model-picker interaction (click, submenu, or Ctrl+Shift+M)
    const captureModelPickFallback = () => {
      setTimeout(() => {
        if (modelEnforcing) return;
        const pill = readModelPill();
        if (pill.primary && pill.full !== savedModelPref.full) {
          saveModelPreference(pill, true);
          modelLockPathTried = location.pathname;
        }
      }, 360);
    };
    document.addEventListener('pointerdown', (e) => {
      if (modelEnforcing) return;
      if (e.target.closest?.(MODEL_BTN_SEL)) {
        lastModelBtnClickAt = Date.now();
        setModelBtnHover(false);
      }
    }, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => {
      if (modelEnforcing) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyM') {
        lastModelBtnClickAt = Date.now();
      } else if ((e.key === 'Enter' || e.key === ' ') && Date.now() - lastModelBtnClickAt <= 30_000) {
        const item = document.activeElement?.closest('.cdk-overlay-container [role="menuitem"], .cdk-overlay-container [role="menuitemradio"], .cdk-overlay-container .mat-mdc-menu-item');
        if (item && !isMenuItemLocked(item)) captureModelPickFallback();
      }
    }, { capture: true, passive: true });
    document.addEventListener('click', (e) => {
      if (modelEnforcing || Date.now() - lastModelBtnClickAt > 30_000) return;
      const item = e.target.closest?.('.cdk-overlay-container [role="menuitem"], .cdk-overlay-container [role="menuitemradio"], .cdk-overlay-container .mat-mdc-menu-item');
      if (!item || isMenuItemLocked(item)) return;
      captureModelPickFallback();
    }, { capture: true, passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (isUsageBarOn()) {
        ensureUsageBar();
        refreshUsage(false);
      }
    }, { passive: true });

    window.addEventListener('resize', () => {
      hideTip(true);
      applyDockLayout();
      applyLeftSidebarLayout();
      syncUsageWidth();
      updateMinimapLayout();
      scheduleScrollIndicator();
      if (genState === 'busy') liftAnswerNow(true);
    }, { passive: true });
    window.addEventListener('popstate', scheduleSync);

    setInterval(() => {
      if (location.pathname !== currentPath) {
        scheduleSync();
        return;
      }
      if (isUsageBarOn()) {
        if (!U.ui?.root.isConnected || !U.anchor?.isConnected) {
          ensureUsageBar();
        } else if (U.user && U.user.usagePath !== getCurrentUser().usagePath) {
          refreshUsage(true);
        }
      }
      if (hasLeftLayoutMods() && boundSidenavEl && !boundSidenavEl.classList.contains('collapsed')) {
        if (!document.getElementById('gch-nav-history-btn') || !boundSidenavEl.querySelector('#gch-nav-geo-btn')) {
          ensureRelocatedLeftButtons(boundSidenavEl);
        }
      }
      const scroller = getScroller();
      const navList = document.querySelector('bard-sidenav conversations-list mat-nav-list');
      const inputRoot = document.querySelector('.input-buttons-wrapper-bottom, .send-button-container, .trailing-actions-wrapper');
      const modelBtn = document.querySelector(MODEL_BTN_SEL);
      if (scroller !== boundScrollerEl || navList !== boundNavListEl || inputRoot !== boundInputEl || modelBtn !== boundModelBtnEl) {
        scheduleSync();
      }
    }, 1000);

    setInterval(() => {
      if (isUsageBarOn() && !document.hidden && genState !== 'busy') refreshUsage(false);
    }, USAGE_CFG.pollMs);
    setInterval(() => {
      if (isUsageBarOn() && !document.hidden && U.ui?.root.isConnected) {
        renderUsage();
        checkUsageResetStale();
      }
    }, 15_000);

    let tries = 0;
    const waitReady = () => {
      const hasTurns = Boolean(document.querySelector('#chat-history .conversation-container[id]'));
      const hasNav = Boolean(document.querySelector('bard-sidenav gem-nav-list-item[data-test-id="conversation"]'));
      const hasInput = Boolean(document.querySelector('input-area-v2'));
      if (hasTurns || hasNav || hasInput || ++tries >= 10) {
        syncPage(false);
        if (isModelLockOn() && savedModelPref.primary) scheduleModelEnforce(500);
      } else {
        setTimeout(waitReady, 400);
      }
    };
    waitReady();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyEarlyBodyClasses, { once: true });
  } else {
    applyEarlyBodyClasses();
  }

  if (document.readyState === 'complete') {
    setTimeout(boot, 150);
  } else {
    window.addEventListener('load', () => setTimeout(boot, 150), { once: true });
    setTimeout(boot, 12000);
  }
})();