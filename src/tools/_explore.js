// One-off discovery script. Runs through the Avalon Access reservation flow,
// dumping HTML + screenshots at each step so we can lock in real selectors.
// Run: npm run explore
import 'dotenv/config';
import { chromium } from 'playwright';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const OUT = 'explore-output';

async function dump(page, label) {
  await mkdir(OUT, { recursive: true });
  const html = await page.content();
  const url = page.url();
  await writeFile(path.join(OUT, `${label}.html`), html);
  await page.screenshot({ path: path.join(OUT, `${label}.png`), fullPage: true });
  console.log(`[${label}] url=${url}`);
}

async function main() {
  const { AVALON_USERNAME, AVALON_PASSWORD } = process.env;
  if (!AVALON_USERNAME || !AVALON_PASSWORD) {
    throw new Error('AVALON_USERNAME / AVALON_PASSWORD missing in .env');
  }

  const browser = await chromium.launch({
    headless: process.env.HEADED !== '1',
    slowMo: process.env.HEADED === '1' ? 250 : 0,
  });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  try {
    // 1. Landing / login
    await page.goto('https://avalonaccess.com/', { waitUntil: 'domcontentloaded' });
    await dump(page, '01-landing');

    // Try to find login fields. The site may redirect to a login page.
    // We'll dump and then try common selectors.
    const usernameSel = 'input[name="UserName"], input[name="Username"], input[name="username"], input[type="email"], input[id*="ser" i]';
    const passwordSel = 'input[type="password"]';

    await page.waitForSelector(usernameSel, { timeout: 15000 }).catch(() => {});
    await dump(page, '02-login-page');

    await page.fill('#UserName', AVALON_USERNAME);
    await page.fill('#password', AVALON_PASSWORD);
    await Promise.all([
      page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {}),
      page.click('#submit-sign-in'),
    ]);
    await dump(page, '03-post-login');

    // 2. Information tab
    // Try a few patterns for tab/menu items
    const infoCandidates = [
      'a:has-text("Information")',
      'button:has-text("Information")',
      '[role="tab"]:has-text("Information")',
    ];
    for (const sel of infoCandidates) {
      const el = page.locator(sel).first();
      if (await el.count()) {
        await el.click().catch(() => {});
        break;
      }
    }
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await dump(page, '04-information');

    // 3. Amenities subtab
    const amenitiesCandidates = [
      'a:has-text("Amenities")',
      'button:has-text("Amenities")',
      '[role="tab"]:has-text("Amenities")',
    ];
    for (const sel of amenitiesCandidates) {
      const el = page.locator(sel).first();
      if (await el.count()) {
        await el.click().catch(() => {});
        break;
      }
    }
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await dump(page, '05-amenities');

    // 4. Tennis Anyone? -> Reserve Online
    // The button is an <input type="button"> bound to a JS handler that
    // navigates to /Information/Information/AmenityReservation?amenityKey={key}.
    // The Tennis Anyone? key is fixed per property, so navigate directly.
    const TENNIS_KEY = '74b19b95-d1d6-4013-9914-c341c1b9b082';
    await page.goto(`https://avalonaccess.com/Information/Information/AmenityReservation?amenityKey=${TENNIS_KEY}`, { waitUntil: 'networkidle' });
    await dump(page, '06-reservation');

    // 5. Try opening the date picker / interacting to reveal time slots
    // We dump again after a short wait so any async slot-loading XHR completes.
    await page.waitForTimeout(2000);
    await dump(page, '07-reservation-loaded');

    console.log('\nDone. Inspect explore-output/ for HTML + PNG dumps.');
    if (process.env.HEADED === '1') {
      console.log('Headed mode: pausing 30s so you can inspect.');
      await reservePage.waitForTimeout(30000);
    }
  } catch (err) {
    console.error('Explore failed:', err);
    await dump(page, '99-error').catch(() => {});
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main();
