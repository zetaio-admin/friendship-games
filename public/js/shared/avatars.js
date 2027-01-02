// Shared Animated Player Avatar Library (20 unique illustrated studio portraits).
// Isomorphic ES module: safe to import in both Node.js (server validation/defaults)
// and browser UIs (join picker, Green Room, TV lobby/podium, Host deck, and all 8 games).

// Balanced Fitzpatrick skin-tone palette (base, warm shadow, cheek blush)
const SKIN = {
  ebony:    { base: '#4A2B1B', shadow: '#371E11', blush: '#703528' },
  espresso: { base: '#6E4128', shadow: '#55301B', blush: '#944B3A' },
  chestnut: { base: '#965D36', shadow: '#794726', blush: '#BA6650' },
  tan:      { base: '#C68853', shadow: '#A86D3C', blush: '#DF836D' },
  olive:    { base: '#DFB07D', shadow: '#C2915E', blush: '#E78D79' },
  fair:     { base: '#F4CCB0', shadow: '#D9AA8B', blush: '#F0978B' },
};

export const AVATARS = [
  {
    id: 'av-01',
    name: 'Maya',
    gender: 'woman',
    skin: 'ebony',
    hair: '#1A1311',
    hairHi: '#342722',
    outfit: '#D9962B',
    outfitDark: '#9A6313',
    bgA: '#3B2814',
    bgB: '#18120D',
    accent: '#E6A83A',
    hairStyle: 'puffs',
    outfitStyle: 'blazer',
    eyes: 'warm',
    mouth: 'smile',
    acc: 'hoops',
    delay: '0.0s',
  },
  {
    id: 'av-02',
    name: 'Kenji',
    gender: 'man',
    skin: 'olive',
    hair: '#1A1D24',
    hairHi: '#353C4B',
    outfit: '#2C4E7E',
    outfitDark: '#1A3152',
    bgA: '#16273F',
    bgB: '#0E141E',
    accent: '#7BA7D9',
    hairStyle: 'swept',
    outfitStyle: 'bomber',
    eyes: 'sharp',
    mouth: 'smirk',
    acc: 'glasses-rect',
    delay: '0.7s',
  },
  {
    id: 'av-03',
    name: 'Zara',
    gender: 'woman',
    skin: 'tan',
    hair: '#1C5B48',
    hairHi: '#2E856B',
    outfit: '#24745B',
    outfitDark: '#164B3A',
    bgA: '#13352A',
    bgB: '#0D1714',
    accent: '#2FB37E',
    hairStyle: 'hijab',
    outfitStyle: 'collar',
    eyes: 'winged',
    mouth: 'smile',
    acc: 'pin',
    delay: '1.3s',
  },
  {
    id: 'av-04',
    name: 'Marcus',
    gender: 'man',
    skin: 'espresso',
    hair: '#181412',
    hairHi: '#322925',
    outfit: '#C9382E',
    outfitDark: '#87211A',
    bgA: '#3B1614',
    bgB: '#160E0D',
    accent: '#E03C31',
    hairStyle: 'fade',
    outfitStyle: 'hoodie',
    eyes: 'confident',
    mouth: 'grin',
    facialHair: 'beard-short',
    acc: 'headphones',
    delay: '0.4s',
  },
  {
    id: 'av-05',
    name: 'Chloe',
    gender: 'woman',
    skin: 'fair',
    hair: '#B84A24',
    hairHi: '#DE6C40',
    outfit: '#1E6F73',
    outfitDark: '#12494C',
    bgA: '#143336',
    bgB: '#0D1617',
    accent: '#38BDF8',
    hairStyle: 'bob-wavy',
    outfitStyle: 'turtleneck',
    eyes: 'bright',
    mouth: 'smile',
    freckles: true,
    acc: 'glasses-round',
    delay: '1.9s',
  },
  {
    id: 'av-06',
    name: 'Mateo',
    gender: 'man',
    skin: 'chestnut',
    hair: '#221712',
    hairHi: '#422D23',
    outfit: '#D97724',
    outfitDark: '#994E11',
    bgA: '#3B2312',
    bgB: '#17110D',
    accent: '#F59E0B',
    hairStyle: 'curly-taper',
    outfitStyle: 'camp',
    eyes: 'warm',
    mouth: 'grin',
    facialHair: 'stubble',
    acc: 'none',
    delay: '2.4s',
  },
  {
    id: 'av-07',
    name: 'Sora',
    gender: 'nonbinary',
    skin: 'olive',
    hair: '#A996D8',
    hairHi: '#D0C2F2',
    outfit: '#2C2738',
    outfitDark: '#191621',
    bgA: '#281F3D',
    bgB: '#120F1A',
    accent: '#A855F7',
    hairStyle: 'undercut',
    outfitStyle: 'turtleneck',
    eyes: 'sharp',
    mouth: 'smirk',
    acc: 'star-stud',
    delay: '1.1s',
  },
  {
    id: 'av-08',
    name: 'Amara',
    gender: 'woman',
    skin: 'ebony',
    hair: '#1A1311',
    hairHi: '#342722',
    outfit: '#D85A4A',
    outfitDark: '#9A382B',
    bgA: '#3D1C19',
    bgB: '#170E0D',
    accent: '#FB7185',
    hairStyle: 'braids',
    outfitStyle: 'blazer',
    eyes: 'winged',
    mouth: 'confident',
    acc: 'gold-cuffs',
    delay: '2.8s',
  },
  {
    id: 'av-09',
    name: 'Liam',
    gender: 'man',
    skin: 'fair',
    hair: '#B5894A',
    hairHi: '#D8AF70',
    outfit: '#2B6E4F',
    outfitDark: '#1A4833',
    bgA: '#143225',
    bgB: '#0D1612',
    accent: '#2FB37E',
    hairStyle: 'quiff',
    outfitStyle: 'crew',
    eyes: 'bright',
    mouth: 'smile',
    facialHair: 'stubble',
    acc: 'none',
    delay: '0.3s',
  },
  {
    id: 'av-10',
    name: 'Priya',
    gender: 'woman',
    skin: 'chestnut',
    hair: '#181417',
    hairHi: '#342B31',
    outfit: '#8E3B6B',
    outfitDark: '#5C2244',
    bgA: '#35172A',
    bgB: '#150D12',
    accent: '#EC4899',
    hairStyle: 'side-wave',
    outfitStyle: 'collar',
    eyes: 'winged',
    mouth: 'smile',
    acc: 'bindi-drops',
    delay: '1.6s',
  },
  {
    id: 'av-11',
    name: 'Devon',
    gender: 'man',
    skin: 'ebony',
    hair: '#1A1311',
    hairHi: '#3A2B24',
    outfit: '#B88424',
    outfitDark: '#7C5613',
    bgA: '#362712',
    bgB: '#15110B',
    accent: '#E6A83A',
    hairStyle: 'locs',
    outfitStyle: 'bomber',
    eyes: 'confident',
    mouth: 'smirk',
    facialHair: 'goatee',
    acc: 'shades',
    delay: '2.1s',
  },
  {
    id: 'av-12',
    name: 'Hana',
    gender: 'woman',
    skin: 'fair',
    hair: '#17171D',
    hairHi: '#333340',
    outfit: '#D8CFC0',
    outfitDark: '#A79D8E',
    bgA: '#3B181C',
    bgB: '#170E10',
    accent: '#E03C31',
    hairStyle: 'hime',
    outfitStyle: 'crew',
    eyes: 'bright',
    mouth: 'smile',
    acc: 'beret',
    delay: '0.9s',
  },
  {
    id: 'av-13',
    name: 'Tariq',
    gender: 'man',
    skin: 'tan',
    hair: '#1B1715',
    hairHi: '#38302C',
    outfit: '#2F5FA8',
    outfitDark: '#1E3F72',
    bgA: '#152946',
    bgB: '#0D131D',
    accent: '#60A5FA',
    hairStyle: 'thick-wave',
    outfitStyle: 'collar',
    eyes: 'sharp',
    mouth: 'confident',
    facialHair: 'beard-full',
    acc: 'none',
    delay: '3.1s',
  },
  {
    id: 'av-14',
    name: 'Elena',
    gender: 'woman',
    skin: 'olive',
    hair: '#2B1B14',
    hairHi: '#523428',
    outfit: '#B83333',
    outfitDark: '#7C1F1F',
    bgA: '#3B1719',
    bgB: '#160D0E',
    accent: '#F87171',
    hairStyle: 'big-curls',
    outfitStyle: 'blazer',
    eyes: 'winged',
    mouth: 'grin',
    acc: 'head-shades',
    delay: '1.5s',
  },
  {
    id: 'av-15',
    name: 'Noah',
    gender: 'man',
    skin: 'chestnut',
    hair: '#241B16',
    hairHi: '#3F3027',
    outfit: '#455466',
    outfitDark: '#2A3440',
    bgA: '#232C36',
    bgB: '#101418',
    accent: '#FBBF24',
    hairStyle: 'buzz',
    outfitStyle: 'hoodie',
    eyes: 'warm',
    mouth: 'grin',
    acc: 'beanie',
    delay: '2.6s',
  },
  {
    id: 'av-16',
    name: 'Yuki',
    gender: 'nonbinary',
    skin: 'fair',
    hair: '#1A2429',
    hairHi: '#2DD4BF',
    outfit: '#344054',
    outfitDark: '#1E2633',
    bgA: '#133236',
    bgB: '#0C1517',
    accent: '#2DD4BF',
    hairStyle: 'choppy-bob',
    outfitStyle: 'scarf',
    eyes: 'sharp',
    mouth: 'smirk',
    acc: 'glasses-round',
    delay: '0.5s',
  },
  {
    id: 'av-17',
    name: 'Nia',
    gender: 'woman',
    skin: 'espresso',
    hair: '#171210',
    hairHi: '#332824',
    outfit: '#269469',
    outfitDark: '#176245',
    bgA: '#133628',
    bgB: '#0C1612',
    accent: '#34D399',
    hairStyle: 'bantu',
    outfitStyle: 'bomber',
    eyes: 'bright',
    mouth: 'grin',
    acc: 'hoops',
    delay: '2.0s',
  },
  {
    id: 'av-18',
    name: 'Viktor',
    gender: 'man',
    skin: 'fair',
    hair: '#9EA5AE',
    hairHi: '#D3D9E0',
    outfit: '#262320',
    outfitDark: '#12100E',
    bgA: '#2D2823',
    bgB: '#12100E',
    accent: '#E6A83A',
    hairStyle: 'slick',
    outfitStyle: 'turtleneck',
    eyes: 'sharp',
    mouth: 'smirk',
    facialHair: 'mustache',
    acc: 'none',
    delay: '1.2s',
  },
  {
    id: 'av-19',
    name: 'Camila',
    gender: 'woman',
    skin: 'tan',
    hair: '#221510',
    hairHi: '#462C22',
    outfit: '#C95E38',
    outfitDark: '#8A3B1E',
    bgA: '#3B2016',
    bgB: '#160F0D',
    accent: '#FB923C',
    hairStyle: 'ponytail',
    outfitStyle: 'camp',
    eyes: 'warm',
    mouth: 'smile',
    acc: 'hoops',
    delay: '2.9s',
  },
  {
    id: 'av-20',
    name: 'Omar',
    gender: 'man',
    skin: 'espresso',
    hair: '#1A1311',
    hairHi: '#342723',
    outfit: '#B8782B',
    outfitDark: '#7D4F18',
    bgA: '#352414',
    bgB: '#15100C',
    accent: '#F59E0B',
    hairStyle: 'afro-top',
    outfitStyle: 'cardigan',
    eyes: 'warm',
    mouth: 'smile',
    facialHair: 'beard-short',
    acc: 'glasses-rect',
    delay: '0.8s',
  },
];

