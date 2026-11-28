import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createPreviewServer, listenPreview } from '../preview.mjs';
import { mockBearLabMobileLayout, user } from './fixtures/bearlab-mobile-layout.mjs';

const server = createPreviewServer();
await listenPreview(server);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });

const emptyRankings = {
  models: [],
  vendors: [],
  top_movers: [],
  top_droppers: [],
  models_history: { buckets: 0, models: [], points: [] },
  vendor_share_history: { buckets: 0, vendors: [], points: [] }
};
const emptyPerf = {
  window_start: '',
  window_end: '',
  summary: { avg_latency_ms: null, success_rate: null, avg_tps: null },
  models: []
};

async function signedInPage(context, state) {
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  await mockBearLabMobileLayout(page);
  await page.route('**/__proxy/bearlab/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/__proxy/bearlab', '');
    requests.push({
      path,
      query: Object.fromEntries(url.searchParams),
      headers: { ...route.request().headers() }
    });
    if (state.empty && path === '/api/rankings') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, code: 0, data: emptyRankings })
      });
    }
    if (state.empty && path === '/api/perf-metrics/summary') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, code: 0, data: emptyPerf })
      });
    }
    if (state.failPerf && path === '/api/perf-metrics/summary') {
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'fixture performance unavailable' })
      });
    }
    return route.fallback();
  });
  await context.addInitScript(({ user }) => {
    const accountId = 'email:' + user.email.trim().toLowerCase();
    window.__ppSecureSeed = JSON.stringify({
      version: 1,
      activeId: accountId,
      accounts: [{
        id: accountId,
        email: user.email,
        token: 'rankings-access-fixture',
        refresh: '',
        user,
        expiresAt: 4102444800000,
        expired: false
      }]
    });
    window.Native = {
      secureMode: () => 'sync',
      secureGet: () => {
        const seeded = window.__ppSecureSeed;
        if (seeded !== undefined) {
          delete window.__ppSecureSeed;
          return seeded;
        }
        return sessionStorage.getItem('rankings-vault') || '';
      },
      secureSet: value => {
        sessionStorage.setItem('rankings-vault', value);
        return true;
      }
    };
  }, { user });
  return { page, errors, requests };
}

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    timezoneId: 'Asia/Shanghai',
    reducedMotion: 'reduce'
  });
  const state = { empty: false, failPerf: false };
  const { page, errors, requests } = await signedInPage(context, state);
  await page.goto(base + '/#/rankings', { waitUntil: 'domcontentloaded' });
  await page.locator('.rankings-summary').waitFor();
  await page.locator('.rankings-perf-row').first().waitFor();

  const first = await page.locator('.rankings-page').innerText();
  assert.match(first, /总 Token/);
  assert.match(first, /模型排行/);
  assert.match(first, /厂商排行/);
  assert.match(first, /上升榜/);
  assert.match(first, /下降榜/);
  assert.match(first, /平台性能/);
  assert.match(first, /74\.9 tok\/s|75\.1 tok\/s/);
  assert.equal(await page.getByRole('searchbox', { name: '搜索模型性能' }).count(), 1);
  assert.ok(await page.locator('.rankings-row-spark').count() > 0);
  assert.ok(await page.locator('.rankings-stacked-svg').count() >= 2);
  assert.ok(await page.locator('.rankings-stack-bar').count() > 0);
  assert.equal(await page.getByRole('button', { name: '本周', exact: true }).getAttribute('aria-pressed'), 'true');
  const unobserved = page.locator('.rankings-perf-row').filter({ hasText: 'unobserved-model' });
  assert.equal(await unobserved.count(), 1);
  assert.match(await unobserved.innerText(), /成功率\s+—/);
  assert.match(await unobserved.innerText(), /TPS\s+—/);
  const lowSuccess = page.locator('.rankings-perf-row').filter({ hasText: 'low-success-model' });
  assert.equal(await lowSuccess.count(), 1);
  assert.match(await lowSuccess.innerText(), /成功率\s+0\.6%/);
  assert.doesNotMatch(await lowSuccess.innerText(), /成功率\s+59\.0%/);
  assert.ok(requests.some(item => item.path === '/api/rankings' && item.query.period === 'week'));
  const initialPerf = requests.find(item => item.path === '/api/perf-metrics/summary');
  assert.ok(initialPerf);
  assert.equal(initialPerf.query.hours, '24');
  assert.equal(initialPerf.headers.authorization, undefined);

  await page.getByRole('button', { name: '今天', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-period="today"]')?.getAttribute('aria-pressed') === 'true');
  await assertRequest(requests, item => item.path === '/api/rankings' && item.query.period === 'today');

  await page.locator('.rankings-perf-row').first().click();
  await page.locator('.rankings-perf-detail').waitFor();
  await assertRequest(requests, item => item.path === '/api/perf-metrics' &&
    item.query.model === 'claude-sonnet-4-6-thinking-20261118-long-context' && item.query.hours === '24' && !item.query.group);
  const detail = await page.locator('.rankings-perf-detail').innerText();
  assert.match(detail, /TTFT/);
  assert.match(detail, /4\.30 s/);
  assert.match(detail, /Output TPS/);
  assert.match(detail, /56\.4 tok\/s/);
  assert.match(detail, /过去 24 小时成功率/);
  assert.match(detail, /分组性能/);
  assert.match(detail, /default/);
  assert.equal(await page.locator('.rankings-perf-chart .rankings-trend-svg').count(), 4);

  await page.locator('.rankings-group-row').first().click();
  await assertRequest(requests, item => item.path === '/api/perf-metrics' &&
    item.query.model === 'claude-sonnet-4-6-thinking-20261118-long-context' && item.query.group === 'default');

  state.empty = true;
  await page.evaluate(() => {
    Api.clearCache();
    App.invalidatePages();
    App.go('#/rankings', true);
  });
  await page.locator('.rankings-summary').waitFor();
  await page.getByText('本周期暂无模型用量', { exact: true }).waitFor();
  await page.getByText('本周期暂无厂商用量', { exact: true }).waitFor();
  assert.match(await page.locator('.rankings-page').innerText(), /暂无性能记录/);

  state.empty = false;
  state.failPerf = true;
  await page.evaluate(() => {
    Api.clearCache();
    App.invalidatePages();
    App.go('#/rankings', true);
  });
  await page.locator('.rankings-rank-row').first().waitFor();
  await page.getByText(/平台性能加载失败/).waitFor();

  assert.deepEqual(errors, []);
  await context.close();

  const guestContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    timezoneId: 'Asia/Shanghai',
    reducedMotion: 'reduce'
  });
  const guestPage = await guestContext.newPage();
  const guestErrors = [];
  const guestRequests = [];
  guestPage.on('pageerror', error => guestErrors.push(error.message));
  await mockBearLabMobileLayout(guestPage);
  await guestPage.route('**/__proxy/bearlab/**', async route => {
    const url = new URL(route.request().url());
    guestRequests.push({
      path: url.pathname.replace('/__proxy/bearlab', ''),
      query: Object.fromEntries(url.searchParams),
      headers: { ...route.request().headers() }
    });
    return route.fallback();
  });
  await guestPage.goto(base + '/#/rankings', { waitUntil: 'domcontentloaded' });
  await guestPage.getByText('登录后查看平台排行', { exact: true }).waitFor();
  await guestPage.locator('.rankings-perf-row').first().waitFor();
  const guestText = await guestPage.locator('.rankings-page').innerText();
  assert.match(guestText, /性能观测仍可匿名查看/);
  assert.match(guestText, /平台性能/);
  assert.match(guestText, /Output TPS/);
  assert.equal(await guestPage.locator('.rankings-rank-row').count(), 0);
  assert.equal(guestRequests.some(item => item.path === '/api/rankings'), false);
  const guestPerf = guestRequests.find(item => item.path === '/api/perf-metrics/summary');
  assert.ok(guestPerf);
  assert.equal(guestPerf.headers.authorization, undefined);
  assert.deepEqual(guestErrors, []);
  await guestContext.close();

  console.log('BearLab rankings: periods, model and vendor tables, anonymous performance, TTFT, TPS, model/group detail, empty and failure states passed');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

async function assertRequest(requests, predicate, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (requests.some(predicate)) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.fail('Expected BearLab request was not observed');
}
