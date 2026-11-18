# Audit report O: configuration parity (defaults that silently change combat)

Date: 2026-11-16. Branch `audit/motion`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area O (builds on `iterations/0001.general-audit/reports/00-inventory.md` §3).
`$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java` (1.8 config classes under `org/spigotmc`, `org/github/paperspigot`, `com/hpfxd/pandaspigot/config`),
Paper config = `work/selenium/paper-server/src/main/java/org/spigotmc/{SpigotConfig,SpigotWorldConfig}.java` and `io/papermc/paper/configuration/{GlobalConfiguration,WorldConfiguration}.java`,
Pufferfish = `work/selenium/pufferfish-server/src/main/java/gg/pufferfish/pufferfish/PufferfishConfig.java`,
Selenium = `work/selenium/selenium-server/src/main/java/com/moonlightpowered/selenium/configuration/**`. Severity scale as in plan §1. A "profile" verdict
means the value should move into `CombatProfile` per the project's design rule (profiles own combat values).

## 1. Summary

| ID | Option | Severity | One line |
|----|--------|----------|----------|
| O1 | `hunger.combat-exhaustion` | **MEDIUM** | 0.1 vs 0.3; config-owned, should be a profile value (B9, C6.1). |
| O2 | `hunger.jump-walk/jump-sprint-exhaustion` | **MEDIUM** | 0.05 / 0.2 vs 1.8 0.2 / 0.8 (`walk-exhaustion`/`sprint-exhaustion` applied on jumps); config-owned (I4). |
| O3 | `hunger.other-multiplier`, `swim-multiplier` | LOW | walking 0.0 vs 1.8 0.01 per block, swimming 0.01 vs 0.015; `sprint-multiplier` 0.1 matches (I). |
| O4 | `entity-tracking-range.*` | LOW (L4 decides) | 128/96/96/96/64 vs 48/48/48/32/64. |
| O5 | `fishing-time-range.maximum` | LOW (F) | 600 vs 900 (minimum 100 both). |
| O6 | `settings.attribute.maxHealth.max`, `movementSpeed.max` | LOW | 1024 vs 2048 (`attackDamage.max` 2048 both); only plugins setting > 1024 notice. |
| O7 | `merge-radius.item/exp` | INFO (not combat) | 0.5 / −1 vs 2.5 / 3.0; drop merging only. |
| O8 | gamerule `maxEntityCramming` | INFO for players (K5) | 24 vs none, but `collisions.allow-player-cramming-damage` false keeps players immune. |
| O9 | `KnockbackConfiguration.verticalLimit` field default | INFO | 0.4 for user-made profiles vs the builtin `0.4000000059604645`; builtin profiles are seeded from `BuiltinCombatProfiles`. |
| – | everything else in §2 | INFO | identical, superseded by a profile value, or non-combat. |

## 2. Full table

`1.8 default` cites the 1.8 class; `Selenium` cites where the effective value comes from under a fresh install.

### 2.1 Spigot 1.8 `spigot.yml` (`$P/org/spigotmc/SpigotWorldConfig.java`, `SpigotConfig.java`)

| Option | 1.8 default | Selenium source of truth | Effective | Verdict |
|---|---|---|---|---|
| `hunger.walk-exhaustion` / `sprint-exhaustion` (used for **jumps**, `$P/.../EntityHuman.java:1355-1363`) | 0.2 / 0.8 (`:313-314`) | `spigotConfig.jumpWalkExhaustion` / `jumpSprintExhaustion` (`ServerPlayer.java:2184-2186`) | 0.05 / 0.2 (`SpigotWorldConfig.java:426-427`) | **O2 MEDIUM**, profile |
| `hunger.combat-exhaustion` | 0.3 (`:315`) | `spigotConfig.combatExhaustion` (`Player.java:1088, 1408`) | 0.1 (`:428`) | **O1 MEDIUM**, profile |
| `hunger.regen-exhaustion` | 3.0 (`:316`) | profile `regenerationExhaustion` (`FoodData.java:84`) | 3.0 | INFO ✓ |
| movement exhaustion (hardcoded in 1.8: walk 0.01, sprint 0.1 per block; swim 0.015 via `paper.yml`) | `EntityHuman.java:1390-1424` | `spigotConfig.otherMultiplier` / `sprintMultiplier` / `swimMultiplier` (`ServerPlayer.java:2076-2105`) | 0.0 / 0.1 / 0.01 (`:430-432`) | O3 LOW, profile |
| `entity-tracking-range.players/animals/monsters/misc/other` | 48/48/48/32/64 (`:156-160`) | `SpigotWorldConfig.java:259-264` (+ `display` 128) | 128/96/96/96/64 | O4, area L4 |
| `entity-activation-range.animals/monsters/misc` | 32/32/16 | `:200-206` (+ raiders 64, water 16, villagers 32, flying 32) | 32/32/16 | INFO (mob AI only) |
| `max-entity-collisions` | 8 (`:282`) | `collisions.maxEntityCollisions` (`WorldConfiguration.java:509`) | 8 | INFO ✓ |
| `moved-too-quickly` / `moved-wrongly` | 100 / 0.0625 (`SpigotConfig.java:385-391`) | `movedTooQuicklyMultiplier` 10 / `movedWronglyThreshold` 0.0625 (`SpigotConfig.java:290-297`; `SGPLI:631, 661, 1613` `max(100, (10·i·speed)²)`) | equivalent (first audit, context §4) | INFO |
| `attribute.maxHealth/movementSpeed/attackDamage.max` | 2048 / 2048 / 2048 (`:394-396`) | `SpigotConfig.java:301-303` | 1024 / 1024 / 2048 | O6 LOW |
| `arrow-despawn-rate` | 1200 (`:215`) | `:294` (+ `trident-despawn-rate`) | 1200 | INFO ✓ |
| `merge-radius.item/exp` | 2.5 / 3.0 | `:151, 157` | 0.5 / −1 | O7 INFO (drops) |
| `nerf-spawner-mobs` | false | same option | false | INFO |

