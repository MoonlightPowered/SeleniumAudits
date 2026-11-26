
---

# Phase 4: ViaBackwards tick-end patch

- Selenium: jars/selenium-fix2.jar throughout (applied repo ee502d53 + patches/0002-Player-Tick-Loggers.patch, = commit
  0083a1e3, sha256 af720dd2...), ViaVersion 22ea5afe and ViaRewind d4310963 builds (5.12.3-SNAPSHOT / 4.2.1-SNAPSHOT) as before.
- `via-stock`: ViaBackwards 3dc2886c as built for the 0001 audit (sha256 80dbab3f..., the jar used in Phases 1-3).
- `via-patched`: the same commit + ViaBackwards-Selenium patches/0001 (copy in fixes/viabackwards) (sha256 95da70d4...): for clients <= 1.8 the client tick
  end is sent right after each movement packet (after the steer packet while in a vehicle) and the timer sends none.
- `panda-stall`, `panda2-stall`: two independent PandaSpigot 227 passes of the new stall cells (A/A floor for them).
- New victim timing `stall<N>`: every 12 client ticks the victim's packets of N consecutive client ticks are held and released
  together N*50 ms after the first of them, i.e. the server sees about N silent server ticks followed by a burst of N packets.
- Sanity gate on via-patched: plain (0, 2886, 3200) x3, sprint (0, 3686, 7200) x3.

## Verdict

- Stall cells: via-stock gives the victim 10.3 / 25.1 (idle, stall3 / stall6) and 11.9 / 27.2 (forward) tick-end ticks per rep and
  peak combo height drops by 0.30 / 0.32 (idle) and 0.56 / 0.98 (forward) blocks against PandaSpigot; airborne hits at client
  spacing 10 lose up to 0.18 vertical velocity. via-patched: 0.03-0.13 tick-end ticks per rep (all at the rep end, from the next
  reset teleport), |d vy #2+| <= 0.0040, |d max h| <= 0.041, against the stall A/A floor (panda2-stall) of 0.0017 / 0.055 and the
  jitter A/A floor of 0.0104 / 0.086. The two literal FAILs of via-patched (idle stall3 / stall6) come from the height p-value only
  (d h -0.041 / +0.007) and pass after rounding (the known 1/8000 rounding difference).
- Chase jitter cells on via-patched: |d vy #2+| <= 0.0081, |d max h| <= 0.077 against panda, inside the A/A floor; sel-fix2 (stock
  ViaBackwards) on the same cells: <= 0.0051 / <= 0.078.
- Exact tick accounting between teleports on via-patched: excess sum 0 in 11 of 12 cells and +1 in chase/idle/regular, over 708
  intervals. The per-interval values are now -1/0/+1 instead of exactly 0: the teleport confirmation's tick end now arrives right
  behind the confirmation, at the same millisecond as the bot logs the teleport, so it falls on either side of the anchor. Inside
  the rep windows the victim got 0 watchdog ticks; its 31 tick-end ticks in 360 reps are all at the rep end (reset teleport).
  via-stock in the stall cells: 12-36 excess ticks per interval with a stall inside, 0 in the intervals without one.
- Silence (T1/T2 shape): 1.5 s without movement packets: via-stock 28 tick-end ticks, via-patched 0 tick-end + 10 watchdog ticks;
  3 s of total silence in the air: via-stock 58 tick-end ticks, via-patched 0 tick-end + 40 watchdog ticks, the first 1029 ms in
  (watchdog after 20 silent server ticks).
- Functional checks: all PASS on via-patched (below). On via-stock T7 shows the gap: 6 extra tick-end ticks over five teleports.
- Kicks: none in any matrix or regression run on either ViaBackwards; "Invalid move player packet": 0 in both console logs.
  "moved too quickly" lines: 28 in the patched session, 17 in the stock session. The combo matrix ones (Att/Vic: 4 patched,
  1 stock) are each right after that bot's login; the rest come from the regression bots (logins, the modern bots being reset
  after walking, the hover tests, vehicle dismounts) on both builds.
- Harness side notes: mineflayer's mount() (INTERACT only) does not mount through ViaRewind here, the vanilla 1.8 pair INTERACT_AT +
  INTERACT does (and shows mount / unmount / mount in attach_entity, on both ViaBackwards builds). Neither vehicle moved under steer
  input on the flat ground (no rails, boat on land), on both builds. After a reset teleport via-patched sends the victim a velocity
  (0, -0.0784, 0) instead of (0, 0, 0): clog reset's setVelocity(0) is resent by the tracker after the confirmation's tick end has
  already ticked the player once (before, the timer's tick end came later). Outside the attack window, not a hit.
