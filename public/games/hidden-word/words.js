// Hidden Word — decoupled word bank + balanced calibration anchors.
//
// Two deliberately separate lists:
//  1. WORD_BANK / WORDS — a large, curated dictionary of everyday concrete
//     English nouns AND 2-word common nouns (e.g. "rain boot", "alarm clock",
//     "polar bear") used for the 5-word envelopes setters pick from.
//     Never bulk-embedded: only the single chosen hidden word is embedded on demand.
//  2. CALIBRATION_ANCHORS — a fixed, domain-balanced set of 500 single-word
//     nouns used solely by src/similarity.js to calibrate Z-score similarity
//     percentages (0–99.9%). Embedded once per model in 96-word chunks and
//     persisted in the store (SQLite/KV).
import { EXTRA_SINGLE_WORDS } from './words-single.js';

const RARE_OR_EXCLUDED = new Set([
  'newt', 'gecko', 'salamander', 'pomegranate', 'papaya', 'zucchini',
  'pistachio', 'hazelnut', 'brooch', 'atlas', 'sleet', 'prairie', 'marsh',
  'glacier', 'centipede', 'corbel', 'pelmet', 'dado', 'soffit', 'newel',
  'pachyderm', 'quagmire', 'scrod', 'catheter', 'emphysema', 'duress',
  'dreadnought', 'cormorant', 'ptarmigan', 'viburnum', 'epaulet', 'exegesis',
  'cairn', 'caldera', 'censer', 'cheque', 'coroner', 'cotillion', 'coxswain',
  'credenza', 'curio', 'diaphragm', 'dirigible', 'dolmen', 'dovecote', 'dowager',
  'edifice', 'effigy', 'egress', 'emissary', 'emollient', 'enclave', 'ennui',
  'epigram', 'epigraph', 'epitaph', 'epithet', 'epitome', 'esplanade', 'ewer',
]);

const CORE_ANCHORS = [
  // 1. Animals (12)
  'dog', 'elephant', 'shark', 'eagle', 'frog', 'butterfly', 'horse', 'penguin', 'spider', 'whale', 'deer', 'owl',
  // 2. Food & drink (12)
  'apple', 'bread', 'cheese', 'coffee', 'pasta', 'chocolate', 'onion', 'rice', 'honey', 'steak', 'lemon', 'soup',
  // 3. Nature & landscape (12)
  'mountain', 'river', 'ocean', 'forest', 'desert', 'island', 'volcano', 'cave', 'waterfall', 'beach', 'valley', 'iceberg',
  // 4. Weather & sky (12)
  'rain', 'snow', 'thunder', 'cloud', 'rainbow', 'wind', 'fog', 'sun', 'moon', 'star', 'planet', 'eclipse',
  // 5. Places & buildings (12)
  'school', 'hospital', 'library', 'castle', 'bridge', 'airport', 'museum', 'bakery', 'stadium', 'lighthouse', 'harbor', 'theater',
  // 6. Furniture & rooms (12)
  'chair', 'table', 'bed', 'sofa', 'shelf', 'mirror', 'curtain', 'carpet', 'kitchen', 'balcony', 'attic', 'garage',
  // 7. Kitchen & dining (12)
  'spoon', 'knife', 'plate', 'kettle', 'oven', 'fridge', 'blender', 'mug', 'napkin', 'toaster', 'pan', 'jar',
  // 8. Tools & hardware (12)
  'hammer', 'wrench', 'shovel', 'ladder', 'rope', 'scissors', 'nail', 'drill', 'compass', 'anchor', 'lock', 'broom',
  // 9. Tech & media (12)
  'phone', 'camera', 'laptop', 'radio', 'battery', 'speaker', 'screen', 'cable', 'robot', 'radar', 'antenna', 'keyboard',
  // 10. Clothing & accessories (12)
  'shirt', 'jacket', 'shoe', 'hat', 'scarf', 'glove', 'belt', 'ring', 'glasses', 'backpack', 'umbrella', 'watch',
  // 11. Body & health (12)
  'hand', 'heart', 'brain', 'tooth', 'eye', 'bone', 'shoulder', 'finger', 'knee', 'lung', 'muscle', 'skin',
  // 12. Transport (12)
  'car', 'train', 'airplane', 'bicycle', 'ship', 'submarine', 'helicopter', 'tractor', 'canoe', 'rocket', 'bus', 'ferry',
  // 13. Music & art (12)
  'guitar', 'piano', 'violin', 'drum', 'trumpet', 'flute', 'canvas', 'statue', 'concert', 'melody', 'brush', 'poem',
  // 14. Sports & games (12)
  'soccer', 'tennis', 'chess', 'golf', 'boxing', 'skiing', 'surfing', 'trophy', 'whistle', 'dice', 'kite', 'bowling',
  // 15. People & professions (12)
  'doctor', 'teacher', 'chef', 'pilot', 'farmer', 'sailor', 'detective', 'artist', 'firefighter', 'captain', 'baker', 'judge',
  // 16. Science & school (12)
  'book', 'pencil', 'map', 'globe', 'magnet', 'microscope', 'telescope', 'fossil', 'prism', 'atom', 'chalk', 'ruler',
  // 17. Materials & elements (12)
  'gold', 'iron', 'wood', 'glass', 'clay', 'silk', 'leather', 'rubber', 'marble', 'copper', 'cotton', 'diamond',
  // 18. Plants & garden (12)
  'tree', 'flower', 'grass', 'leaf', 'cactus', 'mushroom', 'acorn', 'bamboo', 'rose', 'moss', 'vine', 'seed',
  // 19. Travel & everyday life (12)
  'suitcase', 'passport', 'ticket', 'tent', 'lantern', 'stamp', 'envelope', 'wallet', 'coin', 'key', 'candle', 'pillow',
  // 20. Concepts, time & events (12)
  'birthday', 'wedding', 'holiday', 'parade', 'carnival', 'auction', 'mystery', 'dream', 'shadow', 'echo', 'silence', 'victory',
];