### 2.2 PaperSpigot 1.8 `paper.yml` (`$P/org/github/paperspigot/PaperSpigotWorldConfig.java`, `PaperSpigotConfig.java`)

| Option | 1.8 default | Selenium | Effective | Verdict |
|---|---|---|---|---|
| `effect-modifiers.strength/weakness` | 1.3 / −0.5 (`PaperSpigotConfig.java:166-167`) | hardcoded `MobEffects.java:46, 78` (patch 0004) | 1.3 / −0.5 | INFO ✓ (B3) |
| `player-blocking-damage-multiplier` | 0.5 (`:97`) | sword `DamageReduction(360, −0.5, 0.5)` (`SwordItem.java`) | (1+f)·0.5 | INFO ✓ |
| `game-mechanics.disable-player-crits` | false (`:200`) | `entities.behavior.disablePlayerCrits` (`WorldConfiguration.java:313`) | false | INFO ✓ |
| `disable-explosion-knockback` | false (`:337`) | `environment.disableExplosionKnockback` (`:419`) | false | INFO ✓ |
| `player-exhaustion.block-break/swimming` | 0.025 / 0.015 (`:122-123`) | Paper block-break exhaustion (vanilla 0.005) / `swim-multiplier` 0.01 | – / 0.01 | O3 (swim); block-break non-combat |
| `fix-cannons`, `optimize-explosions`, `tnt-entity-height-nerf` | false / false / 0 (`:302, 315, 163`) | Paper `environment.optimize-explosions` false (not re-quoted), `fixes.tnt-entity-height-nerf` disabled | same | INFO |
| `nether-ceiling-void-damage` | false (`:207`) | `netherCeilingVoidDamageHeight` disabled (`:451`) | same | INFO ✓ |
| `remove-unloaded.enderpearls` / `load-chunks.enderpearls` | true / false (`:189, 238`) | Pufferfish `projectile.max-loads-per-tick` / `max-loads-per-projectile` (pearls load chunks) | differs | area G6 |
| `fishing-time-range.MinimumTicks/MaximumTicks` | 100 / 900 (`:114-115`) | `FishingTimeRange` (`WorldConfiguration.java:542-544`) | 100 / 600 | O5 LOW, area F |
| `settings.limit-player-interactions` | true, 5 per 30 ms (`PaperSpigotConfig.java:155`) | `spamLimiter.incomingPacketThreshold` 300 ms / 9 (`GlobalConfiguration.java:165`) | no drops at legit rates | INFO (report A, A10) |
| `warnForExcessiveVelocity` | true | Paper `warnForExcessiveVelocity` (log only) | true | INFO |
| `disable-teleportation-suffocation-check` | false (`:409`) | Paper equivalent | false | INFO |

### 2.3 PandaSpigot `pandaspigot.yml` (`$P/com/hpfxd/pandaspigot/config/PandaSpigotWorldConfig.java`, `PandaSpigotConfig.java`)

