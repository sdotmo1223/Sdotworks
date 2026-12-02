# File index

Every file in `project/`, so a file can be requested or sliced without opening the
repository. Line counts are exact at the time of packaging. Regenerate with
`python tools/build-file-index.py` after adding files.

Tiers come from `how-to-send-this-to-an-agent.md`: **T0** paste first, **T1** paste when
the conversation narrows to that area, **T2** paste source deliberately, **T3** reference
only — read it if the question is specifically about it.


## `project/ (top level)/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `.gitignore` | - | 1 | T3 |
| `AGENTS.md` | 341 | 30 | T0 |
| `BRIEF.md` | 87 | 5 | T1 |
| `COLLECTION.md` | 304 | 16 | T2 |
| `FAILURES.md` | 244 | 12 | T1 |
| `HANDOFF.md` | 1367 | 76 | T1 |
| `MONITOR.md` | 413 | 24 | T2 |
| `PLAN-WEEK.md` | 382 | 20 | T3 |
| `PLAN.md` | 195 | 9 | T3 |
| `README.md` | 305 | 18 | T1 |
| `REPORT.md` | 254 | 14 | T2 |
| `REVIEW.md` | 233 | 13 | T2 |
| `TASKS.md` | 215 | 14 | T3 |
| `eslint.config.mjs` | 56 | 2 | T3 |
| `lga-board.png` | - | 34 | T3 |
| `package-lock.json` | 2708 | 88 | T3 |
| `package.json` | 22 | 1 | T3 |
| `watch-board.png` | - | 51 | T3 |
| `watch-sheet.png` | - | 53 | T3 |
| `wrangler.toml` | 42 | 2 | T3 |

## `project/.github/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `.github/workflows/deploy.yml` | 184 | 9 | T3 |
| `.github/workflows/sweep.yml` | 216 | 10 | T3 |

## `project/android/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `android/.gitignore` | - | 0 | T3 |
| `android/README.md` | 100 | 5 | T3 |
| `android/agent/README.md` | 196 | 12 | T3 |
| `android/agent/cli.mjs` | 225 | 10 | T3 |
| `android/agent/config/apps.json` | 20 | 1 | T3 |
| `android/agent/example/isolation-smoke.mjs` | 78 | 4 | T3 |
| `android/agent/lib/actions.mjs` | 211 | 9 | T3 |
| `android/agent/lib/adb.mjs` | 156 | 5 | T3 |
| `android/agent/lib/battery.mjs` | 81 | 4 | T3 |
| `android/agent/lib/device.mjs` | 287 | 11 | T3 |
| `android/agent/lib/display.mjs` | 354 | 13 | T3 |
| `android/agent/lib/guard.mjs` | 79 | 3 | T3 |
| `android/agent/lib/isolation.mjs` | 142 | 6 | T3 |
| `android/agent/lib/png.mjs` | 70 | 3 | T3 |
| `android/agent/lib/policy.mjs` | 82 | 3 | T3 |
| `android/agent/lib/probe.mjs` | 206 | 10 | T3 |
| `android/agent/lib/report.mjs` | 117 | 6 | T3 |
| `android/agent/lib/scrcpydisplay.mjs` | 390 | 13 | T3 |
| `android/agent/lib/session.mjs` | 448 | 18 | T3 |
| `android/agent/lib/stop.mjs` | 138 | 6 | T3 |
| `android/agent/lib/util.mjs` | 41 | 1 | T3 |
| `android/agent/test/01-probe.mjs` | 60 | 4 | T3 |
| `android/agent/test/02-display.mjs` | 158 | 10 | T3 |
| `android/agent/test/03-guard.mjs` | 51 | 3 | T3 |
| `android/agent/test/04-capture.mjs` | 47 | 4 | T3 |
| `android/agent/test/05-actions.mjs` | 63 | 4 | T3 |
| `android/agent/test/06-teardown.mjs` | 77 | 4 | T3 |
| `android/agent/test/07-stop.mjs` | 64 | 5 | T3 |
| `android/agent/test/08-tiers-isolation.mjs` | 119 | 8 | T3 |
| `android/agent/test/09-scrcpy-backend.mjs` | 40 | 2 | T3 |
| `android/agent/test/fake-adb.mjs` | 417 | 17 | T3 |
| `android/agent/test/fixtures/real-2026-11-13.txt` | 45 | 15 | T3 |
| `android/agent/test/fixtures/screencap-stub-79.txt` | 2 | 0 | T3 |
| `android/agent/test/harness.mjs` | 81 | 3 | T3 |
| `android/agent/test/live.mjs` | 230 | 12 | T3 |
| `android/agent/test/red.mjs` | 203 | 8 | T3 |
| `android/agent/test/run-all.mjs` | 34 | 1 | T3 |
| `android/app/build.gradle` | 33 | 1 | T3 |
| `android/app/src/main/AndroidManifest.xml` | 25 | 1 | T3 |
| `android/app/src/main/assets/board.json` | 345 | 7 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/BaseDesign.java` | 125 | 4 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/Board.java` | 96 | 4 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/BoardDay.java` | 26 | 1 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/BoardView.java` | 92 | 3 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/Design.java` | 15 | 0 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/FareRow.java` | 32 | 1 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/Fmt.java` | 40 | 1 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/Insets.java` | 13 | 0 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/MainActivity.java` | 110 | 4 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/Type.java` | 19 | 1 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/designs/Flap.java` | 143 | 6 | T3 |
| `android/app/src/main/java/com/freebuff/gowild/designs/Grid.java` | 116 | 5 | T3 |
| `android/app/src/main/res/values/themes.xml` | 13 | 1 | T3 |
| `android/build-apk.sh` | 93 | 3 | T3 |
| `android/build.gradle` | 5 | 0 | T3 |
| `android/gradle.properties` | 9 | 0 | T3 |
| `android/settings.gradle` | 18 | 0 | T3 |
| `android/shots/design-1.png` | - | 182 | T3 |
| `android/shots/design-3.png` | - | 183 | T3 |

## `project/collector/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `collector/collect.mjs` | 894 | 43 | T3 |
| `collector/cookies.mjs` | 51 | 2 | T3 |
| `collector/parse.mjs` | 297 | 14 | T2 |

