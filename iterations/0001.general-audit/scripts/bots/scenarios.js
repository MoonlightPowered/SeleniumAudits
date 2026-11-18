// Scenarios V1-V19 of docs/audit-plan-combat-areas.md section 4.2.
// Every case is bracketed by `clog mark <scenario>/<case>/<rep> start|end` so compare.py can cut both servers' logs the same way.
// Coordinates: ground surface y = 4 on both servers (see servers/*/server.properties generator settings).

const A0 = [0.5, 4, 0.5];   // attacker spot, facing +Z (yaw 0)
const B0 = [0.5, 4, 3.0];   // victim spot, 2.5 blocks in front, facing the attacker (yaw 180)

// --- arena -------------------------------------------------------------------------------------------------------
export async function buildArena(h) {
  const f = (x1, y1, z1, x2, y2, z2, m) => h.cmd(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} ${m}`);
  // V1 wall behind the victim so knockback cannot push it out of reach
  await f(100, 4, 4, 104, 6, 4, 'stone');
  // water pool (V2f, V6 into water, V10 swim lane)
  await f(20, 1, -1, 23, 3, 4, 'water');
  await f(-30, 1, 20, 40, 3, 22, 'water');
  // ladder (V2g): wall at z = 6, ladder on its north face at z = 5
  await f(30, 4, 6, 32, 10, 6, 'stone');
  await h.cmd('ladder 31 4 10 5 north');
  // pearl targets (V12): wall with a 1-block gap at x = 60, fence line at x = 70, solid wall at x = 80
  await f(58, 4, 10, 62, 8, 10, 'stone');
  await f(60, 5, 10, 60, 5, 10, 'air');
  await f(68, 4, 10, 72, 4, 10, 'oak_fence');
  await f(78, 4, 10, 82, 8, 10, 'stone');
}

// --- helpers -----------------------------------------------------------------------------------------------------
async function pair(h, { aItem = 'diamond_sword', aEnch = '', bItem = null } = {}) {
  const A = await h.bot('BotA');
  const B = await h.bot('BotB');
  for (const b of [A, B]) await h.cmd(`clear ${b.username}`);
  if (aItem) await h.cmd(`item BotA 0 ${aItem} ${aEnch}`.trim());
  if (bItem) await h.cmd(`item BotB 0 ${bItem}`);
  h.slot(A, 0); h.slot(B, 0);
  await h.cmd('armor BotA none'); await h.cmd('armor BotB none');
  return { A, B };
}

async function place(h, A, B, a = A0, bpos = B0) {
  // Park the third bot so it never overlaps the victim (an overlapping player pushes it every tick).
  const C = h.bots.get('BotC');
  if (C && C !== A && C !== B) await h.reset(C, 10.5, 4, -12.5, 0, 0);
  await h.reset(A, ...a, 0, 0);
  await h.reset(B, ...bpos, 180, 0);
  await h.cmd('clearents');
  await h.ticks(A, 12); // let both settle on the ground and let i-frames from earlier cases run out
}

async function rep(h, label, fn) {
  await h.mark(`${label} start`);
  for (const b of h.bots.values()) b.trace = true;
  try { await fn(); } finally {
    for (const b of h.bots.values()) b.trace = false;
    await h.mark(`${label} end`);
  }
}

const REPS = (n, def) => (globalThis.QUICK ? Math.min(n, def ?? 3) : n);

// --- scenarios ---------------------------------------------------------------------------------------------------
export const SCENARIOS = {
  // V1 hit cadence
  async V1(h) {
    const { A, B } = await pair(h, { aItem: null });
    for (const every of [1, 9, 10, 11]) {
      for (let r = 0; r < REPS(3); r++) {
        await place(h, A, B, [102.5, 4, 0.5], [102.5, 4, 3.4]);
        await rep(h, `V1/every${every}/${r}`, async () => {
          for (let t = 0; t < 140; t++) {
            if (t % every === 0) h.attack(A, B);
            await h.ticks(A, 1);
          }
        });
        await h.cmd('set BotB health 20');
      }
    }
  },

  // V2 knockback trajectories
  async V2(h) {
    const { A, B } = await pair(h);
    const C = await h.bot('BotC');
    await h.cmd('clear BotC');
    const cases = {
      a_grounded: async () => { h.attack(A, B); },
      b_jump5: async () => { B.setControlState('jump', true); await h.ticks(B, 1); B.setControlState('jump', false); await h.ticks(B, 4); h.attack(A, B); },
      b_jump8: async () => { B.setControlState('jump', true); await h.ticks(B, 1); B.setControlState('jump', false); await h.ticks(B, 7); h.attack(A, B); },
      c_victim_sprinting: async () => {
        await h.reset(B, 0.5, 4, 6.0, 180, 0);
        B.setControlState('forward', true); B.setControlState('sprint', true);
        await h.ticks(B, 8); h.attack(A, B); await h.ticks(B, 1);
        B.setControlState('forward', false); B.setControlState('sprint', false);
      },
      d_attacker_sprinting: async () => {
        await h.reset(A, 0.5, 4, -3.0, 0, 0);
        A.setControlState('forward', true); A.setControlState('sprint', true);
        await h.ticks(A, 8); h.attack(A, B); await h.ticks(A, 1);
        A.setControlState('forward', false); A.setControlState('sprint', false);
      },
      e_knockback2: async () => { await h.cmd('item BotA 0 diamond_sword knockback:2'); await h.ticks(A, 2); h.attack(A, B); },
      f_water: async () => { await h.reset(A, 21.5, 1, 0.0, 0, 0); await h.reset(B, 21.5, 1, 2.5, 180, 0); await h.ticks(A, 5); h.attack(A, B); },
      g_ladder: async () => { await h.reset(A, 31.5, 4, 2.5, 0, 0); await h.reset(B, 31.5, 5, 5.5, 180, 0); await h.ticks(A, 3); h.attack(A, B); },
      h_pushed: async () => { await h.reset(C, B0[0] + 0.2, B0[1], B0[2] + 0.1, 180, 0); await h.ticks(A, 10); h.attack(A, B); },
    };
    for (const [name, fn] of Object.entries(cases)) {
      for (let r = 0; r < REPS(5); r++) {
        await h.cmd('item BotA 0 diamond_sword');
        await h.reset(C, 10.5, 4, 10.5, 0, 0);
        await place(h, A, B);
        await rep(h, `V2/${name}/${r}`, async () => { await fn(); await h.ticks(A, 40); });
        await h.cmd('set BotB health 20');
      }
    }
  },

  // V3 rod then sword
  async V3(h) {
    const { A, B } = await pair(h);
    await h.cmd('item BotA 1 fishing_rod');
    for (const delay of [3, 6, 9, 11]) {
      for (let r = 0; r < REPS(5); r++) {
        await place(h, A, B);
        await rep(h, `V3/after${delay}/${r}`, async () => {
          h.slot(A, 1); await h.ticks(A, 2);
          await h.look(A, 0, -5); await h.ticks(A, 2);
          h.use(A);                         // cast
          await h.ticks(A, 2);              // hook reaches the victim at 2.5 blocks in ~2 ticks
          h.slot(A, 0);
          await h.ticks(A, delay);
          h.attack(A, B);
          await h.ticks(A, 25);
        });
        await h.cmd('set BotB health 20');
      }
    }
  },

  // V4 snowball, egg, pearl hits; pearl hitting its thrower
  async V4(h) {
    const { A, B } = await pair(h, { aItem: null });
    for (const item of ['snowball', 'egg', 'ender_pearl']) {
      for (let r = 0; r < REPS(5); r++) {
        await h.cmd(`item BotA 0 ${item} 16`);
        await place(h, A, B);
        await rep(h, `V4/${item}/${r}`, async () => { await h.look(A, 0, 5); await h.ticks(A, 2); h.use(A); await h.ticks(A, 30); });
        await h.cmd('set BotB health 20'); await h.cmd('set BotA health 20');
      }
    }
    for (let r = 0; r < REPS(5); r++) {
      await h.cmd('item BotA 0 ender_pearl 16');
      await place(h, A, B);
      await rep(h, `V4/pearl_self/${r}`, async () => { await h.look(A, 0, -90); await h.ticks(A, 2); h.use(A); await h.ticks(A, 80); });
      await h.cmd('set BotA health 20');
    }
  },

  // V5 bows
  async V5(h) {
    const { A, B } = await pair(h, { aItem: 'bow' });
    await h.cmd('item BotA 8 arrow 64');
    const shoot = async (draw = 25) => { h.use(A); await h.ticks(A, draw); h.release(A); };
    // spawn + landing distributions (no victim in the way)
    const free = [['p0_stand', 0, false, 200], ['p-10_stand', -10, false, 50], ['p-45_stand', -45, false, 50],
      ['p0_sneak', 0, true, 50], ['p-10_sneak', -10, true, 50], ['p-45_sneak', -45, true, 50]];
    for (const [name, pitch, sneak, n] of free) {
      for (let r = 0; r < REPS(n); r++) {
        await h.cmd('item BotA 8 arrow 64');
        await h.reset(B, 0.5, 4, -20, 0, 0);
        await h.reset(A, 0.5, 4, 0.5, 0, pitch);
        if (sneak) { A.setControlState('sneak', true); await h.ticks(A, 3); }
        await rep(h, `V5/${name}/${r}`, async () => { await shoot(); await h.ticks(A, pitch === -45 ? 140 : 80); });
        A.setControlState('sneak', false);
        await h.cmd('clearents');
      }
    }
    // victim cases at 10 blocks
    const hit = [['plain', '', 30], ['power1', 'power:1', 30], ['power2', 'power:2', 30], ['power3', 'power:3', 30], ['power4', 'power:4', 30],
      ['power5', 'power:5', 30], ['punch1', 'punch:1', 10], ['punch2', 'punch:2', 10], ['flame', 'flame:1', 10], ['victim_sneaking', '', 20]];
    for (const [name, ench, n] of hit) {
      await h.cmd(`item BotA 0 bow ${ench}`.trim());
      for (let r = 0; r < REPS(n); r++) {
        await h.cmd('item BotA 8 arrow 64');
        await h.reset(A, 0.5, 4, 0.5, 0, -1.2);
        await h.reset(B, 0.5, 4, 10.5, 180, 0);
        if (name === 'victim_sneaking') { B.setControlState('sneak', true); await h.ticks(B, 3); }
        await rep(h, `V5/${name}/${r}`, async () => { await shoot(); await h.ticks(A, 40); });
        B.setControlState('sneak', false);
        await h.cmd('set BotB health 20'); await h.cmd('set BotB fire 0'); await h.cmd('clearents');
        await h.ticks(A, 10);
      }
    }
    // bow boosting: shoot straight up while jumping
    await h.cmd('item BotA 0 bow');
    for (let r = 0; r < REPS(10); r++) {
      await h.cmd('item BotA 8 arrow 64');
      await h.reset(B, 10.5, 4, 10.5, 0, 0);
      await h.reset(A, 0.5, 4, 0.5, 0, -90);
      await rep(h, `V5/bow_boost/${r}`, async () => {
        h.use(A); await h.ticks(A, 25);
        A.setControlState('jump', true); await h.ticks(A, 1); A.setControlState('jump', false);
        await h.ticks(A, 2); h.release(A); await h.ticks(A, 80);
      });
      await h.cmd('set BotA health 20'); await h.cmd('clearents');
    }
    // arrow into i-frames: sword hit, then an arrow 4 ticks later
    await h.cmd('item BotA 1 diamond_sword');
    for (let r = 0; r < REPS(10); r++) {
      await h.cmd('item BotA 8 arrow 64');
      await place(h, A, B);
      await rep(h, `V5/iframe_bounce/${r}`, async () => {
        h.slot(A, 0); h.use(A); await h.ticks(A, 25);
        h.slot(A, 1); h.attack(A, B); await h.ticks(A, 1);
        h.slot(A, 0); h.use(A); await h.ticks(A, 25); h.release(A); await h.ticks(A, 30);
      });
      await h.cmd('set BotB health 20'); await h.cmd('clearents');
    }
  },

  // V6 fall damage
  async V6(h) {
    const { A, B } = await pair(h, { aItem: null });
    await h.reset(A, 10.5, 4, 10.5, 0, 0);
    const fall = async (label, height, setup = async () => {}, x = 0.5, z = 3.0, floor = 4) => {
      await h.reset(B, x, floor, z, 0, 0);
      await setup();
      await rep(h, label, async () => { await h.cmd(`tp BotB ${x} ${floor + height} ${z} 0 0`); await h.ticks(B, 60); });
      await h.cmd('set BotB health 20'); await h.cmd('effect BotB clear'); await h.cmd('armor BotB none');
    };
    for (const height of [5, 10, 23]) for (let r = 0; r < REPS(3); r++) await fall(`V6/h${height}/${r}`, height);
    for (let r = 0; r < REPS(3); r++) await fall(`V6/jumpboost2_h10/${r}`, 10, () => h.cmd('effect BotB jump_boost 1 600'));
    for (let r = 0; r < REPS(50); r++) await fall(`V6/featherfalling4_h23/${r}`, 23, () => h.cmd('armor BotB diamond boots:feather_falling:4'));
    for (let r = 0; r < REPS(3); r++) await fall(`V6/water_h23/${r}`, 23, async () => {}, 21.5, 1.5, 4);
    // ender pearl thrown at the ground: 5 damage, fall distance reset
    await h.cmd('item BotB 0 ender_pearl 16');
    for (let r = 0; r < REPS(5); r++) {
      await h.reset(B, 0.5, 4, 3.0, 0, 90);
      await rep(h, `V6/pearl/${r}`, async () => { h.use(B); await h.ticks(B, 30); });
      await h.cmd('set BotB health 20');
    }
  },

  // V7 sword blocking
  async V7(h) {
    const { A, B } = await pair(h, { bItem: 'diamond_sword' });
    const block = async () => { h.use(B); await h.ticks(B, 2); };
    const unblock = () => h.release(B);
    const cases = {
      plain: async () => { await block(); h.attack(A, B); },
      crit: async () => { await block(); A.setControlState('jump', true); await h.ticks(A, 1); A.setControlState('jump', false); await h.ticks(A, 6); h.attack(A, B); },
      strength1: async () => { await h.cmd('effect BotA strength 0 400'); await block(); h.attack(A, B); },
      iframes_partial: async () => { await h.cmd('item BotA 1 wooden_sword'); h.slot(A, 1); await h.ticks(A, 2); h.attack(A, B); await block(); h.slot(A, 0); await h.ticks(A, 3); h.attack(A, B); },
      fall10: async () => { await block(); await h.cmd(`tp BotB ${B0[0]} 14 ${B0[2]} 180 0`); },
      poison: async () => { await block(); await h.cmd('effect BotB poison 0 120'); },
      fire: async () => { await block(); await h.cmd('set BotB fire 100'); },
      unblocked_reference: async () => { h.attack(A, B); },
    };
    for (const [name, fn] of Object.entries(cases)) {
      for (let r = 0; r < REPS(3); r++) {
        await place(h, A, B);
        await rep(h, `V7/${name}/${r}`, async () => { await fn(); await h.ticks(A, name === 'poison' || name === 'fire' ? 120 : 40); unblock(); });
        await h.cmd('set BotB health 20'); await h.cmd('effect BotA clear'); await h.cmd('effect BotB clear'); await h.cmd('set BotB fire 0');
        h.slot(A, 0);
      }
    }
  },

  // V8 damage matrix
  async V8(h) {
    const { A, B } = await pair(h, { aItem: null });
    const weapons = ['fist'];
    for (const m of ['wooden', 'stone', 'iron', 'golden', 'diamond']) for (const t of ['sword', 'axe', 'pickaxe', 'shovel']) weapons.push(`${m}_${t}`);
    const victims = {
      none: ['armor BotB none'], leather: ['armor BotB leather'], iron: ['armor BotB iron'], diamond: ['armor BotB diamond'],
      resistance1: ['armor BotB none', 'effect BotB resistance 0 2000'], absorption: ['armor BotB none', 'effect BotB absorption 0 2000'],
    };
    const hitOnce = async (label) => {
      await place(h, A, B);
      await rep(h, label, async () => { h.attack(A, B); await h.ticks(A, 12); });
      await h.cmd('set BotB health 20');
    };
    for (const [vname, setup] of Object.entries(victims)) {
      for (const c of setup) await h.cmd(c);
      for (const w of weapons) {
        if (w === 'fist') await h.cmd('clear BotA'); else await h.cmd(`item BotA 0 ${w}`);
        await hitOnce(`V8/${vname}/${w}/0`);
        if (vname === 'absorption') await h.cmd('effect BotB absorption 0 2000');
      }
      await h.cmd('effect BotB clear');
    }
    // Prot IV distribution (random EPF)
    await h.cmd('armor BotB diamond protection:4'); await h.cmd('item BotA 0 diamond_sword');
    for (let r = 0; r < REPS(200); r++) await hitOnce(`V8/prot4/diamond_sword/${r}`);
    await h.cmd('armor BotB none');
    for (let s = 1; s <= 5; s++) { await h.cmd(`item BotA 0 diamond_sword sharpness:${s}`); await hitOnce(`V8/sharpness${s}/diamond_sword/0`); }
    await h.cmd('item BotA 0 diamond_sword');
    for (const [name, eff] of [['strength1', 'strength 0'], ['strength2', 'strength 1'], ['weakness1', 'weakness 0']]) {
      await h.cmd(`effect BotA ${eff} 2000`); await hitOnce(`V8/${name}/diamond_sword/0`);
      await h.cmd(`effect BotA ${eff} 2000`); await h.cmd('clear BotA'); await hitOnce(`V8/${name}/fist/0`); await h.cmd('item BotA 0 diamond_sword');
      await h.cmd('effect BotA clear');
    }
    // critical hits (falling attacker), with and without sprint
    for (const sprint of [false, true]) {
      for (let r = 0; r < REPS(3); r++) {
        await place(h, A, B, [0.5, 4, -1.0]);
        await rep(h, `V8/crit${sprint ? '_sprint' : ''}/diamond_sword/${r}`, async () => {
          if (sprint) { A.setControlState('forward', true); A.setControlState('sprint', true); await h.ticks(A, 2); }
          A.setControlState('jump', true); await h.ticks(A, 1); A.setControlState('jump', false);
          await h.ticks(A, 6); h.attack(A, B);
          A.setControlState('forward', false); A.setControlState('sprint', false);
          await h.ticks(A, 15);
        });
        await h.cmd('set BotB health 20');
      }
    }
    // attribute swapping: sword in slot 0, empty slot 1; switch to slot 1 and attack in the same client tick
    for (let r = 0; r < REPS(3); r++) {
      await place(h, A, B);
      await rep(h, `V8/slot_swap/sword_to_fist/${r}`, async () => { h.slot(A, 1); h.attack(A, B); await h.ticks(A, 12); h.slot(A, 0); });
      await h.cmd('set BotB health 20');
    }
  },

  // V9 potions
  async V9(h) {
    const { A, B } = await pair(h, { aItem: null });
    const splash = async (label, type, level, dist, preHp = 20) => {
      await h.cmd(`potion BotA 0 splash ${type} ${level}`);
      await h.reset(A, 0.5, 4, 0.5, 0, 90);
      await h.reset(B, 0.5, 4, 0.5 + dist, 180, 0);
      await h.cmd(`set BotB health ${preHp}`); await h.cmd(`set BotA health ${preHp}`);
      await h.ticks(A, 12);
      await rep(h, label, async () => { h.use(A); await h.ticks(A, 30); });
      await h.cmd('effect BotA clear'); await h.cmd('effect BotB clear');
      await h.cmd('set BotB health 20'); await h.cmd('set BotA health 20');
    };
    for (const [type, level, preHp] of [['strength', 2, 20], ['instant_damage', 1, 20], ['instant_damage', 2, 20], ['instant_health', 1, 4], ['instant_health', 2, 4], ['poison', 1, 20]]) {
      for (const dist of [0.6, 1, 2, 3, 3.9]) {
        for (let r = 0; r < REPS(3); r++) await splash(`V9/splash_${type}${level}/d${dist}/${r}`, type, level, dist, preHp);
      }
    }
    // drinkable durations
    for (const [type, level, long] of [['strength', 1, ''], ['strength', 2, ''], ['strength', 1, 'long'], ['regeneration', 1, ''], ['speed', 2, '']]) {
      await h.cmd(`potion BotB 0 drink ${type} ${level} ${long}`.trim()); h.slot(B, 0);
      await place(h, A, B);
      await rep(h, `V9/drink_${type}${level}${long}/0`, async () => { h.use(B); await h.ticks(B, 45); });
      await h.cmd('effect BotB clear');
    }
    // Strength II over Strength I, then expiry (hidden effects)
    await place(h, A, B);
    await rep(h, 'V9/strength_stack/0', async () => {
      await h.cmd('effect BotB strength 0 400'); await h.ticks(B, 10);
      await h.cmd('effect BotB strength 1 60'); await h.ticks(B, 100);
    });
    await h.cmd('effect BotB clear');
    // timelines
    for (const [eff, amp, hp] of [['regeneration', 0, 10], ['regeneration', 1, 10], ['poison', 0, 20], ['poison', 1, 20], ['wither', 0, 20], ['wither', 1, 20], ['hunger', 0, 20]]) {
      await place(h, A, B);
      await h.naturalRegen(false);
      await h.cmd(`set BotB health ${hp}`);
      await rep(h, `V9/timeline_${eff}${amp}/0`, async () => { await h.cmd(`effect BotB ${eff} ${amp} 200`); await h.ticks(B, 210); });
      await h.naturalRegen(true);
      await h.cmd('effect BotB clear'); await h.cmd('set BotB health 20'); await h.cmd('set BotB food 20'); await h.cmd('set BotB sat 5'); await h.cmd('set BotB exh 0');
    }
  },

  // V10 hunger
  async V10(h) {
    const { A, B } = await pair(h, { aItem: 'diamond_sword' });
    const C = await h.bot('BotC');
    const fresh = async () => { await h.cmd('set BotB food 20'); await h.cmd('set BotB sat 5'); await h.cmd('set BotB exh 0'); };
    await place(h, A, B);
    // sprint 100 blocks along +Z from z = -40
    await h.reset(B, 120.5, 4, -40.5, 0, 0); await fresh();
    await rep(h, 'V10/sprint100/0', async () => {
      B.setControlState('forward', true); B.setControlState('sprint', true);
      const t0 = B.ct;
      while (B.entity.position.z < 59.5 && B.ct - t0 < 600) await h.ticks(B, 1);
      B.setControlState('forward', false); B.setControlState('sprint', false); await h.ticks(B, 5);
    });
    for (const [name, sprint] of [['jumps50', false], ['sprintjumps50', true]]) {
      await h.reset(B, 120.5, 4, -40.5, 0, 0); await fresh();
      await rep(h, `V10/${name}/0`, async () => {
        for (let i = 0; i < 50; i++) {
          if (sprint) { B.setControlState('forward', true); B.setControlState('sprint', true); }
          B.setControlState('jump', true); await h.ticks(B, 1); B.setControlState('jump', false);
          await h.ticks(B, 12);
          if (sprint && B.entity.position.z > 55) { B.setControlState('forward', false); await h.reset(B, 120.5, 4, -40.5, 0, 0); }
        }
        B.setControlState('forward', false); B.setControlState('sprint', false); await h.ticks(B, 5);
      });
    }
    // 20 attacks dealt by B on C, 20 hits taken by B from A
    await h.cmd('item BotB 0 diamond_sword');
    await h.reset(C, 0.5, 4, 5.5, 180, 0); await h.reset(B, 0.5, 4, 3.0, 0, 0); await fresh();
    await rep(h, 'V10/attacks20/0', async () => {
      for (let i = 0; i < 20; i++) { h.attack(B, C); await h.ticks(B, 11); await h.cmd('set BotC health 20'); await h.reset(C, 0.5, 4, 5.5, 180, 0); }
    });
    await place(h, A, B); await fresh();
    await rep(h, 'V10/hits20/0', async () => {
      for (let i = 0; i < 20; i++) { h.attack(A, B); await h.ticks(A, 11); await h.cmd('set BotB health 20'); await h.reset(B, ...B0, 180, 0); }
    });
    await h.cmd('clear BotB');
    // swim 50 blocks in the lane at z = 21
    await h.reset(B, -29.5, 2, 21.5, -90, 0); await fresh();
    await rep(h, 'V10/swim50/0', async () => {
      B.setControlState('forward', true); B.setControlState('jump', true);
      const t0 = B.ct;
      while (B.entity.position.x < 20.5 && B.ct - t0 < 1200) await h.ticks(B, 1);
      B.setControlState('forward', false); B.setControlState('jump', false); await h.ticks(B, 5);
    });
    // regeneration from 10 hp at food 20
    await place(h, A, B); await fresh(); await h.cmd('set BotB sat 5'); await h.cmd('set BotB health 10');
    await rep(h, 'V10/regen_from10/0', async () => { await h.ticks(B, 900); });
  },

  // V11 respawn protection
  async V11(h) {
    const { A, B } = await pair(h);
    for (let r = 0; r < REPS(3); r++) {
      await place(h, A, B);
      await rep(h, `V11/respawn_hits/${r}`, async () => {
        await h.cmd('set BotB health 0');
        await h.ticks(A, 10);
        await h.reset(B, ...B0, 180, 0);
        for (let t = 0; t < 100; t++) { h.tryAttack(A, B); await h.ticks(A, 1); }
      });
      await h.cmd('set BotB health 20');
    }
    const voidY = h.cfg.legacy ? -8 : -72;
    for (let r = 0; r < REPS(3); r++) {
      await place(h, A, B);
      await rep(h, `V11/respawn_void/${r}`, async () => {
        await h.cmd('set BotB health 0'); await h.ticks(A, 10);
        await h.cmd(`tp BotB 0.5 ${voidY} 3.0 0 0`); await h.ticks(B, 40);
      });
      await h.cmd('set BotB health 20');
    }
  },

  // V12 ender pearls
  async V12(h) {
    const { A, B } = await pair(h, { aItem: 'ender_pearl', aEnch: '16' });
    await h.reset(B, -20.5, 4, -20.5, 0, 0);
    const pearl = async (label, x, z, yaw, pitch, pre = async () => {}, wait = 80) => {
      await h.cmd('item BotA 0 ender_pearl 16');
      await h.reset(A, x, 4, z, yaw, pitch);
      await pre();
      await rep(h, label, async () => { h.use(A); await h.ticks(A, wait); });
      A.setControlState('forward', false); A.setControlState('sprint', false);
      await h.cmd('set BotA health 20'); await h.cmd('clearents');
    };
    for (const [pitch, n] of [[0, 50], [-20, 200], [-45, 50]]) for (let r = 0; r < REPS(n); r++) await pearl(`V12/pitch${pitch}/${r}`, 0.5, -30.5, 0, pitch, undefined, pitch === -45 ? 120 : 80);
    for (let r = 0; r < REPS(10); r++) await pearl(`V12/gap/${r}`, 60.5, 5.5, 0, -2);
    for (let r = 0; r < REPS(10); r++) await pearl(`V12/fence/${r}`, 70.5, 5.5, 0, 10);
    for (let r = 0; r < REPS(10); r++) await pearl(`V12/wall/${r}`, 80.5, 5.5, 0, 0);
    for (let r = 0; r < REPS(10); r++) {
      await pearl(`V12/sprinting/${r}`, 0.5, -30.5, 0, -20, async () => { A.setControlState('forward', true); A.setControlState('sprint', true); await h.ticks(A, 10); });
    }
    // riding: pearl thrown from a minecart
    for (let r = 0; r < REPS(5); r++) {
      await h.cmd('item BotA 0 ender_pearl 16');
      await h.reset(A, 0.5, 4, -30.5, 0, -20);
      const id = Number((await h.cmd('spawn minecart 0.5 4 -30.5')).replace(/\D/g, ''));
      await h.ticks(A, 5);
      const cart = A.entities[id];
      if (cart) A.mount(cart);
      h.botLog.write(JSON.stringify({ ev: 'mounted', label: `V12/riding/${r}`, cart: !!cart, vehicle: !!A.vehicle }) + '\n');
      await h.ticks(A, 10);
      await rep(h, `V12/riding/${r}`, async () => { h.use(A); await h.ticks(A, 80); });
      try { if (A.vehicle) A.dismount(); } catch (e) { /* not mounted */ } await h.cmd('clearents');
    }
  },

  // V12d pearl: disconnect before landing (split from V12; the quitting bot must be re-bound)
  async V12d(h) {
    await pair(h, { aItem: 'ender_pearl', aEnch: '16' });
    for (let r = 0; r < REPS(3); r++) {
      const A = await h.bot('BotA');
      if (A.health <= 0) { A.respawn(); await h.ticks(A, 20); }
      await h.cmd('set BotA health 20');
      await h.cmd('item BotA 0 ender_pearl 16');
      await h.reset(A, 0.5, 4, -30.5, 0, -45);
      await rep(h, `V12d/disconnect/${r}`, async () => {
        h.use(A); await h.ticks(A, 3);
        A.quit(); h.bots.delete('BotA');
        await new Promise((r2) => setTimeout(r2, 4000));
      });
      const A2 = await h.bot('BotA');
      if (A2.health <= 0) { A2.respawn(); await h.ticks(A2, 20); }
      await h.cmd('state BotA').catch(() => {});
    }
  },

  // V13 pushing
  async V13(h) {
    const { A, B } = await pair(h);
    const C = await h.bot('BotC');
    for (let r = 0; r < REPS(5); r++) {
      await place(h, A, B);
      await h.reset(C, B0[0] + 0.3, B0[1], B0[2] + 0.05, 180, 0);
      await rep(h, `V13/overlap/${r}`, async () => { await h.ticks(A, 40); h.attack(A, B); await h.ticks(A, 40); });
      await h.cmd('set BotB health 20');
      await h.reset(C, 10.5, 4, 10.5, 0, 0);
    }
  },

  // V14 fire and lava
  async V14(h) {
    const { A, B } = await pair(h, { aItem: 'diamond_sword', aEnch: 'fire_aspect:2' });
    const reset = async () => { await h.cmd('set BotB health 20'); await h.cmd('set BotB fire 0'); await h.raw(h.cfg.legacy ? 'weather clear 1000000' : 'weather clear'); };
    for (let r = 0; r < REPS(3); r++) {
      await place(h, A, B);
      await rep(h, `V14/fire3s/${r}`, async () => {
        await h.cmd(`fill 0 4 3 0 4 3 fire`); await h.ticks(B, 60);
        await h.cmd('fill 0 4 3 0 4 3 air'); await h.cmd('tp BotB 5.5 4 3.0 180 0'); await h.ticks(B, 200); // tp, not reset: reset clears fire
      });
      await reset();
      await place(h, A, B);
      await rep(h, `V14/lava1s/${r}`, async () => {
        await h.cmd('fill 0 3 3 0 3 3 lava'); await h.ticks(B, 20);
        await h.cmd('tp BotB 5.5 4 3.0 180 0'); await h.cmd('fill 0 3 3 0 3 3 grass_block'); await h.ticks(B, 200);
      });
      await reset();
      await place(h, A, B);
      await rep(h, `V14/rain_burning/${r}`, async () => { await h.raw('weather rain'); await h.cmd('set BotB fire 160'); await h.ticks(B, 200); });
      await reset();
      await place(h, A, B);
      await rep(h, `V14/fire_aspect2/${r}`, async () => { h.attack(A, B); await h.ticks(B, 200); });
      await reset();
    }
  },

  // V16 tracker lag (BotA observes BotB)
  async V16(h) {
    const { A, B } = await pair(h);
    const watch = () => {
      const e = h.entityOf(A, B);
      if (e) h.botLog.write(JSON.stringify({ ev: 'seen', bot: 'BotA', of: 'BotB', label: h.label, ct: A.ct, pos: [e.position.x, e.position.y, e.position.z] }) + '\n');
    };
    for (let r = 0; r < REPS(5); r++) {
      await place(h, A, B, [0.5, 4, 0.5], [0.5, 4, 3.5]);
      A.on('physicsTick', watch);
      await rep(h, `V16/strafe_hit/${r}`, async () => {
        B.setControlState('left', true); await h.ticks(B, 10);
        h.attack(A, B); await h.ticks(B, 10);
        B.setControlState('left', false); B.setControlState('right', true); await h.ticks(B, 20);
        B.setControlState('right', false); await h.ticks(B, 10);
      });
      A.removeListener('physicsTick', watch);
      await h.cmd('set BotB health 20');
    }
  },

  // V17 block-hitting and interaction mix, BotC observes arm swings
  async V17(h) {
    const { A, B } = await pair(h);
    const C = await h.bot('BotC');
    await h.cmd('item BotA 1 fishing_rod'); await h.cmd('item BotA 2 bow'); await h.cmd('item BotA 8 arrow 64');
    let swings = 0;
    C._client.on('animation', (p) => { const e = h.entityOf(C, A); if (e && p.entityId === e.id && p.animation === 0) { swings++; h.botLog.write(JSON.stringify({ ev: 'swing_seen', bot: 'BotC', of: 'BotA', label: h.label, ct: C.ct }) + '\n'); } });
    const cases = {
      air: async () => { await h.look(A, 90, 0); for (let i = 0; i < 40; i++) { if (i % 2) A.swingArm(); else h.use(A); await h.ticks(A, 1); } h.release(A); },
      victim: async () => { for (let i = 0; i < 40; i++) { if (i % 2) h.attack(A, B); else { h.interact(A, B); h.use(A); } await h.ticks(A, 1); } h.release(A); },
      rod: async () => { h.slot(A, 1); await h.ticks(A, 2); for (let i = 0; i < 40; i++) { if (i % 2) h.attack(A, B); else h.use(A); await h.ticks(A, 1); } h.slot(A, 0); },
      bow: async () => { h.slot(A, 2); await h.ticks(A, 2); for (let i = 0; i < 40; i++) { if (i % 2) h.attack(A, B); else h.use(A); await h.ticks(A, 1); } h.release(A); h.slot(A, 0); },
      drop_while_blocking: async () => { h.use(A); await h.ticks(A, 5); A._client.write('block_dig', { status: 4, location: { x: 0, y: 0, z: 0 }, face: 0 }); await h.ticks(A, 10); h.attack(A, B); await h.ticks(A, 5); },
      slot_while_blocking: async () => { h.use(A); await h.ticks(A, 5); h.slot(A, 1); await h.ticks(A, 10); h.attack(A, B); await h.ticks(A, 5); h.slot(A, 0); },
    };
    for (const [name, fn] of Object.entries(cases)) {
      for (let r = 0; r < REPS(3); r++) {
        await h.cmd('item BotA 0 diamond_sword');
        await place(h, A, B);
        await h.reset(C, 4.5, 4, 1.5, 90, 0);
        swings = 0;
        await rep(h, `V17/${name}/${r}`, async () => { await fn(); await h.ticks(A, 20); });
        h.botLog.write(JSON.stringify({ ev: 'swing_count', label: `V17/${name}/${r}`, swings }) + '\n');
        await h.cmd('set BotB health 20'); await h.cmd('clearents');
      }
    }
  },

  // V18 mobs
  async V18(h) {
    const { A, B } = await pair(h, { aItem: null });
    await h.naturalRegen(false);
    for (let r = 0; r < REPS(5); r++) {
      await place(h, A, B); await h.reset(A, 10.5, 4, 10.5, 0, 0);
      await rep(h, `V18/zombie_kb1/${r}`, async () => { await h.cmd(`spawn zombie ${B0[0]} 4 ${B0[2] + 1.5} iron_sword knockback:1`); await h.ticks(B, 60); });
      await h.cmd('clearents'); await h.cmd('set BotB health 20');
    }
    for (let r = 0; r < REPS(5); r++) {
      await place(h, A, B); await h.reset(A, 10.5, 4, 10.5, 0, 0);
      await rep(h, `V18/skeleton10/${r}`, async () => { await h.cmd(`spawn skeleton ${B0[0]} 4 ${B0[2] + 10} bow`); await h.ticks(B, 100); });
      await h.cmd('clearents'); await h.cmd('set BotB health 20');
    }
    for (let r = 0; r < REPS(5); r++) {
      await place(h, A, B); await h.reset(A, 10.5, 4, 10.5, 0, 0);
      await rep(h, `V18/explosion2/${r}`, async () => { await h.cmd(`explode ${B0[0]} 4 ${B0[2] + 2} 3`); await h.ticks(B, 40); });
      await h.cmd('set BotB health 20');
      await h.cmd(`fill -3 3 0 4 3 8 grass_block`); await h.cmd('fill -3 4 0 4 6 8 air');
    }
    await h.naturalRegen(true);
  },

  // V19 snap-back regression: victim walking while hit by non-melee velocity sources
  async V19(h) {
    const { A, B } = await pair(h, { aItem: 'bow' });
    await h.cmd('item BotA 1 fishing_rod'); await h.cmd('item BotA 8 arrow 64');
    const walk = async (fn) => { B.setControlState('left', true); await h.ticks(B, 5); await fn(); await h.ticks(B, 30); B.setControlState('left', false); await h.ticks(B, 10); };
    const cases = {
      arrow: async () => { await h.reset(B, 0.5, 4, 10.5, 180, 0); await h.look(A, 0, -1.2); h.use(A); await h.ticks(A, 25); await walk(async () => { h.release(A); }); },
      rod: async () => { h.slot(A, 1); await h.ticks(A, 2); await h.look(A, 0, -5); await walk(async () => { h.use(A); await h.ticks(A, 4); h.use(A); }); h.slot(A, 0); },
      zombie: async () => { await walk(async () => { await h.cmd(`spawn zombie ${B0[0]} 4 ${B0[2] + 1.5}`); await h.ticks(B, 20); }); },
      explosion: async () => { await walk(async () => { await h.cmd(`explode ${B0[0] + 1} 4 ${B0[2] + 2} 2`); }); },
    };
    for (const [name, fn] of Object.entries(cases)) {
      for (let r = 0; r < REPS(5); r++) {
        await place(h, A, B);
        await rep(h, `V19/${name}/${r}`, fn);
        await h.cmd('clearents'); await h.cmd('set BotB health 20');
        await h.cmd(`fill -3 3 0 4 3 8 grass_block`); await h.cmd('fill -3 4 0 4 6 8 air');
      }
    }
  },
  // V20 (added during step 9): inter-player packet order. 1.8 drains every connection's packet queue at tick start in
  // join order (BotA joined first), Paper runs packets as they arrive. Hit an airborne victim with both role assignments.
  async V20(h) {
    const { A, B } = await pair(h);
    await h.cmd('item BotB 0 diamond_sword');
    const roles = { attacker_first: [A, B, 'BotB'], victim_first: [B, A, 'BotA'] };
    for (const [rname, [att, vic, vname]] of Object.entries(roles)) {
      for (const [cname, fn] of Object.entries({
        jump8: async () => { vic.setControlState('jump', true); await h.ticks(vic, 1); vic.setControlState('jump', false); await h.ticks(vic, 7); h.attack(att, vic); },
        combo10: async () => { h.attack(att, vic); await h.ticks(att, 10); h.attack(att, vic); },
      })) {
        for (let r = 0; r < REPS(10, 3); r++) {
          await place(h, att, vic);
          await rep(h, `V20/${rname}_${cname}/${r}`, async () => { await fn(); await h.ticks(att, 30); });
          await h.cmd(`set ${vname} health 20`);
        }
      }
    }
  },
};
