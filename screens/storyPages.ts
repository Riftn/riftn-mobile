// Source paragraphs stay intact in the main reader for quotations and notes.
export function storyPages(paragraphs: string[]) {
  const pages: string[] = [];
  let page = '';
  for (const paragraph of paragraphs) {
    for (let rest = paragraph.trim(); rest;) {
      const room = 720 - page.length;
      let end = rest.length;
      if (end > room) {
        const sample = rest.slice(0, room);
        end = Math.max(sample.lastIndexOf('. '), sample.lastIndexOf('? '), sample.lastIndexOf('! ')) + 1;
        if (end < 180 && page) { pages.push(page); page = ''; continue; }
        if (!end) end = sample.lastIndexOf(' ');
        if (end <= 0) end = rest.length;
      }
      page += (page ? '\n\n' : '') + rest.slice(0, end);
      rest = rest.slice(end).trimStart();
      if (rest || page.length >= 650) { pages.push(page); page = ''; }
    }
  }
  if (page) pages.push(page);
  return pages;
}

const editions: Record<string, [string,string,string,string]> = {
  'pride-and-prejudice': ['#183c33','#bc9173','#ffe8bf','letter'],
  frankenstein: ['#10273e','#407687','#d5faff','ice'],
  'the-time-machine': ['#381934','#a74244','#ffc57a','dial'],
  'the-only-exit-is-execution': ['#171919','#793025','#f5e9d8','ledger'],
  'the-bell-of-alderbrook-a-tale-of-unlikely-allies-clever-gear': ['#572237','#b96938','#ffdd89','bell'],
  'alice-in-wonderland': ['#313766','#9b6bac','#ffe0c4','key'],
  'the-wonderful-wizard-of-oz': ['#06392c','#39916e','#ffde64','road'],
  dracula: ['#240f1c','#981e31','#ffd3bf','tower'],
  'the-war-of-the-worlds': ['#352121','#a33e28','#ff9951','star'],
  'treasure-island': ['#093943','#24888b','#ffe3a2','ship'],
  'wuthering-heights': ['#332c40','#7a657b','#cfcaba','hill'],
  'little-women': ['#592f32','#c07d5a','#ffe8be','house'],
  'sense-and-sensibility': ['#2a3e55','#708ea2','#fbe4ca','rain'],
  emma: ['#543648','#bb7280','#ffe3bf','flower'],
  persuasion: ['#14324a','#4c7f8e','#fce2ac','wave'],
  'the-call-of-the-wild': ['#18394a','#5d8392','#ebffff','pine'],
  'great-expectations': ['#343330','#807565','#ffc58d','gate'],
  'the-picture-of-dorian-gray': ['#202b27','#757444','#efcf8c','frame'],
  'the-turn-of-the-screw': ['#25273b','#605e80','#e5ddcb','window'],
  'the-yellow-wallpaper': ['#403422','#a37822','#ffe082','wall'],
};

const drawings: Record<string,string> = {
  letter:'M-24-15H24V15H-24ZM-24-15L0 4 24-15M-24 15L-6 0M24 15L6 0',
  ice:'M-40 15L-15-9 -9-4 3-23 36 15ZM-15-9L-19 3 -12 0 -9 5 3-23 9-4 15-6',
  dial:'M0-22A22 22 0 1 1-0.1-22ZM0-16V0L12 7M-19 0H-15M19 0H15M0 19V15',
  ledger:'M-20-20H20V20H-20ZM-14-10H11M-14-2H8M-14 6H2M6 9L11 14 25-4',
  bell:'M-23 12C-8 7-22-16 0-17C22-16 8 7 23 12ZM-5 13Q0 24 5 13M0-17V-23',
  key:'M-8 0A10 10 0 1 1-8-.1M-8 0H24V9H18V3H12V8',
  road:'M-32 23Q55 4 1-4Q-23-9 12-21M21 23Q68 3 6-5Q-16-9 12-21',
  tower:'M-19 21V-9L-10-24 0-9V21M0 21V-4H16V21M-12 0V6M7 3V9',
  star:'M0-24L5-5 25 0 5 5 0 24-5 5-25 0-5-5Z',
  ship:'M-33 9H32L19 19H-20ZM0 9V-24L25 3H0M-5-20L-23 3H-5Z',
  hill:'M-50 18Q-25-22 0 0T50-7M-40 21Q-9 5 39 15',
  house:'M-25 0L0-21 25 0M-19-4V19H19V-4M-5 19V4H5V19M12-12V-20',
  rain:'M-23-15L-30 4M-10-22L-18 3M5-10L-5 19M19-21L11 5M31-8L23 14',
  flower:'M0 20V-3C-28-1-18-27 0-8C18-27 28-1 0-3M0 15Q-22 16-22 2Q-8 2 0 15Q8 2 22 2Q22 16 0 15',
  wave:'M-40-7Q-30-17-20-7T0-7T20-7T40-7M-40 6Q-30-4-20 6T0 6T20 6T40 6',
  pine:'M0-23L-13-3H-7L-20 13H20L7-3H13ZM0 13V22',
  gate:'M-24 21V-18M24 21V-18M-24-3Q0-31 24-3M-24 13H24M-12-9V18M0-11V18M12-9V18',
  frame:'M-18-23H18V23H-18ZM-13-18H13V18H-13ZM-7 11Q-6 1 0 2A6 6 0 1 1 .1 2Q6 1 7 11',
  window:'M-17 20V-7A17 17 0 0 1 17-7V20ZM0-24V20M-17-2H17',
  wall:'M-36 0Q-24-38-12 0T12 0T36 0M-36 0Q-24 38-12 0T12 0T36 0',
};
const cues: [RegExp,string][] = [
  [/\b(ship|sail|captain|vessel|boat)\b/i,'ship'], [/\b(snow|ice|glacier|mountains?)\b/i,'ice'],
  [/\b(letters?|envelope|postman|wrote)\b/i,'letter'], [/\b(garden|roses?|flowers?)\b/i,'flower'],
  [/\b(waves?|ocean|sea|river)\b/i,'wave'], [/\b(castle|tower)\b/i,'tower'],
  [/\b(windows?|pane)\b/i,'window'], [/\b(storm|rain|raining)\b/i,'rain'],
  [/\b(woods?|forest|trees?)\b/i,'pine'], [/\b(road|path|lane)\b/i,'road'],
  [/\b(clock|watch|hours?|minutes?)\b/i,'dial'], [/\b(stars?|lightning)\b/i,'star'],
  [/\b(house|home|cottage)\b/i,'house'], [/\b(keys?|locked)\b/i,'key'],
];
export function scene(slug: string, text: string) {
  const edition = Object.prototype.hasOwnProperty.call(editions,slug) ? editions[slug] : undefined;
  if (!edition) return null;
  const [sky,land,light,symbol] = edition;
  const cue = cues.find(([pattern]) => pattern.test(text))?.[1] || symbol;
  const seed = Array.from(text.slice(0,96)).reduce((n,c) => (n*31+c.charCodeAt(0))>>>0,7);
  const x = 70 + seed % 220;
  const horizon = 'M0 105 Q90 ' + (seed%86) + ' 180 89 T360 81V130H0Z';
  return { sky,land,light,x,horizon,emblem:drawings[symbol],subject:drawings[cue],
    left:x>180?82:278, angle:cue==='bell'?18:cue==='dial'?90:0,
    dx:['ship','wave','road'].includes(cue)?36:0, dy:cue==='rain'?-32:18 };
}
