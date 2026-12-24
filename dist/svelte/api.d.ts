import type { AdminKind, RequestDetail, TimelineEvent, RequestSummary, Session } from '../shared.js';
export declare class ApiError extends Error {
    readonly status: number;
    constructor(message: string, status: number);
}
export declare const setApiBase: (b: string) => string;
export declare const getSession: () => Promise<Session>;
export declare const listRequests: (openOnly?: boolean) => Promise<RequestSummary[]>;
export declare const requestForPr: (pr: number) => Promise<RequestSummary>;
export declare const getRequest: (id: string) => Promise<{
    request: RequestDetail;
    events: TimelineEvent[];
}>;
export declare const fileRequest: (f: FormData) => Promise<{
    ok: true;
    id: string;
    title: string;
}>;
/** JSON post, the only kind a cross-origin preview may send (needs a preflight). */
export declare const postEventJson: (id: string, kind: AdminKind, text: string, files?: File[]) => Promise<{
    ok: true;
    status: string;
}>;
/** `preview`: with approve, the id of the king's latest preview event the page showed. */
export declare const postEvent: (id: string, kind: AdminKind, text: string, files?: File[], preview?: string | null) => Promise<{
    ok: true;
    status: string;
}>;
export declare const fileUrl: (id: string) => string;
