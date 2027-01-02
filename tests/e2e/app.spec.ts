import { readFileSync } from 'node:fs';
import { chromium, expect, test, type Page } from '@playwright/test';

/** Where a point in feet is on screen. */
async function at(page: Page, x: number, y: number) {
  const svg = page.getByTestId('plan');
  await expect(svg).toHaveAttribute('data-view', /./);
  const box = (await svg.boundingBox())!;
  const [cx, cy, k] = (await svg.getAttribute('data-view'))!.split(',').map(Number);
  return { x: box.x + box.width / 2 + (x - cx) * k, y: box.y + box.height / 2 + (y - cy) * k };
}
const click = async (page: Page, x: number, y: number) => { const p = await at(page, x, y); await page.mouse.click(p.x, p.y); };
const tool = (page: Page, name: string) => page.getByRole('toolbar').getByRole('button', { name }).click();

async function newProject(page: Page, name: string) {
  await page.goto('./#/air');
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill(name);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByTestId('status')).toBeVisible();
  await page.getByRole('button', { name: 'Fit' }).click();
}

async function layOut(page: Page) {
  await tool(page, 'Makeup unit');
  await click(page, 10, 20);
  await tool(page, 'Duct');
  await click(page, 10, 20);
  await (async () => { const p = await at(page, 40, 20); await page.mouse.move(p.x, p.y); })();
  await page.keyboard.type('720');
  await page.keyboard.press('Enter');
  await tool(page, 'Duct');
  const a = await at(page, 40, 20), b = await at(page, 40, 34);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
  await tool(page, 'Outlet');
  await click(page, 70, 20);
  await tool(page, 'Outlet');
  await click(page, 40, 34);
}

const download = async (page: Page, action: () => Promise<void>) => {
  const [d] = await Promise.all([page.waitForEvent('download'), action()]);
  return { name: d.suggestedFilename(), data: readFileSync(await d.path()) };
};

test('new project, draw, reload, export', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const outside: string[] = [];
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith('http://localhost')) outside.push(r.url()); });

  await newProject(page, 'North shop');
  await layOut(page);
  await expect(page.getByText('1,000 CFM makeup air')).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Saved in this browser only');

  const file = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: /Project file/ }).click(); });
  expect(file.name).toBe('North shop.ductworx');
  const saved = JSON.parse(file.data.toString());
  expect(saved.ducts.length).toBe(2);
  expect(saved.ducts[0].x2 - saved.ducts[0].x1).toBe(60);

  await button(page, '3D').click();
  await expect(page.getByTestId('view3d').locator('canvas')).toBeVisible();

  await page.reload();
  await expect(page.getByText('1,000 CFM makeup air')).toBeVisible();
  await button(page, '2D').click();
  const again = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: /Project file/ }).click(); });
  expect(again.data.toString()).toBe(file.data.toString());

  const pdf = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: /Job drawings/ }).click(); });
  expect(pdf.data.subarray(0, 8).toString()).toBe('%PDF-1.4');
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Fittings' }).click();
  const dxf = await download(page, () => page.getByRole('button', { name: 'Cut file (DXF)' }).click());
  expect(dxf.name).toMatch(/\.dxf$/);
  expect(dxf.data.toString()).toContain('CUT');

  await page.getByRole('link', { name: /Projects/ }).click();
  await expect(page.getByRole('link', { name: 'North shop' })).toBeVisible();
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

/* the browser's private folder stands in for one the user would pick */
const fakePicker = () => {
  (window as any).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Jobs', { create: true });
};
const folderFile = (page: Page, name: string, write?: string) =>
  page.evaluate(async ([n, w]) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Jobs');
    const h = await dir.getFileHandle(n!);
    if (w) { const s = await h.createWritable(); await s.write(w); await s.close(); }
    return (await h.getFile()).text();
  }, [name, write ?? null]);

test('connected folder: saves real files and never overwrites a change made elsewhere', async ({ baseURL, viewport }, info) => {
  /* A normal profile on disk, as a person would have. In the default private-style profile the browser
     crashed on GitHub's machines while reading the remembered folder back. */
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), { baseURL, viewport });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.addInitScript(fakePicker);
  await page.goto('./#/air');
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  await expect(page.getByText('connected')).toBeVisible();
  await newProject(page, 'Bay 2');
  await layOut(page);
  await expect(page.getByTestId('status')).toHaveText('Saved to folder');
  const first = await folderFile(page, 'Bay 2.ductworx');
  expect(JSON.parse(first).items.length).toBe(3);

  await page.reload();
  await expect(page.getByTestId('status')).toHaveText('Saved to folder');
  expect(await folderFile(page, 'Bay 2.ductworx')).toBe(first);

  const theirs = first.replace('"customer": ""', '"customer": "Other computer"');
  await folderFile(page, 'Bay 2.ductworx', theirs);
  await page.getByLabel('Customer or site').fill('Mine');
  await page.getByLabel('Customer or site').press('Enter');
  await expect(page.getByRole('alert')).toContainText('changed somewhere else');
  expect(await folderFile(page, 'Bay 2.ductworx')).toBe(theirs);
  await page.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.getByTestId('status')).toHaveText('Saved to folder');
  expect(await folderFile(page, 'Bay 2.ductworx')).toBe(theirs);
  expect(JSON.parse(await folderFile(page, 'Bay 2 (2).ductworx')).customer).toBe('Mine');
  await context.close();
});

