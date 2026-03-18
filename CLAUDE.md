# CLAUDE.md — DoomGuard Technical Specification

> **Purpose of this document**: This is the single source of truth for
> finishing the DoomGuard app. It contains the project context, the
> architecture rules you must follow, every known bug, every missing
> feature, and the exact task list to get from the current state to a
> shippable Android APK. Execute the tasks in order.

---

## 1. PROJECT OVERVIEW

DoomGuard is a React Native (Expo) Android app that gates Instagram
access behind daily Bible reading. The user reads their assigned
chapters inside the app. Once they scroll through all of today's
chapters and tap "Mark Complete", a curated Instagram WebView unlocks
with Reels and Explore surgically removed.

An optional AI study-notes feature (powered by the Anthropic Messages
API) lets the user tap "Study Notes" on any chapter for contextual
commentary, or long-press any verse for a plain-language explanation.
This feature requires the user to enter their own Anthropic API key in
Settings. If no key is configured, the feature is invisible — the app
still works as a reader + Instagram gate.

---

## 2. TECHNICAL STACK

| Layer          | Technology                                          |
| -------------- | --------------------------------------------------- |
| Framework      | React Native via Expo (managed workflow)             |
| Language       | TypeScript (strict mode)                             |
| Navigation     | `@react-navigation/native` + `@react-navigation/native-stack` |
| Bible text     | `wldeh/bible-api` — free CDN, no auth                |
| AI commentary  | Anthropic Messages API (claude-sonnet-4-20250514)    |
| Local state    | `@react-native-async-storage/async-storage`          |
| Instagram gate | `react-native-webview` with JS injection             |
| Target         | Android only (for now)                               |

---

## 3. ARCHITECTURE RULES — DO NOT VIOLATE

These rules are the entire point of the codebase. Breaking them
defeats the purpose of the repository pattern. Treat violations as
P0 bugs.

1. **The UI layer (screens, components, hooks) must NEVER import a
   concrete service class.** It imports only from `src/domain/` (the
   interfaces) and `src/services/factory.ts` (the factory functions).
   The one exception is `App.tsx`, which calls `hasPlanStarted()` and
   `startPlan()` on the `LocalReadingRepository` — this is acceptable
   at the bootstrap layer but nowhere else.

2. **The `IBibleReadingService` interface must not be modified.** It is
   the contract between the UI and the data layer. The UI gates on
   `isReadingCompleteToday()` and nothing else.

3. **Factory functions are singletons.** All hooks and screens must
   share the same service instance for a given session. Call
   `getReadingService()`, `getScriptureProvider()`, or
   `getCommentaryService()` — do not instantiate services with `new`.

4. **Scripture text is fetched, never bundled.** The app fetches
   chapters on-demand from the CDN and caches them in AsyncStorage.
   Do not embed any Bible text in the app bundle.

5. **AI commentary is always optional.** If `isAvailable()` returns
   false, all AI-related UI (Study Notes button, long-press explain,
   CommentaryPanel) must be completely invisible — not disabled, not
   greyed out, but gone.

6. **Dark theme only.** The app uses a warm, muted dark palette. The
   background is `#121010`. Accent color is `#C4A97D` (warm gold).
   Do not introduce light theme or system-theme switching.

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

## 5. EXISTING FILE INVENTORY

All paths are relative to the project root. Every file listed below
already exists and is substantially complete.

### Domain layer (do not modify unless noted)
- `src/domain/models.ts` — ChapterRef, DayEntry, ReadingPlan, Verse, Chapter, Commentary, ServiceCredentials, ServiceStatus
- `src/domain/IBibleReadingService.ts` — the gate interface
- `src/domain/IScriptureProvider.ts` — fetch Bible text
- `src/domain/ICommentaryService.ts` — AI commentary

### Data
- `src/data/reading-plan.ts` — generates 365-day plan from book metadata, exports `READING_PLAN`, `getDayEntry()`, `calculatePlanDay()`

### Services
- `src/services/factory.ts` — singleton factory for all 3 services
- `src/services/local/LocalReadingRepository.ts` — AsyncStorage completion tracking
- `src/services/scripture/BibleAPIClient.ts` — wldeh/bible-api CDN fetcher
- `src/services/commentary/ClaudeCommentaryService.ts` — Anthropic API caller

