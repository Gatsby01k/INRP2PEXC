import { DomainError, divRound } from '@inrp2p/kernel';

/**
 * What a USDT transfer from a deal address costs in TRX (ADR 0017 §2), as pure arithmetic over what the chain charges
 * (`FeeSnapshot`) and how much the exchange prices and holds (`FeePolicy`). No rounding works against the budget:
 * every step rounds up.
 *
 * A deal address is new: the chain has never seen TRX there, so before it can send its USDT the budget wallet sends it
 * TRX — a transfer that creates (activates) the account, which burns the account-creation fee and the transfer's own
 * bandwidth at the budget wallet. Then the USDT transfer burns energy at the deal address: ~65,000 to a holder of
 * USDT, about twice that to an address that has never held it, more when the contract's energy factor is up. Its
 * bandwidth is usually covered by the activated account's free daily bandwidth; the buffer is there when it is not.
 */
export interface FeeSnapshot {
  readonly id: string;
  readonly energyPriceSun: bigint;
  readonly bandwidthPriceSun: bigint;
  readonly createAccountFeeSun: bigint;
  readonly createNewAccountFeeSun: bigint;
  readonly freeNetLimit: number;
  readonly observedAt: Date;
  readonly ageSeconds: number;
}

export interface FeePolicy {
  readonly id: string;
  /** Energy units and basis points are counts, not money. */
  readonly quoteEnergy: number;
  readonly reserveEnergy: number;
  readonly bandwidthBufferSun: bigint;
  readonly topupBytes: number;
  readonly topupBufferBps: number;
  readonly priceBufferBps: number;
  readonly refundSendsSell: number;
  readonly minNetMarginInrMinor: bigint;
  readonly maxSnapshotAgeSeconds: number;
  readonly maxTrxRateAgeSeconds: number;
  readonly autoSendEnabled: boolean;
  /** Block 10: INRP2P's earnings are swept off a deal address once it holds this much of them; TRX reclaimed from this much. */
  readonly feeSweepEnabled: boolean;
  readonly feeSweepMinUsdtMinor: bigint;
  readonly trxReclaimMinSun: bigint;
  readonly reason: string;
  readonly setBy: string;
  readonly setAt: Date;
  /** ADR 0022: what new P2P deals are priced and issued on — TRX deposits (`BURN`) or GasFree accounts (`GASFREE`). */
  readonly resourceMode: 'BURN' | 'GASFREE';
  readonly gasfreeFeeMaxAgeSeconds: number;
  /**
   * ADR 0038: what a new deal priced in USDT carries — `SWEPT`: activation, payout and the sweep of INRP2P's fee, on an
   * account used once; `POOLED`: its own path (the payout, and the activation of an account nobody used yet), on accounts
   * that are used again, with INRP2P sweeping its fees at its own cost.
   */
  readonly usdtPath: 'SWEPT' | 'POOLED';
  /** How long a GasFree deal account rests after its deal before another deal may use it. */
  readonly poolCooldownSeconds: number;
}

const BPS = 10_000n;
const withBps = (sun: bigint, bps: number): bigint => divRound(sun * (BPS + BigInt(bps)), BPS, 'UP');

export interface SendCost {
  /** Burned at the budget wallet by the top-up: account creation (a new address) and the top-up's bandwidth. */
  readonly topupFeeSun: bigint;
  /** Sent to the deal address for its transfer: energy with the top-up buffer, and the bandwidth buffer. */
  readonly transferSun: bigint;
  readonly totalSun: bigint;
}

/** The TRX one transfer of `energy` needs, from an address that is (`activation: true`) or is not yet activated. */
export function sendCost(s: Pick<FeeSnapshot, 'energyPriceSun' | 'bandwidthPriceSun' | 'createAccountFeeSun' | 'createNewAccountFeeSun'>, p: Pick<FeePolicy, 'topupBytes' | 'topupBufferBps' | 'bandwidthBufferSun'>, energy: bigint, opts: { activation: boolean }): SendCost {
  if (energy < 0n) throw new DomainError('INVALID_ARGUMENT', 'energy is never negative');
  const topupFeeSun = (opts.activation ? s.createNewAccountFeeSun + s.createAccountFeeSun : 0n) + BigInt(p.topupBytes) * s.bandwidthPriceSun;
  const transferSun = withBps(energy * s.energyPriceSun, p.topupBufferBps) + p.bandwidthBufferSun;
  return { topupFeeSun, transferSun, totalSun: topupFeeSun + transferSun };
}

/** The TRX the client's price covers for the trade's one transfer, with the price buffer. */
export function quoteFeeSun(s: FeeSnapshot, p: FeePolicy): bigint {
  return withBps(sendCost(s, p, BigInt(p.quoteEnergy), { activation: true }).totalSun, p.priceBufferBps);
}

/** The worst case of one transfer, held from acceptance on. */
export function reservePerSendSun(s: FeeSnapshot, p: FeePolicy): bigint {
  return sendCost(s, p, BigInt(p.reserveEnergy), { activation: true }).totalSun;
}

/**
 * Transfers a deal may need, whichever side the client is on: the one that pays its USDT out, and the return of the
 * escrow to whoever funded it. Whichever happens, both are held from acceptance on. The one place that counts them: what
 * acceptance holds, what routing asks for and what a trader is told are the same number.
 */
export function reserveSends(p: Pick<FeePolicy, 'refundSendsSell'>): number {
  return 1 + p.refundSendsSell;
}

/**
 * The top-up a transfer needs now: the energy the chain simulated, with the buffer, and the bandwidth buffer, less the
 * TRX already at the address. Its fee limit is what the energy may burn at most.
 */
export function topupFor(input: { energy: bigint; energyPriceSun: bigint; balanceSun: bigint; policy: Pick<FeePolicy, 'topupBufferBps' | 'bandwidthBufferSun'> }): { readonly needSun: bigint; readonly topupSun: bigint; readonly feeLimitSun: bigint } {
  const feeLimitSun = withBps(input.energy * input.energyPriceSun, input.policy.topupBufferBps);
  const needSun = feeLimitSun + input.policy.bandwidthBufferSun;
  const topupSun = needSun > input.balanceSun ? needSun - input.balanceSun : 0n;
  return { needSun, topupSun, feeLimitSun: feeLimitSun > 0n ? feeLimitSun : 1n };
}
