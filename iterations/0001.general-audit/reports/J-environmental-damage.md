# Audit report J: fire, lava, fall and environmental damage

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area J.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`E` = `$R/net/minecraft/world/entity/Entity.java`, `LE` = `$R/net/minecraft/world/entity/LivingEntity.java`, `PE` = `$P/Entity.java`, `PL` = `$P/EntityLiving.java`.
Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| J1.1 | Fall damage rounding | **MEDIUM** | `floor(fallDistance + 1e-6 − 3)` vs 1.8 `ceil(fallDistance − 3)`: every non-integer fall does one point less (4.5 blocks: 1 vs 2). |
| J1.2 | Fall distance reset on upward motion | LOW | A move packet with positive y resets `fallDistance`; 1.8 only reset it on landing, water and ladders. |
| J5.1 | Air refill | LOW | `+4` per tick out of water vs 1.8 instant refill to 300. |
| J3, J4, J6, J7, J8 | fire ticks, fire/lava contact, suffocation/void/cactus, explosions, exotic sources | INFO | Verified identical; the "1.9 fire change" TODO is resolved (nothing differs at `maxFireTicksPerContact = 1`). |

## 2. Detailed rows

### J1 — Fall damage

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| accumulation | `PE:873-888` `a(d0, onGround, block, pos)` from `move()` with the client delta (`$P/PlayerConnection.java:431`): `d0 < 0 → fallDistance −= d0`; on ground → `block.fallOn` / `e(fallDistance, 1.0)`, reset | `E:2118-2140` `checkFallDamage(ya, onGround, …)` from `doCheckFallDamage` (`ServerGamePacketListenerImpl.java:1779`): `!isInWater && ya < 0 → fallDistance −= ya`; on ground → `fallOn` (`Block.java:554-557`, reduction 0 by default) | INFO |
| formula | `PL:946-950` `i = ceil((f − 3 − jumpBoost) × f1)` | `LE:2360-2368` `floor((fallDistance + 1e-6 − SAFE_FALL_DISTANCE 3 − jumpBoost) × modifier × FALL_DAMAGE_MULTIPLIER 1)` | **J1.1 MEDIUM** |
| resets | water (`PE:922-926` `fallDistance = 0` when in water), ladder (`PL:1407`), teleport (report A, A6.5), lava `×0.5` (`PE:361`) | water (`E:1227`), climbable (`LE:3389`), lava `×0.5` (`E:941`), **and `movedUpwards → resetFallDistance()`** (`ServerGamePacketListenerImpl.java:1781-1783`) | J1.2 LOW |
| flying / creative | `EH:1459-1465` `!abilities.canFly` | `Player.java:1606-1616` `abilities.mayfly` | INFO |
| Jump Boost | `−(amp+1)` | `SAFE_FALL_DISTANCE +1/level` (report H, H2) | INFO |
| source | `FALL`: armor bypass, Feather Falling, exhaustion 0 | `fall` type tags (report C, C6) | INFO |

**J1.1.** Fall distances are sums of per-tick y deltas, so landing values are almost never integers. A player knocked off a 2-block ledge
after a jump arc lands with `fallDistance ≈ 3.3..3.8`: 1.8 deals 1, Selenium 0; a 4.5-block drop deals 2 vs 1. Fix (patch, profile flag
`roundsFallDamageUp`, legacy true): use `Mth.ceil(baseDamage × …)` without the `1e-6` term in `calculateFallDamage`. V6 measures 5/10/23 blocks
and should add a 4.5-block case.

### J2 — Fall damage source

Shared with C3/C6: `fall` is in `bypasses_armor`, `is_fall`, `no_knockback`, exhaustion 0; Protection and Feather Falling apply. INFO.

### J3 — Fire ticks

