# Audit plan: every gameplay area that affects 1.8 combat

Date: 2026-11-16. Branch `audit/motion`. Minecraft patch stack: 17 feature patches
(`work/selenium/selenium-server/minecraft-patches/features/0001` … `0017`) plus the per-file patches in
`work/selenium/selenium-server/minecraft-patches/sources` and the data overrides in `work/selenium/selenium-server/minecraft-patches/resources`.

Goal: a player on a 1.8 client (through ViaRewind/ViaBackwards/ViaVersion) must not be able to tell Selenium apart
from PandaSpigot 1.8.8 combat-wise, from the *server's* side. Client-side behaviour, world generation, modern
tick-loop backports that already exist in Paper, and anything that is not combat are out of scope. Spigot/Paper 1.8
"bugs" that shaped 1.8 combat (rod and snowball knockback, 0-damage hits, bow boosting, …) are in scope and must be
reproduced, not corrected.

The first audit (`docs/audit-plan-combat-core.md`, results in `docs/audit-report-combat-core.md`,
`docs/audit-report-tickloop-player-tick.md`, fixes in `docs/fixes-combat-core.md`) covered hit cadence, sword
blocking, movement packet handling, the per-packet simulation and the tick loop. This plan covers everything else,
and re-opens the parts of that audit that were left incomplete (section 3, area A).

---

## 1. Method (applies to every step)

**Sources.**

| Side | Where | Notes |
|------|-------|-------|
| PandaSpigot 1.8.8 | `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server` (+ `org/spigotmc`, `org/github/paperspigot`, `com/hpfxd/pandaspigot/config`) | PandaSpigot = PaperSpigot 1.8.8 + `references/pandaspigot/patches/server`. Both config layers (`spigot.yml`, `paper.yml`, `pandaspigot.yml`) are part of the reference behaviour at their **default** values unless a 1.8 PvP fork is known to change them. |
| Selenium | `work/selenium/selenium-server/src/minecraft/java` (git repo; tag `base` = Pufferfish/Paper 26.3 baseline, one commit per feature patch, `8cd89214 selenium File Patches` for the per-file patches) | `git -C work/selenium/selenium-server/src/minecraft/java diff base -- <file>` shows exactly what Selenium changed. Selenium's own classes live in `work/selenium/selenium-server/src/main/java/com/moonlightpowered/selenium` and the API in `selenium-api`. Data overrides in `minecraft-patches/resources/data`. |
| Via layer | `references/viarewind`, `references/viabackwards`, `references/viaversion` | Read only to confirm which packets a 1.8 client can actually produce and to know what the client never sends. Never audited for parity (client side). |

**Procedure for every behaviour listed below.**

1. Locate the 1.8 implementation (method + line) and the Selenium implementation (method + line, and which patch
   introduced the change, if any).
2. Compare: constants, formula, operation order, conditions, side effects, which tick/packet handler it runs from,
   and what is sent to the client (packet and timing).
3. Record one row per behaviour in the report: `ID | behaviour | 1.8 (file:line) | Selenium (file:line, patch) | verdict`.
4. Verdict scale (same as the previous reports):
   - **HIGH** – a 1.8 player notices in normal PvP (damage, knockback, hit acceptance, movement set-backs).
   - **MEDIUM** – noticeable in specific but common situations (potions, bows, rods, pearls, hunger).
   - **LOW** – measurable but rarely perceived.
   - **INFO** – verified identical, or a documented intentional difference (link to `work/selenium/docs/UNIMPLEMENTED_FEATURES.md`
     or to a TODO decision).
5. Every non-INFO row gets a fix suggestion: profile value, config default, data override, or patch. Prefer, in that
   order: data components/datapack override → combat profile value (legacy default = 1.8, modern default = Paper) →
   config default → new patch, which is the project's stated design rule (README "Design").

**Pass criterion for a source step.** The behaviour is *identical* (same result for every input, same tick, same
packets), or it differs only in a way documented as intentional. "Equivalent for practical purposes" is allowed only
when the report states the exact inputs for which results differ and why a 1.8 client cannot produce them.

**Pass criterion for an in-game step (section 4).** Deterministic quantities (damage, positions, velocities, tick
counts) match PandaSpigot to within floating-point tolerance (`1e-6` per tick for physics, exact for integers).
Random quantities (arrow damage, enchantment protection, trajectory noise) match in support (min/max) and in
distribution (N ≥ 200 samples, two-sample Kolmogorov–Smirnov p > 0.05, or identical histograms when the random
source is discrete). Counters that must be zero (set-backs, kicks) are zero.

**Reporting.** One report file `iterations/0001.general-audit/audit-report-combat-areas.md`, one section per area below (A … P), each with
the summary table, the detailed rows, and a "needs in-game measurement" list that feeds section 4. Fixes go to a
separate `iterations/0001.general-audit/fixes/fixes-combat-areas.md` like last time.

---

## 2. Inventory step (do first)

Build the map that every later step uses:

1. For each feature patch and each file patch, list the Selenium-marked hunks (`grep -n "Selenium"` in the applied
   repo) and assign each hunk to one of the areas below. Anything unassigned is a gap in this plan; add it.
2. For each `CombatProfile`, `KnockbackProfile`, `ProjectileProfile`, `PearlProfile` value, write down the legacy
   default (`BuiltinCombatProfiles.LEGACY`) and the 1.8 constant it stands for (file:line in PandaSpigot). Values
   with no 1.8 counterpart are fork features (detailed knockback, pearl assistance) and are only checked for "off by
   default".
3. List the 1.8 config options that touch combat with their defaults (section O has the list) and find where Selenium
   gets the same value from (profile, Paper/Spigot config default, hardcoded).
4. List the PandaSpigot server patches that change combat behaviour relative to vanilla 1.8.8 and check each is
   accounted for: `0014 Configurable knockback`, `0030 Configurable arrow trajectory`, `0083 Backport ArrowDMG fix`,
   `0084 Random arrow damage toggle`, `0102 Fix GH-244 Hit Registration`, `0108 Fix collision detection of entities
   with blocks`, `0031 Prevent fishing hooks from using portals`, `0017 Smooth teleportation`, `0129 Entity tracking
   range vanilla option`, `0124 Fix vanilla spawn protection`, `0119 Fix spawn point radius on respawn`, `0050 packet
   limiter`. Read the body of `0083` and `0108`: their titles do not say what they change.

---

## 3. Gameplay areas

Each area lists: scope, the 1.8 classes, the Selenium classes/patches, the behaviours to verify (the checklist is the
test), and in-game checks it feeds. Priority is the order a 1.8 player would notice a mismatch.

### A. Movement and attack handling: leftovers from the first audit (re-opened)

The first audit's report and fixes are solid for what they covered; these items were planned but not reported, were
reported as "needs in-game confirmation" and never measured, or regressed when the patch stack was rebuilt from 29 to
17 patches.

| ID | Item | Why it is open | How to verify / pass |
|----|------|----------------|----------------------|
| A1 | **Crouching eye height 1.54 (regressed).** The first report relied on "patch 0025" giving crouching players a 1.54 eye height. That patch is not in the current stack: `Player.java` in the applied repo has no 1.54, so crouching uses the modern 1.27. | Eye position is the origin of `AttackRange` (reach check), `hasLineOfSight` (mob targeting, any remaining LOS logic), arrow/throwable/fishing-hook spawn height (`getEyeY() - 0.1`), `isEyeInFluid` (drowning), and `ServerPlayer` block-interaction raycasts. 1.8 `EntityHuman.getHeadHeight()`: 1.62, minus 0.08 when sneaking. | Diff `Player#getDefaultDimensions`/`EntityDimensions` CROUCHING eye height against 1.8; expect 1.54 server-side. Pose dimensions (1.5 tall box) stay as documented in `UNIMPLEMENTED_FEATURES.md` item 1 but see K2. In-game: sneaking bot shoots an arrow at pitch 0; arrow spawn y must be feet + 1.44 on both servers. |
| A2 | **Unmeasured fixes.** `docs/fixes-combat-core.md` ends with "Verify in game still needs to be checked". | Fall damage 5/10/23 blocks (M1), blocking vs bypass damage types (B2), 3-second respawn protection (S5), no arm swing on block start (B5), no set-backs after arrow/rod/explosion velocity (M1). | Section 4 scenarios V6, V7, V11, V15, V19. |
| A3 | **Hit-cadence harness.** `docs/audit-report-tickloop-player-tick.md` §6 E describes the logging patch + scripted clients needed to close the "2 vs 3 hits" question; never built. | Without it, every cadence claim is source-only. | Section 4 V1 with the logging patch (`work/selenium/docs/patches/0001` extended per §6 E). |
| A4 | **Player command packets.** Plan step 7 listed sprint/sneak flags; the report has no row for `handlePlayerCommand` (START/STOP_SPRINTING, PRESS/RELEASE_SHIFT_KEY, START_RIDING_JUMP) vs 1.8 `PacketPlayInEntityAction`, nor for `ServerboundPlayerInputPacket` (emulated by ViaBackwards) feeding `setShiftKeyDown`. | Sprint state gates the extra knockback and the crit; sneak state gates eye height (A1) and edge back-off. | Row per command: what the server sets, validation (1.8 validates nothing), what cancels sprint server-side (list every `setSprinting(false)` call in both: 1.8 expects only the attack reset and respawn/dimension change; modern has more, e.g. `Player#tick`/`aiStep` hunger or collision checks). |
| A5 | **Vehicle movement.** `handleMoveVehicle` and attacking/being attacked while riding (horses in HCF). 1.8 `PlayerConnection#a(PacketPlayInFlying)` vehicle branch, `EntityPlayer#l()` while riding, crit requires `vehicle == null`, reach measured from the rider's position. | Not covered by the first report. | Rows: position source while riding, moved-too-quickly for vehicles, crit/sprint while riding, knockback applied to the rider vs the vehicle (1.8 `EntityLiving#a` on a riding entity moves the rider only; modern `knockback` + `Entity#isPassenger` rules). LOW unless a target game mode uses horses. |
| A6 | **Teleports.** `internalTeleport` relative flags and their effect on `deltaMovement`, `fallDistance` reset, `awaitingPositionFromClient` packet dropping (1.8 `checkMovement`), set-back packets after `PlayerMoveEvent` cancellation. | Only the ack path was reported. | Rows per teleport cause: plugin teleport, pearl (area G), respawn, set-back. Expected 1.8: `setLocation` keeps motion, `fallDistance = 0` only where 1.8 resets it explicitly. PandaSpigot `smooth-teleportation` defaults to `false`: INFO. |
| A7 | **Fluid, ladder and edge physics in the server-side replay.** Plan step 8 covered constants only. | The server-side motion is what legacy knockback halves, so the server's own `travel` matters even though the client is authoritative. | Compare `LivingEntity#travelInFluid`/`travelInAir`/`handleOnClimbable`/`maybeBackOffFromEdge` with 1.8 `EntityLiving#g(float,float)` and `Entity#move`: water drag 0.8 + gravity 0.02, lava 0.5, ladder clamp ±0.15 / climb 0.2 / sneak 0, fluid pushing scale (`Entity#updateFluidHeightAndDoFluidPushing` 0.014 vs 1.8 `World#handleMaterialAcceleration`), depth strider absent in 1.8, `jumpInLiquid` 0.04 vs 1.8 `motY += 0.04`. Pass: identical per-tick velocity for the same inputs (section 4 V2 with victims in water and on ladders). |
| A8 | **Per-packet simulation vs tick-start pushing order.** 1.8 `EntityLiving#m()` runs travel then `bL()` (push) inside the same move-packet tick; Selenium runs `pushEntities` in the tick-start `aiStep` and `travel` per packet afterwards. | One-tick phase shift of push velocity into the knockback halving. | Row with the exact sequence in both; measure with V13. LOW. |
| A9 | **`handleAnimate` / left-click-air path.** Swing packet → `PlayerArmSwingEvent`, `PlayerInteractEvent(LEFT_CLICK_AIR)` raytrace, `resetAttackStrengthTicker` (no-op). | Reported as INFO for hit logic only. | Confirm nothing in the swing path can cancel or delay the following attack packet, including Paper's `PlayerArmSwingEvent` cancellation semantics. INFO expected. |
| A10 | **Interaction rate limits.** Paper `spam-limiter` (incoming packet threshold) vs PandaSpigot `limit-player-interactions` (`0050`, 4 packets / 30 ms). | Reported as "both above realistic rates" without numbers for attacks. | Compute the worst-case accepted attack+swing+use rate under both limiters with a 1.8 client clicking at 20 cps while block-hitting; pass if neither limiter drops packets at that rate. |

