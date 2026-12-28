/** The UI. A site mounts RequestButton and RequestDialog for signed-in admins, the two pages under
 *  /admin/requests, and PreviewBar on a preview host. */
export { default as PreviewBar } from './PreviewBar.svelte';
export { default as RequestButton } from './RequestButton.svelte';
export { default as RequestDetail } from './RequestDetail.svelte';
export { default as RequestDialog } from './RequestDialog.svelte';
export { default as RequestList } from './RequestList.svelte';
export { default as StatusBadge } from './StatusBadge.svelte';
export { previewOf, previewPrOf } from '../scope.js';
/** Where the components' calls go: a storefront points them at its own proxy (e.g. `/__sr`). */
export { setApiBase } from './api.js';
