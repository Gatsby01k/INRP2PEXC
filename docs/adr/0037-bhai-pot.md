# ADR 0037 — Bhai Pot — Withdrawn

Status: **Withdrawn** (owner, 2026-11-30). Bhai's visor as a slot machine — a spin per completed deal and per day, coins
and USDT prizes, a pot filled from a share of each deal's take — was built (PR #81) and released with migration `0058`,
never switched on, and then removed from the product: a casino on the exchange is not the hook INRP2P wants.

The code is gone without a migration of its own, so its removal needed no release order. The tables `spin_policy`, `spin` and
`spin_pot_entry` are left empty until the next migration drops them (TECH_DEBT TD-49). The number stays taken.
