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

How the site knows which admin a storefront call is for is the site's `auth.admin`. A preview of the site never sees
a storefront's requests, even with the same PR number: that number is another repository's.
On the storefront, `RequestButton` takes `listHref` and `RequestDialog` takes `requestHref` and `totalLimit`, so its
links go to the site and its attachments fit what its proxy carries; `setApiBase` points the calls at its proxy.
