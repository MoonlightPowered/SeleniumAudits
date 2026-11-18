# Audit report B: melee damage composition (attacker side)

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area B.
Context: `HANDOFF_NOTES.md` (§4 facts cited, not re-derived). `$R` = `work/selenium/selenium-server/src/minecraft/java`,
`$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`, `PL` = `$R/net/minecraft/world/entity/player/Player.java`,
`EH` = `$P/EntityHuman.java`. Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| B9 | Attack exhaustion | **MEDIUM** | `spigotConfig.combatExhaustion` is 0.1 on Paper, 0.3 on 1.8; same family as C6.1 (damage-taken exhaustion). Profile should own it. |
| B7.1 | Thorns damage roll | LOW | `DamageEntity(1, 5)` draws a float in [1, 5) (mean 3); 1.8 drew an integer in {1,2,3,4} (mean 2.5). Thorns armor loses 2 durability on trigger and 0 otherwise; 1.8 3 / 1. |
| B8.1 | Hoe durability | LOW | Hoes carry `Weapon(2)` and lose 2 durability per hit; 1.8 hoes lost none. |
| B1–B6, B10–B13 | weapon table, crit, Strength/Weakness, Sharpness, Fire Aspect, sounds, cooldown removal, mobs, guards | INFO | Verified identical; recorded values below. |

## 2. Detailed rows

### B1 — Weapon damage table

Both servers add an item modifier (operation ADD_VALUE / 1.8 op 0) to a player base of 1.0 (`PL:221` `ATTACK_DAMAGE 1.0`; `EH:91`).

| Item | 1.8 modifier (`$P/ItemSword.java:15` `4 + c`, `$P/ItemTool.java:19` `f + c`, axe/pickaxe/spade `f` = 3/2/1 at `ItemAxe.java:11`, `ItemPickaxe.java:11`, `ItemSpade.java:11`; `c` = 0/1/2/3/0 for wood/stone/iron/diamond/gold, `$P/Item.java:746`; hoe none `$P/ItemHoe.java:7-12`) | Selenium modifier (`Items.java:1664-1712`: baseline + `ToolMaterial.attackDamageBonus`, `ToolMaterial.java:23-31` wood 0, stone 1, copper 1, iron 2, diamond 3, gold 0, netherite 4; `createSwordAttributes`/`createToolAttributes` `:62-75, 97-110`) | verdict |
|---|---|---|---|
| sword | 4 / 5 / 6 / 7 / 4 | baseline 4: wood 4, stone 5, **copper 5**, iron 6, diamond 7, gold 4, **netherite 8** | INFO (netherite = diamond + 1 ✓ policy; copper = stone tier) |
| axe | 3 / 4 / 5 / 6 / 3 | baseline 3: 3 / 4 / 4 / 5 / 6 / 3 / **7** | INFO |
| pickaxe | 2 / 3 / 4 / 5 / 2 | baseline 2: 2 / 3 / 3 / 4 / 5 / 2 / 6 | INFO |
| shovel | 1 / 2 / 3 / 4 / 1 | baseline 1: 1 / 2 / 2 / 3 / 4 / 1 / 5 | INFO |
| hoe | no modifier (total 1) | baselines 0/−1/−1/0/−2/−3/−4 cancel the bonus → modifier 0 (total 1) | INFO |

The totals a victim sees are modifier + 1 (1.8 diamond sword 8, as before the 1.9 "−1" change). Unchanged vanilla baselines would have
given swords 3 + bonus; the `Items` file patch sets 4, so the whole table is 1.8's.

### B2 — Critical hits

`PL:1033-1058`: `baseDamage = ATTACK_DAMAGE` (attribute incl. Strength/Weakness) `× baseDamageScaleFactor()` (1.0, `:1342-1345`) `+ getAttackDamageBonus`
(0 except mace); `magicBoost = getEnchantedDamage(…) − baseDamage` = `EnchantmentHelper.modifyDamage` on the weapon (`ServerPlayer.java:2987-2989`),
i.e. enchantment damage only; crit: `baseDamage *= criticalDamageMultiplier (1.5)`; `totalDamage = baseDamage + magicBoost`. 1.8 `EH:968-991`:
`f = ATTACK_DAMAGE`, `f1 = EnchantmentManager.a(weapon, monsterType)`, `if (flag && f > 0) f *= 1.5; f += f1`. Conditions `PL:1125-1134` =
`EH:985` (fall > 0, not on ground, not climbable, not in water, not blind (`isMobilityRestricted` = blindness, `PL:2191-2193`), not riding,
living target; sprint allowed by profile). Both exclude enchantment damage from the multiplier and include the Strength attribute. INFO.

