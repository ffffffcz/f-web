// Date-based Low-Poly 3D Pub themes (Christmas, New Year's 2027, Standard Pub),
// open crowd-staged animal pub backdrops (cleared beneath the dartboard),
// cozy pub-matched high-res zoomed dart walls, transparent monkey poses, and 5-beer drunk curve.

export const PATRON_SPRITES = [
  { id: 'raccoon', name: 'Raccoon Waiter', src: '/darts/assets/patron_raccoon.webp', shout: 'HEY!! MY PINTS!' },
  { id: 'fox', name: 'Fox Regular', src: '/darts/assets/patron_fox.webp', shout: 'WATCH IT, PAL!' },
];

export const THEMES = {
  christmas: {
    id: 'christmas',
    label: 'Xmas',
    title: 'Christmas Pub',
    bgStages: [
      { src: '/darts/assets/bg_christmas_1.webp', cx: 0.842, cy: 0.439, rPlay: 0.050 },
      { src: '/darts/assets/bg_christmas_2.webp', cx: 0.842, cy: 0.439, rPlay: 0.050 },
      { src: '/darts/assets/bg_christmas_3.webp', cx: 0.842, cy: 0.439, rPlay: 0.050 },
    ],
    zoomWall: '/darts/assets/zoom_christmas.webp',
    monkey: {
      aim: '/darts/assets/monkey_christmas_aim.webp',
      throw: '/darts/assets/monkey_christmas_throw.webp',
      drink: '/darts/assets/monkey_christmas_drink.webp',
      shot: '/darts/assets/monkey_christmas_shot.webp',
    },
    propKind: 'ornament',
    propName: 'Ornaments',
    accent: '#e2b262',
    beerColor: '#d98a22',
    beerDeep: '#914d0e',
    flightPrimary: '#c63530',
    flightSecondary: '#1e6e44',
    ambientLights: ['#ffd480', '#e85245', '#4ec984', '#ffe9ad'],
    missGags: [
      { label: 'WREATH!', sub: 'Pine needles everywhere' },
      { label: 'TINSEL!', sub: 'Tangled the garland' },
      { label: 'BRICK!', sub: 'Sparks off the wall' },
      { label: 'LAMP!', sub: 'Swinging spotlight' },
    ],
  },
  newyear: {
    id: 'newyear',
    label: '2027',
    title: "New Year's 2027 Pub",
    bgStages: [
      { src: '/darts/assets/bg_newyear_1.webp', cx: 0.842, cy: 0.440, rPlay: 0.051 },
      { src: '/darts/assets/bg_newyear_2.webp', cx: 0.842, cy: 0.440, rPlay: 0.051 },
      { src: '/darts/assets/bg_newyear_2.webp', cx: 0.842, cy: 0.440, rPlay: 0.051 },
    ],
    zoomWall: '/darts/assets/zoom_newyear.webp',
    monkey: {
      aim: '/darts/assets/monkey_newyear_aim.webp',
      throw: '/darts/assets/monkey_newyear_throw.webp',
      drink: '/darts/assets/monkey_newyear_drink.webp',
      shot: '/darts/assets/monkey_newyear_shot.webp',
    },
    propKind: 'star',
    propName: '2027 Stars',
    accent: '#eac675',
    beerColor: '#e2b444',
    beerDeep: '#9e721a',
    flightPrimary: '#e4be66',
    flightSecondary: '#1f253a',
    ambientLights: ['#ffe6a3', '#f2c567', '#fff8e1', '#d9a441'],
    missGags: [
      { label: '2027 SIGN!', sub: 'Clipped the banner' },
      { label: 'CONFETTI!', sub: 'Gold shower' },
      { label: 'BRICK!', sub: 'Sparks off the wall' },
      { label: 'BUBBLY!', sub: 'Almost clipped a glass' },
    ],
  },
  pub: {
    id: 'pub',
    label: 'Pub',
    title: 'Standard Pub',
    bgStages: [
      { src: '/darts/assets/bg_pub_1.webp', cx: 0.841, cy: 0.440, rPlay: 0.051 },
      { src: '/darts/assets/bg_pub_2.webp', cx: 0.841, cy: 0.440, rPlay: 0.051 },
      { src: '/darts/assets/bg_pub_2.webp', cx: 0.841, cy: 0.440, rPlay: 0.051 },
    ],
    zoomWall: '/darts/assets/zoom_pub.webp',
    monkey: {
      aim: '/darts/assets/monkey_pub_aim.webp',
      throw: '/darts/assets/monkey_pub_throw.webp',
      drink: '/darts/assets/monkey_pub_drink.webp',
      shot: '/darts/assets/monkey_pub_shot.webp',
    },
    propKind: 'cap',
    propName: 'Bottle Caps',
    accent: '#d9ae62',
    beerColor: '#d99126',
    beerDeep: '#995910',
    flightPrimary: '#c53832',
    flightSecondary: '#86201c',
    ambientLights: ['#ffd480', '#f0a64b'],
    missGags: [
      { label: 'POSTER!', sub: 'Pinned the pub flyer' },
      { label: 'BRICK!', sub: 'Sparks off the wall' },
      { label: 'LAMP!', sub: 'Clinked the sconce' },
      { label: 'WAINSCOT!', sub: 'Nicked the oak wall' },
    ],
  },
};

