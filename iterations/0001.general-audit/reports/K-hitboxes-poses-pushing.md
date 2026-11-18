# Audit report K: hitboxes, poses, eye heights and entity pushing

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area K.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`E` = `$R/net/minecraft/world/entity/Entity.java`, `LE` = `$R/net/minecraft/world/entity/LivingEntity.java`, `PL` = `$R/net/minecraft/world/entity/player/Player.java`,
`AV` = `$R/net/minecraft/world/entity/Avatar.java`, `PE` = `$P/Entity.java`, `PLv` = `$P/EntityLiving.java`, `EH` = `$P/EntityHuman.java`.
Severity scale as in plan §1. `work/selenium/docs/UNIMPLEMENTED_FEATURES.md` item 1 (crouching hitbox) is not re-raised; K2 only quantifies it.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| K1.1 | SWIMMING pose reachable by a 1.8 client | **MEDIUM** | Sprinting with the eyes under water sets `isSwimming` server-side → pose SWIMMING: 0.6-tall hitbox and 0.4 eye height. 1.8 never changed the player box or eye height in water. Affects projectile hit volume, projectile spawn height and the drowning check at the surface. |
| K3.1 | Push candidate box not grown by 0.2 | **MEDIUM** | 1.8 collected pushable entities from `box.grow(0.2, 0, 0.2)`; modern uses the exact box, so two players start pushing each other at centre distance < 0.6 instead of < 0.8. Feeds the server-side motion that the legacy knockback halves. |
| K1.2 | Forced pose when the standing box does not fit | LOW | `updatePlayerPose` switches a player whose 1.8 box intersects blocks to CROUCHING or SWIMMING; 1.8 kept the 1.8 box and dealt suffocation. Only reachable through pistons/teleports. |
| K3.2 | Mob-vs-living push every other tick (CraftBukkit 1.8) | LOW | 1.8 mobs skipped pushing living entities on even ticks; modern pushes every tick. Mob-only. |
| K5.1 | Cramming | LOW | `maxEntityCramming` 24 damages crowded *mobs* (players are exempt by `allow-player-cramming-damage=false`); 1.8 had no cramming. |
| A1 | Crouching eye height 1.27 vs 1.54 | (MEDIUM, report A) | Already reported; cross-referenced here as the eye-height row of K1. |
| K2, K3 (rest), K4, K6, K7 | sneaking hitbox quantification, push formula, push timing, item pickup, riding offsets | INFO | Verified identical or already documented (K2 → UNIMPLEMENTED 1, K4 → A8, K7 → A5). |

## 2. Detailed rows

### K1 — Eye heights and poses

Modern pose table: `AV:21-37` (`STANDING_DIMENSIONS` 0.6×1.8 eye 1.62; SLEEPING 0.2×0.2 eye 0.2 via `LE:207`; FALL_FLYING / SWIMMING /
SPIN_ATTACK 0.6×0.6 eye 0.4; CROUCHING 0.6×1.5 eye 1.27; DYING 0.2×0.2 eye 1.62), selected by `Player#updatePlayerPose` (`PL:364-378`) from
`getDesiredPose` (`PL:380-391`) once per living tick (`PL:305`, tick start since patch 0010). 1.8: fixed 0.6×1.8 (`PE:174-175`), eye height
`EH:1701-1711` (1.62, 0.2 when sleeping, −0.08 when sneaking), size changed only on sleep (`EH:1178` 0.2×0.2), wake (`EH:1241` 0.6×1.8) and
death (`EH:468` 0.2×0.2).

