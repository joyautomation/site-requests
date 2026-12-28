/** A refusal with the HTTP status it answers with; the message is shown to the admin. */
export class RequestError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
        this.name = 'RequestError';
    }
}
/**
 * What a store's `listEvents` throws for an `after` it did not make (and for nothing else): the king's feed
 * answers 400 bad_cursor only for this, so a store failure is a 500 and the watcher keeps its cursor.
 */
export class BadCursorError extends Error {
    constructor(message = 'unknown cursor') {
        super(message);
        this.name = 'BadCursorError';
    }
}
/** By name too, so a store built against another copy of the package still counts. */
export const isBadCursor = (e) => e instanceof BadCursorError || (e instanceof Error && e.name === 'BadCursorError');
