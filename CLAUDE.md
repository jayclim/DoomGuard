# CLAUDE.md — DoomGuard Technical Specification

> **Purpose of this document**: This is the single source of truth for
> the DoomGuard app. It contains the project context, architecture
> rules, current file inventory, and conventions.

---

## 1. PROJECT OVERVIEW

DoomGuard is a React Native (Expo) Android app that gates Instagram
access behind daily Bible reading. It works in two complementary ways:

1. **In-app gate with two WebView modes**:
   - **DM-only mode** (before reading): The Instagram tab is always
     available but locked to `/direct/` — the user can send and receive
     messages but cannot browse Feed, Reels, or Explore.
   - **Full mode** (after reading): The full Instagram WebView unlocks
     with Reels and Explore surgically removed.

2. **App blocker**: A native foreground service monitors which app is
   in the foreground via Android's `UsageStatsManager`. If the user
   opens the real Instagram app before completing today's reading,
   DoomGuard automatically pulls itself to the foreground. The user
   keeps real Instagram installed (for push notifications) but all
   browsing is routed through DoomGuard's controlled WebView.

The app has a bottom tab navigator with four tabs: Today (hub screen
with progress, streak, verse of the day, and quick actions), Bible
(browse any book/chapter), Instagram (DMs always, full after reading),
and Settings.

