type $$ComponentProps = {
    pr: number;
    /** The main site's origin; every call and link goes there, never to the preview. */
    mainOrigin: string;
    siteName: string;
    signInPath?: string;
    /** The pull request's page, linked when no request belongs to this PR. */
    prUrl?: string;
    isDark?: () => boolean;
};
declare const PreviewBar: import("svelte").Component<$$ComponentProps, {}, "">;
type PreviewBar = ReturnType<typeof PreviewBar>;
export default PreviewBar;
