import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { fonts, type Palette, useTheme } from './theme';

/**
 * Stroked 24×24 icons, drawn as simple SVG shapes. Each entry is a list of
 * elements: ['p', d] path, ['c', cx, cy, r] circle, ['r', x, y, w, h, rx] rect,
 * ['e', cx, cy, rx, ry] ellipse.
 */
type El =
  | readonly ['p', string]
  | readonly ['c', number, number, number]
  | readonly ['r', number, number, number, number, number]
  | readonly ['e', number, number, number, number];

const ICONS = {
  back: [['p', 'M15 18l-6-6 6-6']],
  chev: [['p', 'M9 18l6-6-6-6']],
  up: [['p', 'M18 15l-6-6-6 6']],
  down: [['p', 'M6 9l6 6 6-6']],
  plus: [['p', 'M12 5v14M5 12h14']],
  minus: [['p', 'M5 12h14']],
  check: [['p', 'M20 6L9 17l-5-5']],
  x: [['p', 'M18 6L6 18M6 6l12 12']],
  cart: [
    ['c', 9, 20, 1.6],
    ['c', 18, 20, 1.6],
    ['p', 'M2 3h3l2.6 11.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 1.9-1.4L21 7H6'],
  ],
  gear: [
    ['c', 12, 12, 3],
    [
      'p',
      'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    ],
  ],
  scan: [
    [
      'p',
      'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M11 8v8M15 8v8M18 8v8',
    ],
  ],
  tag: [
    ['p', 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z'],
    ['c', 7.5, 7.5, 1.5],
  ],
  ticket: [
    [
      'p',
      'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z',
    ],
    ['p', 'M14 5v2M14 11v2M14 17v2'],
  ],
  flag: [['p', 'M5 22V4M5 4h12l-2.5 4.5L17 13H5']],
  target: [
    ['c', 12, 12, 9],
    ['c', 12, 12, 5],
    ['c', 12, 12, 1.2],
  ],
  lock: [
    ['r', 5, 11, 14, 10, 2],
    ['p', 'M8 11V7a4 4 0 0 1 8 0v4'],
  ],
  heart: [
    [
      'p',
      'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
    ],
  ],
  heartBroken: [
    [
      'p',
      'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
    ],
    ['p', 'M12 6l-2 4 3 2-2 4'],
  ],
  pin: [
    ['p', 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z'],
    ['c', 12, 10, 2.5],
  ],
  receipt: [
    ['p', 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z'],
    ['p', 'M9 8h6M9 12h6M9 16h4'],
  ],
  clock: [
    ['c', 12, 12, 9],
    ['p', 'M12 7v5l3 2'],
  ],
  bell: [['p', 'M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0']],
  chart: [['p', 'M4 20V11M10 20V5M16 20v-6M2 20h20']],
  list: [['p', 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01']],
  scale: [['p', 'M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0zM8 21h8']],
  undo: [
    ['p', 'M9 14L4 9l5-5'],
    ['p', 'M4 9h11a5 5 0 0 1 0 10h-3'],
  ],
  bolt: [['p', 'M13 2L4 14h7l-1 8 9-12h-7z']],
  trash: [['p', 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14']],
  calendar: [
    ['r', 3, 5, 18, 16, 2],
    ['p', 'M3 10h18M8 3v4M16 3v4'],
  ],
  trend: [
    ['p', 'M3 17l6-6 4 4 8-8'],
    ['p', 'M15 7h6v6'],
  ],
  cloud: [['p', 'M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z']],
  edit: [['p', 'M4 20h4L20 8l-4-4L4 16z']],
  info: [
    ['c', 12, 12, 9],
    ['p', 'M12 11v5M12 8h.01'],
  ],
  palette: [
    [
      'p',
      'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.5S13 18 13 17a2 2 0 0 1 2-2h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z',
    ],
    ['c', 7.5, 11, 1],
    ['c', 10, 7, 1],
    ['c', 15, 7.5, 1],
  ],
  download: [['p', 'M12 3v12M7 10l5 5 5-5M4 21h16']],
  upload: [['p', 'M12 21V9M7 14l5-5 5 5M4 3h16']],
  coins: [
    ['e', 9, 7, 6, 3],
    ['p', 'M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7'],
    ['p', 'M9 14v4c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.7-2.7-3-6-3'],
  ],
  repeat: [
    ['p', 'M17 2l4 4-4 4'],
    ['p', 'M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4'],
    ['p', 'M21 13v2a3 3 0 0 1-3 3H3'],
  ],
  crown: [['p', 'M3 19h18M4 8l4 4 4-7 4 7 4-4-2 10H6z']],
  sparkle: [
    ['p', 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'],
    ['p', 'M19 17v4M17 19h4'],
  ],
  meat: [
    [
      'p',
      'M15.5 3a5.5 5.5 0 0 1 5.5 5.5c0 3.2-3 5.8-6.2 5.8L11 18a2.2 2.2 0 1 1-3.4 1.5A2.2 2.2 0 1 1 6 16.4l3.7-3.8C9.7 9.4 12.4 3 15.5 3z',
    ],
  ],
  leaf: [
    ['p', 'M5 19C5 10 11 5 20 5c0 9-5 15-14 15z'],
    ['p', 'M5 19l8-8'],
  ],
  jar: [
    ['p', 'M8 3h8v3H8z'],
    ['p', 'M7 6h10l1 3v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9z'],
    ['p', 'M6 12h12'],
  ],
  milk: [
    ['p', 'M9 2h6v3l2 3v13H7V8l2-3z'],
    ['p', 'M7 12h10'],
  ],
  cup: [
    ['p', 'M5 8h12v5a6 6 0 0 1-12 0z'],
    ['p', 'M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2.5v3M12 2.5v3'],
  ],
  bread: [
    ['p', 'M4 11a4 4 0 0 1 2-7h12a4 4 0 0 1 2 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z'],
    ['p', 'M9 9v3M15 9v3'],
  ],
  cookie: [
    ['c', 12, 12, 9],
    ['p', 'M9 9h.01M14 8h.01M15 13h.01M9 14h.01M12 17h.01'],
  ],
  snow: [['p', 'M12 2v20M4 6.5l16 11M4 17.5l16-11']],
  pkg: [
    ['p', 'M3 7l9-4 9 4v10l-9 4-9-4z'],
    ['p', 'M3 7l9 4 9-4M12 11v10'],
  ],
  grid: [
    ['r', 3, 3, 7, 7, 2],
    ['r', 14, 3, 7, 7, 2],
    ['r', 3, 14, 7, 7, 2],
    ['r', 14, 14, 7, 7, 2],
  ],
  medal: [
    ['p', 'M8 2l2.5 6M16 2l-2.5 6'],
    ['c', 12, 15, 6],
    ['p', 'M12 12.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z'],
  ],
  fire: [
    ['p', 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 1.8-5 3-6.8.2 2 1 3 2 3 0-2.8-.2-5.3 1-8.2z'],
  ],
  gift: [
    ['r', 3, 8, 18, 5, 1],
    ['p', 'M5 13v8h14v-8M12 8v13'],
    ['p', 'M12 8C10 4 6.5 4 6.5 6.2S10 8 12 8c2-0 5.5 0 5.5-1.8S14 4 12 8z'],
  ],
  camera: [
    ['p', 'M3 8a2 2 0 0 1 2-2h2.5L9 4h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
    ['c', 12, 13, 3.5],
  ],
  image: [
    ['r', 3, 4, 18, 16, 2],
    ['c', 8.5, 9.5, 1.5],
    ['p', 'M21 16l-5-5-9 9'],
  ],
  search: [
    ['c', 11, 11, 7],
    ['p', 'M20 20l-4-4'],
  ],
  ruler: [
    ['r', 2, 8, 20, 8, 1.5],
    ['p', 'M6 8v3M10 8v4M14 8v3M18 8v4'],
  ],
  trophy: [
    ['p', 'M8 4h8v6a4 4 0 0 1-8 0z'],
    ['p', 'M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 14v4M8 21h8M9 18h6'],
  ],
} satisfies Record<string, readonly El[]>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 20,
  color,
  strokeWidth = 2.4,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const { colors } = useTheme();
  const stroke = color ?? colors.text;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <G stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        {(ICONS[name] as readonly El[]).map((el, i) => {
          switch (el[0]) {
            case 'p':
              return <Path key={i} d={el[1]} />;
            case 'c':
              return <Circle key={i} cx={el[1]} cy={el[2]} r={el[3]} />;
            case 'r':
              return <Rect key={i} x={el[1]} y={el[2]} width={el[3]} height={el[4]} rx={el[5]} />;
            case 'e':
              return <Ellipse key={i} cx={el[1]} cy={el[2]} rx={el[3]} ry={el[4]} />;
          }
        })}
      </G>
    </Svg>
  );
}

/** Coloured rounded square with a white glyph, used for stores, items and settings. */
export function Tile({ name, color, size = 40 }: { name: IconName; color: string; size?: number }) {
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        borderBottomWidth: 3,
        borderBottomColor: 'rgba(0,0,0,0.2)',
      }}
    >
      <Icon name={name} size={Math.round(size * 0.55)} color="#FFFFFF" strokeWidth={2.6} />
    </View>
  );
}

/** Gold peso coin. */
export function Coin({ size = 24 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={13} r={10} fill="#D99A00" />
      <Circle cx={12} cy={11.5} r={10} fill="#FFC531" />
      <Circle cx={12} cy={11.5} r={7} fill="none" stroke="#FFE38A" strokeWidth={1.6} />
      <SvgText
        x={12}
        y={15.6}
        textAnchor="middle"
        fontFamily={fonts.displayBold}
        fontSize={11}
        fill="#8A5A00"
      >
        ₱
      </SvgText>
    </Svg>
  );
}

/** Streak flame. */
export function Flame({ size = 24 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 1.5c1.2 4.2 7 6.4 7 13a7 7 0 0 1-14 0c0-3.4 2.1-5.6 3.3-7.6.2 2.2 1.2 3.4 2.4 3.4 0-3.2-.2-5.9 1.3-8.8z"
        fill="#FF7A21"
      />
      <Path
        d="M12 11.5c.6 2.2 3.5 3.3 3.5 6a3.5 3.5 0 0 1-7 0c0-1.6 1-2.7 1.6-3.8.3 1 .9 1.6 1.6 1.6 0-1.4-.2-2.6.3-3.8z"
        fill="#FFC531"
      />
    </Svg>
  );
}

export function Star({ size = 20, on = true }: { size?: number; on?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"
        fill={on ? '#FFC531' : '#E4E6F5'}
        stroke={on ? '#D99A00' : '#C5C8E0'}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export type ShieldTone = 'blue' | 'gold' | 'green' | 'locked';

const SHIELD: Record<ShieldTone, { fill: string; edge: string; ink: string }> = {
  blue: { fill: '#3550E6', edge: '#2236B0', ink: '#FFFFFF' },
  gold: { fill: '#FFC531', edge: '#D99A00', ink: '#4A2F00' },
  green: { fill: '#1FAF6A', edge: '#138A50', ink: '#FFFFFF' },
  locked: { fill: '#9A9CB8', edge: '#76789A', ink: '#FFFFFF' },
};

/** Level badge: a shield with the level number. */
export function LevelShield({
  level,
  size = 40,
  tone = 'blue',
}: {
  level: number;
  size?: number;
  tone?: ShieldTone;
}) {
  const c = SHIELD[tone];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 1.5l9 3.2v6.6c0 5.4-3.9 9.6-9 11.2-5.1-1.6-9-5.8-9-11.2V4.7z" fill={c.edge} />
      <Path d="M12 1.5l9 3.2v5.6c0 5.4-3.9 9.6-9 11.2-5.1-1.6-9-5.8-9-11.2V4.7z" fill={c.fill} />
      <Path
        d="M12 3.6l7 2.5"
        stroke="rgba(255,255,255,0.5)"
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      <SvgText
        x={12}
        y={15.2}
        textAnchor="middle"
        fontFamily={fonts.displayBold}
        fontSize={10}
        fill={c.ink}
      >
        {String(level)}
      </SvgText>
    </Svg>
  );
}

/** Icon and colour for each seeded category slug. */
export type AccentName = keyof Palette['accent'];

export const CATEGORY_LOOK: Record<string, { icon: IconName; color: AccentName }> = {
  produce: { icon: 'leaf', color: 'green' },
  dairy: { icon: 'milk', color: 'teal' },
  meatSeafood: { icon: 'meat', color: 'red' },
  bakery: { icon: 'bread', color: 'brown' },
  pantry: { icon: 'jar', color: 'orange' },
  frozen: { icon: 'snow', color: 'blue' },
  snacks: { icon: 'cookie', color: 'pink' },
  beverages: { icon: 'cup', color: 'teal' },
  household: { icon: 'sparkle', color: 'blue' },
  personalCare: { icon: 'sparkle', color: 'pink' },
  other: { icon: 'pkg', color: 'grey' },
};

/** Store tiles cycle through these so each store keeps a stable colour. */
export const STORE_COLORS = ['blue', 'red', 'teal', 'orange', 'pink', 'green'] as const;

export function storeColorKey(id: string): AccentName {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return STORE_COLORS[h % STORE_COLORS.length] ?? 'blue';
}

export type MedalTone = AccentName;

/** Badge medal: ribbon, coloured disc and a glyph. Locked medals are grey and dimmed. */
export function Medal({
  icon,
  color,
  size = 56,
  locked = false,
}: {
  icon: IconName;
  color: string;
  size?: number;
  locked?: boolean;
}) {
  const fill = locked ? '#B9BBD3' : color;
  return (
    <View
      style={{ width: size, height: size * 1.15, alignItems: 'center', opacity: locked ? 0.7 : 1 }}
    >
      <Svg width={size} height={size * 0.42} viewBox="0 0 24 10">
        <Path d="M5 0h5l2 10H7z" fill={locked ? '#9A9CB8' : '#E2304A'} />
        <Path d="M14 0h5l-2 10h-5z" fill={locked ? '#9A9CB8' : '#3550E6'} />
      </Svg>
      <View
        style={{
          width: size * 0.8,
          height: size * 0.8,
          marginTop: -size * 0.08,
          borderRadius: size,
          backgroundColor: fill,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 3,
          borderColor: 'rgba(255,255,255,0.65)',
          borderBottomWidth: 5,
          borderBottomColor: 'rgba(0,0,0,0.22)',
        }}
      >
        <Icon
          name={locked ? 'lock' : icon}
          size={Math.round(size * 0.38)}
          color="#FFFFFF"
          strokeWidth={2.6}
        />
      </View>
    </View>
  );
}
