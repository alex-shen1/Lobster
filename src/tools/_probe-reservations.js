// Probe: separately dump #resv-settings (slot status) and #upcoming-resv (user list)
// to figure out which one shows "RESERVED" and whether it's per-user or per-amenity.
import 'dotenv/config';
import { launchAndLogin } from './login.js';
import { writeFile } from 'node:fs/promises';

const TENNIS_KEY = '74b19b95-d1d6-4013-9914-c341c1b9b082';

const { browser, page } = await launchAndLogin();
try {
  await page.goto(`https://avalonaccess.com/Information/Information/AmenityReservation?amenityKey=${TENNIS_KEY}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#SelStartTime');
  await page.waitForTimeout(2500);

  const resvSettings = await page.locator('#resv-settings').innerText().catch(() => '(missing)');
  const upcomingResv = await page.locator('#upcoming-resv').innerText().catch(() => '(missing)');

  console.log('=== #resv-settings (slot status panel) ===');
  console.log(resvSettings);
  console.log('\n=== #upcoming-resv (claimed "Upcoming Reservations") ===');
  console.log(upcomingResv);

  // Fetch the upcoming-reservations script to see what endpoint it hits.
  const js = await page.evaluate(async () => {
    const r = await fetch('/Content/js/upcoming-reservations-amenity.js');
    return r.text();
  });
  await writeFile('explore-output/upcoming-reservations-amenity.js', js);
  console.log('\n=== saved upcoming-reservations-amenity.js (' + js.length + ' bytes) ===');
} finally {
  await browser.close();
}
