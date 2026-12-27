/** The most a JSON post may carry: the files as base64, plus room for the text. */
export declare const MAX_JSON: number;
/** The most any post may carry. The transport has its own caps too. */
export declare const MAX_BODY: number;
/** A JSON post is {text, title, where, ui, kind, preview, files: [{name, data: base64}]}.
 *  A declared length over the cap is refused unread, and the read stops at the
 *  cap whatever was declared (or for a chunked body, which declares nothing). */
export declare function formOf(request: Request, siteName: string, maxBytes?: number): Promise<FormData>;
export declare const filesOf: (f: FormData) => File[];
