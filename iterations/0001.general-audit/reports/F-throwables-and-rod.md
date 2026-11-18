# Audit report F: throwables and the fishing rod

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area F.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`TP` = `$R/net/minecraft/world/entity/projectile/ThrowableProjectile.java`, `FH` = `$R/net/minecraft/world/entity/projectile/FishingHook.java`,
`EFH` = `$P/EntityFishingHook.java`, `EP` = `$P/EntityProjectile.java`. Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| F8.1 | Hook attaches on rejected hits | **MEDIUM** | `setHookedEntity` runs even when `hurtServer` returned false (i-frames, creative, PvP guard); 1.8 only hooked on an accepted hit. A rod used inside the victim's 10-tick window hooks and reels them on Selenium, does nothing on 1.8. |
| F4.1 | Splash potion intensity | **MEDIUM** | Modern uses the AABB-to-AABB distance from the hit point; 1.8 used the point distance from the pre-move potion position to the entity's feet, with 1.0 for the entity hit directly. Heal amounts and durations differ in potion PvP. |
| F9.1 | Rod durability per hooked player | **MEDIUM** | 5 on Selenium (3 for items), 3 on 1.8: a rod lasts 12 player hooks instead of 21. |
| F8.2 | Hook on ground / in water | LOW | Velocity zeroed on ground (1.8 ×0.5 decay, still hitting entities); modern bobbing physics replace 1.8's buoyancy loop. |
| F8.3 | FISHING_HOOK `airInertia` 0.98 | LOW (API) | The attribute is not used by the tick, which hard-codes 1.8's 0.92; the profile value is misleading. |
| F1.1 | Launch noise | LOW | Same triangle-vs-gaussian difference as E2.1 for every throwable. |
| F1–F3, F5–F7, F10–F12 | launch constants, tick order, 0-damage hits, direct potion hits, policy, cast, lifetime, PvP, XP bottle | INFO | Verified identical; field semantics documented under F1. |

## 2. Detailed rows

### F1 — Launch

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| spawn | `EP:17-30`: `(eye)`, `−cos(yaw)·0.16`, `−0.1`, `−sin(yaw)·0.16` | `ThrowableItemProjectile.java:33-37` hard-codes the same three terms (`owner.getEyeY() − 0.1`) | INFO |
| direction | `motY = −sin(pitch + l())`, x/z from yaw and pitch (`EP:26-29`); `l()` = 0, potion −20 (`$P/EntityPotion.java:26`), XP bottle −20 (`EntityThrownExpBottle.java:25`) | `PJ:218-229` `selenium$shootFromRotation(…, hOffset, vOffset, …)`: `yd = −sin(pitch + vOffset)`, `xd/zd` use `yaw + hOffset`; legacy THROWN_POTION / EXPERIENCE_BOTTLE `verticalOffset −20`, others 0; `horizontalOffset` 0 for all throwables (`BuiltinCombatProfiles.java:32-36`) | INFO — **the attributes are angle offsets** (yaw, pitch), not the constructor's 0.16/0.1 position offset |
| speed | `j()` 1.5 (`EP:38`), potion 0.5, XP bottle 0.7 | `launchSpeed` 1.5 / 1.5 / 1.5 / 0.5 / 0.7 | INFO |
| noise | `nextGaussian × 0.0075 × 1.0` (`EP:46-48`) | `getMovementToShoot` triangle (report E, E2.1) | F1.1 LOW |
| consumption | not in creative (`ItemSnowball.java:12-14` etc.); pearl: creative does not throw at all (`ItemEnderPearl.java:12-14`) | `itemStack.consume(1, player)` skips creative; pearl thrown in creative (report G, G1.1) | INFO / G |

### F2 — Tick order

`TP:33-52` (patch 0011): `++counter` → raytrace with margin 0.3 (`selenium$getHitResultOnMoveVector`, `ProjectileUtil.java:38-43`) → `setPos(hit or pos+mot)`
→ `updateRotation` → inertia (0.99 air / `selenium$getWaterInertia` 0.8) → gravity (`getDefaultGravity`: snowball/egg/pearl 0.03, potion 0.05,
XP 0.07 from the profile, `AbstractThrownPotion.java:30-80`, `ThrownExperienceBottle.java`) → `onHit`. 1.8 `EP:70-220`: raytrace → `a(mop)`
(hit, before the move) → `loc += mot` → rotation → inertia 0.99/0.8 → gravity `m()` 0.03 (`EP:225`, potion 0.05, XP 0.07). The only reordering
is that Selenium applies the hit after moving to the hit point; since every throwable dies on hit and the pearl uses `oldPosition()` (G2), no
observable differs. Owner immunity: `isOutsideOwnerCollisionRange` = counter ≥ 5 (`TP:56-58`), 1.8 `ar ≥ 5` (`EP:114`). INFO.

### F3 — Snowball / egg

