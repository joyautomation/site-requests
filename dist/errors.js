/** A refusal with the HTTP status it answers with; the message is shown to the admin. */
export class RequestError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
        this.name = 'RequestError';
    }
}
