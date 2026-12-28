type $$ComponentProps = {
    id: string;
    /** What admins call a storefront, from its brand id. */
    brandName?: (brand: string) => string;
    /** The commit the admin looked at on the preview site (the bar's `?commit=`). When it is
     *  not the latest preview's commit, Send to production refuses. */
    commit?: string;
};
declare const RequestDetail: import("svelte").Component<$$ComponentProps, {}, "">;
type RequestDetail = ReturnType<typeof RequestDetail>;
export default RequestDetail;
