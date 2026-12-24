/** Reads a post: multipart from the site's own pages, JSON from the preview bar. */
import { RequestError } from './errors.js';
import { MAX_FILE, MAX_FILES, MAX_REMOTE_TOTAL, remoteTotalNote } from './shared.js';
/** The most a JSON post may carry: the files as base64, plus room for the text. */
export const MAX_JSON = Math.ceil((MAX_REMOTE_TOTAL * 4) / 3) + 64 * 1024;
/** The most any post may carry. The transport has its own caps too. */
export const MAX_BODY = MAX_FILES * MAX_FILE + 256 * 1024;
/** A JSON post is {text, title, where, ui, kind, preview, files: [{name, data: base64}]}.
 *  A declared length over the cap is refused unread. Without one, the
 *  transport's limit (BODY_SIZE_LIMIT) is what caps the read. */
export async function formOf(request, siteName, maxBytes = MAX_BODY) {
    const ct = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const len = Number(request.headers.get('content-length') ?? NaN);
    const json = ct === 'application/json';
    const cap = json ? Math.min(MAX_JSON, maxBytes) : maxBytes;
    const tooLarge = () => new RequestError(413, json ? `That is too large. ${remoteTotalNote(siteName)}` : 'That is too large.');
    if (Number.isFinite(len) && len > cap)
        throw tooLarge();
    if (ct === 'multipart/form-data') {
        try {
            return await request.formData();
        }
        catch {
            throw new RequestError(400, 'The form could not be read.');
        }
    }
    if (!json)
        throw new RequestError(415, 'Send the request as multipart/form-data or JSON.');
    const raw = await request.text();
    if (raw.length > cap)
        throw tooLarge();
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
    for (const k of ['text', 'title', 'where', 'ui', 'kind', 'preview'])
        if (typeof j[k] === 'string' || typeof j[k] === 'boolean')
            f.set(k, j[k] === true ? '1' : String(j[k]));
    const files = Array.isArray(j.files) ? j.files : [];
    let total = 0;
    for (const x of files) {
        if (typeof x?.data !== 'string')
            throw new RequestError(400, 'A file is missing its data.');
        const bytes = Buffer.from(x.data, 'base64');
        if ((total += bytes.length) > MAX_REMOTE_TOTAL)
            throw tooLarge();
        f.append('file', new File([bytes], typeof x.name === 'string' ? x.name : 'pasted'));
    }
    return f;
}
export const filesOf = (f) => f.getAll('file').filter((x) => typeof x !== 'string' && x.size > 0);
