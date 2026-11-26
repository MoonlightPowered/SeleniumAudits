# Phase 2 - fix "Tick Players On Client Ticks" (feature patch 0010) and A/A control

- sel-fix: applied repo 06d2c105 + 783a6095 "Tick Players On Client Ticks" + the logger (patches/0002-Player-Tick-Loggers.patch,
  now also logging `tickend` and `watchdog` ticks), jar sha256 7a24472b137d9a34379aedf86e57625364133039b4234e759eded9671313cbf5.
  Same harness version as the final Phase 1 data. 19 cells x 30 reps (all Phase 1 cells except still/idle).
- panda2: a second, independent PandaSpigot 227 pass of the 8 chase jitter cells (A/A control).
- Sanity gate on sel-fix: plain (0, 2886, 3200) x3, sprint (0, 3686, 7200) x3, identical to Phase 1.

## Verdict

1. Noise floor of the criterion (A/A, panda2 vs panda, measured): 6 of the 8 chase jitter cells FAIL the literal criterion
   (|d max h| up to 0.086 blocks, |d vy #2+| up to 0.0104, Mann-Whitney p >= 0.016). At n = 30 the 0.05-block threshold is below
   the run-to-run spread of these near-discrete distributions, so a single FAIL there is not evidence of a difference.
2. The fix removes the timing-dependent gap (measured). sel-fix vs panda over the 8 chase jitter cells: |d vy #2+| <= 0.009,
   |d max h| <= 0.085, i.e. inside the A/A spread (panda2: <= 0.0104 / <= 0.086). The alt cells, -0.30 / -0.31 blocks max height on
   the baseline, are +0.013 (chase/idle/alt) and -0.009 (chase/forward/alt) on sel-fix.
3. Tick accounting on sel-fix (measured): 0 fallback, 0 client-tick-end and 0 watchdog ticks for the victim inside reps in every
   cell (570 reps), 9 client-tick-end ticks for the attacker in total, 0 watchdog. Exact accounting between teleports: player ticks
   = client ticks + 1 per teleport (the teleport confirmation) in all 1121 intervals of all 19 cells, every timing (baseline: up to
   +37 per interval with alt). Airborne hits at client spacing 10: vy 0.2945, server motY before -0.411 (PandaSpigot vy 0.2990;
   baseline with 5 fallback ticks 0.2222).
4. Remaining literal FAILs on sel-fix: still/forward regular, gauss, gauss3 (d vy -0.013 / +0.020 / +0.019, p >= 0.09; these are
   mostly ground hits, and the baseline already failed still/forward/gauss with +0.021), chase/idle/gauss (d h +0.053, p 0.0035),
   chase/block/regular (d h -0.064, p 0.0002, rounded p 0.065), chase/forward regular/gauss (d h -0.085 / -0.056, both also FAIL
   in the A/A control with -0.077 / -0.086), and cells that only fail on the 1/8000 rounding (pass rounded). There is no A/A
   control for the still/forward and sword cells.
5. Blocking still does not change knockback on sel-fix (block vs idlesword: d vy -0.0018 / +0.0018, d max h -0.027 / +0.026,
   p >= 0.28); damage per hit 5 -> 3. W-tap: 90/90 accepted hits were sprint hits.
6. Functional checks on sel-fix: all 6 PASS (details below). Watchdog: a modern-protocol bot silent for 3 s got its first watchdog
   tick after 986 ms (20 server ticks) and 41 in 3 s; server motY integrated gravity (-0.585 -> -2.43). Player position is
   client-authoritative in 26.x (Player#isClientAuthoritative), so the server never moves a silent player, on any build.
   No kicks in any matrix run; every "moved too quickly" line (sel-fix 18, baseline 16) is at login (bots rejoining at their saved
   logout position), same as the baseline.
