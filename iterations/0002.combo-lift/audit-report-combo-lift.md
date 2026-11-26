# Combo lift: why victims felt "heavier" on Selenium than on PandaSpigot

## 1. What was evaluated

A playtest with 1.8 clients reported that during combos the victim was harder to lift on Selenium than on
PandaSpigot ("as if it were too heavy"), with the legacy knockback profile, and that lowering invulnerability
from 20 to 18 ticks changed nothing. This audit looked for the cause and for a fix.

- **Scope:** knockback on airborne victims, the player tick that feeds it, and the tick-end emulation
  ViaBackwards provides for 1.8 clients. Two theories from the project owner were also tested: sword blocking
  weakening airborne knockback, and attack/sprint/item-use packets being processed differently.
- **Compared:** Selenium (26.3, feature patches 0001-0009, then with the proposed fixes) against PandaSpigot
  build 227, by code review and with 1.8-protocol bots. Plan: `audit-plan-combo-lift.md`.
- **Material in this iteration:** `logs/03.combo-lift.results.md` (all tables, Phases 1-4),
  `logs/03.combo-lift.hits.csv` (per-hit data), `patches/` (temporary logger), `fixes/` (proposed patches),
  `scripts/combo-lift/` (harness).

## 2. Summary of the findings

- **Cause:** Selenium ticked a player on the server clock whenever a server tick passed without a movement
  packet from them, and then ticked them again for every packet that arrived late. 1.8 never does this: the
  player tick runs only inside the flying-packet handler. Each extra tick is one more gravity step on the
  victim's server-side vertical motion, and knockback is built from half of that motion, so airborne hits
  lifted less.
- **Size of the effect (measured):** with the victim's packets arriving in bursts, peak combo height was
  about 0.30 blocks lower than on PandaSpigot. An airborne hit preceded by 5 extra ticks averaged 0.222
  vertical velocity against 0.299 on PandaSpigot.
- **Second, smaller source of the same effect:** ViaBackwards keeps sending its emulated tick-end while a 1.8
  client is silent. With the server fix alone, a client silent for two or more server ticks still gains about
  one extra player tick per additional silent tick (peak height 0.30 to 0.98 blocks lower in the stall cells).
- **Fixes:** a Minecraft feature patch for Selenium and a ViaBackwards patch, both in `fixes/` and listed in
  section 3. With both, player ticks equal client ticks and every combo and stall cell is within the
  PandaSpigot-vs-PandaSpigot noise.
- **The two theories:** neither is supported. Blocking does not change knockback on either server, and
  sprint/attack packets are handled the same (every accepted w-tap hit was a sprint hit on both).
- **Not verified:** a real 1.8 client, and how often real players' packets arrive late enough to trigger
  this. That it explains the playtest is an inference from the mechanism, not something that was measured.
- **Open gaps:** the sword and `still/forward` cells have no PandaSpigot-vs-PandaSpigot control, so their
  remaining small differences are unjudged; airborne blockhitting was never measured.

The sections below give the mechanism, what was ruled out, the method, the criteria and the results that
support these findings.

## The cause in detail

Knockback sent to the victim is `motY / 2 + 0.4` (capped, plus 0.1 for a sprint hit), where `motY` is the
victim's server-side vertical motion. That motion is advanced one gravity step per player tick.

| | When the player tick runs |
|---|---|
| 1.8 / PandaSpigot | Once per flying packet (`PlayerConnection.a(PacketPlayInFlying)` → `EntityPlayer.l()`), never otherwise |
| Selenium before the fix | Once per movement packet, plus once per server tick in which no movement packet arrived |

When a packet is late (none in one server tick, two in the next), 1.8 runs 2 player ticks and Selenium ran
3. The victim's server-side fall speed is then one step further along at the next hit, about 0.036 less
vertical velocity per extra tick while falling.

This also explains two things from the playtest:

- **Invulnerability 20 → 18 changed nothing.** The invulnerability counter runs on the server clock and was
  never the issue; hits landed on time but with less lift.
- **PandaSpigot felt more lenient.** On PandaSpigot the lift depends only on how many ticks the victim's
  client has run since the last hit. On Selenium it also depended on network timing, and jitter could only
  ever reduce it.

I rechecked all 2,051 hits logged on the unpatched build: each one equals the 1.8 formula applied to the
logged server-side `motY`. The formula itself was never wrong; its input was.

