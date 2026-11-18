# Audit report L: entity tracking and visibility (server side)

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area L.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`SE` = `$R/net/minecraft/server/level/ServerEntity.java`, `CM` = `$R/net/minecraft/server/level/ChunkMap.java`, `LE` = `$R/net/minecraft/world/entity/LivingEntity.java`,
`ET` = `$P/EntityTracker.java`, `ETE` = `$P/EntityTrackerEntry.java`, `PLv` = `$P/EntityLiving.java`. Severity scale as in plan §1.
`work/selenium/docs/UNIMPLEMENTED_FEATURES.md` item 4 (interpolation intervals) is not re-raised; L3 and L6 only record the constants.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| L4.1 | Player tracking range 128 vs 48 | LOW (config, report O O4) | A 1.8 player on Selenium sees other players up to 128 blocks away (view distance permitting); on 1.8 Spigot defaults they vanish beyond 48. Not a mechanic, but visible (sniping, scouting). Decision belongs to O4. |
| L2.1 | Victim motion broadcast to other viewers on `needsSync` | INFO (bandwidth only) | Modern sends `SetEntityMotion` of a knocked/pushed player to *other* viewers; 1.8 never sent player motion to others (`u=false`). 1.8 clients do not use it for other players. |
| L1, L2, L3, L5, L6, L7 | tracker phase, update interval and forced updates, movement thresholds, hurt/death/swing broadcasts, head rotation, removal | INFO | Verified identical in phase, audience and gating; constants of L3/L6 differ by decision. |

No HIGH or MEDIUM finding in this area.

## 2. Detailed rows

### L1 — Tracker tick position (INFO, confirms T2 with both call sites)

| | 1.8 | Selenium |
|---|---|---|
| call site | `$P/MinecraftServer.java:898-944` world loop: `doTick()` → `tickEntities()` (entities, then tile entities inside `World#tickEntities`) → `getTracker().updatePlayers()` with automatic flushing disabled for the duration (PandaSpigot `0012`, `references/pandaspigot/patches/server/0012-…:15-30`) | `$R/net/minecraft/server/level/ServerLevel.java:927-931` (patch 0010 part 1): `tickBlockEntities()` → `chunkMap.tick()` ("selenium:tracker"); removed from `ServerChunkCache.java:511` where Paper ran it before entity ticking |
| flush | re-enabled per world after the tracker (`0012`), then `aq().c()` (connections) and `v.tick()` (players) at `:964-968` | `MinecraftServer.java:1757` `suspendFlushing()` before the world tick, `:1830` `playerList.tick()`, `:1848` `resumeFlushing()` at tick end |
| what the tracker does per entity | `ETE:71-270` `track()` | `CM:1095-1116` `newTrackerTick` → `moonrise$tick` (viewer set) → `SE:112-266` `sendChanges()` |

Both send the victim's post-knockback position in the same tick the hit was processed (the hit runs at tick start, the entity tick moves
it, the tracker runs after). INFO.

### L2 — Player update interval and velocity

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| registration | `ET:26-27` `addEntity(entity, 512, 2)` → `:92-94` `u = false` (no periodic velocity) | `$R/net/minecraft/world/entity/EntityTypes.java:1200` `clientTrackingRange(32).updateInterval(2).dontTrackDeltas()` (`EntityType.java:719-722` sets `trackDeltas = false`) | INFO |
| forced update | `ETE:111` `m % c == 0 ‖ tracker.ai ‖ datawatcher dirty`; `ai` set by `g()` (push, `$P/Entity.java:1158-1163`) and by the knockback `a()` (report D D1) | `SE:157` `forceStateResync ‖ needsSync ‖ updateInterval.test(tickCount) ‖ entityData dirty`; `needsSync` set by `push` (`E:2521`) and `selenium$knockback` (report D D1) | INFO |
| velocity to self (hurt) | `ETE:246-268` every tick: `velocityChanged` (`Entity#ac()` via `damageEntity:789`, resistance roll included) → `PlayerVelocityEvent` → `broadcastIncludingSelf(PacketPlayOutEntityVelocity)` | `SE:243-264` every tick: `syncVelocity` (`markHurt`, `LE:1545-1547`) → `PlayerVelocityEvent` → `sendToTrackingPlayersAndSelf(ClientboundSetEntityMotionPacket)` | INFO (report D row at `D-knockback.md:120` already compares the two, including the melee case where `Player#attack` sends inline and clears `syncVelocity`) |
| periodic velocity to others | `ETE:166-177` only when `u` (never for players) | `SE:193-210`: when `needsSync ‖ trackDelta ‖ fallFlying` and the motion differs from the last sent by > 1e-7 → `sendToTrackingPlayers(SetEntityMotion)` (viewers, not self) | **L2.1 INFO** |

