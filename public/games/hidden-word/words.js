// Hidden Word — word bank.
// A curated list of everyday, common English nouns (no proper nouns, no rare
// or trick words) used for:
//  - the 5-word envelopes setters pick their hidden word from, and
//  - the reference vocabulary that calibrates AI similarity percentages
//    (see src/similarity.js — a clue's score is its percentile against this list).
// Keep everything lowercase, single-word, concrete and family-friendly.

export const WORD_BANK = [
  // Animals
  'dog', 'cat', 'elephant', 'tiger', 'lion', 'rabbit', 'horse', 'cow', 'pig', 'sheep',
  'goat', 'duck', 'chicken', 'owl', 'eagle', 'penguin', 'parrot', 'swan', 'crow', 'pigeon',
  'shark', 'whale', 'dolphin', 'crab', 'turtle', 'frog', 'snake', 'lizard', 'crocodile', 'bear',
  'wolf', 'fox', 'deer', 'camel', 'kangaroo', 'koala', 'panda', 'gorilla', 'monkey', 'squirrel',
  'mouse', 'bee', 'ant', 'butterfly', 'spider', 'snail', 'worm', 'ladybug', 'moth', 'dragonfly',
  'grasshopper', 'hedgehog', 'otter', 'raccoon',

  // Food & drink
  'apple', 'banana', 'orange', 'lemon', 'grape', 'strawberry', 'cherry', 'peach', 'pear', 'plum',
  'watermelon', 'pineapple', 'mango', 'coconut', 'avocado', 'bread', 'bagel', 'cheese', 'butter', 'milk',
  'egg', 'rice', 'pasta', 'pizza', 'soup', 'salad', 'sandwich', 'burger', 'taco', 'burrito',
  'pancake', 'waffle', 'cake', 'cookie', 'pie', 'donut', 'chocolate', 'candy', 'honey', 'sugar',
  'salt', 'oil', 'flour', 'jam', 'coffee', 'tea', 'juice', 'water', 'soda', 'popcorn',
  'cereal', 'bacon', 'sausage', 'steak', 'pickle', 'onion', 'garlic', 'potato', 'tomato', 'carrot',
  'broccoli', 'corn', 'pea', 'bean', 'lettuce', 'cabbage', 'pumpkin', 'mushroom', 'olive', 'peanut',
  'almond', 'walnut', 'yogurt',

  // Nature & weather
  'mountain', 'hill', 'valley', 'cliff', 'volcano', 'waterfall', 'river', 'lake', 'pond', 'ocean',
  'sea', 'beach', 'coast', 'shore', 'island', 'forest', 'jungle', 'woods', 'desert', 'cave',
  'tunnel', 'storm', 'thunder', 'lightning', 'rain', 'snow', 'wind', 'cloud', 'fog', 'rainbow',
  'sunrise', 'sunset', 'moon', 'star', 'planet', 'sky', 'sun', 'earth', 'sand', 'dirt',
  'mud', 'rock', 'stone', 'gold', 'silver', 'diamond', 'iron', 'tree', 'flower', 'grass',
  'leaf', 'branch', 'plant', 'seed', 'bush', 'fruit',

  // Places & buildings
  'school', 'hospital', 'library', 'museum', 'castle', 'palace', 'church', 'bridge', 'airport', 'station',
  'market', 'bakery', 'factory', 'farm', 'barn', 'garden', 'park', 'zoo', 'cinema', 'theater',
  'stadium', 'hotel', 'restaurant', 'cafe', 'kitchen', 'bedroom', 'bathroom', 'attic', 'basement', 'balcony',
  'garage', 'tower', 'village', 'city', 'town', 'street', 'highway', 'sidewalk', 'fountain', 'bench',
  'fence', 'house', 'apartment', 'shop', 'store', 'office', 'playground',

  // Home & everyday objects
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
  'doll', 'robot', 'ball', 'helmet', 'trophy', 'medal', 'crown', 'mask', 'costume',

  // Clothing & accessories
  'shirt', 'pants', 'dress', 'skirt', 'jacket', 'coat', 'sweater', 'hoodie', 'hat', 'cap',
  'scarf', 'glove', 'sock', 'shoe', 'boot', 'sandal', 'slipper', 'belt', 'tie', 'ring',
  'necklace', 'bracelet', 'earring', 'apron', 'uniform', 'pajamas', 'swimsuit', 'raincoat',

  // Body
  'hand', 'foot', 'eye', 'ear', 'nose', 'mouth', 'tooth', 'tongue', 'hair', 'heart',
  'brain', 'bone', 'finger', 'thumb', 'knee', 'elbow', 'shoulder', 'neck', 'ankle', 'wrist',
  'cheek', 'chin', 'lip', 'forehead', 'eyebrow',

  // Transport
  'car', 'bus', 'train', 'van', 'tram', 'airplane', 'helicopter', 'boat', 'ship', 'submarine',
  'bicycle', 'motorcycle', 'scooter', 'skateboard', 'truck', 'tractor', 'taxi', 'rocket', 'canoe', 'ferry',
  'sailboat', 'ambulance', 'firetruck', 'wagon', 'cart', 'sled', 'tricycle', 'skates',

  // Music, sport & play
  'guitar', 'piano', 'violin', 'drum', 'flute', 'trumpet', 'bell', 'whistle', 'song', 'melody',
  'concert', 'soccer', 'basketball', 'tennis', 'baseball', 'football', 'hockey', 'golf', 'boxing', 'swimming',
  'running', 'cycling', 'skiing', 'skating', 'surfing', 'climbing', 'dancing', 'chess', 'checkers', 'domino',
  'dice',

  // People, jobs & characters
  'pirate', 'ninja', 'wizard', 'witch', 'dragon', 'unicorn', 'mermaid', 'ghost', 'zombie', 'vampire',
  'angel', 'knight', 'king', 'queen', 'prince', 'princess', 'soldier', 'doctor', 'nurse', 'teacher',
  'student', 'chef', 'baker', 'farmer', 'fisherman', 'pilot', 'sailor', 'captain', 'artist', 'singer',
  'dancer', 'actor', 'clown', 'magician', 'detective', 'firefighter', 'police', 'carpenter', 'plumber', 'barber',
  'scientist', 'librarian', 'driver', 'mother', 'father', 'brother', 'sister', 'baby', 'child', 'friend',
  'neighbor', 'treasure',
];

// De-duplicate defensively while keeping order stable.
export const WORDS = [...new Set(WORD_BANK.filter((w) => typeof w === 'string' && /^[a-z]+$/.test(w)))];
