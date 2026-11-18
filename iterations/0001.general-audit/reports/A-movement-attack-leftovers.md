# Audit report A: movement and attack handling, leftovers from the first audit

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f` (14 feature commits, see `iterations/0001.general-audit/reports/00-inventory.md` §0).
Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area A. Context: `HANDOFF_NOTES.md` (§4 facts are cited, not re-derived).
`$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`SGPLI` = `$R/net/minecraft/server/network/ServerGamePacketListenerImpl.java`, `PC` = `$P/PlayerConnection.java`.
Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| A1 | Crouching eye height | **MEDIUM** | Confirmed regression: `Avatar.POSES` CROUCHING eye height is 1.27; 1.8 used 1.54. Arrows, pearls, potions and hooks thrown while sneaking spawn 0.27 lower on the server. |
| A6.1 | Teleports / set-backs zero the velocity | **MEDIUM** | Every `internalTeleport` call site builds the destination with `Vec3.ZERO` and no `DELTA` flags: server `deltaMovement` is zeroed and ViaBackwards sends `SET_ENTITY_MOTION(0,0,0)` to the 1.8 client. 1.8 `setLocation` kept the server motion and `PacketPlayOutPosition` carried none. Affects cancelled `PlayerMoveEvent`, moved-wrongly set-backs and plugin teleports (pearls: area G). |
| A7.1 | Water physics (server replay) | **MEDIUM** | Water gravity 0.005 (none while sprinting) and sprint drag 0.9 vs 1.8 0.02 / 0.8. Changes the victim's `deltaMovement` that legacy knockback halves: vertical knockback of a player standing in still water is 0.35 on 1.8 and about 0.39 on Selenium. |
| A7.7 | Negligible-movement threshold for players | LOW | `LivingEntity#aiStep` zeroes player X/Z only below 0.003 (norm), 1.8 zeroed each axis below 0.005; the profile value is bypassed for players. |
| A6.2 | Move-event cancel skips vs runs the living tick | LOW | 1.8 returned before `l()`; Selenium already simulated `travel` for the cancelled packet. Only visible together with A6.1. |
| A7.3 | Shallow-lava vertical drag | LOW | 0.8 vs 1.8 0.5 when lava depth ≤ 0.4; deep lava identical. |
| A8 | Push phase | LOW | `pushEntities` runs once per tick in `doTick` after the packets, 1.8 ran it per packet right after travel; same cycle, one-phase shift of entity-push velocity relative to a hit. Measure with V13. |
| A10 | Interaction limiters | INFO | Neither limiter drops anything at 20 cps; 1.8's window is only stricter above 30 right-clicks per second. |
| A4 | Player command packets | INFO | Sprint/sneak/riding commands and every server-side sprint/sneak reset are equivalent; Via remaps the ids correctly. |
| A5 | Vehicles | INFO (out of scope note) | ViaRewind creates no serverbound `MOVE_VEHICLE`; a 1.8 client cannot steer a vehicle on Selenium at all. Crit/knockback rules while riding match. |
| A9 | Swing packet | INFO | Nothing in `handlePunch` can cancel or delay the following attack. |
| A2, A3 | Unmeasured fixes, cadence harness | open | Still need the bot harness (plan §4). Spawn invulnerability now lives in patch 0003. |

## 2. Detailed rows

