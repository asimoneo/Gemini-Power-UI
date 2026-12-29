<div align="center">

# ⚡ Gemini Power UI

**Turn `gemini.google.com` into a fast, offline-capable workspace built for heavy daily use.**  
*Adaptive minimap · Local IndexedDB archive & ZIP backups · Smart code/file/Canvas spoilers · In-pill 5h/weekly quotas & model lock · Full left-sidebar overhaul*

<p>
  <a href="https://github.com/asimoneo/Gemini-Power-UI/releases/latest"><img src="https://img.shields.io/badge/version-1.4.41-1a73e8?style=for-the-badge" alt="Version 1.4.41"></a>
  <img src="https://img.shields.io/badge/Gemini_Web-New_React_%2B_Relay_UI-188038?style=for-the-badge" alt="Works on New Gemini UI">
  <img src="https://img.shields.io/badge/dependencies-zero-7c3aed?style=for-the-badge" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/privacy-100%25_local-0f766e?style=for-the-badge" alt="100% Local">
  <img src="https://img.shields.io/badge/self--tests-41%2F41-2563eb?style=for-the-badge" alt="41 Built-in Self-Tests">
  <a href="https://github.com/asimoneo/Gemini-Power-UI/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-5f6368?style=for-the-badge" alt="MIT License"></a>
</p>

<p>
  <strong><a href="#-installation">Install Userscript</a></strong> ·
  <a href="#-native-gemini-vs-gemini-power-ui">Comparison</a> ·
  <a href="#-feature-overview">Features</a> ·
  <a href="#-shortcuts--controls">Shortcuts</a> ·
  <a href="#-security--permissions-audit">Security Audit</a> ·
  <strong><a href="#-русская-версия">Читать на русском 🇷🇺</a></strong>
</p>

</div>

> [!IMPORTANT]
> **Updated for Google's redesigned Gemini web UI (`v1.4.41`)!**  
> Google rebuilt `gemini.google.com` on a new **React + Relay + Base UI** stack, breaking older userscripts. `v1.4.41` is a full port to the new layout, streaming protocol (`executeGraphqlStream`), `/usage` chunks, file viewers, and Canvas documents.  
> **Обновлено под новый интерфейс Gemini (`v1.4.41`)!** Полная поддержка новой веб-архитектуры Google (React + Relay + Base UI).

<!--
### Screenshots (uncomment and drop 2–4 images into /assets/ — screenshots noticeably boost GitHub & Greasy Fork installs)
| Adaptive Minimap + Wide Chat + Code Spoilers | In-Pill 5h/Weekly Usage Bars & Live HUD |
| :---: | :---: |
| ![Minimap and Spoilers](assets/minimap-spoilers.png) | ![Composer Usage Bars](assets/usage-pill.png) |
| **Left Sidebar Makeover (All Cached Chats + Equalizer Bars)** | **Offline History Mode + 1-2-3 Reader + ZIP Backups** |
| ![Left Sidebar](assets/left-sidebar.png) | ![Offline Reader](assets/history-reader.png) |
-->

---

## Why Gemini Power UI?

Using Gemini's native web interface for real daily work means constantly fighting small pieces of friction. Long threads live in a narrow column with no map, so finding an earlier answer turns into blind scrolling past screen-filling code blocks. Generated files cut off at 100 KB (even sooner in Cyrillic or CJK) while Canvas documents have no quick copy button, and editing a prompt or regenerating quietly wipes the previous version. Meanwhile, your preferred model keeps resetting, 5-hour and weekly usage quotas stay hidden on a separate page, the left sidebar caps out around ~30 recent chats with no sorting or size cues, and switching away from a generating chat leaves you guessing when it actually finishes.

**Gemini Power UI** fixes all of it in one lightweight, zero-dependency userscript. Navigate 200-turn chats effortlessly with an **Adaptive Right Minimap & Instant Navigation**, protect every message, image, and file inside a **Local IndexedDB Vault, Offline History Mode & Zero-Dependency ZIP Backups**, and keep long outputs readable with **Smart Code, File, Canvas & Prompt Spoilers**. Stay in flow with **In-Pill 5h/Weekly Usage Bars & Default Model Lock**, a full **Left Sidebar Makeover**, and **Multi-Chat Background Completion & Web Audio Cues**—backed by **Workspace Ergonomics & Reading Comfort**, **Localization, Themes & Power-User Diagnostics**, and a strictly local **Privacy, Security & Performance Architecture**.

