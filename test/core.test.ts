import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = new URL('../src/lib/', import.meta.url);

describe('the core is framework and site agnostic', () => {
	it('imports no SvelteKit, $env, $lib or $app, and names no site or backend', () => {
		const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|svelte)$/.test(f));
		expect(files.length).toBeGreaterThan(5);
		for (const f of files) {
			const src = readFileSync(new URL(f, dir), 'utf8');
			expect([f, src.match(/\$(env|lib|app)\b|@sveltejs\/kit|joyautomation\.com|joycubed|directus/i)?.[0]]).toEqual([f, undefined]);
		}
	});
});

describe('the UI carries no server code', () => {
	it('imports nothing beyond shared, scope, its own folder and svelte', () => {
		const ui = new URL('svelte/', dir);
		for (const f of readdirSync(ui, { encoding: 'utf8' })) {
			const src = readFileSync(new URL(f, ui), 'utf8');
			const from = [...src.matchAll(/(?:from|import\()\s*'([^']+)'/g)].map((m) => m[1]);
			const bad = from.filter((s) => !/^(svelte(\/.*)?|\.\/[\w.]+|\.\.\/(shared|scope)\.js)$/.test(s));
			expect([f, bad]).toEqual([f, []]);
		}
	});
});
