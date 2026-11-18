# Audit report V: in-game validation (plan section 4)

Date: 2026-11-17. Branch `audit/motion`, applied repo HEAD = `a25fb85f` + temporary `0015-Combat-Loggers`. Plan:
`iterations/0001.general-audit/audit-plan-combat-areas.md` §4 (V1–V19) and §5 step 9. Context: `HANDOFF_NOTES.md` (§8 explains how to rerun).
`$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`.
Logs: `iterations/0001.general-audit/logs/02.<V>.<server>.{server.jsonl,bot.jsonl,console.log}`; per-scenario comparison tables: `iterations/0001.general-audit/logs/02.<V>.compare.md`.
Severity scale as in plan §1. The `UNIMPLEMENTED_FEATURES.md` items are excluded.

## 0. Setup

| Item | Value |
|---|---|
| Reference | PandaSpigot 1.8.8 (git `references/pandaspigot/`, commit "Combat Loggers" on "Motion Loggers"), Docker `eclipse-temurin:17-jre`, port 25565 |
| Under test | Selenium paperclip with `0015-Combat-Loggers` (temporary; drop after step 9), ViaVersion 5.12.3 / ViaBackwards 5.12.3 / ViaRewind 4.2.1, port 25566 |
| World | Flat, surface y=4, view distance 10, offline, difficulty normal, no natural mobs, fixed time and weather. Same arena built by `scenarios.js buildArena` on both |
| Clients | Mineflayer 4.39.0 as 1.8.9 (`iterations/0001.general-audit/scripts/bots`). Sends a flying packet every client tick, swings before `use_entity`, applies its own velocity |
| Logging | Server: one JSON line per tick snapshot, damage-window decision, hurt, knockback, attack, exhaustion, effect change, own-velocity packet, teleport (with caller), projectile tick/removal. Bot: client tick, received velocity and position packets |
| Comparison | `iterations/0001.general-audit/scripts/bots/compare.py`: deterministic quantities exact (1e-6, velocities quantised to 1/8000), random quantities KS p > 0.05 with N ≥ 200 where the plan asks for it, counters equal. ±1 tick in event timing is reported as PHASE (Paper runs packets between ticks, so a Selenium event carries the previous tick number) |
| Run | Full run, both servers in parallel. V1–V12 in one pass; V12's last two `disconnect` reps hung (stale bot reference in the harness, fixed) and were rerun as `V12d` with V13–V20. V14 was rerun because the victim `reset` cleared the afterburn (now `tp`) |

**Reading the counts.** Most FAIL rows in the tables below are not separate findings:

- **Exhaustion.** `exhaustion` and `exh_events` fail in every scenario with an attack, a hit or a jump. That is finding V-1 (I4.1 / B9 / C6.1).
- **Client trajectory.** `client_vel` and `victim_client_trajectory` fail whenever the attached bots receive an extra zero-gravity velocity packet, or Via rounds a velocity differently. The difference is client-side only (see §4).

## 1. Summary