`Snowball.java:90-95` `hurt(thrown(this, owner), blaze ? 3 : 0)`, `ThrownEgg.java:98` `hurt(…, 0)`; 1.8 `EntitySnowball.java:24-27`,
`EntityEgg.java:26`. Acceptance of the 0-damage hit and the resulting i-frames/knockback: report C C7 and report D D7. INFO (V4).

### F4 — Splash potions

| Item | 1.8 `$P/EntityPotion.java:45-100` | Selenium `ThrownSplashPotion.java:16-66` | verdict |
|---|---|---|---|
| area | `boundingBox.grow(4, 2, 4)` at the **pre-move** position | `potionAabb = box moved to the hit location`, `inflate(4, 2, 4)` | part of F4.1 |
| intensity | `d0 = h(entity)` = squared distance potion → entity **position (feet)**; `< 16`; `d1 = 1 − √d0/4`; `d1 = 1.0` for `mop.entity` (the entity hit directly, not the thrower) | `dist = potionAabb.distanceToSqr(entity.box.inflate(margin))` (box-to-box, 0 when touching; `computeMargin` ≤ 0.3); `scale = 1 − √dist/4`; no direct-hit rule (box distance is 0 anyway) | **F4.1 MEDIUM** |
| duration | `(int)(d1 × duration + 0.5)`, applied if `> 20` | `mapDuration(scale × d × durationScale + 0.5)`, `!endsWithin(20)` | INFO |
| instant | `applyInstantEffect(this, shooter, entity, amp, d1)` | `applyInstantaneousEffect(level, this, owner, entity, amp, scale)` | INFO (amount scales with F4.1) |
| thrower hits themselves | yes | yes (`isAffectedByPotions`) | INFO |

**F4.1.** A splash 1.0 block from a player's feet gives `1 − 1/4 = 0.75` on 1.8; on Selenium the box distance is `1 − 0.3 (half width) − margin`
≈ 0.4..0.7, giving `0.84..0.9`, and anything within half a block is `1.0`. Instant Health II heals `8 × scale`; the center also moves by up to
one tick of motion (≤ 0.5 blocks). Fix (patch, profile flag `legacySplashIntensity`, legacy true): in `onHitAsPotion` use
`this.oldPosition().distanceToSqr(entity.position())` and set `scale = 1.0` for `hitResult`'s entity; keep the modern box for the modern profile.

### F5 — Direct hit

`AbstractThrownPotion.java:100-130` `onHit` → `splash` at the hit location, `discard`; `onHitEntity` inherits `Projectile` (no `hurt`), so
`calculateHorizontalHurtKnockbackDirection` (forced to `super`, `:215`) is never reached: no damage, no knockback. 1.8 `EntityPotion#a` the same. INFO.

### F6 — Water bottles, lingering potions, tipped arrows

`AbstractThrownPotion.java:133-190` `affectEntitiesAround` (water damage 1.0 `indirect_magic` to water-sensitive mobs, extinguish, fire dousing):
no 1.8 counterpart; area N policy (own gameplay, no effect on 1.8 fights). INFO.

### F7 — Cast

`FH:111-130` (patch 0005): `snapTo(x, eyeY, z, yaw, pitch)`, `pos −= (cos·hOffset, vOffset, sin·hOffset)` with FISHING_HOOK `0.16 / 0.1`
(**here the attributes are position offsets**, unlike the throwables), momentum `(−sin·cos·0.4, −sin(pitch)·0.4, cos·cos·0.4)`,
`selenium$updateMomentum(m, 1.5, 1.0)` (`:152-166`): `normalize + gaussian × 0.0075 × f1`, `× f`, rotation, `life = 0`. 1.8 `EFH:38-71`. INFO.

### F8 — Flight

| Item | 1.8 `EFH:130-370` | Selenium `FH:211-320` | verdict |
|---|---|---|---|
| owner checks | dead / not alive / main-hand item not a rod / `h(owner) > 1024` → die | `shouldStopFishing` (`:328-340`): `canInteractWithLevel`, rod in either hand, `distanceToSqr ≤ 1024` | INFO (offhand is disabled under legacy) |
| hooked follow | `locY = box.minY + length × 0.8` | `setPos(x, getY(0.8), z)` (`:270`) | INFO |
| owner immunity | `au ≥ 5`, reset when leaving the ground | `selenium$leftOwnerTickCounter` ≥ 5, reset while `onGround` (`:213-219`) | INFO |
| raytrace | blocks then entities, `grow(1)`, margin 0.3, nearest | `checkCollision` → `selenium$getHitResultOnMoveVector(…, 0.3F)` (`:343-346`) | INFO |
| entity hit | `if (damageEntity(projectile(this, owner), 0)) hooked = entity` (`EFH:210-212`) | `hurtServer(thrown, 0)` **then** `setHookedEntity` unconditionally (`:354-359`) | **F8.1 MEDIUM** |
| order | move → rotation → `motY += 0.04·(2·d7 − 1)` → `×f2` (0.92; 0.5 on ground/collision; ×0.9 and `motY ×0.8` in water) | move → `applyEffectsFromBlocks` → `updateRotation` → `−0.04` gravity (not in water/ground/hooked) → `FLYING && (onGround ‖ horizontalCollision) → ZERO` → `×0.92` (`:303-316`) | INFO in air; F8.2 LOW on ground/water |
| water | buoyancy loop, keeps flying state | first water contact: `×(0.3, 0.2, 0.3)` then `BOBBING` (`:239-243`, modern bobbing physics) | F8.2 LOW |
| air drag value | 0.92 (`EFH:303`) | hard-coded `0.92` (`:315`); profile `airInertia` 0.98 unused (`getAirDrag`, `:656`) | F8.3 LOW |
| portals | `0031`: die when inside a portal | `canUsePortal` false (`:710`) | INFO |

