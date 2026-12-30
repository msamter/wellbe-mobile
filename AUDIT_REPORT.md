# WELLBE+ Mobile (`v3.0.0`) — Comprehensive Read-Only Code, UX & WCAG 2.2 Audit Report

**Audit Scope:** Exhaustive read-only inspection of all `41` files under `src/` (`30,336` lines), plus `server.ts`, `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`, `vercel.json`, and `metadata.json` on branch `main` (`commit 4e2fc26`). Zero existing files were modified during this audit.

**Baseline Verification (Run Read-Only):**
- `npm run lint` (`tsc --noEmit`): **Passed** (exit `0`, `0` TypeScript errors)
- `npm run build` (`vite build`): **Passed** (exit `0`, `2,703` modules built cleanly into `dist/`)
- `node --check server.ts` (`Node v22.23.5`): **Passed** (exit `0`)

---

## Executive Summary

| Severity | Count | Primary Hotspots |
| --- | :---: | --- |
| **Critical** | 2 | Dark+Calm CSS specificity collision (`2.96:1–3.06:1`); LogTab unmount dropping 3s queued deletes |
| **High** | 13 | Paused wearable sensors still scored in `computeAnalytics`; empty `burnoutScore` defaulting to `20 (Balanced)`; inverted `"Energy Reserve Gauge"` naming; WCAG contrast gaps in HC gridlines, Dark+RT dock border, `BurnoutGauge` `0.32` arcs & `WearablesTab` `opacity-60`; `SomaticPlayers` Quiet Cues slider bypass & 8px hit target; Panic Anchor missing phase cues & competing live regions; `ToastHost` focus loss & `CoachTab` soft-keyboard dock overlap; `App.tsx` `TopUtilityBar` `aria-modal` contradiction; `320px` dock tab overflow; `QuickCheckInSheet` `541–620px` `<44px` compression; `LogTab` 3s Undo timing & `confirmClear` `Tab` trap; `vercel.json` vs missing `api/*` handlers + `node server.ts` compatibility |
| **Medium** | 24 | `TodayTab` outside-tap/selection/1800ms draft & focus-disable races, `[i]` ring clipping, 1-frame breathing flicker; `CompactEmotionMatrix` ARIA grid-tabstop split & Pattern Assist missing codes; `LogTab` focus-fallback onto `"More"` button, render-time `getBoundingClientRect()`, `useDeferredValue` count skew; `TrendsTab` `30D` X-axis collisions & missing keyboard access to days `1–23`; `CoachTab` `New Thread` & `disabled={isSending}` focus loss, `44px` Dismiss, unbounded persistence; `SettingsModal` drag ignoring `reduceMotion`, `scrollIntoView` transition race; `RoutineBuilderModal` unsorted weekdays; `NudgesModal` inverted DND labels; `AccountIdentityBillingTab` trim vs strength mismatch & avatar quota; WebAudio `pause()->resume()` overlap; TTS `AbortSignal` & male-voice fallback; `seedData.ts` midnight clock/hour-wrap & `storage.ts` desync; `index.html` malformed JSON pre-hydration abort; `.wb-emotion-tile:focus-visible` `z-index: 25` > header `20`; `useViewportEdgeRecession` dead observer & `useDragToScroll` `offsetHeight` reflow |
| **Low** | 7 | `App.tsx` / monolith file sizes (`2,171` lines); `--q-yellow-ink` `5.49:1`; `16` unused tokens/classes & exports; `<SpeedInsights />` localhost `404`s; release note `10s` vs `5s` drift; `DEFAULT_SETTINGS.watchLastSync` import-time stamp; standalone glyph `geometricPrecision` |

---

## Dimension 1: Bugs, Glitches & State Errors

### 1.1 LogTab unmount drops pending 3-second deletes instead of committing them
- **Severity:** Critical
- **Category:** Bug
- **Location:** `src/components/LogTab.tsx:635-662`
- **Issue:** Navigating away from Mood Log (`!isActive`) flushes `pendingDeleteIdsRef.current` synchronously to `onDeleteEntryRef.current(id)` (`lines 644–662`), whereas the component unmount cleanup (`lines 635–640`) only invokes `cancelAllPendingTimers()` without committing `pendingDeleteIdsRef.current`. If `LogTab` unmounts during a 3-second delete window (e.g., an ErrorBoundary reset or layout swap), pending deletions silently reappear on next mount.
- **Recommended Fix:** Flush `pendingDeleteIdsRef.current` synchronously inside the unmount cleanup effect (deduplicated against `committedDeleteIds`), matching the `!isActive` deactivation branch.

### 1.2 Analytics scores paused wearable sensors & fabricates `20/100 Balanced` on empty history
- **Severity:** High
- **Category:** Bug
- **Location:** `src/utils/analytics.ts:291-339`, `src/components/BurnoutGauge.tsx:121-144`, `src/components/TrendsTab.tsx:1067-1151`, `src/components/CoachTab.tsx:255-257, 595-605`
- **Issue:**
  1. `computeAnalytics` ignores `WearableSensors` (`heartRateHrv`, `sleep`, `steps`) and `pairedDeviceId`—so even when a user pauses Sleep or Heart Rate/HRV in Settings → Devices, `BurnoutGauge`, `TrendsTab`, and `CoachTab` keep factoring paused historical biometrics into `burnoutScore`, `burnoutGuidance`, and correlations.
  2. When `!hasBiometricData && !hasMoodData`, `analytics.ts:314, 320` falls back to `moodStrain = 10` and hardcodes `burnoutScore = 20` (`burnoutZone = 'Balanced'`), rendering a green `20/100 · Balanced` gauge and Coach score while its subtitle claims data is uncalibrated.
  3. `TrendsTab.tsx:1067` only checks `analytics.hasMoodData` before mounting the dual-axis Mind-Body Recharts `ComposedChart`, leaving empty Sleep/Steps Y-axes when `hasBiometricData === false`.
- **Recommended Fix:** Pass active `sensors` and pairing status into `computeAnalytics`; return `burnoutScore: number | null` and `burnoutZone: 'Balanced' | 'Strained' | 'Burnout Risk' | 'Uncalibrated'` when empty (displaying `— / 100 · Uncalibrated`); gate the Mind-Body `<Bar>` overlay on `hasBiometricData`.

### 1.3 Somatic Audio volume slider mutates visual state while Quiet Cues is active
- **Severity:** High
- **Category:** Bug
- **Location:** `src/components/SomaticPlayers.tsx:265-282, 376-391`
- **Issue:** Moving the ambient audio `<input type="range">` in `SoothingRelaxationAudio` (`handleVolumeChange`) updates `volume` and sets `isMuted = false` without checking `mutedByQuietMode` or calling `onRequestUnmuteSession()`. Under Quiet Cues, dragging the slider flips the speaker icon to active green (`Volume2`) and moves the thumb while `shouldPlay` stays `false` and the subtitle still reads `"Muted"`. Conversely, `SoothingRelaxationAudio` (`lines 115–129`) forces `setMusicEnabled(true)` whenever Quiet Cues turns off, clobbering any prior manual music pause.
- **Recommended Fix:** Disable the range slider under Quiet Cues or invoke `onRequestUnmuteSession()` on change, and restore the user's pre-Quiet-Cues `musicEnabled` value rather than forcing `true`.