An optional AI study-notes feature (powered by Anthropic, OpenAI, or
Gemini — user's choice) lets the user tap "Study Notes" on any chapter
for contextual commentary, or long-press any verse for a plain-language
explanation. The user enters their own API key in Settings. If no key
is configured for the active provider, the feature is invisible.

---

## 2. TECHNICAL STACK

| Layer          | Technology                                          |
| -------------- | --------------------------------------------------- |
| Framework      | React Native via Expo (managed workflow)             |
| Language       | TypeScript (strict mode)                             |
| Navigation     | `@react-navigation/native` + `native-stack` + `bottom-tabs` |
| Bible text     | `wldeh/bible-api` CDN (public domain) + `bolls.life` API (NIV, ESV, NKJV) |
| AI commentary  | Anthropic / OpenAI / Gemini (multi-provider, user-selectable) |
| Local state    | `@react-native-async-storage/async-storage`          |
| Instagram gate | `react-native-webview` with JS injection + `patch-package` (strips `X-Requested-With` header) |
| App blocker    | Custom Expo Module: `UsageStatsManager` + foreground service |
| Date picker    | `@react-native-community/datetimepicker`             |
| Fonts          | `@expo-google-fonts/noto-serif` (Regular, Bold, Bold Italic) |
| Target         | Android only (for now)                               |

---

## 3. ARCHITECTURE RULES — DO NOT VIOLATE

1. **The UI layer (screens, components, hooks) must NEVER import a
   concrete service class.** It imports only from `src/domain/` (the
   interfaces) and `src/services/factory.ts` (the factory functions).
   Exceptions: `App.tsx` bootstrap, `ReadingScreen.tsx`,
   `DoomGuardScreen.tsx`, `WelcomeScreen.tsx`, and `SettingsScreen.tsx`
   cast to `LocalReadingRepository` for plan management methods
   (`getStartDate()`, `startPlan()`, `getPlanConfig()`, etc.).

2. **Factory functions are singletons.** All hooks and screens must
   share the same service instance for a given session. Call
   `getReadingService()`, `getScriptureProvider()`, or
   `getCommentaryService()` — do not instantiate services with `new`.

3. **Scripture text: bundled + cached.** NIV, ESV, and NKJV are bundled
   as local JSON files (`src/data/bibles/{niv,esv,nkjv}.json`) for
   instant offline reading. Other translations are fetched on-demand
   from wldeh CDN and cached in AsyncStorage + an in-memory cache.
   An opt-in background prefetcher (`ScripturePrefetcher`) can download
   all chapters for NIV/ESV/NKJV from bolls.life to update cached data.

4. **AI commentary is always optional.** If `isAvailable()` returns
   false, all AI-related UI (Study Notes button, long-press explain,
   CommentaryPanel) must be completely invisible — not disabled, not
   greyed out, but gone.

5. **Dark theme only.** The app uses a warm, muted dark palette. The
   background is `#121010`. Accent color is `#C4A97D` (warm gold).
   Do not introduce light theme or system-theme switching.
   (Instagram WebView has its own theme setting — dark/light/system —
   separate from the app theme.)

6. **Module-level listener pattern** for shared global state hooks
   (`useFontSize`, `useInfiniteScroll`, `useReadingMode`, `useAppBlocker`).
   These use module-level variables + `Set<Listener>` for cross-component
   sync, with AsyncStorage persistence.

7. **Native module access via lazy require.** The `usage-monitor` Expo
   Module is Android-only. All JS code that touches it must use a
   try/catch lazy `require()` guarded by `Platform.OS === "android"`,
   so the app still runs on other platforms or when the module is
   unavailable.

---

## 4. COLOR PALETTE — USE THESE EXACT VALUES

```
Background:        #121010
Surface:           #151210
Card:              #1C1814
Border:            #2D2620
Muted border:      #4A3F34

Gold accent:       #C4A97D
Text primary:      #E8E0D4
Text secondary:    #D4C8B8
Text muted:        #8B7D6B
Verse numbers:     #8B7D6B

Success/green:     #6B8F63
Success bg:        #1A2418
Success border:    #4A6741

Error:             #CF6679
Error bg:          #2A1A1A
Error border:      #5C2A2A
```

---

## 5. NAVIGATION STRUCTURE

```
Root Stack (native-stack)
  ├── Welcome          — onboarding (shown once before plan starts)
  ├── Home             — legacy Instagram-only (after celebration)
  ├── DoomGuard        — bottom tab navigator
  │   ├── Today        — hub: progress, streak, VOTD, quick actions
  │   ├── Bible        — BibleBrowserScreen (book/chapter browser)
  │   ├── Instagram    — locked state or Instagram WebView
  │   └── Settings     — API keys, version, font size, reading mode, etc.
  └── Reading          — pushed on top, full screen (plan or free read)
```

**Unified tab bar**: A custom `tabBar` component renders the same bar
everywhere. When the Instagram tab is focused and unlocked, the 4 icons
swap to Instagram navigation (Home, DoomGuard, Messages, Profile) which
communicate with the WebView via `igNavBridge.ts`. No double-navbar.

---

## 6. FILE INVENTORY

All paths are relative to the project root.

### Domain layer
- `src/domain/models.ts` — ChapterRef, DayEntry, ReadingPlan, Verse, Chapter, Commentary, ChatMessage, ChatContext, ReadingMode, PlanConfig, DailyReadingType
- `src/domain/IBibleReadingService.ts` — the gate interface
- `src/domain/IScriptureProvider.ts` — fetch Bible text
- `src/domain/ICommentaryService.ts` — AI commentary
- `src/domain/IChatService.ts` — conversational AI chat (streaming + non-streaming)

### Data
- `src/data/reading-plan.ts` — dynamic plan generator with verse-count balancing, dual-plan support (active + original), exports `generatePlan()`, `getActivePlan()`, `getOriginalPlan()`, `computeOriginalProgress()`, `findOriginalPlanDay()`, `calculatePlanDay()`, `BOOKS`, `TOTAL_CHAPTERS`, `findChapterIndex()`, `getChaptersFromIndex()`
- `src/data/book-slugs.ts` — `BOOK_SLUG_TO_ID` mapping for bolls.life API
- `src/data/red-letter.ts` — red-letter verse data for Jesus's words

### Storage
- `src/storage/keys.ts` — all AsyncStorage keys (including `PLAN_CONFIG`, `EXTRA_READING`, `CHAT_MESSAGES`, `AI_ENABLED`) + `AIProviderType`
- `src/storage/preload.ts` — synchronous-access cache for hot AsyncStorage keys, preloaded once at boot

### Services
- `src/services/factory.ts` — singleton factory for all services (default NIV); also constructs chat service
- `src/services/local/LocalReadingRepository.ts` — AsyncStorage completion tracking, dual-plan management (active + original), read-ahead via `recordExtraReading()`
- `src/services/local/StreakTracker.ts` — consecutive-day streak tracking
- `src/services/scripture/BibleAPIClient.ts` — dual-source fetcher (wldeh CDN + bolls.life API), cache v7, in-memory cache, exports `_clearMemoryCacheForTests` test seam
- `src/services/scripture/ScripturePrefetcher.ts` — background prefetcher: downloads all NIV/ESV/NKJV chapters, resumable, progress tracking
- `src/services/commentary/AICommentaryService.ts` — multi-provider AI (Anthropic/OpenAI/Gemini)
- `src/services/commentary/ClaudeCommentaryService.ts` — legacy (kept for reference)
- `src/services/chat/AIChatService.ts` — multi-provider streaming Bible chat (SSE); reads keys/model/active provider from `AICommentaryService` so credentials live in one place

### Native Modules
- `modules/usage-monitor/expo-module.config.json` — Expo Module config (Android only)
- `modules/usage-monitor/src/index.ts` — TypeScript bindings for UsageMonitor native module
- `modules/usage-monitor/android/build.gradle.kts` — Android build config
- `modules/usage-monitor/android/src/main/AndroidManifest.xml` — permissions + foreground service + boot receiver declarations
- `modules/usage-monitor/android/src/main/java/expo/modules/usagemonitor/UsageMonitorModule.kt` — Expo Module (JS bridge: permissions, start/stop, reading state sync, blocked-packages management, installed-apps query, day-reset hour, pending nav target)
- `modules/usage-monitor/android/src/main/java/expo/modules/usagemonitor/AppMonitorService.kt` — foreground service: polls UsageStatsManager via `UsageEvents`, draws full-screen `SYSTEM_ALERT_WINDOW` overlay with rotating scripture quote when a blocked app is detected, supports portrait/landscape layouts, persists `KEY_BLOCKER_ENABLED` flag for boot restart
- `modules/usage-monitor/android/src/main/java/expo/modules/usagemonitor/BootCompletedReceiver.kt` — `BOOT_COMPLETED` broadcast receiver: restarts `AppMonitorService` after device reboot if the user previously enabled the blocker (`KEY_BLOCKER_ENABLED`)

### Hooks
- `src/hooks/useAppBlocker.ts` — app blocker feature hook (module-level listener, permission check, service control)
- `src/hooks/useBibleReading.ts` — gate hook: isComplete, plan, markComplete (syncs to native monitor)
- `src/hooks/useScripture.ts` — fetches chapter text (stable deps via refsKey)
- `src/hooks/useCommentary.ts` — fetches AI commentary
- `src/hooks/useChat.ts` — chat state + persistence; throttled streaming UI updates via module-level listener
- `src/hooks/useAIEnabled.ts` — global on/off toggle for all AI features (chat, commentary); module-level listener
- `src/hooks/useStreak.ts` — streak data
- `src/hooks/useFontSize.ts` — font size preference (module-level listener)
- `src/hooks/useInfiniteScroll.ts` — infinite scroll toggle (default: enabled)
- `src/hooks/useReadingMode.ts` — reading mode (on-track/catching-up/just-read)
- `src/hooks/usePlanData.ts` — plan + completion combined data
- `src/hooks/usePrefetch.ts` — scripture prefetch progress and controls

### Navigation
- `src/navigation/AppNavigator.tsx` — root stack + bottom tabs + unified custom tab bar
- `src/navigation/igNavBridge.ts` — module-level bridge for Instagram WebView ↔ tab bar

### Screens
- `src/screens/WelcomeScreen.tsx` — multi-step onboarding (mode selection → mode config → begin). Also used when switching reading mode from Settings (skips intro)
- `src/screens/HomeScreen.tsx` — legacy Instagram-only (used after celebration)
- `src/screens/DoomGuardScreen.tsx` — Today hub: progress bar, streak, VOTD (with translation), quick read, missed days
- `src/screens/BibleBrowserScreen.tsx` — book/chapter browser for free reading
- `src/screens/InstagramTabScreen.tsx` — Instagram WebView (dm-only or full mode based on reading completion)
- `src/screens/ReadingScreen.tsx` — Bible reader (plan mode + free read, infinite scroll, chapter arrows)
- `src/screens/CelebrationScreen.tsx` — post-completion celebration
- `src/screens/PlanViewerScreen.tsx` — plan browser with toggle between Original Plan and Catch-Up Plan views (catch-up mode only)
- `src/screens/SettingsScreen.tsx` — app blocker, multi-provider AI, version picker, font size, reading mode, IG theme, infinite scroll
- `src/screens/VerseOfDayScreen.tsx` — standalone VOTD screen (unused, VOTD is now in DoomGuardScreen)

### Components
- `src/components/InstagramWebView.tsx` — WebView with JS injection, no bottom nav (handled by unified tab bar)
- `src/components/VerseList.tsx` — inline paragraph verses, superscript numbers, section headings, red-letter, Noto Serif font
- `src/components/CommentaryPanel.tsx` — slide-up AI notes drawer
- `src/components/ChapterNav.tsx` — horizontal chapter tab bar
- `src/components/ProgressBar.tsx` — reusable gold progress bar
- `src/components/ChatButton.tsx` — top-right chat bubble; only renders when AI is enabled and an API key is configured
- `src/components/ChatOverlay.tsx` — full-screen chat sheet: streaming responses, clickable `[[Book Chapter:Verse]]` citations that navigate to Reading, inline markdown rendering, context badges
- `src/components/SkeletonChapter.tsx` — pulsing skeleton placeholder mimicking VerseList layout; shared animation value so all skeletons pulse in sync

### Utils
- `src/utils/citationParser.ts` — parses `[[Book Chapter:Verse]]` (and aliases like `Matt`, `Ps`, `1 Cor`) from chat responses; validates against `BOOKS` so only real refs become clickable

### WebView
- `src/webview/instagram-inject.ts` — JS injection: hides IG nav, blocks Reels, dismisses "Use the app" banners, dark mode via colorScheme CSS property + meta tag

### Patches
- `patches/react-native-webview+13.16.0.patch` — strips `X-Requested-With` header from WebView requests so Instagram doesn't block the embedded browser (applied via `patch-package` postinstall)

### Entry
- `App.tsx` — bootstrap: font loading, plan state, initial route logic, NavigationContainer

---

## 7. KEY IMPLEMENTATION DETAILS

### AI Chat (AIChatService.ts + ChatOverlay.tsx + useChat.ts)
- **Provider parity with commentary**: chat reads `getCommentaryService()` for the active provider, API key, and model. No duplicate key storage. `isAvailable()` returns the same value as the commentary service.
- **Streaming**: all three providers (Anthropic, OpenAI, Gemini) use SSE via `fetch` + `ReadableStream` (`reactNative: { textStreaming: true }`). A shared `streamSSE` helper handles incremental line buffering and per-provider chunk parsers.
- **Throttled UI updates**: `useChat` notifies subscribers at most every 80ms during streaming via `throttledNotify()` so React renders stay smooth.
- **Persistence**: messages persist in AsyncStorage (`STORAGE_KEYS.CHAT_MESSAGES`). History is capped at the last `MAX_HISTORY = 20` messages when calling the API.
- **Citations**: model is prompted to wrap verse references as `[[Book Chapter:Verse]]`. `citationParser.ts` validates each citation against `BOOKS` and renders matches as gold tap-to-navigate links into the Reading screen (free-read mode).
- **Context awareness**: when the overlay is opened from a chapter, the current `bookDisplay`/`chapter`/`verseText` is appended to the system prompt and stamped on the user message as a small badge.
- **Global gate**: `useAIEnabled` (`STORAGE_KEYS.AI_ENABLED`) hides all AI UI when off. The chat button additionally checks `getChatService().isAvailable()`.

### Bible API (BibleAPIClient.ts)
- **Two sources**: wldeh CDN for public-domain translations (en-kjv, en-bsb, en-web, en-asv, en-bbe, en-ylt), bolls.life API for NIV/ESV/NKJV
- **Cache version**: 7 (bump to invalidate stale data)
- **Two-tier cache**: In-memory `Map` (instant, session-scoped) + AsyncStorage (persistent across restarts)
- **Heading detection**: Explicit `<h2-5>` and `<b>` HTML tags always accepted. `<br/>` heuristic uses two-level check: (1) chapter-level — if > 65% of verses have `<br/>`, it's a poetry chapter and `<br/>` headings are skipped; (2) verse-level — `looksLikeHeading()` filters out poetry line breaks (commas, conjunctions, long sentences).
- **Default version**: NIV
- **Background prefetch**: `ScripturePrefetcher` is opt-in — user must tap "Start Download" in Settings. Downloads all 1,189 chapters for NIV, ESV, and NKJV from bolls.life. Rate-limited (150ms between fetches), resumable (progress persisted in AsyncStorage), shows progress in Settings. NIV/ESV/NKJV are also bundled as local JSON so the app works offline without prefetching.

### Fonts (VerseList.tsx)
- `NotoSerif_400Regular` — body text
- `NotoSerif_700Bold` — (available but not currently used standalone)
- `NotoSerif_700Bold_Italic` — section headings
- **Android**: font weight/style baked into family name. Do NOT combine `fontFamily: "NotoSerif_700Bold"` with `fontWeight: "700"`.
- **iOS**: Uses "Georgia" with explicit weight/style inline.

### Onboarding (WelcomeScreen.tsx)
- **Multi-step flow**: Intro → Mode selection → Mode-specific config → Begin.
- **On Track mode**: Choose duration (6mo, 1yr, 2yr, custom days). Generates
  `generatePlan(days, 0)` — whole Bible spread over chosen days.
- **Catching Up mode**: Pick last chapter read (book/chapter grid, or "Haven't
  read any"). Pick start date (optional, defaults to today) and end date via
  native `DateTimePicker` (`@react-native-community/datetimepicker`). "By Dec
  31st" button auto-fills end date. Shows computed days + chapters/day.
  `totalDays = startDate→endDate (inclusive)`, `catchUpDays = today→endDate`.
- **Just Read mode**: Verse of the Day or Chapter of the Day.
- When switching mode from Settings, navigates to Welcome with
  `switchMode=true` (skips intro step).

### Dual-Plan Architecture (Catch-Up Mode)
- **Two plans** managed by `reading-plan.ts` module-level variables:
  - `originalPlan`: Standard 365-day whole-Bible plan (`generatePlan(365, 0)`).
    Used for progress tracking — maps chapter indices to original plan days.
  - `activePlan`: The expedited catch-up plan (`generatePlan(catchUpDays,
    startChapterIndex)`). Used for daily reading assignments.
- **Progress bar** (DoomGuardScreen): `completedDays / totalDays` where
  `completedDays = computeOriginalProgress(chaptersRead)` and `totalDays` is
  from `PlanConfig.totalDays` (original plan total, e.g. 365). Progress
  increases as the user completes catch-up reading.
- **Day X of Y header** (DoomGuardScreen): Shows catch-up plan position, e.g.
  "Day 1 of 277" where 277 = `PlanConfig.catchUpDays`.
- **Today's reading**: From the catch-up plan at the current catch-up day index.
- **PlanConfig** fields: `mode`, `totalDays` (original), `startChapterIndex`,
  `catchUpDays` (expedited plan length), `dailyType` (just-read only),
  `originalTotalDays`.
- **Read-ahead**: `recordExtraReading()` advances `startChapterIndex` and
  regenerates the catch-up plan with fewer remaining chapters. Original plan
  stays fixed. `computeOriginalProgress` with updated chapter count gives
  higher completion.
- **Plan Viewer**: Toggle between "Original Plan" (365-day) and "Catch-Up Plan"
  views. Both show all days with completion checkmarks and highlight current day.

### ReadingScreen modes
- **Plan mode** (`dayNumber > 0`): shows day header, chapter tabs/arrows, Mark Complete button. Infinite scroll loads all chapters connected.
- **Free read** (`dayNumber === -1`): bottom nav bar with ← Book Ch → arrows. Infinite scroll loads entire book, scrolls to initial chapter. Arrows scroll between chapters within book; at boundaries navigate to prev/next book.
- Day label format: `"Day N: Chapter List"` (colon separator)

### Instagram WebView
- **X-Requested-With header patch**: Android WebView sends `X-Requested-With: <package>` on
  every request, which Instagram uses to fingerprint and block embedded WebViews. Fixed via
  `patch-package` on `react-native-webview`:
  - `RNCWebViewManagerImpl.kt`: `WebSettingsCompat.setRequestedWithHeaderOriginAllowList(settings, emptySet())` (AndroidX WebKit API, for supported devices).
  - `RNCWebViewClient.java`: `shouldInterceptRequest` override strips the header from all
    sub-resource GET requests via `HttpURLConnection` proxy. Main frame requests are skipped
    (the WebView handles those natively to preserve TLS session/cookie state).
  - Patch file: `patches/react-native-webview+13.16.0.patch`. Applied via `postinstall` script.
- **Two modes** controlled by `mode` prop on `InstagramWebView`:
  - `"dm-only"`: Always starts at `instagram.com/` (direct `/direct/inbox/` URL returns
    "page not available" in dev builds). A 500ms `setInterval` detects when the feed has
    loaded (title is not the error page, not on login), then does a one-time client-side
    JS redirect to `/direct/inbox/`. The inbox "Back" button (SVG with `aria-label="Back"`)
    is hidden via tagging + CSS to prevent navigating back to the feed.
  - `"full"`: Loads `instagram.com/`. Reels blocked; Feed, DMs, Profile all accessible.
- `InstagramTabScreen` always renders the WebView — passes `mode="dm-only"` when reading incomplete, `mode="full"` when complete. No locked screen.
- **"Use the app" banner dismissal**: `dismissAppBanners()` in `instagram-inject.ts` clicks
  "Not Now" buttons, hides fixed/absolute overlays containing "Use the app" text, and removes
  banner elements via CSS selectors. Runs every 500ms + on MutationObserver.
- Unified tab bar: same bar height everywhere. When Instagram is focused+unlocked (full mode only), icons swap to IG nav (Home, DoomGuard, Messages, Profile) via `igNavBridge.ts`.
- WebView theme: `document.documentElement.style.colorScheme` + meta tag for `prefers-color-scheme` override.
- Instagram's own bottom nav is hidden via JS injection in both modes. `hideInstagramNav()`
  re-enforces hiding on every cycle (Instagram SPA can recreate nav elements).

### App Blocker (UsageMonitor module)
- **Approach**: Foreground service polls `UsageStatsManager.queryEvents()` every 1s, tracking the most recent `MOVE_TO_FOREGROUND` event in a 60s window to identify the current foreground app.
- **Gate logic**: If a blocked app (configurable, default: `com.instagram.android`) is in foreground AND today's reading is NOT complete → draw a full-screen `SYSTEM_ALERT_WINDOW` overlay with a rotating scripture quote and a "Open DoomGuard" button. Instagram-specific copy ("Open DoomGuard Messages") routes to the in-app WebView in DM mode.
- **Reading state sync**: `useBibleReading` calls `UsageMonitor.setReadingComplete()` whenever completion state changes. The native service reads from SharedPreferences (`doomguard_monitor` prefs, key `reading_complete_date` = ISO date string).
- **Permissions required**: `PACKAGE_USAGE_STATS` (user must grant in Android Settings > Usage Access), `SYSTEM_ALERT_WINDOW` (Display over other apps), `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_SPECIAL_USE`, `POST_NOTIFICATIONS`, `QUERY_ALL_PACKAGES`, `RECEIVE_BOOT_COMPLETED`.
- **Foreground notification**: Low-importance persistent notification ("DoomGuard active — Protecting you from distractions") on channel `doomguard_monitor`.
- **Service lifecycle**: Started/stopped via `UsageMonitor.startMonitoring()`/`stopMonitoring()`. Uses `START_STICKY` to survive process death. `useAppBlocker` hook auto-restarts service on app launch if enabled. `BootCompletedReceiver` restarts the service on device reboot when `KEY_BLOCKER_ENABLED` is true.
- **Day reset hour**: `setResetHour(0–6)` controls when "today" rolls over (default 3 AM) so late-night reading still counts for the prior day.
- **Cooldown**: The service uses a 5s `RECENT_THRESHOLD_MS` window to detect the foreground app, avoiding re-triggering while DoomGuard is already in front.

### Verse of the Day
- Fetched from `beta.ourmanna.com/api/v1/get?format=json&order=daily`
- Shows translation (e.g., "NIV") from API response `verse.details.version`
- Displayed on DoomGuardScreen (Today tab)

---

## 8. CONVENTIONS

- Functional components only. No class components.
- All async work through the service layer via hooks.
- `useCallback` for all event handlers passed as props.
- `StyleSheet.create()` for all styles (dynamic values inline only).
- No `console.log` in production code except in catch blocks.
- Commit messages: imperative mood, < 72 characters.

---

## 9. KNOWN LIMITATIONS (v1)

1. **Reading progress persistence**: If the user closes mid-reading,
   the `readChapters` set in ReadingScreen is lost (local state only).
2. **ReadingScreen imports concrete class**: `LocalReadingRepository`
   is imported for `getStartDate()` — ideally should be on the interface.
   Also imported by `DoomGuardScreen`, `WelcomeScreen`, and `SettingsScreen`
   for plan management.
3. **VerseOfDayScreen unused**: VOTD is now embedded in DoomGuardScreen.
   The standalone screen file can be removed.
4. **App blocker requires manual permission grant**: User must navigate
   to Android Settings > Usage Access and toggle the permission. There is
   no way to grant it programmatically.
5. **App blocker cannot truly hide Instagram**: The real Instagram app
   remains in the launcher. The blocker intercepts it when opened but
   the user must choose not to disable the blocker. This is an
   accountability tool, not a hard lock.
6. **Foreground service battery impact**: Polling every 2s is lightweight
   but adds a persistent notification. Future optimization: use
   `UsageEvents` API for event-driven detection instead of polling.