### Hooks
- `src/hooks/useBibleReading.ts` — gate hook: isComplete, plan, markComplete
- `src/hooks/useScripture.ts` — fetches chapter text (**HAS A BUG — see Task 3**)
- `src/hooks/useCommentary.ts` — fetches AI commentary

### Screens
- `src/screens/HomeScreen.tsx` — gate logic: ReadingScreen or InstagramWebView
- `src/screens/ReadingScreen.tsx` — Bible reader with scroll tracking
- `src/screens/SettingsScreen.tsx` — API key, version picker, reset

### Components
- `src/components/InstagramWebView.tsx` — WebView with injection
- `src/components/VerseList.tsx` — renders verses, supports long-press
- `src/components/CommentaryPanel.tsx` — slide-up AI notes drawer
- `src/components/ChapterNav.tsx` — horizontal chapter tab bar

### WebView
- `src/webview/instagram-inject.ts` — JS injection string

### Entry
- `App.tsx` — bootstrap, simple state-based screen switcher (**needs replacement — see Task 2**)

---

## 6. KNOWN BUGS — FIX THESE FIRST

### BUG 1: useScripture infinite re-render loop
**File**: `src/hooks/useScripture.ts`
**Problem**: The `refs` parameter is an array of objects. Arrays create
a new reference on every render, so the `useCallback` dependency on
`refs` causes `load` to be recreated every render, which triggers the
`useEffect`, which causes a re-render, which creates a new `refs`
reference... infinite loop.
**Fix**: Serialize `refs` into a stable string key for the dependency
array. Example:
```typescript
const refsKey = JSON.stringify(refs.map(r => `${r.book}:${r.chapter}`));

const load = useCallback(async () => {
  // ... existing logic
}, [refsKey, provider]);  // <-- use refsKey instead of refs

useEffect(() => {
  load();
}, [load]);
```
BUT: `load` still closes over `refs` so it needs access to the actual
array. The simplest fix is to use a ref:
```typescript
const refsRef = useRef(refs);
refsRef.current = refs;
const refsKey = JSON.stringify(refs.map(r => `${r.book}:${r.chapter}`));

const load = useCallback(async () => {
  const currentRefs = refsRef.current;
  if (currentRefs.length === 0) { ... }
  // use currentRefs throughout
}, [refsKey, provider]);
```

### BUG 2: No way to reach Settings screen
**File**: `App.tsx`, `src/screens/HomeScreen.tsx`, `src/screens/ReadingScreen.tsx`
**Problem**: `App.tsx` has a `screen` state with "home" | "settings",
but there is no UI element anywhere that calls `setScreen("settings")`.
The `HomeScreen` and `ReadingScreen` components have no props or
callbacks for navigating to settings. The Settings screen is
unreachable.
**Fix**: This gets resolved in Task 2 (react-navigation), which
replaces the state-based switcher entirely.

### BUG 3: API key storage constant duplicated
**File**: `App.tsx` line 20, `src/screens/SettingsScreen.tsx` line 13
**Problem**: Both files define `const API_KEY_STORAGE = "@doomguard/anthropicApiKey"` independently. If one changes, the other won't.
**Fix**: Move this constant to `src/storage/keys.ts` (a new file) and
import it in both places.

### BUG 4: SettingsScreen imports concrete class
**File**: `src/screens/SettingsScreen.tsx` line 11
**Problem**: `import { LocalReadingRepository } from "../services/local/LocalReadingRepository"` — this violates Architecture Rule 1.
The screen casts `getReadingService() as LocalReadingRepository` to
call `resetProgress()`.
**Fix**: Add `resetProgress(): Promise<void>` to the
`IBibleReadingService` interface. Then the SettingsScreen can call
`getReadingService().resetProgress()` without importing any concrete
class. Update `LocalReadingRepository` to fulfill the new method (it
already has it — just add it to the interface).

### BUG 5: BibleAPIClient book slugs may not match wldeh API
**File**: `src/services/scripture/BibleAPIClient.ts`, `src/data/reading-plan.ts`
**Problem**: The reading plan uses slugs like `"1-samuel"`,
`"song-of-solomon"`. The wldeh/bible-api CDN may use different slugs.
**Fix**: After scaffolding the project (Task 1), test-fetch a few
chapters using curl to verify the exact slugs. If they differ, create
a mapping table in `src/data/book-slugs.ts` and use it in both the
reading plan generator and the BibleAPIClient. Known risk areas:
numbered books (`1-samuel` vs `1samuel` vs `1_samuel`), Song of
Solomon (`song-of-solomon` vs `songs` vs `song_of_songs`), and
Psalms (`psalms` vs `psalm`).

