// Hidden Word — word bank.
// A curated list of common English nouns (no proper nouns) used for:
//  - the 5-word envelopes setters pick their hidden word from, and
//  - the reference vocabulary that calibrates AI similarity percentages
//    (see src/similarity.js — a clue's score is its percentile against this list).
// Keep everything lowercase, single-word and family-friendly.

export const WORD_BANK = [
  // Animals
  'dog', 'cat', 'elephant', 'tiger', 'lion', 'leopard', 'cheetah', 'rabbit', 'horse', 'pony',
  'cow', 'bull', 'pig', 'sheep', 'goat', 'duck', 'chicken', 'rooster', 'turkey', 'owl',
  'eagle', 'falcon', 'penguin', 'flamingo', 'parrot', 'peacock', 'swan', 'crow', 'pigeon', 'sparrow',
  'shark', 'whale', 'dolphin', 'octopus', 'jellyfish', 'crab', 'lobster', 'seahorse', 'starfish', 'turtle',
  'frog', 'toad', 'snake', 'lizard', 'crocodile', 'alligator', 'tortoise', 'gecko', 'salamander', 'newt',
  'bear', 'wolf', 'fox', 'deer', 'moose', 'elk', 'bison', 'buffalo', 'camel', 'giraffe',
  'zebra', 'kangaroo', 'koala', 'panda', 'monkey', 'gorilla', 'chimpanzee', 'lemur', 'sloth', 'raccoon',
  'squirrel', 'chipmunk', 'beaver', 'otter', 'hedgehog', 'porcupine', 'bat', 'mole', 'mouse', 'rat',
  'hamster', 'gerbil', 'ferret', 'skunk', 'badger', 'hyena', 'rhinoceros', 'hippopotamus', 'antelope', 'gazelle',
  'bumblebee', 'bee', 'wasp', 'ant', 'termite', 'beetle', 'ladybug', 'butterfly', 'moth', 'dragonfly',
  'spider', 'scorpion', 'centipede', 'snail', 'slug', 'worm', 'caterpillar', 'cricket', 'grasshopper', 'mosquito',
  'firefly', 'cockroach', 'mantis', 'earthworm', 'hedgehog',

  // Food & drink
  'apple', 'banana', 'orange', 'lemon', 'lime', 'grape', 'strawberry', 'blueberry', 'raspberry', 'blackberry',
  'cherry', 'peach', 'pear', 'plum', 'apricot', 'melon', 'watermelon', 'pineapple', 'mango', 'papaya',
  'kiwi', 'coconut', 'avocado', 'pomegranate', 'fig', 'date', 'bread', 'bagel', 'croissant', 'pretzel',
  'butter', 'cheese', 'milk', 'cream', 'yogurt', 'egg', 'rice', 'pasta', 'spaghetti', 'noodle',
  'pizza', 'soup', 'salad', 'sandwich', 'burger', 'taco', 'burrito', 'pancake', 'waffle', 'omelet',
  'cake', 'cookie', 'biscuit', 'pie', 'donut', 'muffin', 'cupcake', 'brownie', 'chocolate', 'candy',
  'honey', 'sugar', 'salt', 'pepper', 'oil', 'vinegar', 'flour', 'sauce', 'jam', 'soup',
  'coffee', 'tea', 'juice', 'water', 'wine', 'beer', 'lemonade', 'smoothie', 'milkshake', 'soda',
  'popcorn', 'cereal', 'oatmeal', 'tofu', 'bacon', 'sausage', 'steak', 'roast', 'stew', 'curry',
  'pickle', 'olive', 'mushroom', 'onion', 'garlic', 'potato', 'tomato', 'carrot', 'broccoli', 'cauliflower',
  'spinach', 'lettuce', 'cabbage', 'pepper', 'zucchini', 'pumpkin', 'corn', 'pea', 'bean', 'lentil',
  'peanut', 'almond', 'walnut', 'cashew', 'pistachio', 'hazelnut',

  // Nature & weather
  'mountain', 'hill', 'valley', 'canyon', 'cliff', 'volcano', 'glacier', 'waterfall', 'river', 'stream',
  'lake', 'pond', 'ocean', 'sea', 'beach', 'coast', 'shore', 'island', 'reef', 'bay',
  'forest', 'jungle', 'woods', 'meadow', 'prairie', 'desert', 'swamp', 'marsh', 'cave', 'tunnel',
  'storm', 'thunder', 'lightning', 'rain', 'snow', 'hail', 'sleet', 'wind', 'breeze', 'cloud',
  'fog', 'mist', 'rainbow', 'sunrise', 'sunset', 'moon', 'star', 'planet', 'comet', 'galaxy',
  'meteor', 'eclipse', 'sky', 'sun', 'earth', 'sand', 'dirt', 'soil', 'mud', 'rock',
  'stone', 'pebble', 'boulder', 'crystal', 'diamond', 'gold', 'silver', 'iron', 'copper', 'marble',

  // Places & buildings
  'school', 'hospital', 'library', 'museum', 'castle', 'palace', 'temple', 'church', 'bridge', 'tunnel',
  'airport', 'station', 'harbor', 'dock', 'market', 'bakery', 'factory', 'farm', 'barn', 'garden',
  'park', 'zoo', 'aquarium', 'cinema', 'theater', 'stadium', 'hotel', 'restaurant', 'cafe', 'kitchen',
  'bedroom', 'bathroom', 'attic', 'basement', 'balcony', 'garage', 'lighthouse', 'windmill', 'pyramid', 'tower',
  'village', 'city', 'town', 'street', 'highway', 'sidewalk', 'plaza', 'fountain', 'bench', 'fence',

  // Home & objects
  'book', 'pencil', 'pen', 'paper', 'eraser', 'ruler', 'scissors', 'stapler', 'envelope', 'stamp',
  'map', 'globe', 'atlas', 'dictionary', 'newspaper', 'magazine', 'letter', 'postcard', 'diary', 'notebook',
  'key', 'lock', 'door', 'window', 'stairs', 'ladder', 'chair', 'table', 'desk', 'bed',
  'sofa', 'couch', 'cabinet', 'shelf', 'drawer', 'mirror', 'clock', 'watch', 'curtain', 'carpet',
  'rug', 'lamp', 'candles', 'candle', 'phone', 'camera', 'computer', 'keyboard', 'television', 'radio',
  'speaker', 'headphone', 'microphone', 'battery', 'charger', 'cable', 'plug', 'switch', 'button', 'umbrella',
  'backpack', 'suitcase', 'wallet', 'purse', 'glass', 'sunglasses', 'hammer', 'nail', 'screwdriver', 'screw',
  'wrench', 'saw', 'drill', 'shovel', 'rake', 'broom', 'bucket', 'rope', 'chain', 'needle',
  'thread', 'zipper', 'pillow', 'blanket', 'towel', 'soap', 'toothbrush', 'comb', 'plate', 'bowl',
  'spoon', 'fork', 'knife', 'cup', 'mug', 'bottle', 'kettle', 'pot', 'pan', 'oven',
  'fridge', 'toaster', 'blender', 'basket', 'box', 'crate', 'jar', 'can', 'bag', 'pocket',
  'envelope', 'ribbon', 'balloon', 'kite', 'puppet', 'toy', 'doll', 'puzzle', 'robot', 'ball',
  'bicycle', 'tricycle', 'skateboard', 'helmet', 'trophy', 'medal', 'crown', 'mask', 'costume', 'mirror',

  // Clothing & accessories
  'shirt', 'pants', 'dress', 'skirt', 'jacket', 'coat', 'sweater', 'hoodie', 'hat', 'cap',
  'scarf', 'glove', 'sock', 'shoe', 'boot', 'sandal', 'slipper', 'belt', 'tie', 'bowtie',
  'ring', 'necklace', 'bracelet', 'earring', 'brooch', 'apron', 'uniform', 'pajamas', 'swimsuit', 'raincoat',

  // Body
  'hand', 'foot', 'eye', 'ear', 'nose', 'mouth', 'tooth', 'tongue', 'hair', 'heart',
  'brain', 'bone', 'finger', 'thumb', 'knee', 'elbow', 'shoulder', 'neck', 'back', 'ankle',
  'wrist', 'cheek', 'forehead', 'chin', 'lip', 'eyebrow', 'eyelash', 'freckle', 'dimple', 'smile',

  // Transport
  'car', 'bus', 'train', 'tram', 'airplane', 'helicopter', 'boat', 'ship', 'submarine', 'bicycle',
  'motorcycle', 'scooter', 'truck', 'tractor', 'taxi', 'rocket', 'sled', 'canoe', 'ferry', 'sailboat',
  'yacht', 'ambulance', 'firetruck', 'wagon', 'cart', 'wheelbarrow', 'skis', 'skates', 'parachute', 'glider',

  // Music, sport & play
  'guitar', 'piano', 'violin', 'cello', 'harp', 'banjo', 'drum', 'flute', 'trumpet', 'saxophone',
  'harmonica', 'accordion', 'xylophone', 'bell', 'whistle', 'song', 'melody', 'rhythm', 'concert', 'orchestra',
  'soccer', 'basketball', 'tennis', 'baseball', 'football', 'hockey', 'golf', 'boxing', 'swimming', 'running',
  'cycling', 'skiing', 'skating', 'surfing', 'climbing', 'dancing', 'chess', 'checkers', 'domino', 'dice',

  // People, fantasy & idea nouns
  'pirate', 'ninja', 'wizard', 'witch', 'dragon', 'unicorn', 'mermaid', 'giant', 'dwarf', 'elf',
  'ghost', 'zombie', 'vampire', 'werewolf', 'angel', 'demon', 'knight', 'king', 'queen', 'prince',
  'princess', 'soldier', 'doctor', 'nurse', 'teacher', 'student', 'chef', 'baker', 'farmer', 'fisherman',
  'pilot', 'sailor', 'captain', 'artist', 'singer', 'dancer', 'actor', 'clown', 'magician', 'detective',
  'firefighter', 'police', 'carpenter', 'plumber', 'tailor', 'barber', 'librarian', 'scientist', 'inventor', 'explorer',
  'treasure', 'secret', 'puzzle', 'riddle', 'clue', 'hint', 'guess', 'word', 'story', 'dream',
  'wish', 'promise', 'memory', 'shadow', 'echo', 'silence', 'music', 'storm', 'danger', 'adventure',
];

// De-duplicate defensively while keeping order stable.
export const WORDS = [...new Set(WORD_BANK.filter((w) => typeof w === 'string' && /^[a-z]+$/.test(w)))];