---

## ⚡ Native Gemini vs. Gemini Power UI

| Daily Pain Point | Native `gemini.google.com` | With **Gemini Power UI** |
| :--- | :--- | :--- |
| **Long conversations** | Narrow column, blind manual scrolling | **Adaptive right minimap** (3 density modes, hover-pan, drag scrubbing, 4px overview rail) |
| **Edited / dropped turns** | Previous versions vanish silently | **Auto-archived `[X]` snapshots** with full-text search & offline 1-2-3 Reader |
| **Large code & files** | Huge vertical blocks; files truncated at 100 KB | **Configurable spoilers** (default 16 lines) + **100 KB UTF-8 bypass** up to 1 MB auto |
| **Canvas text documents** | No one-click Copy button | **Injected Copy button** reading un-virtualized full text (CodeMirror 6 / DOM / fiber) |
| **Usage quotas (5h / Wk)** | Hidden on `/usage`, no session delta | **Top & bottom bars inside the input pill**, hover readouts, live timer, char count & `+Δ%` |
| **Model selection** | Resets between chats or reloads | **Silent Default Model & Reasoning Lock** + right-click pin + `🔒` tooltip badge |
| **Left sidebar** | ~30 recent chats, fixed width, no sorting | **All cached chats merged seamlessly**, 4 sort modes, edge-zone glide, Golden-Ratio size bars |
| **Background chats** | No reliable cue when closed chats finish | **Multi-chat sidebar glow + sparkle + timer** + accurate completion Web Audio chimes |
| **Backups & portability** | No built-in local export with media/files | **Zero-dependency ZIP v2 export & merge-safe import** (chats + WebP images + binary files) |
| **Privacy & trust** | — | **100% local**, zero external servers/telemetry, zero `innerHTML`/`eval`, **41 live self-tests** |

---

## ✨ Feature Overview

### 1. Adaptive Right Minimap & Instant Navigation
- **3 density modes:** *Short cards* (prompt + answer preview for short chats), *Fill* (full-height balanced rows), and *Hover-Pan* (smooth cursor-driven panning with edge fades for 100+ turn chats).
- **4px Overview Rail:** Color-coded ticks highlight code (blue), images/video (green), files (cyan), and archived `[X]` turns (red) beside a live viewport thumb.
- **Timeline scrubbing & jump flash:** Click-and-drag across the minimap to scrub smoothly; clicking any turn scrolls directly to it with a brief gradient highlight.
- **Rich turn badges & hover previews:** Compact pills for code language/lines, media counts, file extensions (`JS`, `PDF`, `ZIP`, etc.), and `[X]` status; hover reveals prompt, reply excerpt, model, generation time, and char count.
- **Docking & partial-cache alert:** Drag to resize (`272–460 px`, double-click resets), toggle anytime via `Ctrl+Shift+M`, and catch uncached earlier turns via the one-click `↑ Not fully cached · Load earlier` bar.

### 2. Local IndexedDB Vault, Offline History Mode & Zero-Dependency ZIP Backups
- **Unified local vault (`gch_vault_v1` v2):** Stores full prompts, full Markdown responses, code blocks, SHA-256 deduplicated WebP images (`≤1280 px`), and full AI/user/Studio files right in your browser.
- **Deleted & edited turn tracking (`[X]`):** Automatically saves previous versions whenever you edit a prompt, regenerate an answer, or Gemini drops turns—with built-in protection against off-screen Markdown table unmounts.
- **Embedded Offline History Mode + Search:** Browse and full-text search all cached chats with highlighted matches directly in the right sidebar—even on Gemini error/stub pages or after a chat is deleted online.
- **1-2-3 Click Reader:** Hover to preview, click to pin a full-height scrollable Reader (rendered Markdown, dynamic-fence code blocks, cached WebP images, downloadable/copyable files), click again or press `Esc` to close; one-click **Copy Prompt / Answer / Both**.
- **Pure-JS ZIP v2 export & merge-safe import:** Packages `backup.json` + `images/*.webp` + `files/*` into a portable `.zip` with zero external libraries; re-importing merges cleanly by timestamp without wiping local history or duplicating files.
- **Indexing & Two-Step Trash:** One-click full-history indexing for the current chat (`⇪`) or all sidebar chats (`Esc` to stop); safe Trash menu pauses re-saving on the cleared open chat, offers *"ZIP ↓ Backup first"*, and sweeps orphaned images and files automatically.