Run this test:
```bash
curl -s "https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles/en-kjv/books/genesis/chapters/1.json" | head -c 200
curl -s "https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles/en-kjv/books/1-samuel/chapters/1.json" | head -c 200
curl -s "https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles/en-kjv/books/song-of-solomon/chapters/1.json" | head -c 200
curl -s "https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles/en-kjv/books/psalms/chapters/1.json" | head -c 200
```
If any return 404, fetch the books listing:
```bash
curl -s "https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles/en-kjv/books/" | python3 -m json.tool | head -80
```
Then update the `key` fields in `BOOKS` array in `reading-plan.ts`
to match.

---

## 7. TASK LIST — EXECUTE IN ORDER

### TASK 1: Scaffold the Expo project

```bash
npx create-expo-app DoomGuard --template blank-typescript
cd DoomGuard
```

Copy all files from the provided `src/` directory into `DoomGuard/src/`.
Copy `App.tsx` into `DoomGuard/App.tsx` (overwriting the generated one).

Install dependencies:
```bash
npx expo install react-native-webview
npx expo install @react-native-async-storage/async-storage
npx expo install react-native-screens react-native-safe-area-context
npm install @react-navigation/native @react-navigation/native-stack
```

Update `tsconfig.json` to enable strict mode:
```json
{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true
  }
}
```

Update `app.json`:
```json
{
  "expo": {
    "name": "DoomGuard",
    "slug": "doomguard",
    "version": "1.0.0",
    "orientation": "portrait",
    "icon": "./assets/icon.png",
    "scheme": "doomguard",
    "userInterfaceStyle": "dark",
    "platforms": ["android"],
    "android": {
      "adaptiveIcon": {
        "foregroundImage": "./assets/adaptive-icon.png",
        "backgroundColor": "#121010"
      },
      "package": "com.doomguard.app"
    },
    "plugins": []
  }
}
```

Verify it compiles:
```bash
npx expo start
# or
npx tsc --noEmit
```

### TASK 2: Add react-navigation and fix screen routing

**Goal**: Replace the state-based screen switcher in `App.tsx` with a
proper navigation stack. Add a Settings gear icon to the
ReadingScreen and to the Instagram WebView header.

**2a.** Create `src/navigation/AppNavigator.tsx`:
```
Stack with 3 screens:
  - "Home" → HomeScreen (no header, it's the gate)
  - "Reading" → ReadingScreen (header with title + gear icon)
  - "Settings" → SettingsScreen (header with back arrow)
```
But wait — the HomeScreen currently renders either ReadingScreen or
InstagramWebView inline. That's fine. Keep HomeScreen as the root
and just add a way to get to Settings.

**Approach**: Add an `onOpenSettings` callback prop to HomeScreen. In
HomeScreen, pass it down to ReadingScreen and show it as a gear icon
in the Instagram WebView overlay. In App.tsx (now the navigator),
use `navigation.navigate("Settings")` when the callback fires.

Actually, the cleanest approach:
1. `App.tsx` becomes a `NavigationContainer` with a native stack.
2. Screens: `Home` (HomeScreen), `Settings` (SettingsScreen).
3. HomeScreen gets a floating gear icon (top-right) that navigates
   to Settings. This icon appears in both the reading state AND the
   Instagram state.
4. Remove the `onBack` prop from SettingsScreen — navigation handles
   the back button.

**2b.** Rewrite `App.tsx`:
- Wrap in `NavigationContainer`
- Define the stack with `Home` and `Settings`
- Move bootstrap logic (API key restoration, plan auto-start) into
  a `useEffect` inside App, before rendering the navigator
- Pass `navigation` to HomeScreen via the stack

**2c.** Update `HomeScreen.tsx`:
- Accept `navigation` prop (from react-navigation)
- Add a floating gear icon (absolute positioned, top-right) that
  calls `navigation.navigate("Settings")`
- The gear icon must appear on top of BOTH ReadingScreen and
  InstagramWebView

**2d.** Update `SettingsScreen.tsx`:
- Remove the `onBack` prop and the manual back button
- Remove the `import { LocalReadingRepository }` (Bug 4 fix)
- Use `navigation.goBack()` if needed, but the stack gives a free
  back button

### TASK 3: Fix all known bugs

Fix bugs 1–5 as described in Section 6 above.

