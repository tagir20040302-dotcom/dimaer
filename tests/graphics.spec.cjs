const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:4173';
const routes = ['index.html', 'cases/presentation-redesign.html', 'cases/architecture-presentations.html', 'cases/daily-ui.html', 'cases/tetyushi.html'];
const webCases = ['fluento', 'habrix', 'lt-project-group', 'the-fifth-form', 'green', 'paypulse'].map(slug => `cases/${slug}.html`);
let browser;

(async () => {
  browser = await chromium.launch({headless: true});
  const context = await browser.newContext({reducedMotion: 'reduce'});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const reports = [];
  if (process.env.SCREENSHOT_DIR) fs.mkdirSync(process.env.SCREENSHOT_DIR, {recursive: true});

  for (const width of [320, 390, 560, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({width, height: 900});
    for (const route of routes) {
      await page.goto(`${baseURL}/${route}`, {waitUntil: 'load'});
      await page.evaluate(async () => {
        document.querySelectorAll('img[loading="lazy"]').forEach(img => img.loading = 'eager');
        await Promise.all([...document.images].filter(img => img.getAttribute('src')).map(img => img.decode().catch(() => {})));
        await document.fonts.ready;
      });
      const state = await page.evaluate(() => {
        const visible = node => Boolean(node.getClientRects().length) && !node.closest('dialog:not([open])');
        const broken = [...document.images].filter(img => visible(img) && (!img.complete || !img.naturalWidth)).map(img => img.src);
        const overflow = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!node.textContent.trim() || !visible(node.parentElement) || node.parentElement.closest('script, style, .visually-hidden')) continue;
          const range = document.createRange(); range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            if (rect.left < -1 || rect.right > innerWidth + 1) overflow.push(node.textContent.trim().slice(0, 80));
          }
        }
        return {broken, overflow, scrollWidth: document.documentElement.scrollWidth, viewport: innerWidth};
      });
      assert.deepEqual(state.broken, [], `${route} at ${width}: broken assets`);
      assert.deepEqual(state.overflow, [], `${route} at ${width}: overflowing text`);
      assert.ok(state.scrollWidth <= width + 1, `${route} at ${width}: page overflow`);
      if (route === 'cases/architecture-presentations.html') {
        const layout = await page.evaluate(() => {
          const selectors = ['.case-heading > p', '.architecture-work p', '.architecture-caption p', '.architecture-plan-caption p', '.architecture-notes > p'];
          return selectors.map(selector => {
            const element = document.querySelector(selector);
            return [element.getBoundingClientRect().width, getComputedStyle(element).textAlign];
          });
        });
        assert.ok(layout.slice(1).every(([, alignment]) => alignment === 'justify'));
        if (width === 1920) assert.deepEqual(layout.map(([size]) => size), [656, 890, 455, 455, 455]);
      }
      if (route === 'index.html') {
        assert.equal(await page.locator('#graphics-cases .case-card').count(), 4);
        const order = await page.evaluate(() => [...document.querySelector('.page-shell').children].map(el => el.id || el.className));
        assert.ok(order.indexOf('graphics-cases') > order.indexOf('cases'));
        assert.ok(order.indexOf('about') > order.indexOf('hero'));
        assert.ok(order.indexOf('about') < order.indexOf('cases'));
      }
      if (process.env.SCREENSHOT_DIR && [390, 768, 1440, 1920].includes(width)) {
        await page.screenshot({path: `${process.env.SCREENSHOT_DIR}/${route.replaceAll('/', '-')}-${width}.png`, fullPage: true});
      }
      reports.push({width, route, result: 'PASS'});
    }
  }

  for (const width of [320, 390, 520, 521, 560, 768, 900, 901, 1024, 1100, 1101, 1280, 1281, 1440, 1920]) {
    await page.setViewportSize({width, height: 900});
    for (const route of [...webCases, ...routes.slice(1)]) {
      await page.goto(`${baseURL}/${route}`, {waitUntil: 'domcontentloaded'});
      const header = page.locator('.case-header');
      const back = header.locator('.case-lead a');
      const cover = header.locator('.case-cover, .graphic-cover');
      const actions = header.locator('.case-navigation');
      const label = `${route} at ${width}`;
      assert.equal(await back.getAttribute('href'), '../index.html', label);
      assert.ok(await back.isVisible() && await cover.isVisible(), label);
      const [backBox, coverBox, actionsBox] = await Promise.all([back.boundingBox(), cover.boundingBox(), actions.boundingBox()]);
      assert.ok(backBox.x + backBox.width < coverBox.x, `${label}: cover clears back button`);
      assert.ok(coverBox.x + coverBox.width <= actionsBox.x, `${label}: cover clears right actions`);
      assert.equal(backBox.y, actionsBox.y, `${label}: actions and back align`);
      assert.equal(coverBox.y, backBox.y, `${label}: cover aligns with back button`);
      const headingBox = await header.locator('h1').boundingBox();
      const isWebCase = webCases.includes(route);
      if (width > (isWebCase ? 520 : 900)) {
        assert.equal(headingBox.y, backBox.y, `${label}: heading aligns with back button`);
      } else {
        assert.ok(headingBox.y >= coverBox.y + coverBox.height, `${label}: heading follows the cover`);
      }
      if (isWebCase && width > 900) {
        assert.equal((await header.locator('.case-intro').boundingBox()).y, backBox.y, `${label}: intro aligns with back button`);
      }
      const heading = await header.locator('h1').evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()].map(({right, top}) => ({right, top}));
      });
      assert.ok(heading.every(rect => rect.right <= (rect.top < actionsBox.y + actionsBox.height ? actionsBox.x : width)), `${label}: heading clears right actions`);
    }
  }

  await page.setViewportSize({width: 1440, height: 1000});
  await page.goto(`${baseURL}/cases/daily-ui.html`);
  assert.equal(await page.locator('[data-daily-item]').count(), 30);
  for (const category of ['web', 'apps', 'graphics', 'animation', 'all']) {
    await page.locator(`[data-filter="${category}"]`).click();
    const shown = await page.locator('[data-daily-item]:visible').evaluateAll(cards => cards.map(card => card.dataset.categories));
    assert.ok(shown.length > 0);
    assert.ok(category === 'all' || shown.every(value => value.split(' ').includes(category)));
    if (category === 'animation') assert.equal(shown.length, 15);
  }

  const videoDays = await page.locator('[data-daily-item][data-video]').evaluateAll(cards => cards.map(card => card.dataset.day));
  const checkFullImage = async day => {
    const preview = page.locator(`[data-daily-item][data-day="${day}"] .daily-art img:not([alt=""])`);
    const expected = await preview.getAttribute('data-full-image');
    if (!expected) return;
    const actual = await page.locator('.daily-viewer .case-lightbox-image').evaluate(async img => {
      await img.decode();
      return {url: img.currentSrc, width: img.naturalWidth};
    });
    assert.ok(actual.url.endsWith(expected.replace(/^\.\.\//, '/')));
    assert.ok(actual.width > Number(await preview.getAttribute('width')));
  };
  for (const day of videoDays) {
    await page.locator(`[data-daily-item][data-day="${day}"]`).click();
    await page.waitForFunction(() => {
      const video = document.querySelector('.daily-viewer video');
      return video.readyState >= 2 && video.currentTime > 0 && !video.paused;
    }, null, {timeout: 15000});
    await page.locator('[data-media-mode="image"]').click();
    assert.equal(await page.locator('.daily-viewer video').isVisible(), false);
    await checkFullImage(day);
    await page.locator('.daily-viewer .case-lightbox-image').waitFor({state: 'visible'});
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.daily-viewer').evaluate(el => el.open), false);
    await page.waitForFunction(() => {
      const video = document.querySelector('.daily-viewer video');
      return video.paused && !video.getAttribute('src');
    });
  }

  const imageDays = await page.locator('[data-daily-item]:not([data-video])').evaluateAll(cards => cards.filter(card => card.querySelector('[data-full-image]')).map(card => card.dataset.day));
  for (const day of imageDays) {
    await page.locator(`[data-daily-item][data-day="${day}"]`).click();
    await checkFullImage(day);
    await page.keyboard.press('Escape');
  }

  await page.locator('[data-daily-item][data-day="5"]').click();
  await checkFullImage(5);
  assert.equal(await page.locator('.daily-media-modes').isVisible(), false);
  await page.locator('[data-daily-next]').click();
  assert.match(await page.locator('#case-image-title').textContent(), /DAY 06/);
  await page.keyboard.press('ArrowLeft');
  assert.match(await page.locator('#case-image-title').textContent(), /DAY 05/);
  await page.keyboard.press('Escape');

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('[data-open-share]').click();
  await page.locator('[data-copy-share]').click();
  await page.waitForFunction(() => document.querySelector('[data-copy-share-label]').textContent === 'Ссылка скопирована');
  assert.equal(await page.locator('[data-copy-share-label]').textContent(), 'Ссылка скопирована');
  assert.equal(await page.locator('[data-share-status]').textContent(), '');
  await page.keyboard.press('Escape');

  for (const route of routes.slice(1)) {
    await page.goto(`${baseURL}/${route}`);
    await page.locator('[data-open-share]').click();
    assert.equal(await page.locator('.case-share').evaluate(el => el.open), true);
    assert.ok((await page.locator('[data-share-url]').getAttribute('href')).endsWith(route));
    await page.keyboard.press('Escape');
  }
  await page.goto(`${baseURL}/cases/presentation-redesign.html`);
  await page.locator('[data-image-crop="after"]').first().click();
  assert.equal(await page.locator('.case-lightbox-media').evaluate(el => el.classList.contains('is-after')), true);
  await page.keyboard.press('Escape');
  await page.goto(`${baseURL}/cases/fluento.html`);
  await page.locator('[data-image-title]').first().click();
  assert.equal(await page.locator('.case-lightbox').evaluate(el => el.open), true);
  assert.equal(await page.locator('.case-film video').getAttribute('autoplay'), null);
  assert.deepEqual(errors, [], 'Browser errors');
  console.log(JSON.stringify({reports, filters: 'PASS', videos: videoDays.length, dialogs: 'PASS', browserErrors: errors}, null, 2));
  await browser.close();
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { if (browser) await browser.close(); });
