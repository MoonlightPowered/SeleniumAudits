# Audit report H: potions and status effects

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area H.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`ML` = `$P/MobEffectList.java`, `ME` = `$R/net/minecraft/world/effect`. Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| H3.1 | Hidden (stacked) effects | **MEDIUM** | A stronger-but-shorter effect hides the weaker one and restores it when it expires; 1.8 simply replaced it. Strength II over Strength I, Speed II over Speed I, Regen II from a gapple over a Regen I potion all behave differently. |
| H4.1 | Splash potion duration | **MEDIUM** | 1.8 gave splash variants `round(0.75 × duration + 0.5)`; the splash item carries no `potion_duration_scale`, so Selenium applies the full drinkable duration. |
| H1.1 | Hunger effect | LOW | 0.005 exhaustion per tick per level vs 1.8 0.025. |
| H1, H2, H5, H6, H7, H8 | tick rules, modifiers, drinking, golden apples, tick phase, cosmetics | INFO | Verified identical. |

## 2. Detailed rows

### H1 — Effect tick rules

| Effect | 1.8 `ML:92-128, 153-168` | Selenium `ME/*` | verdict |
|---|---|---|---|
| Regeneration | heal 1 when `health < max`, every `50 >> amp` ticks (`k > 0 ? dur % k == 0 : true`) | `RegenerationMobEffect.java:12-24` same | INFO |
| Poison | 1 `MAGIC` damage when `health > 1`, every `25 >> amp` | `PoisonMobEffect.java:14-26` same (`magic().knownCause(POISON)`) | INFO |
| Wither | 1 `WITHER` damage every `40 >> amp` | `WitherMobEffect.java:14-23` same | INFO |
| Hunger | `applyExhaustion(0.025 × (amp+1))` every tick | `HungerMobEffect.java:13-24` `0.005 × (amp+1)` | **H1.1 LOW** |
| Saturation | `eat(amp + 1, 1.0)` every tick | `SaturationMobEffect.java:13-25` same | INFO |
| Instant Health / Harming (tick form) | heal `4 << amp` / damage `6 << amp` `MAGIC`, undead reversed | `HealOrHarmMobEffect.java:17-25` same | INFO |
| Instant (splash) | `(int)(d1 × (4 << amp) + 0.5)`, `(int)(d1 × (6 << amp) + 0.5)` with `indirectMagic(thrower)` (`ML:130-147`) | `HealOrHarmMobEffect.java:28-46` same | INFO (scale `d1`: report F, F4.1) |
| cadence | `MobEffect#tick` (`$P/MobEffect.java:81-91`): `if (dur > 0) { if (a(dur, amp)) apply; dur-- }` | `MobEffectInstance.java:225-240` `tickServer`: same with `tickCount = duration` | INFO |

Fix H1.1: vanilla changed it in 1.11; patch `HungerMobEffect#applyEffectTick` to read a profile value `hungerEffectExhaustion` (legacy 0.025).

### H2 — Attribute modifiers

| Effect | 1.8 `ML:20-41` | Selenium `ME/MobEffects.java` | verdict |
|---|---|---|---|
| Speed | `MOVEMENT_SPEED +0.2`, op 2 | `0.2F ADD_MULTIPLIED_TOTAL` (`:15-21`) | INFO |
| Slowness | `−0.15`, op 2 | `−0.15F ADD_MULTIPLIED_TOTAL` (`:22-28`) | INFO |
| Strength / Weakness | PaperSpigot 1.3 op 2 / −0.5 op 0 | patch 0004 (report B, B3) | INFO |
| Health Boost | `maxHealth +4`, op 0 | `MAX_HEALTH 4.0 ADD_VALUE` (`:82-86`) | INFO |
| Absorption | `+4 × (amp+1)` hearts on add, `−4 × (amp+1)` on removal (`$P/MobEffectAbsorption.java:11, 17`); refresh of an active effect does not re-add | `AbsorptionMobEffect.java:22-25` `max(current, 4 × (amp+1))` on start, `MAX_ABSORPTION` modifier removed with the effect; `onEffectStarted` not called on refresh | INFO (same observable: 4 hearts per level, gone when the effect ends) |
| Jump Boost | `bF()` `motY += (amp+1) × 0.1` (`$P/EntityLiving.java:1322-1324`); fall damage `−(amp+1)` (`:949-950`) | `getJumpBoostPower` `0.1 × (amp+1)` (`LivingEntity.java:3044-3051`); `SAFE_FALL_DISTANCE +1.0 ADD_VALUE` per level (`MobEffects.java:50-56`) → `calculateFallPower` (`LivingEntity.java:2366-2368`) | INFO |
| Resistance | C4 | C4 | INFO |
| Fire Resistance | `damagesource.o() && hasEffect → false` (`$P/EntityLiving.java:720`) | `IS_FIRE && hasEffect → false` (`LivingEntity.java:1444-1446`) | INFO |
| Invisibility | datawatcher flag | same + `WAYPOINT_RECEIVE_RANGE` (cosmetic) | INFO |

Amplification `amount × (amp+1)` on both (`ML:234-236`; `MobEffect.java:207-210`). Attribute operation order identical (report B, B3).

### H3 — Replacement rules

| 1.8 `$P/MobEffect.java:40-55`, `$P/EntityLiving.java:586-604` | Selenium `MobEffectInstance.java:133-170`, `LivingEntity#addEffect` | verdict |
|---|---|---|
| higher amplifier → take amplifier **and** duration; equal amplifier and longer → take duration; otherwise ignored (only `ambient`/particles updated). Nothing is remembered. | higher amplifier: if the new one is **shorter**, the current instance is copied into `hiddenEffect` (`:139-143`) and restored by `downgradeToHiddenEffect` when the strong one ends (`:265-273`); equal amplifier longer → duration; lower amplifier longer → stored as hidden (`:153-156`) | **H3.1 MEDIUM** |