### 3. Smart Code, File, Canvas & Prompt Spoilers
- **Configurable line-limit spoilers (default `16` lines):** Collapses tall code blocks, long user prompts, and inline generated files with fade masks, line counts, global Expand/Collapse All, and in-block *"Return to start"* buttons.
- **Auto-open & 100 KB truncation bypass:** Automatically opens visible generated file chips, detects Gemini's 100 KB UTF-8 cutoff (including Cyrillic and CJK byte boundaries), and hydrates full files up to 1 MB into collapsible spoilers + IndexedDB cache (manual **Load full** button for 1+ MB files).
- **One-click Copy for Inline Files & Canvas:** Places a native-style **Copy** pill on inline file viewers *and* on Gemini's editable **Canvas** text/document viewers (reading full un-virtualized content from CodeMirror 6, `<textarea>`, DOM, or React fiber).
- **User uploads & Studio file capture:** Archives non-image files dropped or pasted into the composer (strictly ignoring minimap/sidebar drops) and Studio sidebar files with binary-safe `Blob` storage for PDF, ZIP, and DOCX.

### 4. In-Pill 5h/Weekly Usage Bars & Default Model Lock
- **Organic composer-integrated bars:** Thin top (`5h` rolling window) and bottom (`Weekly`) progress bars integrated directly into the composer pill with smooth multi-stop color ramps and elapsed-window tick marks.
- **Edge-hover details & quick refresh:** Hover top/bottom pill edges for exact `%` used, reset countdown + local reset time, elapsed window `%`, and sync age; click to force-refresh or `Ctrl/Cmd+Click` to open `/usage` (supports Free, Pro, Ultra, and `/u/N/` multi-accounts).
- **Live generation HUD:** Animated rainbow flow, active model name, elapsed timer, live char counter, and post-generation `+Δ%` session delta inside the pill (hides immediately when you start typing).
- **Default Model & Reasoning Level Lock:** Silently enforces your preferred model and thinking level across new chats and reloads; 4-mode cycle (`Usage` / `Usage + Lock` / `Lock only` / `Off`), right-click to pin the current model, plus a `🔒` indicator injected into Gemini's native model tooltip.

### 5. Left Sidebar Makeover
- **All cached chats seamlessly merged:** Shows every cached IndexedDB chat right below Gemini's 30 native rows using CSS `order`, keeping Gemini's native `...` menus intact on native chats.
- **4 sort modes & Edge-zone glide:** Cycle *Default (Gemini)*, *Most messages ↓*, *Fewest messages ↑*, and *Recently updated* from the `"All"` header, plus optional smooth cursor-edge scrolling on long lists.
- **Resizable & tidy top navigation:** Drag the right edge (`190–520 px`, double-click resets), collapse top links into a 2-column grid or 1-row icon strip, and lock the header so only the chat list scrolls.
- **Golden-Ratio equalizer size bars & hover previews:** Pixel-locked logarithmic indicators (Color / B&W / Off) never stretch on wide sidebars; hover any chat for exact turn count and a full last-turn preview without overlapping native tooltips.

### 6. Multi-Chat Background Completion & Web Audio Cues
- **Concurrent background tracking:** Launch prompts in multiple chats and switch away—each working chat displays animated equalizer bars, a glowing border, a pulsing `✦` sparkle, and a live elapsed timer in the sidebar.
- **Accurate closed-chat completion:** Hybrid passive `executeGraphqlStream` readyState 2/3 monitoring + Relay SSR confirmation + sidebar state checks clear glows and notify you the moment each background chat finishes—without cross-chat stealing or false triggers.
- **Zero-dependency Web Audio chimes:** 4 synthesized **Start** chimes + 4 **Done** chimes (+ Off) generated natively via Web Audio API.

