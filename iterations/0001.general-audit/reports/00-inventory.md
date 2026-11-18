# Audit report 00: inventory (plan section 2)

Date: 2026-11-16. Branch `audit/motion`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` section 2. Context:
`HANDOFF_NOTES.md`. All paths are relative to the SeleniumAudits workspace root;
`$R` = `work/selenium/selenium-server/src/minecraft/java` (applied Minecraft sources, git repo), `$P` =
`references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`.

## 0. State of the stack at audit time (differs from the hand-off notes)

The context file describes 17 feature patches. The checkout audited here has **14**:

| Commit (`git -C $R log --oneline base..HEAD`) | Patch file |
|---|---|
| `398614ad` selenium File Patches | `minecraft-patches/sources/**/*.java.patch` (31 files) |
| `28db7172` Selenium Rebrand | 0001 |
| `4fe44c62` Selenium Added Config And Command | 0002 |
| `03c73a69` Configurable Combat Profiles | 0003 |
| `dc0210be` Restore Legacy Consumables | 0004 |
| `90e98ff5` Restore Legacy Fishing Hook | 0005 |
| `50c5e4d5` Legacy Sword Mechanics | 0006 |
| `af1ef50e` Disable Dynamic Attack Strength | 0007 |
| `8157cba0` Restore Self Hit By Arrows | 0008 |
| `a15ceaf5` Legacy Armor | 0009 |
| `19891de5` Legacy Tickloop Ticking Order | 0010 |
| `49e48095` Legacy Throwables | 0011 |
| `8b4bc77d` Port Paper 14456 | 0012 |
| `c5659870` Per-Packet Player Simulation | 0013 (staged in git, `A`) |
| `a25fb85f` Snap Back After Per-Packet Simulation | 0014 (staged in git, `A`) |

Consequences for the audit:

- **0015 "Legacy Spawn Invulnerability" was folded into 0003.** The code lives in `$R/net/minecraft/server/level/ServerPlayer.java:725-736`
  (`selenium$invulnerableTickTime`) and `:1831-1841` (`selenium$isSpawnInvulnerableTo`), introduced by commit `03c73a69`
  (`git log -S'selenium$invulnerableTickTime'`). Profile value `spawnInvulnerabilityTicks` (legacy 60) still exists
  (`work/selenium/selenium-api/.../CombatProfile.java:166`, `BuiltinCombatProfiles.java:55`).
- **0016 "Allow Multiple Positions Per Tick" and 0017 "Configurable Repeated Sprint Jump Boost" are gone**, together with the
  profile values `allowsMultiplePositionsPerTick` and `limitsRepeatedSprintJumpBoost` (grep over `work/selenium/selenium-api`, `work/selenium/selenium-server/src/main`
  and `$R` finds nothing). This matches `work/selenium/docs/UNIMPLEMENTED_FEATURES.md` items 2 and 3. The 250 ms repeated-crit guard is present in
  **both** servers (PandaSpigot patch `0083`, `$P/EntityLiving.java:1303-1322`; Paper `$R/net/minecraft/world/entity/LivingEntity.java:3060-3075`),
  so item 3 is parity, not a gap. Item 2 (second position packet per tick) is now handled by the modern kick at
  `$R/net/minecraft/server/network/ServerGamePacketListenerImpl.java:1480-1486` plus the patched ViaBackwards tick end (context §4, M2).
- `features-removed/` still holds the superseded patches listed in the context file; nothing new there.
- Via forks at hand-off revisions: ViaBackwards `3dc2886c`, ViaRewind `d431096`, ViaVersion `22ea5afea`.

## 1. Selenium hunk → area map

Every `// Selenium` marker in the 62 files changed since `base` (`git -C $R diff --name-only base..HEAD`), grouped by file and assigned to
a plan area. "plumbing" = no gameplay effect.

