'use strict';
// Resources: the materials that exist in the galaxy and which kinds of body can hold them.
// Deposits are data in VS-003 Part 1; extraction comes later (VS-009).

// tier: basic = found throughout the galaxy; special = regional; rare = uncommon, worth exploring for.
// value = worth in cr (a station buys raw materials at floor(value / 2)); anomaly-only resources
// (salvage, alien_artifacts) are never in DEPOSIT_TABLE, only found at anomalies.
const RESOURCES = {
  common_metals: { name: 'Common metals', tier: 'basic', value: 4 },
  basic_minerals: { name: 'Basic minerals', tier: 'basic', value: 4 },
  common_gases: { name: 'Common gases', tier: 'basic', value: 4 },
  organics: { name: 'Organic materials', tier: 'basic', value: 4 },
  water_ice: { name: 'Water ice', tier: 'basic', value: 4 },
  rare_metals: { name: 'Rare metals', tier: 'special', value: 10 },
  exotic_minerals: { name: 'Exotic minerals', tier: 'special', value: 10 },
  crystals: { name: 'Crystalline materials', tier: 'special', value: 10 },
  bio_compounds: { name: 'Biological compounds', tier: 'special', value: 10 },
  radioactives: { name: 'Radioactive materials', tier: 'special', value: 10 },
  exotic_gases: { name: 'Exotic gases', tier: 'special', value: 10 },
  ancient_tech: { name: 'Ancient tech components', tier: 'rare', value: 30 },
  rare_fuel: { name: 'Rare fuel materials', tier: 'rare', value: 30 },
  shift_gas: { name: 'Shift gas', tier: 'rare', value: 16 }, // the only raw material a refinery turns into Shift Fuel
  salvage: { name: 'Salvaged components', tier: 'special', value: 14 }, // anomaly-only
  alien_artifacts: { name: 'Alien artifacts', tier: 'rare', value: 60 }, // anomaly-only
};

// Chance that a body of this class holds each resource (before sector modifiers).
const DEPOSIT_TABLE = {
  Terrestrial: { common_metals: 0.7, basic_minerals: 0.8, organics: 0.3, water_ice: 0.3, rare_metals: 0.15 },
  Desert: { basic_minerals: 0.8, common_metals: 0.5, crystals: 0.2, radioactives: 0.1 },
  Oceanic: { organics: 0.8, water_ice: 0.4, bio_compounds: 0.3, basic_minerals: 0.3 },
  Ice: { water_ice: 0.9, common_gases: 0.4, exotic_minerals: 0.1 },
  Volcanic: { common_metals: 0.7, rare_metals: 0.3, radioactives: 0.3, exotic_minerals: 0.15 },
  'Gas Giant': { common_gases: 0.9, exotic_gases: 0.5, rare_fuel: 0.1, shift_gas: 0.15 },
  Toxic: { common_gases: 0.7, radioactives: 0.2, exotic_gases: 0.15 },
  Barren: { common_metals: 0.6, basic_minerals: 0.6, rare_metals: 0.1 },
  Habitable: { organics: 0.9, bio_compounds: 0.4, basic_minerals: 0.5, water_ice: 0.4 },
  Artificial: { ancient_tech: 0.8, rare_metals: 0.4 },
  Exotic: { exotic_minerals: 0.6, crystals: 0.5, rare_fuel: 0.3 },
  Belt: { common_metals: 0.9, basic_minerals: 0.9, rare_metals: 0.3, exotic_minerals: 0.15, water_ice: 0.3 },
};

const ABUNDANCE = ['trace', 'low', 'moderate', 'rich'];

// Roll the deposits for one body. profile = per-resource multipliers from the sector
// (Part 2 sets these; Standard is 1 for everything). Every body gets at least one deposit.
function rollDeposits(rnd, cls, profile = {}) {
  const table = DEPOSIT_TABLE[cls], out = [];
  for (const [id, chance] of Object.entries(table)) {
    if (rnd() < Math.min(0.95, chance * (profile[id] || 1))) out.push({ resource: id, abundance: ABUNDANCE[Math.floor(rnd() * ABUNDANCE.length)] });
  }
  if (!out.length) out.push({ resource: Object.keys(table)[0], abundance: 'low' });
  return out;
}

const depositText = (d) => `${RESOURCES[d.resource].name} (${d.abundance})`;

module.exports = { RESOURCES, rollDeposits, depositText };
