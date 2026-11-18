# Audit report C: damage intake and mitigation (victim side)

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area C.
Context: `HANDOFF_NOTES.md` (§4 facts cited, not re-derived). `$R` = `work/selenium/selenium-server/src/minecraft/java`,
`$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`, `LE` = `$R/net/minecraft/world/entity/LivingEntity.java`,
`SP` = `$R/net/minecraft/server/level/ServerPlayer.java`. Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| C5.1 | `lastHurt` after a blocked hit | **HIGH** | Selenium stores the post-blocking (and post-hard-hat) amount in `lastHurt` but compares new hits against the raw amount; 1.8 used the raw amount for both. Every spam click during the 10-tick window after a blocked hit lands as an extra partial hit. |
| C6.1 | Damage exhaustion | **MEDIUM** | Every armor-affected damage type costs 0.1 exhaustion on Selenium, 0.3 on 1.8. Hunger drains three times slower in fights. |
| C8.1 | Respawn protection | **MEDIUM** | `selenium$invulnerableTickTime` is never reset and Paper reuses the `ServerPlayer` on respawn, so the 60-tick spawn invulnerability only exists on the first join. The first audit's S5 fix is ineffective after any death. |
| C9.1 | Sprint flag survives death | LOW | Nothing clears `isSprinting` on respawn (object reuse); a player who died while sprinting respawns "sprinting" server-side until the client toggles it. |
| C1.1 | Armor above 25 | LOW | `damage × (25 − armor)/25` is unclamped; the modern `ARMOR` attribute allows 30 → negative damage heals. Only via attribute modifiers/commands. |
| C4.1 | Hard-hat helmet durability | LOW | `max(1, dmg/4)` vs 1.8 `(int)(dmg·4 + rand·dmg·2)` for anvils/falling blocks. |
| C11 | Easy-difficulty scaling | LOW | `min(d/2+1, d)` vs 1.8 `d/2+1`: mob damage below 2 differs (silverfish, small slime). |
| C1, C2, C3, C4, C7, C8, C9, C10 | armor, durability, EPF, chain order, zero damage, guards, death, animation | INFO | Verified identical, details below. |

## 2. Detailed rows

### C1 — Armor

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/EntityLiving.java:998-1007` `applyArmorModifier`: `if (!ignoresArmor) f = f × (25 − br()) / 25`; `br()` (`:978-994`, players `PlayerInventory#m()`) = sum of `ItemArmor.c` per worn piece; materials `$P/ItemArmor.java:170` leather {1,3,2,1}=7, chain {2,5,4,1}=12, iron {2,6,5,2}=15, gold {2,5,3,1}=11, diamond {3,8,6,3}=20 | `LE:2413-2422` `getDamageAfterArmorAbsorb`: `if (!BYPASSES_ARMOR)` → `CombatRules.getDamageAfterAbsorb` (`$R/.../CombatRules.java:9-27`, patch 0009): `selenium$armorFraction = damage × (25 − totalArmor) / 25`, returned as the damage; the toughness branch and `realArmor` clamp are dead; `modifyArmorEffectiveness` (Breach) only adds `clamp(x − armorFraction, 0, 1)` which is never positive → inert. `totalArmor = floor(ARMOR attribute)`; `ArmorMaterials.java:9-32` leather (1,2,3,1)=7, chainmail (1,4,5,2)=12, iron (2,5,6,2)=15, gold (1,3,5,2)=11, diamond (3,6,8,3)=20, netherite (3,6,8,3)=20 + toughness 3 (inert) + knockback resistance 0.1, copper (1,3,4,2)=10 | INFO; C1.1 LOW |

Per-slot values match 1.8 exactly (helmet/chest/legs/boots). Netherite continues the diamond row (recorded choice, N6); copper sits between
leather and gold (10). **C1.1**: 1.8's sum could not exceed 20; the modern attribute caps at 30, so `(25 − 30)/25` yields negative damage,
which `actuallyHurt` applies as healing. Fix: `Math.max(0, …)` in the Selenium branch of `getDamageAfterAbsorb`.

