# Audit report G: ender pearls

Date: 2026-11-16. Branch `audit/motion`, applied repo HEAD `a25fb85f`. Plan: `iterations/0001.general-audit/audit-plan-combat-areas.md` §3 area G.
Context: `HANDOFF_NOTES.md`. `$R` = `work/selenium/selenium-server/src/minecraft/java`, `$P` = `references/pandaspigot/PandaSpigot-Server/src/main/java/net/minecraft/server`,
`TE` = `$R/net/minecraft/world/entity/projectile/throwableitemprojectile/ThrownEnderpearl.java`, `EEP` = `$P/EntityEnderPearl.java`,
`SP` = `$R/net/minecraft/server/level/ServerPlayer.java`. Severity scale as in plan §1.

## 1. Summary

| ID | Behaviour | Severity | One line |
|----|-----------|----------|----------|
| G4 | Velocity after the teleport | **MEDIUM** | Legacy `keepsVelocityAfterTeleport` is `false`: the server motion is zeroed and the 1.8 client receives a zero-velocity packet. 1.8 kept both. Even `true` would send the server's replayed motion instead of leaving the client's alone. |
| G6 | Pearl lifetime | **MEDIUM** | Pearls are saved with the player, keep chunks loaded and teleport the thrower on rejoin ("pearl logging"); 1.8 pearls died as soon as the thrower left or died. Paper's `misc.legacy-ender-pearl-behavior` (default false) only removes the save/ticket part. |
| G1.1 | Creative throws | LOW | Creative players throw pearls (not consumed); 1.8 did not throw at all. |
| G7.1 | Pearl hitting the thrower | LOW | After 5 ticks the pearl can hit its thrower, dealing the 0-damage hit and teleporting; 1.8 ignored thrower hits and flew on. |
| G1, G2, G3, G5, G7, G8 | cooldown component, teleport position, damage, conditions, entity hits, acknowledgement | INFO | Verified identical at legacy defaults. |

## 2. Detailed rows

### G1 — Throw

`Items.java:2132` `useCooldown(Float.MIN_VALUE)` with `EnderpearlItem.java:20-26` marking `USE_COOLDOWN` as a server-only default: the
network copy drops the component (`ItemStack.java:245-259`), the server cooldown is `(int)(Float.MIN_VALUE × 20) = 0` ticks, so no cooldown
and no cooldown animation on any client. Stack 16 on both. `EnderpearlItem.java:29-60`: throw via `selenium$spawnProjectileFromRotationDelayed`
(launch per F1), `consume(1)` skips creative. 1.8 `$P/ItemEnderPearl.java:11-24`: creative → return without throwing (G1.1 LOW; fix: return
`FAIL` for `hasInfiniteMaterials` under the legacy profile, or accept).

### G2 — Teleport position

`TE:141-145`: `teleportPos = this.oldPosition()`; `ThrowableProjectile#tick` moves with `setPos` (which does not update `xo/yo/zo`) and only then
calls `preHitTargetOrDeflectSelf` (`TP:40-52`), so `oldPosition()` is the position at the start of the tick, before the move = 1.8's `locX/Y/Z`
when `a(mop)` runs before `locX += motX` (`EEP:14-60`, `EP:70-200`). Helpers at legacy defaults: `allowsClippingIntoBlocks true` → no
`performClippingPrevention`; `chainTeleportMaxDistance 0` → no `performAssistance`; `performDiagonalClipping` runs but returns the original
position whenever the assisted lists are empty (`PearlHelper.java`, last `if` before `return pearl.position()`). INFO; V12 confirms.

### G3 — Damage

`TE:205` `hurtServer(enderPearl(), throwerDamage 5.0)` after `resetFallDistance()` (`:203`); type `ender_pearl` is in `is_fall`, `bypasses_armor`,
`no_knockback`, exhaustion 0 (report C, C6); Feather Falling and Protection apply (C3); `selenium$isSpawnInvulnerableTo` lets fall damage
through when PvP is on (`SP:1831-1841`) = 1.8 `EntityPlayer#damageEntity` `"fall"` exemption; i-frames set like any hit (a 7-damage sword hit
within 10 ticks does `7 − 5 = 2`, no knockback, on both). 1.8 `EEP:55-57`: `fallDistance = 0`, `damageEntity(FALL, 5)`. INFO.

### G4 — Motion

`TE:184-187`: `velocity = keepsVelocityAfterTeleport ? player.getDeltaMovement() : Vec3.ZERO` passed as the transition's absolute delta with
`Relative.ROTATION` only → `SP:1538-1600` `selenium$teleport` → same level → `connection.internalTeleport(PositionMoveRotation.of(transition), relatives)`
→ `teleportSetPosition` sets `deltaMovement` to that delta, and the position packet carries it (report A, A6.1/A6.4: ViaBackwards turns a non-relative
delta into `SET_ENTITY_MOTION` for the 1.8 client). 1.8 `EEP:54` `playerConnection.teleport(to)` → `setLocation`, motion untouched, no client
velocity (`PacketPlayOutPosition`). `SeleniumPearlProfile.java:74` default **false**. MEDIUM. Fix: legacy default `true`, and implement "keep"
as `Relative.union(ROTATION, DELTA_X, DELTA_Y, DELTA_Z)` with a zero delta rather than an absolute copy of the server motion, so the server keeps
`deltaMovement` and the 1.8 client keeps its own momentum (ViaBackwards then sends the harmless zero `EXPLODE`). Same mechanism as the A6.1 fix.