/**
 * Resolve active pub theme by local calendar date:
 * - Dec 1 – Dec 28: Christmas Pub
 * - Dec 29 – Jan 5: New Year's 2027 Pub
 * - Jan 6 – Nov 30: Standard Pub
 * Supports optional ?theme=christmas|newyear|pub query override.
 */
export function getThemeForDate(date = new Date()) {
  try {
    const override = new URLSearchParams(window.location.search).get('theme');
    if (override && THEMES[override]) return override;
  } catch {
    // Non-browser fallback
  }

  const month = date.getMonth() + 1;
  const day = date.getDate();

  if (month === 12 && day <= 28) return 'christmas';
  if ((month === 12 && day >= 29) || (month === 1 && day <= 5)) return 'newyear';
  return 'pub';
}

export const BEER_LEVELS = [
  {
    beers: 1,
    isShot: false,
    name: 'Steady',
    badge: 'Pint 1 · Steady',
    nextLabel: 'Pint 1',
    toast: 'Pint #1 · Steady',
    swayAmp: 0.044,
    swayFreq: 1.05,
    cameraRoll: 0.005,
    cameraDrift: 1.8,
    roomSwim: 0.0,
    doubleVision: 0.0,
    aimLag: 0.0,
    hiccupInterval: 0,
    spreadBonus: 0.0,
    drunkAudio: 0.0,
  },
  {
    beers: 2,
    isShot: false,
    name: 'Buzzed',
    badge: 'Pint 2 · Buzzed',
    nextLabel: 'Pint 2',
    toast: 'Pint #2 · Buzzed',
    swayAmp: 0.102,
    swayFreq: 1.28,
    cameraRoll: 0.028,
    cameraDrift: 7.5,
    roomSwim: 0.014,
    doubleVision: 0.11,
    aimLag: 0.18,
    hiccupInterval: 8.5,
    spreadBonus: 0.006,
    drunkAudio: 0.18,
  },
  {
    beers: 3,
    isShot: true,
    name: 'Tipsy',
    badge: 'SHOTS! · Tipsy',
    nextLabel: 'SHOTS!',
    toast: 'SHOTS!! · Tipsy',
    swayAmp: 0.168,
    swayFreq: 1.52,
    cameraRoll: 0.054,
    cameraDrift: 15.0,
    roomSwim: 0.030,
    doubleVision: 0.28,
    aimLag: 0.34,
    hiccupInterval: 4.8,
    spreadBonus: 0.012,
    drunkAudio: 0.45,
  },
  {
    beers: 4,
    isShot: false,
    name: 'Hammered',
    badge: 'Pint 3 + Shot · Hammered',
    nextLabel: 'Pint 3',
    toast: 'Pint #3 + Shot · Hammered',
    swayAmp: 0.238,
    swayFreq: 1.74,
    cameraRoll: 0.082,
    cameraDrift: 23.0,
    roomSwim: 0.048,
    doubleVision: 0.46,
    aimLag: 0.48,
    hiccupInterval: 3.4,
    spreadBonus: 0.018,
    drunkAudio: 0.72,
  },
  {
    beers: 5,
    isShot: false,
    name: 'Plastered',
    badge: 'Pint 4 + Shot · Plastered',
    nextLabel: 'Last Pint',
    toast: 'Last Call · Plastered!',
    swayAmp: 0.312,
    swayFreq: 1.98,
    cameraRoll: 0.114,
    cameraDrift: 32.0,
    roomSwim: 0.068,
    doubleVision: 0.64,
    aimLag: 0.62,
    hiccupInterval: 2.3,
    spreadBonus: 0.025,
    drunkAudio: 1.0,
  },
];

export function getBeerLevel(beerCount) {
  const idx = Math.max(0, Math.min(BEER_LEVELS.length - 1, (beerCount || 1) - 1));
  return BEER_LEVELS[idx];
}
