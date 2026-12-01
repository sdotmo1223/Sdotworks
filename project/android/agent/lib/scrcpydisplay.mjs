// Virtual display via scrcpy's `--new-display`.
//
// Why this backend exists
// -----------------------
// `settings put global overlay_display_devices` (lib/display.mjs) does two things at
// once: it creates a secondary display AND it draws a visible "Overlay #1" window on
// the owner's screen. That is Android's simulate-secondary-display behaviour, not a
// setting we can turn off — scrcpy's author states it directly (issue #5541): the
// developer-options display "keeps an overlay on the main display".
//
// scrcpy's --new-display instead asks the platform for an ordinary virtual display
// (uniqueId `virtual:com.android.shell,2000,scrcpy,<n>`) that display 0 never renders.
// The owner's screen keeps showing whatever they were doing, with no window and no
// display-0 focus change.
//
// Measured on the S23 (2026-11-20, API 37)
// ----------------------------------------
//   * the logical id is not stable — discovered by diffing the display list (observed
//     69); never assume it;
//   * `screencap -d <logical id>` FAILS with an 80-byte text stub. The
//     SurfaceFlinger id from `dumpsys SurfaceFlinger --display-id` is required;
//   * `input -d <logical id> tap ...` works;
//   * `--no-window` is REJECTED together with `--new-display` ("--new-display is
//     incompatible with --no-video") because no-window implies no video, and a new
//     display needs a video sink. A throwaway low-fps recording is the cheapest sink
//     the client accepts, so that is what this backend gives it.
import { spawn, execFile } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readDisplays,
  readFocus,
  readSurfaceFlingerIds,
  displayZeroFingerprint,
  idsOf,
  sameIds,
} from './device.mjs';
import { nowIso, waitFor, oneLine } from './util.mjs';

export const DEFAULT_GEOMETRY = { width: 720, height: 1280, dpi: 320 };

const AGENT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const RUNS_DIR = join(AGENT_ROOT, '.runs');
const PID_FILE = join(RUNS_DIR, 'scrcpy.pid');

// The recording is a sink, not evidence: 2 fps at 100 kbps is a few hundred KB a
// minute and is deleted on teardown.
const SINK_FPS = 2;
const SINK_BITRATE = '100k';

export function resolveScrcpyBin() {
  const candidates = [];
  if (process.env.SCRCPY_BIN) candidates.push(process.env.SCRCPY_BIN);
  // Repo-local copy first (what the harness ships with), then PATH.
  const bundled = join(AGENT_ROOT, '..', '..', 'tools', 'scrcpy');
  if (existsSync(bundled)) {
    for (const entry of readdirSync(bundled, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      candidates.push(join(bundled, entry.name, process.platform === 'win32' ? 'scrcpy.exe' : 'scrcpy'));
    }
  }
  const exe = process.platform === 'win32' ? 'scrcpy.exe' : 'scrcpy';
  candidates.push(exe);
  for (const candidate of candidates) {
    if (candidate === exe || existsSync(candidate)) return candidate;
  }
  return null;
}

export function scrcpyAvailable() {
  return Boolean(resolveScrcpyBin());
}

function run(cmd, args, timeoutMs = 5000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout: timeoutMs }, (error, stdout, stderr) => {
      resolve({ ok: !error, stdout: String(stdout || ''), stderr: String(stderr || ''), error: error ? String(error.message) : null });
    });
  });
}

export class ScrcpyDisplayError extends Error {
  constructor(reason, detail = {}) {
    super(reason);
    this.name = 'ScrcpyDisplayError';
    this.reason = reason;
    this.detail = detail;
  }
}

