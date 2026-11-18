# Audit report E: bows and arrows

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area E.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`AA` = `$R/net/minecraft/world/entity/projectile/arrow/AbstractArrow.java`, `PJ` = `$R/net/minecraft/world/entity/projectile/Projectile.java`,
`EA` = `$P/EntityArrow.java`. Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| E2.1 | Launch noise distribution | LOW | Modern `triangle(0, 0.0172275·u)` per axis vs 1.8 `gaussian × 0.0075·u`; same mean, bounded vs unbounded, sd 0.0070 vs 0.0075. Fails the plan's distribution criterion; shared with every throwable (F1). |
| E3.1 | Creative-mode targets | LOW | Arrows hit and bounce off creative players; 1.8 passed through them. |
| E3.2 | Shooter immunity after a bounce | LOW | `leftOwner` latches after the first 5 ticks; 1.8 restarted the 5-tick immunity on every bounce. |
| E3.3 | Two targets on the path | LOW | Paper picks the entity whose *position* is nearest, 1.8 the nearest *hit point*. |
| E7 | Skeleton arrows | LOW | Damage noise `triangle(diff·0.11, 0.574)` vs `gaussian·0.25 + diff·0.11`; mob arrows spawn at the eye without the 1-block forward offset. Survival-Games only. |
| E1, E2, E4, E5, E6, E8, E9 | charge, spawn offset, damage/crit/Power/Flame/Punch/bounce, shooter velocity, ammo/pickup/despawn, release path, activation | INFO | Verified identical. |

## 2. Detailed rows

### E1 — Charge

| 1.8 `$P/ItemBow.java:15-35` | Selenium `BowItem.java:19-32, 82-90` | verdict |
|---|---|---|
| `j = 72000 − i; f = j/20; f = (f² + 2f)/3; f < 0.1 → return; f > 1 → 1; new EntityArrow(…, f × 2)` → `shoot(…, f×2 × 1.5)` (`EA:95`); crit `f == 1` | `timeHeld = 72000 − remaining; getPowerForTime` same polynomial and cap; `pow < 0.1 → false`; `shoot(…, pow × launchSpeed (3.0), uncertainty (1.0), pow == 1.0F)` | INFO |

### E2 — Spawn position and direction

`AA:108-121` (patch 0003): `setPos(x, eyeY, z)` then, for `Avatar` owners only, `setRot(yHeadRot, xRot)` and `pos −= (cos(yaw)·0.16, 0.1, sin(yaw)·0.16)`;
`AA:142` uses `mob.getEyeY()` (1.54 vs 1.27 when sneaking: report A, A1). 1.8 `EA:84-95`: `eye`, `−cos·0.16`, `−0.1`, `−sin·0.16`, direction from
yaw/pitch, `shoot(…, f×1.5, randomArrowTrajectory ? 1 : 0)`. Direction: `BowItem.java:66-79` → `PJ:218-229` `selenium$shootFromRotation(source, xRot, yRot + hOffset, vOffset, …)`:
the ARROW attributes `horizontalOffset 0.0` / `verticalOffset 0.0` are **angle** offsets added to yaw and pitch (so `0.16` must *not* be
put there; the position offset is hard-coded in the constructor). Direction formula `(−sin(yaw)·cos(pitch), −sin(pitch), cos(yaw)·cos(pitch))`
= `EA:92-94`. INFO.

**E2.1 noise.** `PJ:193-201` `getMovementToShoot`: `normalize().add(triangle(0, 0.0172275·u) ×3).scale(pow)`; 1.8 `EA:103-110` (`shoot`):
`normalize`, `+= nextGaussian × (±1) × 0.0075 × f1`, `× f`. Triangle(0, a) = `a·(r₁ − r₂)`: bounded at ±0.0172, sd `a/√6 = 0.00703`; gaussian
sd 0.0075, unbounded. Means match, shapes do not (plan §1 asks for matching distributions, V5/V18). LOW. Fix (patch): under the legacy
profile use `random.nextGaussian() × 0.0075 × uncertainty` in `getMovementToShoot` (the same method serves throwables, F1; the fishing hook
already uses gaussian, `FishingHook.java:152-166`).

### E3 — Flight and hit detection