| ID | Behaviour | Severity | Status | Area | One line |
|----|-----------|----------|--------|------|----------|
| V-2 | Knockback on an airborne victim | **HIGH** | new, cause PLAUSIBLE | D / A / P | Jump+8 hit: kb y 0.3608 on 1.8 (9/10), 0.3224 on Selenium (10/10). Combo second hit: 0.3608/0.2847 vs 0.2478. The server-side motY of an airborne victim at hit time is one integration step further on Selenium. |
| V-3 | Fire-block / lava contact ignition | **MEDIUM** | new, CONFIRMED; contradicts J4 | J | CraftBukkit 1.8 ignites on the first contact tick and the fire timer climbs +1/tick while inside; Selenium works off 20 ticks of fire immunity first and holds the timer at 160. 3 s in fire: 13–14 damage on 1.8 vs 10–11. |
| V-4 | Explosion damage | **MEDIUM** | CONFIRMED (D8.1) | D / J | Same explosion: 27 vs 24.33 and 7 vs 6.96/7.75; Selenium's damage is fractional, factor 7, not truncated. |
| V-5 | Pearl survives its thrower leaving | **MEDIUM** | CONFIRMED (G6) | G | 1.8 removes the pearl 4 ticks after the thrower quits; Selenium keeps it and teleports the thrower on rejoin (once into a wall: "suffocated"). |
| V-6 | Splash potions | **MEDIUM** | CONFIRMED (F4.1, H4.1) | F / H | Instant Damage I at 1/2/3/3.9 blocks: 4/3/1/0 vs 5/4/2/1; Poison at 3.9 blocks applies nothing on 1.8, 130 ticks on Selenium; self-splash Strength II ~1180 vs 1800 ticks. |
| V-7 | Stacked effects | **MEDIUM** | CONFIRMED (H3.1) | H | Strength II over Strength I: 1.8 replaces, Selenium hides I and restores it when II expires. |
| V-1 | Exhaustion sources | **MEDIUM** | CONFIRMED (I4.1, B9, C6.1) | I / B / C | Attack 0.3 vs 0.1, damage 0.3 vs 0.1, jump 0.2 vs 0.05, plus 1.8's per-tick movement exhaustion; 50 jumps: saturation 5→3 on 1.8, unchanged on Selenium. |
| V-8 | Crouching eye height | **MEDIUM** | CONFIRMED (A1) | A | Sneaking arrow spawn y 5.44 on 1.8 vs 5.17. |
| V-9 | Fall damage on the landing tick | LOW | new; contradicts J1.1's direction | J | 23-block drop: 19 on 1.8 vs 20 (both traces 21.83 before landing). Other heights equal. |
| V-10 | Water knockback | LOW | CONFIRMED (A7.1) | A | Pre-hit motY in water −0.02 vs −0.005 → kb y 0.390 vs 0.3975. |
| V-11 | Mob extra knockback | LOW | CONFIRMED (D5) | D | Zombie with Knockback I: victim vel y 0.4607 on 1.8 vs 0.2804. |
| V-12 | Reel-in pull carried into the next knockback | LOW | new, cause PLAUSIBLE (corrected, see §3) | F / D | Direction is identical (rod holder on both). After a recast, the victim's server motion still holds the reel-in pull (`before` −0.12 toward the rodder) and the next hit halves it: horizontal 0.339 vs 0.4. 1.8 had 0 horizontal there. |
| V-13 | Duplicate swing broadcast | LOW | new | L | An observer sees 20 swings for 10 rod casts (1.8: 10) and 2 for one drop-while-blocking (1.8: 1). |
| V-14 | Rain extinguish timing | LOW | new, PLAUSIBLE | J | Burning player in rain: 1 fire hit on 1.8, 2 on Selenium (extinguished ~2 ticks later). |
| V-15 | Pushing vector | LOW | CONFIRMED (K3.1 / A8) | K | Overlapping push before a hit: deterministic x −0.0737 on 1.8, −0.0425…−0.0778 on Selenium. |
| — | Melee damage matrix, armor, Protection IV (N=200), blocking, crits, rod-then-sword, throwables, pearl flight (N=200), bow charge/speed (N=200), arrow cadence, sprint resets, tracker | INFO | PASS | B C D E F G L | See §2. |

Resolved disagreements between area reports:
- **C8.1 vs M6.1** (spawn invulnerability after respawn): the game data supports **M6.1**. On both servers the first hit after respawn is accepted 3–4 ticks after the respawn teleport (`02.V11.*.server.jsonl`, `V11/respawn_hits/0`). Downgrade C8.1 to INFO.
- **J4** (fire contact "identical") is wrong for players. See V-3.
- D7 (rod direction) is **confirmed**: the first draft of V-12 read the direction wrong; see the corrected V-12.

## 2. Per-scenario results

