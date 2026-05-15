// Shared Avalon Access login helper.
import { chromium } from 'playwright';

const LOGIN_URL = 'https://avalonaccess.com/UserProfile/LogOn';

export async function launchAndLogin({ headed = false } = {}) {
  const { AVALON_USERNAME, AVALON_PASSWORD } = process.env;
  if (!AVALON_USERNAME || !AVALON_PASSWORD) {
    throw new Error('AVALON_USERNAME / AVALON_PASSWORD missing in env');
  }

  const browser = await chromium.launch({ headless: !headed, slowMo: headed ? 200 : 0 });
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
  await page.fill('#UserName', AVALON_USERNAME);
  await page.fill('#password', AVALON_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('/UserProfile/LogOn'), { timeout: 30000 }),
    page.click('#submit-sign-in'),
  ]).catch(async () => {
    // If the URL didn't change, surface the inline error.
    const err = await page.locator('[data-valmsg-for="Password"]').innerText().catch(() => '');
    throw new Error(`Login failed${err ? `: ${err.trim()}` : ''}`);
  });

  return { browser, context, page };
}
