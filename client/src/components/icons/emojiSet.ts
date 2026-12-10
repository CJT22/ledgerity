import { MAX_EMOJI_LENGTH } from '@shared/icons';

/** Emoji offered in the icon picker, with words to search them by. Any other emoji can be pasted. */
export interface EmojiGroup {
  label: string;
  emoji: [emoji: string, keywords: string][];
}

export const EMOJI_GROUPS: EmojiGroup[] = [
  {
    label: 'Money & work',
    emoji: [
      ['💰', 'money bag cash'],
      ['💵', 'cash dollar bill'],
      ['🪙', 'coin money'],
      ['💳', 'credit card payment'],
      ['🏦', 'bank'],
      ['🐷', 'piggy bank savings'],
      ['🛟', 'emergency fund life ring'],
      ['📈', 'investment growth stocks chart'],
      ['📉', 'loss down chart'],
      ['🧾', 'receipt bill'],
      ['💼', 'job work briefcase'],
      ['🏢', 'office business company'],
      ['🏪', 'store shop'],
      ['🛍️', 'shopping bags'],
      ['🤝', 'handshake loan deal'],
      ['💸', 'spending money flying'],
      ['💎', 'diamond gem luxury'],
      ['📊', 'chart budget'],
    ],
  },
  {
    label: 'Home',
    emoji: [
      ['🏠', 'house home rent'],
      ['🏡', 'house garden home'],
      ['🏘️', 'houses neighborhood'],
      ['🏗️', 'construction building'],
      ['🔑', 'key rent'],
      ['🛋️', 'sofa couch furniture'],
      ['🛏️', 'bed bedroom'],
      ['🚿', 'shower bathroom'],
      ['🛁', 'bathtub'],
      ['🧺', 'laundry basket'],
      ['🧹', 'cleaning broom'],
      ['🪴', 'plant garden'],
      ['🛠️', 'tools repair'],
      ['🔧', 'wrench repair'],
      ['💡', 'light bulb electricity'],
      ['🔌', 'plug electricity'],
    ],
  },
  {
    label: 'Tech',
    emoji: [
      ['🖥️', 'computer desktop pc'],
      ['💻', 'laptop computer'],
      ['📱', 'phone mobile'],
      ['⌨️', 'keyboard'],
      ['🖱️', 'mouse'],
      ['🎧', 'headphones audio'],
      ['🎮', 'game controller console'],
      ['🕹️', 'joystick arcade'],
      ['📷', 'camera photography'],
      ['📺', 'tv television'],
      ['⌚', 'watch'],
      ['🖨️', 'printer'],
      ['💾', 'storage disk'],
      ['📡', 'internet satellite'],
    ],
  },
  {
    label: 'Transport',
    emoji: [
      ['🚗', 'car vehicle'],
      ['🚙', 'suv car'],
      ['🏍️', 'motorcycle motorbike'],
      ['🛵', 'scooter'],
      ['🚲', 'bicycle bike'],
      ['🚌', 'bus commute'],
      ['🚆', 'train commute'],
      ['🚕', 'taxi cab'],
      ['🚚', 'truck delivery'],
      ['✈️', 'plane flight travel'],
      ['🚢', 'ship ferry cruise'],
      ['⛽', 'gas fuel'],
      ['🅿️', 'parking'],
    ],
  },
  {
    label: 'Food & shopping',
    emoji: [
      ['🛒', 'groceries cart shopping'],
      ['🍽️', 'dining restaurant'],
      ['🍔', 'burger fast food'],
      ['🍕', 'pizza'],
      ['🍜', 'noodles ramen'],
      ['🍚', 'rice meal'],
      ['🍣', 'sushi'],
      ['☕', 'coffee cafe'],
      ['🧋', 'milk tea boba'],
      ['🍺', 'beer drinks'],
      ['🍷', 'wine drinks'],
      ['🍰', 'cake dessert'],
      ['🍎', 'apple fruit'],
      ['🥦', 'vegetables'],
      ['🎁', 'gift present'],
      ['👕', 'clothes shirt'],
      ['👟', 'shoes sneakers'],
      ['👜', 'bag handbag'],
    ],
  },
  {
    label: 'Health & learning',
    emoji: [
      ['🏥', 'hospital medical'],
      ['💊', 'medicine pill'],
      ['🩺', 'doctor checkup'],
      ['🦷', 'dental dentist'],
      ['👓', 'glasses optical'],
      ['🏋️', 'gym fitness'],
      ['🧘', 'yoga wellness'],
      ['💆', 'massage spa'],
      ['🎓', 'graduation school tuition'],
      ['🏫', 'school'],
      ['📚', 'books study'],
      ['✏️', 'pencil school supplies'],
      ['🔬', 'science'],
    ],
  },
  {
    label: 'Travel & fun',
    emoji: [
      ['🏖️', 'beach vacation'],
      ['🏝️', 'island vacation'],
      ['⛰️', 'mountain hiking'],
      ['🏕️', 'camping'],
      ['🧳', 'luggage travel'],
      ['🏨', 'hotel'],
      ['🗺️', 'map travel'],
      ['🎟️', 'ticket event'],
      ['🎬', 'movies film'],
      ['🎥', 'video camera content'],
      ['🎵', 'music'],
      ['🎸', 'guitar'],
      ['🎤', 'microphone karaoke'],
      ['🎨', 'art painting'],
      ['📸', 'photo camera'],
      ['🎉', 'party celebration'],
      ['🎂', 'birthday cake'],
      ['🎄', 'christmas'],
      ['⚽', 'soccer sports'],
      ['🏀', 'basketball sports'],
    ],
  },
  {
    label: 'People & pets',
    emoji: [
      ['👪', 'family'],
      ['👶', 'baby child'],
      ['💍', 'ring wedding engagement'],
      ['💒', 'wedding'],
      ['❤️', 'heart love'],
      ['🐶', 'dog pet'],
      ['🐱', 'cat pet'],
      ['🐾', 'paw pet vet'],
      ['🐟', 'fish pet'],
      ['🐦', 'bird pet'],
      ['💇', 'haircut salon'],
      ['🙏', 'donation thanks'],
    ],
  },
  {
    label: 'Other',
    emoji: [
      ['⭐', 'star favorite'],
      ['🎯', 'target goal'],
      ['🚀', 'rocket launch'],
      ['🏆', 'trophy goal'],
      ['🔥', 'fire hot'],
      ['⚡', 'electricity power'],
      ['💧', 'water'],
      ['🌱', 'growth plant'],
      ['☀️', 'sun summer'],
      ['🌙', 'moon night'],
      ['📦', 'package delivery'],
      ['📌', 'pin'],
    ],
  },
];

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null;
const PICTOGRAPHIC = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/** The single emoji in `text` (trimmed), or null if it holds anything else. */
export function singleEmoji(text: string): string | null {
  const t = text.trim();
  if (!t || t.length > MAX_EMOJI_LENGTH || !PICTOGRAPHIC.test(t)) return null;
  if (segmenter) {
    const parts = Array.from(segmenter.segment(t));
    return parts.length === 1 ? t : null;
  }
  return t;
}
