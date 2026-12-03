import { beforeAll, describe, expect, it } from 'vitest';
import { type JWTVerifyGetKey, SignJWT, UnsecuredJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { GITHUB_ACTIONS_ISSUER, type GithubActionsExpectation, verifyGithubActionsToken } from '../src/auth/github-actions.ts';

/** ADR 0045: the desk takes GitHub's pulse only from a workflow of this repository on main, proven by GitHub's OIDC token. */

const REPO = 'Gatsby01k/INRP2PEXC';
const PULSE = `${REPO}/.github/workflows/desk-pulse.yml@refs/heads/main`;

let keys: JWTVerifyGetKey;
let sign: (claims: Record<string, unknown>, opts?: { issuer?: string; audience?: string; iat?: number; exp?: number }) => Promise<string>;
let otherSign: (claims: Record<string, unknown>) => Promise<string>;
/** GitHub's key, but a token that leaves out its expiry or its time of issue. */
let signWithout: (missing: 'exp' | 'iat') => Promise<string>;

const expectation = (): GithubActionsExpectation => ({
  audience: 'https://desk.inrp2p.com',
  repositoryId: '1373536755',
  repositoryOwnerId: '225718825',
  workflows: ['.github/workflows/desk-pulse.yml', '.github/workflows/release.yml'],
  keys,
});

/** The claims GitHub puts in a token for a scheduled run of the pulse workflow on main. */
const claims = (over: Record<string, unknown> = {}) => ({
  sub: `repo:${REPO}:ref:refs/heads/main`,
  repository: REPO,
  repository_id: '1373536755',
  repository_owner: 'Gatsby01k',
  repository_owner_id: '225718825',
  ref: 'refs/heads/main',
  ref_type: 'branch',
  workflow_ref: PULSE,
  job_workflow_ref: PULSE,
  run_id: '47018739134',
  event_name: 'workflow_run',
  runner_environment: 'github-hosted',
  ...over,
});

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
  sign = (c, opts = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT(c)
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(opts.issuer ?? GITHUB_ACTIONS_ISSUER)
      .setAudience(opts.audience ?? 'https://desk.inrp2p.com')
      .setIssuedAt(opts.iat ?? now)
      .setExpirationTime(opts.exp ?? now + 300)
      .sign(privateKey);
  };
  signWithout = (missing) => {
    const jwt = new SignJWT(claims()).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(GITHUB_ACTIONS_ISSUER).setAudience('https://desk.inrp2p.com');
    if (missing !== 'iat') jwt.setIssuedAt();
    if (missing !== 'exp') jwt.setExpirationTime('5m');
    return jwt.sign(privateKey);
  };
  const other = await generateKeyPair('RS256');
  otherSign = (c) => new SignJWT(c).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(GITHUB_ACTIONS_ISSUER).setAudience('https://desk.inrp2p.com').setIssuedAt().setExpirationTime('5m').sign(other.privateKey);
});

describe('verifyGithubActionsToken', () => {
  it('takes a run of the pulse workflow on main, and of the release workflow', async () => {
    expect(await verifyGithubActionsToken(await sign(claims()), expectation())).toEqual({ workflow: PULSE, runId: '47018739134', event: 'workflow_run' });
    const release = `${REPO}/.github/workflows/release.yml@refs/heads/main`;
    const ask = await sign(claims({ workflow_ref: release, job_workflow_ref: release, sub: `repo:${REPO}:environment:release-approval` }));
    expect((await verifyGithubActionsToken(ask, expectation()))?.workflow).toBe(release);
  });

  it('refuses a token GitHub did not sign, or signed for someone else', async () => {
    expect(await verifyGithubActionsToken(await otherSign(claims()), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await sign(claims(), { issuer: 'https://token.actions.example.com' }), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await sign(claims(), { audience: 'sts.amazonaws.com' }), expectation())).toBeNull();
    expect(await verifyGithubActionsToken('not.a.token', expectation())).toBeNull();
    expect(await verifyGithubActionsToken('', expectation())).toBeNull();
  });

  it('refuses a token that is not signed with GitHub\'s RS256 key: unsigned, or signed with a shared secret', async () => {
    const unsigned = new UnsecuredJWT(claims()).setIssuer(GITHUB_ACTIONS_ISSUER).setAudience('https://desk.inrp2p.com').setIssuedAt().setExpirationTime('5m').encode();
    expect(await verifyGithubActionsToken(unsigned, expectation())).toBeNull();
    const hmac = await new SignJWT(claims())
      .setProtectedHeader({ alg: 'HS256', kid: 'k1' })
      .setIssuer(GITHUB_ACTIONS_ISSUER)
      .setAudience('https://desk.inrp2p.com')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('a secret anyone could have chosen, 32+ bytes long'));
    expect(await verifyGithubActionsToken(hmac, expectation())).toBeNull();
  });

  it('refuses an expired token, one minted long ago, or one without its expiry or time of issue', async () => {
    const now = Math.floor(Date.now() / 1000);
    expect(await verifyGithubActionsToken(await sign(claims(), { iat: now - 600, exp: now - 120 }), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await sign(claims(), { iat: now - 3600, exp: now + 300 }), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await signWithout('exp'), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await signWithout('iat'), expectation())).toBeNull();
  });

  it('refuses a fork, however it names itself', async () => {
    const fork = 'someone/INRP2PEXC/.github/workflows/desk-pulse.yml@refs/heads/main';
    expect(await verifyGithubActionsToken(await sign(claims({ repository: 'someone/INRP2PEXC', repository_id: '999', repository_owner_id: '42', workflow_ref: fork, job_workflow_ref: fork })), expectation())).toBeNull();
    // A fork that copies the ids into its own claims cannot: GitHub sets them. One that kept the name but not the ids:
    expect(await verifyGithubActionsToken(await sign(claims({ repository_id: '999' })), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await sign(claims({ repository_owner_id: '42' })), expectation())).toBeNull();
  });

  it('refuses another branch, a pull request, another workflow, or a runner GitHub does not host', async () => {
    const branch = `${REPO}/.github/workflows/desk-pulse.yml@refs/heads/claude/x`;
    expect(await verifyGithubActionsToken(await sign(claims({ ref: 'refs/heads/claude/x', workflow_ref: branch, job_workflow_ref: branch })), expectation())).toBeNull();
    const pr = `${REPO}/.github/workflows/desk-pulse.yml@refs/pull/7/merge`;
    expect(await verifyGithubActionsToken(await sign(claims({ ref: 'refs/pull/7/merge', workflow_ref: pr, job_workflow_ref: pr, event_name: 'pull_request' })), expectation())).toBeNull();
    const ci = `${REPO}/.github/workflows/ci.yml@refs/heads/main`;
    expect(await verifyGithubActionsToken(await sign(claims({ workflow_ref: ci, job_workflow_ref: ci })), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await sign(claims({ job_workflow_ref: 'elsewhere/x/.github/workflows/reusable.yml@refs/heads/main' })), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await sign(claims({ runner_environment: 'self-hosted' })), expectation())).toBeNull();
    expect(await verifyGithubActionsToken(await sign(claims({ run_id: 'x' })), expectation())).toBeNull();
  });
});