### A1 — Crouching eye height (regressed)

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/EntityHuman.java:1701-1712` `getHeadHeight()`: 1.62, sleeping 0.2, sneaking −0.08 → **1.54** | `$R/net/minecraft/world/entity/Avatar.java:21-22` STANDING `.withEyeHeight(1.62F)`; `:30-33` CROUCHING `EntityDimensions.scalable(0.6F, 1.5F).withEyeHeight(1.27F)`; `:66-67` `getDefaultDimensions` returns `POSES` | **MEDIUM** |

```java
// Avatar.java:30-33 (Selenium = unmodified Paper)
.put(Pose.CROUCHING, EntityDimensions.scalable(0.6F, 1.5F).withEyeHeight(1.27F) ...
```
```java
// EntityHuman.java:1701-1712 (1.8)
float f = 1.62F; if (this.isSleeping()) f = 0.2F; if (this.isSneaking()) f -= 0.08F; return f;
```

The pose trigger is equivalent (`Player.java:390` `isShiftKeyDown() && !abilities.flying → CROUCHING`, 1.8 `isSneaking()`), so the
difference is exactly 1.54 vs 1.27 whenever a 1.8 client sneaks. Server-side uses of the eye position that a 1.8 player can observe:

- Projectile spawn height: `AbstractArrow.java:142` (`mob.getEyeY()`), `ThrowableItemProjectile.java:35` (`getEyeY() − 0.1`), `FishingHook.java:116,136`.
  A sneaking archer's arrow starts 0.27 lower → different drop and hit point (bows: MEDIUM by the plan's definition).
- `hasLineOfSight` origin `LivingEntity.java:4114` (mob targeting; the attack path no longer uses it, GH-244).
- Reach: `Player.java:2242/2252` measure from the eye position, but with the 3.0 leniency plus the feet-based 36-blocks check (context §4) a
  0.27 shift cannot change a legal hit's acceptance.
- Block-interaction raycasts (SGPLI 2287) and `isEyeInFluid`: not combat.

**Fix (patch; no data component or config can express an eye height).** Override `getDefaultDimensions(Pose)` in `Player` so that CROUCHING
returns a cached `POSES.get(CROUCHING).withEyeHeight(1.54F)` when the player's profile asks for it; add profile value `crouchingEyeHeight`
(legacy 1.54, modern 1.27) or a boolean `usesLegacyCrouchingEyeHeight`. Keep the 1.5-block box (UNIMPLEMENTED item 1). Mannequins (`Avatar`
subclasses) stay untouched.

### A2 — Unmeasured fixes

Still open: fall damage 5/10/23 (M1), blocking vs bypass sources (B2), 3 s respawn protection (S5), no arm swing on block start (B5), no
set-backs after arrow/rod/explosion velocity (M1). Scenarios V6, V7, V11, V15, V19. Note for S5: the implementation moved into patch 0003
(`ServerPlayer.java:1831-1841`): invulnerable while `selenium$invulnerableTickTime < spawnInvulnerabilityTicks` unless the source is
`BYPASSES_INVULNERABILITY`, or is fall damage with PvP enabled — the 1.8 `EntityPlayer#damageEntity` rule. Not re-audited here.

### A3 — Hit-cadence harness

Not built. Nothing new; plan §4 V1.

### A4 — Player command packets

| Row | 1.8 (file:line) | Selenium (file:line) | verdict |
|---|---|---|---|
| A4.1 START/STOP_SPRINTING | `PC:1285-1292` `PlayerToggleSprintEvent`, `:1306-1312` `setSprinting(true/false)` | `SGPLI:2792-2811` same event, `setSprinting`; extra guards `hasClientLoaded()` (ViaBackwards sends `PLAYER_LOADED` at once, context §4) and `isRemoved()` (1.8: `dead`) | INFO |
| A4.2 sprint speed modifier | `$P/EntityLiving.java:1239-1251` add/remove modifier `b` on MOVEMENT_SPEED (value not re-quoted in this pass: vanilla 0.3, operation 2) | `LivingEntity.java:2982-2988`, `SPEED_MODIFIER_SPRINTING` 0.3 `ADD_MULTIPLIED_TOTAL` (`:170-172`) | INFO (verifier: quote `EntityLiving.b`) |
| A4.3 Sneak | `PC:1276-1283` `PlayerToggleSneakEvent`, `:1298-1303` `setSneaking` | `SGPLI:504-531` `handlePlayerInput`: event only on change, `setShiftKeyDown` if not cancelled and client loaded. 26.3 has no shift-key player command (`ServerboundPlayerCommandPacket.java:61-69` enum starts at `STOP_SLEEPING`) | INFO (see Via note) |
| A4.4 Sneak from interact | n/a (1.8 `PacketPlayInUseEntity` carries no sneak flag) | `SGPLI:2972` `setShiftKeyDown(packet.usingSecondaryAction())` — Via fills the flag from its tracked state | INFO |
| A4.5 Riding jump / open inventory | `PC:1313-1321` cases 6/7 → `EntityHorse.v(data)` / `g(player)` | `SGPLI:2818-2835` `START/STOP_RIDING_JUMP`, `OPEN_INVENTORY`; ViaRewind maps 1.8 action 6 → 7 (`references/viarewind/.../PlayerPacketRewriter1_9.java:457-458`) | INFO (not combat) |
| A4.6 STOP_SLEEPING | `PC:1314` `a(false,true,true)` | `SGPLI:2812-2817` `stopSleepInBed` + `awaitingPositionFromClient = position()` | INFO |
| A4.7 START_FALL_FLYING | n/a | `SGPLI:2836-2840`; ViaRewind synthesises it when a 1.8 client sneaks mid-air with an elytra (`PlayerPacketRewriter1_9.java:459-464`) | INFO (N5) |
| A4.8 every `setSprinting(false)` | `$P/EntityHuman.java:1012-1023` inside `if (flag2) { if (i > 0) {…} }` (hit registered, enchant+sprint > 0); `PC:1311`; `EntityOcelot` only otherwise (grep) | `Player.java:1241-1248` inside `selenium$causeExtraKnockback` (`:1239` guard `knockbackH > 0 ‖ knockbackV > 0`, called from the registered-hit branch `:1069-1078` with `KnockbackHelper.extra(enchant, sprint)`), gated by `resetsSprint` (legacy true); `:1263` is dead code (`if (false)`); `SGPLI:2810`. No other caller in `Player`, `ServerPlayer`, `LivingEntity`, `Entity`, `PlayerList` (grep `setSprinting(`, `setSharedFlag(FLAG_SPRINTING`) | INFO |
| A4.9 every `setSneaking(false)` | `$P/EntityHuman.java:346-349` (`ak()`: dismount while sneaking), `$P/PlayerList.java:623` (respawn) | `Player.java:467-473` (`rideTick` dismount), `$R/net/minecraft/server/players/PlayerList.java:632` (respawn) | INFO |
| A4.10 jump from input | 1.8 `aY` is never set for `EntityPlayer`; jumps come only from `PC:427-429` (`onGround && !packet.f() && d12 > 0 → bF()`) | `ServerPlayer` never calls `setJumping` (only `LivingEntity.java:3823` cancel path and `:4083` setter); `lastClientInput` (`ServerPlayer.java:281, 3001-3007`) only feeds `travelRidden`. Jump only from `SGPLI:1633-1641`. ViaBackwards' synthesised jump flag (`PlayerStorage.java:61`) therefore cannot trigger a second `jumpFromGround` in `aiStep` | INFO |

**Via note (not audited for parity, only for what reaches the server).** A 1.8 sneak toggle travels: `ENTITY_ACTION` → ViaRewind
`PLAYER_COMMAND` (passes actions 0/1/3/4, `PlayerPacketRewriter1_9.java:447-466`) → ViaBackwards 1.21.2 stores sneaking/sprinting
(`EntityPacketRewriter1_21_2.java:319-333`) and emits a synthesised `PLAYER_INPUT` with the shift bit on the client's next movement packet
(`PlayerStorage.java:55-70`, `endPreviousTick` `:658-662`) → ViaBackwards 1.21.6 cancels action ids < 2 and subtracts 2 from the rest
(`v1_21_6to1_21_5/rewriter/EntityPacketRewriter1_21_6.java:72-82`), so `START_SPRINTING` (1.8 id 3) arrives as id 1 = `START_SPRINTING` in
the 26.3 enum. The 1.8 client sends the entity action before its flying packet of the same client tick, so the server applies the sneak state
before it processes that position in both servers.

### A5 — Vehicle movement

| Row | 1.8 | Selenium | verdict |
|---|---|---|---|
| A5.1 position source while riding | `PC:318-345`: client XYZ ignored, `vehicle.al()` positions the rider, `l()` runs, `setLocation(rider pos)`; resync if the client drifted > 2 blocks (`d3 > 4`) | `SGPLI:1539-1543`: position ignored, only rotation applied; vehicle moves only through `handleMoveVehicle` (`:552-720`) | INFO, but see note |
| A5.2 moved-too-quickly for vehicles | none | `:600-640` speed check, `:666-672` moved-wrongly, collision set-back | unreachable for a 1.8 client (note) |
| A5.3 crit while riding | `$P/EntityHuman.java:985` `this.vehicle == null` | `Player.java:1131` `!this.isPassenger()` | INFO |
| A5.4 knockback on a rider | `$P/EntityLiving.java:897-917` no vehicle check, sets the rider's motion; `al()` overrides the position next packet | `LivingEntity.java:2094-2135` no passenger check; `positionRider` overrides; velocity packet sent in both (context §4) | INFO |
| A5.5 reach from the rider | feet distance from the rider's (vehicle-set) position | eye/feet from `positionRider` result | INFO (not measurable without A5 note resolved) |

**Note (Via layer, out of scope, but it decides whether horses exist for 1.8 clients):** ViaRewind's 1.9→1.8 protocol registers only the
*clientbound* `MOVE_VEHICLE` (`EntityPacketRewriter1_9.java:341`); no serverbound one is created anywhere in the repo (grep). It cancels
status-only moves while in a vehicle (`PlayerPacketRewriter1_9.java:296-308`) and forwards position packets, which Selenium ignores for
passengers (A5.1). Unless something else synthesises `ServerboundMoveVehiclePacket`, a 1.8 client cannot steer a horse or boat on Selenium
(nor on any 1.9+ server through ViaRewind). Needs one in-game check (new scenario V20: 1.8 bot mounts a horse and walks). Not a Selenium finding.

### A6 — Teleports

| Row | 1.8 | Selenium | verdict |
|---|---|---|---|
| A6.1 server velocity on teleport / set-back | `PC:542-597` `internalTeleport`: `checkMovement=false`, `setLocation` (motion untouched), `PacketPlayOutPosition` (no velocity field) | `SGPLI:1974-2003` `internalTeleport` → `Entity#teleportSetPosition` `$R/net/minecraft/world/entity/Entity.java:4412-4422`: `setDeltaMovement(absoluteDestination.deltaMovement())`, `clearMovementThisTick()`. `PositionMoveRotation.calculateAbsolute` (`PositionMoveRotation.java:38-60`) keeps the current velocity only for `Relative.DELTA_*`. Call sites: `SGPLI:1926, 1971` (`Vec3.ZERO`, empty set), `:1645` jump-event cancel, `:1715` move-event cancel, `:1799` moved-wrongly set-back, `CraftEntity.java:311-336` (Bukkit teleport: `TeleportTransition` with `Vec3.ZERO` unless `TeleportFlag.Relative.VELOCITY_*` is passed) | **MEDIUM** |
| A6.2 what happens to the cancelled packet | `PC:276-298`: on `PlayerMoveEvent` cancel, send position packet and `return` **before** `l()` (`:405`); server position and motion unchanged, `checkMovement` stays true | `SGPLI:1498-1509` already ran `selenium$simulateMovement()` + snap-back, then `:1715` `internalTeleport(from)` zeroes the motion and sets `awaitingPositionFromClient` | LOW (visible only through A6.1) |
| A6.3 packets while a teleport is pending | `checkMovement=false`: every packet still runs `l()` and `setLocation(o,p,q)` (`PC:405-409`) and skips the move checks; re-enabled when a packet lands within 0.5 blocks of the target (`:237-240`) | `updateAwaitingTeleport()` (`SGPLI:1848-1866`): rotation only, no simulation, until `ServerboundAcceptTeleportationPacket` (`:792-815`); Via answers the ack immediately on the position packet | INFO (one packet at most) |
| A6.4 client-side velocity | `PacketPlayOutPosition` has no velocity: the 1.8 client keeps its momentum after any teleport | `ClientboundPlayerPositionPacket.of(id, destination, relatives)` (`SGPLI:2003`) carries `Vec3.ZERO`; ViaBackwards 1.21.2 translates "no `DELTA` flags" into an extra `SET_ENTITY_MOTION(0,0,0)` for the client entity (`EntityPacketRewriter1_21_2.java:296-316`, `:578-585`) | part of A6.1 |
| A6.5 fall distance | `setLocation` leaves `fallDistance`; respawn resets it (`$P/EntityPlayer.java:1234-1246` `reset()`) | `teleportSetPosition` leaves it; respawn creates a new `ServerPlayer` | INFO |
| A6.6 `smooth-teleportation` | default false (`PC:545-553`) | n/a | INFO |
| A6.7 pearl teleport | `$P/EntityPlayer.java:987-989` → `PC#a(x,y,z,yaw,pitch)` → motion kept (server) and no client velocity | `ServerPlayer.java:1538-1572` `selenium$teleport` + pearl profile `keepsVelocityAfterTeleport` (legacy **false**, `SeleniumPearlProfile.java:74`) | handed to G (G must set the legacy default to match 1.8) |

**A6.1 explanation.** In 1.8 a player pushed against a border plugin's cancelled moves, set back for "moved wrongly", or teleported by a plugin
kept the motion the server had simulated; the next hit halved that motion (`motX /= 2`) and the client kept sliding. On Selenium the server
motion is zeroed (knockback starts from 0) and the 1.8 client receives a zero-velocity packet, so it stops dead on every set-back. Border
and claim plugins cancel `PlayerMoveEvent` constantly in HCF-style play, which is why this is MEDIUM rather than LOW.

**Fix (profile value → patch).** Add `teleportsKeepVelocity` (legacy true, modern false). In `SGPLI#internalTeleport`, when the flag is on
and `relatives` contains none of `DELTA_X/Y/Z`, add all three `DELTA` flags before `teleportSetPosition` and before building the position
packet: the server keeps `deltaMovement`, and ViaBackwards then emits its zero-power `EXPLODE` (velocity add of 0,0,0; `EntityPacketRewriter1_21_2.java:557-577`)
instead of a velocity reset, so the 1.8 client keeps its momentum as on 1.8. Explicit `TeleportFlag.Relative.VELOCITY_*` requests from
plugins stay untouched. Pearls go through `ServerPlayer#teleportTo`, not `internalTeleport`; area G decides `keepsVelocityAfterTeleport`.
Verify with a new scenario (V21: bot walks into a border plugin that cancels moves, gets hit; compare velocity packets and server motion).

### A7 — Fluid, ladder and edge physics in the server-side replay

| Row | 1.8 (file:line) | Selenium (file:line) | verdict |
|---|---|---|---|
| A7.1 water | `$P/EntityLiving.java:1348-1371`: speed 0.02, drag 0.8 (depth strider: cap 3, ×0.5 off-ground, `f3 += (0.546−f3)·lvl/3`, `f4 += (speed−f4)·lvl/3`), `move`, `motX,Z *= f3`, `motY *= 0.8`, **`motY −= 0.02`**, jump-out 0.3 | `LivingEntity.java:3196-3222` `travelInWater`: speed 0.02, **drag 0.9 when sprinting** else 0.8, `WATER_MOVEMENT_EFFICIENCY` (same formula shape), `move`, climbable 0.2, `multiply(slow, 0.8, slow)`, `getFluidFallingAdjustedMovement` (`:3372-3385`): **`y −= 0.08/16 = 0.005`, skipped entirely while sprinting**, `−0.003` clamp; jump-out 0.3 (`:3247-3252`) | **MEDIUM** |
| A7.2 deep lava | `:1372-1383`: speed 0.02, `*= 0.5` all axes, `−0.02`, jump-out 0.3 | `:3228-3245` `travelInLava`: `scale(0.5)` then `− 0.08/4 = −0.02` | INFO (identical) |
| A7.3 shallow lava (height ≤ 0.4) | same as deep | `multiply(0.5, 0.8, 0.5)` + `−0.005` + `−0.02` | LOW |
| A7.4 ladder | `:1402-1416`: `k_()` (ladder/vine at feet) → clamp X/Z ±0.15, `fallDistance = 0`, `motY ≥ −0.15`, sneaking player → `motY ≥ 0`; after `move`, `positionChanged && k_()` → `motY = 0.2` | `:3387-3401` `handleOnClimbable` identical clamps (`isSuppressingSlidingDownLadder` = shift, `:4562`), `:3360-3368` `(horizontalCollision ‖ jumping) && onClimbable → 0.2`; `jumping` is never true for server players (A4.10); `CLIMBABLE` tag ⊇ ladder, vine | INFO |
| A7.5 sneak edge back-off | `$P/Entity.java:462-520`: `onGround && isSneaking && EntityHuman`, step 0.05, keeps backing off while `getCubes(box.offset(d,−1,0))` is empty (1.0 below) | `Player.java:949-996`: `!flying && delta.y ≤ 0 && (SELF‖PLAYER) && isShiftKeyDown && isAboveGround(0.6)`, step 0.05, `canFallAtLeast(dx,dz,0.6)` (`:1004-1017`, 0.6 below) | INFO (full-block drops identical; 0.6-1.0 drops differ but the client is authoritative and backs off itself) |
| A7.6 fluid pushing | `$P/World.java:1950-1985`: summed flow normalised × 0.014 added to motion when `entity.aL()`; lava never pushes; runs in the base tick `K()`, i.e. per movement packet (1.8 `l()` → `super.t_()`, `$P/EntityPlayer.java:330-332`) | `Entity.java:2231-2238`: water 0.014 via `EntityFluidInteraction#applyCurrentTo` (`EntityFluidInteraction.java:166-171`), lava 0.00233; runs in `baseTick`, once per server tick (`doTick`) | INFO (equal at one packet per tick; lava push is new but irrelevant) |
| A7.7 negligible threshold | `$P/EntityLiving.java:1628-1638`: each of `motX`, `motY`, `motZ` zeroed below 0.005, every entity | `LivingEntity.java:3772-3787`: players: `horizontalDistanceSqr() < 9e-6` (norm < 0.003) zeroes X **and** Z together; others: per-axis profile threshold; Y: profile threshold | LOW |
| A7.8 liquid jump | `bG()/bH()` `+0.04` (`:1332-1338`), never reached for `EntityPlayer` (`aY` never set) | `jumpInLiquid` `+0.04` (`:3085-3087`), never reached (`jumping` false, A4.10) | INFO |
| A7.9 air travel | `:1385-1440`: ground speed `bI()·0.16277136/(f5³)` (f5 = blockFriction·0.91), air speed `aM` (player: 0.02, sprint ×1.3, `$P/EntityHuman.java:402-404`), `move`, `motY −= 0.08`, `motY *= 0.98`, `motX,Z *= f5` | `:3146-3172` `travelInAir`: `getFrictionInfluencedSpeed` `speed·0.216/f³` (`:3403-3409`, same value for f = 0.6), `getFlyingSpeed` 0.02/0.026 (`Player.java:2211-2214`), `move`, `− getEffectiveGravity()` (0.08), `y·0.98`, `x,z·(blockFriction·0.91)` | INFO (identical order and constants) |
| A7.10 input decay | `:1668-1670` `aZ,ba *= 0.98` | `:3904-3907` `applyInput` `xxa,zza *= 0.98` | INFO (inputs are 0 for server players in both) |

**A7.1 explanation.** The client owns the position, but the server's replayed `deltaMovement` is what the legacy formula halves and caps
(`motY/2 + 0.4`, cap 0.4). A player standing still in water converges to `motY = (y·0.8) − 0.02 → −0.1` on 1.8 and to about `−0.025`
(or the `−0.003` branch) on Selenium; the vertical knockback sent to the victim is therefore `−0.05 + 0.4 = 0.35` on 1.8 and about
`0.3875` on Selenium. Horizontal: a 1.8 client sprint-swimming keeps 0.9 drag server-side instead of 0.8, so the halved horizontal motion
differs too. Water fights are specific but common enough (ponds, moats) for MEDIUM.

**Fix (profile value → patch).** `usesLegacyWaterPhysics` (legacy true): in `travelInWater` use drag 0.8 regardless of sprinting and
replace `getFluidFallingAdjustedMovement` by `y − 0.02` (no sprint exemption); in `travelInLava` skip the shallow branch (always `scale(0.5)`
then `−0.02`). Depth strider mapping stays (same formula). Verify with V2 (victims in water) and the new V21.

**A7.7 fix.** When the profile is legacy, apply the per-axis `negligibleMovementThreshold` to players as well (drop the `is(PLAYER)`
special case under the flag). Impact is at most 0.002 on a halved axis; LOW.

### A8 — Per-packet simulation vs tick-start pushing

| | Sequence |
|---|---|
| 1.8 per movement packet | `PC:405` `l()` → `$P/EntityPlayer.java:330-332` `super.t_()` → `EntityLiving#m()` (`$P/EntityLiving.java:1607-1690`): thresholds (1628-1638) → jump (never) → `g()` travel+`move` (1668-1671) → `bL()` push (1673-1677); then `PC:406` `setLocation(o,p,q)` snap-back, `:431` `move(d11,d12,d13)` |
| Selenium per movement packet | `SGPLI:1498-1509`: `selenium$simulateMovement()` (`ServerPlayer.java:2962-2966` → `travel` only) → `setPos` snap-back → `handlePlayerPositionChange` → `move(PLAYER)` (`:1657`) |
| Selenium per tick, after the packets | `ServerConnectionListener.java:294-321` / `Connection.java:649-676` tick the listener (packets) first; then `doTick` → `aiStep` (`LivingEntity.java:3752-3883`): thresholds (3771-3787) → `applyInput` → jump (never) → travel skipped (`:3849`) → `pushEntities` (`:3883`) |

Per tick with one packet the cycle is the same (travel → push → thresholds, cyclically), so the only effect is which side of a hit the
push lands on: a hit processed between the victim's packet and `doTick` sees the push added **after** the knockback on Selenium (same
tick) and **after the next travel** on 1.8. Only matters when the victim overlaps another entity at the moment of the hit. Also, 1.8's
`l()` ran the whole base tick (`K()`: fire ticks, fluid push, item use, …) per packet; Selenium runs those once per tick in `doTick`
(area P4 lists them). Equal at one packet per tick, which the modern kick plus ViaBackwards' tick end enforce (inventory §0). LOW; V13.

