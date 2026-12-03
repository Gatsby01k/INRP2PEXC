import type { Db } from '@inrp2p/db';
import { type PulseSnapshot, parsePulse, recordGithubPulse } from '@inrp2p/desk';
import { type GithubActionsRun, verifyGithubActionsToken } from '@inrp2p/identity';
export { GITHUB_PULSE_PATH } from './surface.ts';

/**
 * Where GitHub's pulse comes in (ADR 0045): `POST desk/api/ops/pulse`, sent by `scripts/ops/desk-pulse.ts` from a workflow
 * on main. It carries GitHub's OIDC token for that run, minted for the desk's own origin; the desk checks GitHub's
 * signature and that the token names this repository by its ids, main, and one of the two workflows below. No secret is
 * shared, so there is none to set, rotate or leak — and the repository being public changes nothing: a fork's token names
 * the fork.
 */

/** github.com/Gatsby01k/INRP2PEXC: the repository's id and its owner's, which a rename does not change. */
export const PULSE_REPOSITORY = { id: '1373536755', ownerId: '225718825' } as const;

/** The workflows that may send it: the pulse itself, and the release's ask and go-live steps. */
export const PULSE_WORKFLOWS = ['.github/workflows/desk-pulse.yml', '.github/workflows/release.yml'] as const;

const MAX_BODY = 65_536;

export interface PulseDeps {
  readonly db: Db;
  /** The desk's own origin (`https://desk.inrp2p.com`): the audience the token must have been minted for. */
  readonly audience: string;
  /** Tests: GitHub's keys, and where a reading is kept. */
  readonly verify?: (token: string) => Promise<GithubActionsRun | null>;
  readonly record?: (input: { snapshot: PulseSnapshot; workflow: string; runId: string }) => Promise<boolean>;
}

const answer = (status: number, text: string) => new Response(text, { status, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' } });

export async function receivePulse(request: Request, deps: PulseDeps): Promise<Response> {
  const auth = request.headers.get('authorization') ?? '';
  const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(auth)?.[1];
  if (!token) return answer(401, 'Unauthorized');
  const run = await (deps.verify ?? ((t) => verifyGithubActionsToken(t, { audience: deps.audience, repositoryId: PULSE_REPOSITORY.id, repositoryOwnerId: PULSE_REPOSITORY.ownerId, workflows: PULSE_WORKFLOWS })))(token);
  if (!run) return answer(401, 'Unauthorized');
  if (Number(request.headers.get('content-length') ?? '0') > MAX_BODY) return answer(413, 'Too large');
  const text = await request.text();
  if (text.length > MAX_BODY) return answer(413, 'Too large');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return answer(400, 'Not JSON');
  }
  const snapshot = parsePulse(body);
  if (!snapshot) return answer(422, 'Not a pulse');
  // A reading from the future is a clock gone wrong, not news: it would hold the Pult until the clock caught up.
  if (Date.parse(snapshot.generatedAt) > Date.now() + 5 * 60_000) return answer(422, 'From the future');
  const stored = await (deps.record ?? ((input) => recordGithubPulse(deps.db, input)))({ snapshot, workflow: run.workflow, runId: run.runId });
  return answer(stored ? 201 : 200, stored ? 'Stored' : 'Older than what the desk holds');
}