## What was ruled out

By code review against the 1.8 sources (PandaSpigot applied sources and `references/`):

- Knockback formula, sprint extra, vertical cap, and restoring the victim's motion after the velocity packet.
- Invulnerability check and where its counter is decremented.
- Sprint reset on hit, and sprint packets through ViaRewind/ViaBackwards.
- Server-side gravity step, ground collision reset and the jump detected from movement packets.
- Velocity packet translation in Via (passthrough apart from a 1/8000 rounding difference, see below).
- Any server path where using an item or blocking changes motion or knockback: there is none.

By measurement:

| Theory | Result |
|---|---|
| Blocking slows the victim server-side and weakens airborne knockback | Not supported. Blocking cut damage from 5 to 3 on both servers; block vs no-block differed by at most 0.008 vertical velocity and 0.043 blocks of height on either server (p ≥ 0.16) |
| Attack, sprint or item-use packets are processed differently | Not supported for w-tapping: 90 of 90 accepted hits were sprint hits with the extra knockback on both servers, same hit spacing |
| Blockhitting by the victim | Identical on both servers, but in the test geometry every follow-up hit landed on the ground, so this did not test airborne lift |

## Testing methodology

Harness: `scripts/combo-lift/` (README inside). Raw results: `logs/03.combo-lift.results.md`,
per-hit data: `logs/03.combo-lift.hits.csv`.

- **Servers:** PandaSpigot build 227 (matches `references/PandaSpigot`, includes the modern tick loop
  backport) in Docker, default knockback config. Selenium built from this branch, both players on
  `minecraft:legacy`, with ViaVersion/ViaBackwards/ViaRewind.
- **Clients:** two Mineflayer bots speaking the 1.8 protocol. The attacker attacks every tick for 45 ticks
  with a sprint start each tick; the victim behaves per cell.
- **Attacker mode:** `still` (as first planned) and `chase` (attacker runs after the victim). `still`
  produced no airborne hits, because a sprint hit throws the victim out of range, so all lift results come
  from `chase`.
- **Victim behaviour:** idle, walking forward, holding a sword, blocking, blockhitting; plus an attacker
  w-tap cell.
- **Packet timing of the victim:** `regular` (one packet per 50 ms), `alt` (alternating 0 and 2 packets per
  tick), `gauss` and `gauss3` (random jitter). This is artificial jitter on localhost.
- **Size:** 30 reps per cell.
- **Server-side logging:** a temporary logger patch (kept at `patches/0002-Player-Tick-Loggers.patch`,
  not in the build) recorded each player tick with its trigger, and `motY` before each hit.
- **Builds compared against PandaSpigot:** Selenium baseline, Selenium with the fix, and a second
  independent PandaSpigot pass as a control.

## Pass criteria

Per cell, against PandaSpigot:

1. |difference in mean vertical velocity of hits #2 onward| ≤ 0.01
2. |difference in mean peak height| ≤ 0.05 blocks
3. Mann-Whitney p > 0.01 on both

**These criteria turned out to be too strict for 30 reps.** The control pass (PandaSpigot against itself)
failed 6 of the 8 chase cells, with height differences up to 0.086 blocks. Outcomes are discrete and depend
on which part of the tick a rep starts in. So I judged the chase cells against that noise floor instead:
a cell is a real difference only if it is clearly outside what PandaSpigot shows against itself.

A sanity gate had to pass first on every build: a ground hit must give vertical 0.36075 and horizontal 0.4,
and a sprint hit 0.46075 and 0.9. It passed identically on PandaSpigot, Selenium baseline and the fixed build.

## Results

