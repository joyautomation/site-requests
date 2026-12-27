type $$ComponentProps = {
    pr: number;
    /** The main site's origin; every call and link goes there, never to the preview. */
    mainOrigin: string;
    siteName: string;
    signInPath?: string;
    /** The pull request's page, linked when no request belongs to this PR. */
    prUrl?: string;
    isDark?: () => boolean;
    /** The commit this build shows (the site fills it from its build env). Sent on the Send to
     *  production link, so the request page can refuse when a newer preview came in. */
    commit?: string;
};
declare const PreviewBar: import("svelte").Component<$$ComponentProps, {}, "">;
type PreviewBar = ReturnType<typeof PreviewBar>;
export default PreviewBar;