### B3 — Strength / Weakness

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/MobEffectAttackDamage.java:9-12`: amount = `strengthEffectModifier (1.3) × (amp+1)` / `weaknessEffectModifier (−0.5) × (amp+1)`; registered operations 2 / 0 (`$P/MobEffectList.java:24, 37`); `PaperSpigotConfig.java:166-167` defaults | `MobEffects.java:43-47` Strength 1.3 `ADD_MULTIPLIED_TOTAL`, `:74-78` Weakness −0.5 `ADD_VALUE` (patch 0004); `MobEffect.java:207-210` `amount × (amplifier + 1)` | INFO |

Operation order `AttributeInstance.java:148-166` (add → multiply base → multiply total) is vanilla's since 1.6 and the same as 1.8's
`AttributeModifiable` (not re-quoted; verifier may confirm). Strength I + diamond sword: `(1 + 7) × 2.3 = 18.4` on both; Strength II `× 3.6`;
Weakness I `−0.5` flat. INFO.

### B4 — Sharpness / Smite / Bane

`Enchantments.java:605` Sharpness `AddValue(perLevel(1.25, 1.25))` and the datapack `sharpness.json.patch` (`base 1.25, per_level_above_first 1.25`);
Smite and Bane `perLevel(2.5)` (vanilla, `Enchantments.java` SMITE/BANE rows). 1.8 `$P/EnchantmentWeaponDamage.java:32-34` `lvl × 1.25`,
`lvl × 2.5` (undead/arthropod). Item scope: supported `#enchantable/sharp_weapon` = `#enchantable/melee_weapon` (swords, spears) + `#axes`;
primary `#enchantable/melee_weapon` → axes only through the anvil (1.8 `canEnchant` axe true, `:47-49`; table swords only). Spears get table
Sharpness (own gameplay, N5). INFO.

### B5 — Fire Aspect

| 1.8 `EH` | Selenium | verdict |
|---|---|---|
| `:996-1008`: if level > 0 and victim not burning → `EntityCombustByEntityEvent(1)` → `setOnFire(1)` (20 ticks) before the hit, `flag1 = true`; `:1088-1097` after a registered hit: combust event `j × 4` s → `setOnFire(j×4)` (only extends when shorter, `$P/Entity.java:408-416`, Fire Protection shortens); `:1102-1104` failed hit and `flag1` → `extinguish()` | `Enchantments.java` FIRE_ASPECT: `POST_ATTACK` ATTACKER→VICTIM `Ignite(perLevel 4.0)` with `isDirect(true)`; `Ignite.java:17-31` combust event → `igniteForSeconds(d, false)` → `igniteForTicks` extends only when shorter (`Entity.java:1075-1081`); runs from `itemAttackInteraction` → `doPostAttackEffectsWithItemSource` only after a registered hit (`PL:1086, 1198`) | INFO |

The 1.8 pre-ignition is invisible: on success it is overwritten by `j×4` seconds, on failure it is extinguished. Both re-ignite an already
burning victim to the full 80 ticks per level. Fire Protection's burn-time reduction exists on both (1.8 `setOnFire`; modern `BURNING_TIME`
attribute from `fire_protection`, `Enchantments.java:186-190`): area J.

### B6 — Knockback enchantment and sprint extra

Covered in report D, D4 (INFO).

### B7 — Thorns

