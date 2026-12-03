import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from 'jose';

/**
 * A workflow of this repository, proving itself with the OIDC token GitHub mints for its run (ADR 0045). GitHub signs it
 * with keys it publishes, names the repository, the branch and the workflow file, and binds it to the audience the run
 * asked for — so the desk can take what a workflow on main sends without a secret shared between the two. The repository
 * is public: anyone may fork it and run its workflows, but their tokens name their repository, and a pull request's run
 * names its own ref, never main.
 */
export const GITHUB_ACTIONS_ISSUER = 'https://token.actions.githubusercontent.com';
const JWKS_URL = `${GITHUB_ACTIONS_ISSUER}/.well-known/jwks`;

export interface GithubActionsExpectation {
  /** What the run asked GitHub to name as the token's audience. */
  readonly audience: string;
  /** The repository's numeric id and its owner's: a repository renamed or moved keeps them, a fork never has them. */
  readonly repositoryId: string;
  readonly repositoryOwnerId: string;
  /** The workflow files allowed to send, as `.github/workflows/<file>`; each must run from main. */
  readonly workflows: readonly string[];
  /** Tests only: the signing keys. */
  readonly keys?: JWTVerifyGetKey;
}

/** What the desk keeps of a verified token: which workflow sent it, and its run. */
export interface GithubActionsRun {
  /** `owner/repo/.github/workflows/<file>@refs/heads/main`, as GitHub signed it. */
  readonly workflow: string;
  readonly runId: string;
  readonly event: string;
}

let remoteKeys: JWTVerifyGetKey | undefined;
const githubKeys = () => (remoteKeys ??= createRemoteJWKSet(new URL(JWKS_URL), { timeoutDuration: 5_000, cooldownDuration: 30_000 }));

const claim = (payload: Record<string, unknown>, name: string): string => (typeof payload[name] === 'string' ? (payload[name] as string) : '');

/**
 * Verifies the token: GitHub's signature, issuer, audience and expiry; then that it was minted for one of the named
 * workflows of this repository (by its ids), run from main on a runner GitHub hosts. Anything else is `null`.
 */
export async function verifyGithubActionsToken(token: string, expect: GithubActionsExpectation): Promise<GithubActionsRun | null> {
  if (!token || token.length > 8192) return null;
  try {
    const { payload } = await jwtVerify(token, expect.keys ?? githubKeys(), {
      issuer: GITHUB_ACTIONS_ISSUER,
      audience: expect.audience,
      algorithms: ['RS256'],
      clockTolerance: 30,
      maxTokenAge: '15m',
      requiredClaims: ['exp', 'iat'],
    });
    const p = payload as Record<string, unknown>;
    if (claim(p, 'repository_id') !== expect.repositoryId || claim(p, 'repository_owner_id') !== expect.repositoryOwnerId) return null;
    if (claim(p, 'ref') !== 'refs/heads/main' || claim(p, 'runner_environment') !== 'github-hosted') return null;
    const repository = claim(p, 'repository');
    const workflow = claim(p, 'workflow_ref');
    if (!repository || !expect.workflows.some((w) => workflow === `${repository}/${w}@refs/heads/main`)) return null;
    // A reusable workflow called from elsewhere names the caller in workflow_ref and itself here: both must be ours.
    if (claim(p, 'job_workflow_ref') !== workflow) return null;
    const runId = claim(p, 'run_id');
    if (!/^[1-9][0-9]{0,19}$/.test(runId)) return null;
    return { workflow, runId, event: claim(p, 'event_name') };
  } catch {
    return null;
  }
}
