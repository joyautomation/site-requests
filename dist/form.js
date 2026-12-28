/** Reads a post: multipart from the site's own pages, JSON from the preview bar. */
import { RequestError } from './errors.js';
import { MAX_FILE, MAX_FILES, MAX_REMOTE_TOTAL, remoteTotalNote } from './shared.js';
/** The text fields a post may carry. */
const FIELDS = ['text', 'title', 'where', 'ui', 'kind', 'preview'];
const tooMany = () => new RequestError(422, `At most ${MAX_FILES} files at a time.`);
/** The most a JSON post may carry: the files as base64, plus room for the text. */
export const MAX_JSON = Math.ceil((MAX_REMOTE_TOTAL * 4) / 3) + 64 * 1024;
/** The most any post may carry. The transport has its own caps too. */
export const MAX_BODY = MAX_FILES * MAX_FILE + 256 * 1024;
/** A JSON post is {text, title, where, ui, kind, preview, files: [{name, data: base64}]}.
 *  A declared length over the cap is refused unread, and the read stops at the
 *  cap whatever was declared (or for a chunked body, which declares nothing). */
export async function formOf(request, siteName, maxBytes = MAX_BODY) {
    const ct = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const len = Number(request.headers.get('content-length') ?? NaN);
    const json = ct === 'application/json';
    const cap = json ? Math.min(MAX_JSON, maxBytes) : maxBytes;
    const tooLarge = () => new RequestError(413, json ? `That is too large. ${remoteTotalNote(siteName)}` : 'That is too large.');
    if (Number.isFinite(len) && len > cap)
        throw tooLarge();
    if (ct !== 'multipart/form-data' && !json)
        throw new RequestError(415, 'Send the request as multipart/form-data or JSON.');
    const bytes = await readUpTo(request, cap);
    if (!bytes)
        throw tooLarge();
    if (!json) {
        // Count the parts before parsing: a body of a million empty parts must not become a million Files.
        const boundary = /;\s*boundary="?([^";]+)"?/i.exec(request.headers.get('content-type') ?? '')?.[1];
        if (!boundary)
            throw new RequestError(400, 'The form could not be read.');
        if (partsIn(bytes, boundary, MAX_FILES + FIELDS.length) > MAX_FILES + FIELDS.length)
            throw tooMany();
        try {
            const type = request.headers.get('content-type');
            return await new Response(bytes, { headers: { 'content-type': type } }).formData();
        }
        catch {
            throw new RequestError(400, 'The form could not be read.');
        }
    }
    const raw = new TextDecoder().decode(bytes);
    let j;
    try {
        j = JSON.parse(raw);
    }
    catch {
        throw new RequestError(400, 'The request is not valid JSON.');
    }
    if (typeof j !== 'object' || j === null)
        throw new RequestError(400, 'The request is not valid JSON.');
    const f = new FormData();
    for (const k of FIELDS)
        if (typeof j[k] === 'string' || typeof j[k] === 'boolean')
            f.set(k, j[k] === true ? '1' : String(j[k]));
    const files = (Array.isArray(j.files) ? j.files : []);
    // Count and size are checked before anything is decoded: a million empty entries must not become a million
    // Files (review-jc-53 S1).
    if (files.length > MAX_FILES)
        throw tooMany();
    let estimate = 0;
    for (const x of files) {
        if (typeof x?.data !== 'string')
            throw new RequestError(400, 'A file is missing its data.');
        if ((estimate += Math.floor((x.data.length * 3) / 4)) > MAX_REMOTE_TOTAL + 2 * MAX_FILES)
            throw tooLarge();
    }
    let total = 0;
    for (const x of files) {
        const bytes = Buffer.from(x.data, 'base64');
        if ((total += bytes.length) > MAX_REMOTE_TOTAL)
            throw tooLarge();
        f.append('file', new File([bytes], typeof x.name === 'string' ? x.name : 'pasted'));
    }
    return f;
}
/** How many parts a multipart body has, counting no further than `stop + 1`. */
function partsIn(bytes, boundary, stop) {
    const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const delim = Buffer.from(`--${boundary}`);
    let n = -1; // the closing delimiter is not a part
    for (let at = buf.indexOf(delim); at !== -1 && n <= stop; at = buf.indexOf(delim, at + delim.length))
        n++;
    return Math.max(n, 0);
}
/** The whole body, or null as soon as it passes `max` bytes. */
async function readUpTo(request, max) {
    const chunks = [];
    let size = 0;
    // Leaving the loop early cancels the stream.
    for await (const chunk of request.body ?? []) {
        if ((size += chunk.byteLength) > max)
            return null;
        chunks.push(chunk);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
        out.set(c, at);
        at += c.byteLength;
    }
    return out;
}
export const filesOf = (f) => f.getAll('file').filter((x) => typeof x !== 'string' && x.size > 0);
