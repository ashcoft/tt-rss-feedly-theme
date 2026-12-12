const { test, expect } = require('@playwright/test');
const { readSheet } = require('./support/mobile-shell');

// Only the feedly variants dock the article pane; the bundled core themes keep
// core's full-screen pane, which this suite must not assert against.
const FEEDLY_SHEETS = ['feedly', 'feedly-night'];

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 900, height: 900 };
const DESKTOP = { width: 1000, height: 800 };

// The Vue shell puts the headline list and the article pane in one flex column
// inside .content-body. This reproduces that structure; core's own mobile rule
// (fixed, full-screen pane) is what the theme overrides.
const buildShell = (css) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
${css}
html, body { margin: 0; height: 100%; }
.app-header { height: 52px; }
.content-body { display: flex; flex-direction: column; height: calc(100vh - 52px); }
.content { display: flex; flex-direction: column; min-height: 0; flex: 1 1 50%; }
#headlines-frame { flex: 1; min-height: 0; overflow-y: auto; }
.article-panel { flex: 0 0 50%; min-height: 0; overflow-y: auto; }
.header { padding: 12px; }
</style>
</head>
<body class="flat ttrss_main ttrss_index">
<div class="app-header"></div>
<div id="content-wrap">
  <div class="content-body">
    <section class="content" id="headlines-wrap-inner">
      <div id="headlines-frame">
        ${Array.from({ length: 40 }, (_, index) => `<div class="hl">Headline ${index + 1}</div>`).join('')}
      </div>
    </section>
    <aside class="article-panel content-insert" id="content-insert">
      <div class="header">Article title</div>
      <div class="content">${'<p>Article body.</p>'.repeat(30)}</div>
    </aside>
  </div>
</div>
</body>
</html>`;

const initShell = async (page, { stylesheet, width, height }) => {
  await page.setViewportSize({ width, height });
  await page.setContent(buildShell(readSheet(stylesheet)), { waitUntil: 'load' });
};

const readLayout = (page) =>
  page.evaluate(() => {
    const panel = document.querySelector('.article-panel');
    const header = panel.querySelector('.header');
    const list = document.getElementById('headlines-frame');
    const panelRect = panel.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    return {
      position: getComputedStyle(panel).position,
      headerPosition: getComputedStyle(header).position,
      panelTop: panelRect.top,
      panelBottom: panelRect.bottom,
      panelHeight: panelRect.height,
      listBottom: listRect.bottom,
      viewportHeight: innerHeight,
    };
  });

for (const name of FEEDLY_SHEETS) {
  test.describe(`${name}: article pane docks below the headline list`, () => {
    test('phone portrait keeps the list visible above the pane', async ({ page }) => {
      await initShell(page, { stylesheet: name, ...PHONE });
      const layout = await readLayout(page);

      // In flow instead of core's fixed full-screen pane.
      expect(layout.position).toBe('static');
      expect(layout.headerPosition).toBe('sticky');
      // Docked to the bottom of the window...
      expect(Math.abs(layout.panelBottom - layout.viewportHeight)).toBeLessThanOrEqual(1);
      // ...without taking the whole screen from the list.
      expect(layout.panelHeight).toBeLessThanOrEqual(PHONE.height * 0.55);
      expect(layout.panelTop).toBeGreaterThan(PHONE.height * 0.35);
      // The pane sits directly below the list: no gap, no overlap.
      expect(Math.abs(layout.listBottom - layout.panelTop)).toBeLessThanOrEqual(1);
    });

    test('tablet at the core breakpoint still docks the pane', async ({ page }) => {
      await initShell(page, { stylesheet: name, ...TABLET });
      const layout = await readLayout(page);

      expect(layout.position).toBe('static');
      expect(Math.abs(layout.panelBottom - layout.viewportHeight)).toBeLessThanOrEqual(1);
      expect(layout.panelHeight).toBeLessThanOrEqual(TABLET.height * 0.55);
      expect(Math.abs(layout.listBottom - layout.panelTop)).toBeLessThanOrEqual(1);
    });

    test('desktop is untouched by the mobile dock', async ({ page }) => {
      await initShell(page, { stylesheet: name, ...DESKTOP });
      const layout = await readLayout(page);

      expect(layout.position).toBe('static');
      // The mobile sticky header must not leak into the desktop layout; there the
      // split view header is handled by the wide-screen rules instead.
      expect(layout.headerPosition).toBe('static');
    });
  });
}