### 7. Workspace Ergonomics, Localization & Diagnostics
- **Wide Chat mode:** Expands chat prose to full width while keeping code blocks and file viewers cleanly centered at `80%`.
- **Independent 3-zone zoom (`70%–150%`):** Scale Left sidebar, Chat text, and Right minimap independently (click zone icon to reset).
- **Quality-of-life polish:** Hide disclaimer toggle, zoom-aware auto-lifting *"Answer now"* button, smooth prompt-send auto-scroll, full **Dark & Light** theme support, and full **EN + RU** UI (plus localized quota/time labels for UK, DE, ES, and ZH).
- **41 built-in self-tests (`Alt+Shift+D`):** Runs live DOM, visual, flow, and vault checks and copies a compact, privacy-safe JSON diagnostic report (zero chat content included).

<details>
<summary><strong>🔧 Technical Architecture & New Gemini Layout Engineering Notes (for developers)</strong></summary>

- **New React + Relay + Base UI DOM hooks:** Targets `[data-chat-scrollport]`, `[data-chat-composer-dock]`, `article > div > div[id]`, `section[data-test-id="user-query"]`, `section[data-test-id="model-response"]`, `[data-test-id="side-nav"]`, `[data-testid="code-block"]`, `[data-testid="older-turns-placeholder"]`, and `[data-base-ui-backdrop]`.
- **Relay streaming XHR (`executeGraphqlStream`) teardown handling:** Gemini closes streams via `xhr.abort()`, wiping `status` (`200 → 0`) and `responseText` before `loadend`. `patchXhrCtor()` passively samples `readyState` 2/3 progress to capture `chatId`, byte counts, and `"hasNext":false` / `"SETTLED"` end markers before teardown, backed by per-stream Relay SSR chunk parsing with normalized `__ref` resolution.
- **Performance discipline:** Zero-overhead cold start, scoped `MutationObserver`s, `content-visibility: auto`, O(1) FNV-64 content fingerprinting, FIFO memory caps on all caches/sets, and GPU-composited `transform`/`opacity` animations only.
- **Safe DOM & Storage:** Single self-contained file (`12,481` lines), zero external libraries, zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`/`new Function`; epoch and deleted-chat async race guards across IndexedDB writes.

</details>

---

## 📦 Installation

1. Install **[Tampermonkey](https://www.tampermonkey.net/)** *(recommended)* or **[Violentmonkey](https://violentmonkey.github.io/)** in Chrome, Edge, Firefox, or Brave.
2. Install **Gemini Power UI**:
   - **GitHub Releases:** Download/open the latest `.user.js` from **[Releases](https://github.com/asimoneo/Gemini-Power-UI/releases/latest)** *(or raw script from `main`)*.
   - **Greasy Fork:** *(insert your Greasy Fork link here)*
3. Open or reload **[gemini.google.com](https://gemini.google.com/)** — everything activates automatically.

> [!TIP]
> First time opening a long existing chat? Click the **`⇪` (Index chat)** button in the minimap header—or the yellow **`↑ Not fully cached · Load earlier`** bar—to cache its full earlier history into IndexedDB.

---

## ⌨️ Shortcuts & Controls

| Action | Shortcut / Interaction |
| :--- | :--- |
| Toggle right minimap sidebar | `Ctrl + Shift + M` / `Cmd + Shift + M` |
| Run 41 self-tests & copy privacy-safe debug JSON | `Alt + Shift + D` |
| Pin / unpin Reader panel or cancel indexing | `Click` turn / `Esc` |
| Pin current Gemini model as default | `Right-click` Usage/Lock button in minimap header |
| Refresh 5h / Weekly usage immediately | `Click` top or bottom composer pill edge |
| Open `/usage` in a new tab | `Ctrl + Click` / `Cmd + Click` composer pill edge |
| Reset left sidebar or right minimap width | `Double-click` resize handle |
| Reset Left / Chat / Minimap zoom to `100%` | `Click` the zone icon in the minimap size bar |

---

## 🔒 Security & Permissions Audit (`v1.4.41`)

- **100% local, zero telemetry, zero external servers:** All chats, images, files, and settings live strictly inside your browser's IndexedDB (`gch_vault_v1`) and userscript storage.
- **`GM_xmlhttpRequest`** (`@connect googleusercontent.com, gstatic.com, usercontent.google.com, lh3.google.com, googleapis.com`): Used exclusively to fetch images and generated files from your own Gemini chats (bypassing CORS and the 100 KB preview truncation) for local caching, full spoilers, and `.zip` backups. **Never called outside `gmFetchImageBlob()` — declared at Line 54, sole allowlisted call site inside `fetchImageRawBlob()` at Line 74.**
- **`unsafeWindow`**: Used solely for transient `Export → Download` file capture and passive read-only observation of background `executeGraphqlStream` completion.
- **`GM_getValue` / `GM_setValue`**: Persists local UI settings (line limit, widths, zoom scales, sort mode, sound IDs, pinned default model).
- **Zero unsafe sinks:** No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, or `new Function` anywhere in the codebase.

**Bug Reports & Feedback:** [GitHub Issues](https://github.com/asimoneo/Gemini-Power-UI/issues) · [Telegram @asimo](https://t.me/asimo) *(tip: press `Alt+Shift+D` first to copy the privacy-safe diagnostic JSON)*.

---
---

<a id="-русская-версия"></a>
<div align="center">

# ⚡ Gemini Power UI — Русская версия

**Превращает `gemini.google.com` в быстрое рабочее пространство с локальным архивом для ежедневной работы.**  
*Адаптивная миникарта · Локальный архив IndexedDB и ZIP-бэкапы · Умные спойлеры кода, файлов и Canvas · Лимиты 5ч/нед. и фиксация модели · Полная прокачка левой панели*

</div>

---

### Зачем нужен Gemini Power UI?

При ежедневной работе со стандартным сайтом Gemini постоянно мешает целый набор мелких, но утомительных ограничений. Чат зажат в узкой колонке без карты сообщений, поэтому поиск нужного ответа превращается в слепую прокрутку мимо огромных блоков кода. Сгенерированные файлы обрезаются на 100 КБ (а на кириллице — ещё раньше), в текстовых окнах Canvas нет кнопки быстрого копирования, а правка запроса или перегенерация тихо стирает прошлую версию ответа. Модель и уровень рассуждений постоянно сбрасываются, лимиты за 5 часов и неделю спрятаны на отдельной странице, левая панель показывает лишь ~30 последних чатов без сортировки и оценки их объёма, а при переключении из генерирующего чата непонятно, когда он наконец закончит.

**Gemini Power UI** решает всё это в одном лёгком скрипте без внешних библиотек. Свободно перемещайтесь по чатам на 200+ сообщений через **Адаптивную миникарту справа и мгновенную навигацию**, храните переписки, картинки и файлы в **Локальном хранилище IndexedDB, офлайн-архиве истории и ZIP-бэкапах без зависимостей** и наведите порядок в длинных ответах с помощью **Умных спойлеров кода, файлов, Canvas и длинных запросов**. Держите процесс под контролем благодаря **Лимитам 5ч/неделя в строке ввода и фиксации модели по умолчанию**, **Прокачке левой панели Gemini** и **Отслеживанию фоновой генерации в нескольких чатах со звуковыми сигналами** — всё это дополнено **Эргономикой рабочего пространства и комфортом чтения**, **Локализацией, темами и самодиагностикой**, а также полностью локальной **Приватностью, безопасностью и производительностью**.

---

### ⚡ Стандартный Gemini vs. Gemini Power UI

| Ежедневная боль | Стандартный `gemini.google.com` | С **Gemini Power UI** |
| :--- | :--- | :--- |
| **Длинные диалоги** | Узкая колонка, слепая прокрутка | **Адаптивная миникарта справа** (3 режима плотности, hover-pan, скраббинг, 4px шкала) |
| **Удалённые / правки** | Прошлые версии исчезают бесследно | **Автоархив `[X]` версий** + полнотекстовый поиск и офлайн-Ридер в 1-2-3 клика |
| **Код и большие файлы** | Простыни кода; обрезка файлов на 100 КБ | **Спойлеры по лимиту строк** (16 по умолч.) + **обход 100 КБ UTF-8** до 1 МБ авто |
| **Текстовый Canvas** | Нет кнопки быстрого копирования | **Кнопка «Копировать»** читает весь текст без обрезки виртуализацией (CodeMirror 6 / DOM / fiber) |
| **Лимиты (5ч / Нед.)** | Спрятаны на `/usage`, нет дельты | **Полоски прямо в капсуле ввода**, детали по наведению, таймер, символы и `+Δ%` |
| **Выбор модели** | Сбрасывается в новых чатах | **Тихая фиксация модели и уровня рассуждений** + закрепление по ПКМ + отметка `🔒` |
| **Левая панель** | ~30 чатов, фикс. ширина, без сортировки | **Все кэшированные чаты в одной ленте**, 4 сортировки, плавный скролл у краёв, полоски размера |
| **Фоновые чаты** | Неясно, когда закрытый чат закончил | **Подсветка + искра `✦` + таймер** на каждом чате + точный звук завершения |
| **Бэкапы и перенос** | Нет локального экспорта с медиа | **ZIP v2 экспорт и безопасный импорт без библиотек** (чаты + WebP + бинарные файлы) |
| **Приватность** | — | **100% локально**, ноль телеметрии и серверов, ноль `innerHTML`/`eval`, **41 автотест** |

---

### ✨ Полный обзор возможностей

#### 1. Адаптивная миникарта справа и мгновенная навигация
- **3 режима плотности:** *Короткие карточки* (превью запроса и ответа), *Заполнение* и *Hover-Pan* (плавный скролл движением курсора с мягким затуханием краёв для чатов на 100+ сообщений).
- **4px обзорная шкала:** цветные метки отмечают код (синий), фото/видео (зелёный), файлы (бирюзовый) и удалённые/изменённые сообщения `[X]` (красный) рядом с индикатором видимой области.
- **Скраббинг и подсветка перехода:** перетаскивайте курсор по миникарте как таймлайн; клик плавно переносит к нужному сообщению с короткой градиентной подсветкой.
- **Бейджи и превью при наведении:** язык/строки кода, медиа, типы файлов (`JS`, `PDF`, `ZIP`), `[X]`, модель, время генерации и число символов.
- **Гибкая панель и индикатор кэша:** изменение ширины (`272–460 px`, 2× клик — сброс), скрытие по `Ctrl+Shift+M` и кнопка `↑ Не весь чат в кэше · Загрузить`.

#### 2. Локальное хранилище IndexedDB, офлайн-архив истории и ZIP-бэкапы без зависимостей
- **Единая база (`gch_vault_v1` v2):** хранит полные тексты запросов и Markdown-ответов, код, WebP-картинки (`≤1280 px`, дедупликация по SHA-256) и полные файлы ИИ, пользователя и Studio прямо в браузере.
- **Сохранение удалённых и изменённых сообщений (`[X]`):** архивирует прошлые версии при правке запроса, перегенерации или пропаже сообщений (с защитой от ложных дублей при скрытии Markdown-таблиц).
- **Офлайн-архив + полнотекстовый поиск:** читайте и ищите по всем кэшированным чатам прямо в правой панели с подсветкой совпадений — даже на страницах ошибок Gemini.
- **Ридер в 1-2-3 клика:** наведение — превью, клик — закреплённый прокручиваемый Ридер (Markdown, код, WebP, файлы) + копирование **Запроса / Ответа / Обоих** одной кнопкой.
- **ZIP v2 экспорт и безопасный импорт:** собирает `backup.json` + `images/*.webp` + `files/*` без внешних библиотек; импорт аккуратно объединяет историю по времени без затирания и дублей.
- **Индексация и двухшаговая корзина:** полная индексация текущего чата (`⇪`) или всех чатов слева (`Esc` — стоп); безопасная очистка с паузой автосохранения, кнопкой «ZIP ↓ Сначала бэкап» и автоудалением осиротевших файлов и картинок.

#### 3. Умные спойлеры кода, файлов, Canvas и длинных запросов
- **Настраиваемый лимит строк (по умолчанию `16`):** сворачивает длинный код, длинные запросы и встроенные файлы с градиентом, счётчиком строк, общим переключателем и кнопкой «К началу блока».
- **Автораскрытие и обход обрезки 100 КБ:** открывает видимые чипы файлов, определяет обрезку Gemini по UTF-8 байтам (включая кириллицу/CJK) и подгружает полные файлы до 1 МБ в спойлер и кэш (для 1+ МБ — кнопка **«Загрузить»**).
- **Кнопка «Копировать» для файлов и Canvas:** работает и во встроенных просмотрщиках файлов, и в редактируемых текстовых окнах **Canvas** (читает весь текст без обрезки виртуализацией из CodeMirror 6, `<textarea>`, DOM или React fiber).
- **Файлы пользователя и Studio:** сохраняет не-графические файлы при перетаскивании/вставке в поле ввода (игнорируя миникарту и сайдбар) и файлы из панели Studio в бинарно-безопасном `Blob` (без порчи PDF/ZIP/DOCX).

#### 4. Лимиты 5ч/неделя в строке ввода и фиксация модели по умолчанию
- **Полоски прямо в капсуле ввода:** верхняя (`5ч`) и нижняя (`Неделя`) полоски с плавным цветовым градиентом и засечками прошедшего времени окна.
- **Детали по наведению:** точный `%`, таймер и местное время сброса, доля окна и возраст данных; клик обновляет, `Ctrl/Cmd+Клик` открывает `/usage` (Free, Pro, Ultra и `/u/N/`).
- **Живой HUD генерации:** плавное переливание, модель, таймер, счётчик символов и дельта `+Δ%` после завершения (прячется сразу, как начинаете печатать).
- **Фиксация модели и уровня рассуждений:** тихо выставляет вашу модель в новых чатах и после перезагрузки; 4 режима по клику, ПКМ закрепляет текущую модель, отметка `🔒` в родной подсказке Gemini.

#### 5. Прокачка левой панели Gemini
- **Все чаты из кэша в одном списке:** отображает все кэшированные чаты под 30 нативными строками через CSS `order` (родные меню `...` на нативных чатах сохраняются).
- **4 сортировки и плавный скролл у краёв:** *По умолчанию*, *Больше сообщений ↓*, *Меньше сообщений ↑*, *Недавно обновлённые* + отключаемый **Edge-zone glide**.
- **Изменение ширины и чистое верхнее меню:** перетаскивание края (`190–520 px`, 2× клик — сброс), сворачивание верхних ссылок в 2 колонки или 1 строку иконок, фиксированная шапка.
- **Полоски размера по золотому сечению и превью:** цветные / ЧБ / выкл индикаторы длины (не растягиваются на широкой панели), точный счётчик и превью последнего диалога при наведении.

#### 6. Фоновая генерация в нескольких чатах, эргономика и диагностика
- **Несколько закрытых чатов одновременно:** бегущие полоски, свечение, искра `✦` и таймер на каждом работающем чате + точное завершение без ложных срабатываний (`executeGraphqlStream` до `xhr.abort()` + Relay SSR) и по 4 встроенных сигнала **Старт / Готово** на Web Audio API.
- **Комфорт чтения:** **Широкий чат** (код и файлы аккуратно центрированы на `80%`), независимый масштаб 3 зон (`70%–150%`), скрытие дисклеймера, автоподнятие «Ответить сразу» и плавный автоскролл.
- **Темы, языки и 41 автотест:** тёмная/светлая темы, полный RU + EN интерфейс (+ UK/DE/ES/ZH подписи лимитов) и диагностика `Alt+Shift+D` без утечки текстов переписки.

---

### 📦 Установка и клавиши

1. Установите **[Tampermonkey](https://www.tampermonkey.net/)** *(рекомендуется)* или **[Violentmonkey](https://violentmonkey.github.io/)**.
2. Установите последний `.user.js` со страницы **[Releases](https://github.com/asimoneo/Gemini-Power-UI/releases/latest)** *(или с Greasy Fork)*.
3. Обновите **[gemini.google.com](https://gemini.google.com/)**.

| Действие | Клавиши / жест |
| :--- | :--- |
| Скрыть / показать правую миникарту | `Ctrl + Shift + M` / `Cmd + Shift + M` |
| Запустить 41 автотест и скопировать JSON-отчёт | `Alt + Shift + D` |
| Закрепить / закрыть Ридер или остановить индексацию | `Клик` по сообщению / `Esc` |
| Закрепить текущую модель Gemini по умолчанию | `ПКМ` по кнопке лимитов в шапке миникарты |
| Обновить лимиты / открыть `/usage` | `Клик` / `Ctrl + Клик` по краю строки ввода |
| Сбросить ширину панели или масштаб `100%` | `2× клик` по границе / `Клик` по иконке зоны |

**Лицензия:** MIT · **Баг-репорты и предложения:** [GitHub Issues](https://github.com/asimoneo/Gemini-Power-UI/issues) · [Telegram @asimo](https://t.me/asimo)
