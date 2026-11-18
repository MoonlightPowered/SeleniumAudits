# Audit report D: knockback (all sources)

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area D.
Context: `HANDOFF_NOTES.md` (§4 facts cited, not re-derived). `$R` = `work/selenium/selenium-server/src/minecraft/java`,
`$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`, `$K` = `work/selenium/selenium-server/src/main/java/com/moonlightpowered/selenium/combat/knockback`,
`LE` = `$R/net/minecraft/world/entity/LivingEntity.java`. Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| D8.1 | Explosion damage | **MEDIUM** | Modern formula uses `× 7` and keeps fractions; 1.8 used `× 8` and truncated to an integer. Every TNT/creeper hit does less damage than on PandaSpigot (HCF cannons: MEDIUM, elsewhere LOW). |
| D8.2 | Blast Protection vs explosion knockback | LOW | Selenium reduces explosion knockback 15 %/level through `EXPLOSION_KNOCKBACK_RESISTANCE`; 1.8's `floor()` made the reduction 0 for every reachable value. |
| D5 | Mob extra knockback | LOW | `LivingEntity#selenium$causeExtraKnockback` sends the mob's enchant/attribute extra through the base formula (halving, cap) instead of 1.8's additive `g()`; only mobs with Knockback weapons or an attack-knockback attribute. |
| D6/D10 | Arrow Punch vs resistance | LOW | Punch is scaled by `1 − knockback_resistance`; 1.8 applied it unconditionally. Only netherite wearers (policy) notice. |
| D3 | Sources without an attacker | LOW | Falling blocks/anvils knock back from the block entity (1.8: none); owner-less fireballs give none (1.8: from the fireball). |
| D2 | Projectile whose owner left | LOW (unverified) | Modern owner reference resolves to `null` → no knockback; 1.8 kept the shooter object and used its last position. |
| D1, D2, D4, D7, D9, D11, D12 | base formula, direction, melee extra, 0-damage projectiles, velocity sync, events, no-knockback sources | INFO | Verified identical at legacy defaults; notes below. |

## 2. Detailed rows

### D1 — Base formula

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/EntityLiving.java:897-917` `a(Entity, float, d0, d1)`: `if (random.nextDouble() >= knockbackResistance)` → `ai = true`; `mot /= friction(2.0)` on X, Y, Z; `motX -= d0/|d| × 0.4`; `motY += 0.4`; `motZ -= d1/|d| × 0.4`; `motY = min(motY, 0.4000000059604645)`. Values from `pandaspigot.knockback.*` (`PandaSpigotWorldConfig.java:49-56`), defaults equal vanilla 1.8 | `LE:2094-2135` `selenium$knockback` → `KnockbackHelper.calculate` (`$K/KnockbackHelper.java`) → `LegacyKnockbackFormula#calculate` (`$K/LegacyKnockbackFormula.java`): resistance `clamp(KNOCKBACK_RESISTANCE, 0, 1)`, `nextDouble() < chance → return unchanged`; `deltaMovement.divide(hF, vF, hF)`; `add(−dx/|d|·h, v, −dz/|d|·h)`; `y = min(y, verticalLimit)`. Attributes legacy `0.4/0.4/0.4000000059604645/2.0/2.0` (`BuiltinCombatProfiles.java:23`). `needsSync = true` set after the event (`LE:2132`) | INFO |

Notes: (a) `needsSync` is set even when the resistance roll skipped the knockback (1.8 set `ai` only inside the applied branch): one extra
velocity packet to viewers, no gameplay effect. (b) The profile used is the **attacker's** (`KnockbackHelper.profile(source.getEntity())`,
fallback profile for non-living attackers), never the victim's. (c) PandaSpigot `0014` only parameterises the constants; at defaults the
formula is vanilla 1.8.

### D2 — Direction

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/EntityLiving.java:792-801`: `entity = damagesource.getEntity()` (= owner for `EntityDamageSourceIndirect`, `$P/EntityDamageSourceIndirect.java:16-18`); `d0 = entity.locX − locX`; loop `while (d0²+d1² < 1.0E-4) random (nextDouble−nextDouble)·0.01` | `LE:1590-1613` `dealDefaultKnockback`: projectiles → `Projectile#calculateHorizontalHurtKnockbackDirection` (`$R/.../Projectile.java:602-611`: `hurt − source.getEntity()` when the owner exists, else arrow motion), then negated; otherwise `sourcePosition − victim`; `LE:2100-2103` loop with **1.0E-4** (vanilla 1.0E-5 kept dead). `AbstractThrownPotion.java:215` forces `super` | INFO |