**L2.1.** Because `needsSync` is true on the tick a player is pushed or knocked back, Selenium broadcasts that player's server-side motion to
the *other* viewers once per such event; 1.8 never sent other players' motion. A 1.8 client applies received velocity to the remote
player's `motionX/Y/Z`, but `EntityOtherPlayerMP` positions remote players purely from the position/teleport packets and only uses motion
for limb animation, so the extra packet has no visible effect; cost is one 12-byte packet per viewer per knockback/push tick. If bandwidth
matters, gate the `needsSync` branch at `SE:193` on `trackDelta` for `ServerPlayer` entities under the legacy profile; otherwise leave it.

### L3 — Movement thresholds and interpolation (INFO, UNIMPLEMENTED 4)

| Item | 1.8 (`ETE`) | Selenium (`SE`) |
|---|---|---|
| position unit | 1/32 block (`:117-119`) | 1/4096 (`VecDeltaCodec`, `:68`) |
| relative move threshold | any axis ≥ 4 units = 1/8 block, or every 60 ticks (`:126`) | squared distance ≥ 7.63e-6 (≈ 1/362 block), or every 60 ticks (`:181-187`) |
| rotation threshold | ≥ 4/256 (5.6°) (`:127`) | ≥ 1/256 (1.4°) (`:160`) |
| teleport instead of relative | delta outside [−128, 128) units (4 blocks) or `v > 400` ticks (`:143`, `:155`) | delta not encodable (±8 blocks) or `teleportDelay > 400`, `onGround` change, precise-position entities (`:271-281`) |
| fresh viewer | first update absolute (PaperSpigot `:181-199`) | `forceStateResync` on pairing (`:157`, Paper "fix desync when a player is added to the tracker") |

Smaller intervals and finer units than 1.8 by decision (`UNIMPLEMENTED_FEATURES.md` 4). V16 remains a check that displayed-position lag is
not larger than 1.8's; nothing here can make it larger (every 1.8 trigger also triggers on Selenium, at the same or finer granularity).

### L4 — Tracking range

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| per-type vanilla range | players 512 (`ET:27`), hooks 64 (`:39`), arrows 64 (`:41`), snowballs/pearls/eggs/potions/xp bottles 64 (`:46-57`), items 64 (`:61`) | players 32 chunks (512), arrows/spectral arrows/hooks/snowballs/pearls/eggs/potions/xp bottles 4 chunks (64), items 6 chunks (96) (`EntityTypes.java:191, 377, 412, 448, 593, 843, 940, 956, 1200, 1212`) | INFO (overridden below) |
| Spigot override | `$P/../org/spigotmc/TrackingRange.java:22-60`: players → `playerTrackingRange` **48**, monsters/animals 48, item/frame/painting/orb → misc **32**, everything else (projectiles, hooks) → other **64** (`SpigotWorldConfig.java:156-160`); `0129` lets −1 mean vanilla, default off | `work/selenium/paper-server/src/main/java/org/spigotmc/TrackingRange.java:23-57`: players → **128**, monsters/animals 96, items/frames/paintings/orbs → misc **96**, displays 128, everything else (projectiles, hooks, activation type MISC falls through) → other **64** (`SpigotWorldConfig.java:259-264`) | **L4.1 LOW** |
| cap by view distance | `ET:22` `e = PlayerList#d()` = furthest viewable block (`viewDistance × 16 − 16`); `addEntity` clamps to it (`:99-101`) | `CM:1417` `min(effectiveRange, playerViewDistance × 16)`; `trackingRangeY` disabled by default | INFO |
| vanish / `canSee` | CraftBukkit `canSee` in `ETE#updatePlayer` | `CM:1432-1434` | INFO |

