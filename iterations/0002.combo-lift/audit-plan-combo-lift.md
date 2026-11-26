# Audit plan: combo lift (airborne knockback during combos)

Date: 2026-11-25. Selenium branch `fix/audit-report-0001`, Minecraft 26.3, feature patches 0001-0009.

This plan was followed during the audit and is written up here in the format this repository asks for. It
grew in four phases as results came in; each phase is listed with what triggered it.

## 1. What is audited

A playtest with 1.8 clients reported that, with the legacy knockback profile, a victim is harder to lift
during a combo on Selenium than on PandaSpigot, and that far knockbacks are easier to get on PandaSpigot.
Lowering invulnerability from 20 to 18 ticks did not change it. Players were w-tapping; the victim was
probably blockhitting.

In scope:

- Knockback applied to an airborne victim, and everything that feeds it: the victim's server-side motion,
  the player tick that integrates it, and when that tick runs.
- The tick-end emulation ViaBackwards provides for 1.8 clients, as far as it decides when Selenium ticks a player.
- Two theories from the project owner: (a) sword blocking causes a server-side slowdown that weakens airborne
  knockback; (b) hits are processed differently depending on attack, sprint or item-use packets.

Out of scope: client-side behaviour, modern clients' combat feel, anything in `ACCEPTED_PARITY_ISSUES.md`
and Selenium's `docs/UNIMPLEMENTED_FEATURES.md`.

## 2. Resources compared

| Side | Source | Runtime |
|---|---|---|
| PandaSpigot 1.8.8 | `references/pandaspigot` (patches, incl. 0014 knockback and 0103 modern tick loop) and applied sources | Public build 227 in Docker, default knockback config |
| Selenium | applied sources `selenium-server/src/minecraft/java`, `selenium-server/src/main/java/com/moonlightpowered/selenium` | Paperclip jar built from the branch, both players on `minecraft:legacy` |
| Via layer | `references/viaversion`, `references/viabackwards`, `references/viarewind` | ViaVersion `22ea5afe`, ViaBackwards `3dc2886c`, ViaRewind `d4310963` |

## 3. Tests

Code review first, then bot measurements with the harness in `scripts/combo-lift/` (two Mineflayer bots on
the 1.8 protocol; attacker attacks every tick for 45 ticks with a sprint start each tick; 30 reps per cell).

- **Sanity gate (every build):** a ground hit and a sprint hit on a settled victim.
- **Jitter cells:** attacker `still` or `chase`; victim `idle` or `forward`; victim packet timing `regular`,
  `alt` (0 and 2 packets per tick), `gauss`, `gauss3`.
- **Theory cells:** victim holding a sword, blocking, blockhitting (`regular`, `gauss`); attacker w-tapping.
- **Stall cells (Phase 4):** victim silent for 3 or 6 server ticks, then a catch-up burst.
- **Server-side logging:** temporary feature patch `patches/0002-Player-Tick-Loggers.patch` recording every
  player tick with its trigger and the victim's vertical motion before each hit.
- **Control:** a second PandaSpigot pass of the chase and stall cells, compared against the first.
- **Regression checks on each fix:** idle and silent clients (1.8 and modern bots), death and respawn, kicks
  raised inside a player tick, teleports, block breaking, riding, pre-1.21.2 modern bots.

## 4. Criteria for passing

- Sanity gate: raw velocity (0, 2886, 3200) for the ground hit and (0, 3686, 7200) for the sprint hit, in
  1/8000 units, identical to PandaSpigot.
- Per cell, against PandaSpigot: |difference in mean vertical velocity of hits #2+| <= 0.01, |difference in
  mean peak height| <= 0.05 blocks, and Mann-Whitney p > 0.01 on both.
- Revised during the audit: at 30 reps PandaSpigot fails these against itself in 6 of 8 chase cells, so a
  cell counts as a real difference only when it is outside the PandaSpigot-vs-PandaSpigot range of the same
  cells (0.0104 velocity, 0.086 blocks for the chase cells).
- Tick accounting: victim player ticks equal client ticks (plus one per teleport confirmation).
- Regression checks: stated pass/fail per check, no kicks, no "Invalid move player packet".

## 5. Steps

1. Review the knockback path, invulnerability, sprint handling, the server-side movement step and Via's
   packet translation on both sides; list what is equivalent and what differs.
2. Phase 1: add the logger, build the baseline, run the sanity gate, the jitter cells and the theory cells on
   both servers; analyse per hit and per cell.
3. Phase 2: implement the fix as a Minecraft feature patch, rerun on Selenium, run the PandaSpigot control
   pass, run the regression checks.
4. Phase 3 (asked for on review of the fix): simplify the patch on top of `0007-Legacy-Ticking-Order`, rerun
   the chase cells and the regression checks, add checks for kicks raised inside a player tick.
5. Phase 4 (triggered by a stall seen in Phase 3): patch ViaBackwards' tick-end emulation for 1.8 clients,
   compare stock and patched ViaBackwards on the chase cells, the new stall cells and the regression checks.
6. Write the report (`audit-report-combo-lift.md`), store logs in `logs/`, the temporary logger in `patches/`
   and the proposed fixes in `fixes/` (Minecraft and ViaBackwards kept apart).