### C2 — Armor durability

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/EntityLiving.java:1130-1134`: `if (!ignoresArmor) damageArmor(event.getDamage() + BLOCKING + HARD_HAT)`; `$P/PlayerInventory.java:480-495`: `f /= 4; if (f < 1) f = 1`; every armor slot holding an `ItemArmor` | `LE:2640-2648` (`actuallyHurt`): `if (!BYPASSES_ARMOR) hurtArmor(original + INVULNERABILITY_REDUCTION + BLOCKING + FREEZING + HARD_HAT)`; `Player.java:799-806` → `doHurtEquipment(FEET, LEGS, CHEST, HEAD)` (`LE:2399-2411`): `(int) max(1, damage/4)`, items with `Equippable.damageOnHurt` and `canBeHurtBy(source)` | INFO |

Same divisor, minimum and slots; the amount is the post-blocking value in both (1.8 `event.getDamage()` is the raw or, in the window, the
difference, which the modern `INVULNERABILITY_REDUCTION` term reproduces). `canBeHurtBy` only matters for netherite (fire-immune): policy.

### C3 — Enchantment protection

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/EnchantmentManager.java:141-152`: sum per item of `EnchantmentProtection#a(level, source)` (`:36-44`: `f = (6 + lvl²)/3`; Protection `floor(f·0.75)` unless `ignoresInvulnerability`; Fire `×1.25` if `o()`; Feather `×2.5` if `== FALL`; Blast `×1.5` if `isExplosion`; Projectile `×1.5` if `a()`), clamp 0..25, `epf = ((k+1)>>1) + nextInt((k>>1)+1)`; `$P/EntityLiving.java:1023-1036` cap 20, `f × (25 − epf)/25`, skipped for starvation and when `f <= 0` | `LE:2424-2465` `getDamageAfterMagicAbsorb`: `BYPASSES_EFFECTS` (starve) → unchanged; `damage <= 0 → 0`; `BYPASSES_ENCHANTMENTS` (sonic_boom) → unchanged; `EnchantmentHelper.getDamageProtection` sums `DAMAGE_PROTECTION` lookup tables (`Enchantments.java:156-271` and `minecraft-patches/resources/data/minecraft/enchantment/*.json.patch`: protection 1,2,3,5,7,10,…; fire 2,4,6,9,12,…; feather 5,8,12,18,25,…; blast/projectile 3,5,7,11,15,…) with conditions `isNot(BYPASSES_INVULNERABILITY)` + `IS_FIRE` / `IS_FALL` / `IS_EXPLOSION` / `IS_PROJECTILE`; `CombatRules.selenium$getDamageAfterMagicAbsorb` (`:38-50`): `clamp((int) total, 0, 25)`, same `epf` formula, cap 20, `damage × (25 − epf)/25` | INFO |

Tables recomputed from 1.8's formula for levels 1-5 match every lookup value. Filter mapping: `o()` = {inFire, onFire, lava, fireball} ↔
`is_fire` (+ campfire, hot_floor, sulfur_cube_hot: no 1.8 counterpart); `== FALL` ↔ `is_fall` = {fall, ender_pearl, stalagmite}: 1.8 pearl
damage *was* `DamageSource.FALL` (`$P/EntityEnderPearl.java:75`), so Feather Falling applies to pearls on both; `isExplosion` ↔
`is_explosion`; `a()` (arrow, fireball, thrown) ↔ `is_projectile` (arrow, trident, mob_projectile, fireballs, wither_skull, thrown, wind_charge);
`indirect_magic` is in neither. The random source is `this.random` instead of 1.8's shared `EnchantmentManager.a`; same distribution.

### C4 — Modifier chain

