import type { BudgetBand } from './config';

export interface CardSeed {
  title: string;
  line: string;
  category: string;
}

export interface Persona {
  key: string;
  name: string;
  occasion: string;
  budget: BudgetBand;
  /** Shown to players: clearly fictional, with clues. */
  tagline: string;
  bio: string[];
  real: CardSeed[];
  decoys: CardSeed[];
  /** Hidden ranking, as indices into [...real, ...decoys]. */
  ranking: number[];
}

/** Clearly fictional recipients with fixed hidden rankings. */
export const PERSONAS: Persona[] = [
  {
    key: 'caleb',
    name: 'Caleb',
    occasion: 'Birthday',
    budget: 'mid',
    tagline: 'A fictional lighthouse keeper turning 34',
    bio: [
      'Caleb keeps the light on a windy (and entirely made-up) island.',
      'He has thrown pots for ten years and owns “enough mugs for a small army”.',
      'He watches boats all day through binoculars. He has never been on one.',
      'He mentioned sourdough once. Under duress.',
    ],
    real: [
      { title: 'Pottery wheel masterclass', line: 'A day at a pro studio, glazes included.', category: 'Craft' },
      { title: 'Learn-to-sail weekend', line: 'Two days on the water with an instructor.', category: 'Outdoors' },
      { title: 'Stargazing night away', line: 'A dark-sky cabin and a borrowed telescope.', category: 'Experience' },
      { title: 'Sourdough starter workshop', line: 'Bake, fold, and take a starter home.', category: 'Food & drink' },
      { title: 'Vinyl listening club pass', line: 'Monthly records night with snacks.', category: 'Music' },
      { title: 'Chef’s knife and roll', line: 'One very good knife, properly wrapped.', category: 'Home' },
    ],
    decoys: [
      { title: 'Hot spring day trip', line: 'Mineral pools, robes, and a long lunch.', category: 'Wellbeing' },
      { title: 'Watercolour postcard kit', line: 'Paints and blank cards for slow mornings.', category: 'Craft' },
      { title: 'Birdwatching guide walk', line: 'A dawn walk with a local expert.', category: 'Outdoors' },
      { title: 'Cheese tasting evening', line: 'Six cheeses, three stories each.', category: 'Food & drink' },
      { title: 'Indoor climbing intro', line: 'Harness, chalk, and a patient coach.', category: 'Experience' },
      { title: 'Poetry book bundle', line: 'Three slim books for the windy days.', category: 'Books' },
    ],
    // #1 decoy (hot springs), then sailing is the highest real idea.
    ranking: [6, 1, 2, 8, 4, 0, 10, 7, 9, 3, 11, 5],
  },
  {
    key: 'isaac',
    name: 'Isaac',
    occasion: 'Farewell',
    budget: 'big',
    tagline: 'A fictional bus driver retiring after 22 years',
    bio: [
      'Isaac drove the number 9 for 22 fictional years.',
      'He taps rhythms on the steering wheel at every red light.',
      '“I’ve seen every street in this city twice. I’m done travelling.”',
      'His garden is already immaculate. Do not mention the garden.',
    ],
    real: [
      { title: 'Ten drum lessons', line: 'A real kit, a real teacher, real noise.', category: 'Music' },
      { title: 'Scenic rail journey', line: 'A first-class day on a mountain line.', category: 'Experience' },
      { title: 'Premium garden tool set', line: 'Forged steel tools in a canvas roll.', category: 'Home' },
      { title: 'Jazz club season pass', line: 'Front tables, every Thursday night.', category: 'Music' },
      { title: 'Route 9 photo book', line: 'Friends’ photos from along his route.', category: 'Books' },
      { title: 'Grill masterclass', line: 'Fire, smoke, and a very big apron.', category: 'Food & drink' },
    ],
    decoys: [
      { title: 'Fishing day charter', line: 'A boat, a guide, and early coffee.', category: 'Outdoors' },
      { title: 'Chess club membership', line: 'A year of games and rivalries.', category: 'Games' },
      { title: 'Massage chair session', line: 'An hour of serious back care.', category: 'Wellbeing' },
      { title: 'Woodworking starter course', line: 'Build a stool in a weekend.', category: 'Craft' },
      { title: 'Cinema membership', line: 'Unlimited films, reclining seats.', category: 'Experience' },
      { title: 'Record player upgrade', line: 'A warm-sounding deck for old albums.', category: 'Music' },
    ],
    ranking: [0, 3, 11, 9, 4, 6, 5, 8, 1, 10, 7, 2],
  },
  {
    key: 'jamal',
    name: 'Jamal',
    occasion: 'Promotion',
    budget: 'big',
    tagline: 'A fictional cook just made head chef',
    bio: [
      'Jamal just made head chef at a fictional bistro.',
      'He hasn’t had a day off since spring.',
      '“If I see one more knife this year…” (he said this twice on Tuesday).',
      'His dream: somewhere with trees, no kitchen, and no phone signal.',
    ],
    real: [
      { title: 'Knife sharpening course', line: 'Whetstones, angles, and a mirror edge.', category: 'Learning' },
      { title: 'Full spa day', line: 'Sauna, steam, and a long treatment.', category: 'Wellbeing' },
      { title: 'Opera night out', line: 'Good seats and a late supper.', category: 'Music' },
      { title: 'Forest cabin weekend', line: 'Two nights off-grid among the trees.', category: 'Outdoors' },
      { title: 'Rare houseplant trio', line: 'Three unusual plants, delivered potted.', category: 'Home' },
      { title: 'Italian conversation class', line: 'Ten evenings of chatting in Italian.', category: 'Learning' },
    ],
    decoys: [
      { title: 'Tasting menu dinner', line: 'Twelve courses he didn’t cook.', category: 'Food & drink' },
      { title: 'Kayak river morning', line: 'Calm water and a flask of tea.', category: 'Outdoors' },
      { title: 'Silk pyjama set', line: 'Ridiculously soft, properly lazy.', category: 'Style' },
      { title: 'Ceramics evening class', line: 'Clay, wheel, and zero deadlines.', category: 'Craft' },
      { title: 'Jazz brunch for two', line: 'Pancakes and a trio, late morning.', category: 'Music' },
      { title: 'Audiobook year pass', line: 'Stories for the walk home.', category: 'Books' },
    ],
    ranking: [3, 7, 1, 2, 8, 6, 9, 4, 11, 10, 5, 0],
  },
];

