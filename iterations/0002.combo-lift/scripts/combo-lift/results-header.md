# 03 - Combo lift: PandaSpigot vs Selenium (baseline), 1.8.9 bots

Harness: `scripts/combo-lift/` (README there). Raw logs: `scripts/combo-lift/out/` (not tracked). Per-hit data: `03.combo-lift.hits.csv`.

- PandaSpigot: build 227 (latest public release, = references/PandaSpigot HEAD 6bee673, includes 0103 "Backport modern tick loop"),
  sha256 372f59e515aaf08fcdfa7501f600defc09b986dfa22c535d364f9ac3681d07fa, default knockback config, Docker eclipse-temurin:17-jre.
- Selenium: applied repo HEAD 06d2c105 (Fix Audit Findings 0001) + `patches/0002-Player-Tick-Loggers.patch`, ViaVersion/ViaBackwards 5.12.3-SNAPSHOT,
  ViaRewind 4.2.1-SNAPSHOT, profile `minecraft:legacy` for both bots (checked with `/selenium profile get`).
- 30 reps per cell, 690 reps per server. Phase 2 (fix) was NOT run: Phase 1 hit stop condition (b), see "Verdict".

## Sanity gate (both servers, 3 reps each, raw 1/8000 units)

| hit | PandaSpigot | Selenium | expected |
|---|---|---|---|
| plain, victim settled on ground | (0, 2886, 3200) x3 | (0, 2886, 3200) x3 | vy 0.36075, h 0.4 |
| sprint | (0, 3686, 7200) x3 | (0, 3686, 7200) x3 | vy 0.46075, h 0.9 |

Selenium logger: server motion before (0, -0.0784, 0), after base kb (0, 0.3608, 0.4), after extra (0, 0.4608, 0.9).

## Verdict

1. Hypothesis mechanism: confirmed (measured). With `alt` timing Selenium runs on average 17-20 fallback player ticks per rep for the
   victim (up to 34); airborne hits at the same client spacing (10 ticks) get vy 0.2946 with 0 fallback ticks since the previous hit and
   0.2222 with 5 (server motY before the hit -0.411 vs -0.556); Spearman(fallback ticks since previous hit, vy) = -0.369 (n = 535).
   Cell level: chase/idle/alt max height 1.616 vs 1.920 on PandaSpigot (p = 1.3e-05), airborne vy 0.279 vs 0.380 (p = 1.4e-06);
   chase/forward/alt max height 1.686 vs 1.996 (p = 4e-04). `gauss` (sigma 8 ms) gives 3.5 fallback ticks per rep and differences of
   -0.06..-0.13 blocks max height that are not significant at n = 30; `gauss3` 1.5 per rep.
2. Stop condition (b) is met under the brief's literal criterion: `regular` cells, also restricted to reps with 0 victim fallback
   ticks, fail parity (chase/idle/regular, chase/forward/regular, wtap/idle/regular and the sword cells). What differs:
   - Velocity quantisation: PandaSpigot truncates vy*8000, the Selenium path rounds it (in every one of 442 hits where the two differ,
     Selenium sent the rounded value, e.g. 0.347842 -> 2783 vs 2782). Max height differs by ~0.0006 blocks from this, but the outcome
     set is so discrete that Mann-Whitney flags it (chase/idle/regular: d max h = +0.0007, p = 0.0027). After rounding vy to 0.001 and
     heights to 0.01 those cells pass (supplementary column).
   - In reps with 0 fallback ticks the victim's server player ticks equal its client ticks exactly (30/30 reps in every regular cell),
     and per (hit ordinal, client spacing) the vy values match PandaSpigot to 1/8000. The remaining differences in chase/forward/regular
     (d max h = -0.078, p = 0.048 all reps; -0.097, p = 0.12 restricted) and the sword cells come from the mixture of discrete hit
     sequences (which phase a rep lands in), e.g. chase/forward/regular max height 2.215 in 8/30 PandaSpigot reps vs 2/22 Selenium
     reps. Restricting to 0-fallback reps is not a random subset (it removes the phases near the tick boundary), so it is biased too.
   - Selenium also sends small non-knockback velocity packets to the victim on landing ((0, -627, x)): 11 packets in the 120
     chase/forward reps, PandaSpigot 2. Excluded from the hit counts (a hit needs >= 0.2 horizontal).
3. Theory A (blocking): blocking does not change knockback on either server (measured). Within each server, block vs idlesword:
   PandaSpigot d vy +0.0012 / +0.0037, d max h +0.030 / +0.043 (regular / gauss, p >= 0.20); Selenium d vy +0.0031 / -0.0083,
   d max h +0.028 / -0.020 (p >= 0.16). Blocking was active on both: damage per accepted hit 5 -> 3 (wooden sword, (5+1)/2) on both
   servers, Selenium logs `isBlocking()` true at 88/90 and 86/90 accepted hits. blockhit vs blockhit is identical between servers
   (all hits #2+ land on the ground in this geometry, vy 0.4607).
4. Theory B (w-tap packet order): no difference measured. All 90 accepted hits were sprint hits on both servers (Selenium:
   `isSprinting()` true at 90/90 attacks that hit, extra knockback applied 90/90), hits/rep 3.00 vs 3.00, hit gaps the same
   (10 ticks in 27/30 vs 24/30 reps for hit 2). The cell fails the literal criterion only on max height (d -0.039, p = 6e-04),
   which passes after rounding (p = 0.36).
