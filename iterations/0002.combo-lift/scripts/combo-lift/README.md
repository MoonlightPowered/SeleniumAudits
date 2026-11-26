# combo-lift harness

Measures how high a 1.8 victim is lifted during a sprint-hit combo on PandaSpigot (direct 1.8) and on Selenium
(1.8 client through ViaVersion + ViaBackwards + ViaRewind), with jitter injected on the victim's outgoing packets.
Results of the 2026-11 run: `logs/03.combo-lift.results.md`, per-hit data `logs/03.combo-lift.hits.csv`.

## Layout

- `servers.sh` start/stop the two servers. PandaSpigot runs in Docker (`eclipse-temurin:17-jre`, host network) on
  25565 / rcon 25575; Selenium runs on the host JDK on 25566 / rcon 25576. rcon password `clog`.
- `servers/` run dirs (not tracked). Recreate from: `jars/`, `plugin/clog-*.jar`, the Via jars and configs copied from
  the 0001 audit harness, `server.properties` from the same place (flat worlds, ground top at y = 4 on both).
- `jars/` `selenium-fix.jar` = 0010 Tick Players On Client Ticks + loggers. `pandaspigot-227.jar` (latest public build, https://downloads.hpfxd.com/v2/projects/pandaspigot/versions/1.8.8/builds/227,
  sha256 372f59e5..., = references/PandaSpigot HEAD 6bee673), `selenium-baseline.jar`, `selenium-patched.jar`
  (both built with patches/0002-Player-Tick-Loggers.patch applied, which writes `ticklog.jsonl` in the run dir).
- `lib/harness.js` Mineflayer 4.39 1.8.9 bots, rcon, the ordered outbound delay queue, client tick phase shifting.
- `run.js` scenarios (see its header). `runall.sh` the full matrix. `analyze.py` tables, Mann-Whitney U, CSV.
- `plugin/` the `clog` helper plugin (reset/heal/items over rcon), copied from the 0001 audit harness.

## Run

```sh
npm ci                                   # or copy node_modules from the 0001 harness
./servers.sh start-panda
./servers.sh start-selenium &            # wait for "Done (" in servers/selenium/console.log
node run.js pandaspigot sanity-panda sanity   # sanity gate: plain hit vy 2886/8000, h 3200; sprint 3686, 7200
node run.js selenium sanity-sel sanity
./runall.sh pandaspigot panda            # ~75 min each, both can run at the same time
./runall.sh selenium sel-baseline
./make_docs.sh                           # logs/03.combo-lift.{results.md,hits.csv}
# Phase 2: A/A control and the fixed build
./run-panda2.sh                          # second PandaSpigot pass of the 8 chase jitter cells (label panda2)
./servers.sh stop-selenium; ./servers.sh use-jar jars/selenium-fix.jar   # move the old ticklog.jsonl away first, then start again
node run.js selenium sel-fix-sanity sanity
./run-selfix.sh                          # 19 cells, label sel-fix
node regress.js regress-fix              # functional checks T1-T4 (1.8 bots + a Mineflayer 1.21.11 bot that sends tick_end)
./make_docs.sh                           # regenerates both sections; the Phase 1 section in docs/logs was produced before the
                                         # Phase 2 analysis tweaks (n/a cells, mechanism table heading), so it was kept as written then
python3 analyze.py panda=out/panda sel-baseline=out/sel-baseline sel-fix=out/sel-fix panda2=out/panda2 --md out/results-phase2.md
# Phase 3: simplified patch (jars/selenium-fix2.jar), label sel-fix2
./run-selfix2.sh                         # the 8 chase jitter cells
node regress.js regress-fix2             # T1-T4
node regress-kick.js regress-kick-fix2   # T5/T5b/T6: floating kick raised on a movement / client-tick-end / watchdog tick
python3 diag_spacing10.py panda panda2 sel-baseline sel-fix sel-fix2
./servers.sh stop-selenium; ./servers.sh stop-panda
# Phase 4: ViaBackwards tick-end patch (ViaBackwards-Selenium repository), Selenium stays on jars/selenium-fix2.jar
#   jars/via/ViaBackwards-stock-3dc2886c.jar   = the 0001 audit build used in Phases 1-3 (sha256 80dbab3f...)
#   jars/via/ViaBackwards-patched-3dc2886c.jar = 3dc2886c + ViaBackwards-Selenium patches/0001 (sha256 95da70d4...)
./servers.sh use-vb jars/via/ViaBackwards-patched-3dc2886c.jar   # then (re)start Selenium
node run.js selenium via-patched-sanity sanity
./run-via-patch.sh patched via-patched     # 8 chase jitter cells + 4 stall cells (stall3/stall6 x idle/forward)
./run-via-patch.sh panda panda-stall; ./run-via-patch.sh panda panda2-stall   # stall cells on PandaSpigot, twice (A/A floor)
node regress.js regress-via-patched movement            # T1-T4, T2 expects watchdog ticks instead of tick-end ticks
node regress-kick.js regress-kick-via-patched movement  # T5/T5b/T6, T5b expects the kick on a watchdog tick
node regress-via.js regress-via-via-patched             # T7-T10: teleports, block breaking, riding, 1.20.4 / 1.12.2 bots
./servers.sh stop-selenium; ./servers.sh use-vb jars/via/ViaBackwards-stock-3dc2886c.jar   # restart Selenium
./run-via-patch.sh stock via-stock         # 4 stall cells
node regress.js regress-via-stock timer; node regress-kick.js regress-kick-via-stock timer; node regress-via.js regress-via-via-stock
./make_docs_phase4.sh                      # appends the Phase 4 section and hit rows (refuses to run twice)
```

