// The sample galaxies of Galaxias y reliquias (1.1, C3): fixed seeds the engine draws the same every time, found once by
// searching `galaxyOfSeed` for a large, bright, face-on example of each trait value (test/codex-galaxias.test.ts proves
// every seed still has the trait it stands for). A record's card shows its sample as a real card of the game.

/** A galaxy of each natural rarity. */
export const TIER_SEEDS: Record<string, string> = {
  common: '9711427191014333460',
  uncommon: '495736568292579867',
  rare: '2713207657452002329',
  epic: '12348795046259153749',
  legendary: '15927204258014807210',
  mythic: '13160606547060559529',
};

/** A galaxy of each type, without a phenomenon where one exists (so the card shows the type alone). */
export const TYPE_SEEDS: Record<string, string> = {
  spiral: '5618725783290310373',
  barred_spiral: '11184777208625179631',
  elliptical: '1499835115254882775',
  lenticular: '13113037374529377638',
  irregular: '9711427191014333460',
  ring: '9740271801830367048',
  dwarf: '15622783666523147723',
  merger: '495736568292579867',
};

/** A galaxy with each phenomenon. */
export const PHENOMENON_SEEDS: Record<string, string> = {
  supernova: '2713207657452002329',
  satellite_galaxy: '502918046811813759',
  globular_cluster: '8586149616452142086',
  comet: '12476999023677873749',
  relativistic_jets: '15927204258014807210',
  pulsar: '13367716470981140130',
  einstein_ring: '4032955858661424491',
  anomaly: '8544373007512788226',
};

/** A galaxy with each core, without a phenomenon. */
export const CORE_SEEDS: Record<string, string> = {
  faint: '15301894694923483610',
  bright: '495736568292579867',
  quasar: '3502057485698074022',
  double_nucleus: '14566740681673965412',
};

/** Three galaxies sharing one value of a trait, for the sets of «the same» trait (the value itself does not matter). */
export const SAME_SEEDS: Record<string, { value: string; seeds: readonly string[] }> = {
  palette: { value: 'andromeda_blue', seeds: ['15665459540701118338', '17678592177510294495', '1874559605234226411'] },
  galaxy_type: { value: 'spiral', seeds: ['5618725783290310373', '15665459540701118338', '15300418588784362183'] },
  background: { value: 'nebular_dust', seeds: ['9740271801830367048', '2707678917449270625', '18216540711494047517'] },
  core: { value: 'quasar', seeds: ['3502057485698074022', '2628297686343520257', '15665459540701118338'] },
};

/** The card a finish is shown on. */
export const FINISH_SEED = TIER_SEEDS['rare']!;