| Step | 1.8 `$P/EntityLiving.java:1041-1115` | Selenium `LE:2476-2552` (`handleEntityDamage`) | verdict |
|---|---|---|---|
| window reduction | caller passes `f − lastDamage` | `INVULNERABILITY_REDUCTION` = `−lastHurt` applied first (`:2479-2490`) | INFO (C5) |
| freezing | n/a | `×5` only for `FREEZE_HURTS_EXTRA_TYPES` (striders/blazes): inert for players | INFO |
| hard hat | ANVIL/FALLING_BLOCK with helmet → `×0.75`; helmet damage `(int)(dmg·4 + rand·dmg·2)` (`:1124-1128`) | `DAMAGES_HELMET` (falling_anvil, falling_block, falling_stalactite) → `×0.75`; `hurtHelmet` → `doHurtEquipment(HEAD)` = `max(1, dmg/4)` (`Player.java:804-806`) | LOW (C4.1) |
| blocking | `(1+f)·0.5` if human, `!ignoresArmor`, blocking, `f > 0` (`:1067-1072`, multiplier 0.5 from `paper.yml`) | `BlocksAttacks` `DamageReduction(360, −0.5, 0.5)` with `bypassedBy = BYPASSES_ARMOR` (first audit B1/B2); `canBlockAttack` requires `damage > 0` (`LE:1667`) | INFO |
| armor | C1 | C1 | INFO |
| resistance | `!starvation && != OUT_OF_WORLD`: `f × (25 − 5(amp+1))/25`, no lower clamp (amp ≥ 5 → negative) | `!BYPASSES_EFFECTS && !BYPASSES_RESISTANCE (out_of_world, generic_kill)`: same, `max(…, 0)` | INFO (Resistance VI+ only via commands) |
| magic | C3 | C3 | INFO |
| absorption | `max(f − max(f − absorption, 0), 0)` | identical | INFO |
| apply | `EntityDamageEvent`; exhaustion `getExhaustionCost()` when `f != 0`; `setHealth(h − f)`; `combatTracker` | `actuallyHurt` (`LE:2600-2690`): event; `dmg > 0` → `causeFoodExhaustion(source.getFoodExhaustion())`, `recordDamage`, `setHealth`; `Player#actuallyHurt` delegates (`Player.java:808-813`) | INFO (amounts: C6.1) |

### C5 — Partial hits inside the window

| 1.8 `$P/EntityLiving.java:732-751` | Selenium `LE:1483-1533` | verdict |
|---|---|---|
| `if (noDamageTicks > max/2) { if (f <= lastDamage) return false; d(source, f − lastDamage); lastDamage = f; flag = false } else { d(source, f); lastDamage = f; noDamageTicks = max; hurtTicks = 10 }` — `f` is the **raw** incoming damage in every comparison and assignment | `if (damageCooldownTime > dur/2) { if (damage <= lastHurt) return false; event = handleEntityDamage(source, damage, lastHurt); damage = BASE + BLOCKING + FREEZING + HARD_HAT; actuallyHurt(finalDamage); lastHurt = damage; } else { … lastHurt = damage; cooldown; hurtTime 10 }` — the comparison uses the raw `damage` (`:1483`, blocking is only dry-run before it, `:1458-1461`) but **`lastHurt` receives the post-blocking/post-hard-hat amount** (`:1500-1503`, `:1513-1516`, `computeAmountFromEntityDamageEvent` `:2555-2563`) | **HIGH** |

The TODO at `LE:1508` is resolved for the reduction itself: Paper's `INVULNERABILITY_REDUCTION` subtracts `lastHurt` before the chain
(`LE:2479-2490`), which is exactly `d(source, f − lastDamage)`. The stored value is the bug. Worked example, diamond sword (7) against a
block-hitting victim: hit 1 while blocking → blocking modifier −3, `lastHurt = 4` (1.8: 7). Any further click within the next 10 ticks with
the same sword: Selenium `7 > 4` → partial hit of `7 − 4 = 3` → blocking `(1+3)/2 = 2` → armor → health lost, no knockback/animation; 1.8
`7 <= 7` → rejected. Repeated while the victim keeps blocking, so block-hitting takes measurably more damage on Selenium. Hard-hat has
the same defect (anvils only).

**Fix (patch, `LivingEntity#hurtServer`).** Store `this.lastHurt = originalDamage` in both branches when the victim's profile is legacy
(1.8 semantics). For the modern profile make both sides consistent with vanilla (compare and store the post-blocking amount) or leave
Paper's behaviour; either way add the profile flag `comparesRawDamageInWindow` (legacy true). Verify with V7 extended: blocked hit followed by
spam clicks inside the window; expected extra damage 0 on both servers.

### C6 — Damage source properties

Mapping of every 1.8 source (`$P/DamageSource.java:3-17, 25-52`; `setIgnoreArmor()` also sets exhaustion 0; `m()` starvation sets 0; default 0.3)
to the modern type (`$R/../resources/data/minecraft/damage_type/*.json`, tags under `tags/damage_type/`):