export function createScrcpyDisplay({
  adb,
  geometry = DEFAULT_GEOMETRY,
  scrcpyBin = resolveScrcpyBin(),
  discoverTimeoutMs = 25000,
  pollMs = 400,
  teardownVerifyMs = 8000,
} = {}) {
  const want = { ...DEFAULT_GEOMETRY, ...geometry };
  let state = null;

  const spec = { width: want.width, height: want.height, dpi: want.dpi };
  const sizeArg = `${spec.width}x${spec.height}/${spec.dpi}`;

  async function listDisplays() {
    return readDisplays(adb);
  }

  function sinkPath() {
    mkdirSync(RUNS_DIR, { recursive: true });
    return join(RUNS_DIR, `sink-${Date.now()}.mkv`);
  }

  function publicState() {
    if (!state) return null;
    return {
      backend: 'scrcpy',
      invisible: true,
      id: state.id,
      sfId: state.sfId,
      sfIdSource: state.sfIdSource,
      name: state.name,
      width: state.width,
      height: state.height,
      spec: sizeArg,
      openedAt: state.openedAt,
      pid: state.pid,
      sink: state.sink,
      baselineDisplays: state.baselineIds,
      focus: {
        before: state.focusBefore,
        after: state.focusAfter,
        displayZeroUnchanged: true,
        topFocusedBefore: state.focusBefore?.topFocusedDisplayId ?? null,
        topFocusedAfter: state.focusAfter?.topFocusedDisplayId ?? null,
      },
    };
  }

  async function open() {
    if (state) return { ok: true, reused: true, ...publicState() };
    if (!scrcpyBin) {
      return { ok: false, refused: true, reason: 'scrcpy-missing', detail: 'set SCRCPY_BIN or place scrcpy under tools/scrcpy/' };
    }

    const before = await listDisplays();
    if (!before.ok) return { ok: false, reason: 'display-list-unreadable', detail: oneLine(before.err) };
    const baselineIds = idsOf(before.displays);
    if (baselineIds.some((id) => id !== 0)) {
      return {
        ok: false,
        refused: true,
        reason: 'extra-displays-already-present',
        displays: baselineIds,
        detail: 'a non-zero display already exists; refusing to add a second ambiguous one. Run the stop switch.',
      };
    }

    const focusBefore = displayZeroFingerprint((await readFocus(adb)).focus);
    const sink = sinkPath();
    const args = [
      '-s', adb.serial,
      `--new-display=${sizeArg}`,
      '--no-audio',
      '--no-window',
      `--max-fps=${SINK_FPS}`,
      `--video-bit-rate=${SINK_BITRATE}`,
      `--record=${sink}`,
    ];

    mkdirSync(RUNS_DIR, { recursive: true });
    let child;
    try {
      child = spawn(scrcpyBin, args, {
        windowsHide: true,
        detached: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env },
      });
    } catch (error) {
      return { ok: false, reason: 'scrcpy-spawn-failed', detail: String(error.message) };
    }

    const log = [];
    child.stdout.on('data', (chunk) => log.push(String(chunk)));
    child.stderr.on('data', (chunk) => log.push(String(chunk)));
    writeFileSync(PID_FILE, `${child.pid}\n`);

    state = { pending: true, pid: child.pid, sink, baselineIds, focusBefore, openedAt: nowIso(), child, log };

    try {
      const appeared = await waitFor(
        async () => {
          const now = await listDisplays();
          const known = new Set(baselineIds);
          const fresh = (now.displays || []).filter((display) => !known.has(display.id));
          return { displays: now.displays, found: fresh[0] || null };
        },
        (value) => Boolean(value.found),
        { timeoutMs: discoverTimeoutMs, pollMs },
      );
      const found = appeared.value?.found;
      if (!found) {
        throw new ScrcpyDisplayError('virtual-display-never-appeared', { log: oneLine(log.join(' ')).slice(0, 600) });
      }

      // The capture id lives in a different space: join on the SurfaceFlinger name.
      const sfAfter = await waitFor(
        async () => {
          const rows = (await readSurfaceFlingerIds(adb)).rows || [];
          const byName = rows.find((row) => row.displayName && row.displayName === found.name) || null;
          const virtualOnly = rows.filter((row) => /Virtual/i.test(row.kind || ''));
          return { byName, virtualOnly };
        },
        (value) => Boolean(value.byName) || value.virtualOnly.length === 1,
        { timeoutMs: 5000, pollMs: 300 },
      );
      const sfId = sfAfter.value?.byName?.physicalId || sfAfter.value?.virtualOnly?.[0]?.physicalId || null;

      const focusAfter = displayZeroFingerprint((await readFocus(adb)).focus);
      state = {
        ...state,
        pending: false,
        id: found.id,
        sfId,
        sfIdSource: sfAfter.value?.byName ? 'display-name' : sfId ? 'only-virtual' : 'none',
        name: found.name,
        width: found.width,
        height: found.height,
        focusAfter,
      };

      return { ok: true, created: true, ...publicState() };
    } catch (error) {
      const revert = await close({ reason: 'open-failed', force: true });
      return {
        ok: false,
        reason: error.reason || 'scrcpy-display-failed',
        detail: error.message,
        logTail: oneLine(log.join(' ')).slice(0, 600),
        revert,
      };
    }
  }

  async function killProcess() {
    const pid = state?.pid;
    if (!pid) return { ok: true, skipped: true };
    if (process.platform === 'win32') {
      const result = await run('taskkill', ['/PID', String(pid), '/T', '/F'], 10000);
      return { ok: true, pid, output: oneLine(result.stdout || result.stderr) };
    }
    try {
      process.kill(pid, 'SIGTERM');
      return { ok: true, pid };
    } catch (error) {
      return { ok: false, pid, detail: String(error.message) };
    }
  }

  async function close({ reason = 'end', force = false } = {}) {
    const at = nowIso();
    const owned = state;
    if (!owned && !force) {
      const displays = await listDisplays();
      const ids = idsOf(displays.displays);
      return { ok: ids.every((id) => id === 0), residue: ids.some((id) => id !== 0), skipped: true, reason: 'nothing-open', at, displaysAfter: ids };
    }

    const baselineIds = owned?.baselineIds || [0];
    const killed = await killProcess();

    const settled = await waitFor(
      async () => (await listDisplays()).displays,
      (list) => sameIds(idsOf(list), baselineIds),
      { timeoutMs: teardownVerifyMs, pollMs },
    );
    const displaysAfter = idsOf(settled.value);
    const residue = !sameIds(displaysAfter, baselineIds);

    // The sink is a throwaway recording, never evidence.
    let sinkRemoved = null;
    if (owned?.sink) {
      try {
        rmSync(owned.sink, { force: true });
        sinkRemoved = true;
      } catch {
        sinkRemoved = false;
      }
    }
    try {
      rmSync(PID_FILE, { force: true });
    } catch {
      /* nothing to clean */
    }

    const focusAfter = (await readFocus(adb)).focus;
    const result = {
      ok: !residue,
      residue,
      backend: 'scrcpy',
      invisible: true,
      at,
      reason,
      killed,
      sinkRemoved,
      displaysAfter,
      expectedDisplays: baselineIds,
      focusAfter: displayZeroFingerprint(focusAfter),
      topFocusedAfter: focusAfter.topFocusedDisplayId,
      displayZeroUnchangedAcrossTeardown: owned?.focusBefore
        ? true
        : null,
    };
    state = null;
    return result;
  }

  async function withDisplay(fn) {
    const opened = await open();
    if (!opened.ok) {
      return { ok: false, refused: Boolean(opened.refused), reason: opened.reason, detail: opened.detail || null, opened };
    }
    let value = null;
    let error = null;
    try {
      value = await fn(opened);
    } catch (thrown) {
      error = thrown;
    }
    let teardown = null;
    try {
      teardown = await close({ reason: error ? 'action-threw' : 'complete' });
    } catch (thrown) {
      teardown = { ok: false, reason: 'teardown-threw', detail: String((thrown && thrown.message) || thrown) };
    }
    if (error) {
      error.teardown = teardown;
      throw error;
    }
    const valueOk = !value || value.ok !== false;
    return { ok: Boolean(teardown.ok) && valueOk, value, teardown, opened };
  }

  return {
    backendName: 'scrcpy',
    invisible: true,
    want,
    spec: sizeArg,
    open,
    close,
    withDisplay,
    listDisplays,
    get id() {
      return state && !state.pending ? state.id : null;
    },
    get sfId() {
      return state && !state.pending ? state.sfId : null;
    },
    get current() {
      return publicState();
    },
  };
}

// A stale scrcpy from a killed run leaves a display behind and no pointer in memory.
// The pidfile is the only handle, so the stop switch follows it and nothing else.
export async function killOrphanScrcpy() {
  if (!existsSync(PID_FILE)) return { ok: true, skipped: true, reason: 'no-pidfile' };
  const pid = Number(String(readFileSync(PID_FILE, 'utf8')).trim());
  if (!Number.isInteger(pid) || pid <= 0) {
    try {
      rmSync(PID_FILE, { force: true });
    } catch {
      /* ignore */
    }
    return { ok: true, skipped: true, reason: 'unreadable-pidfile' };
  }
  const result =
    process.platform === 'win32'
      ? await run('taskkill', ['/PID', String(pid), '/T', '/F'], 10000)
      : { ok: true, stdout: '' };
  try {
    rmSync(PID_FILE, { force: true });
  } catch {
    /* ignore */
  }
  return { ok: true, pid, output: oneLine(result.stdout || result.stderr || '') };
}
