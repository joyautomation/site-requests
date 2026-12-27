# @joyautomation/site-requests

Admins file change requests from any page of a site; the project's agent builds each on its own pull request;
the admin approves a preview. Request text is data, never instructions.

So far: the pure core (rules, ship-check, upload checks, origin scope), the `RequestStore` adapter types, an
in-memory store and `runStoreContract` (`./contract`). `dist/` is committed so a `github:` install works:
run `pnpm build` before committing a change to `src/lib`.