| Item | 1.8 `EA:135-300, 330-375` | Selenium `AA:228-345` | verdict |
|---|---|---|---|
| order | raytrace blocks → entity sweep → hit → `loc += mot` → drag → gravity | `checkLeftOwner`, `clipIncludingBorder(COLLIDER, Fluid.NONE)`, `stepMoveAndHit` (entities along `[pos, blockHit]`, `setPos`, hit) → inertia → gravity (`:292-300`, patch 0011) | INFO |
| gravity / drag | 0.05; 0.99 air, 0.6 water (`:351-363`) | `Arrow.java:35-37, 55-58` from profile ARROW 0.05 / 0.99 / 0.6; `selenium$wasInWater` guard | INFO |
| block clip | `rayTrace(…, false, true, false)`: ignores blocks without a collision box, not fluids | `ClipContext.Block.COLLIDER`, `Fluid.NONE` | INFO |
| entity candidates | box `grow(1)` along motion; `entity.ad()`; shooter after `as ≥ 5`; margin 0.3; nearest hit point wins | `findHitEntities` → `getManyEntityHitResult(…, box.expandTowards(mot).inflate(1), canHitEntity, 0.3F, …)` (`AA:645-648`), sorted by `distanceToSqr(entity.position())` (`:316`) | E3.3 LOW |
| who can be hit | creative (`abilities.isInvulnerable`) and PvP/team-protected players → `mop = null` (`EA:219-224`); vanished | `canHitEntity` (`AA:651-655`, `PJ:534-549`): `canBeHitByProjectile` = alive && pickable (spectators excluded, creative **included**), `canHarmPlayer`, vanish; owner: `leftOwner ‖ …` | E3.1 LOW |
| shooter immunity | `as` counter: 5 ticks, reset to 0 on bounce (`EA:291`) | `selenium$leftOwnerTickCounter` ≥ 5 feeds `isOutsideOwnerCollisionRange` (`AA:657-660`) but only while `leftOwner` is false (`PJ:172-177`); the counter reset on hit (`AA:337`) does not clear the latch | E3.2 LOW |
| in-ground / despawn | block identity check, `arrowDespawnRate` 1200, `shake` 7 | `shouldFall` (no collision → `startFalling`, random ×0.2, counter reset `AA:400-409`), `life ≥ arrowDespawnRate` (`:435`) | INFO |

Fix E3.1: in `AbstractArrow#canHitEntity` (legacy profile) also require `!(entity instanceof Player p && p.getAbilities().invulnerable)`.
Fix E3.2: where `selenium$leftOwnerTickCounter = 0` is set, also clear `leftOwner`/`leftOwnerChecked`.

### E4 — Damage

| Item | 1.8 `EA:255-300` | Selenium `AA:476-570` | verdict |
|---|---|---|---|
| base | `k = ceil(|mot| × damage)`, `damage = 2.0` (`EA:24`) | `ceil(|mot| × baseDamage 2.0)` (`:72-74, 487`) | INFO |
| Power | `damage += 0.5·lvl + 0.5` at launch (`ItemBow.java:37-41`) | `modifyDamage(firedFromWeapon)` with Power `AddValue(perLevel(1.0, 0.5))` (`Enchantments.java` POWER) applied to `arrowDamage` before the speed multiply (`:484-486`) | INFO |
| crit | `k += nextInt(k/2 + 2)` when critical and `random-arrow-damage` | `dmgIncrease = nextInt(damage/2 + 2)` (`:502-505`) | INFO |
| Flame | arrow `setOnFire(100)` s (2000 ticks); victim 5 s unless Enderman or PvP off (`EA:262`) | `PROJECTILE_SPAWNED Ignite(100)`; victim `igniteForSeconds(5)` (`:514-521`); PvP-off victims are never hit (`canHarmPlayer`) | INFO |
| Punch | report D, D6 | `doKnockback` | INFO (resistance scaling: D10) |
| arrow count, sound, remove | `o(bv()+1)`, `random.bowhit`, `die()` (not for Enderman) | `setArrowCount + 1`, sound, `discard` when pierce 0 | INFO |
| bounce on rejected hit | `mot × −0.1`, `yaw += 180`, `as = 0` (`EA:285-291`) | `deflect(REVERSE, …, 0.2)` → `mot × −0.5 × 0.2 = −0.1`, yaw `+ 170..190` (`ProjectileDeflection.java:11-17`), fire ticks restored, counter reset | INFO (rotation noise is cosmetic) |
| PandaSpigot `0083` | 250 ms repeated crit guard on the *shooter's* jump | same guard in Paper (report 00, §4) | INFO |