All projectile types (`FishingHook`, `Snowball`, `ThrownEgg`, `ThrownEnderpearl`, `AbstractThrownPotion`, `AbstractArrow`, `ThrownTrident`)
reach `dealDefaultKnockback` with `directEntity = projectile` and `entity = owner`, so they resolve to the shooter position. Paper's
`Math.abs(xd) > 200 → random` guard (`LE:1603-1608`) replaces 1.8's unbounded direction when the owner is far away: a shooter 200+ blocks
away gives a random direction instead of the true one — LOW edge (bow range is 120 blocks). **Owner left / died:** modern `getOwner()` resolves an
`EntityReference` in the current level; a logged-out or cross-dimension shooter yields `null` → `LE:1591` returns (no knockback). 1.8 kept
the `Entity` object and used its stale coordinates. Not verified in game; LOW.

### D3 — No attacker

Modern `hurtServer` skips `dealDefaultKnockback` for `NO_KNOCKBACK` sources (`LE:1549`); the tag (`$R/../resources/data/minecraft/tags/damage_type/no_knockback.json`)
covers explosion, player_explosion, bad_respawn_point, in_fire, lightning_bolt, on_fire, lava, hot_floor, sulfur_cube_hot, in_wall, cramming,
drown, starve, cactus, fall, ender_pearl, fly_into_wall, out_of_world, generic, magic, wither, dragon_breath, dry_out, sweet_berry_bush,
freeze, stalagmite, outside_border, generic_kill, campfire, spear. Every 1.8 source without an entity (`$P/DamageSource.java:3-17`: FIRE,
LIGHTNING, BURN, LAVA, STUCK, DROWN, STARVE, CACTUS, FALL, OUT_OF_WORLD, GENERIC, MAGIC, WITHER) is in it → no knockback on both sides. Differences:

| Source | 1.8 | Selenium | verdict |
|---|---|---|---|
| anvil / falling block | plain `DamageSource` (`:16-17`), no entity → no knockback | `DamageSources.java:179-187` carry the falling-block entity, types not in `no_knockback` → knockback away from the block | LOW (anvil traps) |
| ghast fireball without owner | `fireball(fireball, null)` → entity = the fireball → knockback from it | `unattributed_fireball`, `Projectile && entity == null` → return (`LE:1591`) | LOW |
| dispenser arrow / potion | `arrow(arrow, null)`, `b(potion, null)` → no knockback | `LE:1591` return | INFO |
| thorns | `a(entity)` = wearer → knockback on the attacker | `thorns` not in `no_knockback`, entity = wearer → same | INFO |
| spear (26.x) | n/a | in `no_knockback` → no base knockback (own gameplay, area N5) | INFO |

### D4 — Melee extra knockback

| 1.8 (`$P/EntityHuman.java`) | Selenium | verdict |
|---|---|---|
| `:971-975` `i = enchant + (sprinting ? 1 : 0)`; `:1012-1023` inside `if (flag2) if (i > 0)`: `entity.g(−sin·i·0.5, 0.1, cos·i·0.5)`, `motX,Z *= 0.6`, `setSprinting(false)`; `:1025-1050` velocity packet to a player victim then motion restored to `d0,d1,d2` | `Player.java:1069-1078`: `power = getKnockback(…) + (knockbackAttack ? sprintExtraPower : 0)`; `getKnockback` (`LE:1986-1992`) = `ATTACK_KNOCKBACK` attribute (0 for players) + `modifyKnockback` (Knockback enchant `AddValue perLevel 1.0`, `Enchantments.java:688`) ÷ `enchantmentFriction` (1.0); `KnockbackHelper.extra` → `(power·0.5, power·0.1)`; `Player#selenium$causeExtraKnockback` (`:1226-1266`): guard `h > 0 ‖ v > 0`, `LegacyKnockbackFormula#applyExtra` adds `(−sin·h, extraVertical 0.1, cos·h)` **flat 0.1** like 1.8, attacker `multiply(0.6, 1, 0.6)`, `needsSync`, `resetsSprint`; `:1268-1290` `PlayerVelocityEvent`, `ClientboundSetEntityMotionPacket`, `setDeltaMovement(oldMovement)` | INFO |