### B. Melee damage composition (attacker side)

1.8: `EntityHuman#attack`, `EnchantmentManager#a(ItemStack, EnumMonsterType)`, `EnchantmentManager#a(EntityLiving, Entity)`
(post-attack: thorns, fire aspect, knockback), `ItemSword`/`ItemTool#a(ItemStack, EntityLiving, EntityLiving)`,
`MobEffectAttackDamage`, `EntityMonster#r(Entity)` (mob attacks).
Selenium: `Player#attack`, `EnchantmentHelper#getDamageBonus`/`doPostAttackEffects`/`modifyKnockback`,
`Items` file patch (tool damage), `MobEffects` (patch 0004), enchantment JSON overrides, `Mob#doHurtTarget`.

| ID | Behaviour | 1.8 reference | Pass |
|----|-----------|---------------|------|
| B1 | Weapon damage table: sword 4/5/6/7/4 (wood/stone/iron/diamond/gold), axe 3/4/5/6/3, pickaxe 2/3/4/5/2, shovel 1/2/3/4/1, hoe 0, fist 1, `ATTACK_DAMAGE` base 1.0. | `Item.ToolMaterial` damage + `ItemSword`/`ItemTool` modifiers. | `Items` file patch sets exactly these for every 1.8 material. Netherite continues each formula one point above diamond (sword 8, axe 7, pickaxe 6, shovel 5); copper sits at its tier (area N policy). Record the resulting values; a finding only if the formula is broken. |
| B2 | Crit: `×1.5` applied to the base (attribute) damage only; enchantment bonus added afterwards (`f += f1`), so Sharpness is not multiplied. Conditions as reported (falling, not on ladder/water/blind/riding, sprint allowed). | `EntityHuman#attack` | `Player#attack`: `baseDamage *= criticalDamageMultiplier` before `+ enchantedDamage`. Verify `enchantedDamage` excludes the Strength multiplier (attribute) and includes only enchantment effects. |
| B3 | Strength `+130 %` of total per level (operation 2), Weakness `−0.5` flat per level; both read from `paper.yml` `effect-modifiers.*` defaults 1.3 / −0.5. | `MobEffectAttackDamage#a`, `PaperSpigotConfig` | Patch 0004 values 1.3 `ADD_MULTIPLIED_TOTAL` and −0.5 `ADD_VALUE`; confirm modern multiplies the amount by `amplifier + 1` (`MobEffect#createModifier`) so Strength II = ×3.6, and that the modifier stacks with the weapon modifier the same way (1.8 operation order 0 → 1 → 2). |
| B4 | Sharpness `1.25 × level` (datapack override), Smite/Bane of Arthropods `2.5 × level`, Sharpness allowed on axes via anvil. | `EnchantmentWeaponDamage#a` | Overrides in `resources/data/minecraft/enchantment`; `supported_items` includes axes, `primary_items` swords only. |
| B5 | Fire Aspect: victim set on fire for 1 tick *before* damage (so the hit is not a "burning" hit for crits? no, for `isBurning` checks), then `4 × level` seconds after a successful hit, extinguished if the hit failed. | `EntityHuman#attack` lines around `flag1`/`setOnFire` | Modern applies fire in `doPostAttackEffects` after damage only. Determine whether any observable differs (damage immunity frames: the burn tick damage arrives 20 ticks later in both; `extinguish` on failed hit). Likely INFO. |
| B6 | Knockback enchantment and sprint extra: `i = level + (sprinting ? 1 : 0)`, applied only if `i > 0`. | `EntityHuman#attack` | Covered by area D (D4). |
| B7 | Thorns: chance `0.15 × level`, damage `1 + nextInt(4)`, applies to `damagesource.getEntity()` (so arrows trigger thorns on the shooter at any distance), extra durability loss on the armor piece. | `EnchantmentThorns#b`, `EnchantmentManager#a(EntityLiving, Entity)` | Modern thorns effect definition + `doPostAttackEffects(level, victim, source)`; check Paper's distance checks do not exclude shooters, and whether thorns damage knocks the attacker back (1.8 thorns source has an entity → base knockback applies; modern `thorns` damage type may be in `no_knockback`). |
| B8 | Weapon durability per hit: sword 1, axe/pickaxe/shovel 2, hoe 0; no durability loss when the hit is not accepted (i-frames). | `ItemSword#a`, `ItemTool#a` | Modern `WEAPON` component `item_damage_per_attack`; verify tools get 2 and that `hurtAndBreak` only runs when `attack` registered a hit (1.8 calls `a()` only on `flag2`). |
| B9 | Attack exhaustion 0.3 (`spigot.yml` `hunger.combat-exhaustion`, 1.8 default 0.3). | `EntityHuman#attack` → `applyExhaustion(0.3)` | Modern `spigotConfig.combatExhaustion` defaults to 0.1. Must be 0.3 for legacy (area I / O). |
| B10 | Hit sounds: 1.8 plays no attack sounds (`playsAttackSounds=false`) but does play `damage.hit`? | `EntityLiving#damageEntity` `bo()` hurt sound | Verify the victim hurt sound is still broadcast (it is a `LivingEntity#playHurtSound`, not an attack sound). INFO expected. |
| B11 | Sweep attack disabled, `attackStrengthTicker` ignored, spin attack disabled. | n/a | Already reported INFO; confirm still true after stack rebuild (`isSweepAttack` false, `getAttackStrengthScale` constant, `ATTACK_SPEED` base 80). |
| B12 | Mob melee attack: `EntityMonster#r(Entity)` damage = attribute + weapon enchant bonus, knockback enchant extra, fire aspect; zombie/skeleton/spider values (3/2/2 normal). | `EntityMonster#r`, `EntityZombie` attributes | `Mob#doHurtTarget` and `Monster` attributes; difficulty scaling `EntityPlayer#damageEntity` easy `f/2+1` vs modern `min(f/2+1, f)`. LOW (Survival Games only). |
| B13 | Attacking while `isUsingItem` (block-hitting), in creative, as spectator, attacking a dead/invisible/vehicle entity, `PrePlayerAttackEntityEvent`. | `EntityHuman#attack` guards | Already INFO for blocking; add rows for the other guards. |

### C. Damage intake and mitigation (victim side)

1.8: `EntityLiving#damageEntity`, `EntityLiving#d(DamageSource, float)` (modifier chain),
`EntityLiving#applyArmorModifier`/`damageArmor`, `EnchantmentManager#a(ItemStack[], DamageSource)` (EPF),
`EntityHuman#damageEntity`, `EntityPlayer#damageEntity`, `DamageSource` flags, `CombatTracker`.
Selenium: `LivingEntity#hurtServer`/`handleEntityDamage`/`getDamageAfterArmorAbsorb`, `CombatRules` (patch 0009),
`ServerPlayer#hurtServer`, damage type JSON/tags, patch 0006 (sword block path).