| File (`$R/…`) | Lines | What | Area |
|---|---|---|---|
| `ca/spottedleaf/moonrise/patches/chunk_system/level/entity/EntityLookup.java` | 452 | `selenium$refreshDetails()` when an entity is added (applies profile `invulnerabilityTicks`, `ENTITY_INTERACTION_RANGE`, `ATTACK_SPEED` 80) | M (lifecycle), C, B11 |
| `ca/spottedleaf/moonrise/patches/collisions/CollisionUtil.java` | 1831 | comment only: "Legacy versions did not perform collisions depending on the velocity" | K / A7 (verify in K) |
| `net/minecraft/CrashReport.java`, `server/Main.java`, `server/Services.java`, `server/dedicated/DedicatedServer.java`, `server/ReloadableServerResources.java`, `server/packs/repository/ServerPacksSource.java`, `world/level/Level.java` 171-176/846/861, `server/level/ServerLevel.java` 639 | – | rebrand, bootstrap, config, command, built-in datapack `selenium`, world config field | plumbing |
| `core/TypedInstance.java` 14-34, `core/component/DataComponentPatch.java` 170-188, `network/HashedStack.java` 53, `world/item/Item.java` 391-395, `world/item/ItemStack.java` 199/245-259, `server/network/ServerGamePacketListenerImpl.java` 3624 | – | server-only component defaults (`selenium$serverOnlyDefaults`, network patch, creative-slot workaround); see `docs/plan-network-component-defaults.md` | N1/N2 (sword `blocks_attacks`), G (pearl `use_cooldown`) |
| `network/Connection.java` 610-676, `server/MinecraftServer.java` 1182-1185, `server/level/ServerLevel.java` 927-931, `server/level/ServerChunkCache.java` (`chunkMap.tick()` removed), `server/network/ServerConnectionListener.java` 294-321 | – | patch 0010 tick order (players before entities, trackers moved) | P, L |
| `server/level/ServerPlayer.java` | 725, 736 | spawn-invulnerability tick counter | A2 / M (S5 fix) |
| | 1538-1542, 1565-1572 | `selenium$teleport` wrapper + `PlayerTeleportEnderpearlEvent` | G |
| | 1827-1841 | `selenium$isSpawnInvulnerableTo` (60 ticks, `BYPASSES_INVULNERABILITY`, fall-with-pvp exemption) | A2 / M |
| | 2953-2968 | `selenium$travelsInTick()=false`, `selenium$simulateMovement()` (patch 0013) | A8 |
| `server/network/ServerGamePacketListenerImpl.java` | 1115, 2057, 2079, 2086, 2092, 2126, 2258, 2416, 2954, 3047, 3467, 3568, 3627 | `detectEquipmentUpdates()` skipped when `allowsAttributeSwapping` | M (attribute swap) |
| | 1498-1509 | per-packet simulation + snap-back (0013/0014) | A8 |
| | 1878-1895 | clip tolerance 1/16 (0012) | A (established, context §4) |
| | 2035 | swap-hands blocked unless `allowsOffhand` | M / N |
| | 2203-2215 | pearl interaction with blocks routed to `handleUseItem` unless `PearlHelper.canInteractWithBlock` | G |
| | 3428-3432, 3472-3479 | inventory clicks on the offhand slot cancelled unless `allowsOffhand` | M / N |
| `util/RandomSource.java` 73-80, `world/phys/Vec3.java` (`divide`), `world/entity/Entity.java` 5641-5654 (`selenium$getDirection`, `selenium$refreshDetails`) | – | helpers | – |
| `world/damagesource/CombatRules.java` 19-51 | – | legacy armor fraction + `selenium$getDamageAfterMagicAbsorb` (patch 0009) | C |
| `world/effect/MobEffects.java` 46, 78 | – | Strength 1.3 `ADD_MULTIPLIED_TOTAL`, Weakness −0.5 `ADD_VALUE` (patch 0004) | B3, H |
| `world/entity/Entity.java` 2843-2847, 2977-2987 | – | profile key persisted in entity NBT | M |
| `world/entity/LivingEntity.java` | 1479-1770 | sword-block vs shield split in `hurtServer`/`handleEntityDamage`, `actuallyHurt` (patch 0006), shield attacker knockback 1770 | C (and D for 1550/1770) |
| | 1591 | `dealDefaultKnockback` skipped when the direct entity is a projectile with no owner (1.8 `EntityDamageSourceIndirect` rule) | D / E |
| | 1612-1613 | base knockback through `KnockbackHelper.base` → `selenium$knockback` | D |
| | 1988-1991 | `getKnockback` ÷ `enchantmentFriction` | D4 |
| | 2094-2135 | `selenium$knockback` (profile formula, `1.0E-4` direction threshold, `EntityKnockbackEvent`) | D |
| | 2138-2145 | `selenium$travelsInTick()` | A8 |
| | 2148-2163 | `knockback` / `causeExtraKnockback` adapters | D |
| | 2462 | magic (enchantment) absorb (0009) | C |
| | 3070 | `jumpResetsVerticalVelocity` | A (M3, established) |
| | 3432-3441, 3589-3595 | mob `doHurtTarget` base + extra knockback through the helper | B12, D |
| | 3771-3787 | negligible-movement threshold (profile) — **players bypass it, see A7 row A7.7** | A7, D |
| | 3849 | `travel` skipped in `aiStep` for server players | A8 |
| | 5040-5049 | `selenium$refreshDetails` (invulnerability ticks, interaction range) | C, A |
| `world/entity/Mob.java` 1631-1632 | – | mob extra knockback | B12, D |
| `world/entity/ai/attributes/Attributes.java` 62 | – | comment on `ATTACK_SPEED` min value | B11 |
| `world/entity/ai/behavior/ChargeAttack.java` 126-127, `RamTarget.java` 99-103, `boss/enderdragon/EnderDragon.java` 584-591, `monster/creaking/Creaking.java` 453-460, `monster/cubemob/SulfurCube.java` 949-977 | – | modern mob knockback through the profile | N9, D |
| `world/entity/player/Player.java` | 1044, 1090, 1117, 1158, 1164, 1299 | attack sounds gated by `playsAttackSounds` | B10 |
| | 1056 | crit multiplier from profile | B2 |
| | 1069-1078 | extra knockback `KnockbackHelper.extra(enchant, sprint)` | B6, D4 |
| | 1133 | sprint crit allowed | B2 |
| | 1137 | sweep disabled | B11 |
| | 1226-1266 | `selenium$causeExtraKnockback`: attacker slowdown, `resetsSprint` | A4, D4 |
| | 1315-1317 | base knockback on non-living targets | D |
| | 1386-1391 | second attack helper (`dealsDamage`/`dealsKnockback`, used by mace/spear style attacks): base + extra knockback | D, N4/N5 |
| | 1996-2008 | attack strength constant (patch 0007) | B11 |
| | 2040 | attribute swap in `detectEquipmentUpdates` | M |
| | 2199-2207 | `canUseSlot(OFFHAND)` gated | M / N |
| | 2263-2272 | `ATTACK_SPEED` base 80 | B11 |
| `world/entity/projectile/FishingHook.java` 85-666 | – | patch 0005 (profile attributes, 1.8 order, pull, 0.3 margin, 0-damage hit) | F |
| `world/entity/projectile/Projectile.java` 219-229, 293-312 | – | horizontal offset in `selenium$shootFromRotation` | E2, F |
| | 236 | `inheritShooterVelocity` | E, F |
| | 603-608 | knockback direction from shooter (1.8 `damageEntity` L797) | D, E |
| `world/entity/projectile/ProjectileUtil.java` 37-44 | – | `selenium$getHitResultOnMoveVector` with 0.3 margin | E, F |
| `world/entity/projectile/ThrowableProjectile.java` 13-112 | – | patch 0011 (owner-leave counter, raytrace→move→inertia→gravity order, water inertia) | F, G |
| `world/entity/projectile/arrow/AbstractArrow.java` 80-661 | – | patches 0003/0008/0011 (spawn location, self-hit, bow boosting, owner counter, 0.3 margin) | E |
| `arrow/Arrow.java`, `arrow/SpectralArrow.java`, `arrow/ThrownTrident.java`, `throwableitemprojectile/AbstractThrownPotion.java` (+215 knockback direction), `Snowball.java`, `ThrownEgg.java`, `ThrownEnderpearl.java` (122 hit damage, 148-205 teleport/endermite/owner damage), `ThrownExperienceBottle.java`, `ThrowableItemProjectile.java` 35 (0.16 side offset, eye −0.1) | – | profile attribute wiring per projectile type | E, F, G, H, N5 |
| `world/food/FoodData.java` 69-84 | – | `hasSaturationBoost`, `regenerationExhaustion` | I |
| `world/item/BowItem.java` 41-79, `EggItem.java`, `EnderpearlItem.java` 20-37, `ExperienceBottleItem.java`, `SnowballItem.java`, `ThrowablePotionItem.java` | – | launch through profile attributes | E, F, G, H |
| `world/item/Items.java` 1664-1712 | – | 1.8 tool/sword damage table (netherite +1, copper by tier) | B1, N2, N6 |
| | 2132 | pearl `useCooldown(Float.MIN_VALUE)` | G |
| `world/item/component/Consumables.java` 30, 33 | – | enchanted golden apple: Regeneration 600 t amp 4, Absorption 2400 t amp 0 | H (**add a row**: 1.8 `ItemGoldenApple#b` effects/durations) |
| `world/item/enchantment/Enchantments.java` 156-271 | – | Protection/Fire/Blast/Projectile/Feather Falling 1.8 lookup tables (also in `resources/data/.../enchantment/*.json.patch`) | C |
| | 605 | Sharpness 1.25/level | B4 |
| `world/level/ServerExplosion.java` 532 | – | explosion knockback through `selenium$callEntityKnockbackEvent` | D, J |
| `world/level/block/BaseFireBlock.java` 148 | – | `maxFireTicksPerContact` via `selenium$nextInt` | J |
| `world/entity/item/ItemEntity.java` | – | `canItemsFloatInWater/Lava` world config (no marker) | non-combat |

