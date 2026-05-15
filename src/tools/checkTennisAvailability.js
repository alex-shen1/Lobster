// Read-only check: which 90-minute tennis blocks are taken / free on a given date.
// Input: { date: 'YYYY-MM-DD' }
// Returns: { ok, message, taken, free }
import { VALID_BLOCKS, to12h, openReservationPage } from './_tennis-shared.js';

export async function checkTennisAvailability({ date }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad date: ${date} (need YYYY-MM-DD)`);

  const { browser, taken, avalonDate } = await openReservationPage({ date });
  try {
    const free = VALID_BLOCKS.filter((b) => !taken.has(b));
    const lines = [
      `Tennis court availability for ${avalonDate}:`,
      `  Free (${free.length}): ${free.length ? free.map(to12h).join(', ') : 'none'}`,
      `  Taken (${taken.size}): ${taken.size ? [...taken].sort().map(to12h).join(', ') : 'none'}`,
    ];
    return {
      ok: true,
      message: lines.join('\n'),
      taken: [...taken].sort(),
      free,
    };
  } finally {
    await browser.close();
  }
}
