import { type AdminKind, type Status } from '../shared.js';
export declare const isOpen: (s: Status) => boolean;
/** Words and rules for each button, beyond what shared.ts says is allowed. */
export declare const ACTION_META: Record<AdminKind, {
    needsText?: boolean;
    confirm?: string;
    tone: 'primary' | 'secondary' | 'ghost';
}>;
export declare const KIND_LABEL: Record<string, string>;
export declare const sizeText: (n: number) => string;
export declare const isImage: (f: {
    type: string;
}) => boolean;
/** Adds files within the limits; returns what was kept and why anything was refused. */
/** `total`: a cap on all the files together, with the words to show when one
 *  would go over it (the preview bar's, MAX_REMOTE_TOTAL). */
export declare function addFiles(have: File[], more: File[], total?: {
    max: number;
    note: string;
}): {
    files: File[];
    errors: string[];
};
export declare const when: (iso: string | null) => string;
