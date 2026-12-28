/**
 * StreamWich looks on the app: the four skins players buy with coins, and the
 * sandwich drawn in each. Same skins as riftn-web
 * src/components/app/arcade/streamwich-skins.tsx.
 *
 * Every colour is hsla so the System Light tone pass leaves the game alone:
 * each skin keeps its own look in every theme, like a cabinet in an arcade.
 */
import React from 'react';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { StreamWichSkin } from '../../services/games.service';

export interface SwSkin {
  id: StreamWichSkin;
  name: string;
  bg: readonly [string, string];
  panel: readonly [string, string];
  edge: string;
  ink: string;
  dim: string;
  faint: string;
  accent: string;
  accent2: string;
  buttonBg: string;
  buttonInk: string;
  field: string;
  bread: readonly [string, string];
  cheese: string;
  tomato: string;
  lettuce: string;
  outline: string;
  glow: boolean;
}

export const SW_SKINS: Record<StreamWichSkin, SwSkin> = {
  classic: {
    id: 'classic', name: 'Classic',
    bg: ['hsla(30, 28%, 7%, 1)', 'hsla(30, 30%, 4%, 1)'],
    panel: ['hsla(33, 29%, 12%, 0.97)', 'hsla(30, 29%, 7%, 0.97)'],
    edge: 'hsla(38, 89%, 63%, 0.25)',
    ink: 'hsla(37, 100%, 95%, 1)', dim: 'hsla(36, 47%, 78%, 1)', faint: 'hsla(37, 30%, 62%, 1)',
    accent: 'hsla(38, 89%, 63%, 1)', accent2: 'hsla(12, 100%, 67%, 1)',
    buttonBg: 'hsla(38, 89%, 63%, 1)', buttonInk: 'hsla(37, 64%, 7%, 1)',
    field: 'hsla(0, 0%, 0%, 0.35)',
    bread: ['hsla(36, 82%, 71%, 1)', 'hsla(30, 57%, 51%, 1)'],
    cheese: 'hsla(45, 100%, 65%, 1)', tomato: 'hsla(5, 85%, 59%, 1)', lettuce: 'hsla(100, 57%, 56%, 1)', outline: 'hsla(30, 60%, 22%, 1)',
    glow: false,
  },
  paper: {
    id: 'paper', name: 'Paper',
    bg: ['hsla(40, 48%, 93%, 1)', 'hsla(40, 40%, 88%, 1)'],
    panel: ['hsla(40, 50%, 96%, 1)', 'hsla(40, 50%, 96%, 1)'],
    edge: 'hsla(33, 13%, 10%, 1)',
    ink: 'hsla(33, 13%, 10%, 1)', dim: 'hsla(34, 12%, 21%, 1)', faint: 'hsla(30, 10%, 32%, 1)',
    accent: 'hsla(9, 73%, 45%, 1)', accent2: 'hsla(219, 70%, 38%, 1)',
    buttonBg: 'hsla(33, 13%, 10%, 1)', buttonInk: 'hsla(40, 50%, 96%, 1)',
    field: 'hsla(0, 0%, 100%, 1)',
    bread: ['hsla(40, 50%, 96%, 1)', 'hsla(40, 45%, 88%, 1)'],
    cheese: 'hsla(40, 50%, 96%, 1)', tomato: 'hsla(40, 50%, 96%, 1)', lettuce: 'hsla(40, 50%, 96%, 1)', outline: 'hsla(33, 13%, 10%, 1)',
    glow: false,
  },
  neon: {
    id: 'neon', name: 'Neon',
    bg: ['hsla(156, 47%, 8%, 1)', 'hsla(210, 43%, 3%, 1)'],
    panel: ['hsla(157, 54%, 5%, 0.96)', 'hsla(167, 50%, 2%, 0.96)'],
    edge: 'hsla(145, 100%, 61%, 0.35)',
    ink: 'hsla(148, 100%, 96%, 1)', dim: 'hsla(149, 50%, 81%, 1)', faint: 'hsla(150, 27%, 63%, 1)',
    accent: 'hsla(145, 100%, 61%, 1)', accent2: 'hsla(186, 100%, 50%, 1)',
    buttonBg: 'hsla(145, 100%, 61%, 1)', buttonInk: 'hsla(146, 82%, 4%, 1)',
    field: 'hsla(0, 0%, 0%, 0.5)',
    bread: ['hsla(158, 65%, 5%, 1)', 'hsla(158, 65%, 5%, 1)'],
    cheese: 'hsla(158, 65%, 5%, 1)', tomato: 'hsla(158, 65%, 5%, 1)', lettuce: 'hsla(158, 65%, 5%, 1)', outline: 'hsla(145, 100%, 61%, 1)',
    glow: true,
  },
  synthwave: {
    id: 'synthwave', name: 'Synthwave',
    bg: ['hsla(263, 94%, 7%, 1)', 'hsla(273, 76%, 21%, 1)'],
    panel: ['hsla(264, 69%, 19%, 0.97)', 'hsla(263, 84%, 10%, 0.97)'],
    edge: 'hsla(311, 100%, 58%, 0.3)',
    ink: 'hsla(0, 0%, 100%, 1)', dim: 'hsla(277, 100%, 91%, 1)', faint: 'hsla(271, 51%, 77%, 1)',
    accent: 'hsla(311, 100%, 58%, 1)', accent2: 'hsla(188, 100%, 59%, 1)',
    buttonBg: 'hsla(311, 100%, 58%, 1)', buttonInk: 'hsla(283, 100%, 8%, 1)',
    field: 'hsla(263, 100%, 5%, 0.55)',
    bread: ['hsla(46, 100%, 62%, 1)', 'hsla(311, 100%, 58%, 1)'],
    cheese: 'hsla(46, 100%, 62%, 1)', tomato: 'hsla(311, 100%, 58%, 1)', lettuce: 'hsla(188, 100%, 59%, 1)', outline: 'hsla(269, 77%, 18%, 1)',
    glow: true,
  },
};

