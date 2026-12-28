type $$ComponentProps = {
    backHref?: string;
    title?: string;
    /** What admins call a storefront, from its brand id; a storefront's requests carry it. */
    brandName?: (brand: string) => string;
};
declare const RequestList: import("svelte").Component<$$ComponentProps, {}, "">;
type RequestList = ReturnType<typeof RequestList>;
export default RequestList;