| Pose | 1.8 | Selenium | Reachable by a 1.8 client | verdict |
|---|---|---|---|---|
| STANDING | 0.6×1.8, eye 1.62 | 0.6×1.8, eye 1.62 (`AV:21-22`) | yes | INFO |
| CROUCHING | 0.6×1.8, eye 1.54 | 0.6×1.5, eye 1.27 (`AV:30-35`) | yes (`setShiftKeyDown`, report A A4.3) | eye: **A1** (report A); box: UNIMPLEMENTED 1, quantified in K2 |
| SLEEPING | 0.2×0.2, eye 0.2 | 0.2×0.2, eye 0.2 (`LE:207`, `AV:26`) | yes (bed) | INFO |
| DYING | 0.2×0.2 after `die()` (`EH:468`), eye 0.2×0.85 via `PE:2216` | 0.2×0.2, eye 1.62 (`AV:36`, set at `LE:1911`) | yes (death) | INFO: dead players are not attackable or pushable on either side (C9; `isAlive` `LE:2254`) |
| SWIMMING | n/a (box unchanged in water) | 0.6×0.6, eye 0.4 (`AV:28`) | **yes**, see K1.1 | **K1.1 MEDIUM** |
| FALL_FLYING | n/a | 0.6×0.6, eye 0.4 | only with an equipped elytra (ViaRewind synthesises `START_FALL_FLYING`, report A A4.7) | INFO (area N5, own gameplay) |
| SPIN_ATTACK | n/a | 0.6×0.6, eye 0.4 | only with a Riptide trident | INFO (N5) |
| riding | eye unchanged; rider y = vehicle `ax()` + rider `ay()` (`PE:1582` `length×0.75`, `EH:954` −0.35) | eye unchanged; `getPassengerRidingPosition` from attachments (`E:3401-3406`) | yes | K7 → A5 |

**K1.1 — SWIMMING pose from sprinting under water (MEDIUM).**

```java
// E:2209-2216  (called from Entity#baseTick, E:924, every living tick)
public void updateSwimming() {
    if (this.isSwimming()) {
        this.setSwimming(this.isSprinting() && this.isInWater() && !this.isPassenger());
    } else {
        this.setSwimming(this.isSprinting() && this.isUnderWater() && !this.isPassenger()
            && this.level().getFluidState(this.blockPosition).is(FluidTags.WATER));
    }
}
// PL:1588-1594 Player#updateSwimming only adds "not flying"; PL:1864-1866 isSwimming() only excludes flying/spectator
// PL:380-391 getDesiredPose: isSleeping → SLEEPING, isSwimming → SWIMMING, …
```

`isSprinting()` is the flag set by `START_SPRINTING` (`ServerGamePacketListenerImpl.java:2792-2811`, report A A4.1: no validation), which a 1.8
client sends whenever it sprints, in water included (the 1.8 client only cancels sprint on sneak, horizontal collision, hunger or releasing
forward; the Via layer passes the command through). `isUnderWater()` (`E:2187-2189`) is "eyes in water" (`EntityFluidInteraction.java:57-85`
uses `getEyeY()`). So a 1.8 player who sprints while fully submerged gets `setSwimming(true)`, and the next `updatePlayerPose` sets SWIMMING
(it fits anywhere the player fits). The pose then **persists while any part of the player is in water** (first branch above uses `isInWater`,
not `isUnderWater`), i.e. also when the player surfaces while still sprinting.

Server-side consequences (the 1.8 client renders nothing of this):

1. Hitbox 0.6×0.6 instead of 0.6×1.8: projectiles (arrows, rod hook, snowballs, pearls, potions) are tested against the server box plus the
   0.3 margin (`ProjectileUtil.java:37-44`, report E E3), so anything aimed at the upper 1.2 blocks of a sprint-swimming victim misses.
   1.8: full 1.8 box.
2. `getEyeY()` = feet + 0.4: arrows, hooks and throwables launched while sprint-swimming spawn 1.22 lower than on 1.8 (`AbstractArrow.java:108-121`,
   `ThrowableItemProjectile.java:35`, `FishingHook` cast: all use the eye, reports E/F).
3. Drowning at the surface: `LivingEntity#baseTick` (`LE:467-486`) decrements air while `isEyeInFluid(WATER)`; with the eye at +0.4 a player
   whose head is out of the water but who is still sprinting keeps drowning. 1.8 checked `a(Material.WATER)` at the real head height
   (`PLv:195`, `PE:990`).
4. `E:1511` (`move`: ground/climbable step handling skipped while `isSwimming`), `ServerPlayer.java:2072` (movement statistic/exhaustion
   branch, area I) and `PL:1561` (`aiStep` sprint handling) also branch on the flag.

Fix (profile value, legacy `false`, modern `true`): `allowsSwimming` — in `Player#updateSwimming` (`PL:1588`) call `setSwimming(false)` and
return when the profile disallows it; `getDesiredPose` then never returns SWIMMING. No data component can express this; a patch on the
two lines is the minimal change. In-game: new scenario (sprinting bot submerged, then at the surface; log pose, eye height, air, and a rod
cast at it).

