// Shared by the Winter wallpaper and the Appearance sample on both clients.
export const winterSwatch = {
  page: '#071423', bento: 'rgba(12,32,53,0.78)', border: 'rgba(185,227,255,0.32)',
  line: '#eff9ff', faint: 'rgba(184,220,245,0.35)', accent: '#bae6fd',
};

export function snowCount(width: number, height: number) {
  return Math.min(230, Math.max(32, Math.round(width * height / 5400)));
}

// Repeatable specks of ice. A resize or a theme preview never reshuffles the sky.
export function snowDots(width: number, height: number, count: number, seed: number, radius: number) {
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let path = '';
  for (let i = 0; i < count; i++) {
    const x = (random() * width).toFixed(1);
    const y = (random() * height).toFixed(1);
    const r = radius * (.5 + random() * .5);
    const d = (2 * r).toFixed(1);
    path += `M${x} ${y}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${d} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 -${d} 0`;
  }
  return path;
}

// Keep the peaks at the edges and the valley dark behind the reading column.
export function winterSky(preview = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 900" preserveAspectRatio="none">
  <defs>
    <linearGradient id="night" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0" stop-color="#071423"/><stop offset=".53" stop-color="#122e4a"/>
      <stop offset=".79" stop-color="#2c5372"/><stop offset="1" stop-color="#081627"/>
    </linearGradient>
    <radialGradient id="light" cx="88%" cy="0%" r="73%">
      <stop offset="0" stop-color="#6db9e4" stop-opacity=".54"/><stop offset=".55" stop-color="#326b99" stop-opacity=".28"/>
      <stop offset="1" stop-color="#14304f" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ice" x1="0%" x2="100%" y1="0%" y2="100%">
      <stop offset="0" stop-color="#8db8d4" stop-opacity=".58"/><stop offset="1" stop-color="#355577" stop-opacity=".2"/>
    </linearGradient>
  </defs>
  <path fill="url(#night)" d="M0 0H720V900H0Z"/>
  <path fill="url(#light)" d="M0 0H720V900H0Z"/>
  <path fill="#d6f4ff" opacity=".48" d="${snowDots(720, 670, 105, 779, 1.05)}"/>
  <path fill="#203e60" d="M0 590L67 646 136 597 174 640 199 627 271 701 322 666 385 719 487 614 522 642 553 618 596 651 720 564V900H0Z"/>
  <path fill="#112942" d="M0 597L49 548 70 574 78 570 148 657 171 646 249 729 307 697 383 763 448 707 465 716 565 612 580 620 659 526 689 564 720 538V900H0Z"/>
  <path fill="url(#ice)" d="M0 597L49 548 70 574 78 570 148 657 83 602 91 621 61 587 54 600 49 566 16 597 27 580ZM580 620L659 526 689 564 720 538V569L690 580 672 562 680 593 654 548 641 584 637 568Z"/>
  <path fill="#0b2037" d="M0 640Q84 663 158 742T354 798Q462 757 528 743T720 626V900H0Z"/>
  <path fill="#061425" d="M0 714Q114 781 259 814T517 800Q646 769 720 690V900H0Z"/>
  ${preview ? `<path fill="#e3f7ff" opacity=".86" d="${snowDots(720, 900, 125, 42, 5)}"/>` : ''}
</svg>`;
}