// Curated everyday playable dictionary: concrete single-word nouns + everyday
// 2-word compound nouns. No proper nouns, no obscure jargon, family-friendly.
export const WORD_BANK = [
  // =========================================================================
  // ANIMALS (single-word)
  // =========================================================================
  'dog', 'cat', 'elephant', 'tiger', 'lion', 'rabbit', 'horse', 'cow', 'pig', 'sheep',
  'goat', 'duck', 'chicken', 'owl', 'eagle', 'penguin', 'parrot', 'swan', 'crow', 'pigeon',
  'shark', 'whale', 'dolphin', 'crab', 'turtle', 'frog', 'snake', 'lizard', 'crocodile', 'bear',
  'wolf', 'fox', 'deer', 'camel', 'kangaroo', 'koala', 'panda', 'gorilla', 'monkey', 'squirrel',
  'mouse', 'bee', 'ant', 'butterfly', 'spider', 'snail', 'worm', 'ladybug', 'moth', 'dragonfly',
  'grasshopper', 'hedgehog', 'otter', 'raccoon', 'zebra', 'giraffe', 'hippo', 'rhino', 'cheetah', 'leopard',
  'jaguar', 'panther', 'hyena', 'buffalo', 'bison', 'moose', 'elk', 'reindeer', 'antelope', 'gazelle',
  'donkey', 'mule', 'pony', 'llama', 'alpaca', 'ferret', 'weasel', 'badger', 'beaver', 'skunk',
  'mole', 'bat', 'hamster', 'gerbil', 'rat', 'chipmunk', 'sloth', 'armadillo', 'porcupine', 'platypus',
  'walrus', 'seal', 'manatee', 'orca', 'narwhal', 'octopus', 'squid', 'jellyfish', 'starfish', 'lobster',
  'shrimp', 'oyster', 'clam', 'mussel', 'scallop', 'urchin', 'seahorse', 'stingray', 'eel', 'salmon',
  'trout', 'tuna', 'cod', 'herring', 'sardine', 'goldfish', 'catfish', 'piranha', 'swordfish', 'barracuda',
  'alligator', 'iguana', 'chameleon', 'tortoise', 'toad', 'cobra', 'python',
  'viper', 'rattlesnake', 'flamingo', 'pelican', 'seagull', 'albatross', 'hawk', 'falcon', 'vulture', 'raven',
  'magpie', 'robin', 'sparrow', 'swallow', 'hummingbird', 'woodpecker', 'toucan', 'peacock', 'ostrich', 'emu',
  'turkey', 'goose', 'rooster', 'hen', 'chick', 'stork', 'heron', 'crane', 'puffin', 'canary',
  'cockatoo', 'kiwi', 'beetle', 'cricket', 'locust', 'mantis', 'termite', 'wasp', 'hornet', 'bumblebee',
  'mosquito', 'fly', 'gnat', 'flea', 'tick', 'scorpion', 'caterpillar', 'firefly', 'cicada',
  'puppy', 'kitten', 'foal', 'calf', 'lamb', 'piglet', 'duckling', 'cub', 'fawn', 'tadpole',
  'baboon', 'chimpanzee', 'orangutan', 'lemur', 'meerkat', 'mongoose', 'wolverine', 'lynx', 'cougar', 'coyote',
  'jackal', 'dingo', 'boar', 'warthog', 'tapir', 'capybara', 'chinchilla', 'iguana', 'pelican', 'pheasant',

  // =========================================================================
  // FOOD & DRINK (single-word)
  // =========================================================================
  'apple', 'banana', 'orange', 'lemon', 'grape', 'strawberry', 'cherry', 'peach', 'pear', 'plum',
  'watermelon', 'pineapple', 'mango', 'coconut', 'avocado', 'bread', 'bagel', 'cheese', 'butter', 'milk',
  'egg', 'rice', 'pasta', 'pizza', 'soup', 'salad', 'sandwich', 'burger', 'taco', 'burrito',
  'pancake', 'waffle', 'cake', 'cookie', 'pie', 'donut', 'chocolate', 'candy', 'honey', 'sugar',
  'salt', 'oil', 'flour', 'jam', 'coffee', 'tea', 'juice', 'water', 'soda', 'popcorn',
  'cereal', 'bacon', 'sausage', 'steak', 'pickle', 'onion', 'garlic', 'potato', 'tomato', 'carrot',
  'broccoli', 'corn', 'pea', 'bean', 'lettuce', 'cabbage', 'pumpkin', 'mushroom', 'olive', 'peanut',
  'almond', 'walnut', 'yogurt', 'lime', 'grapefruit', 'tangerine', 'apricot', 'nectarine', 'kiwi',
  'guava', 'fig', 'date', 'raisin', 'prune', 'blueberry', 'raspberry', 'blackberry', 'cranberry',
  'melon', 'cantaloupe', 'lychee', 'persimmon', 'rhubarb', 'spinach', 'kale', 'celery', 'cucumber',
  'eggplant', 'pepper', 'radish', 'turnip', 'beet', 'yam', 'asparagus', 'artichoke', 'cauliflower', 'leek',
  'shallot', 'ginger', 'parsley', 'basil', 'mint', 'thyme', 'rosemary', 'oregano', 'cilantro', 'dill',
  'cinnamon', 'nutmeg', 'clove', 'vanilla', 'peppercorn', 'paprika', 'turmeric', 'cumin', 'saffron', 'mustard',
  'ketchup', 'mayonnaise', 'vinegar', 'syrup', 'molasses', 'gravy', 'salsa', 'hummus', 'guacamole', 'pesto',
  'croissant', 'muffin', 'scone', 'biscuit', 'pretzel', 'cracker', 'toast', 'bun', 'roll', 'loaf',
  'tortilla', 'pita', 'naan', 'baguette', 'brioche', 'brownie', 'cupcake', 'cheesecake', 'pastry', 'tart',
  'pudding', 'custard', 'mousse', 'sorbet', 'gelato', 'fudge', 'caramel', 'toffee', 'taffy', 'licorice',
  'marshmallow', 'lollipop', 'gum', 'truffle', 'macaron', 'eclair', 'churro', 'crepe', 'omelet', 'quiche',
  'lasagna', 'ravioli', 'spaghetti', 'macaroni', 'noodle', 'ramen', 'dumpling', 'sushi', 'curry', 'stew',
  'chili', 'chowder', 'broth', 'risotto', 'paella', 'falafel', 'kebab', 'meatball', 'ham', 'pork',
  'beef', 'lamb', 'veal', 'poultry', 'venison', 'salami', 'pepperoni', 'chorizo', 'jerky', 'tuna',
  'caviar', 'tofu', 'lentil', 'chickpea', 'oatmeal', 'granola', 'barley', 'quinoa', 'wheat', 'rye',
  'cream', 'buttermilk', 'whey', 'cheddar', 'mozzarella', 'parmesan', 'brie', 'feta', 'gouda', 'ricotta',
  'espresso', 'latte', 'cappuccino', 'mocha', 'cocoa', 'lemonade', 'cider', 'smoothie', 'milkshake', 'punch',
  'wine', 'beer', 'ale', 'whiskey', 'rum', 'vodka', 'gin', 'brandy', 'champagne', 'cocktail',
  'cashew', 'pecan', 'chestnut', 'macadamia', 'sunflower', 'sesame', 'poppy', 'flax',

  // =========================================================================
  // NATURE, WEATHER & SPACE (single-word)
  // =========================================================================
  'mountain', 'hill', 'valley', 'cliff', 'volcano', 'waterfall', 'river', 'lake', 'pond', 'ocean',
  'sea', 'beach', 'coast', 'shore', 'island', 'forest', 'jungle', 'woods', 'desert', 'cave',
  'tunnel', 'storm', 'thunder', 'lightning', 'rain', 'snow', 'wind', 'cloud', 'fog', 'rainbow',
  'sunrise', 'sunset', 'moon', 'star', 'planet', 'sky', 'sun', 'earth', 'sand', 'dirt',
  'mud', 'rock', 'stone', 'gold', 'silver', 'diamond', 'iron', 'tree', 'flower', 'grass',
  'leaf', 'branch', 'plant', 'seed', 'bush', 'fruit', 'canyon', 'gorge', 'mesa', 'plateau',
  'meadow', 'savanna', 'tundra', 'swamp', 'bog', 'lagoon', 'bay', 'gulf',
  'strait', 'peninsula', 'archipelago', 'reef', 'atoll', 'dune', 'oasis', 'iceberg', 'fjord',
  'geyser', 'spring', 'stream', 'creek', 'brook', 'rapids', 'delta', 'estuary', 'tide', 'wave',
  'ripple', 'current', 'whirlpool', 'tsunami', 'earthquake', 'avalanche', 'landslide', 'wildfire', 'drought', 'flood',
  'hurricane', 'tornado', 'cyclone', 'typhoon', 'blizzard', 'monsoon', 'hail', 'frost', 'dew',
  'mist', 'haze', 'breeze', 'gale', 'gust', 'drizzle', 'downpour', 'puddle', 'icicle', 'snowflake',
  'galaxy', 'nebula', 'comet', 'asteroid', 'meteor', 'crater', 'orbit', 'eclipse', 'constellation', 'aurora',
  'horizon', 'atmosphere', 'gravity', 'equator', 'hemisphere', 'continent', 'cove', 'inlet', 'cape', 'ridge',
  'peak', 'summit', 'slope', 'crag', 'boulder', 'pebble', 'gravel', 'silt', 'clay', 'loam',
  'ash', 'lava', 'magma', 'ember', 'spark', 'flame', 'smoke', 'steam', 'vapor', 'ice',
  'crystal', 'quartz', 'emerald', 'ruby', 'sapphire', 'pearl', 'amber', 'jade', 'opal', 'topaz',
  'granite', 'marble', 'slate', 'limestone', 'sandstone', 'obsidian', 'chalk', 'coal', 'copper', 'bronze',
  'brass', 'steel', 'tin', 'lead', 'zinc', 'nickel', 'mercury', 'platinum', 'titanium', 'aluminum',
  'oak', 'pine', 'maple', 'birch', 'willow', 'cedar', 'redwood', 'palm', 'bamboo', 'cactus',
  'fern', 'moss', 'ivy', 'clover', 'dandelion', 'daisy', 'rose', 'tulip', 'lily', 'orchid',
  'violet', 'poppy', 'marigold', 'lavender', 'jasmine', 'hibiscus', 'lotus', 'iris', 'daffodil', 'carnation',
  'thorn', 'petal', 'stem', 'root', 'trunk', 'bark', 'twig', 'bud', 'blossom', 'pollen',
  'nectar', 'acorn', 'pinecone', 'berry', 'nut', 'pod', 'husk', 'stump', 'log', 'timber',
  'weed', 'shrub', 'hedge', 'thicket', 'grove', 'orchard', 'vineyard', 'pasture', 'field', 'lawn',

  // =========================================================================
  // PLACES & BUILDINGS (single-word)
  // =========================================================================
  'school', 'hospital', 'library', 'museum', 'castle', 'palace', 'church', 'bridge', 'airport', 'station',
  'market', 'bakery', 'factory', 'farm', 'barn', 'garden', 'park', 'zoo', 'cinema', 'theater',
  'stadium', 'hotel', 'restaurant', 'cafe', 'kitchen', 'bedroom', 'bathroom', 'attic', 'basement', 'balcony',
  'garage', 'tower', 'village', 'city', 'town', 'street', 'highway', 'sidewalk', 'fountain', 'bench',
  'fence', 'house', 'apartment', 'shop', 'store', 'office', 'playground', 'cabin', 'cottage', 'mansion',
  'villa', 'chalet', 'bungalow', 'shack', 'hut', 'igloo', 'teepee', 'yurt', 'tent', 'fortress',
  'citadel', 'cathedral', 'chapel', 'temple', 'mosque', 'shrine', 'monastery', 'abbey', 'pyramid', 'monument',
  'statue', 'lighthouse', 'windmill', 'warehouse', 'silo', 'mill', 'foundry', 'refinery', 'brewery', 'winery',
  'dairy', 'greenhouse', 'nursery', 'aquarium', 'planetarium', 'observatory', 'gallery', 'studio', 'workshop', 'laboratory',
  'clinic', 'pharmacy', 'dentist', 'courthouse', 'prison', 'jail', 'embassy', 'capitol', 'bank', 'vault',
  'mall', 'plaza', 'bazaar', 'boutique', 'diner', 'bistro', 'tavern', 'pub', 'bar', 'lounge',
  'motel', 'hostel', 'inn', 'resort', 'spa', 'gym', 'arena', 'rink', 'pool', 'track',
  'court', 'pitch', 'pier', 'dock', 'wharf', 'harbor', 'port', 'marina', 'canal', 'dam',
  'reservoir', 'well', 'sewer', 'subway', 'depot', 'terminal', 'runway', 'hangar', 'helipad', 'crosswalk',
  'alley', 'avenue', 'boulevard', 'lane', 'driveway', 'porch', 'patio', 'deck', 'veranda', 'courtyard',
  'lobby', 'hallway', 'corridor', 'staircase', 'elevator', 'escalator', 'closet', 'pantry', 'cellar', 'laundry',
  'chimney', 'roof', 'ceiling', 'floor', 'wall', 'pillar', 'column', 'arch', 'dome', 'spire',
  'gate', 'hedge', 'mailbox', 'campsite', 'boardwalk', 'carnival', 'circus', 'cemetery', 'ruin', 'maze',

  // =========================================================================
  // HOME, TOOLS & EVERYDAY OBJECTS (single-word)
  // =========================================================================
  'book', 'pencil', 'pen', 'paper', 'eraser', 'ruler', 'scissors', 'stapler', 'envelope', 'stamp',
  'map', 'globe', 'dictionary', 'newspaper', 'magazine', 'letter', 'postcard', 'notebook', 'key', 'lock',
  'door', 'window', 'stairs', 'ladder', 'chair', 'table', 'desk', 'bed', 'sofa', 'cabinet',
  'shelf', 'drawer', 'mirror', 'clock', 'watch', 'curtain', 'carpet', 'rug', 'lamp', 'candle',
  'phone', 'camera', 'computer', 'keyboard', 'television', 'radio', 'speaker', 'headphone', 'microphone', 'battery',
  'charger', 'cable', 'plug', 'umbrella', 'backpack', 'suitcase', 'wallet', 'purse', 'sunglasses', 'hammer',
  'screwdriver', 'shovel', 'rake', 'broom', 'bucket', 'rope', 'chain', 'needle', 'thread', 'zipper',
  'pillow', 'blanket', 'towel', 'soap', 'toothbrush', 'comb', 'plate', 'bowl', 'spoon', 'fork',
  'knife', 'cup', 'mug', 'bottle', 'kettle', 'pot', 'pan', 'oven', 'fridge', 'toaster',
  'blender', 'basket', 'box', 'jar', 'bag', 'ribbon', 'balloon', 'kite', 'puppet', 'toy',
  'doll', 'robot', 'ball', 'helmet', 'trophy', 'medal', 'crown', 'mask', 'costume', 'stool',
  'couch', 'recliner', 'bench', 'hammock', 'crib', 'cradle', 'mattress', 'quilt', 'sheet', 'cushion',
  'dresser', 'wardrobe', 'bookcase', 'cupboard', 'counter', 'sink', 'faucet', 'drain', 'bathtub', 'shower',
  'toilet', 'plunger', 'sponge', 'mop', 'dustpan', 'vacuum', 'iron', 'hanger', 'clothespin', 'laundry',
  'dishwasher', 'microwave', 'stove', 'grill', 'skillet', 'wok', 'saucepan', 'colander', 'strainer', 'grater',
  'peeler', 'whisk', 'spatula', 'ladle', 'tongs', 'corkscrew', 'opener', 'pitcher', 'carafe', 'thermos',
  'goblet', 'chalice', 'saucer', 'platter', 'tray', 'napkin', 'tablecloth', 'coaster', 'placemat', 'apron',
  'chopstick', 'straw', 'funnel', 'scale', 'timer', 'thermometer', 'barometer', 'compass', 'hourglass', 'sundial',
  'calendar', 'diary', 'journal', 'binder', 'folder', 'clip', 'pin', 'tack', 'tape', 'glue',
  'crayon', 'marker', 'highlighter', 'chalk', 'paintbrush', 'easel', 'palette', 'canvas', 'sketchbook', 'ink',
  'quill', 'fountain', 'bookmark', 'encyclopedia', 'almanac', 'brochure', 'pamphlet', 'flyer', 'poster',
  'banner', 'flag', 'pennant', 'sign', 'billboard', 'plaque', 'frame', 'portrait', 'photograph', 'album',
  'lantern', 'flashlight', 'torch', 'bulb', 'chandelier', 'sconce', 'lampshade', 'match', 'lighter', 'firework',
  'wrench', 'pliers', 'saw', 'axe', 'hatchet', 'chisel', 'file', 'mallet', 'crowbar', 'drill',
  'clamp', 'vise', 'level', 'trowel', 'spade', 'hoe', 'pickaxe', 'wheelbarrow', 'hose', 'sprinkler',
  'mower', 'chainsaw', 'nail', 'screw', 'bolt', 'nut', 'washer', 'hinge', 'latch', 'padlock',
  'wire', 'cord', 'twine', 'string', 'yarn', 'spool', 'bobbin', 'thimble', 'button', 'buckle',
  'velcro', 'magnet', 'spring', 'gear', 'pulley', 'lever', 'wheel', 'axle', 'pipe', 'valve',
  'pump', 'filter', 'fan', 'heater', 'radiator', 'furnace', 'boiler', 'generator', 'engine', 'motor',
  'laptop', 'tablet', 'monitor', 'mouse', 'printer', 'scanner', 'router', 'modem', 'server', 'chip',
  'circuit', 'sensor', 'antenna', 'satellite', 'drone', 'projector', 'remote', 'joystick', 'console', 'cartridge',
  'disc', 'cassette', 'vinyl', 'record', 'binoculars', 'telescope', 'microscope', 'magnifying', 'lens', 'prism',
  'prism', 'mirror', 'shampoo', 'lotion', 'perfume', 'cologne', 'razor', 'brush', 'hairdryer', 'tweezers',
  'clipper', 'bandage', 'crutch', 'wheelchair', 'stretcher', 'stethoscope', 'syringe', 'pill', 'capsule', 'ointment',
  'briefcase', 'satchel', 'tote', 'duffel', 'trunk', 'crate', 'barrel', 'keg', 'drum', 'canister',
  'tin', 'carton', 'pouch', 'sack', 'net', 'cage', 'kennel', 'aquarium', 'terrarium', 'birdhouse',
  'feeder', 'leash', 'collar', 'saddle', 'bridle', 'whip', 'shield', 'sword', 'dagger', 'spear',
  'bow', 'arrow', 'quiver', 'cannon', 'catapult', 'armor', 'helm', 'wand', 'staff', 'potion',
  'amulet', 'talisman', 'scroll', 'crystal', 'coin', 'bill', 'check', 'receipt', 'coupon', 'voucher',
  'ticket', 'passport', 'badge', 'license', 'certificate', 'diploma', 'contract', 'blueprint', 'chart', 'graph',

  // =========================================================================
  // CLOTHING & ACCESSORIES (single-word)
  // =========================================================================
  'shirt', 'pants', 'dress', 'skirt', 'jacket', 'coat', 'sweater', 'hoodie', 'hat', 'cap',
  'scarf', 'glove', 'sock', 'shoe', 'boot', 'sandal', 'slipper', 'belt', 'tie', 'ring',
  'necklace', 'bracelet', 'earring', 'apron', 'uniform', 'pajamas', 'swimsuit', 'raincoat', 'blouse', 'vest',
  'cardigan', 'pullover', 'tunic', 'robe', 'kimono', 'poncho', 'cape', 'cloak', 'shawl', 'blazer',
  'tuxedo', 'suit', 'overalls', 'jeans', 'shorts', 'leggings', 'tights', 'stocking', 'mitten', 'beanie',
  'beret', 'fedora', 'sombrero', 'turban', 'bonnet', 'visor', 'headband', 'bandana', 'veil', 'tiara',
  'sneaker', 'loafer', 'moccasin', 'clog', 'heel', 'cleat', 'flipper', 'goggles', 'glasses', 'monocle',
  'locket', 'pendant', 'cufflink', 'anklet', 'bowtie', 'suspenders', 'collar', 'sleeve', 'pocket',
  'cuff', 'hem', 'lace', 'heel', 'sole', 'insole', 'shoelace', 'smock', 'jersey', 'parka',
  'windbreaker', 'trenchcoat', 'bathrobe', 'nightgown', 'undershirt', 'boxers', 'diaper', 'bib', 'earmuffs', 'crown',

  // =========================================================================
  // BODY & ANATOMY (single-word)
  // =========================================================================
  'hand', 'foot', 'eye', 'ear', 'nose', 'mouth', 'tooth', 'tongue', 'hair', 'heart',
  'brain', 'bone', 'finger', 'thumb', 'knee', 'elbow', 'shoulder', 'neck', 'ankle', 'wrist',
  'cheek', 'chin', 'lip', 'forehead', 'eyebrow', 'eyelash', 'eyelid', 'pupil', 'iris', 'nostril',
  'jaw', 'throat', 'chest', 'rib', 'spine', 'back', 'waist', 'hip', 'thigh', 'calf',
  'shin', 'heel', 'toe', 'palm', 'knuckle', 'fist', 'nail', 'skin', 'pore', 'freckle',
  'dimple', 'wrinkle', 'scar', 'beard', 'mustache', 'sideburn', 'braid', 'ponytail', 'skull', 'skeleton',
  'muscle', 'tendon', 'vein', 'artery', 'blood', 'pulse', 'lung', 'stomach', 'liver', 'kidney',
  'nerve', 'cell', 'sweat', 'tear', 'saliva', 'breath', 'voice', 'smile', 'frown', 'wink',

  // =========================================================================
  // TRANSPORT & VEHICLES (single-word)
  // =========================================================================
  'car', 'bus', 'train', 'van', 'tram', 'airplane', 'helicopter', 'boat', 'ship', 'submarine',
  'bicycle', 'motorcycle', 'scooter', 'skateboard', 'truck', 'tractor', 'taxi', 'rocket', 'canoe', 'ferry',
  'sailboat', 'ambulance', 'firetruck', 'wagon', 'cart', 'sled', 'tricycle', 'skates', 'sedan', 'coupe',
  'convertible', 'limousine', 'jeep', 'pickup', 'minivan', 'camper', 'trailer', 'tanker', 'bulldozer', 'excavator',
  'crane', 'forklift', 'snowplow', 'trolley', 'monorail', 'locomotive', 'caboose', 'gondola', 'cablecar', 'rickshaw',
  'carriage', 'chariot', 'stagecoach', 'sleigh', 'toboggan', 'kayak', 'raft', 'dinghy', 'rowboat', 'motorboat',
  'speedboat', 'yacht', 'cruiser', 'freighter', 'barge', 'tugboat', 'trawler', 'galleon', 'catamaran', 'hovercraft',
  'jet', 'glider', 'biplane', 'seaplane', 'blimp', 'zeppelin', 'spaceship', 'shuttle', 'capsule', 'rover',
  'parachute', 'paraglider', 'snowmobile', 'moped', 'unicycle', 'stroller', 'wheelchair', 'segway', 'surfboard', 'paddleboard',
  'tire', 'bumper', 'windshield', 'headlight', 'mirror', 'horn', 'pedal', 'brake', 'clutch', 'steering',
  'exhaust', 'muffler', 'dashboard', 'trunk', 'hood', 'fender', 'rudder', 'propeller', 'sail', 'mast',
  'oar', 'paddle', 'anchor', 'buoy', 'lifeboat', 'cockpit', 'fuselage', 'wing', 'tail', 'cabin',

  // =========================================================================
  // MUSIC, ART, SPORTS & PLAY (single-word)
  // =========================================================================
  'guitar', 'piano', 'violin', 'drum', 'flute', 'trumpet', 'bell', 'whistle', 'song', 'melody',
  'concert', 'soccer', 'basketball', 'tennis', 'baseball', 'football', 'hockey', 'golf', 'boxing', 'swimming',
  'running', 'cycling', 'skiing', 'skating', 'surfing', 'climbing', 'dancing', 'chess', 'checkers', 'domino',
  'dice', 'cello', 'viola', 'harp', 'banjo', 'ukulele', 'mandolin', 'sitar', 'saxophone', 'clarinet',
  'oboe', 'bassoon', 'trombone', 'tuba', 'horn', 'harmonica', 'accordion', 'bagpipe', 'xylophone', 'marimba',
  'cymbal', 'tambourine', 'bongo', 'gong', 'chime', 'organ', 'synthesizer', 'metronome', 'baton', 'choir',
  'orchestra', 'band', 'quartet', 'duet', 'solo', 'opera', 'ballet', 'symphony', 'ballad', 'anthem',
  'chorus', 'rhythm', 'tempo', 'chord', 'harmony', 'lyrics', 'album', 'encore', 'stage', 'spotlight',
  'curtain', 'script', 'comedy', 'tragedy', 'drama', 'musical', 'cinema', 'cartoon', 'sculpture', 'painting',
  'drawing', 'sketch', 'mural', 'mosaic', 'collage', 'origami', 'pottery', 'ceramic', 'carving', 'engraving',
  'poem', 'novel', 'fable', 'myth', 'legend', 'riddle', 'joke', 'comic', 'volleyball', 'badminton',
  'rugby', 'cricket', 'lacrosse', 'softball', 'bowling', 'archery', 'fencing', 'wrestling', 'judo', 'karate',
  'gymnastics', 'rowing', 'sailing', 'diving', 'snorkeling', 'kayaking', 'fishing', 'hiking', 'camping', 'jogging',
  'sprinting', 'marathon', 'hurdle', 'relay', 'javelin', 'discus', 'pole', 'trampoline', 'darts', 'billiards',
  'snooker', 'poker', 'bingo', 'puzzle', 'jigsaw', 'crossword', 'sudoku', 'frisbee', 'boomerang',
  'marbles', 'hopscotch', 'seesaw', 'swing', 'slide', 'sandbox', 'carousel', 'pinata', 'confetti', 'fireworks',
  'racket', 'bat', 'club', 'stick', 'puck', 'shuttlecock', 'hoop', 'net', 'goal', 'scoreboard',

  // =========================================================================
  // PEOPLE, JOBS & CHARACTERS (single-word)
  // =========================================================================
  'pirate', 'ninja', 'wizard', 'witch', 'dragon', 'unicorn', 'mermaid', 'ghost', 'zombie', 'vampire',
  'angel', 'knight', 'king', 'queen', 'prince', 'princess', 'soldier', 'doctor', 'nurse', 'teacher',
  'student', 'chef', 'baker', 'farmer', 'fisherman', 'pilot', 'sailor', 'captain', 'artist', 'singer',
  'dancer', 'actor', 'clown', 'magician', 'detective', 'firefighter', 'police', 'carpenter', 'plumber', 'barber',
  'scientist', 'librarian', 'driver', 'mother', 'father', 'brother', 'sister', 'baby', 'child', 'friend',
  'neighbor', 'treasure', 'dentist', 'surgeon', 'vet', 'pharmacist', 'paramedic', 'therapist', 'professor', 'tutor',
  'principal', 'coach', 'referee', 'umpire', 'athlete', 'boxer', 'swimmer', 'runner', 'cyclist', 'skier',
  'surfer', 'climber', 'jockey', 'golfer', 'archer', 'gardener', 'florist', 'forester', 'rancher', 'shepherd',
  'butcher', 'grocer', 'waiter', 'barista', 'bartender', 'sommelier', 'tailor', 'cobbler', 'jeweler', 'blacksmith',
  'mason', 'electrician', 'mechanic', 'welder', 'painter', 'sculptor', 'potter', 'weaver', 'architect', 'engineer',
  'programmer', 'designer', 'photographer', 'journalist', 'reporter', 'editor', 'author', 'poet', 'composer', 'conductor',
  'musician', 'drummer', 'guitarist', 'pianist', 'violinist', 'comedian', 'acrobat', 'juggler', 'mime', 'puppeteer',
  'director', 'producer', 'lawyer', 'judge', 'mayor', 'senator', 'president', 'governor', 'diplomat', 'ambassador',
  'sheriff', 'ranger', 'guard', 'lifeguard', 'spy', 'astronaut', 'explorer', 'pioneer', 'archaeologist', 'historian',
  'astronomer', 'biologist', 'chemist', 'physicist', 'geologist', 'botanist', 'zoologist', 'accountant', 'banker', 'cashier',
  'clerk', 'secretary', 'receptionist', 'manager', 'founder', 'merchant', 'vendor', 'peddler', 'auctioneer', 'courier',
  'mailman', 'porter', 'janitor', 'butler', 'maid', 'nanny', 'babysitter', 'chauffeur', 'steward', 'conductor',
  'monk', 'priest', 'nun', 'bishop', 'druid', 'elf', 'dwarf', 'goblin', 'troll', 'ogre',
  'giant', 'fairy', 'pixie', 'genie', 'phoenix', 'griffin', 'centaur', 'sphinx', 'werewolf', 'mummy',
  'skeleton', 'cyborg', 'alien', 'martian', 'cowboy', 'bandit', 'outlaw', 'samurai', 'viking', 'gladiator',
  'pharaoh', 'emperor', 'empress', 'duke', 'duchess', 'baron', 'jester', 'bard', 'blacksmith', 'alchemist',
  'grandmother', 'grandfather', 'aunt', 'uncle', 'cousin', 'niece', 'nephew', 'twin', 'bride', 'groom',
  'guest', 'host', 'tourist', 'traveler', 'commuter', 'passenger', 'pedestrian', 'spectator', 'audience', 'crowd',

  // =========================================================================
  // CONCEPTS, EVENTS, SCIENCE & TIME (single-word)
  // =========================================================================
  'birthday', 'wedding', 'anniversary', 'graduation', 'holiday', 'festival', 'parade', 'carnival', 'picnic', 'barbecue',
  'banquet', 'feast', 'party', 'reunion', 'funeral', 'ceremony', 'auction', 'election', 'debate', 'trial',
  'verdict', 'treaty', 'truce', 'battle', 'siege', 'voyage', 'expedition', 'safari', 'cruise', 'vacation',
  'adventure', 'mystery', 'secret', 'clue', 'alibi', 'motive', 'evidence', 'witness', 'suspect', 'miracle',
  'magic', 'spell', 'curse', 'wish', 'prophecy', 'fortune', 'destiny', 'luck', 'chance', 'gamble',
  'dream', 'nightmare', 'memory', 'thought', 'idea', 'theory', 'formula', 'equation', 'experiment', 'discovery',
  'invention', 'patent', 'blueprint', 'prototype', 'algorithm', 'password', 'signal', 'code', 'cipher', 'message',
  'rumor', 'gossip', 'promise', 'oath', 'vow', 'bet', 'bargain', 'deal', 'trade', 'debt',
  'loan', 'profit', 'salary', 'wage', 'tax', 'budget', 'savings', 'wealth', 'poverty', 'charity',
  'justice', 'freedom', 'peace', 'harmony', 'chaos', 'panic', 'courage', 'bravery', 'fear', 'hope',
  'joy', 'grief', 'anger', 'envy', 'pride', 'shame', 'guilt', 'trust', 'doubt', 'faith',
  'love', 'friendship', 'loyalty', 'betrayal', 'revenge', 'mercy', 'patience', 'wisdom', 'genius', 'talent',
  'skill', 'habit', 'routine', 'tradition', 'culture', 'language', 'accent', 'dialect', 'alphabet', 'grammar',
  'sentence', 'chapter', 'prologue', 'epilogue', 'title', 'index', 'glossary', 'caption', 'headline', 'quote',
  'shadow', 'reflection', 'echo', 'silence', 'whisper', 'shout', 'laughter', 'applause', 'cheer', 'sigh',
  'yawn', 'sneeze', 'cough', 'hiccup', 'snore', 'heartbeat', 'footprint', 'fingerprint', 'silhouette', 'mirage',
  'morning', 'noon', 'afternoon', 'evening', 'dusk', 'twilight', 'midnight', 'dawn', 'spring', 'summer',
  'autumn', 'winter', 'season', 'century', 'decade', 'calendar', 'schedule', 'deadline', 'countdown', 'century',
  'atom', 'molecule', 'electron', 'proton', 'neutron', 'photon', 'laser', 'magnet', 'current', 'voltage',
  'friction', 'momentum', 'inertia', 'pendulum', 'spectrum', 'wavelength', 'frequency', 'radiation', 'fossil', 'mineral',
  'bacteria', 'virus', 'fungus', 'enzyme', 'protein', 'vitamin', 'calorie', 'vaccine', 'antidote', 'allergy',
  'fever', 'headache', 'bruise', 'sprain', 'fracture', 'sunburn', 'frostbite', 'insomnia', 'vertigo', 'amnesia',

  // =========================================================================
  // EVERYDAY 2-WORD COMMON NOUNS (concrete, universally recognizable)
  // =========================================================================
  // Clothing & gear
  'rain boot', 'snow boot', 'hiking boot', 'cowboy boot', 'combat boot', 'running shoe', 'dress shoe', 'ballet shoe',
  'tennis shoe', 'bowling shoe', 'high heel', 'flip flop', 'swim trunk', 'life jacket', 'leather jacket', 'denim jacket',
  'rain coat', 'trench coat', 'lab coat', 'winter coat', 'bow tie', 'neck tie', 'hair tie', 'baseball cap',
  'swim cap', 'shower cap', 'sun hat', 'cowboy hat', 'top hat', 'hard hat', 'chef hat', 'party hat',
  'straw hat', 'knit hat', 'bucket hat', 'santa hat', 'sun visor', 'eye patch', 'face mask', 'ski mask',
  'gas mask', 'sleep mask', 'wedding dress', 'prom dress', 'wedding ring', 'class ring', 'mood ring', 'key ring',
  'pocket watch', 'wrist watch', 'smart watch', 'stop watch', 'oven mitt', 'baseball glove', 'boxing glove', 'rubber glove',
  'winter glove', 'seat belt', 'tool belt', 'black belt', 'money belt', 'safety pin', 'bobby pin', 'hair clip',
  'tie clip', 'paper clip', 'clothes pin', 'fanny pack', 'sleeping bag', 'duffel bag', 'tote bag', 'shopping bag',
  'trash bag', 'tea bag', 'bean bag', 'punching bag', 'ice pack', 'heat pack', 'first aid', 'sun screen',
  'lip balm', 'hand soap', 'dish soap', 'bar soap', 'bath bomb', 'bath salt', 'dental floss', 'mouth wash',
  'hair brush', 'tooth brush', 'tooth paste', 'nail polish', 'nail file', 'nail clipper', 'hair dryer', 'curling iron',
  'flat iron', 'shaving cream', 'razor blade', 'cotton swab', 'cotton ball', 'tissue box', 'toilet paper', 'paper towel',

  // Food & drink (2-word)
  'ice cream', 'sour cream', 'whipped cream', 'cream cheese', 'cottage cheese', 'blue cheese', 'goat cheese', 'swiss cheese',
  'grilled cheese', 'mac and cheese', 'peanut butter', 'almond butter', 'apple butter', 'cocoa butter', 'maple syrup', 'corn syrup',
  'olive oil', 'coconut oil', 'vegetable oil', 'soy sauce', 'hot sauce', 'tomato sauce', 'apple sauce', 'tartar sauce',
  'barbecue sauce', 'salad dressing', 'brown sugar', 'powdered sugar', 'cotton candy', 'rock candy', 'candy cane', 'candy corn',
  'gummy bear', 'jelly bean', 'chocolate chip', 'chocolate bar', 'chocolate milk', 'hot chocolate', 'iced coffee', 'iced tea',
  'green tea', 'black tea', 'herbal tea', 'orange juice', 'apple juice', 'grape juice', 'lemon juice', 'tomato juice',
  'fruit punch', 'root beer', 'ginger ale', 'sparkling water', 'mineral water', 'tap water', 'ice cube', 'ice pop',
  'snow cone', 'milk shake', 'fruit salad', 'potato salad', 'egg salad', 'tuna salad', 'chicken soup', 'tomato soup',
  'clam chowder', 'french fries', 'mashed potato', 'baked potato', 'sweet potato', 'hash brown', 'onion ring', 'spring roll',
  'egg roll', 'sushi roll', 'cinnamon roll', 'dinner roll', 'garlic bread', 'banana bread', 'corn bread', 'ginger bread',
  'french toast', 'hot dog', 'corn dog', 'chicken wing', 'chicken nugget', 'fish stick', 'crab cake', 'meat loaf',
  'pork chop', 'lamb chop', 'beef jerky', 'beef stew', 'pot roast', 'prime rib', 'fried rice', 'brown rice',
  'white rice', 'fried egg', 'boiled egg', 'scrambled egg', 'deviled egg', 'poached egg', 'oat meal', 'corn flakes',
  'rice cake', 'cheese cake', 'carrot cake', 'coffee cake', 'pound cake', 'cup cake', 'birthday cake', 'wedding cake',
  'apple pie', 'pumpkin pie', 'cherry pie', 'pecan pie', 'lemon pie', 'pot pie', 'pizza pie', 'cookie dough',
  'fortune cookie', 'sugar cookie', 'oatmeal cookie', 'graham cracker', 'cheese cracker', 'tortilla chip', 'potato chip', 'trail mix',
  'granola bar', 'energy bar', 'protein shake', 'green bean', 'black bean', 'kidney bean', 'coffee bean', 'cocoa bean',
  'bell pepper', 'chili pepper', 'black pepper', 'red onion', 'green onion', 'cherry tomato', 'pine nut', 'cashew nut',
  'brazil nut', 'bay leaf', 'mint leaf', 'sea salt', 'baking soda', 'baking powder', 'whipping cream', 'heavy cream',

  // Home, furniture & objects (2-word)
  'alarm clock', 'wall clock', 'grandmother clock', 'cuckoo clock', 'ceiling fan', 'box fan', 'desk lamp', 'floor lamp',
  'lava lamp', 'heat lamp', 'oil lamp', 'street lamp', 'light bulb', 'light switch', 'power strip', 'extension cord',
  'phone charger', 'solar panel', 'smoke detector', 'door bell', 'door mat', 'door knob', 'door stop', 'window sill',
  'window blind', 'shower curtain', 'bath mat', 'throw pillow', 'throw blanket', 'electric blanket', 'bunk bed', 'water bed',
  'sofa bed', 'air mattress', 'coffee table', 'dining table', 'picnic table', 'end table', 'folding table', 'pool table',
  'rocking chair', 'folding chair', 'beach chair', 'office chair', 'high chair', 'beanbag chair', 'bar stool', 'step stool',
  'foot stool', 'book shelf', 'shoe rack', 'coat rack', 'towel rack', 'spice rack', 'wine rack', 'dish rack',
  'filing cabinet', 'medicine cabinet', 'china cabinet', 'night stand', 'music stand', 'coat hanger', 'ironing board', 'cutting board',
  'chopping board', 'cheese board', 'bulletin board', 'chalk board', 'white board', 'dart board', 'chess board', 'circuit board',
  'diving board', 'surf board', 'snow board', 'skate board', 'iron skillet', 'frying pan', 'baking pan', 'roasting pan',
  'muffin tin', 'cake pan', 'cookie sheet', 'baking sheet', 'rolling pin', 'measuring cup', 'measuring spoon', 'mixing bowl',
  'salad bowl', 'soup bowl', 'sugar bowl', 'coffee mug', 'travel mug', 'beer mug', 'wine glass', 'shot glass',
  'water bottle', 'baby bottle', 'spray bottle', 'thermos flask', 'tea kettle', 'tea pot', 'coffee pot', 'coffee maker',
  'rice cooker', 'slow cooker', 'pressure cooker', 'air fryer', 'deep fryer', 'food processor', 'hand mixer', 'stand mixer',
  'ice maker', 'water filter', 'can opener', 'bottle opener', 'wine opener', 'pizza cutter', 'cheese grater', 'potato peeler',
  'garlic press', 'citrus juicer', 'salad spinner', 'egg timer', 'kitchen timer', 'meat thermometer', 'ice tray', 'dish towel',
  'paper plate', 'plastic wrap', 'foil wrap', 'wax paper', 'parchment paper', 'trash can', 'recycling bin', 'laundry basket',
  'picnic basket', 'gift box', 'shoe box', 'lunch box', 'tool box', 'jewelry box', 'music box', 'mail box',
  'drop box', 'safe box', 'cash register', 'piggy bank', 'snow globe', 'magic wand', 'crystal ball', 'disco ball',
  'bowling ball', 'beach ball', 'tennis ball', 'soccer ball', 'golf ball', 'crystal vase', 'flower pot', 'watering can',
  'garden hose', 'lawn mower', 'leaf blower', 'snow shovel', 'dust pan', 'fly swatter', 'mouse trap', 'bug spray',
  'washing machine', 'drying machine', 'sewing machine', 'vending machine', 'slot machine', 'pinball machine', 'arcade machine', 'fax machine',
  'copy machine', 'coffee grinder', 'pencil sharpener', 'hole punch', 'staple remover', 'tape dispenser', 'rubber band', 'rubber stamp',
  'ink pad', 'sticky note', 'index card', 'flash card', 'business card', 'greeting card', 'birthday card', 'post card',
  'credit card', 'debit card', 'gift card', 'library card', 'report card', 'playing card', 'tarot card', 'trading card',
  'comic book', 'coloring book', 'picture book', 'cook book', 'text book', 'note book', 'sketch book', 'scrap book',
  'check book', 'phone book', 'year book', 'pocket knife', 'butter knife', 'steak knife', 'chef knife', 'swiss knife',
  'duct tape', 'masking tape', 'scotch tape', 'measuring tape', 'super glue', 'wood glue', 'hot glue', 'sand paper',
  'paint roller', 'paint brush', 'spray paint', 'tool kit', 'jumper cable', 'spare tire', 'car jack', 'tow rope',
  'jump rope', 'fishing rod', 'fishing net', 'fishing line', 'tackle box', 'bird cage', 'bird bath', 'bird house',
  'dog house', 'tree house', 'doll house', 'dog bed', 'cat tree', 'litter box', 'fish tank', 'fish bowl',
  'hamster wheel', 'pet carrier', 'scratching post', 'chew toy', 'squeaky toy', 'plush toy', 'action figure', 'board game',
  'card game', 'video game', 'jigsaw puzzle', 'crossword puzzle', 'magic trick', 'soap bubble', 'party favor', 'gift wrap',

  // Nature, animals & space (2-word)
  'polar bear', 'grizzly bear', 'black bear', 'panda bear', 'koala bear', 'teddy bear', 'sea lion', 'sea otter',
  'sea horse', 'sea turtle', 'sea urchin', 'sea gull', 'sea star', 'blue whale', 'killer whale', 'sperm whale',
  'humpback whale', 'hammerhead shark', 'tiger shark', 'whale shark', 'bull shark', 'clown fish', 'gold fish', 'star fish',
  'jelly fish', 'sword fish', 'cat fish', 'blow fish', 'flying fish', 'hermit crab', 'king crab', 'spider crab',
  'bald eagle', 'golden eagle', 'snowy owl', 'barn owl', 'screech owl', 'blue jay', 'red robin', 'king penguin',
  'emperor penguin', 'wood pecker', 'humming bird', 'mocking bird', 'love bird', 'guinea pig', 'field mouse', 'fruit bat',
  'vampire bat', 'red fox', 'arctic fox', 'gray wolf', 'mountain lion', 'snow leopard', 'clouded leopard', 'wild boar',
  'wild horse', 'race horse', 'water buffalo', 'honey bee', 'bumble bee', 'queen bee', 'fire ant', 'army ant',
  'praying mantis', 'walking stick', 'dung beetle', 'lady bug', 'fire fly', 'dragon fly', 'horse fly', 'fruit fly',
  'house fly', 'black widow', 'tarantula spider', 'earth worm', 'silk worm', 'glow worm', 'inch worm', 'bull frog',
  'tree frog', 'poison frog', 'garter snake', 'rattle snake', 'king cobra', 'coral snake', 'sea snake', 'snapping turtle',
  'box turtle', 'komodo dragon', 'bearded dragon', 'chameleon lizard', 'coral reef', 'sand dune', 'sand castle', 'sand bar',
  'tide pool', 'hot spring', 'salt flat', 'rain forest', 'cloud forest', 'pine forest', 'kelp forest', 'bamboo grove',
  'apple tree', 'oak tree', 'pine tree', 'palm tree', 'maple tree', 'willow tree', 'cherry tree', 'lemon tree',
  'olive tree', 'christmas tree', 'bonsai tree', 'rose bush', 'berry bush', 'poison ivy', 'venus flytrap', 'water lily',
  'tiger lily', 'sun flower', 'corn flower', 'wall flower', 'pine cone', 'maple leaf', 'palm frond', 'tree stump',
  'tree bark', 'tree trunk', 'tree branch', 'flower bed', 'flower pot', 'shooting star', 'falling star', 'north star',
  'black hole', 'solar flare', 'solar eclipse', 'lunar eclipse', 'full moon', 'new moon', 'half moon', 'harvest moon',
  'blood moon', 'blue moon', 'milky way', 'northern lights', 'acid rain', 'heat wave', 'cold front', 'dust storm',
  'sand storm', 'snow storm', 'ice storm', 'thunder storm', 'rain cloud', 'storm cloud', 'rain drop', 'snow flake',
  'snow bank', 'snow drift', 'snow man', 'snow ball', 'ice sheet', 'ice cap', 'ice age', 'tidal wave',
  'flash flood', 'forest fire', 'brush fire', 'camp fire', 'bon fire', 'lava flow', 'rock slide', 'mud slide',

  // Places, buildings & transport (2-word)
  'fire truck', 'dump truck', 'tow truck', 'pickup truck', 'monster truck', 'delivery truck', 'garbage truck', 'food truck',
  'ice cream', 'school bus', 'tour bus', 'city bus', 'shuttle bus', 'double decker', 'police car', 'race car',
  'sports car', 'patrol car', 'cable car', 'street car', 'bumper car', 'golf cart', 'shopping cart', 'food cart',
  'freight train', 'bullet train', 'steam train', 'subway train', 'passenger train', 'cargo ship', 'cruise ship', 'pirate ship',
  'ghost ship', 'war ship', 'space ship', 'rocket ship', 'speed boat', 'motor boat', 'sail boat', 'row boat',
  'fishing boat', 'house boat', 'life boat', 'tug boat', 'ferry boat', 'river boat', 'paddle boat', 'banana boat',
  'jet ski', 'water ski', 'snow mobile', 'dirt bike', 'mountain bike', 'road bike', 'motor bike', 'quad bike',
  'fighter jet', 'jumbo jet', 'private jet', 'cargo plane', 'paper plane', 'toy plane', 'glider plane',
  'ferris wheel', 'roller coaster', 'water slide', 'bumper boat', 'zip line', 'ski lift', 'chair lift',
  'bus stop', 'truck stop', 'pit stop', 'train station', 'subway station', 'police station', 'fire station', 'gas station',
  'space station', 'radio station', 'power plant', 'water tower', 'clock tower', 'bell tower', 'watch tower', 'radio tower',
  'parking lot', 'parking garage', 'parking meter', 'car wash', 'toll booth', 'phone booth', 'photo booth',
  'ticket booth', 'voting booth', 'coffee shop', 'flower shop', 'book shop', 'gift shop', 'candy shop', 'barber shop',
  'ice rink', 'bowling alley', 'movie theater', 'art gallery', 'art museum', 'wax museum', 'theme park',
  'water park', 'skate park', 'dog park', 'national park', 'trailer park', 'amusement park', 'town square', 'city hall',
  'post office', 'box office', 'front desk', 'waiting room', 'living room', 'dining room', 'guest room',
  'locker room', 'dressing room', 'fitting room', 'green room', 'break room', 'game room', 'laundry room', 'storage room',
  'emergency room', 'operating room', 'class room', 'ball room', 'throne room', 'boiler room', 'dark room', 'escape room',
  'front porch', 'back yard', 'front yard', 'side walk', 'cross walk', 'speed bump', 'dead end',
  'traffic light', 'stop sign', 'street sign', 'road map', 'exit ramp', 'draw bridge', 'foot bridge', 'rope bridge',
  'swimming pool', 'kiddie pool', 'wave pool', 'hot tub', 'steam room', 'tennis court', 'basketball court', 'food court',
  'golf course', 'race track', 'running track', 'soccer field', 'baseball field', 'football field', 'corn field', 'wheat field',
  'rice paddy', 'apple orchard', 'pumpkin patch', 'flower garden', 'rock garden', 'rose garden', 'botanical garden', 'zoo cage',

  // Sports, music, games, people & everyday concepts (2-word)
  'table tennis', 'ice hockey', 'field hockey', 'ice skating', 'roller skating', 'figure skating', 'speed skating', 'rock climbing',
  'wall climbing', 'mountain climbing', 'sky diving', 'scuba diving', 'deep diving', 'bungee jumping', 'pole vault', 'long jump',
  'high jump', 'triple jump', 'shot put', 'dodge ball', 'kick ball', 'hand ball', 'paint ball',
  'water polo', 'horse racing', 'car racing', 'drag racing', 'relay race', 'sack race', 'obstacle course',
  'mini golf', 'disc golf', 'martial arts', 'arm wrestling', 'thumb war', 'pillow fight', 'snowball fight', 'water fight',
  'musical chairs', 'hot potato', 'jump rope', 'hop scotch', 'hula hoop', 'electric guitar', 'acoustic guitar',
  'bass guitar', 'grand piano', 'upright piano', 'drum kit', 'drum stick', 'snare drum', 'bass drum', 'french horn',
  'music box', 'music note', 'sheet music', 'record player', 'tape player', 'radio show', 'talk show', 'game show',
  'talent show', 'magic show', 'puppet show', 'fashion show', 'light show', 'rock band', 'jazz band', 'marching band',
  'boy band', 'brass band', 'rock star', 'pop star', 'movie star', 'film crew', 'stage crew', 'stunt double',
  'tour guide', 'flight attendant', 'bus driver', 'taxi driver', 'truck driver', 'race driver', 'news anchor', 'weather man',
  'mail carrier', 'postal worker', 'fire fighter', 'police officer', 'security guard', 'crossing guard', 'park ranger', 'forest ranger',
  'coast guard', 'life guard', 'camp counselor', 'school teacher', 'head teacher', 'music teacher', 'art teacher', 'swim coach',
  'head chef', 'pastry chef', 'sushi chef', 'sous chef', 'line cook', 'pizza delivery', 'dog walker', 'pet sitter',
  'baby sitter', 'house sitter', 'hair stylist', 'makeup artist', 'tattoo artist', 'street artist', 'voice actor', 'stage actor',
  'private eye', 'secret agent', 'double agent', 'mad scientist', 'tooth fairy', 'easter bunny', 'gingerbread man',
  'straw man', 'tin man', 'snow queen', 'ice queen', 'prom queen', 'drama queen', 'class clown', 'couch potato',
  'early bird', 'night owl', 'book worm', 'busy bee', 'lone wolf', 'dark horse', 'under dog', 'top dog',
  'april fools', 'new year', 'leap year', 'time zone', 'time capsule', 'time machine', 'wish list', 'bucket list',
  'guest list', 'shopping list', 'blind date', 'first date', 'play date', 'rain check', 'blank check', 'gold rush',
  'rush hour', 'happy hour', 'lunch break', 'coffee break', 'spring break', 'summer camp', 'day camp', 'boot camp',
  'road trip', 'field trip', 'day trip', 'round trip', 'honeymoon trip', 'treasure hunt', 'scavenger hunt', 'easter egg',
  'surprise party', 'slumber party', 'pool party', 'tea party', 'block party', 'dinner party', 'costume party', 'house party',
  'garage sale', 'yard sale', 'bake sale', 'flea market', 'farmers market', 'night market', 'black market', 'stock market',
  'blood test', 'eye test', 'pop quiz', 'final exam', 'spelling bee', 'science fair', 'book fair', 'county fair',
  'state fair', 'art fair', 'job fair', 'world record', 'gold medal', 'silver medal', 'bronze medal', 'first prize',
  'grand prize', 'booby prize', 'door prize', 'lucky charm', 'wishing well', 'magic carpet', 'flying saucer',
  'treasure chest', 'treasure map', 'pirate flag', 'white flag', 'red flag', 'green light', 'red carpet', 'silver lining',
  'ice breaker', 'mind reader', 'palm reader', 'fortune teller', 'time bomb', 'smoke bomb', 'stink bomb', 'water balloon',
  'paper airplane', 'paper lantern', 'paper boat', 'paper hat', 'sand timer', 'egg hunt', 'corn maze', 'haunted house',
  'fun house', 'mirror maze', 'echo chamber', 'secret passage', 'trap door', 'hidden door', 'magic mirror', 'magnifying glass',
];