### 1.4 Coach API `/api/coach` HTTP `200`/error handling, `"Settings > Secrets"` leak & persisted error bubbles
- **Severity:** High
- **Category:** Bug
- **Location:** `src/components/CoachTab.tsx:576, 631-667`, `server.ts:118-125, 180, 251-254`, `src/utils/storage.ts:377-412`, `src/App.tsx:1630-1632`
- **Issue:**
  1. `CoachTab:638` checks `!res.ok || typeof data.reply !== 'string'`, accepting HTTP `200` payloads with whitespace-only `reply: ""` or `{ reply: "...", error: "..." }` (and HTML fallback `200` pages render `"Request failed with status 200"`).
  2. When `GEMINI_API_KEY` is absent (`503`), `server.ts:122` instructs end users to *"configure GEMINI_API_KEY in Settings > Secrets"*—a setting that does not exist in WELLBE+. Errors provide no `"Retry"` button or offline local-analytics reflection fallback, and `isError: true` bubbles get saved in `wellbe_v1_coach` across reloads.
  3. `CoachTab:595` sends `curAnalytics.totalLoggedAllTime` while `rangeLabel` / `avgScore` are 7-day scoped, making `server.ts:180` report all-time counts under the 7-day header.
- **Recommended Fix:** Validate `!res.ok || Boolean(data.error) || typeof data.reply !== 'string' || !data.reply.trim()`; omit `isError` messages from `localStorage`; sanitize `503`/offline errors into a calm offline message with a `"Retry"` trigger and deterministic local fallback; pass `totalLoggedInRange` separately from `totalLoggedAllTime`.

### 1.5 Serverless API routing mismatch (`vercel.json` vs `server.ts`) & `node server.ts` Node version constraint
- **Severity:** High
- **Category:** Bug
- **Location:** `vercel.json:1-11`, `server.ts:97-350, 518-523`, `package.json:8`, `tsconfig.json:1-28`
- **Issue:**
  1. `vercel.json` rewrites non-`/api/` paths assuming Vercel Serverless Functions under `api/*`, yet the repository has no `api/` directory and `server.ts` starts a standalone socket via `httpServer.listen(PORT)` without exporting an Express `app`. Deploying as configured returns `404` on `/api/coach` and `/api/tts`.
  2. `package.json` defines `"start": "node server.ts"` (type stripping requires Node `>= 22.18.0`), yet specifies neither `"engines"` in `package.json` nor `"erasableSyntaxOnly": true` in `tsconfig.json`. Adding non-erasable TypeScript syntax (`enum`, parameter properties) passes `npm run lint` but crashes `npm start`.
- **Recommended Fix:** Add `api/coach.ts` / `api/tts.ts` adapters (or configure `server.ts` as a Vercel Express export without unconditionally binding `listen`), and add `"engines": { "node": ">=22.18.0" }` plus `"erasableSyntaxOnly": true` (or run `tsx server.ts` / compile `server.js`).

### 1.6 `TodayTab` outside-tap listener & 5s/1800ms timers race with `QuickCheckInSheet` (`+` FAB) & quick re-logs
- **Severity:** Medium
- **Category:** Bug
- **Location:** `src/components/TodayTab.tsx:888-931, 1248-1259, 1320-1353`, `src/App.tsx:1113-1137, 1173-1219`
- **Issue:**
  1. `isModalOverlayBlockingToday` (`App.tsx:1113–1120`) excludes `quickSheetOpen`, `commandOpen`, and `handoffNoteOpen`. Tapping the `+` FAB while a Today tile is selected fires `TodayTab`'s capture-phase `document` `pointerdown` handler, clearing `selectedEmotionIds` or running parallel 5s reset timers with `QuickCheckInSheet` (`ModalsAndCommandBar.tsx:237–246`). If `handleFullLog` runs from `+`, `setSelectedSync([])` triggers `TodayTab:916–921` and silently deletes unsaved `AttachToEntryCard` drafts.
  2. `handleSaveDetails` (`TodayTab.tsx:1320–1353`) leaves `draftTagsRef.current` / `draftNoteRef.current` intact for `1800ms` until `saveTimerRef` expires (`line 1335`). Tapping the same selected emotion (`>400ms`) enters `committedAndReverted` (`lines 1248–1253`), re-submitting saved details and firing a duplicate `"Check-in updated"` toast.
  3. In `App.tsx:1177`, `lastTapByEmotionRef.current.set(emotion.id, nowMs)` runs *before* the `< 400ms` deselection guard (`line 1185`), and `handleClearSelectedEmotions` (`line 1106`) never clears `lastTapByEmotionRef`. Repeated taps at `260–390ms` continually block deselection, and tapping outside -> re-tapping the same tile within `250ms` is dropped.
- **Recommended Fix:** Gate `TodayTab`'s outside listener when `!isActive` or when any sheet/palette/handoff opens; clear `draftTagsRef` / `draftNoteRef` immediately inside `handleSaveDetails`; clear `justLogged` when `latestEntry?.id` diverges; only update `lastTapByEmotionRef` on actual tap commit and clear it inside `handleClearSelectedEmotions`.

### 1.7 `SoothingAmbientEngine` overlapping chords on `pause()` → `resume()` & `onstatechange` gap
- **Severity:** High
- **Category:** Bug
- **Location:** `src/utils/soothingAmbientEngine.ts:518-532, 547-620`
- **Issue:**
  1. `scheduleBar` queues `9.4s` harmonic oscillators ahead of `currentTime`. Calling `pause()` (`lines 600–620`) stops `schedulerTimer` and suspends `ctx` ~630ms later without stopping/clearing already-queued bar oscillators. Resuming within ~10s runs `if (!this.isPlaying)` (`line 574`), resets `this.nextBarTime = now + 0.05`, and schedules new bars directly over the still-running suspended bar, producing dissonant chord clashes.
  2. No `ctx.onstatechange` listener reconciles `isPlaying`/`schedulerTimer` on OS/iOS audio interruptions; and superseded `start()` calls return `true` (`line 563`) before the winning `start()` resolves.
- **Recommended Fix:** Track scheduled bar source nodes (stopping/disconnecting them on `pause()` or advancing `nextBarTime = Math.max(now + 0.05, this.nextBarTime)` with queued-node cancellation), register `ctx.onstatechange`, and return `false` or await the active start promise when superseded.

### 1.8 `ProtocolPlayerModal` audio/voice races, duplicate Skip/Next controls & instant streak credit
- **Severity:** Medium
- **Category:** Bug
- **Location:** `src/components/SomaticPlayers.tsx:625-674, 1159-1188`
- **Issue:**
  1. Checking the last grounding step while paused (`!isRunning`) activates `isCompletedCue` (`line 628`) and triggers voiceover while paused; pressing Reset (`line 646`) during `Inhale` fails to re-cue `Inhale` speech because `protocolSpokenCue` string is unchanged.
  2. Multi-step `Skip` (`lines 661–664`) and `Next Step` (`lines 666–674`) share the exact same implementation while rendered side-by-side; pressing `"Finish Reset"` at `elapsedSec === 0` immediately increments `breathingStreak` via `onCompleteSession()`.