Order is 1.8's: base knockback inside `hurtServer`, then extra, then the packet. The extra is not subject to the resistance roll in either
(1.8 `g()` unconditional; `applyExtra` unconditional). `knockbackAttack` is `isSprinting() && fullStrength` with full strength always true (context §4).

### D5 — Mobs

| 1.8 | Selenium | verdict |
|---|---|---|
| `$P/EntityMonster.java:63-80`: `i = knockback enchant`; after a registered hit `entity.g(−sin·i·0.5, 0.1, cos·i·0.5)`, `motX,Z *= 0.6`; base knockback from `damageEntity` | `Mob.java:1622-1633`: `KnockbackHelper.extra(this, source, getKnockback(…))` (mob's profile; `ATTACK_KNOCKBACK` attribute + enchant) → `LivingEntity#selenium$causeExtraKnockback` (`LE:3432-3445`): `livingTarget.selenium$knockback(h, v, sin, −cos, …)` i.e. the **base** formula (halve, `−dir·h`, `+v`, cap) then `multiply(0.6,1,0.6)` | LOW |

With a Knockback I sword a zombie's extra on 1.8 adds `0.5` horizontal and `0.1` vertical on top of the base; on Selenium it halves the
victim's motion again and adds `0.5`/`0.1` capped at 0.4. Only `Player` overrides this with `applyExtra`. Fix: make `LivingEntity#selenium$causeExtraKnockback`
call `KnockbackHelper.applyExtra` like the `Player` override (one patch hunk). Base mob knockback (`dealDefaultKnockback` with the mob as
`source.getEntity()`) is the legacy formula ✓. Difficulty scaling of mob damage: area C11.

### D6 — Arrow Punch

| 1.8 `$P/EntityArrow.java:279-284` | Selenium `AbstractArrow.java:572-583` | verdict |
|---|---|---|
| `if (knockbackStrength > 0) { f3 = |motXZ|; if (f3 > 0) entity.g(motX·k·0.6/f3, 0.1, motZ·k·0.6/f3) }` after `damageEntity` | `knockback = modifyKnockback(firedFromWeapon, …)` (Punch `AddValue perLevel 1.0`, `Enchantments.java:880-881`); `if (> 0)`: `movement.xz.normalize() × k × 0.6 × (1 − KNOCKBACK_RESISTANCE)`; `if (lengthSqr > 0) mob.push(x, 0.1, z, this)` (`Entity.java:2505-2520`: add delta, `needsSync`) after `hurtServer` (`:532`) | INFO except the resistance factor (LOW, D10) |

### D7 — 0-damage projectiles

`FishingHook.java:357` `hurtServer(thrown(this, owner), 0.0F)`, `Snowball.java:93-94` (`blaze ? 3 : 0`), `ThrownEgg.java:98` (0), `ThrownEnderpearl.java:122`
(`hitEntityDamage` 0) all use the `thrown` type, which is not in `no_knockback`; `KnockbackHelper.source` maps the direct entity to
`FISHING_HOOK/SNOWBALL/EGG/ENDERPEARL` and `SeleniumKnockbackProfile#attributes(source)` returns the per-source attributes (legacy profile
sets none, so the melee values apply). 0-damage acceptance path: area C7. 1.8: `$P/EntityFishingHook.java:210`, `EntitySnowball.java:26`,
`EntityEgg.java:26`, `EntityEnderPearl.java:32` all `damageEntity(projectile(this, shooter), 0)`. INFO; in-game V3/V4.

### D8 — Explosions

| Item | 1.8 `$P/Explosion.java:137-176` | Selenium `ServerExplosion.java:472-545`, `ExplosionDamageCalculator.java:27-37` | verdict |
|---|---|---|---|
| distance | `d7 = dist(feet, center) / f3` (f3 = size·2) | `dist = dist(feet, center) / doubleRadius` | INFO |
| direction | eye position − center, normalised | `getEyePosition() − center`, normalised | INFO |
| exposure | `getBlockDensity` | `getBlockDensity` | INFO |
| damage | `(float)(int)((d13² + d13)/2 × 8 × f3 + 1)` | `(float)((pow² + pow)/2 × 7 × doubleRadius + 1)` | **MEDIUM** |
| knockback | `d14 = d13 − floor(d13 × blastLvl × 0.15)` (`EnchantmentProtection.java:72-80`) → `g(d8·d14, d9·d14, d10·d14)`; `disable-explosion-knockback` false | `(1 − dist) × exposure × 1.0 × (1 − EXPLOSION_KNOCKBACK_RESISTANCE)`; blast protection gives `0.15/level` (`Enchantments.java:246-250`); event; `pushFromExplosion` → `push` (`Entity.java:2496-2520`) | LOW (D8.2) |
| i-frames | `forceExplosionKnockback` when `f <= lastDamage` → knockback still applied | `hurtServer` returns false in the window but `lastDamageCancelled` stays false → knockback applied | INFO |
| player packet | `k.put(player, d·d13)` (unreduced) | `hitPlayers.put(player, knockback)` (post-event, post-resistance) | INFO |

**D8.1.** With `doubleRadius = 8` (TNT), a fully exposed player at the centre takes `(1+1)/2·8·8+1 = 65` on 1.8 (then the modifier chain)
and `57` on Selenium; at `pow = 0.5`: `(0.25+0.5)/2·8·8+1 = 25` vs `22`. 1.8 also truncated to an integer before the chain. Fix: a
`CombatProfile` value `explosionDamageFactor` (legacy 8, modern 7) plus `truncatesExplosionDamage` (legacy true), applied in
`ExplosionDamageCalculator#getEntityDamageAmount` (victim profile for living entities, fallback otherwise); or a one-line patch if the owner
prefers no profile value. **D8.2.** For `d13 ≤ 1` and level ≤ 6, `floor(d13 × 0.15 × level)` is always 0, so 1.8 never reduced explosion
knockback through Blast Protection. Fix: extend the existing `blast_protection.json.patch` to drop the `attributes` effect
(`EXPLOSION_KNOCKBACK_RESISTANCE`); the enchantment keeps its EPF table.

### D9 — Velocity sync

| 1.8 `$P/EntityTrackerEntry.java` | Selenium `ServerEntity.java` | verdict |
|---|---|---|
| `:246-268`: `velocityChanged` (set by `Entity#ac()` `$P/Entity.java:1166-1168`, called from `damageEntity:789` unless DROWN) → `PlayerVelocityEvent` → `broadcastIncludingSelf(PacketPlayOutEntityVelocity)` | `:243-264`: `syncVelocity` (set by `markHurt()` `Entity.java:2523-2525`, called from `hurtServer` `LE:1544-1546` unless `NO_IMPACT` = drown or shield-blocked) → `PlayerVelocityEvent` → `sendToTrackingPlayersAndSelf(ClientboundSetEntityMotionPacket)` | INFO |
| `:165-178`: motion broadcast to viewers only when `u` (trackDelta; false for players) | `:193-209`: broadcast to viewers when `needsSync ‖ trackDelta` and `diff > 1e-7` | INFO (extra packets about the victim to *other* players; cosmetic interpolation) |

Both run in the tracker phase after the entity tick (context §4, patch 0010 part 1). Sword blocks keep `markHurt` (`!selenium$blockedShield`), as 1.8.

### D10 — Resistance semantics

Legacy and detailed formulas roll once per base knockback (`LegacyKnockbackFormula.java`, `DetailedKnockbackFormula.java`: `clamp(0,1)`,
`nextDouble() < chance → skip`); extra (`applyExtra`) is never rolled — both as 1.8 (`a()` rolled, `g()` did not). Default
`KNOCKBACK_RESISTANCE` is 0 (`Attributes`), netherite gives 0.1 per piece (`ArmorMaterials.java:30-32`). Two modern paths still *scale*
by resistance: arrow Punch (D6) and `ModernKnockbackFormula` (modern profile only). Explosions use the separate
`EXPLOSION_KNOCKBACK_RESISTANCE` (blast protection only), so netherite does not affect them. Fix for Punch: multiply by `(1 − res)` only when
the victim's profile is not legacy, or roll the chance there too.

### D11 — Events

Base knockback: one `selenium$callEntityKnockbackEvent` per call (`LE:2127`; `CraftEventFactory.java:2236-2260`: legacy Bukkit
`EntityKnockbackByEntityEvent` then Selenium's `EntityKnockbackByEntityEvent` with horizontal/vertical force; uncancelled → vector unchanged,
`setDeltaMovement(original + event knockback)`). Explosions: one per living victim (`ServerExplosion.java:532`). Melee extra under the legacy
formula: `applyExtra` adds the vector directly — **no event**; vanilla's `EntityKnockbackByEntityEvent` for the extra sits in dead code
(`Player.java:1250-1266`, `if (false)`). Arrow Punch: `EntityPushedByEntityAttackEvent` via `push(…, this)`. So a melee hit fires one knockback
event (1.8 CraftBukkit fired none); plugins expecting Paper's two will see one. INFO for parity, worth a note in the API docs.

### D12 — Sources that never knock back

Cross-checked with the tag list above and area C's mapping: fire (in_fire/on_fire/lava), poison/wither/magic (`magic`, `wither`,
`indirect_magic` from a dispenser), starvation, drowning, fall, void, cactus, lightning → no knockback on both. `indirect_magic` thrown by a
player (harming potion): 1.8 entity = thrower → knockback; Selenium the same (not in `no_knockback`, direction from the owner). INFO.

