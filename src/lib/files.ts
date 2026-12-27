/**
 * Uploads and the file proxy. The type always comes from the file's magic
 * bytes, never from the client's name or MIME type.
 */
import { MAX_FILE, MAX_FILES } from './shared.js';
import { RequestError } from './errors.js';

/** The file kinds a request may carry, by magic bytes. */
export function sniff(b: Uint8Array): { type: string; ext: string } | null {
	const at = (i: number, ...xs: number[]) => xs.every((x, k) => b[i + k] === x);
	if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: 'image/png', ext: 'png' };
	if (at(0, 0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' };
	if (at(0, 0x47, 0x49, 0x46, 0x38)) return { type: 'image/gif', ext: 'gif' };
	if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { type: 'image/webp', ext: 'webp' };
	if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return { type: 'application/pdf', ext: 'pdf' };
	return null;
}

export type CheckedFile = { name: string; type: string; bytes: Uint8Array };

/** Size, count and kind checks for uploads, before anything is written. */
export async function checkFiles(files: File[]): Promise<CheckedFile[]> {
	if (files.length > MAX_FILES) throw new RequestError(422, `At most ${MAX_FILES} files at a time.`);
	const out: CheckedFile[] = [];
	for (const f of files) {
		if (f.size > MAX_FILE) throw new RequestError(422, `${f.name || 'A file'} is over ${MAX_FILE / 1048576} MB.`);
		const bytes = new Uint8Array(await f.arrayBuffer());
		const kind = sniff(bytes);
		if (!kind) throw new RequestError(422, `${f.name || 'A file'} is not a PNG, JPEG, GIF, WebP or PDF.`);
		const base = (f.name || 'pasted').replace(/[^\w.\- ]+/g, '').replace(/\.[^.]*$/, '').slice(0, 80) || 'pasted';
		out.push({ name: `${base}.${kind.ext}`, type: kind.type, bytes });
	}
	return out;
}

/** The kinds the proxy serves inline: the images checkFiles lets in. PDFs and
 *  anything else go out as a download (a sandboxed inline PDF may not render). */
export const INLINE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** A Content-Disposition value that can't break the header: a plain ASCII
 *  `filename` (no quotes, backslashes or control characters) plus an RFC 5987
 *  `filename*` for the real name when it has anything else. */
export function contentDisposition(name: string, disposition: 'inline' | 'attachment'): string {
	const clean = (name ?? '').replace(/[\p{Cc}\p{Cf}\u0085\u2028\u2029]/gu, '').trim() || 'file';
	const ascii = clean.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
	if (ascii === clean) return `${disposition}; filename="${ascii}"`;
	const star = encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
	return `${disposition}; filename="${ascii}"; filename*=UTF-8''${star}`;
}

/** Every header the file proxy answers with. */
export function fileHeaders(name: string, type: string): Record<string, string> {
	const inline = INLINE_TYPES.includes(type);
	const known = inline || type === 'application/pdf';
	return {
		'content-type': known ? type : 'application/octet-stream',
		'content-disposition': contentDisposition(name, inline ? 'inline' : 'attachment'),
		'content-security-policy': "sandbox; default-src 'none'",
		'cache-control': 'private, max-age=3600',
		// Cached per origin: a preview origin's answer is scoped to its PR.
		vary: 'Origin',
		'x-content-type-options': 'nosniff'
	};
}