**K1.2 — Forced pose (LOW).** `PL:364-378`: when the desired pose does not fit (`canPlayerFitWithinBlocksAndEntitiesWhen`, `PL:394-396`,
`noCollision` of the pose box deflated by 1e-7), the server picks CROUCHING, then SWIMMING. A standing 1.8 player can only get there if
blocks move into its box (piston, falling block, plugin/`/tp` into a low gap): the server box becomes 1.5 or 0.6 tall and the eye 1.27/0.4,
while 1.8 kept 1.8 and applied suffocation (`PLv:178-180`, modern `LE:456-458` still applies it for the real box). Rare; same fix as K1.1
for the SWIMMING branch; the CROUCHING branch is UNIMPLEMENTED 1.

### K2 — Sneaking hitbox (UNIMPLEMENTED 1), quantification

Server box while sneaking: top at feet + 1.5 (`AV:32`) versus feet + 1.8 on 1.8. Projectile hit test inflates the box by 0.3 on every axis
(`ProjectileUtil.java:37-44`, 1.8 `EntityArrow#t_` `grow(0.3)`, report E E3). Hit volume top: feet + 1.8 (Selenium) versus feet + 2.1 (1.8).
Horizontal extent unchanged (0.6 + 0.3 both). So:

- Shots whose path passes between feet + 1.8 and feet + 2.1 hit on 1.8 and miss on Selenium. On a 1.8 client the visible hitbox of a
  sneaking player is still 1.8 tall, so this band is *above* what the shooter sees; these are grazing shots the shooter perceives as misses.
- Shots inside the visible box (≤ feet + 1.8) hit on both.
- Melee is unaffected: the client raytraces its own 1.8 box and the server only checks distance (context §4).

INFO as documented; V5 ("shots at a sneaking victim's head height") should include pitches that cross the 1.8–2.1 band to confirm the 0.3
margin covers the visible box exactly. The eye-height half of the sneaking question (1.27 vs 1.54) is A1.

### K3 — Push algorithm

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| candidate box | `PLv:1701` `getBoundingBox().grow(0.2, 0, 0.2)` | `LE:3973` `getPushableEntities(this, this.getBoundingBox())` — **no grow** | **K3.1 MEDIUM** |
| candidate filter | `IEntitySelector.d` (not a spectator, `$P/IEntitySelector.java:34-37`) and `entity.ae()` (living `!dead` `PLv:1831-1833`; player `collidesWithEntities && !dead` `$P/EntityPlayer.java:78-81`) | `EntitySelector.pushableBy` (`$R/net/minecraft/world/entity/EntitySelector.java:45-74`): `NO_SPECTATORS`, `input.isPushable()`, both `canCollideWithBukkit`, team rules, `enablePlayerCollisions` (true, `GlobalConfiguration.java:279`) | INFO |
| pusher gate | `this.ad()` (`PLv:1710`, `!dead`) | `isPushable()` (`LE:4144-4157`: alive, not spectator, `collides`, entity-ticking chunk, climbing exemption off by default `WorldConfiguration.java:507`) | INFO (dying players: 1.8 pushable for the 20 death ticks, modern not; cosmetic) |
| formula | `PE:1123-1156`: skip rider/vehicle pairs and `noclip`; `d2 = absMax(dx, dz) ≥ 0.01`; `sqrt`; normalise; `d3 = min(1, 1/d2)`; `×0.05`; `×(1 − U)` (0 for players); `g(−d, 0, −d)` on self if no passenger, `g(d, 0, d)` on the other if no passenger; `g()` sets `ai = true` (`PE:1158-1163`) | `E:2454-2486`: skip same-vehicle pairs and `noPhysics`; `onlyPlayersCollide` (false) and `EntityCollideWithEntityEvent` guards; identical arithmetic (`0.01F`, `0.05F`); `push` on self if `!isVehicle() && isPushable()`, on the other likewise; `push` sets `needsSync = true` (`E:2505-2521`) | INFO |
| symmetry / rate | each entity's `bL()` pushes both sides, so two players get two pushes per tick each | same (`doPush` → `entity.push(this)`, `LE:4046-4048`) | INFO |
| mob quirk | `PLv:1715-1718`: a non-player pusher skips living targets when `ticksLived % 2 == 0` | no skip | K3.2 LOW (mobs push players 2×/tick instead of 1.5×/tick on average) |
| cap | `max-entity-collisions` 8 (`SpigotWorldConfig.java:282`); `numCollisions -= 8`, break when `> 8`, `entity.numCollisions++`, reset to 0 after the loop (`PLv:1711-1727`) | 8 (`WorldConfiguration.java:509`); `numCollisions = max(0, n − 8)`, break when `≥ 8`, no reset (`LE:3991-4001`) | INFO (identical below 8 overlapping entities; crowd behaviour differs, LOW, not PvP) |
| team rule | n/a | `PlayerTeam.java:37` default ALWAYS | INFO |

