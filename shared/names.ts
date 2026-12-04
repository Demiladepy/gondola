/** Every ring gets a slightly ridiculous generated name, the way Netlify names sites. */
const ADJ = [
  'giddy', 'wobbly', 'sparkly', 'dapper', 'breezy', 'jolly', 'plucky', 'zesty', 'snug', 'bouncy',
  'cosmic', 'velvet', 'tangy', 'merry', 'fizzy', 'lofty', 'nimble', 'peachy', 'quirky', 'rosy',
  'sunny', 'toasty', 'wistful', 'zany', 'frothy', 'glossy', 'humble', 'jaunty', 'lucky', 'mellow',
  'perky', 'rowdy', 'silky', 'swanky', 'tipsy', 'whimsical', 'buttery', 'crispy', 'dreamy', 'gallant',
];
const NOUN = [
  'marmalade', 'pretzel', 'teacup', 'walrus', 'meringue', 'pancake', 'trombone', 'dumpling', 'kazoo',
  'noodle', 'pickle', 'biscuit', 'flamingo', 'muffin', 'pompom', 'crumpet', 'sprocket', 'waffle',
  'gumdrop', 'parsnip', 'sardine', 'tadpole', 'yodel', 'zucchini', 'okra', 'mango', 'nugget', 'quokka',
];
const PLACE = [
  'zeppelin', 'observatory', 'lighthouse', 'carousel', 'gazebo', 'boathouse', 'aviary', 'bandstand',
  'greenhouse', 'planetarium', 'treehouse', 'airship', 'pavilion', 'funicular', 'pier', 'windmill',
];

function pick<T>(xs: readonly T[], r: () => number): T {
  return xs[Math.floor(r() * xs.length)];
}

export function ringName(r: () => number = Math.random): string {
  return `${pick(ADJ, r)}-${pick(NOUN, r)}-${pick(PLACE, r)}`;
}

export const RING_ID_RE = /^[a-z]+-[a-z]+-[a-z]+(-[a-z0-9]{2,6})?$/;