| 1.8 source | flags | modern type | tags | exhaustion 1.8 → Selenium |
|---|---|---|---|---|
| `player`, `mob` | entity; `mob` scales (`EntityDamageSource.java:r()` living non-player) | `player_attack`, `mob_attack` | – ; scaling `when_caused_by_living_non_player` | 0.3 → **0.1** |
| `arrow` | projectile `b()` | `arrow` | `is_projectile` | 0.3 → **0.1** |
| `thrown` (snowball, egg, pearl, hook, exp bottle) | projectile | `thrown` | `is_projectile` | 0.3 → **0.1** |
| `fireball`/`onFire` (ghast) | projectile, fire | `fireball`, `unattributed_fireball` | `is_projectile`, `is_fire` | 0.3 → **0.1** |
| `indirectMagic` (potions) | ignoresArmor, magic | `indirect_magic` | `bypasses_armor` | 0 → 0 |
| `thorns` | entity, magic, thorns flag | `thorns` | – | 0.3 → **0.1** |
| `explosion`, `explosion.player` | scales, explosion | `explosion`, `player_explosion` | `is_explosion`, `no_knockback`; scaling `always` | 0.3 → **0.1** |
| `inFire`, `lava` | fire (`setExplosion()` is the fire flag `u`) | `in_fire`, `lava` | `is_fire`, `no_knockback` | 0.3 → **0.1** |
| `onFire` | ignoresArmor, fire | `on_fire` | `bypasses_armor`, `is_fire`, `no_knockback` | 0 → 0 |
| `lightningBolt`, `cactus`, `anvil`, `fallingBlock` | plain | `lightning_bolt`, `cactus`, `falling_anvil`, `falling_block` | `no_knockback` (lightning, cactus); `damages_helmet` (anvil, block) | 0.3 → **0.1** |
| `inWall`, `drown`, `fall`, `generic`, `magic`, `wither` | ignoresArmor | `in_wall`, `drown`, `fall`, `generic`, `magic`, `wither` | `bypasses_armor`, `no_knockback`; drown `no_impact` | 0 → 0 |
| `starve` | ignoresArmor, starvation | `starve` | `bypasses_armor`, `bypasses_effects`, `no_knockback` | 0 → 0 |
| `outOfWorld` | ignoresArmor, ignoresInvulnerability | `out_of_world` | `bypasses_armor`, `bypasses_invulnerability`, `bypasses_resistance` | 0 → 0 |
| pearl landing = `FALL` | ignoresArmor | `ender_pearl` | `bypasses_armor`, `is_fall` | 0 → 0 |

Flag ↔ tag equivalences hold for every 1.8 source: `ignoresArmor` ↔ `bypasses_armor` (modern adds cramming, fly_into_wall, dragon_breath,
freeze, stalagmite, sonic_boom, outside_border, generic_kill: no 1.8 counterpart), `ignoresInvulnerability` ↔ `bypasses_invulnerability`,
`isStarvation` ↔ `bypasses_effects`, scaling ↔ `scaling`. **C6.1**: all 0.3-cost sources are 0.1 on Selenium (vanilla changed it in 1.11).
With 1.8's 0.3 a fight of 20 hits taken costs 6 exhaustion (1.5 food points); on Selenium 2. Fix (datapack, preferred order): add
`minecraft-patches/resources/data/minecraft/damage_type/<type>.json.patch` setting `"exhaustion": 0.3` for player_attack, mob_attack,
mob_attack_no_aggro, arrow, thrown, trident, spear, mace_smash, fireball, unattributed_fireball, wither_skull, mob_projectile, spit, sting,
thorns, explosion, player_explosion, in_fire, lava, lightning_bolt, cactus, falling_anvil, falling_block, falling_stalactite, hot_floor,
campfire, sweet_berry_bush, fireworks, wind_charge, bad_respawn_point, sulfur_cube_hot, dry_out. Selenium has no damage-type overrides yet
(`minecraft-patches/resources/data/minecraft/` only holds `enchantment`). Area I owns the hunger-side verdict.

### C7 — Zero and negative damage

`LE:1452-1456` clamps `damage < 0 → 0` (1.8 had no clamp; negative values only from plugins). Zero outside the window: `handleEntityDamage` →
`actuallyHurt` with `dmg = 0`: `dmg > 0 ‖ !human` false → the non-blocking `else` returns true (`LE:2680-2683`) → `ignoresZeroDamageHits` false →
`lastHurt = 0`, cooldown, `hurtTime = 10`, `markHurt`, knockback (`:1516-1551`). 1.8: `d()` with `f = 0` skips exhaustion/health but returns
true (`:1108-1116`), then cooldown and knockback. Inside the window `0 <= lastHurt` rejects on both. INFO.