/** Fallback suggestions when AI is off, by budget band. Experiences and categories only. */
export const CURATED_IDEAS: Record<BudgetBand, CardSeed[]> = {
  small: [
    { title: 'Handwritten recipe book', line: 'Friends’ favourite recipes, bound together.', category: 'Food & drink' },
    { title: 'Houseplant and pot', line: 'One easy plant in a lovely pot.', category: 'Home' },
    { title: 'Picnic in the park', line: 'Blanket, snacks, and the whole ring.', category: 'Experience' },
    { title: 'Mixtape of shared songs', line: 'A playlist with a note per track.', category: 'Music' },
    { title: 'Board game night box', line: 'A new game and snacks to match.', category: 'Games' },
  ],
  mid: [
    { title: 'Cooking class for two', line: 'An evening learning one great dish.', category: 'Food & drink' },
    { title: 'Concert tickets', line: 'A night out for music they love.', category: 'Music' },
    { title: 'Day pass at a spa', line: 'Pools, steam, and nowhere to be.', category: 'Wellbeing' },
    { title: 'Pottery taster session', line: 'Two hours on the wheel.', category: 'Craft' },
    { title: 'Guided city food walk', line: 'Seven stops, all delicious.', category: 'Experience' },
  ],
  big: [
    { title: 'Weekend cabin escape', line: 'Two nights somewhere quiet.', category: 'Outdoors' },
    { title: 'Ten lessons of anything', line: 'Their pick of skill, properly taught.', category: 'Learning' },
    { title: 'Hot air balloon ride', line: 'Sunrise, a basket, and the long view.', category: 'Experience' },
    { title: 'Season pass to a venue', line: 'A year of shows at a favourite spot.', category: 'Music' },
    { title: 'Quality bike service and kit', line: 'Everything for longer rides.', category: 'Outdoors' },
  ],
  splurge: [
    { title: 'Long weekend away', line: 'Travel and stay, all planned for them.', category: 'Experience' },
    { title: 'Sailing course certificate', line: 'A week on the water, licence at the end.', category: 'Outdoors' },
    { title: 'Chef’s table dinner', line: 'A once-in-a-while meal at the pass.', category: 'Food & drink' },
    { title: 'Studio recording day', line: 'Book a room and record something.', category: 'Music' },
    { title: 'Workshop retreat', line: 'Three days learning a craft.', category: 'Craft' },
  ],
};

/** Fallback decoys when AI is off. */
export const CURATED_DECOYS: CardSeed[] = [
  { title: 'Sunrise yoga session', line: 'An early stretch with a view.', category: 'Wellbeing' },
  { title: 'Escape room challenge', line: 'Sixty minutes, one locked door.', category: 'Games' },
  { title: 'Wine tasting flight', line: 'Five pours and a cheese plate.', category: 'Food & drink' },
  { title: 'Calligraphy starter kit', line: 'Nibs, ink, and patient practice.', category: 'Craft' },
  { title: 'Botanical garden visit', line: 'Glasshouses and a slow lunch.', category: 'Outdoors' },
  { title: 'Comedy club night', line: 'Front-row seats, at your own risk.', category: 'Experience' },
  { title: 'Photography walk', line: 'A guide, a camera, golden hour.', category: 'Learning' },
  { title: 'Cosy reading bundle', line: 'Three novels and a good lamp.', category: 'Books' },
  { title: 'Bread baking class', line: 'Knead, prove, bake, repeat.', category: 'Food & drink' },
  { title: 'Paddleboard lesson', line: 'Wobbly at first, then glorious.', category: 'Outdoors' },
  { title: 'Perfume making class', line: 'Blend a scent of their own.', category: 'Style' },
  { title: 'Retro arcade evening', line: 'Tokens, high scores, and pizza.', category: 'Games' },
];

export const BOT_STYLES = [
  { key: 'momentum', handle: 'Momentum Bot', blurb: 'Buys whatever is rising.' },
  { key: 'contrarian', handle: 'Contrarian Bot', blurb: 'Buys whatever is falling.' },
  { key: 'hunch', handle: 'Hunch Bot', blurb: 'In sample rings it knows the recipient a little. In live rings it never sees the answer and just follows the crowd.' },
  { key: 'chaos', handle: 'Chaos Bot', blurb: 'Small random buys. No plan at all.' },
] as const;

export type BotStyle = (typeof BOT_STYLES)[number]['key'];

export const LOADING_TIPS = [
  'Prices are probabilities. 38% means the ring thinks there’s a 38% chance it’s the #1.',
  'Decoys are never tradable. The recipient can’t tell which cards are real.',
  'The seal proves the answer wasn’t changed. It doesn’t prove the server didn’t look.',
  'In sample rings, Hunch Bot knows the recipient a little. In live rings no bot ever sees the answer.',
  'Buying early is cheap. Buying what everyone already loves is expensive.',
  'Only the top 3 are public. Your own rank is yours alone.',
  'Points, never money. Nothing of value is won, except the right gift.',
  'Every ring gets a slightly ridiculous name. It is tradition.',
];