| Item | 1.8 `PE:338-372, 408-420` | Selenium `E:920-952, 1057-1093`, `LE:4993` | verdict |
|---|---|---|---|
| per tick | `fireTicks > 0`: fire-proof `−4` (floor 0); else `% 20 == 0 → BURN 1`, `−1` | `fireImmune → clearFire`; else `% 20 == 0 && !isInLava → on_fire 1`, `−1` | INFO (lava skips the 1-point burn, which 1.8's i-frames rejected anyway after the 4-point lava hit) |
| ignite | `setOnFire(s)`: `j = s × 20`, Fire Protection `j −= floor(j × lvl × 0.15)`, only if `fireTicks < j` | `igniteForSeconds → igniteForTicks`: `LE:4993` `ceil(ticks × BURNING_TIME)` (Fire Protection `−0.15/level`, `Enchantments.java:186-190`), only if `remainingFireTicks < ticks` (`E:1075-1081`) | INFO (ceil vs floor on the reduction: ±1 tick) |
| wet | `move()`: wet and burning → sound, `fireTicks = −maxFireTicks`; `PL:217-219` `U() → extinguish` | `applyEffectsFromBlocks` `isInRain → clearFire` (`E:1480-1482`), `LE` base tick `extinguishFire` in water/rain (`E:1546-1551`) | INFO |
| fire-immune ticks | `maxFireTicks = 1` (`PE:178`); leaving fire → `fireTicks = −1` (`PE:792-793`) | `getFireImmuneTicks()` 1; `!isOnFire && !wasIgnitedThisTick → −1` (`E:1489-1491`) | INFO |

The TODO about a "1.9 fire extinguish chance" has no counterpart in the code: the only 1.9+ additions in this path are `BURNING_TIME` (which
reproduces 1.8's Fire Protection reduction) and the lava exclusion. Nothing to neutralise. INFO.

### J4 — Fire block and lava contact

| 1.8 `PE:773-799` (`move`) | Selenium `BaseFireBlock.java:140-160` (`fireIgnite`, patch 0003) | verdict |
|---|---|---|
| inside a fire/lava block: `burn(1)` (`FIRE` 1, i-frame gated) every tick; if not wet: `++fireTicks`; `fireTicks <= 0 → combust event 8 s → setOnFire`, else `setOnFire(8)` | `if (fireTicks < 0) fireTicks += 1; else if (ServerPlayer) fireTicks += selenium$nextInt(1, maxFireTicksPerContact (1))`; `fireTicks >= 0 → combust event 8 s → igniteForSeconds`; `in_fire` damage 1 after ignite | INFO |

Entry sequence from `−1`: both reach 0 on the first contact tick, ignite to 160, and take 1 damage; while standing in fire both hover at
~160 (`+1` per contact, `−1` per base tick, re-ignite does not extend). Lava: `PE:380-400` `LAVA 4` + `setOnFire(15)`; `E:1034-1058` `lava 4`
+ `igniteForSeconds(15)`. Soul fire (damage 2) and campfires: post-1.8, INFO.

### J5 — Drowning

| Item | 1.8 `PL:190-215, 319-323` | Selenium `LE:471-491, 630-644` | verdict |
|---|---|---|---|
| condition | `a(Material.WATER)` at `locY + getHeadHeight()` (`PE:989-997`), not water-breathing, not creative | `isEyeInFluid(WATER)` at the eye (report A, A1 for the sneaking height), `canBreatheUnderwater`, water breathing, creative | INFO |
| decrement | `j(air)`: Respiration `nextInt(lvl+1) > 0 → keep` else `−1` | `decreaseAirSupply`: `OXYGEN_BONUS` (Respiration `+1/level`, `Enchantments.java:297`) `nextDouble() >= 1/(bonus+1) → keep` | INFO (same `lvl/(lvl+1)`) |
| damage | `air == −20 → 0`, `DROWN 2` | same | INFO |
| refill | `setAirTicks(300)` at once when not in water | `increaseAirSupply` `+4` per tick (`LE:642-644`) | **J5.1 LOW** |

Fix J5.1: under the legacy profile return `getMaxAirSupply()` from `increaseAirSupply`.

### J6 — Suffocation, void, cactus

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| suffocation | `inBlock()` 8 sample points around the eye (`PE:1486-1507`), `STUCK 1` (`PL:179`) | `isInWall()` eye-centred box `0.8 × width`, 1e-6 tall (`E:3100-3115`), `in_wall 1` (`LE:459-460`); Pufferfish `enable-suffocation-optimization` skips the check on ticks where it cannot change (`pufferfish$shouldCheckForSuffocation`) | INFO (optimisation claims vanilla-equivalent timing; suffocation traps are not combat) |
| void | `locY < −64 → O()` 4 per tick (`PE:363-365`, `PL` `O()`) | `checkBelowWorld` (`E:975-984`): `y < minY + voidDamageMinBuildHeightOffset (−64)` → `fellOutOfWorld` × `getVoidDamageAmount` (4) (`LE:2856-2858`) | INFO (same 64 blocks below the world floor) |
| cactus | `BlockCactus.java:88-91` `CACTUS 1` | `CactusBlock.java:119-129` `cactus 1` | INFO |
| nether ceiling | `nether-ceiling-void-damage` false | `netherCeilingVoidDamageHeight` disabled | INFO |

### J7 — Explosions, TNT, creepers

Damage factor and knockback: report D, D8.1 (MEDIUM, `× 7` vs `× 8` and no integer truncation) and D8.2. `fix-cannons`, `optimize-tnt-movement`,
`optimize-explosions` are off on both (report O). INFO here.

### J8 — Sources a 1.8 client cannot meet or that are trivially equal

Lightning (`$P/Entity.java:1805-1824`: 5 damage + fire 8 s, same in modern `thunderHit`), Wither effect (H1), dragon breath, freezing (powder snow
is not placeable from a 1.8 inventory unless given), stalagmites/dripstone, sweet berry bushes, magma (`hot_floor`), campfires, sulfur cubes:
all either absent from a 1.8 world or standard vanilla with no Selenium change; their tags are in the C6 table. INFO.

## 3. Needs in-game measurement

V6 (fall damage 5/10/23 plus a 4.5-block case before and after J1.1), V14 (fire ticks while standing in fire, burn-out timing), new V31: drown
and surface, count ticks to full air (J5.1).

## 4. Facts relied on

1.8: `PE:178, 338-372, 380-420, 773-799, 873-888, 922-926, 989-997, 1486-1507, 1805-1824`; `PL:172-240, 319-323, 946-990, 1407`; `$P/EntityHuman.java:1459-1465`;
`$P/BlockCactus.java:88-91`; `$P/PlayerConnection.java:431, 481`.
Selenium: `E:920-952, 975-984, 1034-1093, 1227, 1467-1495, 1546-1551, 2118-2165, 3100-3115`; `LE:388-410, 459-491, 630-644, 2293-2335, 2360-2368, 2856-2858, 3389, 4993`;
`Player.java:1606-1616`; `ServerGamePacketListenerImpl.java:1779-1790`; `BaseFireBlock.java:140-160`; `CactusBlock.java:119-129`; `Block.java:554-557`;
`Attributes.java:32-87`; `Enchantments.java:186-190, 297`; `work/selenium/paper-server/.../CraftWorld.java:191-213`.

## 5. Out of scope / handed to other areas

- **A1**: eye height affects `isEyeInFluid` and `isInWall` while sneaking. **A6**: fall distance across teleports.
- **C**: fall/fire/lava damage intake (armor bypass, EPF, exhaustion). **D8**: explosions. **H**: Fire Resistance, Jump Boost.
- **K**: hitbox dimensions used by `isInWall` and lava/fire block intersection.