## `project/docs/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `docs/android-agent/ACCEPTANCE.md` | 85 | 6 | T3 |
| `docs/android-agent/DISRUPTION-REPORT.md` | 65 | 4 | T3 |
| `docs/android-agent/PHASE-0.md` | 82 | 4 | T3 |
| `docs/android-agent/evidence/2026-11-13T23-49-14-784Z-org-chromium-webapk-a5c5d5d90ba07bc01-v2/SUMMARY.md` | 63 | 3 | T3 |
| `docs/android-agent/evidence/2026-11-13T23-50-29-275Z-org-chromium-webapk-ad001edd74762af0f-v2/SUMMARY.md` | 63 | 3 | T3 |
| `docs/android-agent/evidence/2026-11-20T13-32-14-148Z-com-vali98-chatterui/SUMMARY.md` | 66 | 4 | T3 |
| `docs/android-agent/evidence/2026-11-20T13-38-43-346Z-com-vali98-chatterui/SUMMARY.md` | 66 | 3 | T3 |
| `docs/android-agent/evidence/OBSERVED-RED.md` | 119 | 5 | T3 |
| `docs/android-agent/evidence/first-live-look-2026-11-13/ACCEPTANCE.md` | 128 | 5 | T3 |
| `docs/android-agent/evidence/live-2026-11-13T15-17-25-141Z/ACCEPTANCE.md` | 125 | 5 | T3 |
| `docs/android-agent/evidence/live-2026-11-13T15-17-25-141Z/forced-throw/SUMMARY.md` | 57 | 3 | T3 |
| `docs/android-agent/evidence/live-2026-11-13T15-17-25-141Z/smoke/SUMMARY.md` | 64 | 3 | T3 |
| `docs/design-2026-11-12/live-baseline.png` | - | 177 | T3 |
| `docs/design-2026-11-12/live-fold.png` | - | 185 | T3 |
| `docs/design-2026-11-12/live-rows.png` | - | 191 | T3 |
| `docs/design-2026-11-12/phone-token-page.png` | - | 177 | T3 |
| `docs/design-2026-11-12/pin-bar-on-s23.png` | - | 198 | T3 |
| `docs/design-2026-11-12/pwa-installed-standalone.png` | - | 264 | T3 |
| `docs/design-2026-11-12/updates-populated.png` | - | 245 | T3 |
| `docs/ui-reel/NOTES.md` | 64 | 4 | T3 |
| `docs/ui-review/BLEND.md` | 143 | 9 | T3 |
| `docs/ui-review/BRIEF.md` | 409 | 24 | T3 |
| `docs/ui-review/DATA-CODE.md` | 3191 | 142 | T3 |
| `docs/ui-review/UI-CODE.md` | 2014 | 111 | T3 |
| `docs/ui-review/blend-drafts.html` | 457 | 24 | T3 |

