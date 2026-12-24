export declare const DRAFT_KEY = "site-request-draft";
export declare const composer: {
    text: string;
    title: string;
    editTitle: boolean;
    ui: boolean;
    where: string;
    useWhere: boolean;
    files: File[];
    sending: boolean;
    msg: null | {
        ok: boolean;
        text: string;
    };
    filed: string;
    /** Set by the dialog; the button calls it. */
    open: null | (() => void);
    /** Waiting-on-you count for the badge. */
    waiting: number;
    /** The session call said 401: sign in again before filing. */
    signedOut: boolean;
};