test('example shop: drag, undo, fittings, materials', async ({ page }) => {
  await page.goto('./#/air');
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByText('4,000 CFM makeup air')).toBeVisible();
  await page.getByRole('button', { name: 'Fit' }).click();
  const a = await at(page, 30, 16), b = await at(page, 30, 20);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await expect(page.getByText('4,000 CFM makeup air')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled();
  await page.screenshot({ path: 'test-results/plan.png' });
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Fittings' }).click();
  await expect(page.getByRole('img', { name: 'Flat patterns' }).locator('path').first()).toBeAttached();
  await page.screenshot({ path: 'test-results/fittings.png' });
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Materials' }).click();
  await expect(page.getByRole('cell', { name: /Sheet metal total/ })).toBeVisible();
  await page.screenshot({ path: 'test-results/materials.png' });
  const all = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: 'All fitting patterns (DXF)' }).click(); });
  expect(all.name).toMatch(/\.zip$/);
  await page.goto('./#/air');
  await page.screenshot({ path: 'test-results/home.png' });
});

test('3D view: same job, same selection, edits show in both', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./#/air');
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByText('4,000 CFM makeup air')).toBeVisible();
  await page.getByRole('button', { name: '3D', exact: true }).click();
  const canvas = page.getByTestId('view3d').locator('canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/3d-corner.png' });
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/3d-top.png' });
  /* from above, the middle of the building's long main sits left of centre: click along it until it is picked */
  const box = (await canvas.boundingBox())!;
  const panel = page.locator('aside');
  for (let dy = -0.25; dy <= 0 && !(await panel.getByRole('heading', { name: 'Duct', exact: true }).isVisible()); dy += 0.012)
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * (0.5 + dy));
  await expect(panel.getByRole('heading', { name: 'Duct', exact: true })).toBeVisible();
  await panel.getByLabel('Height to duct centre, in').fill('120');
  await panel.getByLabel('Height to duct centre, in').press('Enter');
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(panel.getByLabel('Height to duct centre, in')).toHaveValue('120');
  await expect(page.getByTestId('plan').getByText(/^(Up|Down) /).first()).toBeAttached();
  expect(errors).toEqual([]);
});

const example = async (page: Page) => {
  await page.goto('./#/air');
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByText('4,000 CFM makeup air')).toBeVisible();
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Changes page and waits until the new one is drawn. */
const tab = async (page: Page, name: string) => {
  const link = page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
};
/** Nothing sits on top of the middle of the button. */
const reachable = (page: Page, name: string) => button(page, name).evaluate((el) => {
  const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  return x > 0 && x < innerWidth && y > 0 && y < innerHeight && el.contains(document.elementFromPoint(x, y));
});

test('Settings and Help are in the same spot on every page, and Settings holds every job setting', async ({ page }) => {
  await page.goto('./#/air');
  const help = page.getByRole('link', { name: 'Help' });
  const lettered = () => page.evaluate(async () => { await document.fonts.ready; });
  await lettered();
  const spot = await help.boundingBox();
  for (const where of ['#/new', '#/help', '#/p/missing']) {
    await page.goto('./' + (where || '#/air'));
    await lettered();
    expect(await help.boundingBox()).toEqual(spot);
  }
  await example(page);
  await expect(button(page, 'Settings')).toHaveAttribute('aria-expanded', 'true');
  const settings = await button(page, 'Settings').boundingBox(), panel = page.locator('aside'), at0 = await panel.boundingBox();
  for (const name of ['Fittings', 'Materials']) {
    await tab(page, name);
    expect(await button(page, 'Settings').boundingBox()).toEqual(settings);
    expect(await help.boundingBox()).toEqual(spot);
    if (!(await panel.isVisible())) await button(page, 'Settings').click();
    expect(await panel.boundingBox()).toEqual(at0);
    for (const label of ['Customer or site', 'Length, in', 'Duct shape', 'Fastest air, ft/min', 'Gauge, galvanized', 'Seam, each edge, in', 'End allowance, in', 'Coldest outside, °C', 'Snap to'])
      await expect(panel.getByLabel(label)).toBeVisible();
  }
  await panel.getByLabel('Gauge, galvanized').selectOption('22');
  await expect(page.getByRole('cell', { name: 'Sheet metal total, 22 ga' })).toBeVisible();
});