| ID | Behaviour | 1.8 reference | Pass |
|----|-----------|---------------|------|
| C1 | Armor: `damage × (25 − armor) / 25`, no toughness, armor value from items (leather 7, gold 11, chain 12, iron 15, diamond 20), no cap other than item values. | `EntityLiving#d`, `EntityLiving#br()` | Patch 0009 `CombatRules`; confirm the toughness branch is unreachable, netherite's toughness has no effect, and the modern `ARMOR` attribute max (30) cannot exceed 1.8's effective range through attributes or commands. |
| C2 | Armor durability: `f / 4`, min 1, applied to every armor piece, only for sources that do not ignore armor. | `EntityLiving#damageArmor` | `LivingEntity#hurtArmor` → `doHurtEquipment`; same divisor, min 1, slot set equals 1.8's four slots, damage-type filter equals 1.8 `ignoresArmor`. |
| C3 | Enchantment protection (EPF): per-item lookup tables (patched JSON), sum, then `epf = ((k+1)>>1) + rand((k>>1)+1)`, capped 20, `damage × (25 − epf)/25`; Protection applies to everything except `ignoresInvulnerability`; Fire/Blast/Projectile/Feather Falling filtered by source flags. | `EnchantmentManager#a(ItemStack[], DamageSource)`, `EnchantmentProtection#a` | Patch 0009 `selenium$getDamageAfterMagicAbsorb`; verify `EnchantmentHelper#getDamageProtection` sums the same tables with the same damage-type filters (modern tags vs 1.8 flags, especially `ender_pearl`, `thorns`, `magic`, `wither`, `fall`). |
| C4 | Resistance `× (25 − 5 × (amp+1)) / 25`, Absorption after everything, hard hat (helmet vs falling block) first, blocking second. Modern adds a "freezing" step: must be inert. | `EntityLiving#d` | Chain order row already reported; verify the arithmetic of each step and the Resistance V immunity edge (`k < 0`). |
| C5 | Partial damage inside the i-frame window combined with blocking: 1.8 `d(source, f − lastDamage)` runs the modifier chain on the *difference*. Patch 0006 carries a TODO about this. | `EntityLiving#damageEntity` lines 732-741 | Resolve the TODO: `handleEntityDamage(..., lastHurt)` must reduce the difference the same way. In-game V7. |
| C6 | Damage source properties: which 1.8 sources `ignoresArmor`, `isFire`, `isMagic`, `isExplosion`, `isProjectile`, `ignoresInvulnerability`, exhaustion cost 0.3 (0 for starve). | `DamageSource` | Map each to the modern damage type JSON (`exhaustion`, `scaling`) and tags (`bypasses_armor`, `is_fire`, `bypasses_invulnerability`, `no_knockback`, `no_impact`, `bypasses_effects`). Produce the full mapping table; every mismatch that a player can experience is a finding. Modern `exhaustion` is 0.1 for most types vs 1.8 0.3: expect a datapack override. |
| C7 | Zero and negative damage: 1.8 accepts 0-damage hits for players (patched `if (false && f == 0)`), clamps negative to 0? | `EntityLiving#damageEntity` | `ignoresZeroDamageHits=false` reported; verify the `damage < 0` path and `EntityDamageEvent` with 0 final damage still sets i-frames and knockback (rod/snowball rely on this). |
| C8 | PvP/team/creative/spectator/invulnerable checks, `canHarmPlayer`, `invulnerableTicks` exemptions (void, fall when PvP enabled). | `EntityPlayer#damageEntity`, `EntityHuman#damageEntity` | Patch 0015 + `ServerPlayer#hurtServer`; row per guard. |
| C9 | Death: `health <= 0` → `die()` in the same `damageEntity`, drops, XP `min(7 × level, 100)`, no further damage after death, `deathTime`, respawn flow resets (health 20, food 20, saturation 5, effects, fire, fall, motion). | `EntityLiving#damageEntity`, `EntityHuman#die`, `PlayerList#moveToWorld` | `LivingEntity#die`, `ServerPlayer#die`, `PlayerList#respawn` (player object reused in Paper: list every field 1.8 got "for free" from a new `EntityPlayer` and check it is reset). |
| C10 | Hurt animation/`hurtTime`/`hurtDir`/hurt sound broadcast only on full hits; `lastHurtByPlayer` timer 100 ticks (affects drops/XP attribution). | `EntityLiving#damageEntity` | Rows; cosmetic unless drops differ. |
| C11 | Difficulty scaling applies only to mob sources; `DamageSource#scales` vs modern `scaling` field. | `EntityPlayer#damageEntity` | INFO expected. |

### D. Knockback (all sources)

1.8: `EntityLiving#a(Entity, float, double, double)` (base), `EntityLiving#damageEntity` (direction from
`damagesource.getEntity()`, random direction when `< 1e-4`, no knockback when there is no entity),
`EntityHuman#attack` (extra: `g(-sin·i·0.5, 0.1, cos·i·0.5)`, `motX *= 0.6`, `setSprinting(false)`, velocity packet +
motion restore), `EntityArrow#a` (Punch), `Explosion#a`, `EntityMonster#r`, PandaSpigot `0014` config
(`knockback.friction/horizontal/vertical/vertical-limit/extra-horizontal/extra-vertical`).
Selenium: `LivingEntity#selenium$knockback` (file patch), `KnockbackHelper`, `LegacyKnockbackFormula`,
`DetailedKnockbackFormula`, `KnockbackProfile`, `Player#selenium$causeExtraKnockback`, `Projectile#calculateHorizontalHurtKnockbackDirection`
(file patch), `AbstractArrow#doKnockback`, `ServerExplosion`, `EntityKnockbackEvent` plumbing.

| ID | Behaviour | 1.8 reference | Pass |
|----|-----------|---------------|------|
| D1 | Base formula: resistance roll (`random >= resistance` → apply), `motion /= 2` on all three axes, `-dx/|d| × 0.4`, `+0.4` vertical **unconditionally** (airborne too), cap `motY ≤ 0.4000000059604645`, `ai = true` (needsSync). | `EntityLiving#a` | `LegacyKnockbackFormula#calculate` with legacy attributes `0.4/0.4/0.4000000059604645/2.0/2.0/0.5/0.1`; confirm PandaSpigot's `0014` patch does not alter the formula at default values (read the patch body), and that `hasImpulse`/`needsSync` is set in the same place. |
| D2 | Direction: `d0 = entity.locX − locX` where `entity = damagesource.getEntity()` = the **shooter** for projectiles; random `(nextDouble − nextDouble) × 0.01` until `≥ 1e-4`; body `aq` hurt direction. | `EntityLiving#damageEntity` ~L797 | File patch in `Projectile#calculateHorizontalHurtKnockbackDirection` and the `while` loop in `LivingEntity`; confirm fishing hooks, snowballs, eggs, pearls, potions (`AbstractThrownPotion` override forced to `super`), arrows, tridents all resolve to the shooter position, and what happens when the shooter is in another world or dead. |
| D3 | No attacker → no knockback (dispenser arrows, cactus, fire, lightning, falling blocks); explosions handle their own. | `EntityLiving#damageEntity` `entity != null` | `if (source.getDirectEntity() instanceof Projectile && source.getEntity() == null) return;` only covers projectiles. List every modern source with a `sourcePosition` but no entity (`cactus`? `sweet_berry_bush`, `stalagmite`, `hot_floor`, `lightning_bolt`, fireworks) and decide. |
| D4 | Extra (enchant + sprint): applied after a successful hit, `addDeltaMovement`, 0.1 vertical, attacker `×0.6` horizontal, sprint reset, then velocity packet to a player victim and motion restore to pre-hit values. Order relative to base knockback and to `EntityKnockbackEvent`. | `EntityHuman#attack` | `selenium$causeExtraKnockback` + `KnockbackHelper#applyExtra`; legacy `sprintExtraPower 1.0`, `extraHorizontal 0.5`, `extraVertical 0.1`, `attackerSlowdown 0.6`, `resetsSprint true`, `enchantmentFriction 1.0`. Verify `getKnockback` (modern `EnchantmentHelper#modifyKnockback`) returns exactly the enchantment level. |
| D5 | Mob-inflicted extra knockback (zombie with Knockback sword) and mob base knockback. | `EntityMonster#r` | `Mob#doHurtTarget` + `KnockbackHelper#extra`; mobs use their own profile (`fallbackProfile` when not living). |
| D6 | Arrow Punch: `motion.xz / |xz| × level × 0.6`, `+0.1` y, only if `|xz| > 0`; applied in addition to the base 0.4 from the shooter direction. | `EntityArrow#a` | `AbstractArrow#doKnockback`; D2 for the base. |
| D7 | Fishing hook / snowball / egg / pearl: 0 damage → base knockback only, from the shooter direction. | `EntityFishingHook#t_`, `EntitySnowball#a`, … | `KnockbackSource` attributes equal the melee ones in the legacy profile; verify nothing else (e.g. `NO_KNOCKBACK` on `thrown`) blocks it. In-game V3/V4. |
| D8 | Explosions: damage `((d10² + d10)/2 × 8 × size + 1)`, knockback `motion += dir × d10` with blast protection reducing `d10` for players (`EnchantmentProtection#a(Entity, double)`), `disable-explosion-knockback=false`, player velocity sent via the explosion packet, `optimize-explosions=false`. | `Explosion#a` | `ServerExplosion#hurtEntities`, `explosion_knockback_resistance`, Paper knockback events; TNT only matters for cannons/HCF: MEDIUM there, LOW elsewhere. |
| D9 | Velocity sync for non-melee hits: `velocityChanged` → tracker sends `PacketPlayOutEntityVelocity` to the victim at tracker time (after entities, part 1 of patch 0010); self-velocity after `setVelocity` API. | `EntityTrackerEntry#track` (`ai`/`velocityChanged`) | `ServerEntity#sendChanges` (`syncVelocity`/`needsSync`), same tick phase. |
| D10 | Knockback resistance semantics: 1.8 is a chance to ignore entirely; modern scales. Netherite armor gives 0.1 per piece and **keeps it by policy** (area N): with full netherite 40 % of hits apply no knockback at all. | `EntityLiving#a` | Legacy formula rolls the chance once per knockback (`nextDouble() < resistance → no change`); verify the roll happens for base and extra knockback the way 1.8 did (1.8 rolled only in `a()`, the extra `g()` was unconditional), that the attribute value is clamped to [0, 1], and that the `knockback_resistance` from the modern `Attributes` default (0) is what non-armored players get. |
| D11 | `EntityKnockbackEvent`/`EntityKnockbackByEntityEvent` do not alter the vector when uncancelled and are fired once per knockback. | n/a | INFO row; count event firings per hit (base + extra = 2, as 1.8 had two velocity changes). |
| D12 | Thorns/poison/wither/fire/magic: no knockback (no entity or `NO_KNOCKBACK`). | `EntityLiving#damageEntity` | Cross-check with C6 mapping. |

### E. Bows and arrows

1.8: `ItemBow#a(ItemStack, World, EntityHuman, int)` (release), `EntityArrow` (constructor offsets, `shoot`, `t_()`,
`a(MovingObjectPosition)`), `EntitySkeleton#a` (ranged attack), PandaSpigot `0030`, `0083`, `0084`.
Selenium: `BowItem#releaseUsing`/`shoot`, `ProjectileWeaponItem`, `AbstractArrow` (patch 0008, 0011),
`Arrow`, `ProjectileUtil` file patch, `ProjectileAttributes` ARROW/SPECTRAL_ARROW, enchantment JSON (power, punch,
flame, infinity).

