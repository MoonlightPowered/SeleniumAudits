# Audit report M: player state, actions and lifecycle packets

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area M.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`SGPLI` = `$R/net/minecraft/server/network/ServerGamePacketListenerImpl.java`, `SP` = `$R/net/minecraft/server/level/ServerPlayer.java`,
`PL` = `$R/net/minecraft/world/entity/player/Player.java`, `LE` = `$R/net/minecraft/world/entity/LivingEntity.java`, `PLL` = `$R/net/minecraft/server/players/PlayerList.java`,
`PC` = `$P/PlayerConnection.java`, `EH` = `$P/EntityHuman.java`, `EP` = `$P/EntityPlayer.java`, `PLv` = `$P/EntityLiving.java`.
Severity scale as in plan §1. The legacy profile has `allowsAttributeSwapping = true` and `allowsOffhand = false` (context §4).

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| M6.1 | Respawn protection: **C8.1 is not a finding** | INFO (parity; **contradicts report C C8.1**) | CraftBukkit 1.8 reuses the `EntityPlayer` on respawn and never resets `invulnerableTicks`, so PandaSpigot has 60-tick protection on the first join only. Selenium's never-reset counter reproduces that exactly. The first audit's S5 expectation (and V11's "+60 ticks") describe vanilla, not Spigot. |
| M3.1 | Slot change stops item use immediately | LOW | 1.8 stopped blocking/drawing at the victim's next living tick (identity check); Selenium stops in the packet handler. A hit that lands between the slot-change packet and the next living tick is blocked on 1.8 and not on Selenium. |
| M4.1 | Off-hand use not gated for modern clients | LOW | With `allowsOffhand=false` the swap, inventory clicks and `canUseSlot` are gated, but `handleUseItem`/`handleUseItemOn`/`handleInteract` still accept `OFF_HAND`; a modern client on the legacy profile can raise an off-hand shield or use an off-hand item placed by command. Unreachable from a 1.8 client. |
| M1, M2, M5, M7, M8, M9, M10 | sprint/sneak/input consumers, drop while using, interact + use ordering, abilities, creative slots, rate limits, keep-alive | INFO | Verified identical or already established. |

## 2. Detailed rows

### M1 — Sprint, sneak and player input (INFO)

Covered by report A A4.1–A4.10: `START/STOP_SPRINTING` (`SGPLI:2792-2811`, 1.8 `PC:1285-1312`), sneak from `PlayerInput`
(`SGPLI:504-531` → `setShiftKeyDown`, 1.8 `PC:1276-1303`), `lastClientInput` feeds only `travelRidden` (`SP:281, 3001-3007`), jump only
from the move handler (A4.10), dismount while sneaking (`PL:467-473`, 1.8 `EH:346-349`). Nothing drives `xxa/zza` for a server player
(`LivingEntity#aiStep` `applyInput` uses `lastClientInput` only when riding; A8 sequence). INFO.

### M2 — Dropping while blocking or drawing (INFO)

| Item | 1.8 | Selenium | verdict |
|---|---|---|---|
| handler | `PC:599-635` block-dig `DROP_ITEM` → `player.a(false)` (`EH:553-556`: `splitStack(itemInHandIndex, 1)` → `a(stack, false, true)`), `DROP_ALL_ITEMS` → `a(true)`; no explicit stop of item use; drop rate: 20 per tick → kick (`PC:609-622`) | `SGPLI:2061-2089` `drop(false/true)` (`SP:2769`, `LE:4244-4252`: pickup delay 40, thrower set); no explicit stop; same 20-per-tick kick (`:2064-2076`); `detectEquipmentUpdates` skipped under legacy (`allowsAttributeSwapping`) | INFO |
| how use ends | `EH:134-147` in `t_()` (per move packet): `itemstack == this.g` by **identity**, else `bV()`; after Q on a count-1 sword the slot is `null` → stops at the next living tick; Q on a stack ≥ 2 keeps the same instance → continues | `LE:4231-4240` `updatingUsingItem` from `tick()` (`LE:3461`, `doTick` at tick start): `ItemStack.isSameItem(hand, useItem)` else `stopUsingItem`; empty hand → stops at the next living tick; stack ≥ 2 → same item → continues (`useItem` re-pointed) | INFO |
| window | hits between the drop and the next living tick still see blocking on both (1.8: until the next move packet; Selenium: until `doTick` of the next tick) | | INFO |

A 1.8 client cannot keep blocking after dropping its only sword on either server; dropping one of several identical swords from a stack is
impossible (swords do not stack). Creative drops use `dropSpamThrottler` (`SGPLI:278`, 20 per 1480 ms) on Selenium only; 1.8 had the
20-per-tick kick for creative slot drops too (`PC:1801`); non-combat. INFO.

### M3 — Held slot change

| Item | 1.8 `PC:961-980` | Selenium `SGPLI:2397-2420` | verdict |
|---|---|---|---|
| validation | `0 ≤ slot < 9` else kick | same | INFO |
| event | `PlayerItemHeldEvent`, cancel → resend held slot | same (+ no event when the slot is unchanged, `:2401`) | INFO |
| item use | not touched; ends at the next living tick through the identity check (`EH:134-147`) | **`stopUsingItem()` immediately** when the slot differs and the used hand is MAIN (`:2410-2412`) | **M3.1 LOW** |
| attributes | `EntityLiving#t_` equipment loop (`PLv:1490-1503`): per living tick (per move packet), `ItemStack.matches` (`$P/ItemStack.java:476-482`: item, count, damage, tag) → remove old modifiers, add new | `LE:3488` `detectEquipmentUpdates()` in `LivingEntity#tick` (tick start), `collectEquipmentChanges` (`LE:3639-3700`): `equipmentHasChanged` = `!ItemStack.matches` → `forEachModifier` remove + add transient; the immediate Paper call at `:2416` is skipped under legacy | INFO |
| `resetAttackStrengthTicker` | n/a | `PL:286-292` on item change; no-op (`getAttackStrengthScale` constant, patch 0007) | INFO |

**Attribute swapping ("sword swap").** Both servers apply the new weapon's modifiers at the next living tick, which on both runs after the
packets of the current batch (1.8: the move packet closes a 1.8 client tick, and the client sends slot change and attack before it;
Selenium: `doTick` after all packets at tick start). An attack packet sent in the same client tick as the slot change therefore uses the
previous weapon's damage on both servers, and the next tick's attack uses the new one. INFO; V8 (slot swaps between hits) confirms.

**M3.1 (LOW).** On 1.8 a blocking victim keeps the `(1+f)/2` reduction until its next move packet is processed, even if a hit arrives after
its slot-change packet. The 1.8 client sends the slot change before the position packet of the same client tick, so on the server the two
usually sit in the same batch, and only an attack from another connection queued between them hits the window: one hit, ≤ 1 tick. Fix
(patch 0006, legacy only): do not call `stopUsingItem()` in `handleSetCarriedItem`; instead record the slot index at `startUsingItem` and
let `updatingUsingItem` stop when `selectedSlot != usedSlot` (the modern `isSameItem` test alone is not enough: switching between two swords
of the same type would keep blocking, which 1.8's identity check did not allow). V17 (slot change while blocking, hit in the same tick).

### M4 — Off-hand disabled (`allowsOffhand = false`)

| Path | Selenium | verdict |
|---|---|---|
| swap hands (`F`) | `SGPLI:2035` `SWAP_ITEM_WITH_OFFHAND` ignored unless `allowsOffhand`; a 1.8 client cannot send it (context §4) | INFO |
| inventory clicks | `SGPLI:3428-3432` + `3472-3479`: clicks on slot 40 and `SWAP_OFFHAND` cancelled | INFO |
| equip logic | `PL:2199-2207` `canUseSlot(OFFHAND)` false → `getEquipmentSlotForItem` never returns OFFHAND (`LE:4884-4886`), `isEquippableInSlot` false (`:4888-4893`), dispensers cannot equip it (`:4861-4870`) | INFO |
| items already there (Paper world, `/item replace`) | still returned by `getItemBySlot(OFFHAND)`; `collectEquipmentChanges` (`LE:3656-3690`) applies the item's modifiers for the OFFHAND slot group only (sword/tool modifiers are MAINHAND-group: inert); totem in the off-hand still saves (`LE:1783-1790` checks both hands) — area N3 (reimagined, accepted) | INFO |
| using it | `handleUseItem` (`SGPLI:2267-2275`), `handleUseItemOn` (`:2170`) and `handleInteract` (`:2975-2979`) take `packet.hand()` unchecked; `USE_ITEM(OFF_HAND)` from a modern client on the legacy profile starts using the off-hand item (shield raise, food, bow) | **M4.1 LOW** |

**M4.1.** Unreachable from a 1.8 client (ViaRewind only emits MAIN_HAND). Fix (patch 0003): at the top of the three handlers, when
`packet.hand() == OFF_HAND && !allowsOffhand()`, return after `containerMenu.sendAllDataToRemote()` so the modern client's prediction is
rolled back. Modern-client-only; LOW.

### M5 — Interact then use item (INFO)

A 1.8 right-click on an entity produces `PacketPlayInUseEntity INTERACT_AT` + `INTERACT` and then `PacketPlayInBlockPlace` (face 255);
ViaRewind forwards `INTERACT_AT` + `INTERACT` and maps the block place to `USE_ITEM` (context §4).

| Step | 1.8 `PC:1337-1426` | Selenium `SGPLI:2959-3050` | verdict |
|---|---|---|---|
| guards | self-interact kick; `h(entity) < 36` (6 blocks to the entity position); no LOS branch (GH-244) | self-interact kick; world border; `isWithinEntityInteractionRange(box, 3.0)` (`PL:2240-2244`: eye to box ≤ `entityInteractionRange` 3.1 + 3) | INFO (interact only; the attack range is the established `handleAttack` path, `SGPLI:2917-2933`) |
| events | `PlayerInteractEntityEvent` / `PlayerInteractAtEntityEvent`; on cancel or item change: resend entity metadata (`:1370-1372`) | same events; on cancel or item change: resend inventory / held slot and entity data (`:2993-3010`) | INFO (plugin-dependent; see note) |
| action | `player.u(entity)` → `EntityHuman#u` → `entity.e(player)` (player target: false) → `itemstack.a(player, entity)` (sword/bow/rod: false) → nothing | `interactOn` (`PL`, `interactOn`): `entity.interact` → PASS for a player target; `itemStack.interactLivingEntity` → PASS for sword/bow/rod → nothing; a Success would only swing (`:3023-3030`) | INFO |
| then `USE_ITEM` | `a(PacketPlayInBlockPlace)` (`PC:693`) → `useItem` → sword block / rod cast / bow draw, independent of the interact result | `handleUseItem` (`:2267`) → `gameMode.useItem` → `SwordItem#use` CONSUME (context §4) / `FishingRodItem#use` / `BowItem#use`, independent of the interact result | INFO |

Note (plugins): when a plugin cancels the interact event, Selenium resends the held slot (`forceHeldSlot` / `sendAllDataToRemote`); a 1.8
client that receives a `SetSlot` for the item it is using drops its client-side use state (identity check in the client), so the blocking
animation disappears while the server keeps blocking. 1.8 CraftBukkit only resent entity metadata. Only with a cancelling plugin: INFO,
recorded for plugin authors. V17b exercises the default path.

### M6 — Respawn flow and spawn invulnerability

| Item | 1.8 `$P/PlayerList.java:533-640`, `EP:1234-1262` | Selenium `PLL:599-670`, `SP:3200-3238`, `:2242-2275` | verdict |
|---|---|---|---|
| player object | **reused**: `:543-553` is the commented-out `new EntityPlayer(...)` (`/* CraftBukkit start … // */`), `:555` `EntityPlayer entityplayer1 = entityplayer;` | reused: `PLL:611` `ServerPlayer player = serverPlayer; // Paper - TODO - recreate instance` | INFO (both reuse) |
| field resets | `reset()`: health, fire, fall, food, XP, `deathTicks`, effects, container, killer/lastDamager, combat tracker, velocity not reset (CraftBukkit 1.8 kept it; SPIGOT-6948 is later) | `reset()`: same plus `stopUsingItem`, air, arrows/stingers, velocity (SPIGOT-6948); `restoreFrom` copies abilities/inventory/XP | INFO (report C C9; velocity reset is harmless after the death screen) |
| sneak / sprint | `setSneaking(false)` (`:617`); sprint not cleared | `setShiftKeyDown(false)` (`PLL:632`); sprint not cleared (C9.1) | INFO |
| position | bed or world spawn with PandaSpigot `0119` radius, `PlayerRespawnEvent`, `avoidSuffocation` loop upward (`:596-598`), `playerConnection.teleport` (A6) | `findRespawnPositionAndUseSpawnBlock0` + `PlayerRespawnEvent`, `snapTo`, `internalTeleport` (`PLL:633-646`) | INFO (A6) |
| spawn invulnerability | `EP:44` `invulnerableTicks = 60` **only at construction**; `:228` decremented every tick, never reset (`grep invulnerableTicks`: `:44, :228, :522` only; `reset()` and `moveToWorld` do not touch it); exemption `:520-523`: fall when PvP on, `OUT_OF_WORLD` | `SP:725` `selenium$invulnerableTickTime = 0` at construction, `:736` incremented, never reset; `:1831-1841` `< spawnInvulnerabilityTicks (60)`, exempt `BYPASSES_INVULNERABILITY`, fall when PvP on | **M6.1 INFO: identical** |

**M6.1.** Because CraftBukkit 1.8 reuses the `EntityPlayer`, a PandaSpigot player is invulnerable for the first 60 world ticks after
*login* and never again after a respawn (`invulnerableTicks` is negative for the rest of the session). Selenium's counter behaves the same
way. Report C's C8.1 ("1.8 constructed a fresh `EntityPlayer` with `invulnerableTicks = 60` for every respawn") describes vanilla 1.8, not
PandaSpigot, and its proposed fix (`selenium$invulnerableTickTime = 0` in `reset()`) would *introduce* a difference. Likewise the first
audit's S5 item ("3-second respawn protection") and scenario V11's pass criterion ("first hit at +60 ticks") must be rewritten to "first hit
accepted immediately after respawn on both; void damage immediate". Recommendation for the merge: downgrade C8.1 to INFO, keep the
`spawnInvulnerabilityTicks` profile value as a login-only window, and fix V11.

### M7 — Abilities and flight (INFO)

`PC:1972-1985` vs `SGPLI:3678-3690`: `flying = packet.isFlying()` only when `canFly`/`mayfly` and the flag changed, through
`PlayerToggleFlightEvent`, revert via `updateAbilities`/`onUpdateAbilities`. Identical. Flying kick (`aboveGroundTickCount`,
`SGPLI:395-400`) was reported INFO in the first audit. INFO.

### M8 — Creative slot packet and server-only defaults (INFO)

1.8 `PC:1801` had no components. Selenium `SGPLI:3574-3640`: after `setByPlayer`, a stack with server-only defaults
(`ItemStack.java:245-259` `selenium$hasServerOnlyDefaults`: sword `blocks_attacks`, pearl `use_cooldown`) clears the remote slot
(`:3624`) so that `broadcastChanges` re-sends it with the network patch; this is the "creative swords don't block until update" workaround
described in `docs/plan-network-component-defaults.md:59-74`. Blocking itself is server-side (`SwordItem#use` CONSUME) and does not
depend on the client's copy, so a 1.8 client (ViaRewind translates the creative packet) blocks with a creative-tab sword either way. INFO.

### M9 — Rate limits (INFO)

From report A A10: attacks, swings, player actions and interacts are not under any interaction limiter on either server; the Paper
spam limiter (`SGPLI:2148-2165`, 9 per 300 ms) covers only use-item/use-item-on and is never reached at 20 cps; the packet limiter
(500 per 7 s) is identical to PandaSpigot `0050`; drop kick 20 per tick identical (M2). INFO.

### M10 — Keep-alive, idle kick, latency (INFO)

Keep-alive and idle kick run in the connection tick on both (`SGPLI:374-385`, 1.8 `PlayerConnection#c()`); neither touches combat
state. Latency only shifts packet arrival, which both servers process at tick start (context §4, T3). INFO.

## 3. Needs in-game measurement

| Row | Scenario |
|---|---|
| M3 (attribute swap), M3.1 | V8 (slot swaps between hits), V17 (slot change while blocking with an attack queued in the same tick) |
| M5 | V17b (INTERACT + USE_ITEM on the victim with sword, rod, bow) |
| M6.1 | V11, **with the corrected pass criterion**: first hit accepted immediately after respawn on both servers; on first login the first hit at +60 ticks on both |
| M2 | V17 (drop while blocking) |

## 4. Facts relied on

`$R`: `SGPLI:278, 374-400, 504-531, 1115, 2010-2130, 2148-2165, 2170, 2267-2275, 2397-2420, 2792-2811, 2917-2933, 2959-3050, 3071-3095,
3428-3432, 3472-3479, 3574-3640, 3678-3690`; `SP:281, 725-738, 812-870, 1825-1841, 2242-2275, 2769-2771, 3001-3007, 3200-3238`;
`PL:286-306, 467-473, 2036-2050, 2199-2207, 2236-2244`, `Player#interactOn`; `LE:1783-1790, 3461, 3488, 3629-3700, 3724-3735, 4231-4252,
4457-4490, 4861-4893`; `PLL:599-670`; `ItemStack.java:245-259`; `docs/plan-network-component-defaults.md:55-80, 132-145`.
`$P`: `PC:599-692, 693, 961-980, 1337-1426, 1427-1470, 1801, 1972-1985`; `EH:100-147, 150-200, 346-349, 553-600`; `EP:44, 203-235, 228,
515-527, 1234-1262`; `PLv:1475-1510`; `$P/PlayerList.java:445, 523, 533-640` (esp. 543-555); `$P/ItemStack.java:476-482`.
Reports: A (A4, A6, A8, A9, A10), C (C8.1, C9, C9.1), first audit (S5, slot-change blocking), context §4.

## 5. Out of scope / handed to other areas

- **C8.1 / S5 / V11** must be reconciled in the merge (M6.1): PandaSpigot has no respawn protection.
- Totem in the off-hand and other reimagined items: area N3.
- Pearl `use_cooldown` server-only default and the creative echo: area G / `docs/plan-network-component-defaults.md`.
- Via: the assumption that ViaRewind never emits `OFF_HAND` and never emits swap-hands is from context §4, not re-verified here.