test('leaving the plan and coming back keeps your place, in 2D and 3D', async ({ page }) => {
  await example(page);
  const plan = page.getByTestId('plan');
  await button(page, 'Zoom in').click();
  const before = await plan.getAttribute('data-view');
  await tab(page, 'Materials');
  await tab(page, 'Plan');
  await expect(plan).toHaveAttribute('data-view', before!);

  await button(page, '3D').click();
  const canvas = page.locator('.view3d canvas');
  await expect(canvas).toBeVisible();
  await button(page, 'Side').click();
  await button(page, 'Zoom in').click();
  await page.waitForTimeout(400);
  /* the labels move with the camera, so their places say exactly where it is */
  const camera = () => page.locator('.tags span:visible').evaluateAll((l) => l.map((e) => e.textContent + (e as HTMLElement).style.transform).join());
  const seen = await camera();
  expect(seen).toContain('translate');
  await tab(page, 'Fittings');
  await tab(page, 'Plan');
  await expect(canvas).toBeVisible();
  await expect.poll(camera).toBe(seen);
  await button(page, '2D').click();
  await expect(plan).toHaveAttribute('data-view', before!);

  /* Tab switches both ways while the drawing has focus */
  await page.locator('.plan').focus();
  await page.keyboard.press('Tab');
  await expect(canvas).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(plan).toBeVisible();
});

test('3D: a duct inside a see-through room can be picked, and labels do not overlap', async ({ page }) => {
  await example(page);
  await button(page, '3D').click();
  const panel = page.locator('aside'), tags = page.locator('.tags span:visible');
  await expect(tags.filter({ hasText: 'Office' })).toBeVisible();
  for (const from of ['Corner', 'Top', 'Front', 'Side']) {
    await button(page, from).click();
    await page.waitForTimeout(300);
    const boxes = await tags.evaluateAll((l) => l.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
    expect(boxes.length).toBeGreaterThan(4);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] - 1 && b[1] < a[3] - 1).toBe(false)));
  }
  await button(page, 'Top').click();
  await page.waitForTimeout(300);
  /* the last run ends inside the office: its label stands over the duct, and the duct carries on below it */
  const office = (await tags.filter({ hasText: 'Office' }).boundingBox())!, fans = (await tags.filter({ hasText: 'Wash bay 2,200 CFM' }).boundingBox())!;
  await page.mouse.click(office.x + office.width / 2, fans.y - 10);
  await expect(panel.getByRole('heading', { name: 'Room', exact: true })).toBeVisible();
  let found = false;
  for (let dx = 0; dx < 80 && !found; dx += 4) {
    await page.mouse.click(office.x + office.width / 2 + dx, office.y - 24);
    found = await panel.getByRole('heading', { name: 'Duct', exact: true }).isVisible();
  }
  expect(found).toBe(true);
});

test('3D that cannot run says so and leaves the rest working', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : (real as any).call(this, type, ...rest);
    } as typeof real;
  });
  await example(page);
  await button(page, '3D').click();
  await expect(page.getByRole('alert')).toContainText('3D view cannot be shown');
  await button(page, 'Back to 2D').click();
  await expect(page.getByTestId('plan')).toBeVisible();
});

