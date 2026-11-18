# Audit report I: hunger, exhaustion and natural regeneration

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area I.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`FM` = `$P/FoodMetaData.java`, `FD` = `$R/net/minecraft/world/food/FoodData.java`, `EH` = `$P/EntityHuman.java`, `SP` = `$R/net/minecraft/server/level/ServerPlayer.java`.
Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| I4.1 | Exhaustion sources | **MEDIUM** | Seven of ten sources differ from 1.8 (attack 0.1 vs 0.3, damage taken 0.1 vs 0.3, jump 0.05/0.2 vs 0.2/0.8, walking 0 vs 0.01/block, swimming 0.01 vs 0.015, hunger effect 0.005 vs 0.025, block break 0.005 vs 0.025). Hunger drains two to three times slower in a fight. Single profile-based fix. |
| I6.1 | Pufferfish | LOW | Poison II + Nausea I vs 1.8 Poison IV + Nausea II (hunger III on both). |
| I7.1 | Creative eating | LOW | Creative players can eat; 1.8 refused (`!abilities.isInvulnerable`). |
| I1, I2, I3, I5, I6, I7 | regen, starvation, exhaustion→saturation→food, sprint, food table, eating | INFO | Verified identical. |

## 2. Detailed rows

### I1 — Natural regeneration

`FD:57-76` (patch 0003): `hasSaturationBoost` false skips the 1.13 fast-heal branch; `naturalRegen && foodLevel >= 18 (HEAL_LEVEL) && isHurt` →
`tickTimer` to 80 (`unsaturatedRegenRate = HEALTH_TICK_COUNT 80`) → `heal(1)`, `causeFoodExhaustion(regenerationExhaustion 3.0)`. 1.8 `FM:36-45`:
gamerule, `foodLevel >= 18 && cm()`, 80 ticks, heal 1, `regenExhaustion` 3.0. The CraftBukkit `saturatedRegenRate/unsaturatedRegenRate/starvationRate`
fields are API knobs at vanilla defaults. INFO.

### I2 — Starvation

`FD:77-85`: `foodLevel <= 0`, 80 ticks, 1 `starve` damage when `health > 10 ‖ HARD ‖ health > 1 && NORMAL`. 1.8 `FM:46-55` identical. INFO.

### I3 — Exhaustion to saturation to food

`FD:40-56`: `exhaustion > 4 (EXHAUSTION_DROP)` → `−4`; saturation `−1` (floor 0) else food `−1` unless peaceful, with `FoodLevelChangeEvent`.
1.8 `FM:21-35` identical; `addExhaustion` caps at 40 on both (`FD:117`, `FM:81`). INFO.

### I4 — Exhaustion sources

| Source | 1.8 value (file:line) | Selenium source of truth | Effective | verdict |
|---|---|---|---|---|
| walking, on ground | `0.01 × cm × 0.01` per cm (`EH:1416-1422`) | `spigotConfig.otherMultiplier` (`SP:2093-2101`) | **0.0** | differs |
| sprinting | `0.099999994 × cm × 0.01` (`EH:1416`) | `spigotConfig.sprintMultiplier` (`SP:2097`) | 0.1 | INFO |
| swimming / diving | `playerSwimmingExhaustion 0.015` per block (`EH:1398, 1404`; `PaperSpigotWorldConfig.java:123`) | `spigotConfig.swimMultiplier` (`SP:2076-2088`, swimming, eyes under water, walking in water) | 0.01 | differs |
| jump / sprint-jump | `walkExhaustion 0.2` / `sprintExhaustion 0.8` (`EH:1355-1363`; `SpigotWorldConfig.java:313-314`) | `jumpWalkExhaustion` / `jumpSprintExhaustion` (`SP:2181-2187`) | 0.05 / 0.2 | differs |
| attack | `combatExhaustion 0.3` (`EH:1102`) | `spigotConfig.combatExhaustion` (`Player.java:1088`) | 0.1 | differs (report B, B9) |
| damage taken | `getExhaustionCost()` 0.3 / 0 for armor-bypassing sources (`$P/EntityLiving.java:1140`, `DamageSource.java`) | `source.getFoodExhaustion()` from damage-type JSON (`LivingEntity.java:2607`) | 0.1 / 0 | differs (report C, C6.1) |
| regeneration | `regenExhaustion 3.0` | profile `regenerationExhaustion` | 3.0 | INFO |
| Hunger effect | `0.025 × (amp+1)` per tick (`$P/MobEffectList.java:104`) | `HungerMobEffect.java:15` | 0.005 × (amp+1) | differs (report H, H1.1) |
| block break | `blockBreakExhaustion 0.025` (`$P/Block.java:579`) | `Block.java:537` hard-coded | 0.005 | differs (not combat) |
| ice? | `$P/BlockIce.java:16` 0.025 on mining ice | same path | 0.005 | not combat |

