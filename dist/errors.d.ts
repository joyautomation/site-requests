/** A refusal with the HTTP status it answers with; the message is shown to the admin. */
export declare class RequestError extends Error {
    status: number;
    constructor(status: number, message: string);
}