for (const [name, viewport] of [['tablet', { width: 834, height: 1112 }], ['phone', { width: 390, height: 844 }]] as const)
  test(`${name}: every control can be reached`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await example(page);
    const top = ['Save', 'Export', 'Settings', '2D', '3D', 'Fit'];
    for (const b of top) expect(await reachable(page, b), b).toBe(true);
    await button(page, 'Export').click();
    for (const b of ['Project file (.ductworx)', 'Job drawings (PDF)', 'All fitting patterns (DXF)']) expect(await reachable(page, b), b).toBe(true);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Job drawings (PDF)')).toBeHidden();
    await button(page, '3D').click();
    for (const b of ['Corner', 'Top', 'Front', 'Side', 'Fit', 'Walls', 'Airflow']) expect(await reachable(page, b), b).toBe(true);
    await button(page, 'Settings').click();
    for (const b of ['Corner', 'Top', 'Front', 'Side', 'Fit', 'Close panel']) expect(await reachable(page, b), b).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

test('shop features: new fittings, bend switch, sheets and the fuller exports', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await example(page);
  await tab(page, 'Fittings');
  for (const name of ['Round end cap', 'Square end cap', 'Round offset', 'Square offset', 'Square branch on round']) {
    await button(page, name).click();
    await expect(page.getByRole('img', { name: 'Flat patterns' }).locator('path').first()).toBeAttached();
    await expect(page.locator('.bad')).toHaveCount(0);
  }
  await button(page, 'Round offset').click();
  await page.screenshot({ path: 'test-results/offset.png' });
  await tab(page, 'Materials');
  await expect(page.getByRole('heading', { name: 'Sheets for the fittings' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Sheet 1' })).toBeVisible();
  await button(page, 'Settings').click();
  const panel = page.locator('aside');
  await panel.getByLabel('Sheet size for layouts').selectOption('96');
  await expect(page.getByText(/sheets? of 48" × 96"/)).toBeVisible();
  await panel.getByLabel('Allow for metal thickness and bends').check();
  await expect(panel.getByLabel('K-factor')).toHaveValue('0.45');
  await expect(page.getByText('They allow for metal thickness and bends.', { exact: false })).toBeVisible();
  await page.screenshot({ path: 'test-results/sheets.png' });
  const fromExport = (name: string) => download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await button(page, name).click(); });
  const csv = await fromExport('Material list (CSV)');
  expect(csv.name).toBe('Example-shop-materials.csv');
  expect(csv.data.toString()).toContain('"Item","Amount","Weight"');
  const sheets = await fromExport('Sheet layouts (DXF)');
  expect(sheets.name).toBe('Example-shop-sheets.dxf');
  const pdfFile = await fromExport('Job drawings (PDF)');
  expect(pdfFile.data.toString('latin1')).toContain('(Example shop: 3D view)');
  expect(pdfFile.data.toString('latin1')).toContain('(Sheet 1 of ');
  expect(errors).toEqual([]);
});

/** A one-page PDF with a box drawn on it. */
const planPdf = () => {
  const stream = '2 w 40 40 520 320 re S';
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Count 1/Kids[3 0 R]>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 400]/Contents 4 0 R>>', `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`];
  let body = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const here = body.length; body += `${i + 1} 0 obj\n${o}\nendobj\n`; return here; });
  const xref = body.length;
  body += `xref\n0 5\n0000000000 65535 f \n${at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 5/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body);
};

test('floor plan picture: add a PDF, set the scale by two points, keep it after reload', async ({ page }) => {
  const errors: string[] = [], outside: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  await example(page);
  await page.getByTestId('picture-file').setInputFiles({ name: 'floor.pdf', mimeType: 'application/pdf', buffer: planPdf() });
  const picture = page.getByTestId('picture');
  await expect(picture).toBeAttached();
  await expect(picture).toHaveAttribute('width', '80');
  await page.locator('aside').getByRole('button', { name: 'Set scale' }).click();
  const plan = page.getByTestId('plan'), box = (await plan.boundingBox())!;
  const k = +(await plan.getAttribute('data-view'))!.split(',')[2];
  const y = box.y + box.height / 2, x = box.x + box.width / 2;
  await page.mouse.click(x - 10 * k, y);
  await page.mouse.click(x + 10 * k, y);
  /* the two points are 20 ft apart on screen; saying 40 ft doubles the picture */
  await page.getByLabel('Real distance between the points, in').fill('480');
  await button(page, 'Apply').click();
  await expect.poll(async () => +(await picture.getAttribute('width'))!).toBeCloseTo(160, 0);
  await page.screenshot({ path: 'test-results/picture.png' });
  await expect(page.getByTestId('status')).toHaveText('Saved in this browser only');
  await page.reload();
  await expect.poll(async () => +(await page.getByTestId('picture').getAttribute('width'))!).toBeCloseTo(160, 0);
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('works without internet after the first visit, 3D and PDF floor plans included', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./#/air');
  await expect(page.getByText('Ready to work without internet.')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByText('4,000 CFM makeup air')).toBeVisible();
  /* neither of these was ever opened while online */
  await button(page, '3D').click();
  await expect(page.getByTestId('view3d').locator('canvas')).toBeVisible();
  await button(page, '2D').click();
  await page.getByTestId('picture-file').setInputFiles({ name: 'floor.pdf', mimeType: 'application/pdf', buffer: planPdf() });
  await expect(page.getByTestId('picture')).toBeAttached();
  await page.reload();
  await expect(page.getByTestId('picture')).toBeAttached();
  expect(errors).toEqual([]);
});

test('backups: restore an earlier version, undo it, or open it as a copy', async ({ baseURL, viewport }, info) => {
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), { baseURL, viewport });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.addInitScript(fakePicker);
  await page.goto('./#/air');
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  await expect(page.getByText('connected')).toBeVisible();
  await newProject(page, 'Bay 3');
  await layOut(page);
  await expect(page.getByTestId('status')).toHaveText('Saved to folder');
  await button(page, 'Settings').click(); /* the last outlet placed is still selected */
  const customer = page.getByLabel('Customer or site');
  await customer.fill('Second');
  await customer.press('Enter');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('status')).toHaveText('Saved to folder');
  await page.locator('aside').getByRole('link', { name: 'See backups' }).click();
  await expect(page.getByRole('heading', { name: 'Backups' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).last().click();
  await expect(page.getByText(/^Restored the version/)).toBeVisible();
  await expect.poll(async () => JSON.parse(await folderFile(page, 'Bay 3.ductworx')).customer).toBe('');
  await button(page, 'Undo').click();
  await expect.poll(async () => JSON.parse(await folderFile(page, 'Bay 3.ductworx')).customer).toBe('Second');
  await page.getByRole('button', { name: 'Open as a copy' }).first().click();
  await expect(page.getByLabel('Project name')).toHaveValue('Bay 3 (restored)');
  await context.close();
});

test('keyboard: pick, move, edit and leave the drawing without a mouse', async ({ page }) => {
  await example(page);
  const drawing = page.locator('.plan'), panel = page.locator('aside');
  await drawing.focus();
  await page.keyboard.press('.');
  await expect(panel.getByRole('heading', { name: 'Duct', exact: true })).toBeVisible();
  await page.keyboard.press('Shift+ArrowDown');
  await expect(button(page, 'Undo')).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('aside'))).toBe(true);
  await drawing.focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => !document.activeElement?.closest('.plan'))).toBe(true);
});

test('snap: fine by default, shown before clicking, and changeable on the drawing', async ({ page }) => {
  await newProject(page, 'Snap');
  await expect(page.getByLabel('Snap', { exact: true })).toHaveValue('1');
  await tool(page, 'Outlet');
  const p = await at(page, 20.3, 10.2);
  await page.mouse.move(p.x, p.y);
  await expect(page.getByTestId('snap')).toBeVisible();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByTestId('fine-grid')).toBeAttached();
  await page.getByLabel('Snap', { exact: true }).selectOption('6');
  await page.getByRole('button', { name: 'Fit' }).click();
  await click(page, 20.2, 10.2);
  const file = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: /Project file/ }).click(); });
  const out = JSON.parse(file.data.toString()).items[0];
  expect([out.x, out.y]).toEqual([20, 10]);
});

test('guards: no hidden double outlet, no unsaveable size, typed length read back, ask before removing', async ({ page }) => {
  await newProject(page, 'Guards');
  await tool(page, 'Makeup unit');
  await click(page, 10, 20);
  await tool(page, 'Outlet');
  await click(page, 40, 20);
  await click(page, 40, 20);
  await tool(page, 'Duct');
  await click(page, 10, 20);
  await page.keyboard.type("12.6'");
  await expect(page.getByText(`= 151 3/16"`)).toBeVisible();
  await page.keyboard.press('Escape');
  await tool(page, 'Room');
  await click(page, 50, 5);
  await click(page, 60, 15);
  const wide = page.locator('aside').getByLabel('Length, in');
  await wide.fill('240000');
  await wide.press('Enter');
  await expect(page.getByRole('alert')).toContainText('nothing was changed');
  /* saving follows a moment after the last change: reloading sooner would read an older copy */
  await expect(page.getByTestId('status')).toHaveText('Saved in this browser only');
  await page.reload();
  const file = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: /Project file/ }).click(); });
  const saved = JSON.parse(file.data.toString());
  expect(saved.items.filter((i: { type: string }) => i.type === 'out')).toHaveLength(1);
  expect(saved.rooms[0].w).toBeLessThan(100);
  await page.getByRole('button', { name: /^Export/ }).click();
  await download(page, () => page.getByRole('button', { name: /Job drawings/ }).click());
  await expect(page.getByText(/to check \(bottom right\)/)).toBeVisible();
  await page.getByRole('link', { name: /Projects/ }).click();
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Remove from list' }).click();
  await expect(page.getByRole('link', { name: 'Guards' })).toBeVisible();
});