| 1.8 `$P/EnchantmentThorns.java:21-43`, trigger `EnchantmentManager.a(victim, attacker)` from `EH:1065`, `$P/EntityArrow.java:287`, `EntityMonster` | Selenium `Enchantments.java` THORNS: `POST_ATTACK` VICTIM→ATTACKER, `randomChance(perLevel 0.15)`, `DamageEntity(1.0, 5.0, thorns)` (`DamageEntity.java:26-29` `Mth.randomBetween(random, 1, 5)` float), `ChangeItemDamage(2)`; iteration per thorns item `EnchantmentHelper.java:246-250` | verdict |
|---|---|---|
| per item: chance `nextFloat < 0.15 × lvl`; damage `1 + nextInt(4)` ∈ {1..4}; `damageEntity(thorns(wearer))`; item damage 3 on trigger, else 1 | per item: same chance; damage uniform float in [1, 5); item damage 2 on trigger, nothing otherwise | LOW (B7.1) |

Target is `damageSource.getEntity()` on both (shooter for arrows, any distance; no Paper distance check in `DamageEntity`). Knockback
on the attacker: report D, D3/D12 (both apply it). Thorns damage is armor-reduced on both (not `bypasses_armor`; 1.8 not `ignoresArmor`).
Fix for B7.1: no vanilla effect produces integers, so either accept (mean 3.0 vs 2.5) or register a Selenium `EnchantmentEntityEffect`
(`selenium:legacy_thorns`) used by a `thorns.json.patch`; durability can be matched by `ChangeItemDamage(3)` plus a second unconditional
`ChangeItemDamage(1)` effect without the chance condition (the 1.8 `else` branch means +1 always, +3 on trigger = net 3; see the 1.8 code: 3 *or* 1).

### B8 — Weapon durability

`ItemStack.java:757-777`: `hurtEnemy` → `postHurtEnemy` → `hurtAndBreak(weapon.itemDamagePerAttack())`; called from `itemAttackInteraction`
only when `wasHurt` (`PL:1082-1086`); swords `Weapon(1)` (`ToolMaterial.java:95`), tools `Weapon(2)` (`:60`), hoes also go through `tool()`
(`Item.java:505-508`) → `Weapon(2)`. 1.8: `ItemSword.java:34-37` `damage(1)`, `ItemTool.java:29-31` `damage(2)`, hoe none; all inside
`if (flag2)` (`EH:1080-1083`). INFO except B8.1 (hoes, LOW; fix: `Weapon(0)` for hoes in the `Items` file patch, or accept).

### B9 — Attack exhaustion

`PL:1088` `causeFoodExhaustion(spigotConfig.combatExhaustion)` after a registered hit; `work/selenium/paper-server/.../SpigotWorldConfig.java:428` default
**0.1**. 1.8 `EH:1100` with `SpigotWorldConfig.java:315` default **0.3**. MEDIUM together with C6.1 (report C): fix as a profile value
`attackExhaustion` (legacy 0.3, modern 0.1) used at `PL:1088` and `:1408`, leaving the Spigot option as a fallback; area I owns the hunger verdict.

### B10 — Sounds

Attack sounds gated by `playsAttackSounds` (false): `PL:1044, 1090, 1117, 1158-1165, 1299`. Hurt sound still plays: `LivingEntity.java:1562`
`playHurtSound` → `Player.java:609` `getHurtSound` (1.8 `EH:490-492` `game.player.hurt`). INFO.

### B11 — Cooldown, sweep, spin

`PL:1996` `getCurrentItemAttackStrengthDelay` → 0, `:2001` `cannotAttackWithItem` → false, `:2008` `getAttackStrengthScale` → 1.0, `:1137`
`isSweepAttack` → false, `:1342-1345` `baseDamageScaleFactor` → 1.0, `ATTACK_SPEED` base 80 (`:2263-2272`). `autoSpinAttack` damage path
(`:1033`) is trident Riptide (N5). INFO, unchanged since the first audit.

### B12 — Mob melee

`Mob.java:1622-1640`: `ATTACK_DAMAGE` attribute → `EnchantmentHelper.modifyDamage(weapon)` (Sharpness on held weapons, as 1.8
`EntityMonster.java:67-69`) → `hurtServer` → extra knockback (D5) → `weaponItem.hurtEnemy` → `doPostAttackEffects` (Fire Aspect `j × 4` s, 1.8 `:81-92`).
Values: zombie 3 (`zombie/Zombie.java:151`; `$P/EntityZombie.java:54`), zombified piglin 5 (`:85`; `EntityPigZombie.java:38`), enderman 7, blaze 6,
silverfish 1, endermite 2, guardian 6 — all equal; spider, cave spider and skeleton melee use the `Monster` default 2 on both. Zombie fire
on hit `difficulty × 0.3`, `2 × difficulty` s (`Zombie.java:344-359`; `$P/EntityZombie.java:224-238`) identical. Difficulty scaling: report C, C11. INFO.