| ID | Behaviour | 1.8 reference | Pass |
|----|-----------|---------------|------|
| E1 | Charge: `f = (72000 − useTicks)/20; f = (f² + 2f)/3; <0.1 → no shot; >1 → 1`; velocity `f × 2 × 1.5 = 3f`; crit only when `f == 1`. | `ItemBow#a` | `getPowerForTime`, `pow × launchSpeed(3.0)`, `pow == 1.0F` crit. |
| E2 | Spawn position: `(x − cos(yaw)·0.16, eyeY − 0.1, z − sin(yaw)·0.16)`; initial rotation from shooter yaw/pitch; `shoot(motX, motY, motZ, speed, 1.0)` with gaussian noise `0.0075 × uncertainty`. | `EntityArrow(World, EntityLiving, float)` | Modern spawns at `(x, eyeY − 0.1, z)` with no side offset. Legacy `ProjectileAttributes` for ARROW has `horizontalOffset 0.0, verticalOffset 0.0`; find out what `selenium$shootFromRotation(…, xOffset, yOffset, …)` does with them (position offset or angle offset) and whether 0.16 is needed to reproduce 1.8. A1 affects the y term when sneaking. |
| E3 | Flight: gravity 0.05, drag 0.99 air / 0.6 water, raytrace blocks then entities with box `grow(1)` and entity hit margin 0.3, closest entity wins, shooter hittable after 5 ticks, `inGround` handling, arrow stuck/`shake`. | `EntityArrow#t_` | Patches 0008/0011 + profile values; verify the block-vs-entity ordering, the `canHitEntity` list (spectators, `isPickable`, dead), and that `ClipContext.Block.COLLIDER` matches 1.8's `rayTrace(..., false, true, false)` (ignores non-collidable blocks, stops at liquids? no). |
| E4 | Damage: `l = ceil(speed × 2.0)`, crit `l += nextInt(l/2 + 2)` (`random-arrow-damage=true`), Power `+0.5 × level + 0.5`, Flame 100 ticks on arrow → 5 s on target, Punch (D6); on failed `damageEntity` (i-frames) the arrow bounces (`motion × −0.1`, yaw + 180, `at = 0`). | `EntityArrow#a`, `ItemBow#a` | `AbstractArrow#onHitEntity`, `Arrow#getBaseDamage` 2.0, power/flame/punch JSON; bounce branch and pierce level 0. Read PandaSpigot `0083` to see what the "ArrowDMG fix" changes and confirm modern already has it. |
| E5 | Arrow vs shooter's own velocity: 1.8 never adds the shooter's motion; `inheritShooterVelocity=false`. | n/a | `Projectile#shootFromRotation` guard applies to bows, throwables, hooks and dispensers alike. |
| E6 | Infinity, arrow consumption, creative, arrow pickup/despawn (`arrow-despawn-rate` 1200), `canHitEntity` after pickup. | `ItemBow`, `EntityArrow` | INFO rows unless consumption differs. |
| E7 | Skeleton ranged attack: `EntityArrow(world, this, target, 1.6F, 14 − difficulty×4)`, damage attribute, Power/Punch from held bow, fire on hard. | `EntitySkeleton#a(EntityLiving, float)` | `Skeleton#performRangedAttack`. LOW. |
| E8 | Bow release through `RELEASE_USE_ITEM` (1.8 block-dig status 5), draw while hungry allowed, slot change cancels draw without shooting. | `PlayerConnection#a(PacketPlayInBlockDig)` | Same path as blocking (already INFO); add the slot-change row. |
| E9 | Projectile activation range: arrows and throwables must tick every tick regardless of `entity-activation-range`; Pufferfish projectile chunk-load limits (`projectile.max-loads-per-tick`) must not freeze arrows mid-air in loaded chunks. | `ActivationRange` 1.8 (`EntityArrow` special case) | Paper `ActivationRange#checkIfActive` projectile cases; config defaults. |

### F. Throwables and the fishing rod

1.8: `EntityProjectile` (constructor 0.16 offset, `shoot`, `t_()` order raytrace → move → inertia → gravity,
`at >= 5` owner rule), `EntitySnowball`, `EntityEgg`, `EntityPotion` (`a(MovingObjectPosition)`), `EntityThrownExpBottle`,
`ItemSnowball`/`ItemEgg`/`ItemPotion` (launch 1.5 / 1.5 / 0.5 at pitch −20), `EntityFishingHook`, `ItemFishingRod`.
Selenium: `ThrowableProjectile`/`ThrowableItemProjectile` (patch 0011), `Snowball`, `ThrownEgg`, `AbstractThrownPotion`
/`ThrownSplashPotion`, `ThrownExperienceBottle`, item classes under patch 0003, `FishingHook`/`FishingRodItem`
(patch 0005 + the "5 tick delay for left owner check" commit).

| ID | Behaviour | 1.8 reference | Pass |
|----|-----------|---------------|------|
| F1 | Launch: speed/pitch offset/uncertainty per item (snowball 1.5/0/1, egg 1.5/0/1, pearl 1.5/0/1, potion 0.5/−20/1, xp bottle 0.7/−20/1), spawn `(x − cos·0.16, eyeY − 0.1, z − sin·0.16)`, no shooter velocity. | `EntityProjectile(World, EntityLiving)`, `ItemSnowball#a` … | Legacy `ProjectileAttributes` rows; confirm `verticalOffset −20` is a pitch offset and `horizontalOffset` for throwables is the constructor's 0.16 (hard-coded in patch 0011) rather than the attribute (0.0). Document which field does what. |
| F2 | Tick order raytrace → move → inertia (0.99 / 0.8 water) → gravity (0.03; potion 0.05; xp 0.07), entity margin 0.3, owner after 5 ticks, block hit ends the projectile. | `EntityProjectile#t_` | Patch 0011; `selenium$leftOwnerTickCounter` semantics equal `at` (reset rules). |
| F3 | Snowball/egg: `damageEntity(projectile(this, shooter), 0)` (blaze 3), i-frames set by the 0-damage hit; egg spawns chickens. | `EntitySnowball#a`, `EntityEgg#a` | `Snowball#onHitEntity` `hurt(..., 0)` passes through `ignoresZeroDamageHits=false`; i-frames + `lastHurt = 0` afterwards (V4). |
| F4 | Splash potion: AABB `grow(4, 2, 4)`, `distanceSquared < 16`, `d1 = 1 − sqrt(d)/4`, **`d1 = 1.0` when the affected entity is the thrower**, duration `(int)(d1 × duration + 0.5)` applied only if `> 20`, instant effects `applyInstantEffect(thrower, d1)`, thrower can hit themselves (TODO done). | `EntityPotion#a` | `ThrownSplashPotion#applySplash`/`onHitAsPotion`; modern sets `d = 1.0` for the *directly hit entity* instead of the thrower; confirm and decide (MEDIUM, potion PvP). |
| F5 | Potion hitting an entity directly: splashes at the potion position, no damage, no knockback. | `EntityPotion#a` | `AbstractThrownPotion#onHitEntity`; `calculateHorizontalHurtKnockbackDirection` forced to `super` (file patch): confirm no knockback results. |
| F6 | Water bottles/lingering potions/tipped arrows do not exist in 1.8: policy row (area N). | n/a | INFO/decision. |
| F7 | Fishing hook cast: spawn at eye, `−cos·0.16 / −0.1 / −sin·0.16`, momentum from look × 0.4, `shoot(…, 1.5, 1.0)` with `0.0075 × f1` gaussian, rotation from motion. | `EntityFishingHook(World, EntityHuman)` | Patch 0005 `selenium$updateMomentum`; row per constant. |
| F8 | Hook flight: gravity 0.04 applied after drag, air drag 0.92? (verify: 1.8 `motX *= 0.92` on ground, `0.92`/`0.98`?), water `0.3`? (read `EntityFishingHook#t_` L300-370 and compare every multiplier with the profile 0.98 air / 0.3 water), entity margin 0.3, hook on entity → `damageEntity(projectile(this, owner), 0)` and `hooked = entity`, hook follows the hooked entity at `boundingBox.b + length × 0.8`. | `EntityFishingHook#t_` | Patch 0005 + profile FISHING_HOOK `1.5/0.04/0.98/0.3/0.16/0.1/1.0`; every constant must be traceable to a 1.8 line. |
| F9 | Reel in (`ItemFishingRod#a` right-click with hook out): hooked entity pulled `motion += (owner − hook) × 0.1 + (0, sqrt(|d|) × 0.08, 0)`, rod durability 3 (hooked), 1 (fish), 2 (ground); hook removed. | `EntityFishingHook#j()` | Patch 0005 pull; `FishingHook#retrieve` durability values. |
| F10 | Hook lifetime: dies when owner is null/dead/too far (`> 1024` sq), when the rod is no longer held (1.8 checked main hand item instance), after 1200 ticks in ground; no cast cooldown; hooks cannot use portals (PandaSpigot `0031`). | `EntityFishingHook#t_` | `FishingHook#shouldStopFishing` (either hand, 32 blocks), `life`, `canUsePortal` false. |
| F11 | Hook vs player PvP flag (`canHarmPlayer`) and hooking players in creative/spectator. | CraftBukkit 1.8 | Patch 0005 `canHitEntity` row. |
| F12 | XP bottle: not combat; INFO unless it damages/knocks back. | | |

### G. Ender pearls

1.8: `ItemEnderPearl#a` (no cooldown, consumed in survival, launch 1.5), `EntityEnderPearl#a(MovingObjectPosition)`
(entity hit → `damageEntity(..., 0)`, teleport thrower to the **pearl's position at hit time** (before the move step),
endermite 5 %, dismount, `enderTeleportTo`, `fallDistance = 0`, `damageEntity(FALL, 5)`), `EntityEnderPearl#t_`
(dies when the thrower is dead), `PlayerTeleportEvent` ENDER_PEARL, `PlayerConnection#teleport` keeps motion.
Selenium: `EnderpearlItem` (file patch `use_cooldown` MIN_VALUE server-only default), `ThrownEnderpearl` (patch 0003),
`PearlProfile`/`PearlHelper`, `ServerPlayer#selenium$teleport`, `PlayerTeleportEnderpearlEvent`, 1.21.2+ pearl
persistence (`ServerPlayer#enderPearls`, pearl chunk tickets).

