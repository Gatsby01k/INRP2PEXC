import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AwsKmsKeyEncryptionKey, productionConfigReport, webPushFromEnv } from '@inrp2p/adapters';

/**
 * deploy/aws/inrp2p-aws.json (DEPLOYMENT §10) cannot be deployed from CI, so what can be checked without AWS is checked
 * here: every reference resolves, it makes nothing the owner already made (the KMS key, the Vercel role and its OIDC
 * provider), IAM grants only what the worker uses, the KMS grant is for the owner's key and requires the encryption
 * context the adapter sends, the audit archive is under Object Lock, the worker starts stopped, and the worker's
 * container configuration satisfies the same production contract the worker checks at start.
 */
const OWNER_KEY = 'arn:aws:kms:eu-north-1:075774506744:key/f15dbe8b-22b2-4c22-9775-6ea4b06c2f34';
type Json = Record<string, unknown>;
const template = JSON.parse(readFileSync(path.join(import.meta.dirname, '../../deploy/aws/inrp2p-aws.json'), 'utf8')) as {
  Parameters: Record<string, { Default?: unknown }>; Conditions: Json; Resources: Record<string, { Type: string; Condition?: string; Properties: Json }>; Outputs: Json;
};
const PSEUDO = new Set(['AWS::Region', 'AWS::AccountId', 'AWS::Partition', 'AWS::StackName', 'AWS::StackId', 'AWS::URLSuffix', 'AWS::NoValue']);
const known = (name: string) => PSEUDO.has(name) || name in template.Parameters || name in template.Resources;

function walk(node: unknown, visit: (key: string, value: unknown) => void): void {
  if (Array.isArray(node)) node.forEach((n) => walk(n, visit));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) { visit(k, v); walk(v, visit); }
}
const props = (name: string) => template.Resources[name]!.Properties;
/** A role's policies, with a conditional one (`Fn::If`) taken as granted — the stricter reading. */
const policiesOf = (r: { Properties: Json }) =>
  ((r.Properties.Policies ?? []) as Json[]).map((p) => ('Fn::If' in p ? ((p['Fn::If'] as unknown[])[1] as Json) : p)) as { PolicyName: string; PolicyDocument: unknown }[];
const statements = (doc: unknown): Json[] => ((doc as { Statement: Json[] }).Statement);
/**
 * The calls CloudFormation's handlers make, as the resource types' registry schemas list them (`handlers.read`, ECS
 * service `update`, task definition `create` and `delete`; us-east-1, 2026-12-03). Go-live's change sets need them on
 * the release role (the next-to-last release test).
 */
const HANDLERS = {
  read: {
    'AWS::ECR::Repository': ['ecr:DescribeRepositories', 'ecr:GetLifecyclePolicy', 'ecr:GetRepositoryPolicy', 'ecr:ListTagsForResource'],
    'AWS::IAM::Role': ['iam:GetRole', 'iam:ListAttachedRolePolicies', 'iam:ListRolePolicies', 'iam:GetRolePolicy'],
    'AWS::S3::Bucket': [
      's3:GetAccelerateConfiguration', 's3:GetLifecycleConfiguration', 's3:GetBucketPublicAccessBlock', 's3:GetAnalyticsConfiguration',
      's3:GetBucketCORS', 's3:GetEncryptionConfiguration', 's3:GetInventoryConfiguration', 's3:GetBucketLogging', 's3:GetMetricsConfiguration',
      's3:GetBucketNotification', 's3:GetBucketVersioning', 's3:GetReplicationConfiguration', 's3:GetBucketWebsite',
      's3:GetBucketObjectLockConfiguration', 's3:GetBucketTagging', 's3:ListTagsForResource', 's3:GetBucketAbac',
      's3:GetBucketOwnershipControls', 's3:GetIntelligentTieringConfiguration', 's3:GetBucketMetadataTableConfiguration',
      's3:GetBucketDefaultStorageClass', 's3:ListBucket',
    ],
  } as Readonly<Record<string, readonly string[]>>,
  serviceUpdate: [
    'ecs:DescribeServiceDeployments', 'ecs:DescribeServices', 'ecs:ListServiceDeployments', 'ecs:ListTagsForResource',
    'ecs:StopServiceDeployment', 'ecs:TagResource', 'ecs:UntagResource', 'ecs:UpdateService',
  ],
  taskDefinitionCreateDelete: ['ecs:RegisterTaskDefinition', 'ecs:DescribeTaskDefinition', 'ecs:TagResource', 'ecs:DeregisterTaskDefinition', 'iam:GetRole', 'iam:PassRole'],
} as const;
const RELEASE_WILDCARD_ACTIONS = [
  'ecs:RegisterTaskDefinition', 'ecs:DeregisterTaskDefinition', 'ecs:DescribeTaskDefinition',
  'ec2:DescribeSecurityGroups', 'ec2:DescribeSubnets', 'ec2:DescribeVpcs', 'ec2:DescribeNetworkInterfaces',
];