Create `src/storage/keys.ts`:
```typescript
export const STORAGE_KEYS = {
  COMPLETED_DAYS: "@doomguard/completedDays",
  START_DATE: "@doomguard/planStartDate",
  ANTHROPIC_API_KEY: "@doomguard/anthropicApiKey",
  SCRIPTURE_CACHE_PREFIX: "@scripture/",
  COMMENTARY_CACHE_PREFIX: "@commentary/",
} as const;
```
Update all files that hardcode these strings to import from here:
`App.tsx`, `SettingsScreen.tsx`, `LocalReadingRepository.ts`,
`BibleAPIClient.ts`, `ClaudeCommentaryService.ts`.

### TASK 4: Verify and fix Bible API book slugs

Run the curl commands from Bug 5. If any slug doesn't match, create
`src/data/book-slugs.ts` with a mapping. The reading-plan.ts
generator and BibleAPIClient must use consistent slugs.

If the API uses different slug conventions, update the `key` field
in every entry of the `BOOKS` array in `reading-plan.ts`.

This is a blocking task — if the slugs are wrong, the entire reading
experience breaks with 404s.

### TASK 5: Add an onboarding / welcome screen

**File to create**: `src/screens/WelcomeScreen.tsx`

Show this screen only once, before the plan starts. It should:
1. Display the app name "DoomGuard" and a brief tagline
2. Explain the concept: "Read the Bible → Unlock Instagram"
3. Briefly describe the plan: "365 days. ~3 chapters per day."
4. Have a "Begin My Journey" button that calls
   `LocalReadingRepository.startPlan()` and navigates to Home
5. Optionally let the user choose a Bible version (default KJV)

Add this to the navigation stack. Check `hasPlanStarted()` in App.tsx
bootstrap — if false, show Welcome as the initial route instead of
Home.

### TASK 6: Add a celebration / transition screen

**File to create**: `src/screens/CelebrationScreen.tsx`

When the user taps "Mark Complete" in ReadingScreen, briefly show a
celebration before unlocking Instagram. This screen should:
1. Display a congratulatory message ("Today's reading: complete!")
2. Show the user's streak (consecutive days completed)
3. Auto-transition to Instagram after 2–3 seconds, OR let the user
   tap "Open Instagram" immediately

Integrate this into the HomeScreen flow: after `markComplete()` is
called, show CelebrationScreen for 2.5 seconds, then show
InstagramWebView.

### TASK 7: Add streak tracking

**File to create**: `src/services/local/StreakTracker.ts`

Streak logic:
- A "streak" is the number of consecutive days the user has completed
  their reading, ending with today or yesterday.
- Persisted in AsyncStorage under `@doomguard/streakData`:
  ```json
  {
    "currentStreak": 12,
    "longestStreak": 34,
    "lastCompletedDate": "2026-03-17"
  }
  ```
- When a day is marked complete, update the streak. If
  `lastCompletedDate` is yesterday, increment `currentStreak`. If
  it's today (already completed), do nothing. If it's older, reset
  `currentStreak` to 1.
- Expose via a `useStreak()` hook.
- Display in CelebrationScreen and optionally in the ReadingScreen
  day header.

### TASK 8: Offline error handling

**BibleAPIClient.ts**: If `fetch()` fails (network error), catch it
and return a user-friendly error. In the ReadingScreen, display a
retry button and the message "You're offline. Connect to the internet
to load today's reading." If the chapter was previously cached, it
will load from AsyncStorage automatically (this already works).

**ClaudeCommentaryService.ts**: If the API call fails, catch and
display the error in CommentaryPanel. The error state is already
wired — just make sure the catch blocks return clear messages.

**InstagramWebView.tsx**: If the WebView can't load Instagram
(offline), show a fallback message instead of a blank screen. Use
the WebView `onError` and `renderError` props.

### TASK 9: SettingsScreen improvements

**Active version indicator**: The Bible version picker should show
which version is currently selected. Store the selected version in
AsyncStorage under `@doomguard/bibleVersion`. Load it on app
bootstrap. Pass it to the BibleAPIClient via `setVersion()`.

**Version display names**: Instead of showing raw slugs like "en-kjv",
show friendly names:
```
en-kjv  → King James Version (KJV)
en-web  → World English Bible (WEB)
en-asv  → American Standard Version (ASV)
en-bbe  → Bible in Basic English (BBE)
en-ylt  → Young's Literal Translation (YLT)
```