| V | Scenario | PASS / PHASE / FAIL | Verdict once noise is removed (exhaustion = V-1, client-only = §4) |
|---|---|---|---|
| V1 | Click cadence (every 1/9/10/11 ticks) | 15 / 6 / 43 | PASS: every-tick clicking gives 10-tick hits on both. 9/10/11 histograms differ only by packet phase (§4). Combo knockback: V-2 |
| V2 | Knockback situations (grounded, jump+5, jump+8, victim sprinting, Knockback II, water, pushed) | 101 / 10 / 33 | grounded, jump+5, sprinting, Knockback II PASS; jump+8 → V-2; water → V-10; pushed → V-15 |
| V3 | Rod then sword (3/6/9/11 ticks) | 37 / 14 / 17 | PASS: inside the window 8 damage and no knockback, at 11 ticks a normal hit; ±1–2 tick offsets are Mineflayer phase |
| V4 | Snowball / egg / pearl hits, self pearl | 38 / 12 / 12 | PASS: 0-damage hits accepted with knockback on both, pearl fall damage 5 on both. `proj` landing rows: removal-position artefact (§4) |
| V5 | Bows (charge, pitch, sneak, Flame, Punch, bounce, boost) | 164 / 14 / 40 | spawn speed KS PASS at every pitch (N=200 at 0°); sneak spawn y → V-8; `p0_stand land_x` KS p=0.02 consistent with E2.1 (LOW, known); `p-10/p-45` landing: 1.8 sample truncated at z≈64 (§4) |
| V6 | Falls (5, 10, 23, Feather Falling IV, Jump Boost II, pearl) | 58 / 6 / 16 | all equal except 23 blocks → V-9 |
| V7 | Blocking, crits, i-frames, fire, poison | 86 / 16 / 18 | PASS. `iframes_partial event_raw_damage` 3 vs 8 is the Bukkit event value only, the final damage is equal. `crit attacker_after`: server-only motY of the attacker, nothing sent |
| V8 | Damage matrix (5 weapons × armor sets × Sharpness/Strength/Weakness/absorption, Prot IV N=200) | 1787 / 4 / 463 | **PASS**: every `hurt` row equal; Prot IV KS D=0.055 p=0.915; all 463 FAILs are exhaustion (282), client trajectory (179) and 2 phase rows |
| V9 | Potions (drink, splash at 0.6–3.9 blocks, stacking, timelines) | 329 / 22 / 224 | → V-6, V-7. Drinkable durations and DoT timelines (poison, wither, regen, hunger) PASS |
| V10 | Sustained fight (20 hits, 20 swings, 50 jumps, sprint lane) | 39 / 0 / 32 | PASS: 14-tick rhythm on both; food/saturation drift = V-1 |
| V11 | Death and respawn | 8 / 5 / 13 | no spawn protection on either side (M6.1). Rest: harness (§4: different spawn points, the victim's server motY right after respawn) |
| V12 | Pearls (pitch 0/−20/−45, gap, fence, wall, sprint, riding) | 97 / 6 / 36 | teleport position KS PASS at N=200 (G2). `fence`: the arena's `fill` placed unconnected posts on Selenium (§4). `riding` spawn y 5.17 vs 5.52: mount state not verified, INCONCLUSIVE |
| V12d | Pearl, thrower disconnects | 6 / 0 / 2 | → V-5 |
| V13 | Pushing | 10 / 0 / 7 | → V-15 |
| V14 | Fire block, lava, rain, Fire Aspect II | 21 / 3 / 25 | fire block → V-3; rain → V-14; lava 1 s and Fire Aspect PASS |
| V15 | Counters (kicks, set-backs, swing loss) | from console | no kicks on either server. Selenium logs 4× "moved too quickly" when a bot reconnects and on pearl landings (Via join position; LOW, harness) |
| V16 | Tracker lag / strafing hits | 11 / 0 / 5 | PASS apart from Via's velocity rounding (§4) |
| V17 | Swing visibility (air, bow, rod, drop while blocking, victim) | 44 / 11 / 40 | → V-12, V-13; `victim` combo → V-2 |
| V18 | Mobs (zombie Knockback I, skeleton, explosion) | 13 / 7 / 24 | zombie → V-11; explosion → V-4; skeleton: no skeleton shot on 1.8 in the window (n=0), INCONCLUSIVE |
| V19 | Set-backs after knockback (arrow, rod, explosion, zombie) | 20 / 10 / 16 | → V-4 (explosion); no set-back difference; zombie fire timing = mob AI (INFO) |
| V20 | (added) Packet order: role × jump8 / combo10 | 27 / 2 / 33 | rejects the join-order hypothesis for V-2; see V-2 |

## 3. Findings

### V-2 — Knockback on an airborne victim (HIGH, new; mechanism PLAUSIBLE)

Evidence:
- **`02.V20.*.server.jsonl`, 10 reps per cell, `kb.before[1]` → `kb.after[1]`:**

  | case | PandaSpigot | Selenium |
  |---|---|---|
  | jump8 (hit 8 client ticks after the jump), either role | −0.0784 → **0.3608** ×9, −0.1552 → 0.3224 ×1 (×10 with roles swapped) | −0.1552 → **0.3224** ×10 |
  | combo10 (second hit 10 client ticks after the first) | second hit after **9** decrements, `ndt` 11 → **rejected** ×10 | second hit after **10** decrements, `ndt` 10 → accepted, −0.3043 → **0.2478** ×9 |
- **Combo knockback in V1 `every10` and V17 `victim`:** the second airborne hit gives 0.3608/0.2847 on 1.8 and 0.2478 on Selenium.
- **Join order doesn't matter.** Swapping which bot attacks (V20 `attacker_first` / `victim_first`) changes nothing on either server, so connection drain order is not the cause.
- **Per-tick victim motY after the jump, rep `jump8/3`:**
  - PandaSpigot: `0.42, 0.3332, 0.2481, 0.0831, 0.003, 0.003, −0.0784` (the 0.1648 step is merged into one tick, and the apex repeats).
  - Selenium: `0.42, 0.3332, 0.2481, 0.1648, 0.0831, 0.0, −0.0784, −0.1552`.
  - When the hit lands, the 1.8 victim is one integration step behind.

Mechanism:
- **1.8:** `$P/PlayerConnection.java:338-339, :405` runs `player.l()`, the full living tick with gravity, once per flying packet, inside the tick-start packet drain.
- **Selenium:** `0013 Per-Packet Player Simulation` runs the equivalent per packet as each packet arrives, between ticks.
- **Effect:** with the same client stream, the 1.8 server resolves the attack against the victim's motion before the victim's latest packet. Selenium has already integrated that packet. The 1.8 vertical knockback is therefore larger (the halved −0.0784 is smaller than the halved −0.1552).
- **Why it matters:** this is the "1.8 combo height" players notice, and it affects every hit on an airborne player.
- **Not pinned down yet:** whether real 1.8 clients produce the same one-packet lag as Mineflayer. Mineflayer's 50 ms timer is not phase-locked to the server tick.

Suggested fix direction (step 10): resolve knockback against the victim's motion as of the last *tick-start* state, for example by snapshotting `deltaMovement` at the start of the tick for use in `selenium$knockback`. Don't rewrite the per-packet simulation.

### V-3 — Fire-block and lava contact ignition (MEDIUM, new, contradicts J4)

Evidence (`02.V14.*.server.jsonl`, `V14/fire3s/0`, victim fire ticks per tick from the moment it enters the fire block):

| | PandaSpigot | Selenium |
|---|---|---|
| fire ticks on entry | `−20, −20, 161, 162, 163 …` (ignites on the first contact, then +1 per tick) | `−19, −18, … , 0` then `160 ×41` (20 contact ticks before ignition, then constant) |
| after 60 ticks in fire | ~220 | 160 |
| HP at the end of the rep | 7 / 6 | 10 / 9 |

Source:
- **1.8, `$P/Entity.java:776-794`:** inside fire or lava, `burn(1)`; `++fireTicks`; `fireTicks <= 0` → `EntityCombustEvent(8)` → `setOnFire`. That is the CraftBukkit `<= 0` branch, where vanilla 1.8 used `== 0`. Outside fire, `fireTicks = -maxFireTicks`, which is −20 for players. `move()` runs twice per packet for a player (`l()` travel, then `PlayerConnection` `move(d11…)`), so the timer climbs by +1 net per tick.
- **Selenium:**
  - `$R/net/minecraft/world/level/block/BaseFireBlock.java:143-160` (`fireIgnite`): `fireTicks < 0 → +1`, ignite only at `>= 0`.
  - `$R/net/minecraft/world/entity/Entity.java:1489-1491`: outside fire → `-getFireImmuneTicks()` (20 for `Player`, `Player.java:429`).
  - Contact runs once per tick.
- **Why J4 got this wrong:** J4 analysed the entry from −1. The steady state outside fire is −20 on both servers, and only CraftBukkit 1.8 skips the countdown.

### V-4 — Explosion damage (MEDIUM, confirms D8.1)

`02.V18.*`, `explosion2`: 27.0 vs 24.333. `02.V19.*`, `explosion`: 7.0 vs 6.957 / 7.745. 1.8 `$P/Explosion.java:157` `(int)((d²+d)/2·8·2P+1)`;
Selenium `$R/net/minecraft/world/level/ExplosionDamageCalculator.java:36` `(float)((d²+d)/2·7·2P+1)`. Selenium's logger also records the explosion's
player knockback inside `ClientboundExplodePacket` (y 0.4196) followed by an entity-velocity packet (y 0.34125); the 1.8 logger recorded only the
velocity packet. Whether 1.8's `PacketPlayOutExplosion` knockback was zero here or simply not captured is unverified (D8, LOW).

### V-5 — Pearl survives its thrower leaving (MEDIUM, confirms G6)

`02.V12d.*.server.jsonl`: PandaSpigot `proj_remove die` 4 ticks after the throw, for all 3 reps. Selenium: no removal. On rejoin the player is
teleported to the pearl (`teleport … ← ThrownEnderpearl`) and the pearl is `DISCARDED`. In the first full run this put the bot inside a block:
"BotA suffocated in a wall" (Selenium console, 12:52:47).

### V-6, V-7 — Splash potions and stacked effects (MEDIUM, confirm F4.1, H4.1, H3.1)

`02.V9.compare.md`:
- **Splash damage (F4.1):** `splash_instant_damage1` victim damage at 0.6/1/2/3/3.9 blocks is 6/4/3/1/0 on 1.8 and 5/5/4/2/1 on Selenium. The thrower takes 4–5 vs 5.
- **Splash range (F4.1):** at 3.9 blocks, `splash_poison1` applies poison only to the closer thrower on 1.8 (590 ticks); Selenium also poisons the victim (127+ ticks).
- **Splash duration (H4.1):** self-splash Strength II lasts about 1180 vs 1800 ticks.
- **Stacking (H3.1):** `strength_stack` shows II replacing I on 1.8, while Selenium restores I after II expires.

### V-1 — Exhaustion (MEDIUM, confirms I4.1 / B9 / C6.1)

`exh_events` in every scenario:
- **Attack:** `EntityHuman#attack 0.3` vs `ATTACK 0.1`.
- **Damage:** `EntityLiving#d 0.3` vs `DAMAGED 0.1`.
- **Jump:** `bF 0.2` vs `JUMP 0.05`.
- **Movement:** 1.8 also accrues 0.01/block from movement.

Effects measured:
- **V10 `jumps50`:** saturation 5 → 3 on 1.8, 5 → 5 on Selenium.
- **V10 `attacks20`:** attacker saturation 5 → 4 on 1.8, 5 → 5 on Selenium.
- **V14 `fire_aspect2`:** Selenium logs two `3.0` regeneration events where 1.8 logs none. The 1.8 regeneration exhaustion goes through `FoodMetaData.a(float)` directly, not `applyExhaustion`, so the 1.8 logger doesn't see it. This is a logging gap, not a difference.

### V-8 — Crouching eye height (MEDIUM, confirms A1)

`02.V5.compare.md`, `p0_sneak` / `p-10_sneak`: `proj.spawn_y` 5.44 on 1.8 vs 5.17 (n=50, KS D=1).

### V-9 — Fall damage counts the landing tick (LOW, new)

`02.V6.*`, `h23`: fall damage 19 on 1.8 vs 20; the victim's `fall` trace is identical up to 21.83 before the landing tick. 1.8 applies
`ceil(fallDistance − 3)` with the distance accumulated *before* the landing move, while Selenium's landing tick adds that move's distance first, so
a fall whose last tick crosses an integer boundary does one more point. 5, 10, Jump Boost II, Feather Falling IV and pearl falls are equal. J1.1
predicted the opposite direction ("one point less") for non-integer distances; recheck J1.1 against this trace in step 10. The plan's expected
value of 20 for V6 was wrong.

### V-10 — Water knockback (LOW, confirms A7.1)

`02.V2.*`, `f_water`: victim motY before the hit −0.02 (1.8) vs −0.005; kb y 0.390 vs 0.3975. The attacker's server motion differs the same way.

### V-11 — Mob extra knockback (LOW, confirms D5)

`02.V18.compare.md`, `zombie_kb1`: victim vel y 0.4607 on 1.8 (base 0.3608 + additive 0.1) vs 0.2804 on Selenium (extra sent through the base
formula: halve, add, cap). Source as D5: `$P/EntityMonster.java:76` vs `$R/net/minecraft/world/entity/LivingEntity.java:3438-3446`. The zombie also
landed more hits on Selenium (BotB 2 HP vs 11/20); mob AI timing is out of scope.

### V-12 — Reel-in pull carried into the next knockback (LOW, new; corrected)

The first draft of this item claimed Selenium takes the rod knockback direction from the bobber. Re-reading `02.V17.*.server.jsonl`
(`V17/rod/0`) shows `att = BotA` and `dir = [0, 0, −2.5]` / `[0, 0, −4.29]` on **both** servers: the direction comes from the rod holder
(`$R/.../projectile/Projectile.java:602-607`, D2/D7 confirmed). The difference is the victim's motion just before the next hit:
`before = [0.0062, −0.3043, −0.1218]` on Selenium vs `[0, −0.3043, 0]` on 1.8. The z component points at the rodder; it is the reel-in
pull (`FishingHook#pullEntity`, `(owner − hook) × 0.1`) decaying in the server-side replay, and legacy knockback halves it, so the next
hit's horizontal knockback is 0.339 instead of 0.4. 1.8 added the same pull to `motX/motZ` (`$P/EntityFishingHook.java:418-426`) but the
value was gone by the next hit; why is not traced yet. Open, not fixed in step 10.

### V-13 — Duplicate swing broadcast (LOW, new)

`02.V17.compare.md`, `observer_swings`: `rod` 10 casts → 10 swings seen on 1.8, 20 on Selenium; `drop_while_blocking` 1 vs 2. Likely cause
(not yet traced in source): the modern server broadcasts its own swing on item use / drop (`InteractionResult` swing) on top of the client's
animation packet, which 1.8 relayed alone. Cosmetic, but visible to every opponent (looks like double-clicking).

### V-14 — Rain extinguish timing (LOW, PLAUSIBLE)

`02.V14.*`, `rain_burning`: 1.8 extinguishes after 17 ticks, Selenium after 19, enough for a second fire hit (HP 19 vs 18, one extra
regeneration). The rain-strength ramp after `weather rain` is not phase-aligned between the servers, so this needs a controlled rerun
(rain already at full strength) before it counts.

### V-15 — Pushing vector (LOW, confirms K3.1 / A8)

`02.V13.*`, `overlap`: knockback after a push. 1.8 gives a deterministic x of −0.0737 every rep; Selenium gives −0.050 / −0.0425 / −0.0778. The push candidate box (K3.1) and the push phase (A8) both contribute.

## 4. Harness facts and limits (not findings)

- **Packet phase.** Paper processes packets between ticks; 1.8 processes them at tick start. Event tick numbers on Selenium are one lower, and an exact N-tick client interval maps to N or N−1 server ticks. This shows up as PHASE rows. It decides the 10-tick borderline in V1/V20 `combo10`: 1.8 rejected the second hit (9 decrements), Selenium accepted it (10). With every-tick clicking both give a 10-tick rhythm.
- **Mineflayer clock.** The 50 ms physics timer is not locked to the server tick. When two packets land in one 1.8 tick, the step is merged (V-2 trace). The same probably happens with real clients, but that is not proven.
- **Via velocity rounding.** ViaRewind rounds velocity to 1/8000; 1.8 truncates it. For example, 0.460875 vs 0.46075, or −0.214 vs −0.213875 (V16). This is out of scope (Via layer).
- **Extra zero-gravity velocity packets.** Most `client_vel` / `victim_client_trajectory` FAILs are a `[0, −0.078375, 0]` packet that Selenium sends to attached bots after a set-back, teleport or respawn (A6.1, L2.1). The trajectory after the hit is otherwise identical.
- **Projectile "landing" position.**
  - 1.8 removes throwables, and sticks arrows, at the position from before the move; modern code first moves them to the hit point. The `proj.land_y` rows (4.0–4.5 vs exactly 4.0) are therefore a logging artefact.
  - Pearl teleport positions use `oldPosition()` on both servers and pass (G2).
  - V5 `p-10` / `p-45`: arrows beyond z≈64 have no 1.8 landing record (n=33/50 and 0/50), so that sample is truncated.
- **Arena differences.**
  - `fill … fence` leaves isolated posts on Selenium (no neighbour shape update), while 1.8 computes fence connections on the fly. Pearls slip between Selenium's posts (V12 `fence`).
  - The two worlds respawn players at different points, so V11 `respawn_hits` keeps hitting on Selenium and loses reach on 1.8.
- **Fixed in the harness during this run.**
  - V12 `disconnect`: a stale bot reference made the run hang; it is now V12d, and `Harness.ticks` has a wall-clock timeout.
  - V14: the victim `reset` cleared fire; it now uses `tp`.
  - V2 `h_pushed`: BotC is parked between scenarios. The V3/V4 "before" vectors in the *quick* pass were contaminated by it; the full run is clean.
- **Logging gaps.** The 1.8 natural-regeneration exhaustion is not logged (it goes through `FoodMetaData.a`). Selenium's `ClientboundExplodePacket` knockback is logged as a separate velocity source.
- **Inconclusive.**
  - V12 `riding`: pearl spawn y 5.17 (1.8 rider offset −0.35) vs 5.52. The bot may not have been mounted on Selenium; ViaRewind cannot drive vehicles (A5).
  - V18 `skeleton10`: the 1.8 skeleton did not shoot within the window.
  - V3 `after6`: one 1.8 rep missed the rod hit.

## 5. Follow-ups

1. Step 10 fixes doc: add V-2, V-3, V-9, V-12, V-13 as new rows. Use the in-game numbers above for D8.1, G6, F4.1, H4.1, H3.1, I4.1/B9/C6.1, A1, A7.1, D5, K3.1. Downgrade C8.1 (see M6.1) and correct J4.
2. Rerun V-14 with rain pre-ramped, V12 `riding` with the mount state verified, and V18 `skeleton10` with a longer window.
3. Before patching V-2, record a real 1.8.9 client (or Mineflayer locked to the server tick) to confirm the one-packet lag isn't a Mineflayer artefact.
4. Drop `0015-Combat-Loggers` after step 10. The PandaSpigot logger commit lives only in the `references/pandaspigot/` checkout.
