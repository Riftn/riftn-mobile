import env from "../config/env";

const api = () => (env.API_URL || "https://api.dehub.io/api").replace(/\/+$/, "");

export function accessMaster(path?: string) {
  return path && /^\/nfts\/video\/\d+\/stream\/master\.m3u8\?grant=[a-f0-9]{64}$/.test(path)
    ? api() + path : undefined;
}

// A variant by itself is silent. Always select a master with the audio group.
export function qualityMaster(master: string, resolution: number | "low") {
  if (!resolution) return master;
  const match = /\/videos\/(\d+)\/hls\/([a-z0-9]+)\/master\.m3u8$/i.exec(master);
  if (match) {
    const low = api() + "/media/low/" + match[1] + "/" + match[2] + "/master.m3u8";
    return resolution === "low" ? low : low + "?quality=" + resolution;
  }
  if (master.startsWith(api() + "/nfts/video/") && master.includes("/stream/master.m3u8?grant=")) {
    return master + "&quality=" + resolution;
  }
}