| Option | 1.8 default | Selenium | Verdict |
|---|---|---|---|
| `knockback.friction/horizontal/vertical/verticalLimit/extraHorizontal/extraVertical` | 2.0 / 0.4 / 0.4 / 0.4000000059604645 / 0.5 / 0.1 (`:49-56`) | `BuiltinCombatProfiles.LEGACY` identical (`BuiltinCombatProfiles.java:23`) | INFO ✓ (report D) |
| `random-arrow-trajectory`, `random-arrow-damage` | true / true (`:41-42, 64`) | `ProjectileAttributes.uncertainty` 1.0; arrow crit code | area E |
| `smooth-teleportation` | false | n/a | INFO (report A, A6.6) |
| `disable-entity-ai`, `optimize-tnt-movement`, `optimize-armor-stand-movement`, `optimize-liquid-explosions` | false / false / false / true | Paper has no counterparts; liquid-explosion optimisation is vanilla-neutral | INFO |
| `entity-tracking-range` vanilla option (`0129`) | off | n/a (Paper ranges, O4) | area L |
| `packet-limiter` (`0050`) | 7 s / 500 pkt/s | `packetLimiter.allPackets` 7.0 / 500.0 (`GlobalConfiguration.java:254`) | INFO ✓ |

### 2.4 Paper 26.3 options that can alter combat

| Option (`paper-global.yml` / `paper-world-defaults.yml`) | Default | Selenium relation | Verdict |
|---|---|---|---|
| `collisions.enable-player-collisions` | true (`GlobalConfiguration.java:279`) | 1.8 always pushes | INFO ✓ |
| `collisions.only-players-collide` / `allow-player-cramming-damage` / `allow-vehicle-collisions` / `fix-climbing-bypassing-cramming-rule` | false / false / true / false (`WorldConfiguration.java:505-510`) | players never take cramming damage (1.8 had none) | INFO ✓ (K) |
| `entities.behavior.disable-player-crits` | false (`:313`) | – | INFO ✓ |
| `misc.disable-relative-projectile-velocity` | false (`:594`) | superseded by profile `inheritShooterVelocity` (`Projectile.java:236`) | INFO ✓ |
| `misc.disable-sprint-interruption-on-attack` | false | dead code; profile `resetsSprint` owns it (`Player.java:1246-1266`) | INFO ✓ |
| `unsupported-settings.update-equipment-on-player-actions` | true (`GlobalConfiguration.java:185`) | superseded by profile `allowsAttributeSwapping` | INFO ✓ |
| `unsupported-settings.skip-vanilla-damage-tick-when-shield-blocked` | false (`:183`) | shield path only | INFO |
| `misc.client-interaction-leniency-distance` | default → 3.0 (`:335`; `SGPLI:2974`) | reach leniency on top of the profile range; 1.8 used the feet-distance check (context §4) | INFO |
| `spam-limiter.*` | tab 500, recipe 20, incoming 300 (`:160-166`) | report A, A10 | INFO |
| `packet-limiter.*` | 7 / 500 (`:252-255`) | identical to PandaSpigot | INFO ✓ |
| `entities.tracking-range-y.enabled` | false (`WorldConfiguration.java:346-347`) | – | INFO ✓ |
| `chunks.prevent-moving-into-unloaded-chunks` | false (`:521`) | – | INFO ✓ |
| `entities.entities-target-with-follow-range` | false | mob AI | INFO |
| `environment.nether-ceiling-void-damage-height` | disabled (`:451`) | – | INFO ✓ |
| `fishing-time-range` | 100 / 600 (`:542-544`) | O5 | LOW (F) |
| Pufferfish `projectile.max-loads-per-tick` / `max-loads-per-projectile`, `dab.enabled`, `enable-async-mob-spawning`, `enable-suffocation-optimization` | see `PufferfishConfig.java:109-137` (defaults not re-quoted) | pearls/arrows loading chunks (G6, E); `dab` throttles far mob AI only; suffocation optimisation changes the `in_wall` check cadence (J) | INFO / handed off |

### 2.5 Vanilla gamerules / `server.properties`

| Rule | 1.8 | Selenium default | Verdict |
|---|---|---|---|
| `naturalRegeneration`, `pvp`, `difficulty`, `spawnRadius`, `keepInventory`, `doImmediateRespawn` | true / true / easy / 10 / false / (n/a, 1.8 always showed the screen) | same | INFO ✓ |
| `fallDamage`, `fireDamage`, `drowningDamage`, `freezeDamage` | n/a (always on) | true / true / true / true | INFO (freeze: N/J) |
| `maxEntityCramming` | n/a | 24 | O8 (K5) |
| `projectilesCanBreakBlocks`, `tntExplodes` | n/a / n/a | true / true | INFO |

### 2.6 Selenium configuration

