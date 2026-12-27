import type { Snippet } from 'svelte';
interface Props {
    variant?: 'primary' | 'secondary' | 'ghost';
    size?: 'sm' | 'md' | 'lg';
    /** Render as a link when set. */
    href?: string;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    /** Stretch to fill the container width. */
    full?: boolean;
    onclick?: (e: MouseEvent) => void;
    children: Snippet;
}
declare const Button: import("svelte").Component<Props, {}, "">;
type Button = ReturnType<typeof Button>;
export default Button;
