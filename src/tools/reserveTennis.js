// Reserve the AVA Ballston tennis court via avalonaccess.com.
// Input: { date: 'YYYY-MM-DD', time: 'HH:MM' (24h, desired start), dryRun? }
// Returns: { ok, message, screenshotPath }
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import {
  VALID_BLOCKS,
  add90Min,
  pickBlock,
  to12h,
  openReservationPage,
} from './_tennis-shared.js';

export async function reserveTennis({ date, time, dryRun = false }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad date: ${date} (need YYYY-MM-DD)`);
  if (!/^\d{2}:\d{2}$/.test(time)) throw new Error(`Bad time: ${time} (need HH:MM)`);

  await mkdir('screenshots', { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const screenshotPath = path.join('screenshots', `tennis-${stamp}.png`);

  const { browser, page, taken, avalonDate } = await openReservationPage({ date });

  try {
    const startBlock = pickBlock(time, taken);
    if (!startBlock) {
      await page.screenshot({ path: screenshotPath, fullPage: true });
      const takenList = [...taken].sort().map(to12h).join(', ');
      return {
        ok: false,
        message: `No tennis blocks available on ${avalonDate}. All ${VALID_BLOCKS.length} slots are taken: ${takenList}`,
        screenshotPath,
      };
    }
    const endBlock = add90Min(startBlock);
    const startLabel = to12h(startBlock);
    const endLabel = to12h(endBlock);

    const requestedLabel = to12h(time);
    const noteSubstitution = startBlock !== pickBlock(time)
      ? ` (requested ${requestedLabel}; nearest available block)`
      : startBlock !== time
        ? ` (snapped from ${requestedLabel})`
        : '';

    await page.selectOption('#SelStartTime', startLabel);
    await page.selectOption('#SelEndTime', endLabel);
    await page.fill('#NumberOfPeople', '2');
    await page.check('#reservation-terms');

    await page.screenshot({ path: screenshotPath, fullPage: true });

    if (dryRun) {
      return {
        ok: true,
        message: `[dry run] Would reserve ${avalonDate} ${startLabel}–${endLabel} for 2 people${noteSubstitution}`,
        screenshotPath,
      };
    }

    await page.click('#submit-new-reservation');
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);

    const errorTexts = await page.$$eval('.field-validation-error, #agreement', (els) =>
      els.map((e) => e.innerText.trim()).filter(Boolean)
    );

    const finalScreenshot = path.join('screenshots', `tennis-${stamp}-result.png`);
    await page.screenshot({ path: finalScreenshot, fullPage: true });

    if (errorTexts.length > 0) {
      return {
        ok: false,
        message: `Reservation rejected: ${errorTexts.join(' | ')}`,
        screenshotPath: finalScreenshot,
      };
    }

    return {
      ok: true,
      message: `Reserved tennis for ${avalonDate} ${startLabel}–${endLabel} (2 people)${noteSubstitution}`,
      screenshotPath: finalScreenshot,
    };
  } catch (err) {
    await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
    throw err;
  } finally {
    await browser.close();
  }
}