### C8 — Guards

| Guard | 1.8 | Selenium | verdict |
|---|---|---|---|
| invulnerable entity flag | `isInvulnerable(source)` | `Entity#isInvulnerableToBase` (`LE:5000-5002` + enchantment immunity) | INFO |
| spawn invulnerability | `$P/EntityPlayer.java:44` `invulnerableTicks = 60` on construction, `:228` decrement, `:520-523` exempt fall-with-pvp and OUT_OF_WORLD | `SP:725-736` counter, `:1831-1841` `selenium$isSpawnInvulnerableTo`: `< spawnInvulnerabilityTicks (60)`, exempt `BYPASSES_INVULNERABILITY` and fall-with-pvp | INFO on join; **MEDIUM** on respawn (C8.1) |
| creative | `abilities.isInvulnerable && !ignoresInvulnerability` (`$P/EntityHuman.java:767`) | `Player.java:715` same with `BYPASSES_INVULNERABILITY` | INFO |
| pvp / teams (attacker player or arrow shooter) | `$P/EntityPlayer.java:525-539` `a(EntityHuman)` = pvpMode && teams | `SP:1310-1314` `canHarmPlayer` (`:1328-1334` pvp && `doTeamsAllowDamage`) for `Player` and `AbstractArrow` owner | INFO (other projectiles unguarded on both) |
| dead, sleeping | `getHealth() <= 0`; wake up | `isDeadOrDying`; `stopSleeping` (`LE:1440-1450`) | INFO |
| client not loaded, changing dimension, cramming | n/a | `SP:1827-1829` | INFO (ViaBackwards sends `PLAYER_LOADED` at once; cramming off) |
| difficulty | `r()` living non-player: peaceful 0, easy `f/2+1`, hard `×1.5` (`$P/EntityHuman.java:778-790`) | `scalesWithDifficulty()`: peaceful cancel, easy `min(f/2+1, f)`, hard `×1.5` (`Player.java:725-737`) | LOW (C11) |

**C8.1.** `PlayerList.java:611` `ServerPlayer player = serverPlayer; // Paper - TODO - recreate instance`: the same object respawns.
`ServerPlayer#reset()` (`SP:3200-3238`) resets health, fire, fall, food, effects, XP, velocity, combat tracker, arrows, but **not**
`selenium$invulnerableTickTime` (only assigned at `SP:725` and incremented at `:736`). After the first 60 ticks of the session the
counter stays above the threshold forever, so a respawning player is only protected until ViaBackwards' immediate `PLAYER_LOADED`. 1.8
constructed a fresh `EntityPlayer` with `invulnerableTicks = 60` for every respawn. Fix: `this.selenium$invulnerableTickTime = 0` in
`ServerPlayer#reset()` (patch 0003). Verify with V11.

### C9 — Death and respawn

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| death in the same call | `:808-814` `if (health <= 0) die(source)` | `LE:1553-1560` `isDeadOrDying → checkTotemDeathProtection → die` | INFO (totem: N3) |
| XP | `$P/EntityHuman.java:1606-1612` `min(level·7, 100)` unless keepInventory; `alwaysGivesExp` true | `Player.java:1806-1808` same, plus `!isSpectator`; `isAlwaysExperienceDropper` | INFO |
| drops, `motY = 0.1`, size | `$P/EntityHuman.java:466-478` | `Player#die` (vanilla) | INFO |
| fields reset on respawn | new `EntityPlayer`: everything; `reset()` (`$P/EntityPlayer.java:1234-1262`) for the CraftBukkit copy | same object; `reset()` list above; `restoreFrom` (`SP:2242-2275`) copies abilities/attributes/inventory/XP. Not reset: `damageCooldownTime`, `lastHurt`, `hurtTime` (all ≤ 20 ticks, expire during the death screen), `selenium$invulnerableTickTime` (C8.1), sprint flag (C9.1), `noActionTime` | see C8.1, C9.1 |