export const AVATAR_IDS = AVATARS.map((a) => a.id);
const AVATAR_BY_ID = new Map(AVATARS.map((a) => [a.id, a]));

export function isValidAvatarId(id) {
  return typeof id === 'string' && AVATAR_BY_ID.has(id);
}

export function normalizeAvatarId(id) {
  const s = String(id || '').trim().toLowerCase();
  return AVATAR_BY_ID.has(s) ? s : null;
}

export function avatarMeta(id) {
  return AVATAR_BY_ID.get(normalizeAvatarId(id)) || AVATARS[0];
}

export function defaultAvatarFor(seed) {
  const str = String(seed || 'whisoo');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return AVATARS[Math.abs(h) % AVATARS.length].id;
}

export function avatarFromRoom(room, target = {}) {
  if (!target) return defaultAvatarFor('whisoo');
  if (typeof target === 'string') {
    return room?.avatars?.[target] || room?.avatarsByName?.[target] || defaultAvatarFor(target);
  }
  const direct = normalizeAvatarId(target.avatar);
  if (direct) return direct;
  const pid = target.id || target.playerId || target.winnerId || null;
  if (pid && room?.avatars?.[pid]) return room.avatars[pid];
  const nm = target.name || target.playerName || target.actorName || '';
  if (nm && room?.avatarsByName?.[nm]) return room.avatarsByName[nm];
  return defaultAvatarFor(pid || nm);
}