**K3.1 (MEDIUM).** With the exact box, two 0.6-wide players are pushed only while their boxes overlap, i.e. centre distance < 0.6. On 1.8
the pusher's box is grown by 0.2 (half-width 0.5 against the other's 0.3), so pushing starts at centre distance < 0.8, and at
0.6–0.8 the push is already at full strength (`d3 = min(1, 1/d2)` saturates for `d2 < 1`): 0.05 per push, two pushes per tick per player
(own tick + the other's tick). That motion is server-side only (the client is authoritative for position, and the snap-back of patch 0014
restores the position but not the motion) but it is exactly the velocity the legacy knockback halves (`LegacyKnockbackFormula`, report D
D1): against ground friction (0.91 × 0.6 per tick) the accumulated server motion of a hugging player converges to ≈ 0.1 / (1 − 0.546) ≈ 0.2
horizontal, so the halved term adds up to ≈ 0.1 to a 0.4 knockback (a quarter) in the push direction on 1.8 and nothing on
Selenium whenever the pair is 0.6–0.8 apart, which is the usual spacing in melee. Mobs: a zombie 0.7 from a player is pushed on 1.8 and
not on Selenium. Fix (patch, profile value `pushBoxInflation` legacy 0.2 / modern 0.0, or simply inflate under the legacy profile): in
`LivingEntity#pushEntities` use `this.getBoundingBox().inflate(0.2, 0.0, 0.2)` for the lookup. V13 measures the resulting velocities.

### K4 — Push timing

Established in report A, A8: 1.8 ran `bL()` after `travel` inside the per-packet living tick (`PLv:1673-1677`); Selenium runs `pushEntities`
from `aiStep` (`LE:3883`) in `doTick` at tick start after the packets, and `travel` per packet (patch 0013). Same cycle, one-phase shift of
the push relative to a hit. LOW there, V13. Nothing new here. INFO (cross-reference).

### K5 — Cramming

1.8: none. Selenium: `GameRules.java:54` `max_entity_cramming` default 24; `LE:3977-3988` deals `cramming` 6 with 1/4 chance per tick when
more than 23 pushable non-passenger entities overlap. Players never take it: `ServerPlayer.java:1828` makes them invulnerable to `CRAMMING`
while `collisions.allowPlayerCrammingDamage` is false (`WorldConfiguration.java:510`, default false). Pushing itself is not affected by the
gamerule unless both it and `maxEntityCollisions` are 0 (`LE:3969-3971`). Remaining difference: crowded mobs die on Selenium and not on 1.8.
**K5.1 LOW**; fix: config default — set `max_entity_cramming` to 0 when Selenium creates a world (world-config hook in
`SeleniumWorldConfiguration`, applied in `ServerLevel` init), leaving existing worlds and operators free to change it; no profile value needed.

### K6 — Item pickup (INFO)

| Item | 1.8 | Selenium |
|---|---|---|
| scan | `EH:424-445`: alive and not spectator; box `grow(1, 0.5, 1)` (riding: union with the vehicle box, `grow(1, 0, 1)`); Spigot gate `ae()`; `entity.d(this)` for each non-dead entity | `PL:496-517`: same condition and boxes (`inflate(1.0, 0.5, 1.0)` / `(1.0, 0.0, 1.0)`); `touch` → `playerTouch`; XP orbs: one random orb per tick (`:515-517`) |
| item pickup | `$P/EntityItem.java:301-336`: `pickupDelay <= 0`, owner check (`g`), events, `inventory.pickup` | `$R/net/minecraft/world/entity/item/ItemEntity.java:410-480`: `pickupDelay <= 0`, `target` check, events, `inventory.add` |
| delays | drops by a player 40 ticks (`EH:571` `a(40)`), block drops 10 (`EntityItem#p()` `:429-431`), decremented per item tick | 40 (`LE:4249` `setPickUpDelay(40)`), 10 (`ItemEntity#setDefaultPickUpDelay` `:533-535`), decremented per item tick (`:125-126`) |