**Gaps the plan did not list (added to the areas above):** golden-apple consumable values (H); the player branch of the negligible-movement
threshold (A7.7 below); projectile-without-owner knockback skip at `LivingEntity.java:1591` (D/E); server-only component defaults (N1/N2/G);
`selenium$refreshDetails` lifecycle (M: profile switch at runtime must re-apply `invulnerableDuration`, interaction range, attack speed).

## 2. Profile values → 1.8 constants

Context §4 already lists every `CombatProfile`, `KnockbackProfile` and `ProjectileAttributes` legacy value with its 1.8 origin; it is not
repeated. Verified additions and corrections:

| Value | Legacy default (file:line) | 1.8 origin / note |
|---|---|---|
| `pearl().spawnsEndermites` | `true` (`SeleniumPearlProfile.java:72`) | `EntityEnderPearl#a` 5 % endermite (G) |
| `pearl().allowsClippingIntoBlocks` | `true` (:73) | 1.8 pearls teleport to the hit position without a clip check (G) |
| `pearl().keepsVelocityAfterTeleport` | `false` (:74) | **1.8 kept it**: `EntityPlayer#enderTeleportTo` (`$P/EntityPlayer.java:987-989`) → `PlayerConnection#a(x,y,z,yaw,pitch)` → `internalTeleport` → `setLocation` (`$P/PlayerConnection.java:542-597`), motion untouched on the server and `PacketPlayOutPosition` carried no velocity for the client. Area G must decide; see report A, row A6.1 |
| `pearl().throwerDamage` / `hitEntityDamage` / `chainTeleportMaxDistance` | 5.0 / 0.0 / 0 (:75-77) | `EntityEnderPearl#a`: 5 damage to the thrower, 0 to the hit entity (G) |
| `pearl().assistedBlocks/Tags` | empty | fork feature, off by default ✓ |
| `allowsMultiplePositionsPerTick`, `limitsRepeatedSprintJumpBoost` | removed | see §0 |
| `negligibleMovementThreshold` 0.005 | `BuiltinCombatProfiles.java:51` | `$P/EntityLiving.java:1628-1638` per axis, all entities. **Not applied to players' X/Z in Selenium** (`LivingEntity.java:3772-3777`, A7.7) |
| `entityInteractionRange` 3.1 | applied through `selenium$refreshDetails` (`LivingEntity.java:5043-5047`) | 3 + hitbox (context §4) |
| `invulnerabilityTicks` 20 | `LivingEntity.java:5042` sets `invulnerableDuration` | `maxNoDamageTicks` 20 |