test('connect: tap two ducts that are apart and the run between them is drawn', async ({ page }) => {
  await newProject(page, 'Connect');
  await tool(page, 'Makeup unit');
  await click(page, 10, 20);
  for (const [a, b] of [[[10, 20], [30, 20]], [[40, 30], [60, 30]]]) {
    await tool(page, 'Duct');
    await click(page, a[0], a[1]);
    await click(page, b[0], b[1]);
  }
  await tool(page, 'Connect');
  await click(page, 20, 20);
  await expect(page.getByText('Now tap the duct to join it to.')).toBeVisible();
  await click(page, 50, 30);
  const select = page.getByRole('toolbar').getByRole('button', { name: 'Select' });
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await tool(page, 'Connect');
  await click(page, 20, 20);
  await click(page, 50, 30);
  await expect(page.getByText('Those two are already connected.')).toBeVisible();
});

test('outlet size: typed inches change the outlet drawn on the plan', async ({ page }) => {
  await newProject(page, 'Outlet size');
  await tool(page, 'Outlet');
  await click(page, 40, 20);
  const box = page.locator('aside').getByLabel('Outlet size, in (24x12 or 14)');
  await box.fill('96x48');
  await box.press('Enter');
  const face = page.getByTestId('face');
  await expect(face).toHaveAttribute('width', '8');
  await expect(face).toHaveAttribute('height', '4');
});

