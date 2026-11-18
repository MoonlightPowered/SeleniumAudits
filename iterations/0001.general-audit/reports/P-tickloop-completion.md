# Audit report P: tick loop completion items

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area P.
Context: `HANDOFF_NOTES.md`; previous report `docs/audit-report-tickloop-player-tick.md` (settled the cooldown clock).
`$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`SP` = `$R/net/minecraft/server/level/ServerPlayer.java`, `PL` = `$R/net/minecraft/world/entity/player/Player.java`, `LE` = `$R/net/minecraft/world/entity/LivingEntity.java`,
`E` = `$R/net/minecraft/world/entity/Entity.java`, `SCL` = `$R/net/minecraft/server/network/ServerConnectionListener.java`,
`EP` = `$P/EntityPlayer.java`, `EH` = `$P/EntityHuman.java`, `PLv` = `$P/EntityLiving.java`, `PE` = `$P/Entity.java`. Severity scale as in plan §1.

## 1. Summary

| ID | Item | Severity | One line |
|----|------|----------|----------|
| P1 | `handleConnectionDisconnectOnNextTick` skip missing in the hook | LOW (open, unchanged) | `selenium$tickPlayerConnections` still ticks connections that Paper's original loop skips after a kick (MC-307764). Not combat; fix is one line. |
| P2 | Patch 0010 message / T1 claim | LOW (docs) | The commit message still says the move-packet-bound player tick made the invulnerability "perceived as 18 rather than 20"; the tickloop report proved the cooldown clock is identical (option A). `audit-report-combat-core.md:300-302` repeats the symptom as "consistent". Both need the correction. |
| P3 | Option B (1.8-style packet batching) | INFO (not built) | Stays an experiment; only V1 can justify it. Nothing shipped. |
| P4 | Living-tick side effects moved before the world tick | INFO | Every `doTick` side effect now runs after the tick's packets and before the world tick, which is the phase 1.8's `l()` had; equal at one move packet per tick. The only residual differences are the 1.8 quirks the tickloop report refuses to import (0 or 2 living ticks per server tick). |
| P5 | Tracker (part 1) | INFO | Reported in area L (L1). |

## 2. Detailed rows

### P1 — Missing `continue` in the connection hook (LOW, still open)

Paper's loop (`SCL:258-266`):

```java
if (connection.isConnected()) {
    // Paper start - Force kill connection ticking
    // also call this multiple times, doesnt matter
    // See MC-307764
    if (connection.handleConnectionDisconnectOnNextTick) {
        continue;
    }
    // Paper end - Force kill connection ticking
    try {
        connection.tick();
```

Selenium's hook (`SCL:294-321`, patch 0010):

```java
if (connection.isConnected()) {
    try {
        connection.selenium$tickPlayerConnections();
```

No `continue`; `Connection#selenium$tickPlayerConnections` (`$R/net/minecraft/network/Connection.java:649-676`) then runs
`ServerGamePacketListenerImpl#tick` (keep-alive, `doTick`, idle check) for a connection that `disconnect0` already set read-only, until the
channel closes. Unchanged since the tickloop report (H1). Not reachable by a playing client; LOW. Fix: add the same four lines before the
`try` in `selenium$tickPlayerConnections` and rebuild patch 0010.

### P2 — Commit message and T1 wording (LOW, docs)

`work/selenium/selenium-server/minecraft-patches/features/0010-Legacy-Tickloop-Ticking-Order.patch:8-25` still states:

> 2. The player entity used to tick as part of a packet scheduled task at the start of the tick, which has caused the attack frequency to
> be 1 tick longer (divided by 2 in LivingEntity). See: BukkitOldCombatMechanics/issues/19
> […] which would schedule the ticking task to happen early on the tickloop and the invulnerability duration to be perceived as 18 rather
> than the intended 20.

and `docs/audit-report-combat-core.md:300-302` (T1): "The 10-tick hit cadence and the '18 vs 20' symptom described in the patch message
are consistent with this reading". The tickloop report (§3, §6 option A) established that the cooldown is decremented in the world tick on
both servers (`EP:228-230` / `SP:737-738`), that part 2 does not change hit cadence, and that the BOCM numbers are folklore (context §4).
Replace both passages with the option-A wording: part 2 restores the 1.8 *order* (living tick before the world tick) for `hurtTime`,
pushing, item use and the health/food/XP sync packets; it does not change the damage cooldown. Keep the BOCM link only as the origin of
the "18" folklore. No code change.

### P3 — Option B (INFO)

Not built, not shipped; `MinecraftServer#pollTask` (`$R/net/minecraft/server/MinecraftServer.java:1496-1497`) still executes packets while
waiting for the next tick, as Paper does. The tickloop report predicts no cadence change from batching; only V1 (hit-cadence harness, plan
A3) can confirm. Record V1 for both modes if the experiment is ever built; nothing to audit here.

### P4 — Side effects of the living tick now before the world tick

Selenium: `runAllTasksAtTickStart` drains the packets, then `selenium$tickPlayerConnections` → `ServerGamePacketListenerImpl#tick`
(`:368-388`) → `tickPlayer` → `SP:812` `doTick` → `PL:244` `tick` → `LE` `tick` → `E:868` `tick` → `baseTick`s; then `tickServer` →
world tick → `SP:727` `tick` (`Entity#commonTick`: `invulnerableTime--`, `tickCount++`, damage cooldown `:737-738`). 1.8: jobs drain the
packets; each `PacketPlayInFlying` runs `PC:405` `l()` → `EP:330` `super.t_()` → `EH:t_` → `PLv:t_` → `PE:t_` → `K()`; then the world
tick runs `EP:203` `t_()` (`--invulnerableTicks`, `--noDamageTicks`, container sync). Row per side effect (Selenium line → 1.8 line):

| Side effect | Selenium (tick start, `doTick` chain) | 1.8 (per move packet, `l()` chain) | verdict |
|---|---|---|---|
| health / food / saturation packet | `SP:843-851` | `EP:345-350` | INFO: before the world tick on both; 1.8 flushed it at once (auto-flush on in the jobs phase), Selenium sends it before `suspendFlushing` (`MinecraftServer.java:1757`) so it also leaves at once |
| XP packet, scoreboard criteria, map items | `SP:829-834, 852-868` | `EP:333-343, 351-367` | INFO |
| container validity, `foodData.tick` | `SP:816-819, 821` | `EH:172-175`, `EH:224` | INFO (hunger area I) |
| sleep counters, spectator no-clip | `PL:245-277` | `EH:124-128, 153-168` | INFO |
| `updateIsUnderwater`, position clamp | `PL:279-285` | n/a / `PE` | INFO |
| `attackStrengthTicker++`, `itemSwapTicker++`, `lastItemInMainHand` check | `PL:286-298` | n/a | INFO (no-ops under patch 0007; `resetAttackStrengthTicker` is constant) |
| `turtleHelmetTick`, `cooldowns.tick()` | `PL:300-304` | n/a | INFO (no item cooldowns in 1.8; the pearl cooldown is removed by the server-only default, area G1) |
| `updatePlayerPose` | `PL:305` | n/a (fixed size) | see report K K1 |
| `updatingUsingItem` | `LE:3461` | `EH:134-147` | INFO (report M M2/M3) |
| arrows-in-body / stingers timers | `LE:3466-3481` | `PLv:1477-1486` | INFO |
| `detectEquipmentUpdates` (equipment packets + attribute modifiers) | `LE:3488` | `PLv:1490-1503` | INFO (report M M3) |
| combat tracker recheck (every 20) | `LE:3489-3491` | `PLv:1505-1507` | INFO |
| `aiStep`: thresholds, jump (never), travel (skipped, per packet instead), `pushEntities` | `LE:3752-3883` | `PLv:1607-1690` `m()` | INFO (report A A8, K4) |
| body / head rotation bookkeeping | `LE` after `aiStep` | `PLv:1512-1560` | INFO (cosmetic; tracker L6) |
| swing progress | `LE:441` `swingState.tick()` | `PLv:262` `bi()` | INFO |
| fire ticks, lava, fluid state, `updateSwimming` | `E:901-…` `baseTick` (`:924`, `:1057-1093`) | `PE:338-372` in `K()` | INFO (report J J3; swimming → K1.1) |
| suffocation, world border | `LE:456-465` | `PLv:178-186` | INFO |
| air / drowning | `LE:467-486` | `PLv:195-220` | INFO (report J J5) |
| `hurtTime--` | `LE:501-503` | `PLv:234-235` | INFO |
| `damageCooldownTime--` (non-players) | `LE:505-507` | `PLv:236-237` | INFO (players: world tick on both, established) |
| `tickDeath` | `LE:508-510` | `PLv:240-241` | INFO |
| `lastHurtByPlayerMemoryTime--` | `LE:513-516` | `PLv:244-248` | INFO |
| effect ticks (`tickEffects`) | `LE:532` | `PLv:537` `bj()` | INFO (report H H7) |
| `invulnerableTime--`, `tickCount++`, old pos/rot | `E:commonTick` from the **world** tick (`SP:727`) | `EP:203-230` `t_()` from the world tick | INFO (same phase) |

Residual differences, all consequences of 1.8 binding `l()` to the packet (tickloop report §6 option C, deliberately not imported):

1. **Zero move packets in a server tick** (teleport acknowledgement pending, `checkMovement = false`; or a lag gap): 1.8 skipped the whole
   living tick (no `hurtTime--`, no effect tick, no food tick, no fire tick, no air change, no item-use countdown); Selenium runs `doTick`
   regardless. For a pearl or a plugin teleport this is the 1–2 ticks until the client acknowledges; effects and fire therefore advance 1–2
   ticks earlier on Selenium. Not perceptible; the damage cooldown is unaffected (world tick on both).
2. **Two move packets in a server tick** (client catch-up after jitter): 1.8 ran the living tick twice (double effect/food/fire tick);
   Selenium's second position packet in a tick is handled per inventory §0 (kick + ViaBackwards tick end) and `doTick` runs once.
3. Flushing: 1.8 sent the sync packets immediately; Selenium sends them before the `suspendFlushing` window, so they also go out at once.

INFO for every row; no fix.

### P5 — Tracker (part 1)

Report L, L1: tracker after block entities, same phase as 1.8's `updatePlayers()` after `tickEntities()`; flush points compared there.

## 3. Needs in-game measurement

| Row | Scenario |
|---|---|
| P3 | V1 with and without the batching build, only if the experiment is built |
| P4 (1) | V15 / V19 already log teleports; add `hurtTime`, fire and effect timelines around a pearl teleport to confirm the ≤ 2-tick shift |

## 4. Facts relied on

`$R`: `SCL:240-287, 294-321`; `Connection.java:649-676`; `MinecraftServer.java:1155-1207, 1496-1497, 1757, 1830, 1848` (tickloop report
anchors); `SP:725-738, 812-870`; `PL:244-306`; `LE:440-532, 3440-3500, 3752-3883`; `E:868, 901-924, 1057-1093`;
`ServerGamePacketListenerImpl.java:368-400`. `$P`: `EP:203-230, 330-370`; `EH:124-175, 224`; `PLv:172-262, 537, 1475-1560, 1607-1690`;
`PE:338-372`; `PC:405` (context §4). Patch file `features/0010-Legacy-Tickloop-Ticking-Order.patch:1-40`; `docs/audit-report-combat-core.md:292-306`;
`docs/audit-report-tickloop-player-tick.md` §2–§7.

## 5. Out of scope / handed to other areas

- Tracker phase and flush points: L1. Pushing phase: A8 / K4. Item-use and equipment timing: M2 / M3. Pose update: K1.
- The content of each side effect (hunger values, fire rules, effect rules) belongs to areas I, J, H; P only checks the phase.
