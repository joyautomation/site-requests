import { type Status, type WaitingOn } from '../shared.js';
type $$ComponentProps = {
    status: Status;
    waiting?: WaitingOn;
};
declare const StatusBadge: import("svelte").Component<$$ComponentProps, {}, "">;
type StatusBadge = ReturnType<typeof StatusBadge>;
export default StatusBadge;
