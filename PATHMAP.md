# Path map: joyautomation.com @ 7f85668 (PR #57) -> this package

Rebasing on a newer #57: diff each source path between 7f85668 and the new head in the source repo,
then apply that diff here by hand.

## Whole files (copied verbatim in the first code commit, then adapted)

| source | here |
|---|---|
| src/lib/site-requests/shared.ts | src/lib/shared.ts |
| src/lib/site-requests/agent.ts | src/lib/agent.ts |
| src/lib/server/site-requests-agent.test.ts | test/agent.test.ts |
| src/lib/server/site-requests.test.ts | test/files.test.ts |

## Extracts (rewritten here, no verbatim copy)

| source @ 7f85668 | here |
|---|---|
| src/lib/server/site-requests.ts: sniff, checkFiles, contentDisposition, proxy headers, RequestError | src/lib/files.ts, src/lib/errors.ts |
| src/lib/server/site-requests-flow.test.ts: contentDisposition cases | test/files.test.ts |
| src/lib/server/preview-cors.ts: origin scope | src/lib/scope.ts |
