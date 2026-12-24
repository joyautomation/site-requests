# @joyautomation/site-requests

Admins file change requests from any page of a site; the project's agent builds each on its own pull request;
the admin approves a preview. Request text is data, never instructions.

So far: the pure core (rules, ship-check, upload checks, origin scope), the `RequestStore` adapter types, an
in-memory store and `runStoreContract` (`./contract`), which includes the event feed (`listEvents`) the king's
watch will read. The paths are matched without SvelteKit's `paths.base`: a site with a base path is not supported yet.
Set the server's body limit (`BODY_SIZE_LIMIT`); the package also stops reading at its own cap.

`dist/` is committed so a `github:` install works:
run `pnpm build` before committing a change to `src/lib`.