Difference from PandaSpigot in the chase cells (vertical velocity of hits #2+, peak height in blocks):

| Cell | Selenium baseline | Selenium with fix | PandaSpigot control |
|---|---|---|---|
| idle / regular | -0.002, +0.001 | -0.003, -0.043 | -0.004, -0.075 |
| idle / alt | **-0.051, -0.304** | -0.001, +0.013 | +0.001, +0.027 |
| idle / gauss | -0.007, -0.006 | +0.000, +0.053 | +0.000, +0.028 |
| idle / gauss3 | -0.005, -0.081 | -0.001, -0.039 | -0.002, -0.063 |
| forward / regular | +0.004, -0.078 | -0.006, -0.085 | +0.004, -0.077 |
| forward / alt | **+0.008, -0.310** | +0.003, -0.009 | +0.002, -0.084 |
| forward / gauss | +0.006, -0.084 | -0.004, -0.056 | -0.006, -0.086 |
| forward / gauss3 | -0.002, -0.036 | -0.009, -0.049 | -0.010, -0.008 |

### Why cells passed or failed

- **Baseline `alt` cells failed for the real reason.** The victim got 17–20 extra player ticks per rep, and
  peak height dropped by 0.30 blocks, far outside the 0.086 noise floor.
- **Baseline `gauss` cells showed it per hit rather than in the cell mean.** With 3–4 extra ticks per rep,
  the correlation between extra ticks since the previous hit and vertical velocity was -0.37 per hit and
  about -0.75 per rep. Extra ticks do not always lower the hit: sometimes they make the server think the
  victim has already landed, which gives a full ground hit instead. That is why the cell means move less
  than the per-hit numbers.
- **`regular` cells failed the literal criteria on every build, including the control.** Their differences
  (up to 0.085 blocks) are the same size as PandaSpigot against itself, so they are noise at this sample
  size. Even on localhost the baseline still had 0.4–0.7 extra ticks per rep here.
- **A 1/8000 rounding difference exists and is harmless.** PandaSpigot truncates the velocity when encoding
  the packet and the Selenium path rounds it. It moves peak height by about 0.0006 blocks, yet was enough to
  trip the significance test in one cell.
- **With the fix, all eight cells are inside the noise floor,** and the victim received zero server-clock
  ticks in all 570 reps. Player ticks equalled client ticks in all 1,121 measured intervals, apart from one
  tick per teleport confirmation.
- **Cells I cannot judge:** the `still/forward` and sword cells also show literal fails on the fixed build
  (largest: block / regular, -0.064 blocks). There is no control pass for those cells, so it cannot be said
  whether they are noise. Hits #2+ in `still/forward` are ground hits and do not test lift.

## 3. Proposed fixes and recommendations

### Fix 1 (Minecraft feature patch, Selenium): `fixes/minecraft/0010-Tick-Players-On-Client-Ticks.patch`

Copy of `selenium-server/minecraft-patches/features/0010-Tick-Players-On-Client-Ticks.patch` (applied sources
commit `ee502d53` on `2455d284`; 19 insertions, 58 deletions; patches 0001-0009 unchanged). It rewrites the
player-tick logic of `0007-Legacy-Ticking-Order` and is meant to be fixed up into it. Not yet tested by the
project owner. An earlier, larger version exists in Selenium's `features-unapplied/`; this one supersedes it.

- The player ticks once per client tick: on the first movement packet of a client tick, or when the client
  tick ends (`ServerboundClientTickEndPacket`) without a movement packet having ticked it. The second case is
  what keeps modern clients ticking, since they do not send movement every tick.
- State is one boolean (`selenium$tickedThisClientTick`) and one counter
  (`selenium$serverTicksSinceClientTick`), with one helper called from both handlers.
- The per-server-tick fallback becomes a watchdog in the listener's own `tick()`: it ticks a player only after
  20 consecutive server ticks with no client tick, then every server tick until the client ticks again. The
  `MinecraftServer` player loop is removed and that file is back to its pre-0007 content.
- The "disconnected during player tick" flag is removed: a kick sets `handleConnectionDisconnectOnNextTick`,
  so the connection and its listener are not ticked again.

Measured (labels `sel-fix`, `sel-fix2`; Phases 2 and 3 in the results file): sanity gate identical; all eight
chase cells within the PandaSpigot-vs-PandaSpigot noise floor (largest gaps 0.005 velocity, 0.078 blocks on
the final version); nine regression checks pass (silent and idle clients, death and respawn for 1.8 and modern
bots, and a floating kick raised on a movement tick, a tick-end tick and a watchdog tick).

Things to weigh when reviewing:

- **Everything in the player tick now follows the client's tick count,** not the server clock: gravity on
  server-side motion, effect durations, hurt time, food, item use. That is the 1.8 behaviour.
- **A client that sends ticks faster than 20/s gets more player ticks** (faster eating, for example). This
  was already possible before the fix through movement packets; vanilla 26.x caps it at one per server tick.
- **Modern clients are affected too:** a modern client running below 20 ticks/s is ticked at its own rate
  until the watchdog threshold.
- **The 20-tick watchdog threshold is a chosen constant,** not derived from 1.8, where a silent player is
  never ticked. With the ViaBackwards patch a silent 1.8 client gets no ticks for about 1 s, then watchdog
  ticks.
- **A cancelled `PlayerKickEvent`** raised inside a player tick now lets the rest of the listener tick run
  (keepalive, throttlers). Reasoned from code only.
- The patch message references `/docs/logs/03.combo-lift.results.md` and
  `/docs/patches/0002-Player-Tick-Loggers.patch`; those files now live in this iteration (`logs/`, `patches/`).

### Fix 2 (other upstream, ViaBackwards): `fixes/viabackwards/0001-End-emulated-client-ticks-of-1.8-clients-with-their-.patch`

Copy of the patch maintained in the `ViaBackwards-Selenium` repository (patch + `build.sh` + scheduled
workflow that re-applies it on upstream and publishes a build). Based on upstream `3dc2886c`; also applies to
upstream `master` `eeed2246` (5.12.3). 3 files, +56/-1.

- For clients on 1.8 or older, `CLIENT_TICK_END` is sent right after each movement packet (after the steer
  packet while riding) and the timer no longer sends one. Clients 1.9 to 1.21.1 keep the timer unchanged,
  because they do not send a movement packet every tick.

Measured (labels `via-stock`, `via-patched`; Phase 4), difference from PandaSpigot in peak height, blocks:

| Cell | Stock ViaBackwards | Patched | PandaSpigot vs itself |
|---|---|---|---|
| idle, 3-tick stalls | -0.295 | -0.041 | +0.004 |
| idle, 6-tick stalls | -0.319 | +0.007 | -0.034 |
| forward, 3-tick stalls | -0.563 | +0.029 | -0.027 |
| forward, 6-tick stalls | -0.979 | +0.004 | -0.055 |

- Tick-end-driven player ticks for the victim: 10 to 27 per rep on stock, 0.03 to 0.13 patched (all at the
  reset teleport between reps).
- A 1.8 bot silent for 1.5 s: 28 extra player ticks on stock; none from tick-ends patched (10 watchdog ticks).
- The original chase cells stay within the noise floor on the patched build.
- Regression checks pass: teleports including into unloaded chunks (no kicks, no extra ticks; stock gives 6
  extra), block breaking (same times as stock), minecart and boat (one player tick per client tick), 1.12.2
  and 1.20.4 bots (about 20 ticks/s, unchanged), death, respawn, floating kicks; no invalid-move kicks.
- Not verified: the riding packet order is an emulation of vanilla 1.8 and the tick-end landing after the
  steer packet was confirmed by code reading only; Via's internal game-time estimate may lag by the length of
  a silence (inferred); the GitHub workflow has never run.

### Recommendations

1. Test Fix 1 and Fix 2 together with real 1.8 clients, ideally the same players and the same combo
   scenario as the original playtest, before merging either.
2. Decide the watchdog threshold of Fix 1 deliberately; 1.8 parity would be "never tick a silent player".
3. Close the sword gap: run a second PandaSpigot pass of the sword and `still/forward` cells and judge them
   against that noise floor, and build a cell where a blockhitting victim is hit in the air.
4. For future bot comparisons at 30 reps, judge against a PandaSpigot-vs-PandaSpigot control; the fixed
   thresholds in the plan fail PandaSpigot against itself.
5. Leave the per-client-tick position gate (`receivedPositionThisTick`) in place. It did not fire in any
   run, and with Fix 2 it cannot fire for 1.8 clients.

## Limits of this work

- No real 1.8 client was used. Mineflayer follows the 1.8 protocol but is not the vanilla client.
- The jitter was synthetic. I did not measure how late real players' packets arrive, so the size of the
  effect in the playtest is unknown; the direction is not.
- Airborne blockhitting by the victim is untested (see above).
- The extra player tick on a teleport confirmation was matched to 1.8 by reading its handler only.
- Selenium sends a few small non-knockback velocity packets when the victim lands (11 in 120 reps against 2
  on PandaSpigot). Their source is unknown; they were excluded from hit counts.