**Font size control**: Add a font size slider (or Small / Medium /
Large toggle) that controls the verse text size in VerseList. Store
the preference in AsyncStorage. Use a React context or a simple
global-state hook to share it with VerseList.

### TASK 10: Polish and UX improvements

**10a. Splash screen**: Use `expo-splash-screen` to show the app
icon on the `#121010` background while bootstrap is loading.
```bash
npx expo install expo-splash-screen
```

**10b. Haptic feedback**: When the user marks a day complete, fire a
light haptic. Use `expo-haptics`:
```bash
npx expo install expo-haptics
```
Call `Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)`
in the `markComplete` handler.

**10c. Reading progress persistence**: If the user closes the app
mid-reading and reopens it, the `readChapters` set in ReadingScreen
is lost (it's local state). This is acceptable for v1 — do NOT add
this to scope. Just note it as a known limitation.

**10d. Instagram header overlay**: When the InstagramWebView is
showing, overlay a thin bar at the top with: "DoomGuard" text on the
left, a gear icon on the right (for settings), and the user's
current streak. This bar should be semi-transparent dark so it
doesn't obscure Instagram content much.

### TASK 11: Build and test on Android

```bash
# Development build
npx expo run:android

# Or create a preview APK
eas build --platform android --profile preview
```

Test the following flows:
1. Fresh install → Welcome screen → Begin → ReadingScreen
2. Read all 3 chapters → Mark Complete → Celebration → Instagram
3. Reels tab is hidden in Instagram
4. Explore tab is hidden in Instagram  
5. Navigating to instagram.com/reels/ is blocked
6. Settings → enter API key → return → long-press verse → explanation
7. Settings → Study Notes → commentary panel appears
8. Settings → change Bible version → reading updates
9. Settings → Reset Progress → confirm → back to Welcome
10. Close app → reopen → today still shows as complete → Instagram
11. Next day → reading is locked again → new chapters
12. Offline → reading shows cached chapters or retry button
13. Offline → Instagram shows error, not blank screen

---

## 8. FILES TO CREATE (that don't exist yet)

| File                                     | Created in |
| ---------------------------------------- | ---------- |
| `src/storage/keys.ts`                    | Task 3     |
| `src/navigation/AppNavigator.tsx`        | Task 2     |
| `src/screens/WelcomeScreen.tsx`          | Task 5     |
| `src/screens/CelebrationScreen.tsx`      | Task 6     |
| `src/services/local/StreakTracker.ts`    | Task 7     |
| `src/hooks/useStreak.ts`                 | Task 7     |
| `src/hooks/useFontSize.ts`              | Task 9     |
| `src/data/book-slugs.ts`                | Task 4 (if needed) |

---

## 9. DEPENDENCIES TO INSTALL

```bash
# Core (Task 1)
npx expo install react-native-webview
npx expo install @react-native-async-storage/async-storage
npx expo install react-native-screens
npx expo install react-native-safe-area-context

# Navigation (Task 2)
npm install @react-navigation/native @react-navigation/native-stack

# Polish (Task 10)
npx expo install expo-splash-screen
npx expo install expo-haptics
```

---

## 10. CONVENTIONS

- Functional components only. No class components in the UI layer.
- All async work goes through the service layer, accessed via hooks.
  Components never call `fetch()` directly.
- Use `useCallback` for all event handlers passed as props.
- Use `StyleSheet.create()` for all styles. No inline style objects
  except for dynamic values (e.g., `width: \`${progress}%\``).
- Imports: domain types first, then services/hooks, then components,
  then React Native, then React.
- Commit messages: imperative mood, < 72 characters. Examples:
  "Fix useScripture infinite re-render loop",
  "Add react-navigation stack with Settings screen".
- No console.log in production code except in catch blocks for
  non-fatal errors. Use `__DEV__ && console.log(...)` for debug logs.

---

## 11. WHAT SUCCESS LOOKS LIKE

The app is shippable when:
1. `npx tsc --noEmit` reports zero errors
2. The app builds and runs on an Android emulator or device
3. All 13 test flows in Task 11 pass
4. No concrete service class is imported outside of `factory.ts` and
   `App.tsx` bootstrap
5. The Bible API slugs are verified and every day's reading loads
6. AI commentary works when an API key is configured
7. AI features are invisible when no key is configured
8. Instagram Reels and Explore are hidden
9. Navigation to /reels/ is blocked at all layers
