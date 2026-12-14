import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { type P2pAnswer, type P2pRelay, P2P_DEAL_INR, P2P_RELAY, readBinanceP2p, rupeesMicro } from '@inrp2p/adapters';

/**
 * deploy/aws/inrp2p-p2p-price.json (ADR 0053, DEPLOYMENT §47): the function in Mumbai the worker reads India's P2P market
 * through. It cannot be deployed from CI, so what can be checked without AWS is checked here: every reference resolves,
 * only the worker's task role may call it, its role writes its own log and nothing else, it exists only in ap-south-1
 * under the name the worker calls — and its code, run here against a stand-in for Binance, asks exactly one fixed search
 * a side and passes on nothing about who posted an ad, in the shape the worker reads.
 */
type Json = Record<string, unknown>;
const root = path.join(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const template = JSON.parse(read('deploy/aws/inrp2p-p2p-price.json')) as {
  Description: string; Parameters: Record<string, Json>; Rules: Record<string, { Assertions: Json[] }>; Resources: Record<string, { Type: string; Properties: Json; DependsOn?: unknown }>; Outputs: Json;
};
const PSEUDO = new Set(['AWS::Region', 'AWS::AccountId', 'AWS::Partition', 'AWS::StackName', 'AWS::URLSuffix', 'AWS::NoValue']);
const known = (name: string) => PSEUDO.has(name) || name in template.Parameters || name in template.Resources;
const props = (name: string) => template.Resources[name]!.Properties;

function walk(node: unknown, visit: (key: string, value: unknown) => void): void {
  if (Array.isArray(node)) node.forEach((n) => walk(n, visit));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) { visit(k, v); walk(v, visit); }
}

/** The function's own code, run as Lambda runs it (`index.handler`, CommonJS), with `fetch` standing in for Binance. */
function handlerWith(fetchImpl: (url: string, init: RequestInit) => Promise<Response>): (event: unknown) => Promise<{ region: string | null; transAmount: string; answers: P2pAnswer[] }> {
  const code = (props('Function').Code as { ZipFile: string }).ZipFile;
  const module = { exports: {} as { handler?: (event: unknown) => Promise<never> } };
  vm.runInNewContext(code, { module, exports: module.exports, fetch: fetchImpl, AbortSignal, process: { env: { AWS_REGION: 'ap-south-1' } }, JSON, String, Array, Promise });
  return module.exports.handler!;
}

/** Binance's search answer, as it comes: who posted each ad included. */
const binance = (advertiserSide: 'BUY' | 'SELL', prices: readonly string[]) => Response.json({
  code: '000000', message: null, messageDetail: null, success: true, total: 1367,
  data: prices.map((price, i) => ({
    adv: { advNo: `1${i}`, tradeType: advertiserSide, asset: 'USDT', fiatUnit: 'INR', price, isTradable: true, minSingleTransAmount: '1000', tradeMethods: [{ identifier: 'UPI', tradeMethodName: 'UPI' }, { identifier: 'IMPS' }] },
    advertiser: { nickName: `trader${i}`, realName: 'A. Person', email: 'a@example.com', mobile: '+91 90000 00000', userNo: `u${i}`, monthOrderCount: 120 },
  })),
});

