# Run 2026-11-13T23-49-14-784Z-org-chromium-webapk-a5c5d5d90ba07bc01-v2

2026-11-13T23:49:14.783Z → 2026-11-13T23:49:33.208Z · SM-S918U · Android 17 (API 37)

**Outcome:** ok

## The crown invariant

- display 0 before: `Window{5a0faf5 u0 com.instagram.android/com.instagram.mainactivity.InstagramMainActivity}` / `ActivityRecord{90292466 u0 com.instagram.android/com.instagram.mainactivity.InstagramMainActivity t5197}`
- display 0 after the action phase: `null` / `ActivityRecord{200684632 u0 com.android.chrome/org.chromium.chrome.browser.webapps.SameTaskWebApkActivity t5217}`
- display 0 after teardown: `Window{89a17ce u0 com.android.chrome/org.chromium.chrome.browser.webapps.SameTaskWebApkActivity}` / `ActivityRecord{200684632 u0 com.android.chrome/org.chromium.chrome.browser.webapps.SameTaskWebApkActivity t5217}`
- display 0 window identical in every sample: **NO**
- attributable to this run: **yes** (0 unexplained, 1 concurrent with owner activity)
- control samples changed: NO · run-level comparison changed: yes
- structural checks: 0 display-0 input calls, 0 launches without --display, app resumed on display 0: NO
- system focus pointer: 0 → 150 → 0
- focus changes during actions: launch

## Every action, and the tier that ran it

| # | action | tier | ok | display | detail |
|---|---|---|---|---|---|
| 1 | capture (display-zero-before) | observe | yes | 0 | `01-display-zero-before.png` 1080x2316 2291308 B |
| 2 | launch (launch org.chromium.webapk.a5c5d5d90ba07bc01_v2) | virtual | yes | 150 | launch org.chromium.webapk.a5c5d5d90ba07bc01_v2 |
| 3 | read-state (state-after-launch) | observe | yes | 150 | state-after-launch |
| 4 | capture (launched) | virtual | yes | 150 | `02-launched.png` 720x1280 413424 B |
| 5 | swipe (scroll) | virtual | yes | 150 | scroll |
| 6 | capture (after-scroll) | virtual | yes | 150 | `03-after-scroll.png` 720x1280 412047 B |
| 7 | tap (center-tap) | virtual | yes | 150 | center-tap |
| 8 | capture (after-tap) | virtual | yes | 150 | `04-after-tap.png` 720x1280 413424 B |
| 9 | back (back) | virtual | yes | 150 | back |
| 10 | capture (display-zero-after) | observe | yes | 0 | `05-display-zero-after.png` 1080x2316 485598 B |

Tier counts: **observe** 3 · **virtual** 7

## Battery

- 18.2 s of run
- measure: 0 mAh (charge-counter)
- charge counter delta: 0 µAh · charging: NO · level delta: 0%
- batterystats drain delta: 0 mAh

## Disruption report

- owner at start: active (wakefulness=Awake)
- display-0 touches: 2
  - capture display 0 (before) — read-only screencap of the default display; changes nothing on screen
  - capture display 0 (after) — read-only screencap of the default display; proves the app under test is not on it
- churn moments (allowed): overlay-create, overlay-teardown
- forbidden touches: 1

## Teardown

- overlay setting after: `null`
- displays after: [0] (expected [0])
- residue: NO · attempt(s): 1

## Limits stated by this run

- the virtual display is invisibility, not isolation: same user, same app data, same accounts
- display-0 focus is sampled before and after each action, not continuously
- the system moved input focus to the overlay (mTopFocusedDisplayId 0 -> 150). Touch on display 0 is not affected; a hardware keyboard would type into the overlay while it exists.