describe('the AWS template (worker on Fargate, KMS, audit archive, Vercel OIDC role)', () => {
  it('refers only to what it defines', () => {
    const missing: string[] = [];
    walk(template, (k, v) => {
      if (k === 'Ref' && typeof v === 'string' && !known(v)) missing.push(`Ref ${v}`);
      if (k === 'Fn::GetAtt' && Array.isArray(v) && !(String(v[0]) in template.Resources)) missing.push(`GetAtt ${String(v[0])}`);
      if (k === 'Fn::Sub' && typeof v === 'string') for (const [, n] of v.matchAll(/\$\{([^}.]+)(?:\.[^}]+)?\}/g)) if (!known(n!)) missing.push(`Sub ${n}`);
      if (k === 'Condition' && typeof v === 'string' && !(v in template.Conditions)) missing.push(`Condition ${v}`);
    });
    expect(missing).toEqual([]);
  });

  it('makes no KMS key, no Vercel role and no Vercel OIDC provider: the owner made those', () => {
    const types = Object.values(template.Resources).map((r) => r.Type);
    expect(types).not.toContain('AWS::KMS::Key');
    expect(types).not.toContain('AWS::KMS::Alias');
    const oidc = Object.values(template.Resources).filter((r) => r.Type === 'AWS::IAM::OIDCProvider').map((r) => r.Properties.Url);
    expect(oidc).toEqual(['https://token.actions.githubusercontent.com']);
    expect(JSON.stringify(template)).not.toMatch(/oidc\.vercel\.com|inrp2p-vercel-web/);
    expect(template.Parameters.FieldKeyArn!.Default).toBe(OWNER_KEY);
  });

  it('grants the worker only what it uses, and KMS only on the owner’s key, under the adapter’s encryption context', () => {
    const roles = Object.entries(template.Resources).filter(([, r]) => r.Type === 'AWS::IAM::Role');
    const grants = roles.flatMap(([name, r]) => policiesOf(r).flatMap((p) => statements(p.PolicyDocument).map((s) => ({ name, s }))));
    for (const { name, s } of grants) {
      const actions = ([] as string[]).concat(s.Action as string | string[]);
      expect(actions.every((a) => !a.endsWith(':*')), `${name}: ${actions.join(', ')}`).toBe(true);
      // ECR's login, and — for the release role only — the ECS and EC2 actions AWS gives no resource-level permission
      // for, which a change set to the worker's task definition makes on the role's behalf (ADR 0043).
      if (s.Resource === '*') expect(actions, name).toEqual(name === 'ReleaseRole' ? RELEASE_WILDCARD_ACTIONS : ['ecr:GetAuthorizationToken']);
      if (actions.some((a) => a.startsWith('kms:')) && (s.Resource as Json).Ref === 'CustodyKeyArn') {
        // The custody seed (ADR 0017): its own key, unwrap only, only under the seed's context — the worker never
        // seals a seed, and the field key cannot open one.
        expect(actions).toEqual(['kms:Decrypt']);
        expect((s.Condition as Json).StringEquals).toEqual({ 'kms:EncryptionContext:app': 'inrp2p', 'kms:EncryptionContext:purpose': 'custody-seed' });
      } else if (actions.some((a) => a.startsWith('kms:'))) {
        expect(actions.sort()).toEqual(['kms:Decrypt', 'kms:Encrypt']);
        expect(s.Resource).toEqual({ Ref: 'FieldKeyArn' });
        expect((s.Condition as Json).StringEquals).toEqual({
          'kms:EncryptionContext:app': AwsKmsKeyEncryptionKey.ENCRYPTION_CONTEXT.app,
          'kms:EncryptionContext:purpose': AwsKmsKeyEncryptionKey.ENCRYPTION_CONTEXT.purpose,
        });
      }
    }
    expect([...new Set(grants.filter((g) => ([] as string[]).concat(g.s.Action as string[]).includes('kms:Decrypt')).map((g) => g.name))]).toEqual(['WorkerTaskRole']);
  });

  it('permits both startup archive checks on the audit bucket only', () => {
    const policies = policiesOf(template.Resources.WorkerTaskRole!);
    const grants = statements(policies.find((p) => p.PolicyName === 'audit-seals')!.PolicyDocument);
    for (const action of ['s3:GetBucketVersioning', 's3:GetBucketObjectLockConfiguration']) {
      const matching = grants.filter((s) => ([] as string[]).concat(s.Action as string | string[]).includes(action));
      expect(matching).toHaveLength(1);
      expect(matching[0]).toMatchObject({
        Effect: 'Allow', Resource: { 'Fn::GetAtt': ['AuditSealBucket', 'Arn'] },
      });
    }
  });

  it('lets only main push the image', () => {
    const [push] = statements(props('ImagePushRole').AssumeRolePolicyDocument);
    expect((push!.Condition as Json).StringLike).toEqual({ 'token.actions.githubusercontent.com:sub': { 'Fn::Sub': 'repo:${GitHubRepository}:ref:refs/heads/main' } });
  });


  it('matches the immutable OIDC subject GitHub issues for this repository, with main and audience scoped exactly', () => {
    const [push] = statements(props('ImagePushRole').AssumeRolePolicyDocument);
    const condition = push!.Condition as { StringEquals: Record<string, string>; StringLike: Record<string, { 'Fn::Sub': string }> };
    const allowedSubject = condition.StringLike['token.actions.githubusercontent.com:sub']!['Fn::Sub']
      .replace('${GitHubRepository}', String(template.Parameters.GitHubRepository!.Default));
    // GitHub's July 2026 immutable-subject contract; owner/repository IDs come from the repository API.
    // https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims
    const mainSubject = 'repo:Gatsby01k@225718825/INRP2PEXC@1373536755:ref:refs/heads/main';
    expect(allowedSubject).toBe(mainSubject);
    expect(allowedSubject).not.toMatch(/[*?]/);
    const accepts = (sub: string, aud = 'sts.amazonaws.com') =>
      sub === allowedSubject && aud === condition.StringEquals['token.actions.githubusercontent.com:aud'];
    expect(accepts(mainSubject)).toBe(true);
    expect(accepts(mainSubject, 'https://github.com/Gatsby01k')).toBe(false);
    for (const rejected of [
      'repo:Gatsby01k/INRP2PEXC:ref:refs/heads/main',
      mainSubject.replace('@225718825/', '@999999999/'),
      mainSubject.replace('@1373536755:', '@999999999:'),
      mainSubject.replace('refs/heads/main', 'refs/heads/feature'),
      mainSubject.replace('ref:refs/heads/main', 'pull_request'),
      mainSubject.replace('ref:refs/heads/main', 'environment:production'),
    ]) expect(accepts(rejected), rejected).toBe(false);
  });

  it('keeps audit seals under Object Lock, versioned, private, TLS only — and retained when the stack goes', () => {
    const b = props('AuditSealBucket');
    expect([b.ObjectLockEnabled, (b.VersioningConfiguration as Json).Status]).toEqual([true, 'Enabled']);
    expect(Object.values(b.PublicAccessBlockConfiguration as Json).every(Boolean)).toBe(true);
    expect((template.Resources.AuditSealBucket as unknown as Json).DeletionPolicy).toBe('Retain');
    expect(JSON.stringify(props('AuditSealBucketPolicy'))).toContain('aws:SecureTransport');
  });

  it('creates the worker stopped, and never runs two during a deployment', () => {
    expect(template.Parameters.DesiredCount!.Default).toBe(0);
    expect(props('WorkerService').DeploymentConfiguration).toMatchObject({ MinimumHealthyPercent: 0, MaximumPercent: 100 });
  });

  it('gives the worker a configuration its own production check accepts', () => {
    const [container] = props('WorkerTask').ContainerDefinitions as { Environment: { Name: string; Value: unknown }[]; Secrets: { Name: string }[] }[];
    const resolve = (v: unknown): string => {
      if (typeof v === 'string') return v;
      const o = v as Json;
      if ('Ref' in o) return o.Ref === 'AWS::Region' ? 'us-east-1' : String(template.Parameters[String(o.Ref)]?.Default ?? `<${String(o.Ref)}>`);
      throw new Error(`unresolved ${JSON.stringify(v)}`);
    };
    const env: NodeJS.ProcessEnv = Object.fromEntries(container!.Environment.map((e) => [e.Name, resolve(e.Value)]));
    // The secrets as the owner fills them in Secrets Manager.
    const secrets: Record<string, string> = {
      WORKER_DATABASE_URL: 'postgresql://inrp2p_worker_login:x@ep-example.us-east-1.aws.neon.tech/neondb?sslmode=require',
      RESEND_API_KEY: 're_from_the_secret_manager', // secret-scan:allow — a placeholder, not a key
      INRP2P_FIELD_HMAC_BASE64: randomBytes(32).toString('base64'), INRP2P_TRON_PRIMARY_KEY: '', INRP2P_CUSTODY_SEED_SEALED: '', TELEGRAM_BOT_TOKEN: '',
      GASFREE_API_KEY: '', GASFREE_API_SECRET: '', WEB_PUSH_PRIVATE_KEY: '',
    };
    expect(container!.Secrets.map((s) => s.Name).sort()).toEqual(Object.keys(secrets).sort());
    const report = productionConfigReport('worker', { ...env, ...secrets, AWS_CONTAINER_CREDENTIALS_RELATIVE_URI: '/v2/credentials/task' });
    expect(report.problems).toEqual([]);
    // A second TRON provider and receipt storage are the owner's to add: said out loud, not hidden.
    expect(report.warnings.join('\n')).toMatch(/one TRON provider only[\s\S]*receipts are not stored/);
    // With the custody key and the sealed seed filled in, the signer's configuration is complete too.
    const custody = productionConfigReport('worker', {
      ...env, ...secrets, AWS_CONTAINER_CREDENTIALS_RELATIVE_URI: '/v2/credentials/task',
      INRP2P_CUSTODY_KMS_KEY_ARN: 'arn:aws:kms:us-east-1:075774506744:key/00000000-0000-0000-0000-000000000000', INRP2P_CUSTODY_SEED_SEALED: 'v1.custody-v1.x',
    });
    expect(custody.problems).toEqual([]);
    expect(env.INRP2P_CUSTODY_KEK_ID).toBe('custody-v1');
  });

  it('turns web push on with both halves of one VAPID pair and a subject, and starts the worker without it', () => {
    const [container] = props('WorkerTask').ContainerDefinitions as { Environment: { Name: string; Value: unknown }[]; Secrets: { Name: string; ValueFrom: unknown }[] }[];
    expect(container!.Environment.find((e) => e.Name === 'WEB_PUSH_PUBLIC_KEY')?.Value).toEqual({ Ref: 'WebPushPublicKey' });
    expect(container!.Environment.find((e) => e.Name === 'WEB_PUSH_SUBJECT')?.Value).toEqual({ Ref: 'WebPushSubject' });
    // The private half only ever from the secret, added there by hand: never a parameter, never in the template.
    expect(container!.Secrets.find((s) => s.Name === 'WEB_PUSH_PRIVATE_KEY')?.ValueFrom).toEqual({ 'Fn::Sub': '${WorkerSecret}:WEB_PUSH_PRIVATE_KEY::' });
    // Off until the owner sets it: the worker starts, and logs "web push: not configured".
    expect(template.Parameters.WebPushPublicKey!.Default).toBe('');
    expect(template.Parameters.WebPushSubject!.Default).toBe('');
    expect(webPushFromEnv({ WEB_PUSH_PUBLIC_KEY: '', WEB_PUSH_SUBJECT: '', WEB_PUSH_PRIVATE_KEY: '' })).toBeNull();
    // A pair made as scripts/vapid-keys.ts makes it passes the parameters' patterns and the worker's own check at start,
    // which refuses a malformed key — so a wrong value is refused by the stack, not by a worker that cannot start.
    const jwk = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
    const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).toString('base64url');
    const allowed = (name: string, value: string) => new RegExp((template.Parameters[name] as { AllowedPattern: string }).AllowedPattern).test(value);
    expect(allowed('WebPushPublicKey', publicKey)).toBe(true);
    expect(allowed('WebPushPublicKey', `${publicKey}=`)).toBe(false);
    expect(allowed('WebPushPublicKey', publicKey.slice(1))).toBe(false);
    expect(allowed('WebPushSubject', 'mailto:desk@inrp2p.com')).toBe(true);
    expect(allowed('WebPushSubject', 'https://inrp2p.com')).toBe(true);
    expect(allowed('WebPushSubject', 'desk@inrp2p.com')).toBe(false);
    const subject = 'mailto:desk@inrp2p.com';
    expect(webPushFromEnv({ WEB_PUSH_PUBLIC_KEY: publicKey, WEB_PUSH_PRIVATE_KEY: jwk.d!, WEB_PUSH_SUBJECT: subject })?.publicKey).toBe(publicKey);
    expect(() => webPushFromEnv({ WEB_PUSH_PUBLIC_KEY: publicKey, WEB_PUSH_PRIVATE_KEY: jwk.d!.slice(2), WEB_PUSH_SUBJECT: subject })).toThrow(/WEB_PUSH_PRIVATE_KEY/);
  });

  it('gives an operator’s terminal the worker’s stack, secret, logs and images — and nothing to grant itself more', () => {
    type Statement = { Action: string | string[]; Resource: string | string[]; Condition?: unknown };
    const policy = JSON.parse(readFileSync(path.join(import.meta.dirname, '../../deploy/aws/operator-policy.json'), 'utf8')) as { Statement: Statement[] };
    const list = (v: string | string[]) => (Array.isArray(v) ? v : [v]);
    const actions = policy.Statement.flatMap((s) => list(s.Action));
    expect(actions.filter((a) => a.includes('*'))).toEqual([]);
    expect([...new Set(actions.filter((a) => a.startsWith('iam:')))].sort()).toEqual(['iam:GetRole', 'iam:PassRole']);
    expect(actions).not.toContain('cloudformation:UpdateStack');
    // A stack update ends by working out the stack's outputs. An output that reads a resource (`Fn::GetAtt`) needs that
    // read in this policy too, or the whole update rolls back after it has succeeded — the image-push role's ARN did,
    // 2026-12-02. So the outputs are put together from names alone; the role's ARN that way holds while it has no path.
    expect(JSON.stringify(template.Outputs)).not.toContain('Fn::GetAtt');
    expect(props('ImagePushRole').Path).toBeUndefined();
    for (const s of policy.Statement) {
      const resources = list(s.Resource);
      if (list(s.Action).some((a) => a.startsWith('secretsmanager:'))) expect(resources).toEqual([`arn:aws:secretsmanager:us-east-1:*:secret:${String(props('WorkerSecret').Name)}-*`]);
      if (list(s.Action).includes('ecs:UpdateService')) {
        expect(resources).toEqual([`arn:aws:ecs:us-east-1:*:service/${String(props('Cluster').ClusterName)}/${String(props('WorkerService').ServiceName)}`]);
      }
      if (list(s.Action).includes('iam:PassRole')) expect(s.Condition).toEqual({ StringEquals: { 'iam:PassedToService': 'ecs-tasks.amazonaws.com' } });
      if (list(s.Action).some((a) => a.startsWith('logs:'))) expect(resources.every((r) => r.includes(`log-group:${String(props('WorkerLogs').LogGroupName)}`))).toBe(true);
    }
  });

  it('lets the release workflow read the stack from `release`, and roll the worker only from `release-approval` (ADR 0043)', () => {
    const subjectOf = (role: string) => {
      const [t] = statements(props(role).AssumeRolePolicyDocument);
      const c = t!.Condition as { StringEquals: Record<string, unknown>; StringLike?: unknown };
      expect(c.StringLike, role).toBeUndefined();
      expect(c.StringEquals['token.actions.githubusercontent.com:aud']).toBe('sts.amazonaws.com');
      expect(t!.Principal).toEqual(statements(props('ImagePushRole').AssumeRolePolicyDocument)[0]!.Principal);
      return (c.StringEquals['token.actions.githubusercontent.com:sub'] as { 'Fn::Sub': string })['Fn::Sub'];
    };
    expect(subjectOf('ReleaseReadRole')).toBe('repo:${GitHubRepository}:environment:release');
    expect(subjectOf('ReleaseRole')).toBe('repo:${GitHubRepository}:environment:release-approval');
    expect([props('ReleaseReadRole').RoleName, props('ReleaseRole').RoleName]).toEqual(['inrp2p-release-read', 'inrp2p-release']);

    const grantsOf = (role: string) => policiesOf(template.Resources[role]!).flatMap((p) => statements(p.PolicyDocument))
      .map((s) => ({ actions: ([] as string[]).concat(s.Action as string | string[]), resources: ([] as unknown[]).concat(s.Resource), condition: s.Condition }));
    // The plan reads and changes nothing.
    const read = grantsOf('ReleaseReadRole');
    expect(read.flatMap((g) => g.actions).sort()).toEqual(['cloudformation:DescribeStacks', 'cloudformation:GetTemplate', 'ecr:DescribeImages']);
    expect(read.flatMap((g) => g.resources)).toEqual([{ Ref: 'AWS::StackId' }, { 'Fn::GetAtt': ['WorkerRepository', 'Arn'] }]);

    // Go-live: change sets to this stack only (never UpdateStack, never another stack), the worker's service and task
    // definitions, the worker's two roles passed to ECS and nothing else — no secret, no log, no key. The worker roles
    // and the audit bucket only as CloudFormation reads them (the next test), never written.
    const roll = grantsOf('ReleaseRole');
    const actions = roll.flatMap((g) => g.actions);
    expect(actions.filter((a) => !/^(cloudformation|ecs|ec2|ecr):|^iam:(PassRole|GetRole|ListAttachedRolePolicies|ListRolePolicies|GetRolePolicy)$|^s3:(Get|List)\w+$/.test(a))).toEqual([]);
    expect(actions).not.toContain('cloudformation:UpdateStack');
    expect(actions.filter((a) => a.startsWith('ec2:')).every((a) => a.startsWith('ec2:Describe'))).toBe(true);
    for (const g of roll) {
      if (g.actions.some((a) => a.startsWith('cloudformation:'))) {
        expect(g.resources).toEqual([{ Ref: 'AWS::StackId' }, { 'Fn::Sub': 'arn:${AWS::Partition}:cloudformation:${AWS::Region}:${AWS::AccountId}:changeSet/inrp2p-release-*/*' }]);
      }
      if (g.actions.includes('ecs:UpdateService')) {
        expect(g.resources).toEqual([{ Ref: 'WorkerService' }, { 'Fn::Sub': 'arn:${AWS::Partition}:ecs:${AWS::Region}:${AWS::AccountId}:task-definition/inrp2p-worker:*' }]);
      }
      if (g.actions.some((a) => a.startsWith('iam:'))) {
        expect(g.resources).toEqual([{ 'Fn::GetAtt': ['WorkerExecutionRole', 'Arn'] }, { 'Fn::GetAtt': ['WorkerTaskRole', 'Arn'] }]);
      }
      if (g.actions.includes('iam:PassRole')) expect(g.condition).toEqual({ StringEquals: { 'iam:PassedToService': 'ecs-tasks.amazonaws.com' } });
      if (g.actions.some((a) => a.startsWith('s3:'))) expect(g.resources).toEqual([{ 'Fn::GetAtt': ['AuditSealBucket', 'Arn'] }]);
    }
    // The change set names the go-live script makes fall under the grant.
    expect(/^inrp2p-release-/.test('inrp2p-release-12345-1-2-roll')).toBe(true);

    // The workflow reads the roles' ARNs from the outputs, put together from names (see the operator-policy test).
    expect(template.Outputs).toMatchObject({
      ReleaseRoleArn: { Value: { 'Fn::Sub': 'arn:${AWS::Partition}:iam::${AWS::AccountId}:role/${ReleaseRole}' } },
      ReleaseReadRoleArn: { Value: { 'Fn::Sub': 'arn:${AWS::Partition}:iam::${AWS::AccountId}:role/${ReleaseReadRole}' } },
    });
  });

  it('lets CloudFormation run go-live’s change sets as the release role: reading what the template names by Fn::GetAtt, changing the service and task definitions (ADR 0043)', () => {
    // The stack has no service role, so CloudFormation makes its handlers' calls as the role that runs the change set.
    // Resolving a Fn::GetAtt reads the named resource through its type's read handler, even when the change set leaves
    // that resource alone: the first go-live stopped there (2026-12-03, "Unable to retrieve Arn attribute for
    // AWS::ECR::Repository … not authorized to perform: ecr:DescribeRepositories"; AWS rolled the stack back).
    const grants = policiesOf(template.Resources.ReleaseRole!).flatMap((p) => statements(p.PolicyDocument))
      .map((s) => ({ actions: ([] as string[]).concat(s.Action as string | string[]), resources: ([] as unknown[]).concat(s.Resource).map((r) => JSON.stringify(r)) }));
    const allows = (action: string, resource: unknown) =>
      grants.some((g) => g.actions.includes(action) && (g.resources.includes(JSON.stringify(resource)) || g.resources.includes('"*"')));
    const missing: string[] = [];
    const named = new Set<string>();
    // Both spellings, anywhere in the template: `Fn::GetAtt` and a `${Resource.Attribute}` inside `Fn::Sub`.
    walk(template, (k, v) => {
      if (k === 'Fn::GetAtt') named.add(String(Array.isArray(v) ? v[0] : v).split('.')[0]!);
      if (k === 'Fn::Sub') for (const m of String(Array.isArray(v) ? v[0] : v).matchAll(/\$\{(\w+)\.\w+(?:\.\w+)*\}/g)) named.add(m[1]!);
    });
    expect([...named].sort()).toEqual(['AuditSealBucket', 'WorkerExecutionRole', 'WorkerRepository', 'WorkerTaskRole']);
    for (const name of named) {
      const type = template.Resources[name]!.Type;
      const read = HANDLERS.read[type];
      if (!read) missing.push(`${name}: add ${type}'s read handler permissions (its registry schema) to HANDLERS.read`);
      for (const a of read ?? []) if (!allows(a, { 'Fn::GetAtt': [name, 'Arn'] })) missing.push(`${a} on ${name}`);
    }
    // stop and start change the service; roll also replaces the task definition (a new one made, the old one removed).
    for (const a of HANDLERS.serviceUpdate) if (!allows(a, { Ref: 'WorkerService' })) missing.push(`${a} on WorkerService`);
    const taskDefinitions = { 'Fn::Sub': 'arn:${AWS::Partition}:ecs:${AWS::Region}:${AWS::AccountId}:task-definition/inrp2p-worker:*' };
    for (const a of HANDLERS.taskDefinitionCreateDelete) {
      if (a.startsWith('iam:')) {
        for (const role of ['WorkerExecutionRole', 'WorkerTaskRole']) if (!allows(a, { 'Fn::GetAtt': [role, 'Arn'] })) missing.push(`${a} on ${role}`);
      } else if (!allows(a, taskDefinitions)) missing.push(`${a} on the task definitions`);
    }
    expect(missing).toEqual([]);
    // The deployments ECS keeps for the service are the worker's own.
    expect(grants.find((g) => g.actions.includes('ecs:DescribeServiceDeployments'))!.resources).toEqual([
      JSON.stringify({ Ref: 'WorkerService' }),
      JSON.stringify({ 'Fn::Sub': 'arn:${AWS::Partition}:ecs:${AWS::Region}:${AWS::AccountId}:service-deployment/${Cluster}/inrp2p-worker/*' }),
    ]);
    expect(props('WorkerService').ServiceName).toBe('inrp2p-worker');
  });

  it('keeps enough worker images for a failed release to go back to', () => {
    const policy = JSON.parse(String((props('WorkerRepository').LifecyclePolicy as Json).LifecyclePolicyText)) as { rules: { selection: { countType: string; countNumber: number } }[] };
    expect(policy.rules).toHaveLength(1);
    expect(policy.rules[0]!.selection).toMatchObject({ countType: 'imageCountMoreThan', countNumber: 10 });
    expect(props('WorkerRepository').ImageTagMutability).toBe('IMMUTABLE');
  });

  it('grants the custody key only once it exists', () => {
    expect(template.Parameters.CustodyKeyArn!.Default).toBe('');
    const custody = (props('WorkerTaskRole').Policies as Json[]).find((p) => 'Fn::If' in p);
    expect((custody!['Fn::If'] as unknown[])[0]).toBe('HasCustodyKey');
  });

  it('never changes the secret\'s placeholder: a stack update would overwrite every value filled in by hand', () => {
    // CloudFormation applies a changed SecretString on the next stack update — the database URL, the Resend and TronGrid
    // keys, the HMAC key and the sealed custody seed would all become SET-ME. The placeholder is only for creating the
    // secret; a key added later (INRP2P_CUSTODY_SEED_SEALED) is added to the secret by hand (DEPLOYMENT §10, §11).
    expect(props('WorkerSecret').SecretString).toBe('{"WORKER_DATABASE_URL":"SET-ME","RESEND_API_KEY":"SET-ME","INRP2P_FIELD_HMAC_BASE64":"SET-ME","INRP2P_TRON_PRIMARY_KEY":""}');
    // Its description changed once, on purpose, to plain ASCII (2026-12-03): a change to the description alone leaves
    // the value as it is — the stack's update of 2026-12-02 changed it and the secret kept its version.
    expect(props('WorkerSecret').Description).toBe('The worker\'s secrets, one JSON object. Fill every SET-ME in the console (Secrets Manager > inrp2p/worker > Retrieve > Edit) before the worker starts; values never go in the template or in chat.');
  });
});
