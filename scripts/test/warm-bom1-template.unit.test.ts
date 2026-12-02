import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * deploy/aws/inrp2p-warm-bom1.json (DEPLOYMENT §36): a schedule in ap-south-1 that keeps the web app's proxy warm where
 * visitors from India enter Vercel. It cannot be deployed from CI, so what can be checked without AWS is checked here:
 * every reference resolves, it asks one route that passes the proxy and touches nothing — never a page, never www — once
 * every three minutes with no retries, its role can call that one destination only, and outside Mumbai it does nothing.
 */
type Json = Record<string, unknown>;
const root = path.join(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const template = JSON.parse(read('deploy/aws/inrp2p-warm-bom1.json')) as {
  Description: string; Parameters: Record<string, Json>; Conditions: Json; Resources: Record<string, { Type: string; Properties: Json }>; Outputs: Json;
};
const PSEUDO = new Set(['AWS::Region', 'AWS::AccountId', 'AWS::Partition', 'AWS::StackName', 'AWS::URLSuffix', 'AWS::NoValue']);
const known = (name: string) => PSEUDO.has(name) || name in template.Parameters || name in template.Resources;
const props = (name: string) => template.Resources[name]!.Properties;

function walk(node: unknown, visit: (key: string, value: unknown) => void): void {
  if (Array.isArray(node)) node.forEach((n) => walk(n, visit));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) { visit(k, v); walk(v, visit); }
}

describe('the warm-up schedule for the proxy in India (inrp2p-warm-bom1)', () => {
  it('refers only to what it defines, and makes nothing but the schedule, its destination and the role that calls it', () => {
    const missing: string[] = [];
    walk(template, (k, v) => {
      if (k === 'Ref' && typeof v === 'string' && !known(v)) missing.push(`Ref ${v}`);
      if (k === 'Fn::GetAtt' && Array.isArray(v) && !(String(v[0]) in template.Resources)) missing.push(`GetAtt ${String(v[0])}`);
      if (k === 'Fn::Sub' && typeof v === 'string') for (const [, n] of v.matchAll(/\$\{([^}.]+)(?:\.[^}]+)?\}/g)) if (!known(n!)) missing.push(`Sub ${n}`);
      if (k === 'Fn::If' && Array.isArray(v) && !(String(v[0]) in template.Conditions)) missing.push(`Condition ${String(v[0])}`);
    });
    expect(missing).toEqual([]);
    expect(Object.values(template.Resources).map((r) => r.Type).sort()).toEqual(['AWS::Events::ApiDestination', 'AWS::Events::Connection', 'AWS::Events::Rule', 'AWS::IAM::Role']);
    expect(template.Description.length).toBeLessThanOrEqual(1024);
  });

  it('asks only the liveness route on the client host: never / or a public page, never www', () => {
    const destination = props('Destination');
    expect(destination.InvocationEndpoint).toBe('https://app.inrp2p.com/api/health/live');
    expect(destination.HttpMethod).toBe('GET');
    expect(destination.InvocationRateLimitPerSecond).toBe(1);
    // The route touches nothing — no database, no session, no configuration — so a request every 3 minutes costs nothing
    // and is never read as a visit.
    const route = read('apps/web/src/app/api/health/live/route.ts');
    expect(route).not.toMatch(/getRuntime|appDb|cookies\(|headers\(|import /);
  });

  it('passes the proxy: its matcher leaves out only static files', () => {
    const [, matcher] = /matcher:\s*\['([^']+)'\]/.exec(read('apps/web/src/proxy.ts')) ?? [];
    const runsProxy = (p: string) => new RegExp(`^${matcher!}$`).test(p);
    expect(runsProxy('/api/health/live')).toBe(true);
    expect(runsProxy('/')).toBe(true);
    // The probe's static reference (deploy/aws/proxy-probe.sh) is answered without it.
    expect(runsProxy('/favicon.ico')).toBe(false);
  });

  it('asks every 3 minutes, inside the 5¼–6¼ minutes an idle process lives, and never retries into a burst', () => {
    const rule = props('Schedule');
    expect(rule.ScheduleExpression).toBe('rate(3 minutes)');
    const targets = rule.Targets as Json[];
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({
      Arn: { 'Fn::GetAtt': ['Destination', 'Arn'] },
      RoleArn: { 'Fn::GetAtt': ['InvokeRole', 'Arn'] },
      RetryPolicy: { MaximumRetryAttempts: 0, MaximumEventAgeInSeconds: 60 },
    });
  });

  it('lets EventBridge call this one destination and nothing else', () => {
    const role = props('InvokeRole');
    const [trust] = (role.AssumeRolePolicyDocument as { Statement: Json[] }).Statement;
    expect(trust).toEqual({ Effect: 'Allow', Principal: { Service: 'events.amazonaws.com' }, Action: 'sts:AssumeRole' });
    const policies = role.Policies as { PolicyDocument: { Statement: Json[] } }[];
    expect(policies.flatMap((p) => p.PolicyDocument.Statement)).toEqual([{
      Effect: 'Allow',
      Action: 'events:InvokeApiDestination',
      Resource: { 'Fn::Sub': 'arn:${AWS::Partition}:events:${AWS::Region}:${AWS::AccountId}:api-destination/${Destination}/*' },
    }]);
    expect(role).not.toHaveProperty('ManagedPolicyArns');
  });

  it('sends no credential: the authorization EventBridge requires is a fixed label', () => {
    expect(props('Connection')).toMatchObject({ AuthorizationType: 'API_KEY', AuthParameters: { ApiKeyAuthParameters: { ApiKeyName: 'x-inrp2p-warm', ApiKeyValue: 'bom1' } } });
  });

  it('does nothing outside ap-south-1, and can be switched off without deleting it', () => {
    expect(template.Conditions.InMumbai).toEqual({ 'Fn::Equals': [{ Ref: 'AWS::Region' }, 'ap-south-1'] });
    expect(props('Schedule').State).toEqual({ 'Fn::If': ['InMumbai', { Ref: 'State' }, 'DISABLED'] });
    expect(template.Parameters.State).toMatchObject({ Default: 'ENABLED', AllowedValues: ['ENABLED', 'DISABLED'] });
  });
});