| ID | Behaviour | Pass |
|----|-----------|------|
| G1 | Throw: no use cooldown for 1.8 (server-only default removes it), stack 16, creative not consumed, launch per F1, no cooldown animation sent to modern clients either way (decision). | Row with the component and packet behaviour. |
| G2 | Teleport target: 1.8 uses the pearl position when `a(MovingObjectPosition)` runs, i.e. before `locX += motX` of that tick, which is what makes pearls "clip" through fence gaps and thin walls. Modern uses `oldPosition()`/hit vector plus Selenium's `PearlHelper` adjustments. | Determine the exact 1.8 position and reproduce it when `allowsClippingIntoBlocks=true` and no assisted blocks are configured (legacy default must be the raw 1.8 behaviour; the HCF helpers are opt-in). In-game V12. |
| G3 | Damage 5 as **fall** damage (armor ignored, Feather Falling/Protection EPF applies, `fallDistance` reset first), `invulnerableTicks` exemption, i-frames set by the pearl damage (a sword hit within 10 ticks does `7 − 5 = 2` with no knockback). | `throwerDamage 5.0`, damage type `ender_pearl` tags (`is_fall`, `bypasses_armor`), `spawnInvulnerabilityTicks` fall exemption only when PvP is on (1.8 `EntityPlayer#damageEntity`). |
| G4 | Motion after teleport: 1.8 keeps server motion and the client keeps its own; modern teleport packets reset client velocity unless relative flags are sent. | `keepsVelocityAfterTeleport` legacy default must reproduce 1.8 (verify what the default builder produces); check which `Relative` flags the teleport packet carries. |
| G5 | Conditions: thrower connected, same world, not sleeping, dismount before teleport, endermite 5 % with `doMobSpawning`. | Row per condition. |
| G6 | Pearl lifetime: 1.8 pearl dies when the thrower dies; modern pearls survive logout and teleport on rejoin, keep chunks loaded, and are saved with the player. | Decide and document (HCF "pearl logging"). Expect a finding. |
| G7 | Pearl hitting an entity: 0-damage hit + knockback (D7), teleport still happens (1.8 teleports on any hit). | Row + V12. |
| G8 | Teleport acknowledgement: movement packets dropped until the client confirms (1.8 `checkMovement`), `awaitingPositionFromClient` + the per-packet-simulation guard from patch 0014. | INFO expected; include the pearl-while-moving set-back check in V15. |

### H. Potions and status effects

1.8: `MobEffectList` (`a(int, int)` tick rules, attribute modifiers), `MobEffect` (`addEffect` replacement rules),
`EntityLiving#addEffect`/`a(MobEffect)`/`bj()` (effect tick), `PotionBrewer`/`ItemPotion` (durations, splash 3/4
rule), `ItemGoldenApple` (patched), `MobEffectAttackDamage`.
Selenium: `MobEffects` (patch 0004), `MobEffectInstance` (hidden-effect stacking), `LivingEntity#tickEffects`,
`Potions` registry, `Consumables` (patch 0004), potion JSON.

| ID | Behaviour | 1.8 reference | Pass |
|----|-----------|---------------|------|
| H1 | Effect tick rules: Regeneration heal 1 every `50 >> amp` ticks, Poison 1 every `25 >> amp` (never below 1 hp), Wither 1 every `40 >> amp`, Hunger exhaustion `0.025 × (amp+1)` per tick, Saturation `+1 food/(amp+1)` per tick, Instant Health `4 << amp`, Harming `6 << amp` (undead reversed). | `MobEffectList#a(int,int)`, `#tick` | `MobEffects`/`MobEffect#applyEffectTick` + `shouldApplyEffectTickThisTick`; modern Hunger is `0.005`: expect a finding. |
| H2 | Attribute modifiers: Speed +20 %/level, Slowness −15 %/level, Strength/Weakness (B3), Health Boost +4/level, Jump Boost (fall damage −1 block/level, jump velocity +0.1/level in `bF()`), Resistance (C4), Fire Resistance immunity, Absorption 4/level. | `MobEffectList` statics | Row per effect with operation and amount; modern Jump Boost uses `jump_strength`/`safe_fall_distance` attributes. |
| H3 | Replacement rules: higher amplifier replaces; equal amplifier with longer duration replaces; lower amplifier ignored; **no hidden effects** (1.8 loses Strength I when Strength II is applied and expires). | `MobEffect#a(MobEffect)`, `EntityLiving#addEffect` | `MobEffectInstance#update`/`hiddenEffect`: modern restores the hidden lower effect. Potion PvP visible: MEDIUM finding expected; fix via profile flag or patch. |
| H4 | Potion registry durations/amplifiers per potion (speed 3600/1800/9600, strength 3600/1800/9600, regen 900/450/1800, fire res 3600/9600, poison 900/432/1800, slowness 1800/4800, healing/harming instant, invisibility, night vision, water breathing, leaping) and the 1.8 rule that **splash variants get 3/4 of the drinkable duration**. | `PotionBrewer`, `ItemPotion#f`/`a(ItemStack)` | Diff against `Potions` + `PotionContents`; splash duration rule missing in modern: expect a finding (MEDIUM). |
| H5 | Drinking: 32 ticks, cannot be interrupted by hits, item consumed, bottle returned; milk clears; drinking while blocking impossible (one use item at a time). | `ItemPotion#b`, `EntityHuman#t_` | `Consumable` 1.6 s, `LivingEntity#updatingUsingItem`. |
| H6 | Golden apple: Regen II 5 s + Absorption I 2 min; enchanted: Regen V 30 s, Resistance I 5 min, Fire Res I 5 min, Absorption I 2 min; always edible. | `ItemGoldenApple` | Patch 0004 `Consumables`; row per effect. |
| H7 | Effect tick phase: effects tick in the living tick (1.8 per move packet, Selenium tick start) and `bj()` ordering vs damage/regen in the same tick. | `EntityLiving#t_` → `bj()` | INFO expected given the tickloop report; one row. |
| H8 | Splash application (F4), potion particle/ambient flags, `hideParticles`: cosmetic, INFO. | | |

### I. Hunger, exhaustion and natural regeneration

1.8: `FoodMetaData#a(EntityHuman)`, `EntityHuman#applyExhaustion` call sites (`checkMovement`: walk 0.01/m,
sprint 0.099/m, swim 0.015/m; `bF()` jump 0.2 / sprint-jump 0.8; attack 0.3; damage taken `getExhaustionCost` 0.3;
block break `blockBreakExhaustion` 0.025; `MobEffectList.HUNGER` 0.025/tick), `spigot.yml` `hunger.*` (0.2 / 0.8 / 0.3 / 3.0),
`paper.yml` `player-exhaustion.*`.
Selenium: `FoodData` (patch 0003), `Player#causeFoodExhaustion` call sites, `spigotConfig` hunger defaults
(modern: jump-walk 0.05, jump-sprint 0.2, combat 0.1, regen 6.0, swim 0.01, sprint 0.1, other 0.0), damage type
`exhaustion` JSON (0.1).

| ID | Behaviour | Pass |
|----|-----------|------|
| I1 | Natural regen: `foodLevel >= 18` and `shouldHeal`, timer 80 ticks, heal 1, exhaustion `regen-exhaustion` 3.0, no saturation fast-heal. | `hasSaturationBoost=false`, `regenerationExhaustion=3.0`, timer 80, `naturalRegeneration` gamerule honoured. |
| I2 | Starvation: `foodLevel <= 0`, timer 80, damage 1 while health > 10 (easy) / > 1 (normal) / always (hard). | Row. |
| I3 | Exhaustion → saturation → food: `exhaustion > 4` consumes 1 saturation, else 1 food (not on peaceful). | Row. |
| I4 | Exhaustion sources table (all of them, with the config key that controls each): walk 0.01/m, sprint 0.099/m, swim 0.015/m, jump 0.2, sprint-jump 0.8, attack 0.3, damage taken 0.3, regen 3.0, hunger effect 0.025/tick, block break 0.025. | Every row traced to Selenium's actual value at default config. Walking exhaustion was removed in 1.11 and the damage-taken cost moved into damage type JSON: expect findings with datapack/profile fixes. |
| I5 | Sprint requirement: food > 6 enforced client-side only in 1.8; server never cancels sprint for hunger. Modern server `Player`/`LivingEntity` may cancel (A4). | Row shared with A4. |
| I6 | Food item values (nutrition/saturation/effects) for items a 1.8 player can eat (steak, pork, chicken, bread, golden carrot, apple, potato variants, carrot, melon, stew, cookie, pumpkin pie, rotten flesh, spider eye, raw/cooked fish incl. pufferfish effects, cake). | Script-generated diff 1.8 `ItemFood` constructors vs `Foods`; LOW unless a value differs. |
| I7 | Eating: 32 ticks, cancelled by slot change, not by damage; `canAlwaysEat` for golden apples; food level 20 cap. | Row. |

### J. Fire, lava, fall and environmental damage

1.8: `Entity#t_`/`move`/`burn`/`setOnFire`/`extinguish`, `Entity#a(double, boolean)` (fall state), `EntityLiving#e(float, float)`
(fall damage), `Block#a(World, Entity, float)` (fall on block), `BlockCactus`, `Entity#inBlock`, drowning in `EntityLiving#t_`,
void in `Entity#t_` (`Y < −64` → 4/tick), `Explosion` (D8).
Selenium: `Entity#baseTick` (fire), `BaseFireBlock#entityInside` (patch 0003 `maxFireTicksPerContact`), `Entity#lavaHurt`,
`LivingEntity#causeFallDamage`/`calculateFallDamage`, `ServerGamePacketListenerImpl#handlePlayerPositionChange`
(`doCheckFallDamage`), `Entity#checkBelowWorld`, `Entity#isInWall`, `LivingEntity#baseTick` (air).