### E5 — Shooter velocity

`PJ:236` adds `source.getKnownMovement()` only when `inheritShooterVelocity` (legacy false); bows, throwables and the hook all go through
`selenium$shootFromRotation` or their own legacy constructor; dispensers call `shoot` directly on both. 1.8 never added shooter motion. INFO.

### E6 — Ammo, pickup, despawn

`ProjectileWeaponItem.java:136-146` `useAmmo`: creative (`hasInfiniteMaterials`) or Infinity (`AMMO_USE SetValue(0)`) → no consumption and
`CREATIVE_ONLY` pickup (1.8 `fromPlayer = 2`, `ItemBow.java:74-78`); despawn `arrow-despawn-rate` 1200 on both; Paper's
`creativeArrowDespawnRate`/`maxArrowDespawnInvulnerability` are extra knobs at vanilla defaults. INFO.

### E7 — Skeleton ranged attack

1.8 `$P/EntitySkeleton.java:230-253`: `EntityArrow(world, this, target, 1.6, 14 − difficulty·4)` (target constructor `EA:46-70`: spawn at
`eye − 0.1` one block toward the target, aim with `d3 × 0.2` lift), damage `f·2 + gaussian·0.25 + difficulty·0.11`, Power/Punch/Flame from the bow,
wither skeletons always flame. Selenium `AbstractSkeleton.java:176-208` + `ProjectileUtil.java:296-301` + `AA:801-803`: spawn at the eye (no
forward offset, no −0.1), `shoot(xd, yd + dist·0.2, zd, 1.6, uncertainty)`, damage `power·2 + triangle(difficulty·0.11, 0.57425)`. LOW (mobs).

### E8 — Release and slot change

Release through `RELEASE_USE_ITEM` and the slot-change cancel are the sword-block path audited before (context §4: "slot change stops
blocking" = `stopUsingItem`, no shot; 1.8 `EntityHuman#t_` item-identity check). Drawing while hungry is allowed on both. INFO.

### E9 — Activation range and chunk loading

`io/papermc/paper/entity/activation/ActivationRange.java:92-110`: `ThrowableProjectile` and `AbstractHurtingProjectile` are always active;
`:230-242`: a flying `AbstractArrow` gets a 1-tick immunity window every tick, i.e. it always ticks; only in-ground arrows go inactive (1.8
`EA:27-35` `inactiveTick` counted despawn the same way). Pufferfish `projectile.max-loads-per-tick/per-projectile` only limit *loading*
unloaded chunks; nothing freezes projectiles in loaded chunks. INFO.

## 3. Needs in-game measurement

V5 (base knockback with arrows), V18 (arrow trajectory/damage histograms; E2.1 before and after the fix), new V26: arrow bounce then
self-hit timing (E3.2).

## 4. Facts relied on

1.8: `$P/ItemBow.java:15-90`; `EA:20-135, 135-300, 330-375`; `$P/EntitySkeleton.java:230-260`; `$P/EntityProjectile.java:35-60`.
Selenium: `BowItem.java:1-100`; `ProjectileWeaponItem.java:43, 136-146`; `PJ:143-152, 160-240, 293-312, 460-474, 534-549`; `AA:72-150, 228-345, 392-409, 435, 476-583, 636-661, 801-803`;
`Arrow.java:26-66`; `ProjectileUtil.java:31-44, 94-116, 161-163, 296-301`; `ProjectileDeflection.java:11-17`; `Enchantments.java` POWER/FLAME/INFINITY/PUNCH rows;
`AbstractSkeleton.java:176-208`; `ActivationRange.java:92-110, 230-242`; `Entity.java:2620-2622`; `Player.java:1859-1861`; `LivingEntity.java:4139-4141`;
`BuiltinCombatProfiles.java:29-30`.

## 5. Out of scope / handed to other areas

- **A1**: eye height while sneaking changes the arrow spawn height. **D6/D10**: Punch and resistance. **C**: arrow damage intake, Projectile Protection.
- **F**: the same `getMovementToShoot` noise (E2.1) applies to snowballs, eggs, pearls, potions and XP bottles.
- **N5/N8**: spectral and tipped arrows, crossbows, piercing (own gameplay; only `getPierceLevel() > 0` branches differ).
- **L**: arrow tracking/interpolation packets.
