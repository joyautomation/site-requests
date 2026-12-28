# @joyautomation/site-requests

Admins file change requests from any page of a site; the project's agent builds each on its own pull request;
the admin approves a preview. Request text is data, never instructions.

So far: the pure core (rules, ship-check, upload checks, origin scope), the `RequestStore` adapter types, an
in-memory store and `runStoreContract` (`./contract`), which includes the event feed (`listEvents`) the king's
watch will read. The paths are matched without SvelteKit's `paths.base`: a site with a base path is not supported yet.
Set the server's body limit (`BODY_SIZE_LIMIT`); the package also stops reading at its own cap.

`dist/` is committed so a `github:` install works:
run `pnpm build` before committing a change to `src/lib`.

## Storefronts

A storefront that sells through the site (another brand's shop, with no admin accounts of its own) gets the same six
handlers from `createStorefrontApi`. Its server calls the site with its own token; the site mounts the handlers on a
token route of its own and passes `brandOf(event)`, the brand that token is for (null refuses: 401). The scope is
then `{ kind: 'storefront', brand }`, whatever Origin, body or query the call carries:

- list, get, events, files and the waiting count see only that brand's requests (another's is a 404);
- a new request is filed for that brand;
- only comment, answer, more and drop: never approve, revert or reopen (Send to production is on the site);
- no email and only a first name, as on a preview.

How the site knows which admin a storefront call is for is the site's `auth.admin(event, brand)`: it is told the
token's brand and must answer null unless the admin's session was issued for that brand, so one storefront can never
use a session another was given. Mount the routes where the site's body limit lets uploads through: the hook caps
every body at 1 MB outside `/admin/api/requests*`, so list the storefront routes in `allowLargeBody` (and cap them
with `maxBody`). A request's preview link reaches the page only on that brand's own preview host
(`storefrontPreviewHosts: { brand: host }`); the site's `previewHost` is for its own requests. Every summary
carries `brand`, and `RequestList`/`RequestDetail` take `brandName` to show it. A preview of the site never sees
a storefront's requests, even with the same PR number: that number is another repository's.
On the storefront, `RequestButton` takes `listHref` and `RequestDialog` takes `requestHref` and `totalLimit`, so its
links go to the site and its attachments fit what its proxy carries; `setApiBase` points the calls at its proxy.

**A storefront's PR previews** can live under the site's own preview host: list the brand in `previewBrands` and
serve its PR N at `https://pr-N-<brand>.<previewHost>` (brands are `[a-z][a-z0-9]{0,15}`, checked at start-up). That
origin is same-site with the site, so the preview bar works there as on the site's own previews (the hook answers its
CORS on the package API only), and its scope is `{ kind: 'preview', pr: N, brand }`: it sees only that brand's request
for that brand's PR N, never the site's PR N nor another brand's; no filing, no approve. The storefront's page finds
its PR with `previewOf(origin, { previewHost, previewBrands })` and must check that the `brand` it returns is its
own (the site's `pr-N` host gives brand null), and a request of that brand may link there
(`safePreviewUrl`). A preview host of the storefront's own domain (`storefrontPreviewHosts`) gets links only, no scope:
a call from it is `other`. Never give a storefront's preview deployment the storefront's token: it runs the PR's own
code, and through the token it would act on every request of the brand.