| Key | Default | 1.8 constant | Verdict |
|---|---|---|---|
| `selenium-global.yml` `client.enabled` / `client.skipMissHitPenalty` / `combat.fallbackProfile` | true / false / `legacy` (`SeleniumGlobalConfiguration.java:31-45`) | n/a / 1.7 hit registration off / – | INFO ✓ (documented) |
| world `combat.defaultProfile` / `entities.canItemsFloatInWater/Lava` | `legacy` / true / true (`SeleniumWorldConfiguration.java:25-37`) | – / 1.8 items float | INFO |
| `CombatProfileConfiguration.General` (`:238-259`): crit 1.5, sprint crits true, attack sounds false, interaction range 3.1, invulnerability 20, ignore-zero-damage false, fire ticks per contact 1, spawn invulnerability 60 | = `BuiltinCombatProfiles.LEGACY` | context §4 table | INFO ✓ |
| `Movement` jumpResetsVerticalVelocity true, negligibleMovementThreshold 0.005; `Regeneration` saturationBoost false, exhaustion 3.0; `Items` allowOffhand false (`:483-505`) | = LEGACY | context §4 | INFO ✓ (A7.7: players bypass the threshold) |
| `Knockback` rules resetSprint true, attackerSlowdown 0.6, sprintExtraPower 1.0, enchantmentFriction 1.0 (`:273-284`) | = LEGACY | `EntityHuman#attack` | INFO ✓ |
| `KnockbackConfiguration` field defaults (`KnockbackConfiguration.java:14-36`): 0.4 / 0.4 / **0.4** / 2.0 / 2.0 / 0.5 / 0.1 | builtin profiles are seeded from `BuiltinCombatProfiles` (`CombatProfileConfiguration.java:117`), so `legacy.yml` gets `0.4000000059604645`; a profile written by hand gets `0.4` | O9 INFO (6e-9 on the cap) |
| `Projectiles` (`:300-354`), `Pearls` (`:376-396`) | seeded from the builtin profile; pearl `keepVelocityAfterTeleport` false | report A A6.7 / area G | handed to G |

## 3. Verdict against the pass criterion

Every option that a fresh install evaluates differently from PandaSpigot 1.8.8 and that can change combat is one of: O1, O2, O3 (hunger,
area I), O4 (tracking, area L), O5 (fishing, area F), O6 (attribute caps, plugins only). The hunger trio is the only group that is both
config-owned and combat-relevant for every player; the project's design rule says these belong in the combat profile. Suggested fix: add
`attackExhaustion` (0.3), `jumpExhaustion` / `sprintJumpExhaustion` (0.2 / 0.8) and `walkExhaustion` / `sprintExhaustion` / `swimExhaustion`
(0.01 / 0.1 / 0.015 per block) to `CombatProfile` (modern defaults = Paper values) and read them at `Player.java:1088, 1408`,
`ServerPlayer.java:2076-2105, 2184-2186`; keep the Spigot keys as the modern profile's source. Area I should confirm the per-block semantics
(1.8 `checkMovement` runs per movement packet, `ServerPlayer#checkMovementStatistics` per accepted move) before the values are copied.

## 4. Facts relied on

1.8: `$P/org/spigotmc/SpigotWorldConfig.java:150-160, 212-216, 258-262, 279-282, 305-316`; `$P/org/spigotmc/SpigotConfig.java:382-399`;
`$P/org/github/paperspigot/PaperSpigotWorldConfig.java:81-409`, `PaperSpigotConfig.java:152-167`; `$P/com/hpfxd/pandaspigot/config/PandaSpigotWorldConfig.java:35-64`,
`PandaSpigotConfig.java:118-129`; `$P/net/minecraft/server/EntityHuman.java:1355-1363, 1390-1424`; patches `0050`, `0129`.
Paper: `SpigotConfig.java:290-307`; `SpigotWorldConfig.java:149-158, 200-235, 259-296, 411-432`; `GlobalConfiguration.java:160-185, 252-279, 331-335`;
`WorldConfiguration.java:313, 346-347, 419, 451, 505-521, 542-544, 594`; `PufferfishConfig.java:71-137`.
Selenium: `SeleniumGlobalConfiguration.java`, `SeleniumWorldConfiguration.java`, `profile/CombatProfileConfiguration.java:53-69, 117, 230-505`,
`profile/KnockbackConfiguration.java:14-36`, `BuiltinCombatProfiles.java`; `$R/.../Player.java:1088, 1246-1266, 1408`; `ServerPlayer.java:2076-2105, 2184-2186`;
`FoodData.java:84`; `MobEffects.java:46, 78`; `Projectile.java:236`; `ServerGamePacketListenerImpl.java:631, 661, 1613, 2974`.