**L4.1.** Projectiles and hooks track at 64 blocks on both; item entities 32 vs 96 (not combat). Players: 48 vs 128. With the default view
distance (10 chunks = 160 blocks) a 1.8 player on Selenium sees enemies up to 128 blocks away; on a default 1.8 Spigot server they appear
at 48 blocks (an arrow shot at a player at 60 blocks still flies and hits on both, but the shooter cannot see the target on 1.8). This is
a config default, already tabled as O4 in report O ("L4 decides"): recommendation **set `entity-tracking-range.players` to 48 in
Selenium's shipped `spigot.yml` defaults only if the owner wants the 1.8 visibility horizon**; the 1.8 PvP forks surveyed in
`docs/reference-config-gap-report.md` commonly raise it, and larger ranges have no mechanical effect. LOW, decision item, no profile value.

### L5 — Hurt, death, swing and crit broadcasts (INFO)

| Event | 1.8 | Selenium | audience / phase |
|---|---|---|---|
| hurt | `PLv:791` `broadcastEntityEffect(this, 2)` → `$P/WorldServer.java:1216-1218` → `ET:222-228` `broadcastIncludingSelf(PacketPlayOutEntityStatus)`, only on a full hit (`flag`) | `LE:1536-1542` `broadcastDamageEvent` → `ServerLevel.java:1951-1953` `sendToTrackingPlayersAndSelf(ClientboundDamageEventPacket)`, only when `tookFullDamage`; shield-blocked hits call `BlocksAttacks#onBlocked` instead (shield path only, report C) | identical: viewers + self, immediately at packet time |
| hurt direction packet | n/a (status 2 only) | `LE:1614-1616` `indicateDamage` → `ServerPlayer.java:2890-2893` `ClientboundHurtAnimationPacket` to **self only**, on full non-blocked hits that reach the knockback step | self only; ViaBackwards translates it for a 1.8 client (client side, not audited: see §5) |
| velocity | see L2 | see L2 | tracker phase, viewers + self |
| hurt sound | `PLv:817-826` `makeSound(bo())` → world broadcast in range | `LE:1562` `playHurtSound` → `ServerLevel#playSound` | identical (B10) |
| death | `PLv:892` `broadcastEntityEffect(3)` in `die()` | `LE:1908` `broadcastEntityEvent(EntityEvent.DEATH)` in `die()` | identical |
| swing | `PLv:1185-1191` `bs()`: gated on the current swing (`!aw ‖ ax >= bu()/2 ‖ ax < 0`), `ET#a(entity, PacketPlayOutAnimation 0)` → `broadcast` (viewers, not self) | `LE:2707-2721` `swing`: gated by `swingState.startIfAble`, `ClientboundSwingAnimationPacket` to viewers, plus self only when the server did not predict it (`handleInteract` passes `success.swingSource() != PREDICTED`, `ServerGamePacketListenerImpl.java:3027-3030`; `handlePunch` per report A A9) | identical for viewers, immediate |
| crit / magic crit | `$P/EntityPlayer.java:992-996` `PacketPlayOutAnimation(entity, 4/5)` via `sendPacketToEntity` (viewers + self) | `ServerPlayer.java:2386-2391` `sendToTrackingPlayersAndSelf(ClientboundAnimatePacket CRITICAL_HIT / MAGIC_CRITICAL_HIT)` | identical |
| `hurtTime` 10, `lastHurtByPlayer` 100 | `PLv:754`, `:775/781` | `LE:1530-1531`, `:685` | identical (C10) |

Nothing is sent from the tracker phase that 1.8 sent immediately or vice versa; audiences match. INFO.

