// Hit GetUpcomingReservationsByAmenity for several dates to figure out the filter semantics.
import 'dotenv/config';
import { launchAndLogin } from './login.js';

const TENNIS_KEY = '74b19b95-d1d6-4013-9914-c341c1b9b082';
const dates = ['5/9/2026', '5/10/2026', '5/16/2026', '6/1/2026', '12/31/2026'];

const { browser, page } = await launchAndLogin();
try {
  await page.goto(`https://avalonaccess.com/Information/Information/AmenityReservation?amenityKey=${TENNIS_KEY}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#SelStartTime');

  for (const d of dates) {
    const html = await page.evaluate(async ({ amenity, date }) => {
      const url = `/Information/Information/GetUpcomingReservationsByAmenity?amenity=${amenity}&pageCount=1&date=${encodeURIComponent(date)}`;
      const r = await fetch(url, { credentials: 'include' });
      return r.text();
    }, { amenity: TENNIS_KEY, date: d });
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    console.log(`\n=== date=${d} ===\n${text.slice(0, 400)}`);
  }
} finally {
  await browser.close();
}