**I4.1.** The combat-relevant ones (attack, damage taken, jumps, walking, swimming) together make hunger drain roughly 2.5× slower in a 1.8-style
fight: sprint-jumping while block-hitting costs 0.8 + 0.3 per cycle on 1.8 and 0.2 + 0.1 on Selenium. Fix (one change set): new `CombatProfile`
values `attackExhaustion` 0.3, `damageExhaustionMultiplier` (or the datapack damage-type override from C6.1), `jumpExhaustion` 0.2,
`sprintJumpExhaustion` 0.8, `walkExhaustion` 0.01, `sprintExhaustion` 0.1, `swimExhaustion` 0.015, `hungerEffectExhaustion` 0.025 (modern
defaults = Paper's values); read them at the sites above instead of `spigotConfig`. Walking exhaustion semantics: 1.8 charged it per movement
packet from `checkMovement` (`EH:1383`) with the horizontal centimetre count; Selenium's `checkMovementStatistics` runs per accepted move
(`ServerGamePacketListenerImpl.java:1793`) with the same rounding (`Math.round(√ × 100)`), so a per-block value transfers directly. Area O
lists the same group (O1–O3). Verify with V9/V10 (food loss after a scripted 60 s fight).

### I5 — Sprinting and hunger

Neither server cancels sprint for low food: the 1.8 client enforces `foodLevel > 6` itself and the servers only honour `START/STOP_SPRINTING`
(report A, A4.8: no `setSprinting(false)` outside the attack reset). `FoodData#hasEnoughFood` (`FD:111-113`) has no server-side caller in the
combat path. INFO.

### I6 — Food values

1.8 `$P/Item.java:540-706`, `$P/ItemFish.java:56` vs `Foods.java` + `Consumables.java` (`FoodConstants`: POOR 0.1, LOW 0.3, NORMAL 0.6, GOOD 0.8,
SUPERNATURAL 1.2; saturation `nutrition × modifier × 2` on both, `FoodConstants.java:30-32`, `FM:17-19`):

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| apple 4/0.3, bread 5/0.6, porkchop 3/0.3, cooked porkchop 8/0.8, beef 3/0.3, cooked beef 8/0.8, cookie 2/0.1, melon 2/0.3, carrot 3/0.6, potato 1/0.3, baked potato 5/0.6, golden carrot 6/1.2, pumpkin pie 8/0.3, rabbit 3/0.3, cooked rabbit 5/0.6, mutton 2/0.3, cooked mutton 6/0.8, cooked chicken 6/0.6, mushroom stew 6/0.6, rabbit stew 10/0.6, golden apple 4/1.2, cod 2/0.1, cooked cod 5/0.6, salmon 2/0.1, cooked salmon 6/0.8, clownfish 1/0.1, cake slice 2/0.1 | identical values | identical | INFO |
| chicken 2/0.3 + Hunger 30 s (30 %) | same (`Consumables.java:23-25` 600 ticks, 0.3) | INFO |
| rotten flesh 4/0.1 + Hunger 30 s (80 %) | same (`:59-61`) | INFO |
| spider eye 2/0.8 + Poison 5 s (100 %) | same (`:62-64`) | INFO |
| poisonous potato 2/0.3 + Poison 5 s (60 %) | same (`:45-47`) | INFO |
| pufferfish 1/0.1 + Poison IV 60 s, Hunger III 15 s, Nausea II 15 s (`ItemFish.java:39-41`) | Poison II 1200, Hunger III 300, Nausea I 300 (`:48-57`) | **I6.1 LOW** |

### I7 — Eating

32 ticks (`Consumable.java:35`, `$P/ItemFood.java:45-46`); slot change cancels (context §4, item identity check); damage does not cancel (report H,
H5); `canAlwaysEat` for golden apples; food cap 20 and saturation cap at food level (`FD:14-17`, `FM:17-19`). `Player#canEat`
(`Player.java:1783-1785`): `abilities.invulnerable ‖ canAlwaysEat ‖ needsFood`; 1.8 `EH:1570-1572`: `(flag ‖ foodLevel < 20) && !abilities.isInvulnerable`
— creative players could **not** eat on 1.8 (I7.1 LOW; accept or gate under the legacy profile). INFO otherwise.

## 3. Needs in-game measurement

V9/V10 (hunger timeline over a scripted fight, before and after I4.1), V8 (regen timing).

## 4. Facts relied on

1.8: `FM` (all); `EH:875, 1102, 1355-1363, 1383-1424, 1570-1572`; `$P/EntityLiving.java:1140`; `$P/MobEffectList.java:104`; `$P/Block.java:579`; `$P/BlockIce.java:16`;
`$P/Item.java:540-706`; `$P/ItemFish.java:39-41, 56`; `$P/ItemFood.java:45-61`; `$P/BlockCake.java:59`; `SpigotWorldConfig.java:313-316`; `PaperSpigotWorldConfig.java:122-123`.
Selenium: `FD` (all); `FoodConstants.java:6-32`; `SP:2068-2110, 2178-2190`; `Player.java:1088, 1408, 1756-1785`; `LivingEntity.java:2607`; `Block.java:537`; `CakeBlock.java:108-115`;
`HungerMobEffect.java:13-24`; `Foods.java`; `Consumables.java:14-66`; `Consumable.java:35`; `work/selenium/paper-server/.../SpigotWorldConfig.java:411-432`.

## 5. Out of scope / handed to other areas

- **O**: the config-vs-profile ownership of the hunger values (O1–O3). **B9 / C6.1 / H1.1**: the individual sources, consolidated here.
- **A4**: sprint state. **N8**: honey, chorus fruit, suspicious stew, dried kelp, sweet/glow berries.