// De-duplicate defensively (including collapsed-space duplicates like
// "goldfish" vs "gold fish") while keeping order stable. Allows 1-word or
// 2-word lowercase English nouns (max 24 chars).
export const WORDS = (() => {
  const seenFlat = new Set();
  const out = [];
  for (const raw of [...WORD_BANK, ...EXTRA_SINGLE_WORDS]) {
    if (typeof raw !== 'string') continue;
    const w = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (w.length < 2 || w.length > 24 || !/^[a-z]+( [a-z]+)?$/.test(w)) continue;
    if (RARE_OR_EXCLUDED.has(w)) continue;
    const flat = w.replace(/ /g, '');
    if (seenFlat.has(flat)) continue;
    seenFlat.add(flat);
    out.push(w);
  }
  return out;
})();

// Balanced, fixed 500-word calibration anchor set (decoupled from total
// playable pool size): starts with the 240 domain-balanced CORE_ANCHORS and
// fills to 500 by sampling evenly across all single-word everyday nouns.
export const ANCHOR_TARGET_COUNT = 500;
export const CALIBRATION_ANCHORS = Object.freeze((() => {
  const out = [];
  const seen = new Set();
  for (const w of CORE_ANCHORS) {
    if (typeof w === 'string' && /^[a-z]+$/.test(w) && !seen.has(w)) {
      seen.add(w);
      out.push(w);
    }
  }
  const singlePool = WORDS.filter((w) => /^[a-z]+$/.test(w) && !seen.has(w));
  const need = Math.max(0, ANCHOR_TARGET_COUNT - out.length);
  if (need > 0 && singlePool.length > 0) {
    // Even stride across the ordered domain sections keeps category balance.
    const step = singlePool.length / Math.min(need, singlePool.length);
    for (let i = 0; i < need && i < singlePool.length; i++) {
      const w = singlePool[Math.min(singlePool.length - 1, Math.floor(i * step))];
      if (!seen.has(w)) {
        seen.add(w);
        out.push(w);
      }
    }
    for (const w of singlePool) {
      if (out.length >= ANCHOR_TARGET_COUNT) break;
      if (!seen.has(w)) {
        seen.add(w);
        out.push(w);
      }
    }
  }
  return out.slice(0, ANCHOR_TARGET_COUNT);
})());
