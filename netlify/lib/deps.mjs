// Dependency container. Clients are created lazily on first use, so importing a handler without env vars never throws.
// Tests pass their own deps (fake repo, fake claude, fake fetch, fixed clock).
import { randomBytes } from 'node:crypto';
import { createSupabaseDb, createRepo } from './repo.mjs';
import { createClaudeClient } from './claude.mjs';

const write = (level) => (obj) => {
  // Metadata only. Callers never pass bodies, tokens, emails, invite codes, ceilings or message text.
  console.log(JSON.stringify({ level, ...obj }));
};

export function defaultDeps() {
  const env = process.env;
  let repo = null;
  let claude = null;
  return {
    env,
    get repo() {
      if (!repo) repo = createRepo(createSupabaseDb(env));
      return repo;
    },
    get db() { return this.repo.db; },
    get claude() {
      if (!claude) claude = createClaudeClient(env);
      return claude;
    },
    fetch: (url, init) => globalThis.fetch(url, init),
    now: () => Date.now(),
    log: { info: write('info'), warn: write('warn'), error: write('error') },
    randomBytes
  };
}
