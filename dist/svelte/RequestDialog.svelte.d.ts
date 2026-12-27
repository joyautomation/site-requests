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
};
declare const RequestDialog: import("svelte").Component<$$ComponentProps, {
    open: () => void;
}, "">;
type RequestDialog = ReturnType<typeof RequestDialog>;
export default RequestDialog;