### B13 — Guards

`PL:1017-1030` `PrePlayerAttackEntityEvent` (PandaSpigot `0091`) with `cannotAttack = !isAttackable() ‖ skipAttackInteraction` (1.8
`EH:958-966` `aD() && !l(this)`); `deflectProjectile` for redirectable projectiles (1.8 `EntityFireball#damageEntity` reflected fireballs the
same way); attacking while `isUsingItem` allowed (sword block coexists, context §4); creative attacks allowed, spectators stopped in
`handleAttack` (context §4). Axes: `LivingEntity.java:1654, 1713` never call `blockUsingItem` when the blocker holds a `SwordItem`, so
`AXE_DISABLES_BLOCKING_FOR_SECONDS` (5.0, `Weapon.java:11`) cannot disable sword blocking (N2 guard holds). INFO.

## 3. Needs in-game measurement

V8 (damage table and crits, N ≥ 200 for thorns), V9 (Strength/Weakness), new V25: thorns damage histogram on both servers.

## 4. Facts relied on

1.8: `EH:91, 490-492, 944-1105, 1606-1618`; `$P/ItemSword.java:10-37, 84-88`; `$P/ItemTool.java:10-31, 62-65`; `ItemAxe.java:11`, `ItemPickaxe.java:11`,
`ItemSpade.java:11`, `ItemHoe.java:7-12`; `$P/Item.java:746`; `$P/EnchantmentWeaponDamage.java:17-49`; `$P/EnchantmentThorns.java`; `$P/EnchantmentManager.java:141-184, 382-441`;
`$P/MobEffectAttackDamage.java`, `$P/MobEffectList.java:24, 37, 197-236`; `$P/Entity.java:408-416`; `$P/EntityMonster.java:63-93`; `$P/EntityZombie.java:54, 224-238`;
monster attribute lines listed in B12; `PaperSpigotConfig.java:166-167`; `SpigotWorldConfig.java:315`.
Selenium: `PL:221, 609, 1017-1120, 1125-1137, 1149-1210, 1330-1345, 1996-2008, 2191-2193, 2263-2272`; `ServerPlayer.java:2987-2989`; `Items.java:1664-1712`;
`ToolMaterial.java` (all); `Item.java:258, 486-517`; `Weapon.java:10-20`; `ItemStack.java:757-777`; `Enchantments.java` (SHARPNESS, SMITE, BANE, FIRE_ASPECT, THORNS, KNOCKBACK rows; 186-190, 605);
`enchantment/sharpness.json.patch`; tags `tags/item/enchantable/{sharp_weapon,melee_weapon,weapon,fire_aspect}.json`, `tags/item/{swords,axes}.json`;
`effects/Ignite.java:17-31`, `effects/DamageEntity.java:26-29`, `effects/ChangeItemDamage.java:20-27`; `EnchantmentHelper.java:172-275`;
`MobEffects.java:43-47, 74-78`; `MobEffect.java:161-163, 207-210`; `AttributeInstance.java:148-166`; `Attributes.java:17-19`; `Mob.java:1622-1640`;
`zombie/Zombie.java:151, 344-359`; `LivingEntity.java:1562, 1654, 1713, 4968-4975`; `Entity.java:1057-1081`; `work/selenium/paper-server/.../SpigotWorldConfig.java:428`.

## 5. Out of scope / handed to other areas

- **I / O**: the exhaustion defaults (B9, C6.1, jump and movement exhaustion).
- **D**: all knockback (D4, D5); **C**: everything after `hurtServer` is entered.
- **J**: Fire Protection burn-time reduction, fire tick damage.
- **N2/N5/N4**: axe shield-disable semantics (guard verified here), spear/mace/trident attack paths (`stabAttack`, `autoSpinAttack`, `getAttackDamageBonus`).
- **E**: Power/Flame/Punch on bows, arrow damage.
