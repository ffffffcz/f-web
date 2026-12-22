// Date-based pub theme presets (Christmas, New Year's 2027, Standard Pub)
// and 5-beer progressive drunkenness configuration.

export const THEMES = {
  pub: {
    id: 'pub',
    label: 'Pub',
    title: 'Standard Pub',
    wallTop: '#16110d',
    wallMid: '#1f1610',
    wallBottom: '#110c09',
    woodDark: '#231710',
    woodMid: '#342216',
    woodLight: '#493120',
    brickTone: 'rgba(92, 49, 34, 0.24)',
    brickMortar: 'rgba(12, 8, 6, 0.45)',
    lampGlow: 'rgba(245, 194, 112, 0.24)',
    lampCore: '#ffe0a3',
    lampShade: '#26362b',
    lampTrim: '#c99b52',
    cabinetWood: '#2b1b12',
    cabinetEdge: '#472e1e',
    barTop: '#3e2718',
    barFront: '#22150d',
    beerColor: '#d99126',
    beerDeep: '#9e5c0f',
    beerFoam: '#f5ecd8',
    coasterColor: '#2c241d',
    accent: '#d6ac63',
    decor: 'standard',
    monkeyAttire: 'vest',
    monkeyVest: '#2e3f32',
    monkeyVestTrim: '#c59952',
    flightPrimary: '#c53832',
    flightSecondary: '#89201c',
  },
  christmas: {
    id: 'christmas',
    label: 'Xmas',
    title: 'Christmas Pub',
    wallTop: '#12100f',
    wallMid: '#1b1411',
    wallBottom: '#0d0a09',
    woodDark: '#201510',
    woodMid: '#311f16',
    woodLight: '#472d20',
    brickTone: 'rgba(105, 44, 34, 0.26)',
    brickMortar: 'rgba(10, 8, 7, 0.48)',
    lampGlow: 'rgba(255, 198, 118, 0.26)',
    lampCore: '#ffe6b3',
    lampShade: '#5d1c1b',
    lampTrim: '#d8ae64',
    cabinetWood: '#271711',
    cabinetEdge: '#452a1d',
    barTop: '#3a2317',
    barFront: '#1e120c',
    beerColor: '#b94c1d', // Spiced ruby winter ale
    beerDeep: '#76260d',
    beerFoam: '#f8efe0',
    coasterColor: '#6b1d1c',
    accent: '#d6ac63',
    decor: 'christmas',
    monkeyAttire: 'christmas',
    monkeyVest: '#7a1f1e',
    monkeyVestTrim: '#e5d4b3',
    flightPrimary: '#1e6e44',
    flightSecondary: '#b82a26',
  },
  newyear: {
    id: 'newyear',
    label: '2027',
    title: "New Year's 2027 Pub",
    wallTop: '#0d0f18',
    wallMid: '#151722',
    wallBottom: '#0a0b11',
    woodDark: '#1b1615',
    woodMid: '#2a211e',
    woodLight: '#46372c',
    brickTone: 'rgba(62, 66, 94, 0.22)',
    brickMortar: 'rgba(7, 8, 14, 0.54)',
    lampGlow: 'rgba(255, 224, 152, 0.28)',
    lampCore: '#fff1c7',
    lampShade: '#1c2030',
    lampTrim: '#e5c171',
    cabinetWood: '#1c181a',
    cabinetEdge: '#382f2b',
    barTop: '#2e241d',
    barFront: '#16110e',
    beerColor: '#e0b144', // Golden sparkling lager
    beerDeep: '#a67a1e',
    beerFoam: '#fcf6e8',
    coasterColor: '#23273a',
    accent: '#e4c172',
    decor: 'newyear',
    monkeyAttire: 'newyear',
    monkeyVest: '#1a1d2a', // Midnight pub tux jacket
    monkeyVestTrim: '#e5c171',
    flightPrimary: '#e2bc68',
    flightSecondary: '#222638',
  },
};

/**
 * Resolve active pub theme by local calendar date:
 * - Dec 1 – Dec 28: Christmas Pub
 * - Dec 29 – Jan 5: New Year's 2027 Pub
 * - Jan 6 – Nov 30: Standard Pub
 * Supports optional ?theme=christmas|newyear|pub query override for previewing.
 */
export function getThemeForDate(date = new Date()) {
  try {
    const override = new URLSearchParams(window.location.search).get('theme');
    if (override && THEMES[override]) return override;
  } catch {
    // Ignore non-browser environments
  }

  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate(); // 1..31

  if (month === 12 && day <= 28) return 'christmas';
  if ((month === 12 && day >= 29) || (month === 1 && day <= 5)) return 'newyear';
  return 'pub';
}

// Progressive 5-beer escalation across Rounds I -> V
export const BEER_LEVELS = [
  {
    beers: 1,
    name: 'Steady',
    toast: 'Pint #1 · Steady',
    swayAmp: 0.020,
    swayFreq: 1.0,
    ringSpeed: 3.8,
    sweetWindow: 0.19,
    cameraRoll: 0.0,
    cameraDrift: 0.0,
    doubleVision: 0.0,
    hiccupInterval: 0,
    blush: 0.05,
    eyelidDroop: 0.05,
    hatTilt: 0.04,
  },
  {
    beers: 2,
    name: 'Buzzed',
    toast: 'Pint #2 · Buzzed',
    swayAmp: 0.034,
    swayFreq: 1.15,
    ringSpeed: 4.3,
    sweetWindow: 0.17,
    cameraRoll: 0.008,
    cameraDrift: 2.5,
    doubleVision: 0.0,
    hiccupInterval: 0,
    blush: 0.22,
    eyelidDroop: 0.22,
    hatTilt: 0.14,
  },
  {
    beers: 3,
    name: 'Tipsy',
    toast: 'Pint #3 · Tipsy',
    swayAmp: 0.050,
    swayFreq: 1.32,
    ringSpeed: 4.8,
    sweetWindow: 0.155,
    cameraRoll: 0.02,
    cameraDrift: 6.0,
    doubleVision: 0.12,
    hiccupInterval: 6.2,
    blush: 0.42,
    eyelidDroop: 0.42,
    hatTilt: 0.26,
  },
  {
    beers: 4,
    name: 'Hammered',
    toast: 'Pint #4 · Hammered',
    swayAmp: 0.068,
    swayFreq: 1.5,
    ringSpeed: 5.3,
    sweetWindow: 0.14,
    cameraRoll: 0.036,
    cameraDrift: 10.5,
    doubleVision: 0.26,
    hiccupInterval: 4.3,
    blush: 0.65,
    eyelidDroop: 0.62,
    hatTilt: 0.4,
  },
  {
    beers: 5,
    name: 'Plastered',
    toast: 'Pint #5 · Plastered',
    swayAmp: 0.086,
    swayFreq: 1.68,
    ringSpeed: 5.75,
    sweetWindow: 0.13,
    cameraRoll: 0.054,
    cameraDrift: 15.0,
    doubleVision: 0.40,
    hiccupInterval: 3.1,
    blush: 0.88,
    eyelidDroop: 0.82,
    hatTilt: 0.56,
  },
];

export function getBeerLevel(beerCount) {
  const idx = Math.max(0, Math.min(BEER_LEVELS.length - 1, (beerCount || 1) - 1));
  return BEER_LEVELS[idx];
}