- **Recommended Fix:** Add a reset nonce to cue dependencies if Reset should re-speak; unify `Skip` vs `Next Step` dynamically (`secondsLeft === 0 ? 'Next Step' : 'Skip Step'`); require meaningful elapsed time or check completions before incrementing streak.

### 1.9 Voiceover `AbortSignal` continuation, `15s` TTS delay & male-voice fallback bug
- **Severity:** Medium
- **Category:** Bug
- **Location:** `src/utils/voiceover.ts:148-174, 243-267, 283-294, 427-465`, `server.ts:265`
- **Issue:**
  1. `fetchStudioVoiceUrl` (`voiceover.ts:152–157`) binds `reqAbort.signal` (`15s` timeout) rather than wiring caller `signal`. Stopping playback (`stopCalmVoice()`) resolves early yet keeps `/api/tts` running and stores the blob URL in `CLIENT_AUDIO_CACHE`. Meanwhile, `15s` timeout exceeds a `4s` Inhale phase before Web Speech fallback runs (and loses Safari iOS user-gesture activation).
  2. Client cache keys use raw normalized text while `server.ts:265` truncates to `1200` chars.
  3. `pickCalmFemaleBrowserVoice` (`line 266`) ends with `return pool[0] ?? null` even when every voice in `pool` matches `MALE_VOICE_PATTERN` (`line 88` also duplicates `\bryan\b`), contradicting its docblock guarantee (*"never falls back to a default deep/male system voice"*). `speechSynthesis.speak` also lacks a hang timeout if `onend` never fires, and `stopCalmVoice` leaves `activeAudio.src` set.
- **Recommended Fix:** Propagate caller abort to `reqAbort` on non-prefetch calls; tighten TTS timeout to ~`2.5s` (with synchronous gesture unlock); truncate client cache keys at `1200` chars cleanly; return `null` from `pickCalmFemaleBrowserVoice` if zero non-male voices exist (using visual text cue fallback); clear `activeAudio.src = ''` and add a Web Speech safety timeout.

### 1.10 `RoutineBuilderModal`, `RoutinesTab` & `AccountIdentityBillingTab` form/validation bugs
- **Severity:** Medium
- **Category:** Bug
- **Location:** `src/components/ModalsAndCommandBar.tsx:403-408, 630-648`; `src/components/RoutinesTab.tsx:100-103, 648-660, 739-746`; `src/components/AccountIdentityBillingTab.tsx:154-162, 295-315`; `src/utils/accountStorage.ts:272-288`
- **Issue:**
  1. `RoutineBuilderModal` `toggleDay` (`lines 403–408`) appends selected weekdays in click order rather than calendar order (`"Tue, Wed, Mon"`), and step `−`/`+` buttons lack `disabled` bounds at `1m`/`15m`.
  2. `RoutinesTab:100–103` latches `userAdjustedDurationRef.current = true` forever—so resetting defaults (`hasCustomResetDuration -> false`) does not restore contextual `2m`/`3m` duration adaptation until full reload. Deleting a routine (`lines 648–660`) has no confirmation or Undo, and Gratitude Capture submit (`line 739`) stays active during `gratitudeSaved` allowing double logs.
  3. `evaluatePasswordStrength(newPw)` (`accountStorage.ts:278`) checks un-trimmed `pw.length >= 8`, whereas `handleChangePassword` (`AccountIdentityBillingTab.tsx:303`) rejects `newPw.trim().length < 8`. Email case-only edits keep `Save Changes` disabled (`line 161`), and switching tabs silently discards unsaved profile drafts.
- **Recommended Fix:** Sort `weekdays` by `WEEKDAYS.indexOf`; disable step duration bounds cleanly; reset `userAdjustedDurationRef` when `!hasCustomResetDuration`; add Undo/confirm on routine delete and disable Gratitude submit while saved; align password trimming in strength meter & validation.

### 1.11 Data integrity & storage hardening gaps (`seedData.ts`, `storage.ts`, `accountStorage.ts`, `analytics.ts`, `index.html`)
- **Severity:** Medium
- **Category:** Bug
- **Location:** `index.html:38-85`, `src/data/seedData.ts:18, 56, 112-142, 168, 190`, `src/utils/storage.ts:75-157, 298-344`, `src/utils/accountStorage.ts:409-414, 523-535, 582-589`, `src/utils/analytics.ts:600-607, 709`
- **Issue:**
  1. `index.html:39`: `JSON.parse(rawSettings)` without an object check crashes on `"null"` or primitives, skipping the `try/catch` pre-hydration of `.dark` and **all 9 accessibility flags**.
  2. `seedData.ts`: invokes `new Date()` multiple times (`lines 18, 56, 112, 190`), risking cross-midnight split on Day 0; clamps `00:00–00:01` seeds into duplicate `'eve'` entries with `'Woke feeling clear-headed'` notes; `line 168` (`(t2.hour + 6) % 22 || 19`) wraps `20`→`4 AM`.
  3. `storage.ts`: corrupt `timestamp` + valid `dateKey` resets `tsDate` to `now` while retaining old `dateKey` (breaking sort order vs group date); unknown `emotionId` keeps raw `score`; `TodayTab.tsx:1360–1396` omits `--latest-emotion-border-secondary` (`index.css:1684`) on blended entries; arrays (`entries`, `coachMessages`, `biometrics`) have no length bounds.
  4. `accountStorage.ts`: `saveAccountState` (`582–589`) silently swallows `QuotaExceededError` (while `MAX_AVATAR_BYTES = 1.5MB` permits `~2.18MB` base64 inside `localStorage`); invoice sanitizer (`523–535`) does not validate `paymentSummary` or `period` strings.
  5. `analytics.ts`: `buildTherapistSummaryText` (`600–607`) slices `entries` without sorting by timestamp; `entriesToCsv` (`line 709`) omits `\s*` Unicode whitespace formula prefixes and UTF-8 BOM.
- **Recommended Fix:** Type-guard parsed JSON objects in `index.html`; capture a single `anchorNow` in `seedData.ts`; derive fallback `tsDate` from valid `dateKey` at noon; enforce bounded array limits & propagate boolean write status from `saveAccountState`; wire blended secondary tokens in `TodayTab`; sort excerpts and tighten CSV regex to `\s*`.

### 1.12 Server endpoint correctness (`server.ts`) & toast/app reset nitpicks
- **Severity:** Medium
- **Category:** Bug
- **Location:** `server.ts:251-254, 265, 325, 335-377, 411-416, 445, 490, 508-513`, `src/App.tsx:1601`
- **Issue:** `app.all('/api/*', ...)` misses exact `/api` (serving `index.html`); non-`/api/` JSON parse errors return HTML; Gemini SDK `400`/`429` errors all map to `500`; `/api/tts` only inspects `parts?.[0]?.inlineData` and lacks in-flight deduping & cache byte-size cap; `acceptEncoding.includes(...)` ignores `q=0`; `filePath.includes('/assets/')` applies `immutable` 1-year headers to unhashed `dist/src/assets/*`; `res.sendFile` lacks error callback; and `App.tsx:1601` (`handleResetAppDefaults`) reads `safePrefersReducedMotion()` *before* `a11y.resetToDefaults()` clears `data-reduce-motion="false"`.
- **Recommended Fix:** Handle exact `/api`, preserve upstream client/rate-limit statuses cleanly, find first `inlineData` part, use `req.acceptsEncodings`, restrict `immutable` strictly to `/dist/assets/`, and query `(prefers-reduced-motion: reduce)` directly in `handleResetAppDefaults()`.