export const SKIN_ORDER: StreamWichSkin[] = ['classic', 'paper', 'neon', 'synthwave'];
export const skinOf = (id: string | null | undefined): SwSkin => SW_SKINS[(id as StreamWichSkin) ?? 'classic'] ?? SW_SKINS.classic;

/** The sandwich: two buns with a play button baked in, cheese, tomato and lettuce. */
export function SandwichArt({ skin, size = 160, live = false }: { skin: SwSkin; size?: number; live?: boolean }) {
  const sw = skin.id === 'neon' ? 3 : 2.5;
  const gid = `swbun-${skin.id}-${size}`;
  const seeds: Array<[number, number]> = [[62, 56], [90, 46], [118, 50], [142, 62], [76, 72], [128, 74]];
  return (
    <Svg width={size} height={(size * 170) / 200} viewBox="0 0 200 170">
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={skin.bread[0]} />
          <Stop offset="1" stopColor={skin.bread[1]} />
        </LinearGradient>
      </Defs>
      <Rect x="22" y="128" width="156" height="26" rx="13" fill={`url(#${gid})`} stroke={skin.outline} strokeWidth={sw} />
      <Path d="M18 120 q10 -12 20 0 q10 -12 20 0 q10 -12 20 0 q10 -12 20 0 q10 -12 20 0 q10 -12 20 0 q10 -12 20 0 q10 -12 22 0 l0 10 l-162 0 z" fill={skin.lettuce} stroke={skin.id === 'neon' ? skin.accent2 : skin.outline} strokeWidth={sw} strokeLinejoin="round" />
      <Rect x="30" y="100" width="140" height="16" rx="8" fill={skin.tomato} stroke={skin.id === 'neon' ? 'hsla(349, 100%, 65%, 1)' : skin.outline} strokeWidth={sw} />
      <Path d="M24 86 h152 l-14 14 l-8 16 l-8 -16 l-122 0 z" fill={skin.cheese} stroke={skin.id === 'neon' ? 'hsla(51, 100%, 65%, 1)' : skin.outline} strokeWidth={sw} strokeLinejoin="round" />
      <Path d="M20 86 C20 30 180 30 180 86 Z" fill={`url(#${gid})`} stroke={skin.outline} strokeWidth={sw} strokeLinejoin="round" />
      {seeds.map(([x, y], i) => (
        <Ellipse key={i} cx={x} cy={y} rx="4" ry="2.2" fill={skin.id === 'paper' ? skin.outline : skin.id === 'neon' ? skin.accent : 'hsla(42, 100%, 92%, 1)'} opacity={skin.id === 'paper' ? 0.55 : 0.85} rotation={(i % 3) * 20 - 20} origin={`${x}, ${y}`} />
      ))}
      <Circle cx="100" cy="60" r="15" fill={live ? skin.accent : skin.id === 'paper' ? 'hsla(40, 50%, 96%, 1)' : 'hsla(0, 0%, 0%, 0.25)'} stroke={skin.id === 'paper' ? skin.outline : skin.accent} strokeWidth={sw} />
      <Path d="M95 52 L109 60 L95 68 Z" fill={live ? skin.buttonInk : skin.id === 'paper' ? skin.outline : skin.accent} />
    </Svg>
  );
}