| ID | Behaviour | Pass |
|----|-----------|------|
| J1 | Fall damage `ceil(fallDistance − 3)` minus Jump Boost level+1, fall distance accumulated from the client's y delta only (1.8 `EntityPlayer#a(double, boolean, …)` empty, modern `doCheckFallDamage`), reset on water, ladder, teleport (A6), `fallDistance` ignored while flying/creative. Block multipliers (slime 0, hay/honey/bed) are block scope: INFO. | Rows + V6. `safe_fall_distance` 3, `fall_damage_multiplier` 1 at defaults. |
| J2 | Fall damage source flags: ignores armor, EPF via Feather Falling + Protection, exhaustion 0.3 (I4). | Shared with C3/C6. |
| J3 | Fire ticks: `fireTicks % 20 == 0` → burn 1 (bypasses armor), decrement every tick, fire-immune −4, `maxFireTicks` 1, wet/rain extinguishes, `setOnFire(seconds)` only extends (`i > fireTicks`). | `Entity#baseTick`, `igniteForSeconds` semantics (modern: `Math.max`), rain/water check (modern `isInWaterRainOrBubble`). TODO "fire extinguish chance (1.9 change)": identify the exact 1.9 change in `Entity#baseTick`/`BaseFireBlock` and whether it is already neutralised by `maxFireTicksPerContact=1`. |
| J4 | Fire block contact: `burn(1)` every tick in the block (i-frame gated), `++fireTicks` and `setOnFire(8)` when it reaches 0; lava: 4 damage + 15 s; soul fire/campfire are post-1.8: INFO. | `BaseFireBlock#entityInside` with the patched `selenium$nextInt(1, 1)`; `lavaHurt`. |
| J5 | Drowning: air 300, −1/tick with eyes in water (1.8 `a(Material.WATER)` at eye height; modern `isEyeInFluid` with A1 eye height), `air == −20` → 0 and 2 damage, Respiration, air refill `+1`? (verify 1.8 `air = 300` instantly vs modern `+4`/tick). | Rows. |
| J6 | Suffocation 1/tick (8 points around the eye, `inWall` ignores armor), void 4/tick below −64 (modern `minY − 64`), cactus 1, `nether-ceiling-void-damage` off by default. | Rows. |
| J7 | Explosions (D8) and TNT/creeper damage; `fix-cannons=false`, `optimize-tnt-movement=false` defaults. | Rows; LOW outside HCF. |
| J8 | Lightning, wither effect, dragon breath, freezing, stalagmites, sweet berries, magma: either not reachable by 1.8 content or trivially INFO; list them in one row with the reason. | |

### K. Hitboxes, poses, eye heights and entity pushing

1.8: `EntityHuman` size 0.6×1.8 (sneak keeps 1.8, eye 1.54), `EntityLiving#bL()`/`Entity#collide(Entity)` (push
0.05, `R` collision reduction, box `grow(0.2, 0, 0.2)`), `EntityHuman#ae()` (`canBePushed`, Spigot
`collidesWithEntities`), `paper.yml` `max-entity-collisions` 8, no cramming.
Selenium: `Player#getDefaultDimensions`/poses, `LivingEntity#pushEntities`/`doPush`/`Entity#push`, `Player#isPushable`,
team collision rule, Paper `collisions.max-entity-collisions`, `maxEntityCramming` gamerule, `allow-player-cramming-damage`.

| ID | Behaviour | Pass |
|----|-----------|------|
| K1 | Eye heights (A1): standing 1.62, sneaking 1.54, sleeping 0.2, riding offsets (`getMountedYOffset`). | Row per pose the server can assign to a 1.8 player (STANDING, CROUCHING, SLEEPING; SWIMMING/FALL_FLYING/SPIN_ATTACK must be unreachable without client packets that 1.8 cannot send; verify `updatePlayerPose` cannot pick SWIMMING for a 1.8 player in water through `isSwimming` → `setSwimming` server-side). |
| K2 | Sneaking hitbox 1.5 vs 1.8: documented as intentional (`UNIMPLEMENTED_FEATURES.md` 1). Re-evaluate the one server-side consequence: projectiles (arrows, rods, snowballs, pearls) are tested against the server box, so a 1.8 client aiming at the top 0.3 of a sneaking player's 1.8-tall box misses on Selenium. | Quantify with V5 (arrow at a sneaking victim's head height); keep as INFO only if the 0.3 margin covers it. |
| K3 | Push algorithm: `d2 ≥ 0.01`, normalise, `d3 = min(1, 1/d2)`, `×0.05`, `×(1 − R)`, applied symmetrically; who pushes whom (players pushable unless sleeping/spectator; `collidesWithEntities`), box `grow(0.2, 0, 0.2)`, `max-entity-collisions` 8 in both. | `Entity#push`, `LivingEntity#pushEntities`, `Player#isPushable`, team rule default ALWAYS, Paper `collisions.enable-player-collisions` true. |
| K4 | Push timing: 1.8 inside the per-packet living tick after travel; Selenium at tick start before the per-packet travel (A8). | Row; V13. |
| K5 | Cramming: 1.8 none; modern `maxEntityCramming` 24 → suffocation damage. | Recommend `maxEntityCramming 0` default or profile flag; `allow-player-cramming-damage` false already. |
| K6 | Item pickup and item entities: pickup delay 10, box `grow(1, 0.5, 1)`, float in water (Selenium config): not combat but affects "picking up a dropped sword mid-fight": one INFO row. | |
| K7 | Riding offsets and vehicle hitboxes (A5). | |

### L. Entity tracking and visibility (server side only)

1.8: `EntityTracker#track` (players 512/2/no velocity; arrows 64/20; hooks 64/5; throwables 64/10), Spigot
`TrackingRange` (players 48 blocks, misc 32, other 64), `EntityTrackerEntry#track` (relative move threshold 4/32
block or every 60 ticks, teleport ≥ 4 blocks or 400 ticks, `ai` → immediate velocity broadcast, velocity delta
`> 4e-4`), PandaSpigot `0012` flush consolidation, `0039` head rotation fix, `0129` vanilla range option.
Selenium: `ServerEntity#sendChanges` (players `updateInterval 2`, `trackDeltas`, `positionCodec` 1/4096, teleport
> 8 blocks or 400 ticks, `ClientboundEntityPositionSyncPacket`), `ChunkMap#tick` placement (patch 0010 part 1),
`EntityType#clientTrackingRange`, `spigot.yml` `entity-tracking-range` (players 128), `suspendFlushing`.

| ID | Behaviour | Pass |
|----|-----------|------|
| L1 | Tracker tick position: after entity ticking and block entities, before `playerList.tick`, flushed at tick end; players see the victim's post-knockback position in the same tick as 1.8. | Reported INFO (T2) but the tickloop report excluded part 1: one row with both call sites and the flush points. |
| L2 | Player update interval 2 ticks, forced update on `hasImpulse`/`needsSync`, velocity broadcast on `syncVelocity` (self included), no periodic velocity for players (1.8 `u=false`) vs modern `trackDeltas` sending motion of other players. | Rows; decide whether the extra velocity packets matter (1.8 client ignores them for other players: INFO) and whether bandwidth justifies a change. |
| L3 | Movement packet thresholds and interpolation: 1.8 1/32 block (relative) / 4 blocks (teleport) / 60-tick refresh; modern 1/4096 / 8 blocks / 400 ticks and smaller interpolation intervals. **Intentionally not restored** (`UNIMPLEMENTED_FEATURES.md` item 4: smoother movement, no negative effect on 1.8 combat). | INFO row only; V16 remains as a confirmation that the displayed-position lag is not *larger* than 1.8's, never as a reason to enlarge intervals. |
| L4 | Tracking range: 48 blocks for players in 1.8 Spigot defaults vs 128 in modern `spigot.yml`; `clientTrackingRange` chunks; `0129` option default. | Config row (area O). |
| L5 | Hurt/animation/status broadcasts: entity status 2 (hurt), 3 (death), damage event packet, swing animation, `ClientboundHurtAnimationPacket`: sent to the same audience and in the same phase (immediately vs tracker). | Rows; cosmetic unless timing differs by > 1 tick. |
| L6 | Head rotation and body yaw thresholds (1.8 ≥ 4/256), `fix sending head rotation to all viewers`. | INFO row. |
| L7 | Entity removal/despawn visibility (arrows, hooks, pearls, items) and `isInvisible`/`canSee`. | INFO row. |

### M. Player state, actions and lifecycle packets

1.8: `PlayerConnection#a(PacketPlayInEntityAction)`, `a(PacketPlayInBlockDig)` (drop, release use item),
`a(PacketPlayInHeldItemSlot)`, `a(PacketPlayInArmAnimation)`, `a(PacketPlayInUseEntity)`, `a(PacketPlayInBlockPlace)`,
`a(PacketPlayInClientCommand)` (respawn), `a(PacketPlayInAbilities)`, `PlayerList#moveToWorld`, `EntityPlayer#invulnerableTicks`.
Selenium: `ServerGamePacketListenerImpl#handlePlayerCommand`/`handlePlayerInput`/`handlePlayerAction`/`handleSetCarriedItem`/
`handleAnimate`/`handleInteract`/`handleUseItem`/`handleUseItemOn`/`handleClientCommand`/`handlePlayerAbilities`/`handleSwapHands`,
`PlayerList#respawn`/`placeNewPlayer`, patch 0015, patch 0003 (offhand, attribute swapping).