---

## Dimension 2: UI, Layout & Animation Polish

### 2.1 Dark + Calm Mode RULER solid/ink specificity collision (`2.96:1–3.06:1`)
- **Severity:** Critical
- **Category:** Accessibility
- **Location:** `src/index.css:263-280, 343-355, 359-407`
- **Issue:** `html[data-calm-mode="true"]` (`(0,1,1)`) sets muted dark-ish quadrant solids (`--q-green-solid: #376E57`, `--q-blue-solid: #476887`, `--q-red-solid: #914B3E`), while `.dark` (`(0,1,0)`) sets dark ink tokens (`#061D12`, `#07182B`, `#240704`). Because `html.dark[data-calm-mode="true"]` (`lines 359–407`) omits `--q-*-solid` and `--q-*-ink`, specificity pairs `.dark` dark text onto darkened Light-Calm solids:
  - Green ink `#061D12` on `#376E57` = **2.96:1**
  - Blue ink `#07182B` on `#476887` = **3.06:1**
  - Red ink `#240704` on `#914B3E` = **2.96:1**
  All three fail WCAG AA (`4.5:1`) and WELLBE+'s `>= 5.8:1` Dark RULER standard.
- **Recommended Fix:** Define explicit `--q-*-solid` and `--q-*-ink` tokens inside `html.dark[data-calm-mode="true"]` preserving calm saturation with `>= 5.8:1` contrast.

### 2.2 Capsule dock tab overflow on `320px` screens & soft-keyboard overlap on Coach
- **Severity:** High
- **Category:** UI/Animation
- **Location:** `src/index.css:992-994, 3434-3471`, `src/components/ExpandingCapsuleDock.tsx:111-115, 233-291`
- **Issue:**
  1. `@container capsule-dock (max-width: 332px)` (`src/index.css:3444`) sets `min-width: 44px` on `.wb-capsule-tab` (overriding `36px` at `max-width: 380px`). On a `320px` screen (`258px` inner dock width after `44px` FAB, `4px` gap, `6px` padding), 4 inactive tabs (`176px`) + expanded `"Routines"` pill (`~82–90px`) overflow `.wb-capsule-tabs`.
  2. On Coach (`CoachTab.tsx:480`), `html[data-keyboard-open="true"]` shrinks `.pb-safe-coach` to `8px` (`index.css:992`), yet `ExpandingCapsuleDock` keeps `forceVisible` true without hiding when `data-keyboard-open="true"`, overlapping `#coach-composer-input` when browsers shrink the fixed viewport.
- **Recommended Fix:** Keep `.wb-capsule-tab` `min-width: 36px` / `flex: 1 1 0%; min-width: 0;` at `<= 332px` (relying on `::before` `44px` hit target expansion), and hide/offset `.wb-capsule-dock-wrap` under `html[data-keyboard-open="true"]`.

### 2.3 Instant Check-In (`QuickCheckInSheet`) tile compression `< 44px` on `541–620px` viewports & toast overlap
- **Severity:** High
- **Category:** UI/Animation
- **Location:** `src/index.css:2500-2537`, `src/components/ModalsAndCommandBar.tsx:214-223, 259, 312-332`, `src/App.tsx:1212-1217`
- **Issue:** `.wb-emotion-matrix-sheet` forces `height: 100%; grid-template-rows: repeat(8, minmax(0, 1fr))` above `540px`. Between `541px` and `620px` viewport height (or under Reading Comfort `110%` scaling), the 8 rows shrink below `44px` without scrolling (`@media (max-height: 540px)` activates too late). Also, logging triggers `showToast` (`z-toast: 90`) immediately during the `460ms` confirmation beat, obscuring the bottom 2 tiles before dismissal. (Also note `h-[100dvh]` at `ModalsAndCommandBar.tsx:259` lacks an `h-[100vh]` fallback class.)
- **Recommended Fix:** Raise the scrollable `minmax(44px, auto)` media threshold to `~620px` (or apply `min-height: 44px` rows with `overflow-y: auto`), and defer confirmation toasts until sheet close completes.

### 2.4 Focus ring z-index collision (`z-index: 25` > Sticky Header `20`) & Settings scrim/drag motion
- **Severity:** Medium
- **Category:** UI/Animation
- **Location:** `src/index.css:46, 886-890, 3858, 4120-4122`, `src/components/SettingsModal.tsx:476-633, 652`
- **Issue:**
  1. `.wb-emotion-tile:focus-visible` (`index.css:889`) sets `z-index: 25`, higher than `--z-sticky-header: 20` (`line 29`), allowing focused tiles to paint over `TopUtilityBar` while scrolling near the header. (`TrendsTab.tsx:71` also hardcodes `zIndex: 45` instead of `var(--z-popover)`.)
  2. `SettingsModal` drag physics (`beginDrawerGrab`, `lines 476–633`) translates and fades the drawer even when **Reduce Motion** is active; touch drag on the body (`line 652`) only handles `mouse`; opaque `#09001A` desktop `--settings-scrim-bg` is un-themed in Light/Calm; and `.wb-settings-pane button:active` (`index.css:4120`) applies CSS `scale(0.98)` to full-row accordions & Motion buttons.
- **Recommended Fix:** Lower tile `:focus-visible` `z-index` inside an `isolation: isolate` grid container; gate `SettingsModal` live drag translation under Reduce Motion; exclude Motion/accordion buttons from CSS `.wb-settings-pane button:active` transform.

### 2.5 Settings accordion jump-scroll timing race, Trend `30D` X-axis collisions & Somatic orb crowding
- **Severity:** Medium
- **Category:** UI/Animation
- **Location:** `src/components/SettingsBentoAccordion.tsx:56-82`, `src/components/TrendsTab.tsx:397, 702-732, 785, 1081-1129`, `src/components/SomaticPlayers.tsx:916-936, 1385, 1483-1503`
- **Issue:**
  1. `WearablesTab` (`45ms`), `HelpSupportTab` (`40ms`), and `SettingsBentoAccordion` (`40ms`) fire `scrollIntoView` while an upper `.wb-bento-collapse` panel is still collapsing (`220ms`), landing off-target.
  2. In `TrendsTab` `30D` mode on `320px` viewports, `xAxisInterval = 4` crowds X-axis date ticks, and the `min-w-[324px]` 7-day strip scrolls horizontally with no edge-fade affordance.
  3. Expanding breathing rings in `ProtocolPlayerModal` (`226.5px` scaled height vs `8px`/`16px` gap) and `VoicePanicAnchorOverlay` (`277.8px` vs `24px`/`32px` gap) encroach on surrounding chrome and Reading Comfort (`110%`) captions.