Identical for "picking up a dropped sword mid-fight". The Spigot 1.8 `collidesWithEntities` gate on pickup has no modern counterpart (modern
`collides` only affects pushing); it was API-driven and off by default. INFO.

### K7 — Riding offsets (INFO, handed to A5)

1.8 rider position: vehicle `ax()` (`PE:1582`, `length × 0.75`) plus rider `ay()` (`EH:954`, −0.35); eye height unchanged by riding.
Modern: per-type passenger attachments (`E:3401-3406`); eye height unchanged. Values differ per vehicle; only matters where a target game
mode uses horses/boats (plan A5: LOW). Not quantified here.

### Other

`CollisionUtil.java:1831-1836` (comment only): the axis order of block collision (Y then the larger of X/Z vs 1.8 Y → X → Z) is accepted
(context §4). INFO.

## 3. Needs in-game measurement

| Row | Scenario |
|---|---|
| K1.1 | new: sprinting bot fully submerged, then surfacing while sprinting; log pose, `getEyeY`, air ticks, drowning damage; cast a rod / shoot an arrow at it at head height and at +1.0 |
| K2 | V5 (sneaking victim, shots crossing feet + 1.8 … 2.1) |
| K3.1, K4 | V13 (two bots at 0.5, 0.7 and 0.9 centre distance for 40 ticks, then one is hit; per-tick server velocity of both) |
| K3.2, K5.1 | V18 (zombie horde pushing the bot; count pushes per tick, cramming damage on mobs) |

## 4. Facts relied on

`$R`: `AV:21-37, 66-68`; `PL:296-306, 364-396, 496-533, 1561, 1588-1594, 1864-1866, 2084`; `LE:207, 1911, 2254-2256, 3883, 3957-4003, 4046-4048,
4144-4164, 4249, 4703-4708`; `E:924, 1511, 2187-2189, 2209-2216, 2312-2314, 2454-2521, 2632-2645, 3366-3372, 3401-3406, 3802-3824, 5149`;
`EntityFluidInteraction.java:57-85, 189`; `EntitySelector.java:45-74`; `PlayerTeam.java:37`; `Level.java:1917-1919`; `GameRules.java:54`
(`$R/net/minecraft/world/level/gamerules/`); `ItemEntity.java:49-51, 125-126, 410-480, 533-543`; `ProjectileUtil.java:37-44`;
`ServerPlayer.java:1828, 1872-1876, 2072`; `CollisionUtil.java:1831-1836`; `ServerGamePacketListenerImpl.java:2792-2811`.
Paper: `WorldConfiguration.java:504-511`, `GlobalConfiguration.java:279`. `$P`: `PE:174-175, 221-233, 990, 1123-1163, 1195-1205, 1582, 2216`;
`PLv:195, 1700-1731, 1801, 1827-1833`; `EH:424-449, 468, 553-571, 954, 1178, 1241, 1701-1711`; `$P/EntityPlayer.java:67-81`;
`$P/IEntitySelector.java:7-40`; `$P/EntityItem.java:301-336, 425-446`; `$P/../org/spigotmc/SpigotWorldConfig.java:279-284`.
Reports: A (A1, A4.1, A4.3, A4.7, A8), D (D1), E (E3), C (C9).

## 5. Out of scope / handed to other areas

- A1 (crouching eye height) and A5 (vehicles) own the eye-height and riding findings; K only cross-references.
- `ServerPlayer.java:2072` swim-statistic/exhaustion branch on `isSwimming` → area I (movement exhaustion) once K1.1 is fixed.
- Client-side pushing and the client's own hitbox are out of scope by definition; K3.1 is about the server motion only.
- Via: not audited; the sprint command under water is assumed to pass through unchanged (report A A4.1 covers the handler).
