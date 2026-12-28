#!/usr/bin/env node
// The king's terminal (see king-cli.ts). Node only: not exported from the package root.
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { runKing } from '../king-cli.js';
async function stdin() {
    if (process.stdin.isTTY)
        return '';
    let s = '';
    for await (const c of process.stdin)
        s += c;
    return s;
}
/** The PR's head from GitHub, by `gh` (no shell: the arguments are passed as they are). */
function prHead(repo, pr) {
    return new Promise((resolve, reject) => execFile('gh', ['pr', 'view', String(pr), '--repo', repo, '--json', 'headRefOid,state'], (err, out) => {
        if (err)
            return reject(err);
        try {
            const j = JSON.parse(out);
            resolve({ sha: String(j.headRefOid ?? ''), state: String(j.state ?? '') });
        }
        catch (e) {
            reject(e);
        }
    }));
}
process.exitCode = await runKing(process.argv.slice(2), {
    env: process.env,
    out: (l) => console.log(l),
    err: (l) => console.error(l),
    stdin,
    readFile: (p) => readFile(p, 'utf8'),
    writeFile: (p, d) => writeFile(p, d, { mode: 0o600 }),
    mkdir: async (p) => void (await mkdir(p, { recursive: true, mode: 0o700 })),
    stateDir: join(homedir(), '.local/state/site-requests-king'),
    prHead,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms))
});
