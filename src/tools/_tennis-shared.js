// Constants and helpers shared between the tennis-related tools.
import { launchAndLogin } from './login.js';

export const TENNIS_AMENITY_KEY = '74b19b95-d1d6-4013-9914-c341c1b9b082';
export const RESERVATION_URL =
  `https://avalonaccess.com/Information/Information/AmenityReservation?amenityKey=${TENNIS_AMENITY_KEY}`;

// Valid 90-minute block start times, in 24h "HH:MM"
export const VALID_BLOCKS = [
  '07:00', '08:30', '10:00', '11:30',
  '13:00', '14:30', '16:00', '17:30', '19:00',
];

export function to12h(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function to24h(label) {
  const m = label.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ampm = m[3].toUpperCase();
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function add90Min(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + 90;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

// Convert "YYYY-MM-DD" to "M/D/YYYY" (no zero-pad), as the Avalon datepicker uses.
export function toAvalonDate(iso) {
  const [y, mo, d] = iso.split('-').map(Number);
  return `${mo}/${d}/${y}`;
}

// Pick the closest valid 90-min block to desiredHHMM, skipping any in `taken`.
export function pickBlock(desiredHHMM, taken = new Set()) {
  const [h, m] = desiredHHMM.split(':').map(Number);
  const want = h * 60 + m;
  const ranked = VALID_BLOCKS
    .filter((b) => !taken.has(b))
    .map((b) => {
      const [bh, bm] = b.split(':').map(Number);
      return { block: b, delta: Math.abs(bh * 60 + bm - want) };
    })
    .sort((a, b) => a.delta - b.delta);
  return ranked[0]?.block ?? null;
}

// Read the per-amenity occupancy table on the page (the misleadingly-named
// "Upcoming Reservations" section actually lists every resident's bookings on
// this amenity for the selected date).
export async function readTakenSlots(page) {
  const times = await page.$$eval('#upcoming-resv td.resv-time', (els) =>
    els.map((e) => e.textContent.trim())
  ).catch(() => []);
  const taken = new Set();
  for (const t of times) {
    const start = t.split(/\s*[-–]\s*/)[0];
    const hhmm = to24h(start);
    if (hhmm) taken.add(hhmm);
  }
  return taken;
}

// Open the reservation page for `date`. Returns { browser, page, taken }.
// Caller is responsible for closing the browser.
export async function openReservationPage({ date, headed = process.env.HEADED === '1' }) {
  const avalonDate = toAvalonDate(date);
  const { browser, page } = await launchAndLogin({ headed });
  await page.goto(RESERVATION_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('#SelStartTime', { timeout: 20000 });
  await page.click('#onetrust-accept-btn-handler', { timeout: 2000 }).catch(() => {});
  await page.evaluate((d) => {
    // eslint-disable-next-line no-undef
    window.jQuery('#resv-date').datepicker('setDate', d).trigger('change');
  }, avalonDate);
  await page.waitForTimeout(1800);
  const taken = await readTakenSlots(page);
  return { browser, page, taken, avalonDate };
}