## 3. Combat-relevant configuration: 1.8 default vs Selenium source of truth

Preliminary table for area O (verdicts there). "Paper default" = `work/selenium/paper-server/src/main/java/org/spigotmc/SpigotWorldConfig.java` /
`io/papermc/paper/configuration/{Global,World}Configuration.java`.

| Option | 1.8 default (file:line) | Selenium source of truth | Value at default | Note |
|---|---|---|---|---|
| `hunger.combat-exhaustion` | 0.3 (`$P/../org/spigotmc/SpigotWorldConfig.java:315`) | `spigotConfig.combatExhaustion` (`Player.java:1088`, `:1408`) | **0.1** (`SpigotWorldConfig.java:428`) | finding for I/B9/O (expected) |
| `hunger.regen-exhaustion` | 3.0 (:316) | profile `regenerationExhaustion` (`FoodData.java:84`) | 3.0 | ✓ (config value 6.0 unused) |
| jump exhaustion | sprint 0.8 / walk 0.2 (`$P/EntityHuman.java:1355-1363` uses `sprintExhaustion`/`walkExhaustion`, defaults :313-314) | `spigotConfig.jumpSprintExhaustion` / `jumpWalkExhaustion` (`ServerPlayer.java:2184-2186`) | **0.2 / 0.05** (:426-427) | finding for I (I4) |
| movement exhaustion | sprint 0.1/block, walk 0.01/block, swim 0.015/block (`$P/EntityHuman.java:1390-1424`, `PaperSpigotWorldConfig.java:123`) | `spigotConfig.sprintMultiplier`/`otherMultiplier`/`swimMultiplier` × distance × 0.01 (`ServerPlayer.java:2076-2105`) | Paper defaults (to read in I) | area I |
| `entity-tracking-range.*` | 48/48/48/32/64 (`SpigotWorldConfig.java:156-160`) | Paper `SpigotWorldConfig.java:259-264` | 128/96/96/96/64 (+display 128) | finding for L4 (expected) |
| `max-entity-collisions` | 8 (:282) | `collisions.maxEntityCollisions` (`WorldConfiguration.java:509`) | 8 | ✓ |
| `moved-too-quickly` / `moved-wrongly` | 100 / 0.0625 | `SpigotConfig.movedTooQuicklyMultiplier` / `movedWronglyThreshold` (SGPLI 1757, 1716) | established (context §4) | A |
| `effect-modifiers.strength/weakness` | 1.3 / −0.5 (`PaperSpigotConfig.java:166-167`) | hardcoded `MobEffects.java:46,78` | 1.3 / −0.5 | B3 |
| `player-blocking-damage-multiplier` | 0.5 (`PaperSpigotWorldConfig.java:97`) | `DamageReduction(360, −0.5, 0.5)` (first audit) | (1+f)·0.5 | C |
| `game-mechanics.disable-player-crits` | false (:200) | `entities.behavior.disablePlayerCrits` (`WorldConfiguration.java:313`) | false | ✓ |
| `disable-explosion-knockback` | false (:337) | n/a (Paper has no option; profile formula) | – | D |
| `remove-unloaded.enderpearls` / `load-chunks.enderpearls` | true / false (:189, :238) | Paper chunk/pearl options | to read in G | G6 |
| `fishing-time-range` | 100 / 900 (:114-115) | `WorldConfiguration.java:540` | to read in F | F |
| `nether-ceiling-void-damage` | false (:207) | `netherCeilingVoidDamageHeight` disabled (:451) | ✓ | J |
| `pandaspigot.knockback.*` | friction 2.0, h 0.4, v 0.4, limit 0.4000000059604645, extra 0.5/0.1 (`PandaSpigotWorldConfig.java:49-56`) | `BuiltinCombatProfiles.LEGACY` | identical | ✓ |
| `random-arrow-trajectory` / `random-arrow-damage` | true / true (:41-42, :64) | `ProjectileAttributes.uncertainty` 1.0 / arrow crit code | to verify in E | E |
| `smooth-teleportation` | false | n/a | ✓ | A6 (INFO) |
| `limit-player-interactions` | true, 5 packets / 30 ms (`PaperSpigotConfig.java:155`, `$P/PlayerConnection.java:690-703`) | `spamLimiter.incomingPacketThreshold` 300 ms / 9 packets (`GlobalConfiguration.java:165`, SGPLI 2148-2165) | see report A, A10 | A10 |
| packet limiter | 7 s / 500 pkt/s (`references/pandaspigot/patches/server/0050…:51`) | `packetLimiter.allPackets` 7.0 / 500.0 (`GlobalConfiguration.java:254`) | identical | ✓ |
| `collisions.enable-player-collisions` / `only-players-collide` / `allow-player-cramming-damage` | n/a (1.8 always pushes players, no cramming) | `GlobalConfiguration.java:279`, `WorldConfiguration.java:505,510` | true / false / false | K |
| `misc.disable-relative-projectile-velocity` | n/a | superseded by `inheritShooterVelocity` (`Projectile.java:236`) | false | ✓ |
| `unsupported-settings.update-equipment-on-player-actions` | n/a | superseded by `allowsAttributeSwapping` | true (ignored when legacy) | ✓ |
| gamerule `maxEntityCramming` | n/a (1.8 has no cramming) | vanilla default 24 | **24** | K5 (expected finding) |
| gamerules `naturalRegeneration`, `fallDamage`, `fireDamage`, `drowningDamage`, `pvp`, `spawnRadius` | true / true / true / true / true / 10 | vanilla defaults | same | ✓ |
| `selenium-global.yml` | – | `client.enabled true`, `client.skipMissHitPenalty false`, `combat.fallbackProfile legacy` (`SeleniumGlobalConfiguration.java:31-45`); world: `combat.defaultProfile legacy`, `entities.canItemsFloat* true` (`SeleniumWorldConfiguration.java:25-37`) | – | O6 |

