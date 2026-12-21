import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useSyncExternalStore } from 'react';

const key = 'riftn.christmas.lights.v1';
export const names = ['Classic Christmas', 'Frozen', 'Candy Cane', 'Champagne', 'Northern Lights', 'Disco', 'Christmas Gold'];
const sets = [
  ['#ff5166','#48df98','#ffd270'],
  ['#499dff','#edfaff','#70e8ff'],
  ['#ff334d','#fff4ec'],
  ['#ffcf76','#fff4db','#e4ab58'],
  ['#b589ff','#4dafff','#53efab','#60e6ff'],
  ['#ff425d','#ff9545','#ffe663','#5ff786','#49caff','#c179ff'],
  ['#ffa621','#ffda64','#ffefac','#fff9de'],
];
type Choice = { palette: number; offsets: number[]; wreath: boolean };
const blank = () => [0,0,0,0,0,0];
let choice: Choice = { palette: 0, offsets: blank(), wreath: false };
let frame = 0;
let snapshot = { ...choice, frame };
const listeners = new Set<() => void>();
function notify() {
  snapshot = { ...choice, frame };
  listeners.forEach(fn => fn());
}
let loaded = false;
function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!loaded) {
    loaded = true;
    const initial = choice;
    void read().then(raw => {
      if (!raw || initial !== choice) return;
      const data = JSON.parse(raw);
      if (Number.isInteger(data.palette) && data.palette >= 0 && data.palette < 6 &&
        typeof data.wreath === 'boolean' && Array.isArray(data.offsets) && data.offsets.length === 6 &&
        data.offsets.every((n: number) => Number.isInteger(n) && n >= 0 && n < 12)) {
        choice = data;
        notify();
      }
    }).catch(() => {});
  }
  return () => { listeners.delete(fn); };
}
const get = () => snapshot;
function save(next: Choice) {
  choice = next;
  notify();
  void write(JSON.stringify(next)).catch(() => {});
}
export function lightColor(palette: number, i: number, offsets: number[], step: number) {
  const colors = sets[palette];
  return colors[(i + offsets[i % 6] + step) % colors.length];
}

export function useLights() {
  const state = useSyncExternalStore(subscribe, get, get);
  const today = new Date();
  const gold = today.getMonth() === 11 && today.getDate() === 25;
  const palette = gold && state.palette === 0 ? 6 : state.palette;
  function color(i: number) {
    return lightColor(palette, i, state.offsets, state.frame);
  }
  return { color, name: names[palette], wreath: state.wreath, frame: state.frame };
}

export function useLightControls(reduced: boolean) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const taps = useRef<number[]>([]);
  function stop() {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
    if (frame) { frame = 0; notify(); }
  }
  useEffect(() => stop, [reduced]);
  function show(long = false) {
    stop();
    if (reduced) return;
    timer.current = setInterval(() => {
      if (frame >= (long ? 23 : 5)) stop();
      else { frame++; notify(); }
    }, 140);
  }
  function bulb(i: number) {
    stop();
    const offsets = choice.offsets.slice();
    offsets[i] = (offsets[i] + 1) % (choice.palette === 0 ? 12 : sets[choice.palette].length);
    save({ ...choice, offsets });
  }
  function bow() {
    stop();
    save({ ...choice, offsets: blank(), palette: (choice.palette + 1) % 6 });
  }
  function hat() {
    const now = Date.now();
    taps.current = [...taps.current.filter(t => now - t < 3000), now];
    if (taps.current.length < 5) return false;
    taps.current = [];
    return true;
  }
  return { show, bulb, bow, hat, wreath: () => save({ ...choice, wreath: !choice.wreath }) };
}

function read() { return AsyncStorage.getItem(key); }
function write(value: string) { return AsyncStorage.setItem(key, value); }