- **Recommended Fix:** Wait for `transitionend` (or `~230ms` once) before `scrollIntoView`; widen `30D` `xAxisInterval` (`6–9` / `preserveStartEnd`) on narrow screens; add wrapper vertical padding to both breathing orbs.

### 2.6 Non-GPU layout animations, carousel dot snap, `will-change` & overscroll whiplash reflows
- **Severity:** Medium
- **Category:** Performance / UI/Animation
- **Location:** `src/components/ExpandingCapsuleDock.tsx:221-229`, `src/index.css:1482-1494, 2012-2015, 2229-2237, 4350-4354`, `src/components/TodayTab.tsx:364-375`, `src/components/CompactEmotionMatrix.tsx:222-233, 406-423`, `src/hooks/useDragToScroll.ts:299-341, 384-401, 578-586`
- **Issue:**
  1. `.wb-capsule-active-pill` animates `width` via Framer Motion on tab switches; `.wb-bento-collapse` and `.wb-emotion-inspect-grid` transition `grid-template-rows`; `CompactEmotionMatrix` tiles animate `borderRadius` via JS springs + `filter` (`brightness`) and swap `<m.div>` wrappers when `QuickCheckInSheet` starts exiting (`ModalsAndCommandBar.tsx:326`), remounting all 16 tiles; `TodayTab:372` carousel dots specify `transition-transform` while mutating `width` (causing abrupt snaps).
  2. `TodayTab:1010` + `1054` flips `data-breathing="active"` for 1 frame before `rAF` pauses it for `data-bounce-phase`; `@media (prefers-reduced-motion: reduce)` leaves `will-change: opacity` statically on resting `.wb-toast-banner` (`index.css:4350`).
  3. `useDragToScroll`'s bottom overscroll stage (`lines 317, 323`) forces synchronous `void stage.offsetHeight` reflows (including during `stopMomentum` on subsequent `pointerdown`), uses a stale `cachedMaxScrollY`, and shifts content up without notifying `useViewportEdgeRecession`.
- **Recommended Fix:** Animate dock pill & carousel dots with `transform: scaleX(...)` cleanly; keep `<m.div>` wrapper stability in `CompactEmotionMatrix`; drop synchronous `stage.offsetHeight` (or rely on CSS `overscroll-behavior: contain`); fix `data-breathing` pre-`rAF` flicker and idle `will-change`.

### 2.7 Reading Comfort (`.wb-prose`) alignment breaks & hardcoded UI colors
- **Severity:** Medium
- **Category:** UI/Animation
- **Location:** `src/index.css:700, 735-741`, `src/components/CoachTab.tsx:761-779`, `src/components/ModalsAndCommandBar.tsx:966-970`, `src/utils/accountStorage.ts:24-55`, `src/components/ExpressiveLoaders.tsx:288`
- **Issue:** `.wb-prose` forces `text-align: left !important; max-width: 60ch`, breaking symmetry with Coach's centered empty-state `<h2>` and distorting tabular wrapping on `TherapistSummaryModal`'s `<pre>`; `src/index.css:700` hardcodes `background: #EDEAF9 !important;` and `accountStorage.ts:24-55` (`AVATAR_PRESETS`) hardcodes palette hexes/gradients directly in JS outside Calm/HC variables; `ExpressiveTabSkeleton` (`ExpressiveLoaders.tsx:288`) omits `env(safe-area-inset-bottom)` (`pb-[104px] sm:pb-[112px]` vs `120px` tablet clearance).
- **Recommended Fix:** Remove `.wb-prose` from `<pre>` and match alignment in Coach empty state; convert `#EDEAF9` and `AVATAR_PRESETS` to semantic tokens; apply `--page-bottom-clearance` consistently across skeletons and `<main>`.

---

## Dimension 3: Accessibility (WCAG 2.2 AA / AAA & Neuro-Inclusive UX)