## 3. Needs in-game measurement

V3/V4 (rod, snowball, pearl knockback), V5 (base knockback distribution, netherite roll), V12 (explosion damage and knockback, before/after D8.1),
new V23: zombie with Knockback II sword vs player (D5).

## 4. Facts relied on

1.8: `$P/EntityLiving.java:711-830, 897-917`; `$P/EntityHuman.java:944-1062`; `$P/EntityMonster.java:63-93`; `$P/EntityArrow.java:274-290`;
`$P/Explosion.java:125-185`; `$P/EnchantmentProtection.java:62-80`; `$P/EntityTrackerEntry.java:111, 160-182, 240-270`; `$P/Entity.java:1159-1168`;
`$P/DamageSource.java` (all), `$P/EntityDamageSource.java`, `$P/EntityDamageSourceIndirect.java:12-18`; `$P/EntityFishingHook.java:205-215`;
`$P/EntitySnowball.java:24-28`, `EntityEgg.java:26`, `EntityEnderPearl.java:32`; `PandaSpigotWorldConfig.java:49-56`.
Selenium: `LE:1540-1613, 1770, 1982-1992, 2094-2163, 3424-3445, 3575-3600`; `Player.java:1030-1120, 1218-1296`; `Mob.java:1605-1640`;
`Projectile.java:595-612`; `AbstractThrownPotion.java:210-218`; `AbstractArrow.java:532, 572-583`; `FishingHook.java:357`; `Snowball.java:86-94`;
`ThrownEgg.java:98`; `ThrownEnderpearl.java:122`; `ServerExplosion.java:472-545`; `ExplosionDamageCalculator.java:27-37`; `ServerEntity.java:186-268`;
`Entity.java:2453-2528`; `DamageSources.java:20-70, 179-263`; `Enchantments.java:158-162, 246-250, 676-688, 867-881`; tags under
`$R/../resources/data/minecraft/tags/damage_type/`; `$K/KnockbackHelper.java`, `LegacyKnockbackFormula.java`, `DetailedKnockbackFormula.java`,
`ModernKnockbackFormula.java`, `SeleniumKnockbackProfile.java:37-39`; `BuiltinCombatProfiles.java:20-28`; `ArmorMaterials.java:9-32`;
`work/selenium/paper-server/.../CraftEventFactory.java:2236-2260`.

## 5. Out of scope / handed to other areas

- **C**: i-frame/partial-hit acceptance (C5 finding affects whether a knockback happens at all), damage exhaustion, difficulty scaling.
- **B12**: mob damage composition; **B7**: thorns chance/damage (knockback side verified here).
- **E**: arrow damage/crit randomness, `uncertainty`; **G**: pearl `keepsVelocityAfterTeleport` and teleport velocity (report A, A6).
- **N5/N4**: spear in `no_knockback`, mace smash and wind charges go through `selenium$knockback` (not audited here).
- **A7**: the victim's water/lava replay velocity that this formula halves (report A, A7.1).