### G5 — Conditions

| Condition | 1.8 `EEP:36-60` | Selenium | verdict |
|---|---|---|---|
| thrower connected | `playerConnection.a().g()` | `player.connection.isAcceptingMessages()` (`TE:145`) | INFO |
| same world | `entityplayer.world == this.world` | `isAllowedToTeleportOwner` (`TE:226-232`): same dimension → `isAlive && !isSleeping`; other dimension → `canUsePortal` (modern cross-dimension pearls: N policy) | INFO |
| not sleeping | `!isSleeping()` | same; `selenium$teleport` also returns null when sleeping | INFO |
| dismount | `mount(null)` | `removeVehicle()` unless `asPassenger` (`SP:1589-1591`) | INFO |
| endermite | 5 %, `doMobSpawning` | 5 %, `isSpawningMonsters && difficulty != PEACEFUL`, gated by `spawnsEndermites` (true) (`TE:195-201`) | INFO |
| teleport event | `PlayerTeleportEvent(ENDER_PEARL)` | `PlayerTeleportEnderpearlEvent` (`SP:1565-1572`) | INFO |

### G6 — Lifetime

| 1.8 | Selenium | verdict |
|---|---|---|
| `EEP:63-70` `t_`: shooter is a player and `!isAlive()` → die (covers death and logout, since `PlayerList#disconnect` kills the entity); hit while the shooter is gone → `getShooter()` null → no teleport; `remove-unloaded.enderpearls true` → pearl removed on entering an unloaded chunk (`EEP:24-28`), `load-chunks false` | `TE:241-262` `tick`: discard only when the owner is dead and `ENDER_PEARLS_VANISH_ON_DEATH` (default true); owner lookup `findOwnerIncludingDeadPlayer` by UUID; `SP:282, 558, 623-660` save/load with the player; `PlayerList.java:492-497` on quit the pearl is **unloaded with the player** (not discarded) and respawned on rejoin (`loadAndSpawnEnderPearls`), chunk ticket radius 2 (`SP:221, 3044-3053`). Paper `misc.legacy-ender-pearl-behavior` (`WorldConfiguration.java:595`, default false) disables the save (`SP:628`), the ticket (`SP:3053`, `PaperHooks.java:283`) and the unload-with-player (`PlayerList.java:494`), leaving the pearl in the world with an offline owner | **MEDIUM** |

A thrower who logs out mid-flight returns to find themselves teleported (or, with the Paper option, the pearl still lands and teleports them
if they rejoin before it does). Fix: profile flag `pearlsDieWithThrower` (legacy true): discard in `ThrownEnderpearl#tick` when the owner is
not online in any dimension, skip `saveEnderPearls` for such profiles, and document `legacy-ender-pearl-behavior` as the recommended
`paper-world-defaults.yml` setting for legacy servers (it also removes the chunk tickets, matching `load-chunks.enderpearls false`).

### G7 — Entity hits

`TE:120-123` `onHitEntity` → `hurt(thrown(this, owner), hitEntityDamage 0.0)` (D7 knockback, C7 i-frames) then `onHit` teleports regardless of
the hit type = 1.8 `EEP:16-22`. Thrower: 1.8 `if (mop.entity == this.c) return;` (no damage, no teleport, pearl continues); Selenium's only
exclusion is the 5-tick `isOutsideOwnerCollisionRange`, after which the pearl hits the thrower (G7.1 LOW; fix: `canHitEntity` override
returning false for the owner under the legacy profile).

### G8 — Acknowledgement

`internalTeleport` sets `awaitingPositionFromClient`; movement packets are not simulated until the ack (report A, A6.3); the per-packet simulation
guard (patch 0014) drops the packet that started the teleport. 1.8 `checkMovement` semantics are in report A. INFO; V15.

## 3. Needs in-game measurement

V12 (teleport position vs PandaSpigot through fence gaps and thin walls), V15 (set-backs around pearls), new V29: pearl thrown, thrower logs
out before landing, rejoins (G6), new V30: velocity carried through a pearl while sprinting (G4).

## 4. Facts relied on

1.8: `EEP` (all); `$P/ItemEnderPearl.java:11-24`; `EP:17-60, 70-200`; `$P/EntityPlayer.java:516-544, 987-989`; `PaperSpigotWorldConfig.java:189, 238`.
Selenium: `TE:84-300`; `EnderpearlItem.java:15-60`; `Items.java:2132`; `ItemStack.java:245-259`; `SP:221, 282, 558, 623-660, 1538-1600, 1831-1841, 3011-3053`;
`PlayerList.java:488-500`; `WorldConfiguration.java:595`; `PaperHooks.java:280-286`; `PearlHelper.java` (all); `SeleniumPearlProfile.java:72-79`;
`GameRules.java:35`; `TP:33-52`; `PJ:143-152`; `ServerGamePacketListenerImpl.java:1974-2003`.

## 5. Out of scope / handed to other areas

- **A6**: the teleport velocity mechanism shared with set-backs (A6.1 fix covers G4 when implemented with `DELTA` flags).
- **N**: cross-dimension pearls, end gateways, `canUsePortal`.
- **M**: pearl persistence across restarts beyond the logout case.
- **E/F**: launch noise (E2.1) and throwable physics (F2).
