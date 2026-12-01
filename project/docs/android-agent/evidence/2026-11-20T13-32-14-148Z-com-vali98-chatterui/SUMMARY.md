# Run 2026-11-20T13-32-14-148Z-com-vali98-chatterui

2026-11-20T13:32:14.148Z → 2026-11-20T13:32:37.072Z · SM-S918U · Android 17 (API 37)

**Outcome:** ok

## The crown invariant

- display 0 before: `Window{745df1 u0 com.sec.android.app.launcher/com.sec.android.app.launcher.activities.LauncherActivity}` / `ActivityRecord{113639313 u0 com.sec.android.app.launcher/.activities.LauncherActivity t5375}`
- display 0 after the action phase: `null` / `ActivityRecord{113639313 u0 com.sec.android.app.launcher/.activities.LauncherActivity t5375}`
- display 0 after teardown: `Window{745df1 u0 com.sec.android.app.launcher/com.sec.android.app.launcher.activities.LauncherActivity}` / `ActivityRecord{113639313 u0 com.sec.android.app.launcher/.activities.LauncherActivity t5375}`
- display 0 window identical in every sample: **yes**
- attributable to this run: **yes** (0 unexplained, 0 concurrent with owner activity)
- control samples changed: NO · run-level comparison changed: NO
- structural checks: 0 display-0 input calls, 0 launches without --display, app resumed on display 0: NO
- system focus pointer: 0 → 72 → 0
- focus changes during actions: none

## Every action, and the tier that ran it

| # | action | tier | ok | display | detail |
|---|---|---|---|---|---|
| 1 | capture (display-zero-before) | observe | yes | 0 | `01-display-zero-before.png` 1080x2316 1670986 B |
| 2 | launch (launch com.Vali98.ChatterUI) | virtual | yes | 72 | launch com.Vali98.ChatterUI |
| 3 | read-state (state-after-launch) | observe | yes | 72 | state-after-launch |
| 4 | capture (launched) | virtual | yes | 72 | `02-launched.png` 720x1280 72460 B |
| 5 | swipe (scroll) | virtual | yes | 72 | scroll |
| 6 | capture (after-scroll) | virtual | yes | 72 | `03-after-scroll.png` 720x1280 72460 B |
| 7 | tap (center-tap) | virtual | yes | 72 | center-tap |
| 8 | capture (after-tap) | virtual | yes | 72 | `04-after-tap.png` 720x1280 72460 B |
| 9 | back (back) | virtual | yes | 72 | back |
| 10 | capture (display-zero-after) | observe | yes | 0 | `05-display-zero-after.png` 1080x2316 1671295 B |

Tier counts: **observe** 3 · **virtual** 7

## Battery

- 22.6 s of run
- measure: -2 mAh (batterystats-estimate)
- charge counter delta: 4650 µAh · charging: yes · level delta: 0%
- batterystats drain delta: -2 mAh
- note: device was charging, so the charge counter cannot fall; the batterystats estimate is reported instead
- note: a delta of -2 mAh over 22.6s is at or below the counter's 1 mAh resolution: this run's cost is under the measurable floor, not zero

## Disruption report

- owner at start: active (wakefulness=Awake)
- display-0 touches: 2
  - capture display 0 (before) — read-only screencap of the default display; changes nothing on screen
  - capture display 0 (after) — read-only screencap of the default display; proves the app under test is not on it
- churn moments (allowed): scrcpy-create, scrcpy-teardown
- forbidden touches: 0

## Teardown

- overlay setting after: `?`
- displays after: [0] (expected [0])
- residue: NO · attempt(s): ?

## Limits stated by this run

- the virtual display is invisibility, not isolation: same user, same app data, same accounts
- display-0 focus is sampled before and after each action, not continuously
- text entry is not supported on this tier: the IME binds to the default display, so `input text` never reaches the app
- the system moved input focus to the scrcpy display (mTopFocusedDisplayId 0 -> 72). Touch on display 0 is not affected; a hardware keyboard would type into that display while it exists.

