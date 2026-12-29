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
  await page.goto('./');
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
  await page.keyboard.type('60');
  await page.keyboard.press('Enter');
  await tool(page, 'Duct');
  const a = await at(page, 40, 20), b = await at(page, 40, 34);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
  await tool(page, 'Outlet');
  await click(page, 70, 20);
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

  await page.reload();
  await expect(page.getByText('1,000 CFM makeup air')).toBeVisible();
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
  await page.goto('./');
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
  await page.goto('./');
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
  const all = await download(page, () => page.getByRole('button', { name: 'All fitting patterns (DXF)' }).click());
  expect(all.name).toMatch(/\.zip$/);
  await page.goto('./');
  await page.screenshot({ path: 'test-results/home.png' });
});

test('3D view: same job, same selection, edits show in both', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./');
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
  await panel.getByLabel('Height to duct centre, ft').fill('10');
  await panel.getByLabel('Height to duct centre, ft').press('Enter');
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(panel.getByLabel('Height to duct centre, ft')).toHaveValue('10');
  await expect(page.getByTestId('plan').getByText(/^(Up|Down) /).first()).toBeAttached();
  expect(errors).toEqual([]);
});
