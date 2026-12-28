type $$ComponentProps = {
    followUp?: {
        id: string;
        title: string;
    } | null;
    remote?: boolean;
    onsent?: () => void;
    /** What admins call the site, for the attachment limit's note. */
    siteName?: string;
    /** Whether the page is showing dark; a site with a theme switch passes its own. */
    isDark?: () => boolean;
    /** Where "Filed. View it" goes; a storefront links to the request on the main site. */
    requestHref?: (id: string) => string;
    /** A cap on all attachments together, with the sentence shown when it is passed (a
     *  storefront's proxy carries less than the site itself). */
    totalLimit?: {
        max: number;
        note: string;
    };
};
declare const RequestDialog: import("svelte").Component<$$ComponentProps, {
    open: () => void;
}, "">;
type RequestDialog = ReturnType<typeof RequestDialog>;
export default RequestDialog;