### A9 — Swing packet

`SGPLI:2752-2783` `handlePunch`: `isImmobile` return, raytrace → `PlayerInteractEvent(LEFT_CLICK_AIR/BLOCK)`, `PlayerArmSwingEvent`
(cancel → no broadcast, no `resetAttackStrengthTicker`), `swing`, `resetAttackStrengthTicker` (no-op: `getAttackStrengthScale` constant,
`Player.java:2008`). Nothing is stored that `handleAttack` reads. 1.8 `PC#a(PacketPlayInArmAnimation)` did the same minus the Paper
event. INFO; ViaRewind reordering per context (S6).

### A10 — Interaction rate limits

| Limiter | Scope | Window | Accepted per window | Max rate before drops |
|---|---|---|---|---|
| 1.8 `limit-player-interactions` (`PC:690-703`, `PaperSpigotConfig.java:155` default true) | `PacketPlayInBlockPlace` only (use item, face 255 included); throttled packets skip the interact event (`PC:729-731`) | 30 ms | 5 | ≈167 /s |
| Paper `spam-limiter.incoming-packet-threshold` (`SGPLI:2148-2165`, `GlobalConfiguration.java:165` = 300) | `handleUseItemOn` (`:2173`) and `handleUseItem` (`:2270`) only; dropped entirely | 300 ms | 9 | 30 /s |
| Packet limiter (`Connection.java:106-114, 168-180`; PandaSpigot `0050` line 51) | all packets | 7 s | 500 /s | identical |

