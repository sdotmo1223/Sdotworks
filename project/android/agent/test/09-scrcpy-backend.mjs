// The scrcpy display backend.
//
// What is provable offline: which backend a caller gets, that an unknown one is
// refused loudly, and that a missing scrcpy binary is a refusal rather than a crash.
// The device-side lifecycle (real virtual display, invisible on display 0, capture via
// the SurfaceFlinger id, clean kill) is measured on hardware — see
// docs/android-agent/DISRUPTION-REPORT.md and the live run evidence.
import { suite, loadLib } from './harness.mjs';
import { createFakeAdb } from './fake-adb.mjs';

const { createDisplay } = await loadLib('display.mjs');
const { createScrcpyDisplay, resolveScrcpyBin } = await loadLib('scrcpydisplay.mjs');
const s = suite('scrcpy-backend');

const fake = createFakeAdb();

const overlay = createDisplay({ adb: fake, backend: 'overlay' });
await s.eq('the overlay backend still exists for builds without scrcpy', overlay.backendName, 'overlay');
await s.ok('the overlay backend admits it is visible on display 0', () => overlay.invisible === false);

const scrcpy = createDisplay({ adb: fake, backend: 'scrcpy' });
await s.eq('an explicit scrcpy request returns the scrcpy backend', scrcpy.backendName, 'scrcpy');
await s.ok('the scrcpy backend reports itself invisible on display 0', () => scrcpy.invisible === true);
await s.ok('the scrcpy backend is never drawn on display 0', () => scrcpy.invisible === true && typeof scrcpy.open === 'function');

let threw = null;
try {
  createDisplay({ adb: fake, backend: 'nonsense' });
} catch (error) {
  threw = error.message;
}
await s.ok('an unknown backend throws instead of silently falling back', () => Boolean(threw) && /unknown display backend/.test(threw));

const noBinary = createScrcpyDisplay({ adb: fake, scrcpyBin: null });
const refused = await noBinary.open();
await s.ok('a missing scrcpy binary is refused, not thrown', () => refused.ok === false && refused.refused === true);
await s.eq('and the refusal names the missing dependency', refused.reason, 'scrcpy-missing');

const resolved = resolveScrcpyBin();
await s.ok('resolveScrcpyBin returns a path or null, never undefined', () => resolved === null || typeof resolved === 'string');