## Scenario

Attacker `Att` at (0.5, 4, 0.5) facing +Z, victim `Vic` at (0.5, 4, 3.0) facing -Z, survival, no armour.
Each rep: reset both (clog reset: health, food, no-damage ticks, teleport), move each bot's client tick phase by a
random 0-50 ms, settle, start the victim delay pattern, then 45 attacker client ticks of attacks (only while the
bots are < 5.0 blocks apart), then wait until the victim has been on the ground for 10 ticks.

- Attacker modes: `still` (as briefed: START_SPRINTING + swing + use_entity every tick, never moves), `chase` (same
  packets, but holds forward + sprint; needed because a sprint hit throws a still victim out of reach before its
  invulnerability ends, so `still` yields no airborne hits), `wtap` (holds forward + sprint, swing + use_entity every
  tick, STOP_SPRINTING the tick after the victim's hurt status, START_SPRINTING two ticks later).
- Victim behaviours: `idle`, `forward` (forward + sprint), `idlesword` (idle, both bots hold wooden swords),
  `block` (holds right click with the sword), `blockhit` (every 4 ticks: release, swing + attack, right click, before
  that tick's movement packet). Sword cells heal both bots to 20 after every health drop (the drop is logged first).
- Victim outbound timing (ordered delay queue on all of its packets, release = max(previous, now + d)):
  `regular` d = 0, `alt` d = 0/40 ms alternating per client tick, `gauss` |N(0, 8 ms)|, `gauss3` |N(0, 3 ms)|,
  `stall<N>` (Phase 4): every 12 client ticks the packets of N consecutive ticks are held and released together N*50 ms after
  the first of them (about N silent server ticks, then a burst of N packets).
- `regress-via.js` (Phase 4): T7 teleports near / into unloaded chunks / back, T8 survival block breaking with a swing every tick,
  T9 riding a minecart and a boat with vanilla 1.8 riding packets (look + steer_vehicle every tick; mounting uses INTERACT_AT +
  INTERACT like the vanilla client, mineflayer's mount() does not mount through Via here), T10 1.20.4 and 1.12.2 bots.

Harness fixes made during the run (all data in the results uses the fixed harness for the affected cells):
- `lib/rcon.js` serialises commands and times out after 5 s: the 1.8 RCON server silently dropped the connection when two heal
  commands were sent back to back, which hung a PandaSpigot run (all between-rep waits now have deadlines).
- Swords are handed out every rep: a wooden sword (59 uses) broke mid-cell in the first sword runs.
Diagnostics: `diag_regular.py` (hit sequences), `diag_ticks.py` (server vs client ticks), `diag_latency.py`,
`diag_mechanism.py <label>` (vy vs extra ticks at fixed spacing), `diag_ticks2.py <label>` (exact tick accounting between teleports). `make_docs.sh` regenerates the ../../logs files.

Pass criterion per cell vs PandaSpigot: |d mean vy of hits #2+| <= 0.01, |d mean max height| <= 0.05 blocks, and
Mann-Whitney p > 0.01 on both.
