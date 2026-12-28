/** A refusal with the HTTP status it answers with; the message is shown to the admin. */
export declare class RequestError extends Error {
    status: number;
    constructor(status: number, message: string);
}
/**
 * What a store's `listEvents` throws for an `after` it did not make (and for nothing else): the king's feed
 * answers 400 bad_cursor only for this, so a store failure is a 500 and the watcher keeps its cursor.
 */
export declare class BadCursorError extends Error {
    constructor(message?: string);
}
/** By name too, so a store built against another copy of the package still counts. */
export declare const isBadCursor: (e: unknown) => boolean;
