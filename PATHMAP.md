# Path map: joyautomation.com @ 7f85668 (PR #57) -> this package

The first commit on this code holds verbatim copies; later commits adapt them.
To rebase on a newer #57, diff the source path against the copy commit.

| source | here |
|---|---|
| src/lib/site-requests/shared.ts | src/lib/shared.ts |
| src/lib/site-requests/agent.ts | src/lib/agent.ts |
| src/lib/server/site-requests-agent.test.ts | test/agent.test.ts |
| src/lib/server/site-requests.test.ts | test/files.test.ts |
| src/lib/server/site-requests.ts (sniff, checkFiles, contentDisposition, proxy headers) | src/lib/files.ts |
| src/lib/server/preview-cors.ts (origin scope) | src/lib/scope.ts |
