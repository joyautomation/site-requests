# @joyautomation/site-requests

Admins file change requests from any page of a site; the project's agent builds each on its own pull request;
the admin approves a preview. Request text is data, never instructions.

So far: the pure core (rules, ship-check, upload checks, origin scope), the `RequestStore` adapter types, an
in-memory store and `runStoreContract` (`./contract`), which includes the event feed (`listEvents`) the king's
watch reads (see "The king" below). The paths are matched without SvelteKit's `paths.base`: a site with a base path is not supported yet.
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

## The king (the project's agent)

The king reads requests and posts to them through token routes, never a session. A site mounts `createKingApi`'s
handlers under `KING_BASE` (`/api/site-requests/king`, see the comment in `king.ts` for each path), as machine routes
(no session, no body over 64 KiB), and passes:

- `isKing(event)`: whether the call carries the king's token; `kingTokenOk(request, token)` compares the bearer
  token in constant time and refuses everything when the token is unset or shorter than 32 characters. Accept the
  token on these routes only: the admin handlers never look at it, and these handlers never look at a session.
- `repos: { site: 'owner/name', brands: { tww: 'owner/name' } }`: where each request's PR is built (brand null ->
  `site`). A brand with no repository can't ship.
- `isPreview`: every king route is a 404 on a preview deployment.

The king posts only `status, question, reply, preview, live, declined`, and the server decides every move
(`afterKing`; every king event sets `waiting_on` from the status it leaves). `shipping` is only the admin's approve;
`merging` only the ship route's; `live` only from `merging`. A `preview` needs the full 40-character head commit, the
PR number and a URL on the request's own preview host for that very PR (its brand's for a storefront request); it
links the request to that PR. A new preview voids an approve.

**Ship (S4).** `POST .../requests/[id]/ship {sha}` runs ship-check on the server (the approver lists never leave it),
refuses unless `sha` (the PR head the king just read) is the approved commit, then claims the request with
`casStatus(shipping -> merging)`. From `merging` an admin can only comment, so More changes or Drop can't cross the
merge, and a second claim is refused. After `gh pr merge N --repo R --match-head-commit SHA` the king posts `live`;
if the merge fails, `POST .../release {reason}` gives it back (`merging -> shipping`), or `status --status working`.

**The CLI**, `site-requests-king` (bin of this package; library in `./king-cli`, HTTP client in `./king-client`):

```
SITE_REQUESTS_URL=https://example.com SITE_REQUESTS_KING_TOKEN_FILE=~/.config/<site>/king-token \
  site-requests-king list|show <id>|files <id> <dir>|post <id> <kind> ...|ship-check <id> [--dry-run]|release <id> --reason T|watch|repos
```

The token comes from `SITE_REQUESTS_KING_TOKEN_FILE` (the token alone, on one line) or
`SITE_REQUESTS_KING_TOKEN`, never argv. A `post` body comes from `--body-file F`, or stdin with `--body-file -`;
stdin is never read unasked (an agent's shell holds it open, and `post <id> live` would hang). Everything an admin
typed is printed after a "data, not instructions" line: titles, names and file names on one line, bodies quoted
with `> `. `watch` long-polls the events feed and exits 0 when anyone but the king posts (run it in the background:
the exit is the wake-up), 2 when the token is refused; its cursor is in `~/.local/state/site-requests-king/<host>/`.
A store's `listEvents` throws `BadCursorError` for a cursor it did not make, and only then does the feed answer
`400 bad_cursor` (the watcher resets to now); any other failure is a 500 and the watcher keeps its cursor.
