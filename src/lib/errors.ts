/** A refusal with the HTTP status it answers with; the message is shown to the admin. */
export class RequestError extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
		this.name = 'RequestError';
	}
}