### L6 — Head rotation (INFO)

1.8 `ETE:236-240`: `PacketPlayOutEntityHeadRotation` when the head yaw changed by ≥ 4/256; on first sight the CraftBukkit "nonsensical
head yaw" fix sends it to the new viewer only (PandaSpigot `0039`, `ETE:415`). Selenium `SE:231-236`: threshold ≥ 1/256, viewers only;
pairing (`SE:349-375`) relies on the add-entity packet's head yaw and sends no extra rotation packet. Finer threshold by the same decision
as L3. Body yaw is carried by the move packets on both sides (L3). INFO.

### L7 — Removal and visibility (INFO)

1.8: dead entities are removed inside `World#tickEntities` → `WorldServer#b(Entity)` (`$P/WorldServer.java:1185`) → `ET:148` `untrackEntity`
→ `PacketPlayOutEntityDestroy` to all viewers immediately. Selenium: `discard()` → `CM:1039` `broadcastRemoved` (`:1392`) →
`ClientboundRemoveEntitiesPacket` immediately. Both happen inside the world tick of the tick the entity dies (arrow pickup, hook retrieve,
pearl landing, item pickup). Hidden players (`canSee`) are excluded from the viewer set on both; invisibility is metadata the client
honours. INFO.

## 3. Needs in-game measurement

| Row | Scenario |
|---|---|
| L1, L3 | V16 (tracker lag; expect ≤ 1.8's) |
| L2.1 | V16 packet capture on the observer bot: count `SetEntityMotion` for the victim; confirm the observer's displayed position is unaffected |
| L4.1 | none (config); V16 can note the distance at which the observer first receives the spawn packet (48 vs 128) |

## 4. Facts relied on

`$R`: `SE:61-105, 112-281, 349-375`; `CM:990-1005, 1039, 1095-1116, 1392, 1405-1435, 1462-1500`; `ServerLevel.java:927-931, 1946-1953`;
`ServerChunkCache.java` diff vs `base` (line 511); `MinecraftServer.java:1757, 1830, 1848`; `EntityTypes.java:191, 377, 412, 448, 593, 843,
940, 956, 1200, 1212`; `EntityType.java:78-117, 550-551, 585-586, 719-722`; `LE:685, 1530-1562, 1598-1616, 1908, 2703-2721`;
`ServerPlayer.java:2386-2391, 2890-2893`; `E:2505-2525`; `ServerGamePacketListenerImpl.java:3027-3030`. Paper: `TrackingRange.java:23-57`,
`SpigotWorldConfig.java:259-269`. `$P`: `ET:22-66, 92-101, 148-154, 213-228`; `ETE:20-70, 71-270, 415`; `$P/MinecraftServer.java:898-968`
(context §4 anchors); `$P/WorldServer.java:1185, 1216-1218`; `PLv:754, 775-781, 785-830, 892, 1185-1191`; `$P/EntityPlayer.java:992-996`;
`$P/Entity.java:1158-1168`; `$P/../org/spigotmc/TrackingRange.java:22-60`, `SpigotWorldConfig.java:156-160`; `$P/PlayerList.java:278-280`;
PandaSpigot patches `0012`, `0039`, `0129` headers. Reports: D (D1, row at line 120), C (C10), B (B10), A (A9), O (O4), tickloop (T2),
inventory §4.

## 5. Out of scope / handed to other areas

- **Via (not audited, flagged for the owner):** ViaBackwards maps `ClientboundHurtAnimationPacket` (1.19.4+) for older clients; a 1.8 client
  may therefore receive the hurt status twice per full hit (from the damage event and from the hurt-animation packet). Harmless on 1.8
  (status 2 just restarts the 10-tick hurt animation) but worth a look in `references/viabackwards` if players report a "double flash".
- L4.1 is a configuration decision: report O (O4) owns the default; L only states the 48/128 effect.
- Knockback velocity semantics (resistance roll before `velocityChanged`, inline melee packet) are report D's; L only confirms phase and audience.
