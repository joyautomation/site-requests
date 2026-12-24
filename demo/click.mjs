// Drives the demo in a real browser: file with a picture, list, open, see it, reply, switch request.
import { chromium } from 'playwright';

const BASE = 'http://localhost:5199';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpzOQAAAABJRU5ErkJggg==', 'base64');
const shots = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: process.argv[3] === 'dark' ? 'dark' : 'light' });
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
const shot = (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const step = (s) => console.log('ok', s);

async function file(text) {
	await page.getByRole('button', { name: 'Request', exact: true }).click();
	await page.getByRole('textbox', { name: 'Request' }).fill(text);
	await page.locator('dialog input[type=file]').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: PNG });
	await shot(`dialog`);
	await page.getByRole('button', { name: 'File request' }).click();
	await page.getByRole('link', { name: 'Filed. View it' }).waitFor();
}

await page.goto(BASE, { waitUntil: 'networkidle' });
await file('First request. With a picture.');
step('filed with a PNG (multipart, real Origin)');
await page.getByRole('link', { name: 'Filed. View it' }).click();
await page.getByRole('heading', { name: 'First request' }).waitFor();
const img = page.locator('.timeline img');
await img.waitFor();
await img.evaluate((i) => i.decode());
step('request page shows the image through the file proxy');
await page.getByRole('textbox', { name: 'Reply' }).fill('A reply.');
await page.getByRole('button', { name: 'Reply', exact: true }).click();
await page.getByText('A reply.').waitFor();
step('replied');
await shot('detail');

// From a request's page, open another one: the same component gets a new id.
await file('Second request here.');
await page.getByRole('link', { name: 'Filed. View it' }).click();
await page.getByRole('heading', { name: 'Second request here' }).waitFor();
if (await page.getByText('A reply.').count()) throw new Error('the first request is still shown');
step('switching requests reloads the page');

await page.getByRole('link', { name: 'All requests' }).click();
await page.getByRole('link', { name: /First request/ }).waitFor();
await page.getByRole('link', { name: /Second request here/ }).waitFor();
step('list shows both');
await shot('list');
await browser.close();
if (problems.length) {
	console.log(problems);
	process.exit(1);
}