export function randomAvatarId(exclude = []) {
  const skip = new Set(Array.isArray(exclude) ? exclude : []);
  const pool = AVATARS.filter((a) => !skip.has(a.id));
  const list = pool.length ? pool : AVATARS;
  return list[Math.floor(Math.random() * list.length)].id;
}

function escAttr(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHairBack(a) {
  const c = a.hair;
  const hi = a.hairHi;
  switch (a.hairStyle) {
    case 'puffs':
      return `<g class="wh-av-hair-bob">
        <circle cx="22" cy="24" r="15" fill="${c}"/>
        <circle cx="74" cy="24" r="15" fill="${c}"/>
        <path d="M16 18 Q22 12 29 17" stroke="${hi}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
        <path d="M67 17 Q74 12 80 18" stroke="${hi}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
        <circle cx="48" cy="36" r="24" fill="${c}"/>
      </g>`;
    case 'hijab':
      return `<path d="M20 46 C20 20 33 14 48 14 C63 14 76 20 76 46 L81 86 L15 86 Z" fill="${c}"/>
        <path d="M25 46 C25 24 35 18 48 18 C61 18 71 24 71 46" fill="none" stroke="${hi}" stroke-width="3" opacity="0.55"/>`;
    case 'bob-wavy':
      return `<path d="M21 44 C18 24 31 14 48 14 C65 14 78 24 75 44 C77 56 76 68 70 72 L26 72 C20 68 19 56 21 44 Z" fill="${c}"/>`;
    case 'braids':
      return `<g>
        <ellipse cx="48" cy="36" rx="25" ry="23" fill="${c}"/>
        <g class="wh-av-sway">
          <rect x="20" y="42" width="7" height="44" rx="3.5" fill="${c}"/>
          <rect x="26" y="46" width="6.5" height="40" rx="3.2" fill="${c}"/>
          <rect x="69" y="42" width="7" height="44" rx="3.5" fill="${c}"/>
          <rect x="63.5" y="46" width="6.5" height="40" rx="3.2" fill="${c}"/>
          <rect x="20.5" y="62" width="6" height="3.2" rx="1.2" fill="#E6A83A"/>
          <rect x="69.5" y="66" width="6" height="3.2" rx="1.2" fill="#E6A83A"/>
        </g>
      </g>`;
    case 'side-wave':
      return `<path d="M20 44 C19 22 32 13 48 13 C65 13 77 23 76 44 C77 58 75 74 68 80 L28 80 C21 73 19 58 20 44 Z" fill="${c}"/>`;
    case 'locs':
      return `<g>
        <rect x="21" y="34" width="7" height="42" rx="3.5" fill="${c}"/>
        <rect x="27" y="24" width="7" height="46" rx="3.5" fill="${c}"/>
        <rect x="68" y="34" width="7" height="42" rx="3.5" fill="${c}"/>
        <rect x="62" y="24" width="7" height="46" rx="3.5" fill="${c}"/>
        <ellipse cx="48" cy="30" rx="23" ry="18" fill="${c}"/>
      </g>`;
    case 'hime':
      return `<path d="M21 44 C20 22 32 14 48 14 C64 14 76 22 75 44 L75 74 L21 74 Z" fill="${c}"/>`;
    case 'big-curls':
      return `<g class="wh-av-hair-bob">
        <circle cx="24" cy="38" r="14" fill="${c}"/>
        <circle cx="72" cy="38" r="14" fill="${c}"/>
        <circle cx="24" cy="56" r="12" fill="${c}"/>
        <circle cx="72" cy="56" r="12" fill="${c}"/>
        <circle cx="34" cy="24" r="15" fill="${c}"/>
        <circle cx="62" cy="24" r="15" fill="${c}"/>
        <circle cx="48" cy="21" r="15" fill="${c}"/>
      </g>`;
    case 'choppy-bob':
      return `<path d="M22 44 C20 22 32 14 48 14 C64 14 76 22 74 44 L76 66 L66 64 L64 70 L32 70 L30 64 L20 66 Z" fill="${c}"/>
        <path d="M21 60 L29 64 L25 69 Z M75 60 L67 64 L71 69 Z" fill="${hi}"/>`;
    case 'bantu':
      return `<g class="wh-av-hair-bob">
        <circle cx="27" cy="24" r="9.5" fill="${c}"/><circle cx="48" cy="17" r="9.5" fill="${c}"/><circle cx="69" cy="24" r="9.5" fill="${c}"/>
        <circle cx="21" cy="38" r="8" fill="${c}"/><circle cx="75" cy="38" r="8" fill="${c}"/>
        <path d="M44 14 Q48 11 52 14" stroke="${hi}" stroke-width="2" fill="none" stroke-linecap="round"/>
      </g>`;
    case 'ponytail':
      return `<g>
        <path class="wh-av-sway" d="M62 20 C82 18 86 42 78 66 C74 56 71 44 65 36 Z" fill="${c}"/>
        <circle cx="48" cy="35" r="23" fill="${c}"/>
        <rect x="59" y="18" width="7" height="5" rx="2.5" fill="#E6A83A" transform="rotate(24 62 20)"/>
      </g>`;
    case 'afro-top':
      return `<g class="wh-av-hair-bob">
        <ellipse cx="48" cy="25" rx="23" ry="15" fill="${c}"/>
        <circle cx="32" cy="23" r="9" fill="${c}"/><circle cx="64" cy="23" r="9" fill="${c}"/><circle cx="48" cy="17" r="10" fill="${c}"/>
      </g>`;
    default:
      return '';
  }
}

function renderHairFront(a) {
  const c = a.hair;
  const hi = a.hairHi;
  switch (a.hairStyle) {
    case 'puffs':
      return `<path d="M26 39 C29 24 67 24 70 39 C64 31 32 31 26 39 Z" fill="${c}"/>`;
    case 'swept':
      return `<path d="M24 44 C22 21 36 13 51 14 C66 15 74 26 72 44 C68 32 60 27 49 28 C41 29 36 35 28 38 Z" fill="${c}"/>
        <path d="M36 22 Q49 17 62 24" stroke="${hi}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
    case 'hijab':
      return `<path d="M24 48 C26 65 36 74 48 74 C60 74 70 65 72 48 C72 68 62 82 48 82 C34 82 24 68 24 48 Z" fill="${c}"/>
        <path d="M27 36 C31 24 65 24 69 36 C63 29 33 29 27 36 Z" fill="${hi}" opacity="0.5"/>`;
    case 'fade':
      return `<path d="M26 39 C26 22 35 17 48 17 C61 17 70 22 70 39 C68 28 62 25 48 25 C34 25 28 28 26 39 Z" fill="${c}"/>
        <path d="M34 21 Q48 18 62 21" stroke="${hi}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    case 'bob-wavy':
      return `<path d="M24 42 C26 24 38 18 52 19 C64 20 71 28 72 42 C66 33 57 29 45 31 C36 32 30 37 24 42 Z" fill="${c}"/>
        <path d="M34 25 Q48 21 61 27" stroke="${hi}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
    case 'curly-taper':
      return `<g>
        <circle cx="33" cy="24" r="7.5" fill="${c}"/><circle cx="43" cy="20" r="8" fill="${c}"/><circle cx="54" cy="20" r="8" fill="${c}"/><circle cx="64" cy="25" r="7.5" fill="${c}"/>
        <circle cx="28" cy="31" r="5.5" fill="${c}"/><circle cx="68" cy="31" r="5.5" fill="${c}"/>
        <path d="M38 19 Q48 15 58 19" stroke="${hi}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      </g>`;
    case 'undercut':
      return `<path d="M25 40 C26 20 39 14 55 15 C67 16 74 26 72 39 C65 28 53 26 37 32 C31 34 28 38 25 40 Z" fill="${c}"/>
        <path d="M35 22 Q52 17 65 26" stroke="${hi}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    case 'braids':
      return `<path d="M26 39 C29 24 67 24 70 39 C62 30 34 30 26 39 Z" fill="${c}"/>
        <path d="M38 24 L48 29 L58 24" stroke="${hi}" stroke-width="1.6" fill="none" opacity="0.7"/>`;
    case 'quiff':
      return `<path d="M25 41 C24 23 36 14 52 13 C65 12 74 21 71 41 C67 30 58 27 44 27 C34 27 28 32 25 41 Z" fill="${c}"/>
        <path d="M34 21 Q50 15 64 20" stroke="${hi}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
    case 'side-wave':
      return `<path d="M24 44 C26 22 40 16 54 18 C66 20 72 30 72 44 C66 32 54 27 38 32 C31 34 27 39 24 44 Z" fill="${c}"/>`;
    case 'locs':
      return `<path d="M26 38 C28 24 40 19 48 19 C56 19 68 24 70 38 C63 29 55 27 48 27 C41 27 33 29 26 38 Z" fill="${c}"/>`;
    case 'hime':
      return `<path d="M25 36 C27 22 36 18 48 18 C60 18 69 22 71 36 L67 36 L66 31 L30 31 L29 36 Z" fill="${c}"/>
        <rect x="23" y="34" width="6" height="26" rx="2.5" fill="${c}"/>
        <rect x="67" y="34" width="6" height="26" rx="2.5" fill="${c}"/>`;
    case 'thick-wave':
      return `<path d="M25 41 C24 21 35 14 49 14 C63 14 72 22 71 41 C67 30 59 26 48 26 C37 26 29 30 25 41 Z" fill="${c}"/>
        <path d="M35 20 Q48 16 61 21" stroke="${hi}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
    case 'big-curls':
      return `<path d="M26 38 C29 25 40 22 48 24 C56 22 67 25 70 38 C63 31 55 29 48 30 C41 29 33 31 26 38 Z" fill="${c}"/>`;
    case 'buzz':
      return `<path d="M27 38 C28 24 37 19 48 19 C59 19 68 24 69 38 C65 30 58 28 48 28 C38 28 31 30 27 38 Z" fill="${c}"/>`;
    case 'choppy-bob':
      return `<path d="M24 41 C25 22 37 16 49 16 C62 16 71 23 72 41 C66 31 58 29 50 32 L45 27 L38 33 L33 28 C29 32 26 36 24 41 Z" fill="${c}"/>`;
    case 'bantu':
      return `<path d="M27 39 C30 26 66 26 69 39 C62 32 34 32 27 39 Z" fill="${c}"/>`;
    case 'slick':
      return `<path d="M25 41 C25 21 36 15 49 15 C63 15 71 22 71 41 C68 29 59 25 48 25 C37 25 28 29 25 41 Z" fill="${c}"/>
        <path d="M33 22 Q48 17 63 22" stroke="${hi}" stroke-width="3" fill="none" stroke-linecap="round"/>
        <path d="M38 26 Q48 23 58 26" stroke="${hi}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity="0.7"/>`;
    case 'ponytail':
      return `<path d="M26 40 C28 23 68 23 70 40 C62 30 34 30 26 40 Z" fill="${c}"/>
        <path d="M36 25 Q48 20 60 25" stroke="${hi}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    case 'afro-top':
      return `<path d="M27 38 C28 26 36 23 48 23 C60 23 68 26 69 38 C66 31 60 29 48 29 C36 29 30 31 27 38 Z" fill="${c}"/>`;
    default:
      return '';
  }
}

function renderOutfit(a) {
  const o = a.outfit;
  const od = a.outfitDark;
  switch (a.outfitStyle) {
    case 'blazer':
      return `<path d="M16 96 C17 77 30 70 48 70 C66 70 79 77 80 96 Z" fill="${o}"/>
        <path d="M39 70 L48 86 L57 70 Z" fill="#F4EFE4"/>
        <path d="M34 71 L43 89 L48 86 L39 70 Z M62 71 L53 89 L48 86 L57 70 Z" fill="${od}"/>`;
    case 'hoodie':
      return `<path d="M15 96 C16 76 30 69 48 69 C66 69 80 76 81 96 Z" fill="${o}"/>
        <path d="M34 70 Q48 80 62 70" fill="none" stroke="${od}" stroke-width="4" stroke-linecap="round"/>
        <line x1="42" y1="76" x2="42" y2="89" stroke="#F4EFE4" stroke-width="2" stroke-linecap="round"/>
        <line x1="54" y1="76" x2="54" y2="89" stroke="#F4EFE4" stroke-width="2" stroke-linecap="round"/>`;
    case 'turtleneck':
      return `<path d="M16 96 C17 77 30 70 48 70 C66 70 79 77 80 96 Z" fill="${o}"/>
        <rect x="38" y="65" width="20" height="12" rx="4" fill="${od}"/>`;
    case 'bomber':
      return `<path d="M15 96 C17 76 30 70 48 70 C66 70 79 76 81 96 Z" fill="${o}"/>
        <rect x="46.5" y="71" width="3" height="25" fill="${od}"/>
        <path d="M36 70 Q48 78 60 70" fill="none" stroke="${od}" stroke-width="3.5"/>`;
    case 'camp':
      return `<path d="M16 96 C17 77 30 70 48 70 C66 70 79 77 80 96 Z" fill="${o}"/>
        <path d="M37 70 L48 82 L59 70 L53 84 L48 80 L43 84 Z" fill="${od}"/>`;
    case 'scarf':
      return `<path d="M16 96 C17 77 30 70 48 70 C66 70 79 77 80 96 Z" fill="${o}"/>
        <rect x="32" y="68" width="32" height="10" rx="5" fill="#2DD4BF"/>
        <rect x="52" y="74" width="9" height="18" rx="4" fill="#14B8A6"/>`;
    case 'cardigan':
      return `<path d="M16 96 C17 77 30 70 48 70 C66 70 79 77 80 96 Z" fill="${o}"/>
        <path d="M40 70 L48 92 L56 70 Z" fill="#F4EFE4"/>
        <path d="M37 70 L47 92 M59 70 L49 92" stroke="${od}" stroke-width="3"/>`;
    default:
      return `<path d="M16 96 C17 77 30 70 48 70 C66 70 79 77 80 96 Z" fill="${o}"/>
        <path d="M36 70 Q48 80 60 70" fill="none" stroke="${od}" stroke-width="3" stroke-linecap="round"/>`;
  }
}

function renderEyes(a) {
  const browColor = a.hairStyle === 'hijab' ? '#2A1B14' : a.hair;
  const browY = a.eyes === 'sharp' ? 40 : 39.2;
  const lash = a.eyes === 'winged'
    ? `<path d="M31 46 L34 45 M65 46 L62 45" stroke="#14110F" stroke-width="1.8" stroke-linecap="round"/>`
    : '';
  return `<g class="wh-av-brows">
      <path d="M33 ${browY} Q38 ${browY - 2.2} 43 ${browY}" stroke="${browColor}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <path d="M53 ${browY} Q58 ${browY - 2.2} 63 ${browY}" stroke="${browColor}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    </g>
    <g class="wh-av-eyes">
      <ellipse cx="38.5" cy="46.5" rx="3.4" ry="3.6" fill="#161311"/>
      <ellipse cx="57.5" cy="46.5" rx="3.4" ry="3.6" fill="#161311"/>
      <circle cx="39.6" cy="45.3" r="1.15" fill="#FFFFFF"/>
      <circle cx="58.6" cy="45.3" r="1.15" fill="#FFFFFF"/>
      ${lash}
    </g>`;
}

function renderFacialHair(a) {
  const c = a.hair;
  if (a.facialHair === 'beard-full') {
    return `<path d="M29 52 C29 66 37 72 48 72 C59 72 67 66 67 52 C64 59 57 62 48 62 C39 62 32 59 29 52 Z" fill="${c}" opacity="0.92"/>`;
  }
  if (a.facialHair === 'beard-short') {
    return `<path d="M31 55 C32 66 39 70 48 70 C57 70 64 66 65 55 C61 61 55 64 48 64 C41 64 35 61 31 55 Z" fill="${c}" opacity="0.82"/>`;
  }
  if (a.facialHair === 'goatee') {
    return `<path d="M41 61 Q48 70 55 61 Q48 67 41 61 Z" fill="${c}" opacity="0.88"/>`;
  }
  if (a.facialHair === 'mustache') {
    return `<path d="M40 57 Q44 54 48 56 Q52 54 56 57 Q52 59 48 57.5 Q44 59 40 57 Z" fill="${c}"/>`;
  }
  if (a.facialHair === 'stubble') {
    return `<path d="M32 56 C33 65 40 69 48 69 C56 69 63 65 64 56 C60 61 54 64 48 64 C42 64 36 61 32 56 Z" fill="${c}" opacity="0.18"/>`;
  }
  return '';
}

function renderMouth(a) {
  if (a.mouth === 'grin') {
    return `<path d="M40.5 57.5 Q48 64.5 55.5 57.5 Z" fill="#FFFFFF"/>
      <path d="M40.5 57.5 Q48 64.5 55.5 57.5" fill="none" stroke="#3A1D19" stroke-width="1.5" stroke-linecap="round"/>`;
  }
  if (a.mouth === 'smirk') {
    return `<path d="M42.5 59 Q49 60.5 54.5 56.8" fill="none" stroke="#3A1D19" stroke-width="2" stroke-linecap="round"/>`;
  }
  if (a.mouth === 'confident') {
    return `<path d="M42 58 Q48 62.5 54 58" fill="none" stroke="#3A1D19" stroke-width="2" stroke-linecap="round"/>`;
  }
  return `<path d="M41.5 57.5 Q48 63 54.5 57.5" fill="none" stroke="#3A1D19" stroke-width="2" stroke-linecap="round"/>`;
}

function renderAccessory(a) {
  switch (a.acc) {
    case 'hoops':
      return `<g class="wh-av-sway">
        <circle cx="25.5" cy="55.5" r="4.2" fill="none" stroke="#E6A83A" stroke-width="2"/>
        <circle cx="70.5" cy="55.5" r="4.2" fill="none" stroke="#E6A83A" stroke-width="2"/>
      </g>`;
    case 'bindi-drops':
      return `<circle cx="48" cy="39.5" r="1.5" fill="#E03C31"/>
        <g class="wh-av-sway">
          <circle cx="26" cy="54.5" r="2.2" fill="#E6A83A"/>
          <circle cx="70" cy="54.5" r="2.2" fill="#E6A83A"/>
        </g>`;
    case 'star-stud':
      return `<circle cx="26.5" cy="53" r="2.1" fill="#F4EFE4" class="wh-av-pulse"/>`;
    case 'pin':
      return `<circle cx="57" cy="70" r="2.4" fill="#E6A83A" class="wh-av-pulse"/>`;
    case 'glasses-rect':
      return `<g>
        <rect x="31" y="42" width="14.5" height="9.5" rx="2.6" fill="rgba(255,255,255,0.1)" stroke="#1B1816" stroke-width="2"/>
        <rect x="50.5" y="42" width="14.5" height="9.5" rx="2.6" fill="rgba(255,255,255,0.1)" stroke="#1B1816" stroke-width="2"/>
        <line x1="45.5" y1="46.2" x2="50.5" y2="46.2" stroke="#1B1816" stroke-width="2"/>
        <line x1="34" y1="44.5" x2="37.5" y2="49" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" class="wh-av-glint"/>
        <line x1="53.5" y1="44.5" x2="57" y2="49" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" class="wh-av-glint"/>
      </g>`;
    case 'glasses-round':
      return `<g>
        <circle cx="38.5" cy="46.5" r="6.8" fill="rgba(255,255,255,0.09)" stroke="#4A3222" stroke-width="1.9"/>
        <circle cx="57.5" cy="46.5" r="6.8" fill="rgba(255,255,255,0.09)" stroke="#4A3222" stroke-width="1.9"/>
        <line x1="45.3" y1="46.5" x2="50.7" y2="46.5" stroke="#4A3222" stroke-width="1.8"/>
        <line x1="35" y1="43.8" x2="38" y2="47.2" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" class="wh-av-glint"/>
      </g>`;
    case 'shades':
      return `<g>
        <path d="M30 43 C30 41.5 45.5 41.5 45.5 43 L44.5 50.5 C43.5 53 32 53 31 50.5 Z" fill="#141312" stroke="#E6A83A" stroke-width="1.5"/>
        <path d="M50.5 43 C50.5 41.5 66 41.5 66 43 L65 50.5 C64 53 52.5 53 51.5 50.5 Z" fill="#141312" stroke="#E6A83A" stroke-width="1.5"/>
        <line x1="45.5" y1="44.5" x2="50.5" y2="44.5" stroke="#E6A83A" stroke-width="1.8"/>
        <line x1="33.5" y1="44" x2="39" y2="50" stroke="#F4EFE4" stroke-width="1.8" stroke-linecap="round" class="wh-av-glint"/>
        <line x1="54" y1="44" x2="59.5" y2="50" stroke="#F4EFE4" stroke-width="1.8" stroke-linecap="round" class="wh-av-glint"/>
      </g>`;
    case 'head-shades':
      return `<g class="wh-av-hair-bob">
        <rect x="33" y="21" width="12.5" height="6.8" rx="3" fill="#161412" stroke="#E6A83A" stroke-width="1.2"/>
        <rect x="50.5" y="21" width="12.5" height="6.8" rx="3" fill="#161412" stroke="#E6A83A" stroke-width="1.2"/>
        <line x1="45.5" y1="24.2" x2="50.5" y2="24.2" stroke="#E6A83A" stroke-width="1.4"/>
      </g>`;
    case 'headphones':
      return `<g>
        <path d="M23 47 C22 22 33 13 48 13 C63 13 74 22 73 47" fill="none" stroke="#221F1D" stroke-width="4.5" stroke-linecap="round"/>
        <rect x="19" y="41" width="7.5" height="15" rx="3.5" fill="#2A2623" stroke="#E03C31" stroke-width="1.6"/>
        <rect x="69.5" y="41" width="7.5" height="15" rx="3.5" fill="#2A2623" stroke="#E03C31" stroke-width="1.6"/>
        <circle cx="22.7" cy="48.5" r="1.5" fill="#E03C31" class="wh-av-pulse"/>
        <circle cx="73.3" cy="48.5" r="1.5" fill="#E03C31" class="wh-av-pulse"/>
      </g>`;
    case 'beret':
      return `<g class="wh-av-hair-bob">
        <path d="M24 27 C28 12 66 10 73 24 C63 21 37 22 24 27 Z" fill="#C9332B"/>
        <path d="M48 12 L50 8" stroke="#9A231D" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;
    case 'beanie':
      return `<g class="wh-av-hair-bob">
        <path d="M25 32 C26 14 38 11 48 11 C58 11 70 14 71 32 Z" fill="#D99B26"/>
        <rect x="24" y="27" width="48" height="7" rx="3.5" fill="#B57E18"/>
      </g>`;
    default:
      return '';
  }
}

export function avatarSVG(id) {
  const a = avatarMeta(id);
  const sk = SKIN[a.skin] || SKIN.chestnut;
  const uid = a.id.replace(/[^a-z0-9]/gi, '');
  const freckles = a.freckles
    ? `<g fill="${sk.shadow}" opacity="0.55">
        <circle cx="34" cy="52" r="0.85"/><circle cx="37" cy="53.5" r="0.85"/><circle cx="35.5" cy="54.8" r="0.8"/>
        <circle cx="62" cy="52" r="0.85"/><circle cx="59" cy="53.5" r="0.85"/><circle cx="60.5" cy="54.8" r="0.8"/>
      </g>`
    : '';
  const showEars = a.hairStyle !== 'hijab';
  return `<svg class="wh-av-svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="whBg_${uid}" cx="50%" cy="38%" r="65%">
        <stop offset="0%" stop-color="${a.bgA}"/>
        <stop offset="100%" stop-color="${a.bgB}"/>
      </radialGradient>
    </defs>
    <rect width="96" height="96" fill="url(#whBg_${uid})"/>
    <circle cx="48" cy="48" r="44" fill="none" stroke="${a.accent}" stroke-opacity="0.22" stroke-width="1.5"/>
    <g class="wh-av-body">
      ${renderOutfit(a)}
      <rect x="41.5" y="61" width="13" height="14" rx="5.5" fill="${sk.shadow}"/>
    </g>
    <g class="wh-av-head">
      ${renderHairBack(a)}
      ${
        showEars
          ? `<circle cx="27.5" cy="48.5" r="4.8" fill="${sk.base}"/><circle cx="68.5" cy="48.5" r="4.8" fill="${sk.base}"/>`
          : ''
      }
      <rect x="28.5" y="26" width="39" height="42" rx="19" fill="${sk.base}"/>
      <ellipse cx="34.5" cy="53" rx="4.5" ry="2.4" fill="${sk.blush}" opacity="0.32"/>
      <ellipse cx="61.5" cy="53" rx="4.5" ry="2.4" fill="${sk.blush}" opacity="0.32"/>
      ${freckles}
      <path d="M47.5 47.5 Q46.5 51.5 49 52.2" fill="none" stroke="${sk.shadow}" stroke-width="1.6" stroke-linecap="round"/>
      ${renderEyes(a)}
      ${renderFacialHair(a)}
      ${renderMouth(a)}
      ${renderHairFront(a)}
      ${renderAccessory(a)}
    </g>
  </svg>`;
}

/**
 * Render an animated studio avatar chip anywhere on TV, Phone, Host, or in-game.
 */
export function avatarHTML(
  avatarId,
  { name = '', size = 36, cls = '', animated = true, dead = false, decorative = true } = {},
) {
  const meta = avatarMeta(avatarId || defaultAvatarFor(name));
  const sz = Math.max(18, Math.min(160, Math.round(Number(size) || 36)));
  const classes = [
    'wh-av',
    animated ? 'is-anim' : '',
    dead ? 'is-dead' : '',
    cls,
  ]
    .filter(Boolean)
    .join(' ');
  const aria = decorative
    ? 'aria-hidden="true"'
    : `role="img" aria-label="${escAttr(name ? `${name} (${meta.name} avatar)` : `${meta.name} avatar`)}"`;
  return `<span class="${classes}" style="--wh-av-size:${sz}px;--wh-av-accent:${meta.accent};--wh-av-delay:${meta.delay}" ${aria}>${avatarSVG(meta.id)}${dead ? '<span class="wh-av-dead-x" aria-hidden="true">✕</span>' : ''}</span>`;
}

/**
 * Render the 20-avatar visual selector grid for the Join screen or Waiting Room avatar switcher.
 */
export function avatarPickerHTML(selectedId, { compact = false } = {}) {
  const sel = normalizeAvatarId(selectedId) || AVATARS[0].id;
  return `<div class="wh-av-grid ${compact ? 'is-compact' : ''}" role="radiogroup" aria-label="Choose your avatar">
    ${AVATARS.map((a) => {
      const active = a.id === sel;
      return `<button type="button" class="wh-av-opt ${active ? 'is-selected' : ''}" data-pick-avatar="${a.id}" role="radio" aria-checked="${active ? 'true' : 'false'}" aria-label="${escAttr(a.name)}" title="${escAttr(a.name)}">
        ${avatarHTML(a.id, { size: compact ? 44 : 48, animated: true, decorative: true })}
        <span class="wh-av-opt-name">${escAttr(a.name)}</span>
      </button>`;
    }).join('')}
  </div>`;
}
