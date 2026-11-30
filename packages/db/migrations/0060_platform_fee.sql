-- 0060 INRP2P's fee on a desk's deal: 1% (2026-11-30, owner's decision).
--
-- The fee policy is append-only and its latest row is the fee of every price made from now on; a price already given
-- keeps its own (IX045, IX125). A person's change of it is proposed by one and approved by another (0040); this row is
-- the owner's decision recorded by the migration, as 0040's first row was: 1% of the deal's USDT on a deal a desk fills
-- with its own liquidity (it was 0.25%), 2% on a deal filled through the network (recorded with it; not charged yet).
--
-- Nothing else changes: INRP2P's own deals earn the spread their prices leave, and a meeting of two clients its own fee
-- (`peer_policy`, set on Rates).
--
-- 0001–0059 are not edited.

INSERT INTO fee_policy (own_deal_bps, network_deal_bps, reason, set_by)
VALUES (100, 200, 'owner decision of 2026-11-30: 1% on a desk''s own deal, 2% on a deal filled through the network', 'migration 0060');
