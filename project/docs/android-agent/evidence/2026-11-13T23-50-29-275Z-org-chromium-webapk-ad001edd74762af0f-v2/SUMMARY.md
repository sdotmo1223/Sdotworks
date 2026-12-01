# Run 2026-11-13T23-50-29-275Z-org-chromium-webapk-ad001edd74762af0f-v2

2026-11-13T23:50:29.275Z → 2026-11-13T23:50:47.989Z · SM-S918U · Android 17 (API 37)

**Outcome:** FAILED

## The crown invariant

- display 0 before: `Window{7b89568 u0 com.whatsapp/com.whatsapp.Conversation}` / `ActivityRecord{195221645 u0 com.whatsapp/.Conversation t5290}`
- display 0 after the action phase: `Window{6a8541a u0 com.sec.android.app.launcher/com.sec.android.app.launcher.activities.LauncherActivity}` / `ActivityRecord{8426534 u0 com.sec.android.app.launcher/.activities.LauncherActivity t4783}`
- display 0 after teardown: `Window{7b89568 u0 com.whatsapp/com.whatsapp.Conversation}` / `ActivityRecord{195221645 u0 com.whatsapp/.Conversation t5290}`
- display 0 window identical in every sample: **NO**
- attributable to this run: **NO** (4 unexplained, 0 concurrent with owner activity)
- control samples changed: NO · run-level comparison changed: NO
- structural checks: 0 display-0 input calls, 0 launches without --display, app resumed on display 0: NO
- system focus pointer: 0 → 152 → 0
- focus changes during actions: launch, capture, back, capture

## Every action, and the tier that ran it

| # | action | tier | ok | display | detail |
|---|---|---|---|---|---|
| 1 | capture (display-zero-before) | observe | yes | 0 | `01-display-zero-before.png` 1080x2316 757004 B |
| 2 | launch (launch org.chromium.webapk.ad001edd74762af0f_v2) | virtual | yes | 152 | launch org.chromium.webapk.ad001edd74762af0f_v2 |
| 3 | read-state (state-after-launch) | observe | yes | 152 | state-after-launch |
| 4 | capture (launched) | virtual | yes | 152 | `02-launched.png` 720x1280 667462 B |
| 5 | swipe (scroll) | virtual | yes | 152 | scroll |
| 6 | capture (after-scroll) | virtual | yes | 152 | `03-after-scroll.png` 720x1280 667462 B |
| 7 | tap (center-tap) | virtual | yes | 152 | center-tap |
| 8 | capture (after-tap) | virtual | yes | 152 | `04-after-tap.png` 720x1280 667339 B |
| 9 | back (back) | virtual | yes | 152 | back |
| 10 | capture (display-zero-after) | observe | yes | 0 | `05-display-zero-after.png` 1080x2316 289565 B |

Tier counts: **observe** 3 · **virtual** 7

## Battery

- 18.5 s of run
- measure: 0 mAh (charge-counter)
- charge counter delta: 0 µAh · charging: NO · level delta: -1%
- batterystats drain delta: 40 mAh

## Disruption report

- owner at start: active (wakefulness=Awake)
- display-0 touches: 2
  - capture display 0 (before) — read-only screencap of the default display; changes nothing on screen
  - capture display 0 (after) — read-only screencap of the default display; proves the app under test is not on it
- churn moments (allowed): overlay-create, overlay-teardown
- forbidden touches: 4

## Teardown

- overlay setting after: `null`
- displays after: [0] (expected [0])
- residue: NO · attempt(s): 1

## Limits stated by this run

- the virtual display is invisibility, not isolation: same user, same app data, same accounts
- display-0 focus is sampled before and after each action, not continuously
- the system moved input focus to the overlay (mTopFocusedDisplayId 0 -> 152). Touch on display 0 is not affected; a hardware keyboard would type into the overlay while it exists.