| ID | Behaviour | Pass |
|----|-----------|------|
| M1 | Sprint/sneak commands (A4) and `PlayerInput` (ViaBackwards-emulated) consumers: `isShiftKeyDown`, `wantsToStopRiding`, `lastClientInput` must not drive movement (`xxa/zza`) server-side. | Rows. |
| M2 | Drop item (Q / ctrl-Q) while blocking or drawing: 1.8 ended item use because the stack instance changed; modern `isSameItem` keeps using. Drop while attacking; drop cooldown/spam (Paper `drop item` rate limits). | Rows; finding if a 1.8 client could keep blocking after dropping the sword. |
| M3 | Held slot change: stops using item, resets attack strength (no-op), `detectEquipmentUpdates` for attribute swapping (`allowsAttributeSwapping=true` ⇒ attributes update lazily like 1.8 `EntityPlayer#l()`'s equipment loop). | Verify the 1.8 timing: equipment attributes updated once per living tick in `EntityLiving#t_` → `bz()`; Selenium `detectEquipmentUpdates` in `doTick` (tick start). Attribute swapping ("sword swap" damage tricks) must behave identically: V8 with slot swaps between hits. |
| M4 | Offhand disabled: `handleSwapHands` ignored, offhand slot clicks cancelled, `canUseSlot(OFFHAND)` false; items already in the offhand (from Paper worlds) and `EquipmentSlot.OFFHAND` attribute modifiers. | Rows. |
| M5 | `handleInteract` INTERACT/INTERACT_AT with a sword/rod/bow in hand (1.8 sends UseEntity INTERACT then BlockPlace; ViaRewind maps to INTERACT_AT + INTERACT + USE_ITEM): the sword block must start, the rod must cast, the bow must draw regardless of the INTERACT result. | Rows + bot test (V17b). |
| M6 | Respawn flow (C9) + spawn invulnerability 60 ticks, void exemption, fall exemption with PvP, "leaving the End" case, `PlayerRespawnEvent` location, bed/anchor irrelevant. | Rows; V11. |
| M7 | Abilities/flight: `aboveGroundTickCount` kick 80 ticks (reported INFO), creative flight, `mayfly` toggles. | INFO row. |
| M8 | Creative inventory slot packet with server-only defaults (sword block component) and the "creative swords don't block until update" TODO. | Row referencing `docs/plan-network-component-defaults.md`. |
| M9 | Packet rate limits that can drop combat packets (A10): Paper `packet-limiter` (`all-packets` 500/7 s, `PacketPlayInAutoRecipe`), `spam-limiter`, PandaSpigot `0050`. | Rows with worst-case numbers. |
| M10 | Keep-alive/idle kick/latency have no combat effect: one INFO row. | |

### N. Items and mechanics that do not exist in 1.8 (reimagined in 1.8 terms)

Policy (set by the project owner, 2026-11-16): post-1.8 content is **not** disabled or stripped. Each item is
reimagined as if it had existed in 1.8, by continuing the 1.8 formula or rule it belongs to. Examples:

- Netherite is the tier above diamond, so a netherite sword continues the sword formula (1 attack point above
  diamond: 8), netherite tools continue their tool formulas, netherite armor continues the armor table.
- Knockback resistance existed in 1.8 as a *chance* to ignore knockback, not a reduction. Netherite armor keeps its
  knockback resistance, and that resistance behaves like 1.8's (chance roll in the legacy formula). This is intended,
  not a finding.
- Items whose purpose is defined by 1.9+ combat (shield) lose most of their purpose under 1.8 rules; that is
  accepted. They only need to not break 1.8 behaviour (e.g. a shield must not get sword-blocking's damage rule, and an
  axe must not disable sword blocking).
- Items with their own gameplay that does not interfere with existing 1.8 combat (spectral arrows, tridents,
  spears, crossbows, elytra, …) stay as they are.

So each row in this area has two parts: (1) **parity guard** – the item must not alter a 1.8 mechanic (i-frames,
knockback formula, blocking, hit cadence, reach) for anyone; (2) **reimagining check** – where the item plugs into
a 1.8 formula (damage tier, armor tier, enchantment table, knockback resistance), the value follows the 1.8 formula
and is recorded as the chosen value (INFO). A finding is only raised when (1) fails or (2) contradicts the formula.

| ID | Item / mechanic | Parity guard | Reimagining check |
|----|-----------------|--------------|-------------------|
| N1 | Shield (main hand) | Shield blocking must keep shield semantics (0.25 s delay, full block, 0.5 attacker knockback, axe disable) separate from the sword path (patch 0006 split): a shield must never get the `(1+f)/2` sword rule, and raising a shield must not grant 1.8-style attack-while-blocking semantics that differ from the sword. | None; loses purpose, accepted. Verify a 1.8 client can hold/raise it without server errors or kicks. |
| N2 | Axes (`WEAPON.disable_blocking_for_seconds`) | Must not disable *sword* blocking (verify the `SwordItem` exclusion in the shield-disable path). | Damage already reimagined: wood 3 … diamond 6; netherite continues (7); copper placed by its tier. Record the values from the `Items` file patch. |
| N3 | Totem of Undying (main hand) | Does not touch i-frames, knockback or hit cadence; a 1.8 player holding one survives a lethal hit. | Accept as its own gameplay (it would have been a main-hand item in 1.8). INFO unless it interacts with sword blocking/use-item state. |
| N4 | Mace (smash attack), Density/Breach, Wind Burst, wind charges | Smash damage and its area knockback must go through the profile knockback (`selenium$knockback`) and respect i-frames like any other hit; wind charge knockback through the profile. | Own gameplay; keep. |
| N5 | Trident/spear (melee, throw, Loyalty/Riptide), crossbow, elytra | Thrown trident hits use the projectile knockback path and the 0.3 margin/5-tick owner rule like other projectiles? Decide: tridents keep modern projectile physics (own gameplay) but victim-side handling (i-frames, knockback direction from shooter) must be the 1.8 rule. | Own gameplay; keep. `ProjectileType.TRIDENT` legacy attributes recorded as chosen values. |
| N6 | Netherite / copper tiers | Toughness removed by C1 for every tier; `ARMOR` values follow the armor table; knockback resistance 0.1 per piece applied as a chance roll (D10). | Sword 8, axe 7, pickaxe 6, shovel 5 for netherite (verify the `Items` patch); copper by its tier between stone and iron (record). Armor: netherite continues the diamond row (+1 per piece or same as diamond: record the choice). |
| N7 | Enchantments absent in 1.8: Sweeping Edge (disabled), Channeling, Impaling, Mending, Curses, Soul Speed, Swift Sneak, Frost Walker, Density, Breach, Wind Burst | Which can alter damage/knockback/movement of a *1.8* fight; each must either be inert or follow a 1.8 formula (e.g. Impaling as a Smite-like `2.5 × level` bonus). | Record chosen behaviour. |
| N8 | Spectral/tipped arrows, lingering potions, dragon breath, water bottles extinguishing, honey bottles, chorus fruit, suspicious stew | Effects they apply go through the 1.8 effect rules (H1–H4); lingering clouds use the 1.8 splash rules where they overlap. | Own gameplay; keep. |
| N9 | Modern mobs/attacks (Warden, Breeze, Creaking, Sulfur Cube ram/charge, dragon) | Their knockback goes through the profile (file patches touch `ChargeAttack`, `RamTarget`, `EnderDragon`, `Creaking`, `SulfurCube`); damage respects i-frames. LOW. | Keep. |
| N10 | `/tick` freeze/sprint, tick-rate manager | Must not change combat timing at 20 TPS; one row. | n/a |

### O. Configuration parity (defaults that silently change combat)

Build one table: `option | 1.8 default (file) | Selenium source of truth | value at default | verdict`. Values that
should come from the combat profile but currently come from a config file are findings (the project wants profiles
to own combat values).

1. **Spigot 1.8 `spigot.yml`**: `hunger.walk-exhaustion 0.2`, `hunger.sprint-exhaustion 0.8`, `hunger.combat-exhaustion 0.3`,
   `hunger.regen-exhaustion 3.0`; `entity-tracking-range.players 48 / animals 48 / monsters 48 / misc 32 / other 64`;
   `entity-activation-range.animals 32 / monsters 32 / misc 16`; `max-entity-collisions 8`; `moved-too-quickly 100`,
   `moved-wrongly 0.0625`; `attribute.*.max`; `arrow-despawn-rate 1200`; `merge-radius`; `nerf-spawner-mobs false`.
2. **PaperSpigot 1.8 `paper.yml`**: `effect-modifiers.strength 1.3 / weakness −0.5`; `player-blocking-damage-multiplier`
   (read the default and how `EntityLiving#d` uses it; the first audit took `(1+f)×0.5` from the source, confirm the
   multiplier is in that expression); `disable-player-crits false`; `disable-explosion-knockback false`;
   `player-exhaustion.block-break 0.025 / swimming 0.015`; `fix-cannons false`; `optimize-explosions false`;
   `nether-ceiling-void-damage false`; `remove-unloaded-ender-pearls`/`load-unloaded-ender-pearls` (G6);
   `fishing-time-range`; `interact-limit-enabled`; `warnForExcessiveVelocity`; `tnt-entity-height-nerf`.
3. **PandaSpigot `pandaspigot.yml`**: `knockback.*` (D1), `random-arrow-trajectory true`, `random-arrow-damage true`,
   `smooth-teleportation false`, `disable-entity-ai false`, `optimize-tnt-movement false`, `optimize-armor-stand-movement false`,
   `entity-tracking-range` vanilla option (`0129`), `limit-player-interactions` (`0050`).
4. **Paper 26.3** options that can alter combat and their Selenium defaults: `collisions.max-entity-collisions`,
   `collisions.enable-player-collisions`, `collisions.allow-player-cramming-damage`, `collisions.only-players-collide`,
   `entities.behavior.disable-player-crits`, `entities.behavior.disable-chest-cat-detection` (no), `misc.disable-relative-projectile-velocity`
   (superseded by profile), `unsupported-settings.update-equipment-on-player-actions` (superseded), `unsupported-settings.perform-username-validation` (no),
   `misc.fix-entity-position-desync`? (verify it exists), `spam-limiter.*`, `packet-limiter.*`, `entities.armor-stands.*` (no),
   `environment.nether-ceiling-void-damage-height`, `entities.tracking-range-y.*`, `chunks.*` projectile loading (Pufferfish `projectile.*`),
   `fishing-time-range`, `entities.entities-target-with-follow-range`, `entities.behavior.only-merge-items-horizontally` (no).
5. **Vanilla gamerules / `server.properties`**: `naturalRegeneration`, `maxEntityCramming` (K5), `fallDamage`, `fireDamage`,
   `drowningDamage`, `freezeDamage`, `pvp`, `difficulty`, `doImmediateRespawn`, `keepInventory`, `projectilesCanBreakBlocks`,
   `tntExplodes`, `spawnRadius`, `playersNetherPortalCreativeDelay`? (no), `minecartMaxSpeed` (no).
6. **Selenium config** (`selenium-global.yml`, world config, profiles): every value exposed must have its legacy default
   equal to the 1.8 constant (inventory step 2) and `client.skipMissHitPenalty` documented (1.7 hit registration, off by default).

Pass: every option's effective value under a fresh Selenium install equals the 1.8 default, or the difference is a
documented decision.

### P. Tick loop: completion items

The tickloop report settled the cooldown question. Remaining items, all from that report:

| ID | Item | Pass |
|----|------|------|
| P1 | H1: add `handleConnectionDisconnectOnNextTick` `continue` to `selenium$tickPlayerConnections`. | Patch 0010 updated or finding recorded. |
| P2 | Commit message / report T1 claims about "18 vs 20" corrected (option A). | Docs updated. |
| P3 | Option B (1.8-style packet batching) stays an experiment: only run it through the V1 harness, never ship it without a cadence delta. | V1 result recorded for both modes. |
| P4 | Living-tick contents moved to tick start: list every side effect of `ServerPlayer#doTick` and `Player#tick` that was *after* the world tick in Paper and is now before it (health/food/XP sync packets, `cooldowns.tick`, `itemSwapTicker`, `updatePlayerPose`, `detectEquipmentUpdates`, `turtleHelmetTick`, arrows-in-body timers, `hurtTime--`) and confirm each matches the 1.8 phase or is harmless. | One row each. |
| P5 | Tracker (part 1) rows are in area L. | |

---

## 4. In-game validation with bots

Everything above is source archaeology; this step proves it on running servers. It is also the only way to settle
the random and timing-dependent items (hit cadence, arrow damage spread, EPF, trajectories).

### 4.1 Setup

- **Servers.** PandaSpigot 1.8.8 (built from `references/pandaspigot/`), Selenium (this branch) with the Via forks (`references/viaversion`, `references/viabackwards`, `references/viarewind`) installed,
  both with a fresh config directory and the same arena: superflat, `doDaylightCycle false`, `doWeatherCycle false`,
  `doMobSpawning false`, `naturalRegeneration` toggled per scenario, difficulty normal, `pvp true`, the same
  `spigot.yml`/`paper.yml` defaults (do not tune; the audit is about defaults; where a 1.8 PvP fork default is
  assumed, use it on both).
- **Server logging patch.** Extend `work/selenium/docs/patches/0001-Player-Ticking-Horrible-Loggers.patch` into one patch per
  server that prints a JSON line per player per tick: `tick, gameTime, uuid, pos, deltaMovement, onGround, health,
  absorption, food, saturation, exhaustion, damageCooldownTime/noDamageTicks, lastHurt, hurtTime, fallDistance,
  fireTicks, sprinting, sneaking, usingItem, activeEffects`, plus event lines for: accepted hit (attacker, victim,
  source, raw damage, final damage, blocked, crit, knockback vector before/after extra, velocity packet payload),
  projectile spawn (pos, motion, rotation) and hit (pos, target, damage), `PlayerFailMoveEvent`/`moved wrongly`/
  `moved too quickly`/`clipped into block`/teleport set-backs, kicks, effect add/remove, exhaustion calls (source,
  amount). Keep both patches in `iterations/0001.general-audit/patches/` (`0002-combat-loggers-selenium.patch`, `0002-combat-loggers-pandaspigot.patch`).
- **Bots.** One bot framework that speaks 1.8.9 (Mineflayer supports 1.8.9; alternatively a stripped 1.8 headless
  client). The *same* script drives the same bots against both servers: Selenium is reached through the Via stack
  exactly like a real 1.8 player; PandaSpigot directly. Bots send raw packets on a fixed 50 ms schedule (movement
  every tick, attack every N ticks) so human timing is removed. Scripts live in `iterations/0001.general-audit/scripts/bots/`.
- **Comparison.** A script (`iterations/0001.general-audit/scripts/bots/compare.py`) aligns the two logs on the scenario start marker and applies
  the pass criteria from section 1 (float tolerance for deterministic values; KS test / histogram equality for
  random ones; zero counters). Output: one table per scenario with PASS/FAIL per quantity.
- **Determinism aids.** Where a scenario involves randomness that cannot be disabled (arrow crit damage, EPF,
  projectile noise), run ≥ 200 repetitions and compare distributions. Knockback resistance 0 on both. Use `/effect`
  and `/give` (1.8 NBT vs modern components) to set up identical loadouts; verify the loadout from the inventory
  log before each run.

### 4.2 Scenarios and pass criteria

| ID | Scenario (bots) | Measured | Pass |
|----|-----------------|----------|------|
| V1 | Hit cadence: attacker clicks every tick for 10 s on a stationary victim; repeat with clicks every 9, 10, 11 ticks. Also run Selenium with the tickloop option B build. | Accepted-hit interval histogram, damage per hit, `damageCooldownTime` at acceptance. | All mass at 10 ticks (every-tick clicking); identical histograms otherwise; damage identical. |
| V2 | Knockback trajectories: victim stationary, hit (a) grounded, (b) 5 and 8 ticks after a jump, (c) while sprinting toward the attacker, (d) by a sprinting attacker, (e) by Knockback II, (f) in water, (g) on a ladder, (h) while being pushed by a third bot. | Victim server-side position + velocity for 40 ticks after the hit; velocity packet payload; attacker velocity after the hit (×0.6, sprint reset). | Per-tick positions within 1e-6 (deterministic), packets identical. |
| V3 | Rod then sword: hook the victim, hit with a diamond sword 3, 6, 9, 11 ticks later. | Damage dealt, knockback vector, hurt animation. | 3/6/9: full 7 damage (`7 − 0`), no knockback; 11: normal hit with knockback. |
| V4 | Snowball, egg, pearl hits on a player; pearl hit by the thrower. | 0 damage registered, knockback vector, i-frames set, pearl teleport executed. | Identical. |
| V5 | Bow: fully charged shots at pitch 0 / −10 / −45 from standing and sneaking; shots at a sneaking victim's head height; Power I–V; Punch I–II; Flame; self-hit by shooting straight up while jumping (bow boosting); arrow at a victim inside i-frames (bounce). | Spawn position/motion, landing position distribution, damage distribution, knockback, fire ticks, bounce motion. | Spawn identical; distributions equal (KS p > 0.05, N ≥ 200); integers identical. |
| V6 | Fall damage from 5 / 10 / 23 blocks; with Jump Boost II; Feather Falling IV (distribution); into water; after a pearl. | Damage, `fallDistance` trace. | Identical (2 / 7 / 20 base). |
| V7 | Blocking: blocked diamond sword hit (4.0), blocked crit, blocked hit under Strength I, blocked hit inside i-frames (partial), blocking vs fall/poison/fire/void/drowning (unreduced). | Final damage per case. | Identical. |
| V8 | Damage matrix: attacker with fist/wood/stone/iron/diamond sword/axe/pickaxe/shovel × victim with none/leather/iron/diamond/Prot IV diamond/Resistance I/Absorption; Sharpness I–V; Strength I–II; Weakness I; crit variants; slot-swap between hits (attribute swapping). | Final damage (distribution for Prot IV). | Identical. |
| V9 | Potions: splash Strength II/Harming/Healing at 0, 1, 2, 3, 3.9 blocks and on self; Strength II over Strength I then expiry; drinkable vs splash durations; Regen/Poison/Wither tick timelines; Hunger effect drain. | Effect amplifier/duration applied, health timeline. | Identical. |
| V10 | Hunger: sprint 100 blocks, 50 jumps, 50 sprint-jumps, 20 attacks, 20 hits taken, swim 50 blocks; then regen from 10 hp at food 20. | Food/saturation/exhaustion after each block; ticks to full health; exhaustion log lines. | Identical. |
| V11 | Respawn: kill the victim, respawn, attacker hits every tick. | First accepted hit tick relative to respawn; void damage during protection. | First hit at +60 ticks; void immediate. |
| V12 | Pearls: throw at pitch 0 / −20 / −45 (distribution), pearl into a 1-block gap, through a fence line, at a wall, while sprinting (momentum after teleport), while riding, then disconnect before landing. | Landing/teleport position, damage, velocity after teleport, pearl fate on logout. | Identical (or documented decision for G6). |
| V13 | Pushing: two bots overlapping for 40 ticks, then one is hit. | Server-side velocity of both per tick; resulting knockback. | Identical within 1e-6 (or the A8 phase difference quantified). |
| V14 | Fire/lava: stand in fire 3 s then leave; walk through lava 1 s; stand in rain while burning; Fire Aspect II hit. | Fire ticks trace, damage timeline. | Identical. |
| V15 | Set-back counters across *all* scenarios: moved wrongly, moved too quickly, clipped into block, teleports, kicks, Via disconnects. | Counters. | Zero on both. |
| V16 | Tracker lag: attacker bot logs the victim's displayed position per tick while the victim strafes and gets hit. | Displayed vs server position offset in ticks/blocks. | Same lag (± 1 tick) on both. |
| V17 | Block-hitting and interaction mix: attacker alternates right-click/left-click every tick (a) in the air, (b) on the victim entity (INTERACT + USE_ITEM), (c) with a rod/bow; drop item while blocking; slot change while blocking. | Blocking state per tick, accepted hits, arm swing broadcasts to a third observer bot. | Identical. |
| V18 | Mobs (LOW): zombie with a Knockback I sword hits the bot; skeleton shoots the bot at 10 blocks; creeper explosion at 2 blocks. | Damage, knockback. | Identical. |
| V19 | Snap-back regression (M1): bot walking while hit by an arrow, hooked by a rod, hit by a zombie, caught in an explosion. | Set-backs, `fallDistance`, position trace. | Zero set-backs; trace identical. |

### 4.3 Deliverables of this step

- `iterations/0001.general-audit/patches/0002-*.patch` (both servers), `iterations/0001.general-audit/scripts/bots/*` (scenario scripts + `compare.py`), raw logs in
  `iterations/0001.general-audit/logs/02.<scenario>.<server>.log`, and a results table per scenario appended to the report (section "In-game
  results"). Any FAIL becomes a finding in the corresponding area with the log line that shows it.

---

## 5. Execution order

Ordered by expected player impact, so the highest-value findings arrive first and the bot harness exists before it is
needed for the random/timing items:

1. Inventory (section 2).
2. Area A (re-opened items A1, A4, A6, A7, A10 from source; A2/A3 wait for the harness).
3. Area D (knockback, all sources) and C (mitigation): the two areas every hit goes through.
4. Area B (attacker damage) and O (config defaults), since several C/D rows depend on config values.
5. Areas E, F, G (projectiles, rods, pearls).
6. Areas H, I, J (potions, hunger, environment).
7. Areas K, L, M, P.
8. Area N (decisions) as a short section with recommendations.
9. Section 4: build the logging patches and bot scripts, run V1–V19, append results, convert FAILs to findings.
10. `iterations/0001.general-audit/fixes/fixes-combat-areas.md`: fixes ordered by severity, one patch or profile value each, re-run the affected
    scenarios after each fix.

Expected findings before any work starts (so the auditor can confirm or refute them early): A1 (crouch eye height
regressed), I4/B9/C6 (exhaustion values), H3 (hidden effect stacking), H4 (splash 3/4 duration), F4 (splash `d1`
rule), E2 (arrow 0.16 offset), G6 (pearl persistence), K5 (cramming), L4 (tracking range).

Not findings by decision (do not re-raise): the four entries of `work/selenium/docs/UNIMPLEMENTED_FEATURES.md` (crouching hitbox
height, multiple positions per tick handled by ViaRewind, repeated sprint-jump boost, interpolation intervals), and
everything area N classifies as reimagined (netherite tiers and knockback resistance, shield losing purpose, items
with their own gameplay).