## 4. PandaSpigot server patches that change combat, and where Selenium accounts for them

| Patch | What it changes | Selenium | Area |
|---|---|---|---|
| `0014 Configurable knockback` | `EntityLiving#a` reads `knockback.*` (`$P/EntityLiving.java:897-917`); `EntityHuman#attack` extra h/v (:1013-1019) | `LegacyKnockbackFormula` + `KnockbackAttributes` legacy values | D |
| `0017 Smooth teleportation` | relative teleport without rotation when enabled; default false | not needed | A6 INFO |
| `0030 Configurable arrow trajectory` | `randomArrowTrajectory` default true | `uncertainty` 1.0 | E |
| `0031 Prevent fishing hooks from using portals` | hook portal check | to verify | F |
| `0050 Packet limiter` | Paper's limiter backported, same defaults | Paper limiter | A10 |
| `0083 Backport ArrowDMG fix` | `EntityLiving#bF`: players get the 0.2 sprint-jump boost at most every 250 ms (`$P/EntityLiving.java:1303-1322`) | same guard in Paper (`LivingEntity.java:3060-3075`) | parity (UNIMPLEMENTED #3 is moot) |
| `0084 Random arrow damage toggle` | `randomArrowDamage` default true (crit roll) | to verify | E |
| `0102 Fix GH-244 Hit Registration` | removes the 9-blocks-without-LOS branch | done (context §4) | A |
| `0108 Fix collision detection of entities with blocks` | restores vanilla: `checkBlockCollisions()` runs at the end of `Entity#move` and the CraftBukkit "not moving → return" shortcut is removed (`references/pandaspigot/patches/server/0108…`) | modern `Entity#move` → `applyEffectsFromBlocks`/`checkInsideBlocks` after moving (vanilla) | J, K (INFO expected) |
| `0119 Fix spawn point radius on respawn`, `0124 Fix vanilla spawn protection` | respawn position / build protection | not combat | M (INFO) |
| `0129 Entity tracking range vanilla option` | optional vanilla ranges | `entity-tracking-range` | L4 |

## 5. Facts relied on

`$R`: `git log --oneline base..HEAD`; `grep -n Selenium` over the 62 changed files (listing in §1); `ServerPlayer.java:725-736, 1538-1572,
1827-1841, 2953-2968`; `LivingEntity.java:1591, 2094-2135, 3060-3075, 3432-3441, 3589-3595, 3771-3787, 5040-5049`; `Player.java:1069-1078,
1226-1266, 1296-1300, 1376-1391, 2199-2272`; `ServerGamePacketListenerImpl.java:1480-1486, 2148-2165, 2200-2216, 3426-3433, 3472-3479`;
`Items.java:1664-1712, 2132`; `Consumables.java:30-33`; `Enchantments.java:156-271, 605`; `ItemEntity.java` diff; `ServerChunkCache.java` diff.
Selenium classes: `BuiltinCombatProfiles.java`, `SeleniumPearlProfile.java:10-79`, `CombatProfile.java`, `SeleniumGlobalConfiguration.java`,
`SeleniumWorldConfiguration.java`. Paper: `SpigotWorldConfig.java:259-296, 411-429`, `GlobalConfiguration.java:160-166, 185, 252-264, 279`,
`WorldConfiguration.java:313, 451, 505-510, 540, 594`. PandaSpigot: `SpigotWorldConfig.java:150-160, 212-216, 279-282, 305-316`,
`PaperSpigotConfig.java:152-167`, `PaperSpigotWorldConfig.java:81-409`, `PandaSpigotWorldConfig.java:35-64`, `PandaSpigotConfig.java:118-129`,
patches `0083`, `0108`, `0050`. `$P/EntityHuman.java:1355-1363, 1390-1424`, `$P/EntityPlayer.java:987-989`, `$P/PlayerConnection.java:542-597, 690-703`.
