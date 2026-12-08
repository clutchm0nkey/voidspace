'use strict';
// Encounter scripts (VS-003 Part 3): the nine category scripts as pure data, plus the four
// fight choices. The engine in anomalies.js runs any script, so new content is data only.
// Scene: { text, mods?: { flag: { difficulty, damageMult } }, choices }.
// Choice: { label, check: { skill, difficulty } | null, once?, onSuccess, onFail }.
// Result: log, damage (units), flag, goto, fight (enemy name), loot ('all'|'half', with
// extraData: +fraction of data), end ('resolved'|'left'), chance: { p, then }, ifTrap: { yes, no },
// freeAttack (combat escape failure), drive (50% Shift Drive damage on failure).

// The nine scripts. Each is the scene S1 plus whatever follows, and the result of winning a
// fight that the script can start (winResult). Difficulty and steps follow the design brief.
const SCRIPTS = {
  // 1. Derelict: power the reactor down first, or cut in live and face +20 checks and doubled
  // failure damage in the module bay.
  derelict: {
    winResult: { log: 'The drones go dark.', loot: 'all' },
    scenes: {
      S1: { text: 'Docked with {name}. Its auxiliary reactor is still live and venting plasma.', choices: [
        { label: 'Scan the structure', check: { skill: 'Sensors', difficulty: 40 }, once: true,
          onSuccess: { log: 'Scan complete. The reactor is running hot; the mag locks look standard.', flag: 'scanned' },
          onFail: { log: 'Too much interference. Nothing learned.' } },
        { label: 'Power down the auxiliary reactor', check: { skill: 'Engineering', difficulty: 50 },
          onSuccess: { log: 'You powered down the auxiliary reactor. The hulk goes dark.', goto: 'S2' },
          onFail: { log: 'A plasma surge rakes the hull!', damage: 1 } },
        { label: 'Cut straight into the module bay', check: null,
          onSuccess: { log: 'You torch straight into the live bay. Alarms scream.', goto: 'S2', flag: 'live' },
          onFail: null },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
      S2: { text: 'The module bay is sealed by magnetic locks. Through the viewport you can see two intact module racks.',
        mods: { live: { difficulty: 20, damageMult: 2 } }, choices: [
        { label: 'Disengage the mag locks', check: { skill: 'Engineering', difficulty: 45 },
          onSuccess: { log: 'The locks release one by one.', loot: 'all' },
          onFail: { log: 'An alarm triggers. Security drones wake up!', fight: 'Security drones' } },
        { label: 'Force the bay doors', check: { skill: 'Combat', difficulty: 55 },
          onSuccess: { log: 'The doors tear open. One module is damaged in the breach.', loot: 'half' },
          onFail: { log: 'The doors hold - and the breach alarm sounds.', damage: 1, fight: 'Security drones' } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
    },
  },
  // 2. Wreckage: match the spin, scan, then salvage. Grabbing and running can draw scavengers.
  wreckage: {
    winResult: { log: 'The skiff is yours to keep away. The loot was already taken.', end: 'resolved' },
    scenes: {
      S1: { text: '{name} tumbles slowly in a cloud of debris.', choices: [
        { label: 'Match its spin', check: { skill: 'Piloting', difficulty: 45 },
          onSuccess: { log: 'Spin matched. You settle alongside.', goto: 'S2' },
          onFail: { log: 'A shard of debris clips your hull!', damage: 1 } },
        { label: 'Scan for intact compartments', check: { skill: 'Sensors', difficulty: 35 }, once: true,
          onSuccess: { log: 'Scan complete. The cargo hold and module racks read intact.', flag: 'scanned' },
          onFail: { log: 'Too much interference. Nothing learned.' } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
      S2: { text: 'Alongside. Cargo hold and module racks look intact.', choices: [
        { label: 'Salvage carefully', check: { skill: 'Engineering', difficulty: 40 },
          onSuccess: { log: 'Careful work. Everything intact comes aboard.', loot: 'all' },
          onFail: { log: 'A strut gives way; you can only grab half before pulling away.', loot: 'half' } },
        { label: 'Grab what you can and go', check: null,
          onSuccess: { log: 'You scoop what you can in one pass.', loot: 'all',
            chance: { p: 0.3, then: { log: 'A scavenger skiff decloaks!', fight: 'Scavenger skiff' } } },
          onFail: null },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
    },
  },
  // 3. Combat: hostile ships. Bluff, fight, or run - both failures end in a fight.
  combat: {
    winResult: { log: 'The last raider breaks off.', loot: 'all' },
    scenes: {
      S1: { text: '{name}: hostile ships on intercept course!', choices: [
        { label: 'Bluff that a patrol is near', check: { skill: 'Sensors', difficulty: 60 }, once: true,
          onSuccess: { log: 'The pirates scatter.', end: 'left' },
          onFail: { log: 'They see through the bluff. Ships swing to attack!', fight: 'Pirate raiders' } },
        { label: 'Fight', check: null, onSuccess: { fight: 'Pirate raiders' }, onFail: null },
        { label: 'Escape', check: { skill: 'Piloting', difficulty: 55 },
          onSuccess: { log: 'You burn away before their guns settle.', end: 'left' },
          onFail: { log: 'You cannot shake them - they get a free shot!', fight: 'Pirate raiders', freeAttack: true } },
      ] },
    },
  },
  // 4. Distress: scan to learn if it is a trap, then approach - or leave them to their fate.
  distress: {
    winResult: { log: 'You take the pirates\' spoils and run.', loot: 'half' },
    scenes: {
      S1: { text: 'A weak voice on the beacon: {name} needs help.', choices: [
        { label: 'Scan the source first', check: { skill: 'Sensors', difficulty: 40 }, once: true,
          onSuccess: { log: 'Scan complete.', ifTrap: { yes: { log: 'The signal is a recording: a trap.' }, no: { log: 'The signal is genuine.' } } },
          onFail: { log: 'Too much interference.' } },
        { label: 'Answer and approach', check: null,
          onSuccess: { ifTrap: { yes: { log: 'Guns flare from behind the beacon!', fight: 'Pirate ambushers' }, no: { goto: 'S2' } } },
          onFail: null },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
      S2: { text: 'A stranded courier, life support failing.', choices: [
        { label: 'Transfer power and patch them up', check: { skill: 'Engineering', difficulty: 35 },
          onSuccess: { log: 'The courier patch you well for their rescue.', loot: 'all' },
          onFail: { log: 'The transfer strains your reactor.', damage: 0.5, loot: 'half' } },
        { label: 'Leave them', check: null, onSuccess: { log: 'You leave them to their fate.', end: 'resolved' }, onFail: null },
      ] },
    },
  },
  // 5. Alien: study, contact, and a guardian that may not let the artifact go quietly.
  alien: {
    winResult: { log: 'The construct collapses into dust.', loot: 'all' },
    scenes: {
      S1: { text: '{name} hums on frequencies your computer cannot name.', choices: [
        { label: 'Study it from a distance', check: { skill: 'Sensors', difficulty: 50 }, once: true,
          onSuccess: { log: 'Study complete. You learn its rhythms.', flag: 'scanned' },
          onFail: { log: 'The signal slips away before you can read it.' } },
        { label: 'Approach and attempt contact', check: { skill: 'Sensors', difficulty: 60 },
          onSuccess: { log: 'Something answers.', goto: 'S2' },
          onFail: { log: 'An energy discharge rakes the hull!', damage: 1.5 } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
      S2: { text: 'A chamber opens. Something waits inside.', choices: [
        { label: 'Take the artifact', check: { skill: 'Engineering', difficulty: 55 },
          onSuccess: { log: 'The artifact comes free. The chamber dims.', loot: 'all' },
          onFail: { log: 'The guardian wakes!', fight: 'Guardian construct' } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
    },
  },
  // 6. Scientific: readings from the edge, or into the heart for 50% more data.
  scientific: {
    scenes: {
      S1: { text: 'Your instruments spike near {name}.', choices: [
        { label: 'Take readings from the edge', check: { skill: 'Sensors', difficulty: 35 },
          onSuccess: { log: 'Full readings logged from a safe distance.', loot: 'all' },
          onFail: { log: 'A flare of radiation washes over you!', damage: 0.5 } },
        { label: 'Fly into its heart', check: { skill: 'Piloting', difficulty: 55 },
          onSuccess: { log: 'You skim the core. Dense data pours in.', loot: 'all', extraData: 0.5 },
          onFail: { log: 'The shear throws you back, hull scorching!', damage: 1.5 } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
    },
  },
  // 7. Resource: survey the fracture lines first, then cut out the deposit.
  resource: {
    scenes: {
      S1: { text: '{name}: dense, unstable rock.', choices: [
        { label: 'Survey the fracture lines', check: { skill: 'Sensors', difficulty: 35 }, once: true,
          onSuccess: { log: 'Survey complete. You know where it will give.', flag: 'scanned' },
          onFail: { log: 'Too much interference. Nothing learned.' } },
        { label: 'Cut out the deposit', check: { skill: 'Engineering', difficulty: 45 },
          onSuccess: { log: 'The deposit comes free in one clean cut.', loot: 'all' },
          onFail: { log: 'A rock slide buries half the vein!', damage: 1, loot: 'half' } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
    },
  },
  // 8. Environmental: hold behind shields and sample, or dive in and out fast.
  environmental: {
    scenes: {
      S1: { text: '{name}: readings climbing fast.', choices: [
        { label: 'Hold behind shields and sample', check: { skill: 'Combat', difficulty: 40 },
          onSuccess: { log: 'The storm parts long enough to sample.', loot: 'all' },
          onFail: { log: 'A surge punches through the shielding!', damage: 1.5,
            chance: { p: 0.5, then: { log: 'The surge fries your Shift Drive!', drive: true } } } },
        { label: 'Dive in and out', check: { skill: 'Piloting', difficulty: 50 },
          onSuccess: { log: 'In and out before the shear builds. Samples aboard.', loot: 'all' },
          onFail: { log: 'The shear catches you on the way out!', damage: 1 } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
    },
  },
  // 9. Historical: search the records, land a team, and get past the old defences.
  historical: {
    winResult: { log: 'The last turret falls silent.', loot: 'all' },
    scenes: {
      S1: { text: '{name}: silent for centuries.', choices: [
        { label: 'Search the old records', check: { skill: 'Sensors', difficulty: 45 }, once: true,
          onSuccess: { log: 'Records read. The defence grid pattern is clear.', flag: 'scanned' },
          onFail: { log: 'The archives are encrypted beyond reach.' } },
        { label: 'Land a team at the vault', check: null,
          onSuccess: { log: 'The team beams down and makes for the vault.', goto: 'S2' }, onFail: null },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
      S2: { text: 'Old defences flicker as you approach the vault.', choices: [
        { label: 'Bypass the defence grid', check: { skill: 'Engineering', difficulty: 50 },
          onSuccess: { log: 'The grid powers down. The vault opens.', loot: 'all' },
          onFail: { log: 'The grid fights back - turrets swing around!', fight: 'Automated turrets' } },
        { label: 'Blast through', check: { skill: 'Combat', difficulty: 55 },
          onSuccess: { log: 'You blow the vault door. The team hauls the haul out.', loot: 'all' },
          onFail: { log: 'Return fire scorches the hull!', damage: 1.5 } },
        { label: 'Leave', check: null, onSuccess: { end: 'left' }, onFail: null },
      ] },
    },
  },
};

// The four fight choices, offered every fight turn. Divert power is offered only until used.
// act: hit = the enemy loses 1 hit; evade = this turn's hit is less likely and half damage;
// divert = absorb +0.2 (max 0.9) for the rest of the encounter; escape = you get away.
const FIGHT = [
  { label: 'Fight', check: { skill: 'Combat', difficulty: 50 }, act: 'hit' },
  { label: 'Evasive manoeuvres', check: { skill: 'Piloting', difficulty: 40 }, act: 'evade' },
  { label: 'Divert power to shields', check: { skill: 'Engineering', difficulty: 40 }, act: 'divert', once: true },
  { label: 'Escape', check: { skill: 'Piloting', difficulty: 55 }, act: 'escape' },
];

module.exports = { SCRIPTS, FIGHT };