describe('the P2P price relay in Mumbai (inrp2p-p2p-price)', () => {
  it('refers only to what it defines, and makes nothing but the function, its log, its role and the worker’s permission', () => {
    const missing: string[] = [];
    walk(template, (k, v) => {
      if (k === 'Ref' && typeof v === 'string' && !known(v)) missing.push(`Ref ${v}`);
      if (k === 'Fn::GetAtt' && Array.isArray(v) && !(String(v[0]) in template.Resources)) missing.push(`GetAtt ${String(v[0])}`);
      if (k === 'Fn::Sub' && typeof v === 'string') for (const [, n] of v.matchAll(/\$\{([^}.]+)(?:\.[^}]+)?\}/g)) if (!known(n!)) missing.push(`Sub ${n}`);
    });
    expect(missing).toEqual([]);
    expect(Object.values(template.Resources).map((r) => r.Type).sort()).toEqual(['AWS::IAM::Role', 'AWS::Lambda::Function', 'AWS::Lambda::Permission', 'AWS::Logs::LogGroup']);
    expect(template.Description.length).toBeLessThanOrEqual(1024);
  });

  it('exists only in Mumbai, under the name the worker calls', () => {
    expect(P2P_RELAY).toEqual({ region: 'ap-south-1', functionName: 'inrp2p-p2p-price' });
    expect(template.Rules.OnlyInMumbai!.Assertions).toEqual([expect.objectContaining({ Assert: { 'Fn::Equals': [{ Ref: 'AWS::Region' }, 'ap-south-1'] } })]);
    const fn = props('Function');
    expect(fn).toMatchObject({ FunctionName: P2P_RELAY.functionName, Runtime: 'nodejs24.x', Handler: 'index.handler', MemorySize: 128, Timeout: 20 });
    // Lambda keeps inline code to 4 KB; the worker waits 25 s for an answer the function gives within its 20.
    expect(((fn.Code as { ZipFile: string }).ZipFile).length).toBeLessThanOrEqual(4096);
    expect(props('Logs')).toEqual({ LogGroupName: `/aws/lambda/${P2P_RELAY.functionName}`, RetentionInDays: 14 });
  });

  it('lets the worker’s task role call it, and nobody else', () => {
    expect(template.Parameters.WorkerTaskRoleArn).toMatchObject({ Type: 'String' });
    const permissions = Object.entries(template.Resources).filter(([, r]) => r.Type === 'AWS::Lambda::Permission');
    expect(permissions.map(([name]) => name)).toEqual(['WorkerInvoke']);
    expect(props('WorkerInvoke')).toEqual({ Action: 'lambda:InvokeFunction', FunctionName: { Ref: 'Function' }, Principal: { Ref: 'WorkerTaskRoleArn' } });
    const pattern = new RegExp(String(template.Parameters.WorkerTaskRoleArn!.AllowedPattern));
    expect(pattern.test('arn:aws:iam::075774506744:role/inrp2p-worker-WorkerTaskRole-AbC123')).toBe(true);
    expect(pattern.test('*')).toBe(false);
    expect(pattern.test('arn:aws:iam::075774506744:root')).toBe(false);
  });

  it('gives the function a role that writes its own log and nothing else', () => {
    const role = props('FunctionRole');
    const [trust] = (role.AssumeRolePolicyDocument as { Statement: Json[] }).Statement;
    expect(trust).toEqual({ Effect: 'Allow', Principal: { Service: 'lambda.amazonaws.com' }, Action: 'sts:AssumeRole' });
    const policies = role.Policies as { PolicyDocument: { Statement: Json[] } }[];
    expect(policies.flatMap((p) => p.PolicyDocument.Statement)).toEqual([
      { Effect: 'Allow', Action: ['logs:CreateLogStream', 'logs:PutLogEvents'], Resource: { 'Fn::GetAtt': ['Logs', 'Arn'] } },
    ]);
  });

  it('asks Binance P2P one fixed search a side — USDT for rupees by UPI, at the amount asked — and nothing the caller sends beyond it', async () => {
    const seen: { url: string; body: Json }[] = [];
    const handler = handlerWith(async (url, init) => {
      const body = JSON.parse(String(init.body)) as Json;
      seen.push({ url, body });
      return binance(body.tradeType === 'BUY' ? 'SELL' : 'BUY', ['103.2']);
    });
    const out = await handler({ transAmount: P2P_DEAL_INR, tradeTypes: ['BUY', 'SELL', 'BUY', 'ALL'], fiat: 'NGN', url: 'https://example.com' });
    expect(out.region).toBe('ap-south-1');
    expect(out.transAmount).toBe('10000');
    expect(seen.map((s) => s.url)).toEqual(['https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search', 'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search']);
    expect(seen.map((s) => s.body)).toEqual(['BUY', 'SELL'].map((tradeType) => ({
      fiat: 'INR', asset: 'USDT', tradeType, transAmount: '10000', payTypes: ['UPI'], page: 1, rows: 20, countries: [], proMerchantAds: false, shieldMerchantAds: false, publisherType: null,
    })));
    // An amount that is not a whole number of rupees in range is the default deal.
    seen.length = 0;
    await handler({ transAmount: '1e9', tradeTypes: ['SELL'] });
    expect(seen.map((s) => s.body.transAmount)).toEqual(['10000']);
  });

  it('passes on an ad’s side, asset, currency, price, tradability and methods — never who posted it', async () => {
    const handler = handlerWith(async () => binance('SELL', ['103.4']));
    const out = await handler({ transAmount: '10000', tradeTypes: ['BUY'] });
    expect(out.answers).toEqual([{ tradeType: 'BUY', status: 200, code: '000000', ads: [{ tradeType: 'SELL', asset: 'USDT', fiatUnit: 'INR', price: '103.4', isTradable: true, methods: ['UPI', 'IMPS'] }] }]);
    expect(JSON.stringify(out)).not.toMatch(/trader0|A\. Person|example\.com|\+91|u0|advNo/);
  });

  it('answers a refusal or a timeout as itself, so the worker reads it as a failed read', async () => {
    const refused = handlerWith(async () => new Response('', { status: 451 }));
    expect((await refused({ transAmount: '10000', tradeTypes: ['BUY'] })).answers).toEqual([{ tradeType: 'BUY', status: 451 }]);
    const silent = handlerWith(async () => { throw new Error('The operation was aborted due to timeout'); });
    expect((await silent({ transAmount: '10000', tradeTypes: ['SELL'] })).answers).toEqual([{ tradeType: 'SELL', status: 0, error: 'The operation was aborted due to timeout' }]);
  });

  it('answers in the shape the worker reads: its middle of the best ten ads for each side', async () => {
    const sellers = ['101.53', '102.00', '102.99', '103.12', '103.35', '103.40', '103.45', '103.50', '103.60', '103.75', '104.20', '104.44'];
    const buyers = ['103.23', '103.23', '103.23', '103.21', '103.20', '103.20', '103.18', '103.15', '103.12', '103.10', '103.00', '102.80'];
    const handler = handlerWith(async (_url, init) => {
      const tradeType = (JSON.parse(String(init.body)) as { tradeType: string }).tradeType;
      return tradeType === 'BUY' ? binance('SELL', sellers) : binance('BUY', buyers);
    });
    const relay: P2pRelay = async (tradeTypes) => handler({ transAmount: P2P_DEAL_INR, tradeTypes });
    const reading = await readBinanceP2p(relay);
    expect(reading.askMicro).toBe(rupeesMicro('103.375', 'ask'));
    expect(reading.bidMicro).toBe(rupeesMicro('103.2', 'bid'));
  });

  it('is set up by one CloudShell script that names the worker’s role from its own stack', () => {
    const script = read('deploy/aws/p2p-price.sh');
    expect(script).toContain('--stack-name inrp2p-worker --logical-resource-id WorkerTaskRole');
    expect(script).toContain('STACK=inrp2p-p2p-price');
    expect(script).toContain('REGION=ap-south-1');
    expect(script).toContain('"WorkerTaskRoleArn=$ROLE_ARN"');
    expect(script).toContain(`--payload '{"transAmount":"${P2P_DEAL_INR}","tradeTypes":["BUY","SELL"]}'`);
    expect(script).toContain('https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/inrp2p-p2p-price.json');
  });
});