## `project/src/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `src/alerts.mjs` | 228 | 9 | T3 |
| `src/attempt.mjs` | 45 | 2 | T3 |
| `src/board.js` | 315 | 15 | T2 |
| `src/briefing.mjs` | 98 | 4 | T3 |
| `src/dispatch.mjs` | 85 | 4 | T3 |
| `src/frequency.js` | 43 | 2 | T3 |
| `src/health.mjs` | 82 | 4 | T3 |
| `src/heatmap.mjs` | 53 | 2 | T3 |
| `src/history.js` | 104 | 4 | T3 |
| `src/index.js` | 1045 | 48 | T2 |
| `src/ledger.mjs` | 160 | 6 | T3 |
| `src/liveness.mjs` | 82 | 4 | T3 |
| `src/obslog.mjs` | 309 | 12 | T3 |
| `src/outbox.mjs` | 358 | 15 | T2 |
| `src/policy.mjs` | 156 | 7 | T3 |
| `src/pricing.mjs` | 260 | 11 | T3 |
| `src/push.mjs` | 333 | 15 | T3 |
| `src/pwa-icons.mjs` | 7 | 14 | T3 |
| `src/reel/data.mjs` | 170 | 6 | T3 |
| `src/reel/index.mjs` | 92 | 6 | T3 |
| `src/reel/mine.mjs` | 345 | 21 | T3 |
| `src/reel/theirs.mjs` | 408 | 24 | T3 |
| `src/reel/tokens.mjs` | 65 | 3 | T3 |
| `src/render.js` | 2158 | 119 | T3 |
| `src/routes.js` | 256 | 12 | T2 |
| `src/schedule.mjs` | 98 | 4 | T3 |
| `src/settings.mjs` | 86 | 3 | T3 |
| `src/timing.mjs` | 161 | 7 | T3 |
| `src/watch.mjs` | 568 | 23 | T3 |

## `project/test/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `test/acceptance.mjs` | 383 | 18 | T3 |
| `test/all.mjs` | 55 | 2 | T3 |
| `test/attempt.mjs` | 123 | 6 | T3 |
| `test/briefing.mjs` | 119 | 5 | T3 |
| `test/carry.mjs` | 65 | 3 | T3 |
| `test/channel.mjs` | 244 | 10 | T3 |
| `test/dispatch.mjs` | 246 | 10 | T3 |
| `test/doclint.mjs` | 126 | 6 | T3 |
| `test/dry.mjs` | 168 | 8 | T3 |
| `test/fixtures/route.json` | 1 | 0 | T3 |
| `test/freshness.mjs` | 124 | 5 | T3 |
| `test/health.mjs` | 92 | 5 | T3 |
| `test/ledger.mjs` | 126 | 6 | T3 |
| `test/liveness.mjs` | 78 | 4 | T3 |
| `test/merge.mjs` | 75 | 3 | T3 |
| `test/obslog.mjs` | 233 | 10 | T3 |
| `test/outbox.mjs` | 538 | 22 | T3 |
| `test/profiles.mjs` | 73 | 3 | T3 |
| `test/push-stub.mjs` | 75 | 3 | T3 |
| `test/push.mjs` | 183 | 7 | T3 |
| `test/recovery.mjs` | 43 | 2 | T3 |
| `test/reel.mjs` | 166 | 9 | T3 |
| `test/resilience.mjs` | 131 | 6 | T3 |
| `test/rotation.mjs` | 66 | 3 | T3 |
| `test/settings.mjs` | 117 | 5 | T3 |
| `test/shapes.mjs` | 463 | 19 | T3 |
| `test/sink.mjs` | 138 | 6 | T3 |
| `test/stress.mjs` | 1335 | 60 | T3 |
| `test/updates.mjs` | 143 | 8 | T3 |
| `test/watch.mjs` | 566 | 28 | T3 |
| `test/zero.mjs` | 103 | 5 | T3 |

## `project/tools/`

| File | Lines | KB | Tier |
|---|---:|---:|:--:|
| `tools/android-fixture.mjs` | 144 | 5 | T3 |
| `tools/board-fixture.mjs` | 71 | 3 | T3 |
| `tools/capture-cookie.mjs` | 29 | 1 | T3 |
| `tools/doc-lint.mjs` | 182 | 7 | T3 |
| `tools/finish-pipeline.ps1` | 113 | 4 | T3 |
| `tools/headless-probe.mjs` | 79 | 3 | T3 |
| `tools/make-fixture.mjs` | 76 | 3 | T3 |
| `tools/mcp-review.mjs` | 352 | 14 | T3 |
| `tools/phase0-probe.mjs` | 131 | 5 | T3 |
| `tools/phase0b-probe.mjs` | 83 | 4 | T3 |
| `tools/pngdiff.mjs` | 69 | 2 | T3 |
| `tools/recovery-gate.mjs` | 64 | 3 | T3 |
| `tools/render-local.mjs` | 70 | 2 | T3 |
| `tools/render-state.mjs` | 94 | 4 | T3 |
| `tools/replay-test.mjs` | 63 | 3 | T3 |
| `tools/replay-test2.mjs` | 45 | 2 | T3 |
| `tools/route-probe.mjs` | 60 | 2 | T3 |
| `tools/seed-schedule.mjs` | 75 | 2 | T3 |
| `tools/shot.mjs` | 71 | 3 | T3 |
| `tools/shotdiff.mjs` | 23 | 1 | T3 |
| `tools/sink.mjs` | 62 | 2 | T3 |
| `tools/smoke.mjs` | 126 | 6 | T3 |
| `tools/verify-cf-token.ps1` | 36 | 2 | T3 |
| `tools/verify-live.ps1` | 102 | 4 | T3 |
