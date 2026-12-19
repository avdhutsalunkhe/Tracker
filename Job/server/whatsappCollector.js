import path from 'path';
import { chromium } from 'playwright';

const SESSION_DIR = path.resolve('.wa-session');

/**
 * Opens WhatsApp Web using a persistent browser profile, navigates to Channels,
 * and collects recent posts from the configured channel names.
 * Callers must enforce the 6 requests/day quota before invoking.
 */
export async function collectFromWhatsAppChannels(channelNames = []) {
  const context = await chromium.launchPersistentContext(SESSION_DIR, {
    headless: false,
    viewport: { width: 1280, height: 820 },
  });

  const results = [];
  try {
    const page = context.pages()[0] || (await context.newPage());
    await page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded', timeout: 45000 });

    // Wait up to 60s for WhatsApp Web sidebar (or user QR scan on first run)
    await page.waitForSelector('div[aria-label="Chat list"], [data-icon="newsletter-outline"], button[aria-label*="Channels"]', {
      timeout: 60000,
    });

    // Click Channels tab if visible
    const channelsBtn = page.locator('button[aria-label*="Channels"], [data-icon="newsletter-outline"], [aria-label*="Channels"]').first();
    if (await channelsBtn.count()) {
      await channelsBtn.click().catch(() => {});
      await page.waitForTimeout(1800);
    }

    const targets = channelNames.length
      ? channelNames
      : ['Latest Off-Campus Jobs', 'KN Academy Campus JOBS', 'Last Moment Tuitions'];

    for (const name of targets) {
      try {
        const searchBox = page.locator('div[contenteditable="true"][data-tab="3"], input[placeholder*="Search"]').first();
        if (await searchBox.count()) {
          await searchBox.click();
          await page.keyboard.press('Control+A');
          await page.keyboard.type(name, { delay: 25 });
          await page.waitForTimeout(1200);
        }

        const item = page.locator(`span[title*="${name.slice(0, 14)}"]`).first();
        if (await item.count()) {
          await item.click();
          await page.waitForTimeout(1500);

          const messages = await page.evaluate(() => {
            const nodes = Array.from(document.querySelectorAll('div.copyable-text, span.selectable-text'));
            const texts = nodes
              .map((n) => (n.innerText || n.textContent || '').trim())
              .filter((t) => t.length > 25);
            return Array.from(new Set(texts)).slice(-12);
          });

          if (messages.length > 0) {
            results.push({ channel: name, messages });
          }
        }
      } catch {
        // continue to next channel
      }
    }
  } finally {
    await context.close().catch(() => {});
  }

  return results;
}