A 1.8 client block-hitting at 20 cps sends per second about 20 `USE_ENTITY`, 20 swings, 20 use-item (ViaRewind maps face-255 block place
to `USE_ITEM`, context §4) and 20 positions: ≈ 80-100 packets/s, 6 use-item packets per 300 ms. Neither limiter drops anything; attacks and
swings are not under the interaction limiter on either server. Only a right-click autoclicker above 30 cps would be throttled on Selenium
and not on PandaSpigot. INFO.

## 3. Needs in-game measurement

| Row | Scenario |
|---|---|
| A1 | plan A1 check: sneaking bot shoots at pitch 0; arrow spawn y must be feet + 1.44 on both (after the fix) |
| A2 | V6, V7, V11, V15, V19 |
| A3 | V1 |
| A5 note | **new V20**: 1.8 bot mounts a horse and moves; confirm whether Selenium ever receives `ServerboundMoveVehiclePacket` |
| A6.1 | **new V21**: bot walks into a plugin-cancelled border, receives a hit; log server `deltaMovement` and the velocity packets on both servers |
| A7.1 | V2 with the victim in water, plus V21 |
| A8 | V13 |

## 4. Facts relied on

PandaSpigot: `$P/EntityHuman.java:340-352, 376-470, 944-1030 (985, 1012-1023), 1355-1363, 1366-1392, 1390-1424, 1701-1712`;
`$P/EntityLiving.java:897-917, 933-946, 1239-1251, 1298-1338, 1340-1440, 1607-1690`; `$P/Entity.java:448-530, 1893-1901`;
`$P/EntityPlayer.java:330-370, 987-989, 1234-1246`; `$P/PlayerConnection.java:205-262, 270-486, 486-600, 690-760, 1271-1330`;
`$P/World.java:1950-1985`; `$P/PlayerList.java:623`; `references/pandaspigot/patches/server/0050-Add-packet-limiter-config.patch:51`,
`0083-Backport-ArrowDMG-fix.patch`; `org/github/paperspigot/PaperSpigotConfig.java:152-156`.
Selenium: `Avatar.java:18-40, 66-67`; `Player.java:321-323, 360-396, 465-475, 944-1017, 1069-1078, 1126-1133, 1218-1266, 1296-1300,
1557-1594, 2008, 2211-2214`; `LivingEntity.java:170-172, 2094-2145, 2982-2988, 3060-3075, 3081-3125, 3146-3262, 3340-3409, 3752-3907,
4083, 4104-4114, 4562`; `Entity.java:1212-1220, 1615, 2225-2238, 2591-2597, 3766, 3795-3799, 4408-4422, 4771, 5149`;
`EntityFluidInteraction.java:166-171`; `PositionMoveRotation.java:38-60`; `ServerPlayer.java:281, 727, 812, 1538-1572, 1827-1841, 2953-2968, 2998-3007`;
`ServerGamePacketListenerImpl.java:296-298, 400, 504-552, 552-720, 790-815, 1478-1552, 1604-1665, 1715, 1770-1800, 1845-1866, 1920-2003,
2148-2173, 2266-2270, 2287, 2752-2783, 2786-2850, 2960-2975`; `ServerConnectionListener.java:294-321`; `Connection.java:106-114, 168-180, 649-676`;
`ServerboundPlayerCommandPacket.java:61-69`; `AbstractArrow.java:142`; `ThrowableItemProjectile.java:35`; `FishingHook.java:116, 136`;
`work/selenium/paper-server/.../CraftEntity.java:301-366`, `CraftPlayer.java:2045`, `PlayerList.java:632`; `work/selenium/paper-api/.../TeleportFlag.java:28-40`;
`GlobalConfiguration.java:160-166, 252-264`. Selenium classes: `SeleniumPearlProfile.java:72-77`, `BuiltinCombatProfiles.java`.
Via: `references/viarewind/.../PlayerPacketRewriter1_9.java:296-316, 447-477`, `EntityPacketRewriter1_9.java:341`;
`references/viabackwards/.../v1_21_2to1_21/rewriter/EntityPacketRewriter1_21_2.java:268-400, 512-596, 597-605, 658-662`, `storage/PlayerStorage.java:55-70, 110-125`;
`references/viabackwards/.../v1_21_6to1_21_5/rewriter/EntityPacketRewriter1_21_6.java:72-82`; `references/viaversion/.../v1_21to1_21_2/rewriter/EntityPacketRewriter1_21_2.java:308-330, 400-440`.