**C9.1.** `grep setSprinting(` over `Player`, `ServerPlayer`, `LivingEntity`, `Entity`, `PlayerList`: no call on death or respawn
(`PlayerList.java:632` clears only shift). A 1.8 client resets its own sprint state on respawn and only sends `START_SPRINTING` when it
sprints again, so until then the server-side flag (sprint extra knockback, +30 % speed in the replay) stays stale. Fix: `setSprinting(false)`
next to `setShiftKeyDown(false)` in `PlayerList#respawn`. Needs in-game confirmation (new V24: die while sprinting, respawn, get hit by/hit a bot).

### C10 — Animation, timers, sound

`hurtTime = hurtDuration = 10` only on full hits (`LE:1530-1531`; 1.8 `:751`); `broadcastDamageEvent` only on full hits and not for shield
blocks (`LE:1538-1543`; 1.8 `broadcastEntityEffect(2)` when `flag`); `markHurt` unless `NO_IMPACT`/shield (`:1544-1546`; 1.8 `ac()` unless
DROWN); hurt sound only when `tookFullDamage` (`:1562`; 1.8 `:819-827`); `setLastHurtByPlayer(player, 100)` (`LE:1740`; 1.8 `:775-776`
`lastDamageByPlayerTime = 100`); tamed wolf attribution identical. INFO. The modern `ClientboundDamageEventPacket` carries the source
position; ViaBackwards turns it into the 1.8 entity status (client side, not audited).

### C11 — Difficulty scaling

Identical trigger (`EntityDamageSource#r()` = living non-player ↔ `scaling: when_caused_by_living_non_player`; explosions `q()` ↔ `always`).
Easy differs for mob damage below 2: 1.8 `d/2 + 1` raises a 1-damage silverfish hit to 1.5, Selenium `min(d/2+1, d)` keeps 1. LOW; only
Survival Games-style modes with mobs. Fix: profile flag or drop the `min` under legacy in `Player#hurtServer`.

## 3. Needs in-game measurement

| Row | Scenario |
|---|---|
| C5.1 | V7 extended: blocked hit then spam clicks within 10 ticks; damage taken must be identical on both servers |
| C6.1 | V9/V10 hunger scenarios (area I) with 20 hits taken |
| C8.1 | V11: respawn, hit within 3 s |
| C9.1 | new V24 (sprint flag after respawn) |
| C1/C3 | V8 armor/EPF distribution (N ≥ 200) |

## 4. Facts relied on

1.8: `$P/EntityLiving.java:711-830, 978-1140, 1150-1160`; `$P/EntityHuman.java:466-478, 764-805, 833-839, 858-882, 1606-1618`;
`$P/EntityPlayer.java:44, 226-230, 516-553, 1234-1262`; `$P/EnchantmentManager.java:141-152`; `$P/EnchantmentProtection.java:36-44`;
`$P/DamageSource.java` (all), `$P/EntityDamageSource.java`, `$P/EntityDamageSourceIndirect.java`; `$P/ItemArmor.java:170`; `$P/PlayerInventory.java:480-495`;
`$P/EntityEnderPearl.java:75`; `$P/Entity.java:1166-1168`.
Selenium: `LE:1440-1620, 1667, 1740-1745, 1836, 1862-1905, 1946-1975, 2385-2690, 5000-5002`; `Player.java:695-747, 799-813, 1806-1808`;
`SP:725-736, 1305-1334, 1820-1841, 2242-2275, 3200-3238`; `$R/.../PlayerList.java:599-661`; `CombatRules.java` (all); `EnchantmentHelper.java:172-178`;
`Enchantments.java:156-271`; `ArmorMaterials.java:9-32`; `DamageSources.java`; `damage_type/*.json`, `tags/damage_type/*.json`;
`minecraft-patches/resources/data/minecraft/enchantment/*.json.patch`; `Entity.java:2523-2525`.

## 5. Out of scope / handed to other areas

- **I**: C6.1's hunger verdict and the datapack override list; **O**: no config owns exhaustion per type.
- **B**: attacker-side composition (crit, enchant bonus, thorns chance); **B12** mob damage values.
- **D**: knockback after partial hits (none on both) and the explosion damage factor (report D, D8.1).
- **M**: respawn flow fields beyond combat (`noActionTime`, container), profile re-application on respawn (`selenium$refreshDetails`).
- **N3**: totem of undying in the death path; **N6**: netherite fire-immune armor durability.
- **J**: fire/lava/fall sources use the mapping table above.