Example: Speed I (8:00) then a Speed II potion (1:30): 1.8 → Speed II for 1:30, then nothing. Selenium → Speed II for 1:30, then Speed I
for the remaining 6:30. The same for Strength I/II (common HCF rotation), Regeneration from potions vs golden apples (gapple Regen II 5 s
over a Regen I potion: 1.8 loses the potion). Fix (patch, profile flag `allowsHiddenEffects`, legacy false): in `LivingEntity#addEffect`,
after `existing.update(effect)` under a legacy profile, set `existing.hiddenEffect = null`; also drop any hidden chain when loading NBT
(`MobEffectInstance.java:102, 113`) for legacy players. Verify with V17 (effect timeline after stacked potions).

### H4 — Potion registry and splash durations

| Potion | 1.8 (`$P/PotionBrewer.java:263-310`: `1200 × (3t + 2(t−1)) >> amp × modifier`, splash `round(0.75 × d + 0.5)`) | Selenium `Potions.java` | verdict |
|---|---|---|---|
| Speed / Strength / Fire Res / Night Vision / Invisibility / Water Breathing / Leaping | 3600, ext 9600, II 1800 (no II for fire res/NV/invis/WB/leaping) | same numbers; `STRONG_LEAPING 1800` extra | INFO (strong leaping: N policy) |
| Regeneration / Poison | 900, ext 1800, II 450 / 432 | 900 / 1800 / 450; 900 / 1800 / 432 | INFO |
| Slowness / Weakness | 1800, ext 4800 | same; `STRONG_SLOWNESS 400 amp 3`, Turtle Master extra | INFO (N) |
| Healing / Harming | instant | `duration 1` | INFO |
| splash variant | `× 0.75` (`:289-291`), applied at brew time so the item carries the shorter duration | `Items.java:2432-2433` `SPLASH_POTION` has no `POTION_DURATION_SCALE` (tipped arrow 0.125 at `:2439`, lingering 0.25 at `:2447`); `ThrownSplashPotion.java:36-52` applies `scale × d × durationScale(1.0)` | **H4.1 MEDIUM** |

Fix (datapack/component, first in the preferred order): add `.component(DataComponents.POTION_DURATION_SCALE, 0.75F)` to the `SPLASH_POTION`
registration in the `Items` file patch (optionally server-only through `selenium$serverOnlyDefaults` like the sword component). The rounding
`(int)(scale × d × 0.75 + 0.5)` equals 1.8's `round(0.75 × d + 0.5)` at full intensity.

### H5 — Drinking

`Consumable.DEFAULT_CONSUME_SECONDS` 1.6 (`Consumable.java:35`) = 32 ticks (`$P/ItemPotion.java:88-90`); bottle returned
(`usingConvertsTo`); milk clears all (`Consumables.java:65`); damage does not call `stopUsingItem` (`LivingEntity.java:1875, 4237, 4412-4468`
are slot change, completion, event, death and explicit stops; none in `hurtServer`); one use item at a time. INFO.

### H6 — Golden apples

`Consumables.java:26-43` (patch 0004): enchanted Regen V 600 + Resistance I 6000 + Fire Resistance I 6000 + Absorption I 2400; normal
Regen II 100 + Absorption I 2400; both `alwaysEdible` (`Foods.java:39-47`). 1.8 `$P/ItemGoldenApple.java` and `$P/Item.java:602`
(`a(REGENERATION, 5 s, amp 1, 100 %)`, Absorption 2400). INFO.

### H7 — Tick phase

1.8 ticked effects from `EntityLiving#t_` → `bi()` (`$P/EntityLiving.java:262, 472-480`), i.e. inside the per-packet living tick; Selenium
ticks them in `doTick` at tick start (`tickEffects`, `LivingEntity.java:955-985`). Equal at one packet per tick (report A, A8). INFO.

### H8 — Splash application and cosmetics

Splash intensity, radius and the direct-hit rule: report F, F4. Particles/ambient/icon flags: cosmetic. INFO.

## 3. Needs in-game measurement

V17 (potion durations drunk vs splashed; stacked Strength I/II timeline), V9 (Strength/Weakness damage).

## 4. Facts relied on

1.8: `ML:17-50, 92-168, 234-236`; `$P/MobEffect.java:40-91`; `$P/MobEffectAbsorption.java:11-17`; `$P/EntityLiving.java:262, 472-480, 586-614, 720, 949-950, 1322-1324`;
`$P/PotionBrewer.java:263-310, 407-428`; `$P/ItemPotion.java:60-90`; `$P/ItemGoldenApple.java`; `$P/Item.java:602`.
Selenium: `ME/MobEffects.java:15-128`; `ME/{Regeneration,Poison,Wither,Hunger,Saturation,HealOrHarm,Absorption}MobEffect.java`; `ME/MobEffect.java:161-163, 207-210`;
`ME/MobEffectInstance.java:102-113, 133-170, 186, 225-273`; `LivingEntity.java:955-985, 1444-1446, 1875, 2366-2368, 3044-3051, 4237, 4412-4471`;
`Potions.java:11-110`; `Items.java:2432-2447`; `ThrownSplashPotion.java:36-52`; `Consumable.java:35`; `Consumables.java:14-66`; `Foods.java:39-47`.

## 5. Out of scope / handed to other areas

- **F4**: splash radius/intensity. **B3 / C4**: Strength, Weakness, Resistance arithmetic. **I**: Hunger/Saturation food side.
- **N8**: lingering potions, tipped arrows, strong/turtle-master potions, slow falling, levitation, luck.
- **J**: Fire Resistance vs lava/fire sources, Jump Boost fall damage.