**F8.1.** `hurtServer` returns false inside the victim's i-frame window (`0 <= lastHurt`, report C C7), for creative players and when
`canHarmPlayer` fails; Selenium still enters `HOOKED_IN_ENTITY`, follows the player, and `retrieve` pulls them (`pullEntity`, `:660-668`)
and charges 5 durability. In 1.8 the hook flew on. Fix: `if (hurtServer(...)) setHookedEntity(...)` (patch 0005). F8.3 fix: set the legacy
attribute to 0.92 and use `getAirDrag()` at `:315`.

### F9 — Reel in

`FH:556-575` `retrieve`: hooked → `PlayerFishEvent`, `pullEntity` (`:660-668`, patch 0005: `+= (owner − hook) × 0.1 + (0, √|d| × 0.08, 0)` = 1.8
`EFH:418-426`), entity event 31 for clients, **`dmg = hookedIn instanceof ItemEntity ? 3 : 5`**; fish → 1; `onGround → 2` (overrides the
hooked value when the hook also rests on the ground). 1.8 `EFH:402-442`: hooked → 3, fish → 1, in ground → 2 (else-if chain). Pull formula
identical; durability differs: **F9.1 MEDIUM**. Fix: `dmg = 3` for any hooked entity under the legacy profile (or a `rodDurabilityOnHook` value).

### F10 — Lifetime

`FH:222-231`: 1200 ticks on the ground, owner checks per tick, no cast cooldown (`FishingRodItem.java:22-60`), `canUsePortal` false. 1.8
`EFH:148-160`. INFO.

### F11 — PvP and game modes

`FH:349-350` `canHitEntity`: `canHarmPlayer` (pvp + teams, `ServerPlayer.java:1328-1334`) blocks the hit entirely; 1.8 let the hook touch and
`EntityPlayer#damageEntity` refused (`$P/EntityPlayer.java:525-539`), so nothing was hooked. Creative targets: 1.8 refused in `EntityHuman#damageEntity`
→ not hooked; Selenium hooks them (F8.1). INFO apart from F8.1.

### F12 — XP bottle

`ThrownExperienceBottle` spawns orbs on hit, no damage, no knockback; same as 1.8. INFO.

## 3. Needs in-game measurement

V3 (rod knockback and hook/pull), V4 (snowball/egg), V17 (splash potions: heal and duration at 0 / 1 / 2 blocks), new V27: rod cast inside
the victim's i-frame window (F8.1), new V28: rod durability after 10 hooks (F9.1).

## 4. Facts relied on

1.8: `EP` (all); `$P/EntityPotion.java`; `$P/EntitySnowball.java:24-27`; `$P/EntityEgg.java:26`; `$P/EntityThrownExpBottle.java:17-27`;
`$P/ItemSnowball.java`, `ItemEgg.java`, `ItemPotion.java:98-112`, `ItemExpBottle.java`, `ItemEnderPearl.java`, `ItemFishingRod.java:13-35`; `EFH:1-120, 130-442`;
`$P/EntityPlayer.java:525-539`.
Selenium: `TP` (all); `ThrowableItemProjectile.java:25-40`; `AbstractThrownPotion.java:30-80, 100-215`; `ThrownSplashPotion.java` (all); `Snowball.java:86-95`;
`ThrownEgg.java:98`; `SnowballItem.java`, `EggItem.java`, `ThrowablePotionItem.java`, `ExperienceBottleItem.java:22-48`; `PJ:193-229`; `ProjectileUtil.java:31-44, 161-163`;
`FH:80-170, 211-360, 552-625, 640-680, 710`; `FishingRodItem.java:22-60`; `BuiltinCombatProfiles.java:29-37`; `ServerPlayer.java:1328-1334`.

## 5. Out of scope / handed to other areas

- **G**: pearl-specific behaviour (teleport position, damage, persistence). **D7 / C7**: knockback and acceptance of 0-damage hits.
- **H**: effect application rules once the splash intensity is known (H4 duration rounding is covered here as identical).
- **E**: the shared launch-noise fix (E2.1). **N8**: water bottles, lingering potions, tipped arrows.
- **A1**: sneaking eye height moves every throwable's spawn point by 0.27.