### 3.1 WCAG contrast failures across High-Contrast charts, Dark+RT dock, Gauge, Info button, Wearables, & Carousel dots
- **Severity:** High
- **Category:** Accessibility
- **Location:** `src/index.css:517, 614, 2192, 3168-3181`, `src/components/BurnoutGauge.tsx:259-284`, `src/components/TrendsTab.tsx:627, 729, 1124`, `src/components/WearablesTab.tsx:468, 494, 510, 529`, `src/components/TodayTab.tsx:372`, `src/components/LogTab.tsx:190`
- **Issue:** Verified contrast gaps below WCAG 2.2 AA (`4.5:1` text / `3:1` UI) or AAA HC (`4.5:1` chart strokes):
  - HC chart `--chart-grid`: **1.97:1** (`rgba(9,0,26,0.28)` Light) and **2.62:1** (`rgba(254,254,254,0.3)` Dark).
  - Dark + Reduce Transparency `.wb-capsule-dock` border (`!important` override): **2.83:1–2.88:1** (and suppresses HC Dark's chartreuse pill border).
  - `BurnoutGauge` inactive radial arcs (`opacity: 0.32`): **1.41:1–2.05:1**.
  - `TrendsTab` Mind-Body `<Bar fill="var(--q-blue-bg)" />` (**1.14:1** light / **1.15:1** HC fill), `<ReferenceLine stroke="var(--border-strong)" />` (**1.65:1–1.68:1**), and yellow distribution bar (`2.94:1`).
  - `WearablesTab` paused sensor tiles (`opacity-60` -> **~3.0–3.4:1** muted text) & `LogTab` pending-delete rows (`opacity-50`).
  - `TodayTab` `.wb-latest-emotion-info-btn` at rest (`opacity: 0.65` -> **3.39:1** on Light Yellow, **3.57:1** on Green, no HC override) and carousel inactive dots (`--border-strong` = **~1.68:1**).
- **Recommended Fix:** Raise HC chart grid/border opacities (`>= 4.5:1`), defer Dark+RT dock border to `--capsule-border`, keep inactive gauge arcs `>= 0.72` / `1.0` opacity with shape distinction, replace tile/row opacity dimming with solid full-contrast muted states, restore `1.0` opacity on `[i]` in High Contrast, and darken inactive carousel dots.

### 3.2 `aria-modal="true"` isolation vs `TopUtilityBar` & live announcements
- **Severity:** High
- **Category:** Accessibility
- **Location:** `src/App.tsx:439-452, 1717-1729, 2040-2061`, `src/context/AccessibilityContext.tsx:514-535`, `src/components/SettingsModal.tsx:89-100`, `src/hooks/useFocusTrap.ts:177-197`
- **Issue:**
  1. `TopUtilityBar` sits at `z-index: calc(var(--z-modal) + 2)` (`62`) without `inert`/`aria-hidden` while `QuickCheckInSheet` and `SettingsModal` (`aria-modal="true"`) trap Tab inside their dialogs—splitting visual top chrome from the keyboard/ARIA dialog boundary.
  2. Global live region `[data-global-live-region="true"]` is portaled on `document.body` outside modal trees, so screen readers enforcing `aria-modal` isolation can miss Accessibility toggle announcements inside `SettingsModal`.
  3. Switching from `CommandPalette` into an unloaded lazy modal drops `modalStack` to `0` while `<main>` is still `inert`.
- **Recommended Fix:** Unify modal/close header chrome or scope accessibility isolation cleanly, mirror toggle announcements inside active dialogs, and provide a focus-preserving Suspense fallback dialog during lazy modal chunk transitions.

### 3.3 `ToastHost` live-region mounting, focus loss on replace, & action focus bounce
- **Severity:** High
- **Category:** Accessibility
- **Location:** `src/App.tsx:212-261, 266-291, 303-334`
- **Issue:** Returning `null` when `!toast` and setting `key={toast.id}` on `role="status" aria-live="polite"` breaks live announcements in NVDA/JAWS/VoiceOver; replacing a toast while focus sits on `"Dismiss"`/`"Add Note"` destroys the focused button without invoking `restoreFocusIfInsideToast()`; and clicking `"Add Note"` opens `Handoff` then triggers `dismiss()` which restores focus back to the closing `SettingsModal` trigger before `Handoff` traps focus. Also `commandOpen` / `handoffNoteOpen` do not dismiss prior active toasts.
- **Recommended Fix:** Keep the `role="status" aria-live="polite"` node persistently mounted; call `restoreFocusIfInsideToast()` before swapping `toast.id` and skip restoring onto closing overlays; dismiss stale toasts when opening `CommandPalette` or `Handoff`.

### 3.4 Keyboard, Focus & Timing Barriers (`TodayTab`, `LogTab`, `CoachTab`, `TrendsTab`, `Modals`)
- **Severity:** High
- **Category:** Accessibility
- **Location:** `src/components/LogTab.tsx:49, 587, 591, 956-969, 1104, 1218, 1258`, `src/components/TodayTab.tsx:690, 1212-1232, 1491`, `src/components/CoachTab.tsx:367, 542-552, 876`, `src/components/TrendsTab.tsx:755-846`, `src/components/ExpressiveControls.tsx:206`, `src/components/ErrorBoundary.tsx:133, 148`, `src/components/ModalsAndCommandBar.tsx:445-456`
- **Issue:**
  - **Timing & Focus in `LogTab`:** `INLINE_UNDO_DURATION_MS = 3000` cuts off screen-reader announcements mid-sentence; `line 587` focuses `"More"` instead of Delete/Undo on expiring rows; `confirmClear` (`line 1104`) breaks `Tab`/arrow navigation behind open menu; `line 1218` leaks stale `'last'` target ref; `line 591` focuses disabled filter chips when empty; empty `"All"` chip is `~39px` wide (`< 44px`).
  - **Focus drops in `TodayTab` & `CoachTab`:** `AttachToEntryCard:690` sets `disabled={savedFeedback}`, dropping focus to `body` before the 1800ms restore check (`line 1333`); `[i]` rings clip against `.wb-latest-emotion-surface { overflow: hidden }` (`line 1491` also hints `Alt+I` with no global key listener); `CoachTab` `New Thread` unmounts its focused button without transferring focus to `#coach-composer-input`, `disabled={isSending}` drops focus on mobile keyboards, and `ttsNotice` Dismiss (`line 876`) is `< 44px`.
  - **`30D` Trends keyboard parity:** Only 7 of 30 days are reachable via keyboard in `30D` mode (`TrendsTab:785`), and the `sr-only` table omits Sleep/HRV/Steps/Tags.
  - **Conflicting & AAA violations:** `TopUtilityBar` Settings `ExpressiveIconButton` (`App.tsx:493`) carries both `aria-pressed` and `aria-expanded`; `ErrorBoundary` buttons (`133, 148`) hardcode `focus-visible:outline-2` overriding `3px` AAA `--focus-ring-width`; `WearablesTab` (`759`) & `AccountIdentityBillingTab` (`1194`) `role="radiogroup"` controls omit arrow-key navigation; `Account`/`Wearables` disclosures omit `aria-controls`; repeated `Select`/`Connect`/`Receipt` buttons omit item names in `aria-label`.
- **Recommended Fix:** Extend `LogTab` undo to `5–6s`, fix `confirmClear` focus/tabbing, target delete actions & `All` fallback focus; swap `disabled` for `aria-disabled` on `AttachToEntryCard` & `CoachComposerForm`; focus composer on `New Thread`; pad `ttsNotice` Dismiss to `44×44px`; add 7-day paging + full `sr-only` columns in Trends; remove `outline-2` overrides and `aria-pressed`+`aria-expanded` conflict.

### 3.5 `Pattern Assist`, `Quiet Cues`, `Focus Mode`, `Calm Mode` & `Forced Colors` gaps
- **Severity:** Medium
- **Category:** Accessibility
- **Location:** `src/components/CompactEmotionMatrix.tsx:22-51, 317-324, 785-848`, `src/components/WearablesTab.tsx:720-733`, `src/components/SomaticPlayers.tsx:1293-1310, 1380, 1506`, `src/index.css:3226, 4366-4426`, `src/components/SettingsModal.tsx:1301`, `src/components/HelpSupportTab.tsx:169-190`, `src/components/HelpLegalAboutTab.tsx:287, 341`
- **Issue:**
  1. `CompactEmotionMatrix` (`785–848`) emits 4 separate `role="grid"` widgets sharing 1 tabstop (3 grids have 0 tabbable cells) and hides `q.badge` (`High+`, `Calm+`, `Low−`, `High−`) in `Pattern Assist` mode with faint `opacity-[0.07]` active tile patterns.
  2. `WearablesTab:720–733` shows `Soothing Breathing Haptics` un-muted under `Quiet Cues` (`SomaticPlayers` `VoicePanicAnchorOverlay` omits phase audio cues and mutates two `aria-live="polite"` regions simultaneously on 14s boundaries).
  3. `@media (forced-colors: active)` lacks borders on inactive `.wb-capsule-tab`, unselected `.wb-emotion-tile`, `.wb-latest-emotion-card`, `ExpressiveButton[selected]`, and `ExpressiveChip[aria-pressed="true"]`.
  4. `SettingsModal:1301` describes `focusMode` as keeping one Settings accordion open, yet single-open is enforced in all modes.
  5. `HelpSupportTab` `whitespace-nowrap` on crisis links crowds around `470px` in Reading Comfort; `HelpLegalAboutTab` uses `aria-expanded` on dialog trigger (`287`) and `<p>` as dialog heading (`341`).
- **Recommended Fix:** Consolidate matrix `role="grid"` / `role="group"` cleanly and surface `Pattern Assist` text codes; annotate Quiet Cues consistently across `WearablesTab` + unify live cues in Panic Anchor; expand `@media (forced-colors: active)` rules; fix `HelpLegalAboutTab` dialog trigger/heading roles.

---

## Dimension 4: Performance, Architecture & Code Health

### 4.1 Oversized monolithic components & duplicate helpers
- **Severity:** Low
- **Category:** Performance
- **Location:** `src/App.tsx` (2,171 lines), `src/components/TodayTab.tsx` (1,726 lines), `src/components/AccountIdentityBillingTab.tsx` (1,605 lines), `src/components/SomaticPlayers.tsx` (1,565 lines), `src/components/SettingsModal.tsx` (1,476 lines), `src/components/LogTab.tsx` (1,464 lines), `src/components/ModalsAndCommandBar.tsx` (1,377 lines), `src/index.css` (4,516 lines)
- **Issue:** Core workflows (`ToastHost`, `TopUtilityBar`, storage persistence queue, and Phone Handoff modal inside `App.tsx`; Accessibility tab inside `SettingsModal.tsx`; Receipt modal + Profile/Password/Billing inside `AccountIdentityBillingTab.tsx`) inflate bundle chunks and couple unrelated state trees. `App.tsx:125-141` places ES `import` statements mid-file after executable functions. `useDragToScroll.ts` (`lines 587–592`) repeats unreachable branches from `lines 569–574`; `accountStorage.ts` and `wearablesStorage.ts` duplicate `safeReadStorage`/`safeWriteStorage`; `useDragToScroll.ts` and `useViewportEdgeRecession.ts` duplicate `safePrefersReducedMotion`.
- **Recommended Fix:** Split `ToastHost`, `TopUtilityBar`, `useWellbePersistence`, `AccessibilityTab`, and `ReceiptPreviewModal` into dedicated modules, hoist `App.tsx` imports, and consolidate shared storage/motion utilities.

### 4.2 Idle `useViewportEdgeRecession` DOM MutationObserver, `useDragToScroll` selection lock & render-time layout read
- **Severity:** Medium
- **Category:** Performance
- **Location:** `src/hooks/useViewportEdgeRecession.ts:83-447`, `src/hooks/useDragToScroll.ts:650`, `src/App.tsx:1732`, `src/index.css:4027-4031`, `src/components/LogTab.tsx:1133`
- **Issue:**
  1. `data-edge-recede` is never attached to any element (`CompactEmotionMatrix` defaults `recedeQuadrants = false`), so `useViewportEdgeRecession` maintains a `subtree: true` `MutationObserver` on `<main>` scanning every DOM mutation across all tabs solely to toggle top/bottom edge veils.
  2. `.drag-scroll-surface` on `.wb-app-root` applies `user-select: none` globally (`index.css:4027–4031`) instead of only during an active drag (`body.is-drag-scrolling`), inhibiting native text selection in non-`.select-text` cards.
  3. `LogTab.tsx:1133` calls `menuTriggerRef.current?.getBoundingClientRect()` directly inside render.
- **Recommended Fix:** Replace the dead recession observer with a lightweight scroll-veil observer (or attach `data-edge-recede` where intended); scope `user-select: none` strictly to `body.is-drag-scrolling`; move menu rect measurement into `useLayoutEffect`.

### 4.3 Unused dependency, dead CSS selectors/tokens, unused exports & runtime telemetry
- **Severity:** Low
- **Category:** Performance
- **Location:** `package.json:26`, `src/index.css:28-67, 109-632, 1022-1032`, `src/types/wellbe.ts`, `src/data/appMeta.ts:33`, `src/data/wellbeData.ts:498`, `src/main.tsx:3, 16`, `src/utils/{analytics,accountStorage,wearablesStorage}.ts`
- **Issue:**
  - `react-is` (`^19.0.1`) in `package.json` has `0` direct imports across `src/`/`server.ts` (verify peer requirement or prune alongside updating lockfile/deps cleanly).
  - Unused CSS class `.scroll-fade-x` (`index.css:1022–1032`) and 8 unused tokens (`--z-base`, `--z-fab`, `--surface-elevated`, `--accent-primary-hover`, `--settings-tab-active-bg`, `--settings-tab-active-fg`, `--settings-tab-active-border`, `--bio-mint-ring`).
  - Unused exports (`WindowBiometric`, `ProtocolType`, `DAY_WINDOWS`, `APP_RELEASE_LABEL`, `ReleaseNoteEntry`, `LegalDocumentSection`, `RankedDriver`, `BucketDistribution`, `scoreToStateLabel`, `TherapistSummaryOptions`, `SYNC_FREQUENCY_*`, `sanitizeHandle`, `formatPhoneDisplay`, `getInitials`, `isValidPhone`, `generateSixDigitCode`), import-time `DEFAULT_SETTINGS.watchLastSync` (`wellbeData.ts:498`), duplicate persisted a11y booleans in `wellbe_v1_settings`, and `<SpeedInsights />` localhost `404` requests.
- **Recommended Fix:** Remove dead CSS/exports, lazily stamp `watchLastSync`, align `appMeta.ts:33` (`"5-second"`), and gate `<SpeedInsights />` to Vercel hosts.

---

## Dimension 5: High-Impact UX Iteration Opportunities

1. **Zero-Guilt Calibrated Burnout Telemetry (`BurnoutGauge`, `TrendsTab`, `WearablesTab`)**
   - *Category:* `UX Iteration` | *Locations:* `src/components/BurnoutGauge.tsx:187`, `src/utils/analytics.ts:291-339`, `src/components/WearablesTab.tsx:720-733`
   - Eliminate the misleading `"Energy Reserve Gauge"` inversion (use `"Strain & Load Index"` or show `100 - burnoutScore` when titled Energy Reserve), display `— / 100 · Uncalibrated` on empty datasets, exclude paused wearable sensors cleanly, and add a compact 1-line `"Drivers: Sleep · RHR · Mood"` breakdown pill plus actual gentle `navigator.vibrate` breathing taps when enabled.
2. **Continuous Panic Sanctuary & Eyes-Closed Voice Guidance (`VoicePanicAnchorOverlay`, `ProtocolPlayerModal`)**
   - *Category:* `UX Iteration` | *Locations:* `src/components/SomaticPlayers.tsx:1293-1520`
   - Add spoken `Inhale / Hold / Exhale` cadence cues alongside the 14s grounding phrases, include a `"Restart"` reset and discreet `988` support shortcut inside the sanctuary, unify `"Unmute for this session"` across both channels, and surface a low-friction 1-tap post-session `"How do you feel now?"` check-in.
3. **Inline Note/Tag Editing Without Re-Logging (`TodayTab`, `LogTab`)**
   - *Category:* `UX Iteration` | *Locations:* `src/components/TodayTab.tsx:1465-1565`, `src/components/LogTab.tsx:155-330`
   - Once the 5s `AttachToEntryCard` closes, let users click `"Add note / tag"` inside Today's `[i]` disclosure or directly on any `MoodLogRow` instead of deleting and re-logging. Pair this with a subtle 3-stop Today arc inside `[i]` (e.g., `Morning: Tired → Midday: Steady → Now: Calm`).
4. **Search, Context-Tag Filter & Relaxed 6s Undo Bar (`LogTab`)**
   - *Category:* `UX Iteration` | *Locations:* `src/components/LogTab.tsx:49, 1000-1035, 1250-1305`
   - Add quick keyword/tag search and a `5–6s` Undo period (pausing countdown on focus/hover) so screen-reader and motor-impaired users never race the `3s` deletion timer.
5. **30-Day Keyboard Day Scrubber & Chart Explainability (`TrendsTab`)**
   - *Category:* `UX Iteration` | *Locations:* `src/components/TrendsTab.tsx:727-846`
   - Add `Prev 7D / Next 7D` paging to the Trends day selector strip when `30D` is active, complete the `sr-only` table with Sleep/HRV/Steps/Tags, and add quiet micro-legends explaining `1–5` Y-axis mood anchors and the dashed window-average reference line.
6. **One-Tap Protocol Launch Pills & Offline Grounded Coach Fallback (`CoachTab`)**
   - *Category:* `UX Iteration` | *Locations:* `src/components/CoachTab.tsx:270-360, 621-670`
   - Convert mentioned protocol titles inside Coach replies (`"4-7-8 Calm Breathing"`, `"Voice Panic Anchor"`, etc.) into one-tap launch chips, keep compact prompt chips scrollable above the composer, and fall back gracefully to a local grounded-analytics summary + `"Retry"` control when `/api/coach` is unreachable or unconfigured.
7. **Routine Completion Status, Safe Deletion & Builder Ergonomics (`RoutinesTab`, `ModalsAndCommandBar`)**
   - *Category:* `UX Iteration` | *Locations:* `src/components/RoutinesTab.tsx:550-665`, `src/components/ModalsAndCommandBar.tsx:403-660, 1093`
   - Show a gentle `"Done today"` check badge on completed routines (kept guilt-free in Calm Mode), add Undo toast on routine delete, honor configured `resetDurationMin` in `CommandPalette` launches, and add step reordering + calendar-sorted weekdays in `RoutineBuilderModal`.

---

## Prioritized Action Plan

### 1. Quick Wins (Under 15 Minutes Each)
1. **Fix Dark + Calm RULER solid/ink tokens** (`src/index.css:359–407`) to restore `>= 5.8:1` contrast (Critical).
2. **Fix `LogTab` unmount delete flush & `587` fallback button selector & `confirmClear` `Tab`/`last` leak** (`src/components/LogTab.tsx:635–640, 587, 1104, 1218`) (Critical/High).
3. **Restore `.wb-capsule-tab` `36px` min-width under `@container capsule-dock (max-width: 332px)`** (`src/index.css:3444`) & **hide dock when `html[data-keyboard-open="true"]`** (`src/index.css:992` + `ExpandingCapsuleDock.tsx`) (High).
4. **Fix Dark + Reduce Transparency dock border `!important` override & High-Contrast `--chart-grid` opacities** (`src/index.css:517, 614, 3168–3181`) (High).
5. **Fix `WearablesTab` paused tile contrast (`opacity-60` -> solid `--ink-muted`) & `Soothing Breathing Haptics` Quiet Cues notice** (`src/components/WearablesTab.tsx:468–530, 720–733`) (High).
6. **Raise `QuickCheckInSheet` scrollable grid breakpoint (`540px` -> `620px`) & lock `SomaticPlayers` slider under Quiet Cues with `min-h-[44px]`** (`src/index.css:2526`, `src/components/SomaticPlayers.tsx:265–282, 389`).
7. **Add JSON plain-object guard in `index.html:39`**, **fix `server.ts:122` error copy** (`"Settings > Secrets"`), **remove `focus-visible:outline-2` in `ErrorBoundary.tsx`**, and **lower `.wb-emotion-tile:focus-visible` `z-index` below `20`** (`src/index.css:889`).

### 2. Core Stability & Bug Fixes
1. **Pause-aware & Empty-safe `computeAnalytics` (`src/utils/analytics.ts`, `BurnoutGauge.tsx`, `TrendsTab.tsx`):** Exclude paused wearable sensors from `burnoutScore`/`burnoutGuidance`/correlations, replace hardcoded `20/100` empty state with `— / 100 · Uncalibrated`, gate biometric charts on `hasBiometricData`, and fix `"Energy Reserve Gauge"` inverted naming.
2. **`ToastHost` Persistent Live Region & Focus Safety (`src/App.tsx`):** Keep `role="status"` mounted, call `restoreFocusIfInsideToast()` before toast replacement, prevent `"Add Note"` focus bounce into closing `SettingsModal`, dismiss toasts cleanly on `CommandPalette`/`Handoff`, and resolve `isModalOverlayBlockingToday` + `lastTapByEmotionRef` races with `QuickCheckInSheet` & `TodayTab`.
3. **`TodayTab` `AttachToEntryCard` & `CoachTab` Lifecycle Hardening:** Clear draft refs immediately on `handleSaveDetails`, swap HTML `disabled` for `aria-disabled` on both `"Attach to Entry"` and `CoachComposerForm`, validate `/api/coach` non-empty payloads without persisting `isError` bubbles, restore focus cleanly on `"New Thread"`, and provide offline/retry fallback.
4. **Somatic Audio & Voiceover Hardening (`soothingAmbientEngine.ts`, `voiceover.ts`, `SomaticPlayers.tsx`):** Clear/stop queued oscillators on `pause()` + wire `ctx.onstatechange`; propagate caller `AbortSignal`s + shorten TTS timeout + disallow male fallback voices; add breathing phase cues & unified live region in `VoicePanicAnchorOverlay`; fix `Skip` vs `Next Step` duplication.
5. **Vercel Serverless Entrypoint & Storage Sanitization (`server.ts`, `vercel.json`, `storage.ts`, `accountStorage.ts`, `seedData.ts`):** Wire `api/coach.ts` + `api/tts.ts` + Node/erasable TS config; bound persisted arrays, derive corrupt timestamps from `dateKey`, surface avatar quota errors, and stabilize single-anchor midnight `seedData`.

### 3. Polish & High-Impact Iterations
1. **Full Accessibility & Visual Token Parity:** Raise `BurnoutGauge` `0.32` arc opacity, `.wb-latest-emotion-info-btn`, `TrendsTab` `<Bar>` / `<ReferenceLine>`, carousel dots, and `LogTab` Undo timing (`5–6s`); complete `@media (forced-colors: active)` border rules; fix `Pattern Assist` quadrant codes (`High+`/`Calm+`) & `CompactEmotionMatrix` `role="grid"`/`tabIndex` architecture; fix `NudgesModal` DND labels & `.wb-prose` `<pre>` / Coach alignment; implement `30D` keyboard week-scrubber & full `sr-only` columns.
2. **GPU Motion & Scroll Engine Cleanup:** Convert dock active pill width, carousel dots, and `TodayTab` pre-`rAF` flicker cleanly; remove `SettingsModal` drag translation under `reduceMotion`; wait for `transitionend` in accordion jump-scrolls; clean up `useViewportEdgeRecession` dead observer & `useDragToScroll` global `user-select: none` / `offsetHeight` reflow.
3. **Architecture Refactor & UX Upgrades:** Split `App.tsx`, `SettingsModal.tsx`, and `AccountIdentityBillingTab.tsx`; deploy Coach one-tap protocol launch pills, Panic Anchor `988`/restart/post-check-in flow, Today `[i]` inline note/tag editing & 3-stop trajectory, Log search/tag filtering, and genuine `navigator.vibrate` wrist breathing haptics.