## 5. Out of scope / handed to other areas

- **G**: 1.8 pearl teleports kept server motion and sent no client velocity (A6.7); the pearl profile's `keepsVelocityAfterTeleport` legacy
  default is `false`. Also `ServerPlayer#teleportTo` (`selenium$teleport`) bypasses `internalTeleport`, so the A6.1 fix must be mirrored there.
- **K**: a 1.8 client that sprints under water makes the server set the SWIMMING pose (`Player.java:1588-1594` → `LivingEntity#updateSwimming`,
  `getDesiredPose` `:380-391`), i.e. a 0.6×0.6 hitbox and 0.4 eye height for a player whose 1.8 client is standing upright. Check in K2/K3.
- **P4**: list of per-tick `doTick` contents that 1.8 ran per packet (A8).
- **D**: the water/lava replay differences (A7.1-A7.3) change the velocity that `KnockbackHelper.calculate` halves; D's formula audit should
  cite this report instead of re-deriving the fluid physics.
- **I**: jump exhaustion 0.2/0.8 vs 0.05/0.2 and combat exhaustion 0.3 vs 0.1 (inventory §3).
- **Via (not audited)**: no serverbound `MOVE_VEHICLE` from ViaRewind (A5 note); `PlayerStorage` synthesises a jump flag the server ignores (A4.10).
