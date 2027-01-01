/** Shared ending and icon preparation inside the native canvas. */
export const BRAND_OUTRO_RUNTIME = String.raw`
/** Shared export ending; keep the mobile copy identical. */
const BRAND_OUTRO_DURATION = 2.2;
const BRAND_OUTRO_SETTLED = 1.38;


function outroUsername(value) {
  if (typeof value !== "string") return "";
  return Array.from(value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().replace(/^@+/, "")).slice(0, 40).join("");
}

/** Fades a circle's rim into the black background over a few pixels, so it stays round after video compression. */
function softenEdge(ctx, r, unit) {
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  for (let i = 1; i <= 3; i++) {
    ctx.lineWidth = unit * 0.0016 * i;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Keep the mark as continuous outlines throughout the twist, including the edge-on frames. */
function drawBrandOutro(ctx, width, height, time, username, logo, artwork) {
  const t = Math.max(0, Math.min(BRAND_OUTRO_DURATION, time));
  const phase = (start, length) => Math.max(0, Math.min(1, (t - start) / length));
  const unit = Math.min(width, height);
  const avatar = artwork?.avatar;
  const badge = username ? artwork?.badge : undefined;
  const progress = phase(0.08, 0.98);
  const angle = (1 + Math.cos(progress * Math.PI)) * Math.PI;
  const wave = Math.sin(progress * Math.PI);
  const travel = avatar ? phase(0.72, 0.42) : 0;
  const dock = travel * travel * (3 - 2 * travel);
  const reveal = avatar ? 1 - Math.pow(1 - phase(0.86, 0.36), 3) : 0;
  const credit = 1 - Math.pow(1 - phase(BRAND_OUTRO_SETTLED - 0.32, 0.32), 3);
  const label = username ? "riftn.com/" + username : "riftn.com";

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  let size = Math.max(11, unit * 0.046);
  ctx.font = "500 " + size + "px DeHubOutro, system-ui, sans-serif";
  // The holder badge stands on the URL's line, 1.27 capitals tall as beside every name, and the pair is centred together.
  const capital = () => { const h = ctx.measureText("H"); return h.actualBoundingBoxAscent + h.actualBoundingBoxDescent; };
  const badgeScale = badge ? 1.27 * capital() / size / (badge.ink[1] - badge.ink[0]) : 0;
  const badgeEm = badge ? 0.26 + badgeScale * badge.art.width : 0;
  let line = ctx.measureText(label).width + size * badgeEm;
  if (line > unit * 0.72) {
    const fit = unit * 0.72 / line;
    size *= fit;
    line *= fit;
    ctx.font = "500 " + size + "px DeHubOutro, system-ui, sans-serif";
  }
  const gap = unit * 0.042;
  const centre = height / 2 - (gap + size) / 2;
  const radius = unit * 0.112;
  const logoWidth = unit * 0.13;
  const logoHeight = logoWidth * 1184 / 908;
  if (avatar && reveal > 0) {
    const r = radius * (0.76 + 0.24 * reveal);
    ctx.save();
    ctx.translate(width / 2, centre);
    ctx.globalAlpha = reveal;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, -r, -r, 2 * r, 2 * r);
    ctx.restore();
    softenEdge(ctx, r, unit);
    ctx.restore();
  }

  // The same spinning mark settles into the badge on the creator portrait.
  ctx.save();
  ctx.translate(width / 2 + unit * 0.082 * dock, centre + unit * 0.079 * dock);
  ctx.globalAlpha = phase(0.04, 0.16);
  const scale = (0.86 + progress * 0.14 + wave * 0.045) * (1 - dock * 0.7);
  if (dock > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, unit * 0.046 * dock, 0, Math.PI * 2);
    ctx.fillStyle = "#000000";
    ctx.fill();
    softenEdge(ctx, unit * 0.046 * dock, unit);
  }
  ctx.scale(scale, scale);
  ctx.rotate(Math.sin(angle) * wave * 0.13);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  for (const outline of logo) {
    for (let i = 0; i < outline.length; i++) {
      const [u, v] = outline[i];
      const turn = Math.cos(angle + v * wave * 1.15);
      const x = (u * turn + Math.sin(angle + v * 2) * wave * 0.12) * logoWidth;
      const y = v * logoHeight * (1 - wave * 0.07);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();

  const textY = centre + (avatar ? radius : logoHeight / 2) + gap + size / 2;
  ctx.globalAlpha = credit;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const creditY = textY + (1 - credit) * size * 0.65;
  ctx.fillText(label, width / 2 - size * badgeEm / 2, creditY);
  if (badge) {
    const k = badgeScale * size, w = k * badge.art.width;
    ctx.drawImage(badge.art, width / 2 + line / 2 - w, creditY + ctx.measureText("H").actualBoundingBoxDescent - badge.ink[1] * k, w, k * badge.art.height);
  }
  ctx.restore();
}

/** Original soft spin sweep followed by a short resolving chime. */
function outroSoundSample(time) {
  if (!Number.isFinite(time) || time <= 0.12 || time >= 1.75) return 0;
  let sample = 0;
  const sweep = time - 0.12;
  if (sweep < 0.7) {
    const index = Math.floor(sweep * 48000);
    const hash = (n) => ((Math.imul(n + 42, 1664525) ^ Math.imul(n + 137, 1013904223)) >>> 0) / 2147483648 - 1;
    const noise = (hash(index - 1) + 2 * hash(index) + hash(index + 1)) / 4;
    sample += noise * 0.035 * Math.pow(Math.sin(Math.PI * sweep / 0.7), 2);
    sample += 0.045 * Math.sin(2 * Math.PI * (110 * sweep - 30 * sweep * sweep)) * Math.pow(Math.sin(Math.PI * sweep / 0.7), 2);
  }
  for (let i = 0; i < 2; i++) {
    const start = i === 0 ? 0.96 : 1.07;
    const length = i === 0 ? 0.6 : 0.58;
    const t = time - start;
    if (t <= 0 || t >= length) continue;
    const frequency = i === 0 ? 659.255 : 987.767;
    const envelope = (1 - Math.exp(-t * 160)) * Math.exp(-t * 12) * Math.min(1, (length - t) / 0.03);
    sample += (i === 0 ? 0.11 : 0.075) * envelope * (Math.sin(2 * Math.PI * frequency * t) + 0.1 * Math.sin(2 * Math.PI * frequency * 2 * t));
  }
  return sample;
}


// Sample the three paths of the official white icon once, in centred logo coordinates.
function prepareOutroLogo(mark) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  return mark.split("M").slice(1).map(part => {
    path.setAttribute("d", "M" + part);
    const length = path.getTotalLength();
    const count = Math.ceil(length / 4);
    return Array.from({ length: count }, (_, i) => {
      const p = path.getPointAtLength(length * i / count);
      return [(p.x - 956) / 908, (p.y - 828) / 1184];
    });
  });
}

// A failed or cross-origin portrait must never block the video or taint the export canvas.
function loadOutroAvatar(url, signal) {
  if (!url || !/^https:\/\//i.test(url) || signal?.aborted) return Promise.resolve(undefined);
  return new Promise(resolve => {
    const image = new Image();
    const finish = (avatar) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      image.onload = image.onerror = null;
      resolve(avatar);
    };
    const cancel = () => { finish(); image.removeAttribute("src"); };
    const timer = setTimeout(cancel, 2500);
    signal?.addEventListener("abort", cancel, { once: true });
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onerror = () => finish();
    image.onload = () => {
      try {
        const w = image.naturalWidth, h = image.naturalHeight;
        const side = Math.min(w, h);
        if (!side) return finish();
        const avatar = document.createElement("canvas");
        avatar.width = avatar.height = Math.min(512, side);
        const ctx = avatar.getContext("2d");
        if (!ctx) return finish();
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, avatar.width, avatar.height);
        finish(avatar);
      } catch { finish(); }
    };
    image.src = url;
  });
}

let artworkPromise;

/** Draws a badge still, trims it to its artwork and finds the rows it stands between: a lone claw or whisker does not count. */
function loadOutroBadge(url, signal) {
  return new Promise(resolve => {
    const image = new Image();
    const finish = (badge) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      image.onload = image.onerror = null;
      resolve(badge);
    };
    const cancel = () => { finish(); image.removeAttribute("src"); };
    const timer = setTimeout(cancel, 2500);
    signal?.addEventListener("abort", cancel, { once: true });
    if (!url.startsWith("data:")) image.crossOrigin = "anonymous";
    image.onerror = () => finish();
    image.onload = () => {
      try {
        const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
        const w = Math.round(image.naturalWidth * scale), h = Math.round(image.naturalHeight * scale);
        const full = document.createElement("canvas");
        full.width = w; full.height = h;
        const ctx = full.getContext("2d");
        if (!ctx) return finish();
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);
        let left = w, top = h, right = -1, bottom = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] <= 16) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
        if (right < left) return finish();
        const art = document.createElement("canvas");
        art.width = right - left + 1; art.height = bottom - top + 1;
        let first = top, last = bottom;
        const solid = (y) => {
          let on = 0;
          for (let x = left; x <= right; x++) if (data[(y * w + x) * 4 + 3] > 16) on++;
          return on >= art.width / 8;
        };
        while (first < last && !solid(first)) first++;
        while (last > first && !solid(last)) last--;
        const out = art.getContext("2d");
        if (!out) return finish();
        out.drawImage(full, -left, -top);
        finish({ art, ink: [first - top, last + 1 - top] });
      } catch { finish(); }
    };
    image.src = url;
  });
}

async function loadBrandOutroArtwork(avatarUrl, signal, badgeUrl) {
  if (!artworkPromise) {
    const sources = BRAND_OUTRO_SOURCES;
    const font = typeof FontFace === "function" && document.fonts
      ? new FontFace("DeHubOutro", "url(" + sources.font + ")", { weight: "500" }).load().then(face => { document.fonts.add(face); })
      : Promise.resolve();
    artworkPromise = font.then(() => prepareOutroLogo(sources.mark))
      .catch(error => { artworkPromise = undefined; throw error; });
  }
  // Share only the outlines and font. An avatar and a badge belong to exactly one download.
  const [logo, avatar, badge] = await Promise.all([artworkPromise, loadOutroAvatar(avatarUrl, signal), badgeUrl ? loadOutroBadge(badgeUrl, signal) : undefined]);
  return { logo, avatar, badge };
}
`;
