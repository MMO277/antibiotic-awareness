/**
 * One icon family for the whole interface.
 *
 * Every icon is a 24x24 stroke path drawn with the same 1.5px stroke and the same
 * round joins, so they line up on the same baseline and optical weight at 20px and
 * 24px. `from` accepts the emoji the old markup used, which lets a screen swap its
 * icons without touching its data.
 */
import type { CSSProperties } from 'react';

type Glyph = { d: string[]; fill?: string[] };

const GLYPHS: Record<string, Glyph> = {
  pill: { d: ['M10.5 20.5a5 5 0 0 1-7-7l7-7a5 5 0 0 1 7 7z', 'M7 12l5 5'] },
  camera: { d: ['M3 8.5A1.5 1.5 0 0 1 4.5 7h2L8 5h8l1.5 2h2A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z', 'M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'] },
  coin: { d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9 9h6M9 12h6M12 9v6'] },
  hospital: { d: ['M4 21V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v15', 'M2 21h20', 'M12 7v6M9 10h6', 'M9 21v-4h6v4'] },
  scale: { d: ['M12 4v16', 'M6 20h12', 'M5 8h14', 'M5 8l-3 6a3 3 0 0 0 6 0z', 'M19 8l-3 6a3 3 0 0 0 6 0z'] },
  shield: { d: ['M12 21s7-3.5 7-9V6l-7-3-7 3v6c0 5.5 7 9 7 9z', 'M9 12l2 2 4-4'] },
  bolt: { d: ['M13 3L5 14h6l-1 7 8-11h-6z'] },
  radar: { d: ['M12 21a9 9 0 1 0-9-9', 'M12 16a4 4 0 1 0-4-4', 'M12 12l6-6'] },
  baby: { d: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M9 11h.01M15 11h.01', 'M9.5 15a3 3 0 0 0 5 0'] },
  syringe: { d: ['M17 3l4 4', 'M19 5l-9 9-4 1 1-4 9-9', 'M13 8l3 3', 'M6 15l3 3'] },
  alert: { d: ['M12 4l9 16H3z', 'M12 10v4M12 17h.01'] },
  leaf: { d: ['M4 20c8 1 16-3 16-16C8 4 3 10 4 20z', 'M8 16c2-4 5-6 9-7'] },
  calendar: { d: ['M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M4 10h16', 'M8 3v4M16 3v4'] },
  clock: { d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'] },
  user: { d: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c0-4 3.6-6 8-6s8 2 8 6'] },
  recycle: { d: ['M7 17H4l3-5 2 3', 'M14 6l2 3 3-5', 'M17 17h3l-3-5', 'M10 21l-3-4 5-1'] },
  gamepad: { d: ['M8 8h8a5 5 0 0 1 4.6 7l-.7 1.6A2 2 0 0 1 16 17l-1-1H9l-1 1a2 2 0 0 1-3.9-.4L3.4 15A5 5 0 0 1 8 8z', 'M8 11v2M7 12h2', 'M16 12h.01'] },
  bot: { d: ['M5 9h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z', 'M12 5v4', 'M9 14h.01M15 14h.01'] },
  note: { d: ['M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M15 3v4h4', 'M8 12h7M8 16h5'] },
  headphones: { d: ['M4 15v-3a8 8 0 0 1 16 0v3', 'M4 15a2 2 0 0 1 2-2h1v5H6a2 2 0 0 1-2-2z', 'M20 15a2 2 0 0 0-2-2h-1v5h1a2 2 0 0 0 2-2z'] },
  book: { d: ['M4 5a2 2 0 0 1 2-2h6v18H6a2 2 0 0 1-2-2z', 'M20 5a2 2 0 0 0-2-2h-6v18h6a2 2 0 0 0 2-2z'] },
  globe: { d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3 12h18', 'M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3z'] },
  menu: { d: ['M4 7h16M4 12h16M4 17h16'] },
  search: { d: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M16.5 16.5L21 21'] },
  sun: { d: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4'] },
  moon: { d: ['M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z'] },
  logout: { d: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 8l-4 4 4 4', 'M6 12h9'] },
  home: { d: ['M4 11l8-7 8 7', 'M6 10v10h12V10'] },
  eye: { d: ['M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'] },
  info: { d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5M12 8h.01'] },
  refresh: { d: ['M20 12a8 8 0 1 1-2.3-5.6', 'M20 4v5h-5'] },
  plus: { d: ['M12 5v14M5 12h14'] },
  folder: { d: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'] },
  link: { d: ['M10 13a4 4 0 0 0 5.7 0l3-3a4 4 0 1 0-5.7-5.7L11.5 5.8', 'M14 11a4 4 0 0 0-5.7 0l-3 3A4 4 0 1 0 11 19.7l1.5-1.5'] },
  target: { d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z'] },
  news: { d: ['M4 5h11a1 1 0 0 1 1 1v13a1 1 0 0 0 1 1H5a1 1 0 0 1-1-1z', 'M16 9h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1', 'M7 9h5M7 12h5M7 15h3'] },
  mic: { d: ['M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3'] },
  close: { d: ['M6 6l12 12M18 6L6 18'] },
  check: { d: ['M5 12l5 5L19 7'] },
  dot: { d: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'], fill: ['currentColor'] },
  chevron: { d: ['M8 10l4 4 4-4'] },
  heart: { d: ['M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z'] },
  star: { d: ['M12 4l2.5 5.2 5.5.8-4 3.9 1 5.6-5-2.8-5 2.8 1-5.6-4-3.9 5.5-.8z'] },
  gear: { d: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.4l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.7 8a1.7 1.7 0 0 0-.4-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 2.6V2a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1.1z'] },
  bell: { d: ['M18 16V11a6 6 0 1 0-12 0v5l-2 3h16z', 'M10 22h4'] },
  pin: { d: ['M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12z', 'M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'] },
  phone: { d: ['M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4 5.2 2 2 0 0 1 6 3z'] },
  clipboard: { d: ['M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2', 'M9 3h6v3H9z', 'M9 11h6M9 15h4'] },
  speaker: { d: ['M4 10v4h3l5 4V6l-5 4z', 'M16 9a4 4 0 0 1 0 6', 'M18.5 6.5a8 8 0 0 1 0 11'] },
  paperclip: { d: ['M20 11l-8.5 8.5a4.5 4.5 0 0 1-6.4-6.4l9-9a3 3 0 0 1 4.3 4.3l-9 9a1.5 1.5 0 0 1-2.1-2.1l8-8'] },
  stop: { d: ['M7 7h10v10H7z'] },
  utensils: { d: ['M6 3v7a2 2 0 0 0 4 0V3', 'M8 10v11', 'M17 3c-1.7 1.5-2.5 3.3-2.5 5.5 0 1.9 1 3 2.5 3.5V21'] },
  bulb: { d: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 1 3.5 10.9V16h-7v-2.1A6 6 0 0 1 12 3z'] },
  chart: { d: ['M4 20V6', 'M4 20h16', 'M8 16v-4M12 16V8M16 16v-6'] },
  microscope: { d: ['M9 4h4v7H9z', 'M11 11v4', 'M6 20h12', 'M8 15h7a4 4 0 0 1 0 8', 'M13 7h3'] },
  compass: { d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M15.5 8.5l-2 5-5 2 2-5z'] },
  spark: { d: ['M12 3v4M12 17v4M3 12h4M17 12h4', 'M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18'] },
};

const FROM_EMOJI: Record<string, string> = {
  '💊': 'pill', '📷': 'camera', '💰': 'coin', '🏥': 'hospital', '⚖️': 'scale', '⚖': 'scale',
  '🛡️': 'shield', '🛡': 'shield', '⚡': 'bolt', '📡': 'radar', '👶': 'baby', '💉': 'syringe',
  '🚨': 'alert', '⚠️': 'alert', '⚠': 'alert', '🌿': 'leaf', '📅': 'calendar', '⏱️': 'clock',
  '⏱': 'clock', '🕒': 'clock', '👤': 'user', '♻️': 'recycle', '♻': 'recycle', '🎮': 'gamepad',
  '🤖': 'bot', '📝': 'note', '🎧': 'headphones', '📚': 'book', '🌍': 'globe', '☀️': 'sun',
  '🌙': 'moon', '🚪': 'logout', '🔎': 'search', '🔍': 'search', '🍓': 'heart', '💜': 'heart',
  '🌸': 'spark', '🚀': 'bolt', '🎓': 'book', '🏷️': 'coin', '🏷': 'coin', '🩺': 'heart',
  '🍽️': 'utensils', '🍽': 'utensils', '⏰': 'clock', 'ℹ️': 'info', 'ℹ': 'info', '✕': 'close',
  '✓': 'check', '✔': 'check', '📍': 'pin', '📞': 'phone', '📋': 'clipboard', '🔊': 'speaker',
  '📎': 'paperclip', '🎤': 'mic', '⏹️': 'stop', '⏹': 'stop', '🚑': 'alert', '💡': 'bulb',
  '📊': 'chart', '🔬': 'microscope', '🧪': 'microscope', '📰': 'news', '🎯': 'target',
  '📥': 'folder', '📂': 'folder', '📖': 'book', '➕': 'plus', '🧭': 'compass', '🔄': 'refresh',
  '⚙️': 'gear', '⚙': 'gear', '🔔': 'bell', '✨': 'spark', '👀': 'eye', '☰': 'menu',
  '🌐': 'globe', '🔗': 'link', '🟣': 'dot', '🔴': 'dot', '🟢': 'dot', '🔵': 'dot',
};

export function iconName(from: string): string | undefined {
  return FROM_EMOJI[from.trim()] ?? (GLYPHS[from] ? from : undefined);
}

export function Icon({
  from,
  size = 20,
  className,
  style,
  title,
}: {
  from: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  const name = iconName(from);
  const glyph = name ? GLYPHS[name] : undefined;
  if (!glyph) return <span aria-hidden="true">{from}</span>;
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'inline-block', verticalAlign: '-0.15em', flexShrink: 0, ...style }}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {glyph.d.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
