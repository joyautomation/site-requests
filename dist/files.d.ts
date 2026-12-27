/** The file kinds a request may carry, by magic bytes. */
export declare function sniff(b: Uint8Array): {
    type: string;
    ext: string;
} | null;
export type CheckedFile = {
    name: string;
    type: string;
    bytes: Uint8Array;
};
/** Size, count and kind checks for uploads, before anything is written. */
export declare function checkFiles(files: File[]): Promise<CheckedFile[]>;
/** The kinds the proxy serves inline: the images checkFiles lets in. PDFs and
 *  anything else go out as a download (a sandboxed inline PDF may not render). */
export declare const INLINE_TYPES: readonly string[];
/** A Content-Disposition value that can't break the header: a plain ASCII
 *  `filename` (no quotes, backslashes or control characters) plus an RFC 5987
 *  `filename*` for the real name when it has anything else. */
export declare function contentDisposition(name: string, disposition: 'inline' | 'attachment'): string;
/** Every header the file proxy answers with. */
export declare function fileHeaders(name: string, type: string): Record<string, string>;
