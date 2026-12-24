import { type OriginConfig } from './scope.js';
export declare const MAX_OTHER_BODY: number;
export declare const PREVIEW_ROBOTS_TAG = "noindex, nofollow";
/**
 * Whether to refuse a body before it is read: a declared length over `max` (or
 * one that is not a number), or a body with no length at all (chunked). A
 * request with neither header has no body and passes.
 */
export declare function bodyTooLarge(method: string, pathname: string, headers: Headers, max?: number): boolean;
/** A CSP already there (the file proxy's sandbox) stays: the browser enforces both. */
export declare function addNoFrame(headers: Headers): void;
/** The preview origin to answer with CORS, or null. */
export declare function corsOrigin(pathname: string, headers: Headers, config: OriginConfig): string | null;
export declare const corsHeaders: (origin: string) => Record<string, string>;
export type HookConfig = OriginConfig & {
    /** True on a preview deployment: no admin pages or API at all, and noindex. */
    isPreview: boolean;
    /** True for the site's own upload routes, which may take more than `maxOtherBody`. Gets the decoded path. */
    allowLargeBody?: (pathname: string) => boolean;
    maxOtherBody?: number;
};
type HookEvent = {
    url: URL;
    request: Request;
    route?: {
        id: string | null;
    };
};
export type Hook = <E extends HookEvent>(input: {
    event: E;
    resolve: (event: E) => Response | Promise<Response>;
}) => Promise<Response>;
export declare function createHook(config: HookConfig): Hook;
export {};