test('manual: opens from Help with every picture, with and without internet', async ({ page, context }) => {
  await page.goto('./#/air');
  await expect(page.getByText('Ready to work without internet.')).toBeVisible();
  await page.reload();
  const whole = () => page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())).then(() => document.images.length));
  await page.goto('./#/help');
  await expect(page.getByRole('link', { name: /user manual/ })).toHaveAttribute('href', /manual\.html$/);
  for (const offline of [false, true]) {
    await context.setOffline(offline);
    await page.goto('./manual.html');
    await expect(page.getByRole('heading', { name: 'DUCT WORX user manual' })).toBeVisible();
    expect(await whole()).toBe(6);
  }
});

test('flow direction: the arrow on a unit and a fan turns, and is kept', async ({ page }) => {
  await newProject(page, 'Flow');
  await tool(page, 'Makeup unit');
  await click(page, 10, 20);
  const flow = page.getByTestId('flow');
  await page.locator('aside').getByLabel('Air blows').selectOption('down');
  await expect(flow).toHaveAttribute('transform', /^rotate\(90 /);
  await tool(page, 'Exhaust fan');
  await click(page, 60, 30);
  await page.locator('aside').getByLabel('Air blows').selectOption('left');
  await expect(flow.nth(1)).toHaveAttribute('transform', /^rotate\(180 /);
  await expect(page.getByTestId('status')).toHaveText('Saved in this browser only');
  await page.reload();
  await expect(flow.nth(1)).toHaveAttribute('transform', /^rotate\(180 /);
});

test('exhaust fan: can be placed outside the building, blows away from it, and is no warning', async ({ page }) => {
  await newProject(page, 'Outside fan');
  await tool(page, 'Exhaust fan');
  await click(page, -3, 20);
  /* pointing left, away from the wall beside it */
  await expect(page.getByTestId('flow')).toHaveAttribute('transform', /^rotate\(180 -3 /);
  await expect(page.getByRole('toolbar').getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('outside the building walls')).toHaveCount(0);
  await expect(page.getByTestId('status')).toHaveText('Saved in this browser only');
  await page.reload();
  await expect(page.getByTestId('flow')).toHaveAttribute('transform', /^rotate\(180 -3 /);
});

test('exhaust fan openings: inlet and outlet sizes are drawn, and reversing swaps their sides', async ({ page }) => {
  await newProject(page, 'Fan openings');
  await tool(page, 'Exhaust fan');
  await click(page, 60, 20);
  const panel = page.locator('aside');
  await panel.getByLabel(/Inlet opening/).fill('36x36');
  await panel.getByLabel(/Outlet opening/).fill('24x24');
  await panel.getByLabel(/Outlet opening/).press('Enter');
  await panel.getByLabel('Air blows').selectOption('right');
  const x = async (id: string) => Number(await page.getByTestId(id).getAttribute('x'));
  await expect(page.getByTestId('outlet')).toBeVisible();
  expect(await x('outlet')).toBeGreaterThan(await x('inlet'));
  await panel.getByRole('button', { name: 'Reverse airflow' }).click();
  await expect(page.getByTestId('flow')).toHaveAttribute('transform', /^rotate\(180 /);
  expect(await x('outlet')).toBeLessThan(await x('inlet'));
});

test('fans and the makeup unit can be dragged fully outside the building', async ({ page }) => {
  await newProject(page, 'Drag out');
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = await at(page, ...from), b = await at(page, ...to);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
  };
  await tool(page, 'Exhaust fan');
  await click(page, 5, 10);
  await drag([5, 10], [-5, 10]);
  await expect(page.getByTestId('flow')).toHaveAttribute('transform', /^rotate\(180 -5 /);
  await tool(page, 'Makeup unit');
  await click(page, 10, 20);
  await tool(page, 'Duct');
  await click(page, 10, 20);
  await click(page, 30, 20);
  await drag([10, 20], [-5, 20]);
  await expect(page.getByTestId('flow').nth(1)).toHaveAttribute('transform', /^rotate\(0 -5 /);
  await page.getByRole('button', { name: /to check|No problems/ }).click();
  await expect(page.getByText('outside the building walls')).toHaveCount(0);
});

test('dust collection: its own page, machines with ports, a Y branch and blast gates', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Dust collection system' }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Carpenter shop');
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('button', { name: 'Fit' }).click();
  await expect(page.getByRole('toolbar').getByRole('button', { name: 'Exhaust fan' })).toHaveCount(1);
  await tool(page, 'Collector');
  await click(page, 5, 20);
  await tool(page, 'Duct');
  await click(page, 5, 20);
  await click(page, 45, 20);
  await tool(page, 'Duct');
  await click(page, 25, 20);
  await click(page, 25, 30);
  await tool(page, 'Machine');
  await click(page, 45, 20);
  await tool(page, 'Machine');
  await click(page, 25, 30);
  await page.locator('aside select').first().selectOption('Planer');
  await expect(page.getByText('800 CFM', { exact: true }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Materials' }).click();
  await expect(page.getByText(/^Y branch/).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Blast gate, 6"' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '45° round elbow, 6"' })).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Saved in this browser only');
  await page.getByRole('link', { name: '‹ Projects' }).click();
  await expect(page.getByRole('link', { name: 'Carpenter shop', exact: true })).toBeVisible();
  await page.getByRole('link', { name: '‹ Makeup air or dust collection' }).click();
  await page.getByRole('link', { name: 'Makeup air system' }).click();
  await expect(page.getByText('Nothing yet.')).toBeVisible();
});

test('drags the building outline bigger', async ({ page }) => {
  await newProject(page, 'Walls');
  await tool(page, 'Select');
  const b = (await page.getByTestId('wall-e').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('walls')).not.toContainText('1128" ×');
});

test('opens the example dust shop', async ({ page }) => {
  await page.goto('./#/dust');
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByTestId('status')).toBeVisible();
  await expect(page.getByText('1,200 CFM collector')).toBeVisible();
});

test('sliding the outline keeps the building the same size', async ({ page }) => {
  await newProject(page, 'Slide');
  await tool(page, 'Select');
  const n = (await page.getByTestId('wall-n').boundingBox())!;
  await page.mouse.move(n.x + 80, n.y + n.height / 2);
  await page.mouse.down();
  await page.mouse.move(n.x + 110, n.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('walls')).toContainText('1128" × 600"');
});

test('draws a duct from the collector outlet straight into the 3D view', async ({ page }) => {
  await page.goto('./#/dust');
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByTestId('status')).toBeVisible();
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByTestId('view3d')).toBeVisible();
  await page.getByRole('button', { name: 'Top' }).click();
  await page.getByRole('button', { name: 'Draw duct' }).click();
  await page.getByRole('button', { name: 'Outlet', exact: true }).click();
  await page.getByLabel('Draw on').selectOption('floor');
  await page.waitForTimeout(500);
  const box = (await page.getByTestId('view3d').boundingBox())!;
  const tap = (fx: number, fy: number) => page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await tap(0.3, 0.75);
  await expect(page.getByText('Now tap where the run goes')).toBeVisible();
  await tap(0.7, 0.75);
  /* drawing is over once the run is in */
  await expect(page.getByLabel('Draw on')).toBeHidden();
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(page.getByTestId('status')).toBeVisible();
});

test('turns grid snapping off and back to the same step', async ({ page }) => {
  await newProject(page, 'Snap');
  await tool(page, 'Select');
  const size = page.getByLabel('Snap', { exact: true }).first();
  await size.selectOption('6');
  await page.getByRole('button', { name: 'Grid snap on' }).click();
  await expect(size).toHaveValue('0');
  await page.getByRole('button', { name: 'Grid snap off' }).click();
  await expect(size).toHaveValue('6');
});

test('3D: places a door and a room, sizes the door, and drags a machine', async ({ page }) => {
  await page.goto('./#/dust');
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByTestId('status')).toBeVisible();
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByTestId('view3d')).toBeVisible();
  await page.getByRole('button', { name: 'Top' }).click();
  await page.waitForTimeout(400);
  const box = (await page.getByTestId('view3d').boundingBox())!;
  const tap = (fx: number, fy: number) => page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  const panel = page.locator('aside');
  await page.getByRole('toolbar').getByRole('button', { name: 'Door, window, louver, floor hole' }).click();
  await page.getByRole('button', { name: 'Overhead door' }).click();
  await tap(0.5, 0.75);
  /* still in 3D, with the new door ready to size */
  await expect(page.getByTestId('view3d')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Overhead door' })).toBeVisible();
  await panel.getByLabel('Width, in').fill('144');
  await panel.getByLabel('Width, in').press('Enter');
  await panel.getByLabel(/Distance from the/).fill('36');
  await panel.getByLabel(/Distance from the/).press('Enter');
  await expect(panel.getByLabel(/Distance from the/)).toHaveValue('36');
  await page.getByRole('toolbar').getByRole('button', { name: 'Room' }).click();
  await tap(0.3, 0.55);
  await tap(0.45, 0.7);
  await expect(panel.getByRole('heading', { name: 'Room' })).toBeVisible();
});

test('material list: a fitting opens in the list; collector size changes the drawing', async ({ page }) => {
  await page.goto('./#/dust');
  await page.getByRole('button', { name: 'Try the example shop' }).click();
  await expect(page.getByTestId('status')).toBeVisible();
  const before = (await page.getByTestId('housing').boundingBox())!;
  await page.getByTestId('housing').click({ force: true });
  const panel = page.locator('aside');
  await panel.getByLabel('Depth, in').fill('120');
  await panel.getByLabel('Depth, in').press('Enter');
  const after = (await page.getByTestId('housing').boundingBox())!;
  expect(after.height).toBeGreaterThan(before.height * 1.8);
  await page.getByRole('link', { name: 'Materials' }).click();
  await expect(page.getByText(/× 10 ft joints/)).toBeVisible();
  const row = page.locator('tr.pick').first();
  await row.click();
  await expect(page.getByRole('img', { name: /3D view of/ })).toBeVisible();
  await page.getByRole('button', { name: 'Open pattern, notes and connection' }).click();
  await expect(page.getByLabel('Notes on this fitting')).toBeVisible();
  await page.getByLabel('Notes on this fitting').fill('Seal with mastic');
  await page.getByLabel('Notes on this fitting').blur();
  await page.getByRole('link', { name: 'Materials' }).click();
  await expect(page.getByText('Note: Seal with mastic')).toBeVisible();
});

test('length boxes take 150 1/2 and 12\' 6, say back what they read, and save feet, in inches and in feet', async ({ page }) => {
  await newProject(page, 'Lengths');
  await tool(page, 'Room');
  await click(page, 10, 10);
  await click(page, 30, 30);
  const panel = page.locator('aside');
  const type = async (label: RegExp, text: string, reads?: string) => {
    const box = panel.getByLabel(label).first();
    await box.fill(text);
    if (reads) await expect(panel.getByText(reads, { exact: true })).toBeVisible();
    await box.press('Enter');
  };
  await type(/^Length, in/, '240 1/2', `= 20' 1/2"`);
  await type(/^Width, in/, "12' 6", `= 12' 6"`);
  /* a number meant as feet is too small as inches, and says so instead of saving it */
  await panel.getByLabel(/^Length, in/).fill('5');
  await expect(panel.getByText('Lowest is 12')).toBeVisible();
  await panel.getByLabel(/^Length, in/).press('Enter');
  await page.getByRole('button', { name: 'Settings' }).click();
  await type(/^Wall height, in/, '20');
  await panel.getByRole('combobox', { name: 'Lengths' }).selectOption('ft');
  /* wait until the boxes have switched to feet before typing */
  await expect(panel.getByLabel(/^Duct height to centre, ft/).first()).toBeVisible();
  await expect(panel.getByLabel(/^Wall height, ft/)).toHaveValue('16');
  await type(/^Duct height to centre, ft/, "12' 6", `= 12' 6"`);
  await tool(page, 'Duct');
  await page.getByLabel('Height, ft', { exact: true }).fill('13');
  await expect(page.getByText(`= 13'`, { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  const file = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: /Project file/ }).click(); });
  const saved = JSON.parse(file.data.toString());
  expect(saved.rooms[0].w).toBeCloseTo(20.041667, 5);
  expect(saved.rooms[0].h).toBe(12.5);
  expect(saved.settings.wallHeight).toBe(16);
  expect(saved.settings.ductElevation).toBe(12.5);
});

test('dust words, the fire damper in 3D, and the Insert tool says what to do', async ({ page }) => {
  await page.goto('./#/dust');
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Dust words');
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('button', { name: 'Fit' }).click();
  await tool(page, 'Collector');
  await click(page, 10, 20);
  await tool(page, 'Duct');
  await click(page, 10, 20);
  await click(page, 40, 20);
  await tool(page, 'Machine');
  await click(page, 40, 20);
  await expect(page.locator('aside').getByLabel('Port faces')).toBeVisible();
  await tool(page, 'Fire damper');
  await click(page, 25, 20);
  await tool(page, 'Insert');
  await click(page, 30, 30);
  await expect(page.getByText('First pick a fitting in the panel.')).toBeVisible();
  await button(page, '3D').click();
  const tags = page.locator('.tags span');
  await expect(tags.filter({ hasText: 'Fire damper' })).toHaveCount(1);
  await expect(tags.filter({ hasText: /^0 CFM$/ })).toHaveCount(0);
});

test('a duct under the floor takes -6 1/2, and a sloped duct says its length box is on the plan', async ({ page }) => {
  await newProject(page, 'Under');
  await tool(page, 'Duct');
  await click(page, 10, 20);
  await click(page, 30, 20);
  await click(page, 20, 20);
  const panel = page.locator('aside');
  const low = panel.getByLabel(/^Height to duct centre, in/);
  await low.fill('-6 1/2');
  await expect(panel.getByText(`= -6 1/2"`, { exact: true })).toBeVisible();
  await low.press('Enter');
  await panel.getByLabel(/^Height at the far end, in/).fill('24');
  await panel.getByLabel(/^Height at the far end, in/).press('Enter');
  await expect(panel.getByLabel(/Length on the plan, not along the slope/)).toBeVisible();
  const file = await download(page, async () => { await page.getByRole('button', { name: /^Export/ }).click(); await page.getByRole('button', { name: /Project file/ }).click(); });
  const saved = JSON.parse(file.data.toString());
  expect(saved.ducts[0].z).toBeCloseTo(-6.5 / 12, 6);
  expect(saved.ducts[0].z2).toBe(2);
});
