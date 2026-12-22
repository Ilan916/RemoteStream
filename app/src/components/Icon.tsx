// Icônes système : SF Symbols sur iOS, Material Symbols sur Android (expo-symbols).
// Une seule table de noms pour toute l'appli : même style partout (contour, épaisseur régulière).
import { SymbolView } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { colors } from '@/theme/tokens';

const ICONS = {
  home: { ios: 'house', android: 'home' },
  homeFill: { ios: 'house.fill', android: 'home' },
  search: { ios: 'magnifyingglass', android: 'search' },
  profile: { ios: 'person.crop.circle', android: 'account_circle' },
  play: { ios: 'play.fill', android: 'play_arrow' },
  pause: { ios: 'pause.fill', android: 'pause' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right' },
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left' },
  close: { ios: 'xmark', android: 'close' },
  computer: { ios: 'desktopcomputer', android: 'computer' },
  phone: { ios: 'iphone', android: 'smartphone' },
  tv: { ios: 'tv', android: 'tv' },
  watch: { ios: 'applewatch', android: 'watch' },
  mail: { ios: 'envelope', android: 'mail' },
  lock: { ios: 'lock', android: 'lock' },
  clock: { ios: 'clock', android: 'schedule' },
  history: { ios: 'clock.arrow.circlepath', android: 'history' },
  globe: { ios: 'globe', android: 'language' },
  bolt: { ios: 'bolt', android: 'bolt' },
  grid: { ios: 'square.grid.2x2', android: 'grid_view' },
  qrcode: { ios: 'qrcode.viewfinder', android: 'qr_code_scanner' },
  check: { ios: 'checkmark', android: 'check' },
  checkCircle: { ios: 'checkmark.circle.fill', android: 'check_circle' },
  info: { ios: 'info.circle', android: 'info' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning' },
  wifiOff: { ios: 'wifi.slash', android: 'wifi_off' },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  trash: { ios: 'trash', android: 'delete' },
  eye: { ios: 'eye', android: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off' },
  help: { ios: 'questionmark.circle', android: 'help' },
  film: { ios: 'film', android: 'movie' },
  person: { ios: 'person', android: 'person' },
  creditcard: { ios: 'creditcard', android: 'credit_card' },
  sliders: { ios: 'slider.horizontal.3', android: 'tune' },
  remote: { ios: 'appletvremote.gen4', android: 'settings_remote' },
  camera: { ios: 'camera', android: 'photo_camera' },
  keyboard: { ios: 'keyboard', android: 'keyboard' },
  pencil: { ios: 'pencil', android: 'edit' },
  star: { ios: 'star', android: 'star' },
  starFill: { ios: 'star.fill', android: 'star' },
  starHalf: { ios: 'star.leadinghalf.filled', android: 'star_half' },
  heart: { ios: 'heart', android: 'favorite_border' },
  heartFill: { ios: 'heart.fill', android: 'favorite' },
  bookmark: { ios: 'bookmark', android: 'bookmark_border' },
  bookmarkFill: { ios: 'bookmark.fill', android: 'bookmark' },
  eyeCheck: { ios: 'eye.circle.fill', android: 'visibility' },
  plus: { ios: 'plus', android: 'add' },
  minus: { ios: 'minus', android: 'remove' },
  chevronUp: { ios: 'chevron.up', android: 'keyboard_arrow_up' },
  chevronDown: { ios: 'chevron.down', android: 'keyboard_arrow_down' },
  back: { ios: 'arrow.uturn.backward', android: 'undo' },
  speaker: { ios: 'speaker.wave.2.fill', android: 'volume_up' },
  speakerOff: { ios: 'speaker.slash.fill', android: 'volume_off' },
  rewind10: { ios: 'gobackward.10', android: 'replay_10' },
  forward10: { ios: 'goforward.10', android: 'forward_10' },
  nextEpisode: { ios: 'forward.end.fill', android: 'skip_next' },
  skipForward: { ios: 'forward.fill', android: 'fast_forward' },
  fullscreen: { ios: 'arrow.up.left.and.arrow.down.right', android: 'fullscreen' },
  captions: { ios: 'captions.bubble', android: 'subtitles' },
  dot: { ios: 'circle.fill', android: 'circle' },
  deck: { ios: 'film.stack.fill', android: 'auto_awesome_motion' }, // « Ce soir » : paquet de cartes à balayer
  pin: { ios: 'pin', android: 'push_pin' },
  pinFill: { ios: 'pin.fill', android: 'push_pin' },
  books: { ios: 'books.vertical', android: 'video_library' },
  booksFill: { ios: 'books.vertical.fill', android: 'video_library' },
  profileFill: { ios: 'person.crop.circle.fill', android: 'account_circle' },
} as const;

export type IconName = keyof typeof ICONS;

type Props = { name: IconName; size?: number; color?: ColorValue };

export default function Icon({ name, size = 22, color = colors.text }: Props) {
  return <SymbolView name={ICONS[name] as never} size={size} tintColor={color} />;
}
