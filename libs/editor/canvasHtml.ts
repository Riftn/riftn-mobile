import { CHART_ROW_FILTERS_RUNTIME } from "./chartRowFiltersRuntime";
import { STACKED_AREA_BANDS_RUNTIME } from "./stackedAreaBandsRuntime";
import { CHART_DATE_AXIS_RUNTIME } from "./chartDateAxisRuntime";
import { GRAPHIC_TEXT_RUNTIME } from "./graphicTextRuntime";
import { CHART_MARKS_RUNTIME } from "./chartMarksRuntime";
import { BALANCED_TEXT_WRAP_RUNTIME } from "./balancedTextWrapRuntime";
import { TEXT_DIRECTION_RUNTIME } from "./textDirectionRuntime";
import { PICTOGRAM_SYMBOL_RUNTIME } from "./pictogramSymbolRuntime";
import { CHART_CATEGORY_LABEL_RUNTIME } from "./chartCategoryLabelRuntime";
import { PACKED_CIRCLES_CHART_RUNTIME } from "./packedCirclesChartRuntime";
import { PROGRESS_CHARTS_RUNTIME } from "./progressChartsRuntime";
import { CHART_RACE_RUNTIME } from "./chartRaceRuntime";
import { PICTOGRAM_CHART_RUNTIME } from "./pictogramChartRuntime";
import { TREEMAP_CHART_RUNTIME } from "./treemapChartRuntime";
import { HISTOGRAM_CHART_RUNTIME } from "./histogramChartRuntime";
import { FUNNEL_CHART_RUNTIME } from "./funnelChartRuntime";
import { GRAPHIC_FONT_RUNTIME } from "./graphicFontsRuntime";
import { CHART_REFERENCE_RUNTIME } from "./chartReferenceRuntime";
import { DATA_VISUAL_SVG_RUNTIME } from "./dataVisualSvgRuntime";
import { PERCENT_STACKED_SERIES_RUNTIME } from "./percentStackedSeriesRuntime";
import { CHART_LINE_STYLE_RUNTIME } from "./chartLineStyleRuntime";
import { CHART_LEGEND_RUNTIME } from "./chartLegendRuntime";
import { PALETTE_QUANTIZATION_RUNTIME } from "./paletteQuantizationRuntime";
import { CHART_VALUE_FORMAT_RUNTIME } from "./chartValueFormatRuntime";
import { FREEHAND_RUNTIME } from "./freehandRuntime";
import { TABLE_RENDERING_RUNTIME } from "./tableRenderingRuntime";
import { MULTI_SERIES_CHARTS_RUNTIME } from "./multiSeriesChartsRuntime";
import { VECTOR_SYMBOLS_RUNTIME } from "./vectorSymbolsRuntime";
import { CONNECTORS_RUNTIME } from "./connectorsRuntime";
import { PHOTO_TONE_RUNTIME } from "./photoToneRuntime";
import { DESIGN_LINKS_RUNTIME } from "./designLinksRuntime";
import { TEXT_REVEAL_RUNTIME } from "./textRevealRuntime";
import { ENCODER_QUEUE_RUNTIME } from "./encoderQueue";
import { VIDEO_MATTE_PAGE_CACHE_RUNTIME } from "./videoMattePageCache";
import { VIDEO_FRAME_RUNTIME } from "./videoFrame";
/**
 * The page the editor canvas runs in.
 *
 * The design is drawn by a browser canvas inside a WebView, with the same 2D
 * canvas calls the web editor makes in dehubweb src/lib/editor/render.ts and
 * animationPresets.ts. The drawing code below is a line-for-line port of those
 * two files; keep it that way. Any change to how the web draws a clip has to
 * be made here as well, or a design will look different in the two apps.
 *
 * Why a WebView and not a native canvas: installed apps take JS updates over
 * the air but cannot gain a native module that way, and a new native drawing
 * library would crash every binary already in circulation. The WebView is
 * already in the app, and on Android it is the same Chromium canvas the web
 * editor draws with, so the pixels match.
 *
 * Messages in (JSON):  render {snapshot, time, fontCss} · seek {time} · play {time} · pause
 *                      media {id, src} (pictures) · mediaBegin {id, kind, mime} · mediaChunk {id, b64} · mediaEnd {id}
 *                      export {reqId, format, quality} · exportVideo {reqId, width, height, bitrate} · videoAck {reqId} · exportAbort
 *                      stats {reqId, mediaId} · cutout {reqId, mediaId}
 *                      path {reqId, clip, keys, width, height, samples} (a keyed layer's motion path)
 * Messages out (JSON): ready · frame {layers, missing} · exported {reqId, dataUrl} · exportFailed {reqId, error}
 *                      time {time} (while playing) · ended {time} · mediaAck {id} · mediaReady {id, duration, width, height}
 *                      videoProgress {reqId, progress} · videoChunk {reqId, b64, last, ext, done, total} · videoFailed {reqId, error}
 *                      stats {reqId, mean, std, sat} (Auto enhance; null fields when the picture is missing)
 *                      cutoutProgress {reqId, loaded, total} · cutout {reqId, dataUrl, width, height} · cutoutFailed {reqId, error}
 *                      path {reqId, pts, keys} (page pixels)
 *
 * Written as plain ES2017 inside String.raw: no backticks and no "${" below.
 */
import { ENDING_FILE_RUNTIME } from "./endingFileRuntime";
import { ENDING_VISUAL_RUNTIME } from "./endingVisualRuntime";
import { BRAND_OUTRO_DURATION } from "./brandOutro";
import { BRAND_OUTRO_RUNTIME } from "./brandOutroRuntime";
import { BRAND_OUTRO_SOURCES } from "./brandOutroSources";
import { CAPTIONS_WORKER } from "./captionsWorker";
import { MEDIA_LEASES_RUNTIME } from "./mediaLeasesRuntime";
import { AUDIO_TOOLS_RUNTIME, AUDIO_TOOLS_WORKER } from "./audioToolsRuntime";
import { GIF_RUNTIME, GIF_WORKER } from "./gifRuntime";
import { GIF_TIMELINE_RUNTIME } from "./gifTimelineRuntime";
import { VISUAL_FRAME_RUNTIME } from "./visualFrameRuntime";
import { SHOT_RUNTIME } from "./shotRuntime";
import { EXPORT_RANGES_RUNTIME } from "./exportRangesRuntime";
import { VIDEO_MATTE_RUNTIME } from "./videoMatteRuntime";
import { TEXT_LAYOUT_RUNTIME } from "./textLayoutRuntime";
import { DATA_VISUAL_RUNTIME } from "./dataVisualRuntime";
import { GRADIENT_FILL_RUNTIME } from "./gradientFillRuntime";
import { QR_GRAPHIC_RUNTIME } from "./qrGraphicRuntime";
import { SHAPE_GEOMETRY_RUNTIME } from "./shapeGeometryRuntime";

const EDITOR_CANVAS_PAGE = String.raw`<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap">
<style>
html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;}
canvas{display:block;width:100%;height:100%;}
</style>
</head><body>
<canvas id="c" width="1080" height="1080"></canvas>
<script>
(function () {
  "use strict";
  __ENDING_FILE_RUNTIME__
  __ENDING_VISUAL_RUNTIME__
  __BRAND_OUTRO_RUNTIME__
  __MEDIA_LEASES_RUNTIME__
  __EXPORT_RANGES_RUNTIME__
  __GIF_RUNTIME__
  __GIF_TIMELINE_RUNTIME__
  __SHOT_RUNTIME__
  __VISUAL_FRAME_RUNTIME__
  __VIDEO_MATTE_RUNTIME__
  __MULTI_SERIES_CHARTS_RUNTIME__
  __TABLE_RENDERING_RUNTIME__
  __PALETTE_QUANTIZATION_RUNTIME__
  __DATA_VISUAL_RUNTIME__
  __GRADIENT_FILL_RUNTIME__
  __QR_GRAPHIC_RUNTIME__
  __SHAPE_GEOMETRY_RUNTIME__
  __FREEHAND_RUNTIME__
  __VECTOR_SYMBOLS_RUNTIME__
  __CONNECTORS_RUNTIME__
  var canvas = document.getElementById("c");
  var ctx = canvas.getContext("2d");
  var images = new Map();
  var gifImages = new Map(), imageLoads = new Map();
  var matteImages = new Set(), allowedMatteImages = new Set();
  __VIDEO_MATTE_PAGE_CACHE_RUNTIME__
  var matteMeta = new Map(), matteRequests = new Map(), matteSequence = 0;
  var matteInstance = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  var mattePageCache = createVideoMattePageCache(images, function(frame) {
    return new Promise(function(resolve, reject) {
      var reqId = "matte-page-" + matteInstance + "-" + (++matteSequence);
      var timer = setTimeout(function() { matteRequests.delete(reqId); reject(new Error("Background page did not load")); }, 30000);
      matteRequests.set(reqId, { finish: function(error, image) { clearTimeout(timer); matteRequests.delete(reqId); error ? reject(error) : resolve(image); } });
      post({ type: "matteNeed", reqId: reqId, id: frame.mediaId });
    });
  }, function(image) { image.src = ""; });
  function matteFramesOf(ops, time, prefetch) {
    var frames = [];
    ops.forEach(function(op) {
      if (op.clip.kind !== "video" || !op.clip.videoMatte) return;
      var sourceTime = localTimeOf(op, time), frame = videoMatteFrame(op.clip, sourceTime);
      if (!frame) throw new Error("Background-removal frames are missing for this range");
      frames.push(frame);
      if (prefetch) { var next = videoMatteFrame(op.clip, sourceTime + speedOf(op.clip)); if (next && next.mediaId !== frame.mediaId) frames.push(next); }
    });
    return frames;
  }
  function prepareMatteOps(ops, time, prefetch) { try { return mattePageCache.select(matteFramesOf(ops, time, prefetch)); } catch (error) { return Promise.reject(error); } }
  function matteOpsReady(ops, time) {
    try { return matteFramesOf(ops, time, false).every(function(frame) { var image = images.get(frame.mediaId); return image && image.naturalWidth === frame.atlasWidth && image.naturalHeight === frame.atlasHeight; }); } catch (_) { return false; }
  }
  window.addEventListener("pagehide", function() { mattePageCache.dispose(); matteRequests.forEach(function(r) { r.finish(new Error("Canvas closed")); }); });
  var state = null;
  var queued = false;
  var lastFrame = "";

  function post(msg) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  }

  var SUPPORTS_FILTER = (function () {
    try {
      var c = document.createElement("canvas").getContext("2d");
      c.filter = "blur(1px)";
      return c.filter === "blur(1px)";
    } catch (e) { return false; }
  })();

  // ── animationPresets.ts ──
  __DESIGN_LINKS_RUNTIME__
  __TEXT_REVEAL_RUNTIME__
  var IDENTITY = { alpha: 1, scale: 1, dx: 0, dy: 0, blurPx: 0 };
  function easeOut(x) { return 1 - Math.pow(1 - x, 3); }
  function assign(a, b) { var o = {}; var k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
  function stateFor(kind, p, direction) {
    var t = direction === "in" ? easeOut(p) : easeOut(1 - p);
    var inv = 1 - t;
    switch (kind) {
      case "fade": return assign(IDENTITY, { alpha: t });
      case "slide-up": return assign(IDENTITY, { alpha: t, dy: inv * 0.15 });
      case "slide-down": return assign(IDENTITY, { alpha: t, dy: -inv * 0.15 });
      case "slide-left": return assign(IDENTITY, { alpha: t, dx: inv * 0.15 });
      case "slide-right": return assign(IDENTITY, { alpha: t, dx: -inv * 0.15 });
      case "zoom-in": return assign(IDENTITY, { alpha: t, scale: 0.6 + t * 0.4 });
      case "zoom-out": return assign(IDENTITY, { alpha: t, scale: 1 + inv * 0.4 });
      case "pop": return assign(IDENTITY, { alpha: t, scale: 0.4 + t * (1.05 - 0.4) - (t > 0.85 ? (t - 0.85) * 0.33 : 0) });
      case "rise": return assign(IDENTITY, { alpha: t, dy: inv * 0.06, scale: 0.95 + t * 0.05 });
      case "typewriter": return assign(IDENTITY, { textProgress: direction === "in" ? p : 1 - p });
      case "spin": return assign(IDENTITY, { alpha: t, rotation: -180 * inv });
      case "bounce": return assign(IDENTITY, { alpha: t, dy: -Math.abs(Math.sin(t * Math.PI * 2.5)) * inv * 0.13 });
      case "wipe-left": return assign(IDENTITY, { reveals: [{ axis: "x", from: "end", progress: t }] });
      case "wipe-right": return assign(IDENTITY, { reveals: [{ axis: "x", from: "start", progress: t }] });
      case "wipe-up": return assign(IDENTITY, { reveals: [{ axis: "y", from: "end", progress: t }] });
      case "wipe-down": return assign(IDENTITY, { reveals: [{ axis: "y", from: "start", progress: t }] });
      case "blur": return assign(IDENTITY, { alpha: t, blurPx: inv * 12 });
    }
    return assign(IDENTITY, {});
  }
  function merge(a, b) {
    var result = { alpha: a.alpha * b.alpha, scale: a.scale * b.scale, dx: a.dx + b.dx, dy: a.dy + b.dy, blurPx: Math.max(a.blurPx, b.blurPx) };
    if (a.textProgress != null || b.textProgress != null) result.textProgress = Math.min(a.textProgress == null ? 1 : a.textProgress, b.textProgress == null ? 1 : b.textProgress);
    if (a.rotation != null || b.rotation != null) result.rotation = (a.rotation || 0) + (b.rotation || 0);
    if (a.reveals || b.reveals) result.reveals = (a.reveals || []).concat(b.reveals || []);
    return result;
  }
  function computeClipAnimation(clip, t) {
    var local = t - clip.start;
    var remaining = clip.start + clip.duration - t;
    var s = assign(IDENTITY, {});
    var inA = clip.animateIn;
    if (inA && inA.duration > 0 && local < inA.duration) {
      s = merge(s, stateFor(inA.kind, Math.max(0, Math.min(1, local / inA.duration)), "in"));
    }
    var outA = clip.animateOut;
    if (outA && outA.duration > 0 && remaining < outA.duration) {
      s = merge(s, stateFor(outA.kind, Math.max(0, Math.min(1, 1 - remaining / outA.duration)), "out"));
    }
    return s;
  }

  // ── keyframes.ts (easing and resolveClipAt; the editing helpers live in libs/editor/keyframes.ts) ──
  var KEYFRAME_PROPS = ["x", "y", "scale", "rotation", "opacity"];
  var BEZIERS = {
    ease: [0.25, 0.1, 0.25, 1],
    easeIn: [0.42, 0, 1, 1],
    easeOut: [0, 0, 0.58, 1],
    easeInOut: [0.42, 0, 0.58, 1],
    easeInCubic: [0.32, 0, 0.67, 0],
    easeOutCubic: [0.33, 1, 0.68, 1],
    easeInOutCubic: [0.65, 0, 0.35, 1],
    easeInExpo: [0.7, 0, 0.84, 0],
    easeOutExpo: [0.16, 1, 0.3, 1],
    easeInOutExpo: [0.87, 0, 0.13, 1],
    easeInBack: [0.36, 0, 0.66, -0.56],
    easeOutBack: [0.34, 1.56, 0.64, 1],
    easeInOutBack: [0.68, -0.6, 0.32, 1.6],
  };
  function bezierOf(ease) {
    var e = ease == null ? "ease" : ease;
    if (Array.isArray(e)) return e;
    if (e === "linear" || e === "hold") return null;
    return BEZIERS[e] || BEZIERS.ease;
  }
  function cubicBezier(x1, y1, x2, y2, p) {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    var cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    var cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    function sx(u) { return ((ax * u + bx) * u + cx) * u; }
    function sy(u) { return ((ay * u + by) * u + cy) * u; }
    function dx(u) { return (3 * ax * u + 2 * bx) * u + cx; }
    // Newton first; it converges in a few steps for every sane curve.
    var u = p;
    var i;
    for (i = 0; i < 8; i++) {
      var err = sx(u) - p;
      if (Math.abs(err) < 1e-6) return sy(u);
      var d = dx(u);
      if (Math.abs(d) < 1e-6) break;
      u -= err / d;
    }
    // Bisection for the flat spots Newton cannot handle.
    var lo = 0, hi = 1;
    u = p;
    for (i = 0; i < 30; i++) {
      var x = sx(u);
      if (Math.abs(x - p) < 1e-6) break;
      if (x < p) lo = u; else hi = u;
      u = (lo + hi) / 2;
    }
    return sy(u);
  }
  function applyEase(ease, p) {
    if (ease === "hold") return 0;
    var b = bezierOf(ease);
    return b ? cubicBezier(b[0], b[1], b[2], b[3], p) : p;
  }
  function keysOf(clip, prop) { return (clip.keyframes && clip.keyframes[prop]) || []; }
  function isAnimated(clip) {
    var k = clip.keyframes;
    if (!k) return false;
    return KEYFRAME_PROPS.some(function (p) { return !!(k[p] && k[p].length); });
  }
  function valueAt(keys, t) {
    if (keys.length === 1 || t <= keys[0].t) return keys[0].v;
    var last = keys[keys.length - 1];
    if (t >= last.t) return last.v;
    for (var i = 0; i < keys.length - 1; i++) {
      var a = keys[i];
      var b = keys[i + 1];
      if (t < b.t) {
        var span = b.t - a.t;
        if (span <= 0) return b.v;
        return a.v + (b.v - a.v) * applyEase(a.ease, (t - a.t) / span);
      }
    }
    return last.v;
  }
  // The clip as it stands at timeline time t, keyed values baked into its
  // transform (and text anchor). Unanimated clips come back untouched.
  function resolveClipAt(clip, t) {
    if (!isAnimated(clip)) return clip;
    var local = t - clip.start;
    var tr = assign(DEFAULT_TRANSFORM, clip.transform || {});
    var out = assign(clip, {});
    KEYFRAME_PROPS.forEach(function (p) {
      if (p === "scale" && clip.kind === "text") return;
      var keys = keysOf(clip, p);
      if (!keys.length) return;
      var v = valueAt(keys, local);
      tr[p] = v;
      if (clip.kind === "text" && (p === "x" || p === "y")) out[p] = v;
    });
    out.transform = tr;
    return out;
  }

  // ── render.ts ──
  var DEFAULT_TRANSFORM = { x: 0.5, y: 0.5, scale: 1, rotation: 0 };

  function getTransform(clip) {
    var t = assign(DEFAULT_TRANSFORM, clip.transform || {});
    if (clip.kind === "text") { t.x = clip.x; t.y = clip.y; t.scale = 1; }
    return t;
  }
  function isVisualClip(clip) { return clip.kind === "video" || clip.kind === "image" || clip.kind === "text" || clip.kind === "shape"; }
  function mediaSource(clip, sourceTime) {
    if (clip.kind === "video") {
      var v = videoAliases.get(clip.id) || videos.get(clip.mediaId);
      return v && v.videoWidth ? { el: v, w: v.videoWidth, h: v.videoHeight } : null;
    }
    if (clip.kind !== "image") return null;
    var img = images.get(clip.mediaId);
    var gif = gifImages.get(clip.mediaId);
    return img && img.naturalWidth ? { el: gif && sourceTime != null ? gif.frame(sourceTime) : img, w: img.naturalWidth, h: img.naturalHeight } : null;
  }
  function cropOf(clip) {
    var c = clip.crop;
    function cl(v) { return Math.max(0, Math.min(0.9, v == null ? 0 : v)); }
    var left = cl(c && c.left), top = cl(c && c.top);
    var right = Math.min(cl(c && c.right), 0.95 - left);
    var bottom = Math.min(cl(c && c.bottom), 0.95 - top);
    return { left: left, top: top, right: right, bottom: bottom };
  }
  function fontFor(text, size) { return (text.italic ? "italic " : "") + text.fontWeight + " " + size + "px " + text.fontFamily; }
  __TEXT_LAYOUT_RUNTIME__
  function setLetterSpacing(c, px) { c.letterSpacing = px + "px"; }
  function layoutText(c, text, W, H) {
    c.save();
    c.direction = resolvedTextDirection(text.text, text.direction);
    var result = measuredTextLayout(text, W, H, function(line, size, spacing) {
      c.font = fontFor(text, size);
      setLetterSpacing(c, spacing);
      return c.measureText(line).width;
    });
    c.restore();
    return result;
  }
  function clipBox(c, clip, W, H) {
    var tr = getTransform(clip);
    if (clip.kind === "text") {
      var l = layoutText(c, clip, W, H);
      var w = (l.curve ? l.curve.width : l.maxW) + l.pad * 2;
      var h = (l.curve ? l.curve.height : l.height) + l.pad * 2;
      var ax = clip.x * W;
      var cx = clip.align === "centre" ? ax : clip.align === "left" ? ax + (l.curve ? l.curve.width : l.maxW) / 2 : ax - (l.curve ? l.curve.width : l.maxW) / 2;
      return { cx: cx, cy: clip.y * H, w: w, h: h, rotation: tr.rotation };
    }
    if (clip.kind === "shape") {
      return { cx: tr.x * W, cy: tr.y * H, w: Math.max(1, clip.w * W * tr.scale), h: Math.max(1, clip.h * H * tr.scale), rotation: tr.rotation };
    }
    var m = mediaSource(clip);
    if (!m || !m.w || !m.h) return null;
    var cr = cropOf(clip);
    var sw = m.w * (1 - cr.left - cr.right);
    var sh = m.h * (1 - cr.top - cr.bottom);
    var fit = clip.fit === "cover" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
    return { cx: tr.x * W, cy: tr.y * H, w: sw * fit * tr.scale, h: sh * fit * tr.scale, rotation: tr.rotation };
  }
  function effectsList(clip) {
    var e = (clip.kind === "video" || clip.kind === "image") ? clip.effects : null;
    var out = [];
    if (!e) return out;
    if (e.brightness !== undefined && e.brightness !== 1) out.push(["brightness", e.brightness]);
    if (e.contrast !== undefined && e.contrast !== 1) out.push(["contrast", e.contrast]);
    if (e.saturation !== undefined && e.saturation !== 1) out.push(["saturate", e.saturation]);
    if (e.grayscale !== undefined && e.grayscale > 0) out.push(["grayscale", e.grayscale]);
    if (e.sepia !== undefined && e.sepia > 0) out.push(["sepia", e.sepia]);
    if (e.hueRotate !== undefined && e.hueRotate !== 0) out.push(["hue-rotate", e.hueRotate]);
    if (e.invert !== undefined && e.invert > 0) out.push(["invert", e.invert]);
    return out;
  }
  function cssFilterFor(clip, extraBlur) {
    var parts = effectsList(clip).map(function (f) { return f[0] + "(" + f[1] + (f[0] === "hue-rotate" ? "deg" : "") + ")"; });
    var e = (clip.kind === "video" || clip.kind === "image") ? clip.effects : null;
    var totalBlur = ((e && e.blur) || 0) + extraBlur;
    if (totalBlur > 0) parts.push("blur(" + totalBlur + "px)");
    return parts.length ? parts.join(" ") : "none";
  }
  function hexToRgba(hex, alpha) {
    var h = hex.replace("#", "");
    var full = h.length === 3 ? h.split("").map(function (c) { return c + c; }).join("") : (h + "000000").slice(0, Math.max(6, h.length));
    var n = parseInt(full.slice(0, 6), 16);
    return "rgba(" + ((n >> 16) & 255) + ", " + ((n >> 8) & 255) + ", " + (n & 255) + ", " + alpha + ")";
  }
  function applyShadow(c, clip, H) {
    var s = clip.shadow;
    if (!s || s.opacity <= 0) return;
    var k = H / 1080;
    c.shadowColor = hexToRgba(s.color, s.opacity);
    c.shadowBlur = s.blur * k;
    c.shadowOffsetX = s.offsetX * k;
    c.shadowOffsetY = s.offsetY * k;
  }
  function clearShadow(c) { c.shadowColor = "transparent"; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; }
  function roundRectPath(c, x, y, w, h, r, append) {
    var rr = Math.max(0, Math.min(r, w / 2, h / 2));
    if (!append) c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function drawClip(c, W, H, keyed, t, sourceTime) {
    if (!isVisualClip(keyed) || keyed.hidden) return;
    // Keyframed placement is baked in first; everything below sees a plain clip.
    var clip = resolveClipAt(keyed, t);
    var box = clipBox(c, clip, W, H);
    if (!box) return;
    var tr = getTransform(clip);
    var anim = computeClipAnimation(clip, t);
    var baseAlpha = c.globalAlpha;
    c.save();
    c.translate(W / 2 + anim.dx * W, H / 2 + anim.dy * H);
    if (anim.scale !== 1) c.scale(anim.scale, anim.scale);
    c.translate(-W / 2, -H / 2);
    c.translate(box.cx, box.cy);
    if (tr.rotation) c.rotate((tr.rotation * Math.PI) / 180);
    if (tr.flipH || tr.flipV) c.scale(tr.flipH ? -1 : 1, tr.flipV ? -1 : 1);
    if (anim.rotation) c.rotate(anim.rotation * Math.PI / 180);
    for (const reveal of anim.reveals || []) {
      const progress = Math.max(0, Math.min(1, reveal.progress));
      const width = reveal.axis === "x" ? box.w * progress : box.w;
      const height = reveal.axis === "y" ? box.h * progress : box.h;
      const x = -box.w / 2 + (reveal.axis === "x" && reveal.from === "end" ? box.w - width : 0);
      const y = -box.h / 2 + (reveal.axis === "y" && reveal.from === "end" ? box.h - height : 0);
      c.beginPath();
      c.rect(x, y, width, height);
      c.clip();
    }
    // Text no longer fades in by default (web render.ts): a fade is an explicit animation.
    c.globalAlpha = baseAlpha * anim.alpha * (tr.opacity == null ? 1 : tr.opacity);
    var filter = cssFilterFor(clip, anim.blurPx);
    if (SUPPORTS_FILTER) c.filter = filter;
    if (clip.blend && clip.blend !== "normal") c.globalCompositeOperation = clip.blend;
    if (clip.kind === "text") drawText(c, clip, box, W, H, anim.textProgress);
    else if (clip.kind === "shape") drawShape(c, clip, box, H, t);
    else drawMedia(c, clip, box, H, sourceTime == null ? clip.trimIn + (t - clip.start) * speedOf(clip) : sourceTime);
    c.restore();
  }

  var matteCanvas = null;
  function drawMedia(c, clip, box, H, sourceTime) {
    var m = mediaSource(clip, sourceTime);
    if (!m) return;
    var cr = cropOf(clip);
    var sx = m.w * cr.left, sy = m.h * cr.top;
    var sw = m.w * (1 - cr.left - cr.right), sh = m.h * (1 - cr.top - cr.bottom);
    var el = m.el;
    if (clip.kind === "video" && clip.videoMatte) {
      var frame = videoMatteFrame(clip, sourceTime), image = frame ? images.get(frame.mediaId) : null;
      if (!frame || !image || image.naturalWidth !== frame.atlasWidth || image.naturalHeight !== frame.atlasHeight) return;
      if (!matteCanvas) matteCanvas = document.createElement("canvas");
      var scale = Math.min(1, 1920 / Math.max(sw, sh));
      var width = Math.max(1, Math.round(sw * scale)), height = Math.max(1, Math.round(sh * scale));
      if (matteCanvas.width !== width) matteCanvas.width = width;
      if (matteCanvas.height !== height) matteCanvas.height = height;
      var g = matteCanvas.getContext("2d"); if (!g) return;
      g.setTransform(1, 0, 0, 1, 0, 0); if (SUPPORTS_FILTER) g.filter = "none"; g.globalAlpha = 1; g.globalCompositeOperation = "copy";
      g.drawImage(el, sx, sy, sw, sh, 0, 0, width, height);
      g.globalCompositeOperation = "destination-in";
      g.drawImage(image, frame.x + frame.width * cr.left, frame.y + frame.height * cr.top, frame.width * (1 - cr.left - cr.right), frame.height * (1 - cr.top - cr.bottom), 0, 0, width, height);
      g.globalCompositeOperation = "source-over";
      el = matteCanvas; sx = 0; sy = 0; sw = width; sh = height;
    }
    if (!SUPPORTS_FILTER && effectsList(clip).length) {
      // Engines without ctx.filter get the same colour maths done by hand.
      el = filteredCrop(clip, { el: el, w: sw, h: sh }, sx, sy, sw, sh);
      sx = 0; sy = 0; sw = el.width; sh = el.height;
    }
    if (needsGrade(clip.effects)) {
      var graded = grade(el, sx, sy, sw, sh, Math.abs(box.w), Math.abs(box.h), clip.effects);
      if (graded) { el = graded.el; sx = 0; sy = 0; sw = graded.w; sh = graded.h; }
    }
    var x = -box.w / 2, y = -box.h / 2;
    var r = ((clip.radius || 0) / 1080) * H;
    function framePath() {
      if (clip.frame && clip.frame !== "rect") shapePath(c, clip.frame, box.w, box.h, 0);
      else roundRectPath(c, x, y, box.w, box.h, r);
    }
    if (r > 0 || (clip.frame && clip.frame !== "rect")) {
      if (clip.shadow && clip.shadow.opacity > 0) {
        c.save();
        applyShadow(c, clip, H);
        c.fillStyle = "#000";
        framePath();
        c.fill();
        c.restore();
      }
      c.save();
      framePath();
      c.clip();
      c.drawImage(el, sx, sy, sw, sh, x, y, box.w, box.h);
      c.restore();
    } else {
      applyShadow(c, clip, H);
      c.drawImage(el, sx, sy, sw, sh, x, y, box.w, box.h);
      clearShadow(c);
    }
    if (clip.border && clip.border.width > 0) {
      c.save(); framePath(); c.globalAlpha *= paintOpacity(clip.border.opacity); c.lineWidth = clip.border.width * H / 1080; c.strokeStyle = clip.border.color;
      c.setLineDash((Array.isArray(clip.border.dash) ? clip.border.dash : []).filter(function(n) { return Number.isFinite(n) && n >= 0; }).slice(0, 8).map(function(n) { return n * H / 1080; }));
      c.lineDashOffset = strokeDashOffset(clip.border.dashOffset) * H / 1080;
      c.stroke(); c.restore();
    }
  }

  // ── colour grading: warmth, tint, vignette (web render.ts grade) ──
  __PHOTO_TONE_RUNTIME__
  var scratch = null;
  var stillGradeCache = new WeakMap();
  function needsGrade(e) { return !!e && (!!e.warmth || !!e.tint || !!e.vignette || !!e.scanlines || !!e.halation || needsPhotoTone(e)); }
  var glowScratch = null;
  // Red glow from a tiny copy of the frame scaled back up (web render.ts drawHalation).
  function drawHalation(g, source, cw, ch, amount) {
    var sw = Math.max(1, Math.round(cw / 24)), sh = Math.max(1, Math.round(ch / 24));
    if (!glowScratch) glowScratch = document.createElement("canvas");
    if (glowScratch.width !== sw) glowScratch.width = sw;
    if (glowScratch.height !== sh) glowScratch.height = sh;
    var s = glowScratch.getContext("2d");
    if (!s) return;
    s.globalCompositeOperation = "copy"; s.globalAlpha = 1;
    s.drawImage(source, 0, 0, sw, sh);
    s.globalCompositeOperation = "multiply"; s.fillStyle = "#ff5a3c"; s.fillRect(0, 0, sw, sh);
    g.globalCompositeOperation = "screen";
    g.globalAlpha = Math.min(1, amount) * 0.6;
    g.imageSmoothingEnabled = true;
    g.drawImage(glowScratch, 0, 0, sw, sh, -cw * 0.02, -ch * 0.02, cw * 1.04, ch * 1.04);
  }
  function drawScanlines(g, cw, ch, amount) {
    var pitch = Math.max(3, ch / 160);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#000000";
    for (var y = 0; y < ch; y += pitch) {
      g.globalAlpha = Math.min(1, amount) * 0.4;
      g.fillRect(0, y, cw, pitch * 0.35);
      g.globalAlpha = Math.min(1, amount) * 0.18;
      g.fillRect(0, y + pitch * 0.35, cw, pitch * 0.2);
    }
  }
  function grade(el, sx, sy, sw, sh, w, h, e) {
    var k = Math.min(1, 1600 / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * k));
    var ch = Math.max(1, Math.round(h * k));
    var still = el instanceof HTMLImageElement ? el : null;
    var cacheKey = still ? [still.currentSrc || still.src, sx, sy, sw, sh, cw, ch, JSON.stringify(e)].join("|") : "";
    var cached = still ? stillGradeCache.get(still) : null;
    if (cached && cached.key === cacheKey) return cached;
    if (!scratch) scratch = document.createElement("canvas");
    if (scratch.width !== cw) scratch.width = cw;
    if (scratch.height !== ch) scratch.height = ch;
    var g = scratch.getContext("2d");
    if (!g) return null;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    if (SUPPORTS_FILTER) g.filter = "none";
    g.globalCompositeOperation = "copy";
    g.drawImage(el, sx, sy, sw, sh, 0, 0, cw, ch);
    if (needsPhotoTone(e)) {
      var image = g.getImageData(0, 0, cw, ch);
      applyPhotoTone(image.data, e, true, cw, ch); g.putImageData(image, 0, 0);
    }
    function fillBlend(colour, alpha, mode) {
      g.globalCompositeOperation = mode;
      g.globalAlpha = alpha;
      g.fillStyle = colour;
      g.fillRect(0, 0, cw, ch);
    }
    var warmth = Math.max(-1, Math.min(1, e.warmth || 0));
    if (warmth) fillBlend(warmth > 0 ? "#ff9a2e" : "#2e7bff", Math.abs(warmth) * 0.35, "soft-light");
    var tint = Math.max(-1, Math.min(1, e.tint || 0));
    if (tint) fillBlend(tint > 0 ? "#ff3ec8" : "#3eff6a", Math.abs(tint) * 0.3, "soft-light");
    var vignette = Math.max(0, Math.min(1, e.vignette || 0));
    if (vignette) {
      var grad = g.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.25, cw / 2, ch / 2, Math.hypot(cw, ch) / 2);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0," + (0.85 * vignette) + ")");
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      g.fillStyle = grad;
      g.fillRect(0, 0, cw, ch);
    }
    var halation = Math.max(0, Math.min(1, e.halation || 0));
    if (halation) drawHalation(g, scratch, cw, ch, halation);
    var scanlines = Math.max(0, Math.min(1, e.scanlines || 0));
    if (scanlines) drawScanlines(g, cw, ch, scanlines);
    // Put the source's own transparency back, so a cut-out never tints what is under it.
    g.globalCompositeOperation = "destination-in";
    g.globalAlpha = 1;
    g.drawImage(el, sx, sy, sw, sh, 0, 0, cw, ch);
    g.globalCompositeOperation = "source-over";
    if (still) {
      var copy = document.createElement("canvas"); copy.width = cw; copy.height = ch;
      var context = copy.getContext("2d");
      if (context) { context.drawImage(scratch, 0, 0); var result = { key: cacheKey, el: copy, w: cw, h: ch }; stillGradeCache.set(still, result); return result; }
    }
    return { el: scratch, w: cw, h: ch };
  }

  // ── shapes (web render.ts shapePath / drawShape) ──
  function shapePath(c, shape, w, h, radius, points, geometry) {
    var hw = w / 2, hh = h / 2, i, a, x, y;
    c.beginPath();
    var polygon = shapePolygon(shape, w, h, geometry);
    if (polygon) { polygon.forEach(function(point, index) { if (index === 0) c.moveTo(point[0], point[1]); else c.lineTo(point[0], point[1]); }); c.closePath(); return; }
    switch (shape) {
      case "path": {
        // Midpoint quadratic smoothing through the stroke's samples.
        var p = points || [];
        if (!p.length) return;
        var X = function (n) { return p[n][0] * w; };
        var Y = function (n) { return p[n][1] * h; };
        c.moveTo(X(0), Y(0));
        if (p.length === 1) { c.lineTo(X(0) + 0.01, Y(0)); return; }
        for (i = 1; i < p.length - 1; i++) c.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
        c.lineTo(X(p.length - 1), Y(p.length - 1));
        return;
      }
      case "rect": roundRectPath(c, -hw, -hh, w, h, radius); return;
      case "ellipse": c.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2); break;
      case "triangle": c.moveTo(0, -hh); c.lineTo(hw, hh); c.lineTo(-hw, hh); break;
      case "hexagon":
        for (i = 0; i < 6; i++) { a = (Math.PI / 3) * i; x = Math.cos(a) * hw; y = Math.sin(a) * hh; if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); }
        break;
      case "star":
        for (i = 0; i < 10; i++) {
          a = -Math.PI / 2 + (Math.PI / 5) * i;
          var r = i % 2 === 0 ? 1 : 0.42;
          x = Math.cos(a) * hw * r; y = Math.sin(a) * hh * r;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        break;
      case "heart":
        c.moveTo(0, hh);
        c.bezierCurveTo(-hw * 1.1, hh * 0.1, -hw * 0.9, -hh * 1.1, 0, -hh * 0.45);
        c.bezierCurveTo(hw * 0.9, -hh * 1.1, hw * 1.1, hh * 0.1, 0, hh);
        break;
      case "line": c.moveTo(-hw, 0); c.lineTo(hw, 0); return;
      case "arrow": {
        var head = Math.min(w * 0.3, Math.max(h * 1.5, 12));
        c.moveTo(-hw, 0); c.lineTo(hw, 0);
        c.moveTo(hw - head, -head * 0.6); c.lineTo(hw, 0); c.lineTo(hw - head, head * 0.6);
        return;
      }
    }
    c.closePath();
  }
  function strokeDashOffset(value) { return typeof value === "number" && Number.isFinite(value) ? Math.max(-1000000, Math.min(1000000, value)) : 0; }
  function paintOpacity(value) { return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1; }
  function drawShape(c, clip, box, H, time) {
    if (clip.photoFrame) {
      drawShape(c, Object.assign({}, clip, { photoFrame: false }), box, H, time);
      var size = Math.min(box.w, box.h) * 0.35;
      c.fillStyle = "#94a3b8"; c.beginPath(); c.moveTo(-size, size * 0.65); c.lineTo(-size * 0.2, -size * 0.45); c.lineTo(size * 0.25, size * 0.2); c.lineTo(size * 0.55, -size * 0.2); c.lineTo(size, size * 0.65); c.closePath(); c.fill();
      c.beginPath(); c.arc(size * 0.55, -size * 0.65, size * 0.18, 0, Math.PI * 2); c.fill(); return;
    }
    if (clip.qr) { drawQrGraphic(c, box.w, box.h, clip.qr); return; }
    if (clip.chart || clip.table) { drawDataVisual(c, box.w, box.h, clip.chart, clip.table, time == null ? undefined : (time - clip.start) / Math.max(0.001, clip.duration)); return; }
    var k = H / 1080;
    var open = clip.shape === "line" || clip.shape === "arrow" || (clip.shape === "path" && !clip.closedPath);
    if (clip.connector) {
      var connectorStroke = clip.stroke || { color: clip.fill || "#ffffff", width: 8 };
      if (connectorStroke.width <= 0) return;
      c.lineWidth = connectorStroke.width * k;
      c.strokeStyle = createGradientFill(c, box.w, box.h, clip.gradient) || connectorStroke.color;
      c.setLineDash((connectorStroke.dash || []).filter(Number.isFinite).slice(0, 8).map(function(value) { return Math.max(0, value) * k; }));
      c.lineDashOffset = strokeDashOffset(connectorStroke.dashOffset) * H / 1080;
      var connectorAlpha = c.globalAlpha; c.globalAlpha *= paintOpacity(connectorStroke.opacity); applyShadow(c, clip, H); drawConnector(c, box.w, box.h, clip.connector); clearShadow(c); c.globalAlpha = connectorAlpha; return;
    }
    if (clip.symbol) vectorSymbolPath(c, box.w, box.h, clip.symbol);
    else if (clip.shape === "path") freehandPath(c, box.w, box.h, clip.points || [], clip.pathSmoothing == null ? 1 : clip.pathSmoothing, !!clip.closedPath);
    else shapePath(c, clip.shape, box.w, box.h, (clip.radius || 0) * k, clip.points, clip.geometry);
    applyShadow(c, clip, H);
    var gradient = createGradientFill(c, box.w, box.h, clip.gradient);
    if (!open && (clip.fill || (!clip.symbol && gradient))) { c.fillStyle = gradient || clip.fill; var fillAlpha = c.globalAlpha; c.globalAlpha *= paintOpacity(clip.fillOpacity); c.fill(); c.globalAlpha = fillAlpha; clearShadow(c); }
    var stroke = clip.stroke || (open ? { color: clip.fill || "#ffffff", width: 8 } : null);
    if (stroke && stroke.width > 0) {
      c.setLineDash((Array.isArray(stroke.dash) ? stroke.dash : []).filter(function(n) { return Number.isFinite(n) && n >= 0; }).slice(0, 8).map(function(n) { return n * k; }));
      c.lineDashOffset = strokeDashOffset(stroke.dashOffset) * H / 1080;
      c.lineWidth = stroke.width * k;
      c.strokeStyle = (open || clip.symbol && !clip.fill) && gradient ? gradient : stroke.color;
      c.lineJoin = clip.strokeJoin || "round";
      c.lineCap = clip.shape === "path" && clip.points && clip.points.length === 1 ? "round" : clip.strokeCap || "round";
      var strokeAlpha = c.globalAlpha; c.globalAlpha *= paintOpacity(stroke.opacity); c.stroke(); c.globalAlpha = strokeAlpha;
    }
    clearShadow(c);
  }

  function drawText(c, text, box, W, H, progress) {
    c.direction = resolvedTextDirection(text.text, text.direction);
    var rtl = c.direction === "rtl";
    var textAlpha = c.globalAlpha, fillAlpha = paintOpacity(text.fillOpacity);
    var l = layoutText(c, text, W, H);
    c.font = fontFor(text, l.size);
    setLetterSpacing(c, l.spacing);
    c.textBaseline = "middle";
    c.textAlign = text.align === "centre" ? "center" : text.align;
    var ax = text.align === "centre" ? 0 : text.align === "left" ? -l.maxW / 2 : l.maxW / 2;
    var startY = -(l.height - l.lh) / 2;
    var lines = progress == null ? l.lines : textRevealLines(l.lines, progress);
    var leftFor = function(i) { return text.align === "centre" ? ax - l.widths[i] / 2 : text.align === "left" ? ax + (l.offsets?.[i] ?? 0) : ax + (l.offsets?.[i] ?? 0) - l.widths[i]; };
    var drawX = function(i) { return progress == null ? ax + (l.offsets?.[i] ?? 0) : rtl ? leftFor(i) + l.widths[i] : leftFor(i); };
    if (progress != null) c.textAlign = rtl ? "right" : "left";
    if (text.background && text.background.opacity > 0) {
      var radius = Math.max(0, (text.background.radius / 1080) * H);
      var a = c.globalAlpha;
      c.globalAlpha = a * text.background.opacity;
      c.fillStyle = text.background.color;
      applyShadow(c, text, H);
      if (text.background.perLine && !l.curve) {
        var padding = Math.max(0, text.background.padding / 1080 * H * l.scale);
        c.beginPath();
        l.lines.forEach(function(line, index) { if (line.trim()) roundRectPath(c, leftFor(index) - padding, startY + l.lineY[index] - l.size / 2 - padding, l.widths[index] + padding * 2, l.size + padding * 2, radius * l.scale, true); });
      } else roundRectPath(c, -box.w / 2, -box.h / 2, box.w, box.h, radius);
      c.fill();
      clearShadow(c);
      c.globalAlpha = a;
    } else {
      applyShadow(c, text, H);
    }
    const drawEcho = (value, x, y) => {
      const alpha = c.globalAlpha, fill = c.fillStyle;
      for (const layer of (text.echo || []).slice(0, 3)) {
        if (!/^#[\da-f]{6}$/i.test(layer.colour) || ![layer.x, layer.y, layer.opacity].every(Number.isFinite)) continue;
        c.globalAlpha = alpha * fillAlpha * Math.max(0, Math.min(1, layer.opacity));
        c.fillStyle = layer.colour;
        c.fillText(value, x + Math.max(-100, Math.min(100, layer.x)) / 1080 * H * l.scale, y + Math.max(-100, Math.min(100, layer.y)) / 1080 * H * l.scale);
      }
      c.globalAlpha = alpha; c.fillStyle = fill;
    };
    if (l.curve) {
      c.textAlign = "center";
      setLetterSpacing(c, 0);
      const glyphs = l.curve.glyphs;
      const visible = progress == null ? glyphs.length : Math.floor(glyphs.length * Math.max(0, Math.min(1, progress)) + 1e-7);
      const outline = text.stroke || (text.hollow ? { color: text.color, width: 3 } : null);
      c.fillStyle = createGradientFill(c, box.w, box.h, text.gradient) || text.color;
      if (outline) {
        c.strokeStyle = outline.color;
        c.lineWidth = outline.width / 1080 * H * l.scale;
        c.lineJoin = "round";
        c.setLineDash((Array.isArray(outline.dash) ? outline.dash : []).filter(n => Number.isFinite(n) && n >= 0).slice(0, 8).map(n => n * H / 1080));
        c.lineDashOffset = strokeDashOffset(outline.dashOffset) * H / 1080;
      }
      glyphs.slice(0, visible).forEach(glyph => {
        c.save();
        c.translate(glyph.x, glyph.y);
        c.rotate(glyph.rotation);
        drawEcho(glyph.text, 0, 0);
        if (outline && outline.width > 0) { c.globalAlpha = textAlpha * paintOpacity(outline.opacity); c.strokeText(glyph.text, 0, 0); }
        c.globalAlpha = textAlpha * fillAlpha;
        if (!text.hollow) c.fillText(glyph.text, 0, 0);
        clearShadow(c);
        if (text.strikethrough) c.fillRect(-glyph.width / 2, 0, glyph.width, Math.max(1, l.size * 0.055));
        if (text.underline) c.fillRect(-glyph.width / 2, l.size * 0.45, glyph.width, Math.max(1, l.size * 0.06));
        c.restore();
      });
      clearShadow(c);
      return;
    }
    lines.forEach((line, index) => drawEcho(line, drawX(index), startY + l.lineY[index]));
    var textStroke = text.stroke || (text.hollow ? { color: text.color, width: 3 } : null);
    if (textStroke && textStroke.width > 0) {
      c.setLineDash((Array.isArray(textStroke.dash) ? textStroke.dash : []).filter(function(n) { return Number.isFinite(n) && n >= 0; }).slice(0, 8).map(function(n) { return n * H / 1080; }));
      c.lineDashOffset = strokeDashOffset(textStroke.dashOffset) * H / 1080;
      c.lineWidth = (textStroke.width / 1080) * H * l.scale;
      c.strokeStyle = textStroke.color;
      c.lineJoin = "round";
      c.globalAlpha = textAlpha * paintOpacity(textStroke.opacity);
      lines.forEach(function (ln, i) { c.strokeText(ln, drawX(i), startY + l.lineY[i]); });
      c.globalAlpha = textAlpha;
      clearShadow(c);
    }
    c.fillStyle = createGradientFill(c, box.w, box.h, text.gradient) || text.color;
    c.globalAlpha = textAlpha * fillAlpha;
    if (!text.hollow) lines.forEach(function (ln, i) { c.fillText(ln, drawX(i), startY + l.lineY[i]); });
    clearShadow(c);
    if (text.strikethrough) {
      l.lines.forEach(function(line, i) {
        var width = progress == null ? l.widths[i] : c.measureText(lines[i]).width, left = rtl && progress != null ? leftFor(i) + l.widths[i] - width : leftFor(i);
        c.fillRect(left, startY + l.lineY[i], width, Math.max(1, l.size * 0.055));
      });
    }
    if (text.underline) {
      var thick = Math.max(1, l.size * 0.06);
      l.lines.forEach(function (_, i) {
        var w = progress == null ? l.widths[i] : c.measureText(lines[i]).width;
        var left = rtl && progress != null ? leftFor(i) + l.widths[i] - w : leftFor(i);
        c.fillRect(left, startY + l.lineY[i] + l.size * 0.45, w, thick);
      });
    }
    c.globalAlpha = textAlpha;
  }

  // ── colour maths for engines without ctx.filter (CSS Filter Effects spec) ──
  var filterCache = new Map();
  function matrixFor(name, v) {
    var a;
    if (name === "saturate") {
      return [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v];
    }
    if (name === "grayscale") {
      a = 1 - Math.min(1, v);
      return [0.2126 + 0.7874 * a, 0.7152 - 0.7152 * a, 0.0722 - 0.0722 * a, 0.2126 - 0.2126 * a, 0.7152 + 0.2848 * a, 0.0722 - 0.0722 * a, 0.2126 - 0.2126 * a, 0.7152 - 0.7152 * a, 0.0722 + 0.9278 * a];
    }
    if (name === "sepia") {
      a = 1 - Math.min(1, v);
      return [0.393 + 0.607 * a, 0.769 - 0.769 * a, 0.189 - 0.189 * a, 0.349 - 0.349 * a, 0.686 + 0.314 * a, 0.168 - 0.168 * a, 0.272 - 0.272 * a, 0.534 - 0.534 * a, 0.131 + 0.869 * a];
    }
    if (name === "hue-rotate") {
      var r = (v * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
      return [0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
              0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283,
              0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072];
    }
    return null;
  }
  function filteredCrop(clip, m, sx, sy, sw, sh) {
    var list = effectsList(clip);
    var key = clip.mediaId + "|" + [sx, sy, sw, sh].join(",") + "|" + JSON.stringify(list);
    var hit = filterCache.get(key);
    if (hit && clip.kind !== "video" && !gifImages.has(clip.mediaId)) return hit;
    var k = Math.min(1, 1600 / Math.max(sw, sh));
    var tmp = document.createElement("canvas");
    tmp.width = Math.max(1, Math.round(sw * k));
    tmp.height = Math.max(1, Math.round(sh * k));
    var tc = tmp.getContext("2d");
    tc.drawImage(m.el, sx, sy, sw, sh, 0, 0, tmp.width, tmp.height);
    var data = tc.getImageData(0, 0, tmp.width, tmp.height);
    var px = data.data;
    for (var i = 0; i < px.length; i += 4) {
      var R = px[i] / 255, G = px[i + 1] / 255, B = px[i + 2] / 255;
      for (var j = 0; j < list.length; j++) {
        var name = list[j][0], v = list[j][1];
        if (name === "brightness") { R *= v; G *= v; B *= v; }
        else if (name === "contrast") { var o = 0.5 - 0.5 * v; R = R * v + o; G = G * v + o; B = B * v + o; }
        else if (name === "invert") { R = v + R * (1 - 2 * v); G = v + G * (1 - 2 * v); B = v + B * (1 - 2 * v); }
        else {
          var mx = matrixFor(name, v);
          var r2 = mx[0] * R + mx[1] * G + mx[2] * B;
          var g2 = mx[3] * R + mx[4] * G + mx[5] * B;
          var b2 = mx[6] * R + mx[7] * G + mx[8] * B;
          R = r2; G = g2; B = b2;
        }
        R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      }
      px[i] = R * 255; px[i + 1] = G * 255; px[i + 2] = B * 255;
    }
    tc.putImageData(data, 0, 0);
    if (filterCache.size > 24) filterCache.clear();
    if (clip.kind !== "video" && !gifImages.has(clip.mediaId)) filterCache.set(key, tmp);
    return tmp;
  }

  // ── fonts: stylesheets chosen app-side (libs/editor/fonts.ts), as the web picks them ──
  var fontLinks = new Map();
  var activeFontCss = [];
  function addFontCss(hrefs, active) {
    if (active !== false) activeFontCss = (hrefs || []).slice();
    (hrefs || []).forEach(function (href) {
      if (fontLinks.has(href)) return;
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      var promise = new Promise(function(resolve, reject) {
        var timer = setTimeout(function() { link.onload = null; link.onerror = null; reject(new Error("A design font could not be loaded")); }, 8000);
        link.onload = function() { clearTimeout(timer); requestedFaces.clear(); if (state) ensureFonts(state.snapshot); schedule(); resolve(); };
        link.onerror = function() { clearTimeout(timer); reject(new Error("A design font could not be loaded")); };
      });
      promise.catch(function() {});
      fontLinks.set(href, promise);
      document.head.appendChild(link);
    });
  }
  var requestedFaces = new Set();
  function designFontFaces(snapshot) {
    var faces = new Map();
    function add(face, sample) { var previous = faces.get(face); faces.set(face, { face: face, sample: ((previous ? previous.sample : "") + " " + sample).slice(0, 1000) }); }
    snapshot.clips.forEach(function(c) {
      if (c.kind === "text" && !c.hidden) add((c.italic ? "italic " : "") + c.fontWeight + " 48px " + c.fontFamily, c.text.slice(0, 1000) || "Design");
      else if (c.kind === "shape" && !c.hidden && (c.chart || c.table)) { var graphic = c.table || c.chart, family = graphicFontCss(graphic.fontFamily), sample = graphicFontSample(graphic); [400, 500, 600, 700].forEach(function(weight) { add(weight + " 48px " + family, sample); }); }
    });
    return Array.from(faces.values());
  }
  function ensureFonts(snapshot) {
    if (!document.fonts || !document.fonts.load) return;
    designFontFaces(snapshot).forEach(function(item) { var key = item.face + ":" + item.sample; if (requestedFaces.has(key)) return; if (requestedFaces.size >= 512) requestedFaces.clear(); requestedFaces.add(key); document.fonts.load(item.face, item.sample).then(schedule, function() {}); });
  }
  function waitForDesignFonts(snapshot, extraCss) {
    var timer;
    if (extraCss) addFontCss(extraCss, false);
    var ready = Promise.all((extraCss || activeFontCss).map(function(href) { return fontLinks.get(href); }).filter(Boolean)).then(function() {
      if (!document.fonts || !document.fonts.load) return;
      return Promise.all(designFontFaces(snapshot).map(function(item) { return document.fonts.load(item.face, item.sample); }));
    });
    return Promise.race([ready, new Promise(function(resolve, reject) { timer = setTimeout(function() { reject(new Error("A design font could not be loaded")); }, 8000); })]).finally(function() { clearTimeout(timer); });
  }

  // ── video and audio (web Compositor.tsx and exporter.ts) ──
  // Videos and sounds arrive in chunks (mediaBegin / mediaChunk / mediaEnd)
  // and play from blob URLs: same-origin, so the canvas stays exportable.
  var videos = new Map();
  var audios = new Map();
  var videoAliases = new Map();
  var extraVideos = new Map();
  var extraAudio = new Map();
  function cloneMedia(source) {
    var copy = source.cloneNode(false);
    copy.muted = true;
    copy.preload = "auto";
    copy.src = source.src;
    copy.onloadeddata = schedule;
    copy.onseeked = function () { if (!playing) schedule(); };
    holder.appendChild(copy);
    copy.load();
    return copy;
  }
  function releaseMedia(source) {
    source.pause(); source.removeAttribute("src"); source.load(); source.remove();
  }
  function prepareVideoSources(ops) {
    videoAliases = leaseMedia(ops.filter(function (op) { return op.clip.kind === "video"; }).map(function (op) { return op.clip; }), videos, extraVideos, cloneMedia, releaseMedia);
  }
  var blobs = new Map();
  var incoming = new Map();
  var holder = document.createElement("div");
  holder.style.cssText = "position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none;";
  document.body.appendChild(holder);

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function finishMedia(id) {
    var inc = incoming.get(id);
    if (!inc) return;
    incoming.delete(id);
    var blob = new Blob(inc.parts, { type: inc.mime });
    blobs.set(id, blob);
    var url = URL.createObjectURL(blob);
    if (inc.kind === "video") {
      var v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("playsinline", "");
      v.setAttribute("webkit-playsinline", "");
      v.preload = "auto";
      v.onloadeddata = function () {
        post({ type: "mediaReady", id: id, duration: v.duration, width: v.videoWidth, height: v.videoHeight });
        schedule();
      };
      v.onseeked = function () { if (!playing) schedule(); };
      v.onerror = function () { post({ type: "mediaFailed", id: id }); };
      v.src = url;
      holder.appendChild(v);
      videos.set(id, v);
    } else {
      var a = new Audio();
      a.preload = "auto";
      a.onloadedmetadata = function () { post({ type: "mediaReady", id: id, duration: a.duration }); };
      a.onerror = function () { post({ type: "mediaFailed", id: id }); };
      a.src = url;
      audios.set(id, a);
    }
  }

  function timelineEnd(clips, settings) {
    var end = clips.reduce(function (m, c) { return Math.max(m, c.start + c.duration); }, 0);
    var lastStart = settings && settings.pages && settings.pages.length ? settings.pages[settings.pages.length - 1] : 0;
    if (settings && Number.isFinite(settings.pageEnd) && settings.pageEnd > lastStart) return Math.max(end, settings.pageEnd);
    return settings && settings.pages && settings.pages.length ? Math.max(end, settings.pages[settings.pages.length - 1] + 5) : end;
  }
  function speedOf(c) { return c.speed && c.speed > 0 ? c.speed : 1; }
  function trackOf(snap, id) {
    for (var i = 0; i < snap.tracks.length; i++) if (snap.tracks[i].id === id) return snap.tracks[i];
    return null;
  }

  // ── transitions.ts ──
  function findAdjacentPrev(clip, all) {
    for (var i = 0; i < all.length; i++) {
      var c = all[i];
      if (c.id === clip.id || c.trackId !== clip.trackId) continue;
      if (Math.abs(c.start + c.duration - clip.start) < 0.001) return c;
    }
    return null;
  }
  function outgoingOps(tr, p, W) {
    p = Math.max(0, Math.min(1, p));
    switch (tr.kind) {
      case "fade": return { alpha: 1 - p, translateX: 0 };
      case "slide-left": return { alpha: 1, translateX: -p * W };
      case "slide-right": return { alpha: 1, translateX: p * W };
      case "wipe-left": return { alpha: 1, translateX: 0, clipRect: { x: 0, w: W * (1 - p) } };
      case "wipe-right": return { alpha: 1, translateX: 0, clipRect: { x: W * p, w: W * (1 - p) } };
      case "zoom-in": return { alpha: 1 - p, translateX: 0, scale: 1 + 0.25 * easeOutQuad(p) };
      case "zoom-out": return { alpha: 1 - p, translateX: 0, scale: 1 - 0.2 * easeOutQuad(p) };
      case "fly-up": return { alpha: 1 - p * 0.4, translateX: 0, shiftY: -easeOutQuad(p), scale: 1 - 0.1 * p };
      case "fly-down": return { alpha: 1 - p * 0.4, translateX: 0, shiftY: easeOutQuad(p), scale: 1 - 0.1 * p };
    }
    return { alpha: 1, translateX: 0 };
  }
  function easeOutQuad(p) { return 1 - (1 - p) * (1 - p); }
  // Offset and scale an op about the canvas centre (web transitions.ts applyRenderOpMotion).
  function applyOpMotion(c, op, W, H) {
    if (op.translateX || op.shiftY) c.translate(op.translateX || 0, (op.shiftY || 0) * H);
    if (op.scale && op.scale !== 1) { c.translate(W / 2, H / 2); c.scale(op.scale, op.scale); c.translate(-W / 2, -H / 2); }
  }
  function incomingOps(tr, p, W) {
    p = Math.max(0, Math.min(1, p));
    switch (tr.kind) {
      case "fade": return { alpha: p, translateX: 0 };
      case "slide-left": return { alpha: 1, translateX: (1 - p) * W };
      case "slide-right": return { alpha: 1, translateX: -(1 - p) * W };
      case "wipe-left": return { alpha: 1, translateX: 0, clipRect: { x: W * (1 - p), w: W * p } };
      case "wipe-right": return { alpha: 1, translateX: 0, clipRect: { x: 0, w: W * p } };
      case "zoom-in": return { alpha: p, translateX: 0, scale: 0.8 + 0.2 * easeOutQuad(p) };
      case "zoom-out": return { alpha: p, translateX: 0, scale: 1.25 - 0.25 * easeOutQuad(p) };
      case "fly-up": return { alpha: 1, translateX: 0, shiftY: 1 - easeOutQuad(p) };
      case "fly-down": return { alpha: 1, translateX: 0, shiftY: -(1 - easeOutQuad(p)) };
    }
    return { alpha: 1, translateX: 0 };
  }
  // A still design is looked at on a frame, so its last frame still counts
  // (end inclusive); a video's clips hand over at their ends (end exclusive).
  function computeRenderOps(snap, t, W, endInclusive) {
    var ops = [];
    var visual = snap.clips.filter(function (c) {
      var tr = trackOf(snap, c.trackId);
      return !!tr && !tr.hidden && tr.kind !== "audio" && isVisualClip(c) && !c.hidden;
    });
    visual.forEach(function (C) {
      var end = C.start + C.duration;
      var active = t >= C.start && (t < end || (endInclusive && t === end));
      var tr = C.transitionOut;
      var d = tr ? tr.duration || 0 : 0;
      var outStart = end - d;
      if (active && tr && d > 0 && t >= outStart && t < end) {
        ops.push(assign({ clip: C }, outgoingOps(tr, (t - outStart) / d, W)));
      } else if (active) {
        ops.push({ clip: C, alpha: 1, translateX: 0 });
      }
      var prev = findAdjacentPrev(C, visual);
      if (prev && prev.transitionOut && prev.transitionOut.duration > 0) {
        var dd = prev.transitionOut.duration;
        var winStart = C.start - dd;
        if (t >= winStart && t < C.start) {
          var op = assign({ clip: C }, incomingOps(prev.transitionOut, (t - winStart) / dd, W));
          if (C.kind === "video") op.localTimeOverride = (t - winStart) + C.trimIn;
          ops.push(op);
        }
      }
    });
    var z = new Map(snap.tracks.map(function (tr, i) { return [tr.id, i]; }));
    return ops.sort(function (a, b) { return z.get(a.clip.trackId) - z.get(b.clip.trackId); });
  }
  function localTimeOf(op, t) {
    var c = op.clip;
    return op.localTimeOverride !== undefined ? op.localTimeOverride : c.trimIn + (t - c.start) * speedOf(c);
  }
  function drawOps(c, W, H, ops, t) {
    ops.forEach(function (op) {
      c.save();
      applyOpMotion(c, op, W, H);
      if (op.clipRect) { c.beginPath(); c.rect(op.clipRect.x, 0, op.clipRect.w, H); c.clip(); }
      c.globalAlpha = op.alpha;
      drawClip(c, W, H, op.clip, t, localTimeOf(op, t));
      c.restore();
    });
  }

  // Keep every video and sound at the right spot for time t (web Compositor).
  // silent: the sound comes from elsewhere (the realtime export's mix).
  function syncMedia(snap, t, isPlaying, ops, silent) {
    if (!exporting) prepareMatteOps(ops, t, isPlaying).catch(function() {});
    prepareVideoSources(ops);
    var liveV = new Set();
    var liveA = new Set();
    ops.forEach(function (op) {
      if (op.clip.kind !== "video") return;
      var v = videoAliases.get(op.clip.id);
      if (!v) return;
      liveV.add(v);
      var localT = localTimeOf(op, t);
      var tr = trackOf(snap, op.clip.trackId);
      var vol = audioGainAt(op.clip, t);
      v.muted = silent || !isPlaying || (tr && tr.muted) || vol <= 0;
      try { v.volume = Math.max(0, Math.min(1, vol)); } catch (e) {}
      if (isPlaying) {
        var sp = speedOf(op.clip);
        if (v.playbackRate !== sp) v.playbackRate = sp;
        if (Math.abs(v.currentTime - localT) > 0.25) v.currentTime = localT;
        if (v.paused) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - localT) > 0.03) v.currentTime = localT;
      }
    });
    var activeAudio = snap.clips.filter(function (c) { return c.kind === "audio" && t >= c.start && t < c.start + c.duration; });
    activeAudio.forEach(function (c) {
      if (!audios.has(c.mediaId) && videos.has(c.mediaId)) { var a = new Audio(videos.get(c.mediaId).src); a.preload = "auto"; audios.set(c.mediaId, a); }
    });
    var audioAliases = leaseMedia(activeAudio, audios, extraAudio, cloneMedia, releaseMedia);
    activeAudio.forEach(function (c) {
      var a = audioAliases.get(c.id);
      if (!a) return;
      liveA.add(a);
      var tr = trackOf(snap, c.trackId);
      a.muted = silent || c.hidden || (tr && (tr.muted || tr.hidden));
      try { a.volume = Math.min(1, audioGainAt(c, t)); } catch (e) {}
      var localT = c.trimIn + (t - c.start) * speedOf(c);
      if (isPlaying) {
        if (a.playbackRate !== speedOf(c)) a.playbackRate = speedOf(c);
        if (Math.abs(a.currentTime - localT) > 0.25) a.currentTime = localT;
        if (a.paused) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); }
      } else {
        if (!a.paused) a.pause();
      }
    });
    videos.forEach(function (v) { if (!liveV.has(v) && !v.paused) v.pause(); });
    audios.forEach(function (a) { if (!liveA.has(a) && !a.paused) a.pause(); });
  }
  function pauseAll() {
    videos.forEach(function (v) { if (!v.paused) v.pause(); });
    audios.forEach(function (a) { if (!a.paused) a.pause(); });
    extraVideos.forEach(function (v) { if (!v.paused) v.pause(); });
    extraAudio.forEach(function (a) { if (!a.paused) a.pause(); });
  }

  // ── playback clock ──
  var playing = false;
  var playStart = null;
  var lastTimePost = 0;
  var lastLayersPost = 0;
  var exporting = false;
  var exportAborted = false;
  var portraitController = null;
  var gifSession = null;
  var videoJobId = null;
  function currentTime() {
    if (playing && playStart) return playStart.time + (performance.now() - playStart.wall) / 1000;
    return state ? state.time : 0;
  }
  function stopPlaying() {
    if (!playing) return;
    var t = currentTime();
    playing = false;
    playStart = null;
    if (state) state.time = t;
    pauseAll();
  }

  // ── export: exporter.ts ──
  __VIDEO_FRAME_RUNTIME__
  function seekVideo(v, t) {
    var job = videoJobId;
    return waitForVideoFrame(v, t, { forCanvasRead: true, cancelled: function () { return exportAborted || job !== videoJobId; } });
  }
  function decodeAudio(buf) {
    return new Promise(function (resolve) {
      try {
        var ctx0 = new OfflineAudioContext(2, 1, 48000);
        var p = ctx0.decodeAudioData(buf, resolve, function () { resolve(null); });
        if (p && p.catch) p.catch(function () { resolve(null); });
      } catch (e) { resolve(null); }
    });
  }
  function mixAudio(snap, duration, range) {
    var clips = snap.clips.filter(function (c) {
      if (c.kind !== "audio" && c.kind !== "video") return false;
      var tr = trackOf(snap, c.trackId);
      return blobs.has(c.mediaId) && !(tr && (tr.muted || tr.hidden)) && !c.hidden && c.start < range.end && c.start + c.duration > range.start;
    });
    if (duration <= 0) return Promise.resolve(null);
    var ids = [];
    clips.forEach(function (c) { if (ids.indexOf(c.mediaId) < 0) ids.push(c.mediaId); });
    var buffers = new Map();
    return Promise.all(ids.map(function (id) {
      return blobs.get(id).arrayBuffer().then(decodeAudio).then(function (b) { if (b) buffers.set(id, b); });
    })).then(function () {
      var rate = 48000;
      var octx = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
      var any = false;
      clips.forEach(function (c) {
        var buf = buffers.get(c.mediaId);
        if (!buf) return;
        var segment = exportAudioSegment(c, buf.duration, range);
        if (!segment) return;
        var src = octx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = segment.speed;
        var gain = octx.createGain();
        segment.envelope.forEach(function (key, index) {
          if (!index) gain.gain.setValueAtTime(key.gain, key.time);
          else gain.gain.linearRampToValueAtTime(key.gain, key.time);
        });
        src.connect(gain);
        gain.connect(octx.destination);
        src.start(segment.when, segment.offset, segment.sourceSeconds);
        any = true;
      });
      var sound = octx.createBuffer(2, Math.ceil(brandOutroDuration * rate), rate);
      for (var channel = 0; channel < 2; channel++) {
        var data = sound.getChannelData(channel);
        for (var frame = 0; frame < data.length; frame++) data[frame] = outroSoundSample(frame / rate);
      }
      var ending = octx.createBufferSource();
      ending.buffer = sound;
      ending.connect(octx.destination);
      ending.start(range.duration);
      return octx.startRendering();
    });
  }
  function pickAvcLevel(w, h, fps) {
    var mbs = Math.ceil(w / 16) * Math.ceil(h / 16);
    var perSec = mbs * Math.max(1, fps);
    var levels = [["1F", 3600, 108000], ["20", 5120, 216000], ["28", 8192, 245760], ["29", 8192, 522240], ["2A", 8704, 522240], ["32", 22080, 589824], ["33", 36864, 983040], ["34", 36864, 2073600]];
    for (var i = 0; i < levels.length; i++) if (mbs <= levels[i][1] && perSec <= levels[i][2]) return levels[i][0];
    return "34";
  }
  function pickVideoConfig(w, h, fps, bitrate) {
    var lvl = pickAvcLevel(w, h, fps);
    var candidates = ["avc1.42E0" + lvl, "avc1.4D40" + lvl, "avc1.6400" + lvl];
    var i = 0;
    function next() {
      if (i >= candidates.length) return Promise.resolve(null);
      var cfg = { codec: candidates[i++], width: w, height: h, bitrate: bitrate, framerate: fps, avc: { format: "avc" } };
      return VideoEncoder.isConfigSupported(cfg).then(function (r) { return r && r.supported ? cfg : next(); }, next);
    }
    return next();
  }
  function audioSupported() {
    if (typeof AudioEncoder !== "function") return Promise.resolve(false);
    return AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 })
      .then(function (r) { return !!(r && r.supported); }, function () { return false; });
  }
  var waitForEncoderCapacity = (__ENCODER_QUEUE_RUNTIME__);

  var MUXER_URL = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/+esm";

  function encodeWithCodecs(snap, W, H, fps, bitrate, duration, mixed, vcfg, progress, ending) {
    var job = videoJobId;
    return import(MUXER_URL).then(function (M) {
      var target = new M.ArrayBufferTarget();
      var opts = { target: target, video: { codec: "avc", width: W, height: H, frameRate: fps }, fastStart: "in-memory", firstTimestampBehavior: "offset" };
      if (mixed) opts.audio = { codec: "aac", numberOfChannels: 2, sampleRate: mixed.sampleRate };
      var muxer = new M.Muxer(opts);
      var failure = null;
      function checkEncoding() {
        if (failure) throw failure;
        if (exportAborted || videoJobId !== job) throw new Error("aborted");
      }
      var venc = new VideoEncoder({
        output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
        error: function (e) { failure = e; },
      });
      var aenc = null;
      venc.configure(vcfg);
      var cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      var g = cv.getContext("2d");
      var total = Math.max(1, Math.ceil(duration * fps));
      var f = 0;
      function step() {
        if (failure) return Promise.reject(failure);
        if (exportAborted) return Promise.reject(new Error("aborted"));
        if (f >= total) return Promise.resolve();
        var localTime = f / fps;
        var t = ending.rangeStart + localTime;
        var ops = localTime < ending.contentDuration ? computeRenderOps(snap, t, W, false) : [];
        prepareVideoSources(ops);
        var seeks = ops.filter(function (op) { return op.clip.kind === "video" && videos.has(op.clip.mediaId); })
          .map(function (op) { return seekVideo(videoAliases.get(op.clip.id), localTimeOf(op, t)); });
        return Promise.all([prepareMatteOps(ops, t, false)].concat(seeks)).then(function () {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalAlpha = 1;
          g.fillStyle = snap.settings.background;
          g.fillRect(0, 0, W, H);
          drawOps(g, W, H, ops, t);
          if (localTime >= ending.contentDuration) drawBrandOutro(g, W, H, localTime - ending.contentDuration, ending.username, ending.logo, ending.artwork);
          var frame = new VideoFrame(cv, { timestamp: Math.round(localTime * 1e6), duration: Math.round(1e6 / fps) });
          var keyFrame = f % Math.max(1, Math.round(fps * 2)) === 0
            || f === Math.ceil(ending.contentDuration * fps)
            || f === Math.ceil((ending.contentDuration + BRAND_OUTRO_SETTLED) * fps);
          try { venc.encode(frame, { keyFrame: keyFrame }); } finally { frame.close(); }
          f++;
          if (f % 3 === 0) progress(0.05 + (f / total) * (mixed ? 0.8 : 0.9));
          return waitForEncoderCapacity(venc, 6, checkEncoding).then(step);
        });
      }
      return step().then(function () { return venc.flush(); }).then(function () {
        venc.close();
        if (!mixed) return;
        progress(0.9);
        aenc = new AudioEncoder({
          output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
          error: function (e) { failure = e; },
        });
        aenc.configure({ codec: "mp4a.40.2", sampleRate: mixed.sampleRate, numberOfChannels: 2, bitrate: 160000 });
        var L = mixed.getChannelData(0);
        var R = mixed.getChannelData(Math.min(1, mixed.numberOfChannels - 1));
        var CH = 1024;
        function encodeAudio(i) {
          checkEncoding();
          if (i >= mixed.length) return aenc.flush();
          var n = Math.min(CH, mixed.length - i);
          var data = new Float32Array(n * 2);
          for (var j = 0; j < n; j++) { data[j * 2] = L[i + j]; data[j * 2 + 1] = R[i + j]; }
          var ad = new AudioData({ format: "f32", sampleRate: mixed.sampleRate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / mixed.sampleRate) * 1e6), data: data });
          try { aenc.encode(ad); } finally { ad.close(); }
          return waitForEncoderCapacity(aenc, 8, checkEncoding).then(function () { return encodeAudio(i + CH); });
        }
        return encodeAudio(0).then(function () { aenc.close(); });
      }).then(function () {
        if (failure) throw failure;
        muxer.finalize();
        return { blob: new Blob([target.buffer], { type: "video/mp4" }), ext: "mp4" };
      }).finally(function () {
        if (venc.state !== "closed") venc.close();
        if (aenc && aenc.state !== "closed") aenc.close();
      });
    });
  }

  // Phones without WebCodecs audio (iOS before 26): play the timeline in real
  // time into a MediaRecorder, with the same audio mix.
  function recordRealtime(snap, W, H, fps, bitrate, duration, mixed, progress, ending) {
    return new Promise(function (resolve, reject) {
      var job = videoJobId;
      function cancelled() { return exportAborted || videoJobId !== job; }
      if (typeof MediaRecorder !== "function") { reject(new Error("unsupported")); return; }
      var types = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];
      var mime = null;
      for (var i = 0; i < types.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) { mime = types[i]; break; }
      if (!mime) { reject(new Error("unsupported")); return; }
      var cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      var g = cv.getContext("2d");
      var stream = cv.captureStream(fps);
      var ac = null, src = null;
      if (mixed) {
        ac = new AudioContext({ sampleRate: mixed.sampleRate });
        var dest = ac.createMediaStreamDestination();
        src = ac.createBufferSource();
        src.buffer = mixed;
        src.connect(dest);
        dest.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); });
      }
      var parts = [];
      var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
      rec.ondataavailable = function (e) { if (e.data && e.data.size) parts.push(e.data); };
      rec.onerror = function (e) { stream.getTracks().forEach(function (track) { track.stop(); }); if (ac) ac.close(); reject(e.error || new Error("recorder")); };
      rec.onstop = function () {
        if (videoJobId === job) pauseAll();
        stream.getTracks().forEach(function (track) { track.stop(); });
        if (ac) ac.close();
        if (cancelled()) { reject(new Error("Export cancelled")); return; }
        var type = mime.split(";")[0];
        resolve({ blob: new Blob(parts, { type: type }), ext: type === "video/mp4" ? "mp4" : "webm" });
      };
      var begin = function () {
        if (cancelled()) { stream.getTracks().forEach(function(track) { track.stop(); }); if (ac) ac.close(); reject(new Error("Export cancelled")); return; }
        rec.start(1000);
        if (src) src.start();
        var wall0 = performance.now();
        var tick = async function () {
          var localTime = (performance.now() - wall0) / 1000;
          var t = ending.rangeStart + localTime;
          if (localTime >= duration || cancelled()) { rec.stop(); return; }
          var ops = localTime < ending.contentDuration ? computeRenderOps(snap, t, W, false) : [];
          var pausedAt = null;
          if (!matteOpsReady(ops, t)) {
            pausedAt = performance.now();
            try {
              rec.pause(); pauseAll(); if (ac) await ac.suspend();
              await prepareMatteOps(ops, t, true);
              if (cancelled()) { rec.stop(); return; }
              prepareVideoSources(ops);
              await Promise.all(ops.filter(function(op) { return op.clip.kind === "video" && videos.has(op.clip.mediaId); }).map(function(op) { return seekVideo(videoAliases.get(op.clip.id), localTimeOf(op, t)); }));
              if (cancelled()) { rec.stop(); return; }
            } catch (error) { if (rec.state !== "inactive") rec.stop(); reject(error); return; }
          } else prepareMatteOps(ops, t, true).catch(function() {});
          syncMedia(snap, t, pausedAt === null, ops, true);
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalAlpha = 1;
          g.fillStyle = snap.settings.background;
          g.fillRect(0, 0, W, H);
          drawOps(g, W, H, ops, t);
          if (localTime >= ending.contentDuration) drawBrandOutro(g, W, H, localTime - ending.contentDuration, ending.username, ending.logo, ending.artwork);
          if (pausedAt !== null) {
            try {
              if (ac) await ac.resume();
              if (cancelled()) { rec.stop(); return; }
              syncMedia(snap, t, true, ops, true);
              rec.resume(); wall0 += performance.now() - pausedAt;
            } catch (error) { if (rec.state !== "inactive") rec.stop(); reject(error); return; }
          }
          progress(0.05 + (localTime / duration) * 0.9);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      };
      // Start with every video parked on its first frame.
      var ops0 = computeRenderOps(snap, ending.rangeStart, W, false);
      prepareVideoSources(ops0);
      Promise.all([prepareMatteOps(ops0, ending.rangeStart, true)].concat(ops0.filter(function (op) { return op.clip.kind === "video" && videos.has(op.clip.mediaId); })
        .map(function (op) { return seekVideo(videoAliases.get(op.clip.id), localTimeOf(op, ending.rangeStart)); })))
        .then(function () { return ac ? ac.resume() : null; })
        .then(begin, function(error) { stream.getTracks().forEach(function(track) { track.stop(); }); if (ac) ac.close(); reject(error); });
    });
  }

  // The finished file goes back in chunks; the app acks each one.
  var outgoing = new Map();
  function sendNextChunk(reqId) {
    var o = outgoing.get(reqId);
    if (!o) return;
    var size = 768 * 1024;
    var end = Math.min(o.blob.size, o.offset + size);
    var reader = new FileReader();
    reader.onload = function () {
      var s = String(reader.result);
      var last = end >= o.blob.size;
      post({ type: "videoChunk", reqId: reqId, b64: s.slice(s.indexOf(",") + 1), last: last, ext: o.ext, done: end, total: o.blob.size });
      o.offset = end;
      if (last) outgoing.delete(reqId);
    };
    reader.onerror = function () { outgoing.delete(reqId); post({ type: "videoFailed", reqId: reqId, error: "read" }); };
    reader.readAsDataURL(o.blob.slice(o.offset, end));
  }

  function encodeGif(snap, W, H, fps, duration, progress, ending) {
    var plan = gifPlan(W, H, 1, duration, fps);
    var cv = document.createElement("canvas"); cv.width = plan.width; cv.height = plan.height;
    var g = cv.getContext("2d", { willReadFrequently: true });
    if (!g) return Promise.reject(new Error("GIF canvas"));
    var session = gifWorkerSession(plan.width, plan.height, gifWorkerSource);
    gifSession = session;
    var frame = 0;
    function step() {
      if (exportAborted) return Promise.reject(new Error("aborted"));
      if (frame >= plan.frames) return session.finish();
      var localTime = frame / plan.fps;
      var t = ending.rangeStart + localTime;
      var ops = localTime < ending.contentDuration ? computeRenderOps(snap, t, plan.width, false) : [];
      prepareVideoSources(ops);
      return Promise.all([prepareMatteOps(ops, t, false)].concat(ops.filter(function (op) { return op.clip.kind === "video" && videos.has(op.clip.mediaId); }).map(function (op) { return seekVideo(videoAliases.get(op.clip.id), localTimeOf(op, t)); }))).then(function () {
        if (exportAborted) throw new Error("aborted");
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, plan.width, plan.height);
        g.fillStyle = snap.settings.background; g.fillRect(0, 0, plan.width, plan.height);
        drawOps(g, plan.width, plan.height, ops, t);
        if (localTime >= ending.contentDuration) drawBrandOutro(g, plan.width, plan.height, localTime - ending.contentDuration, ending.username, ending.logo, ending.artwork);
        return session.frame(g.getImageData(0, 0, plan.width, plan.height).data, gifFrameDelay(frame, plan));
      }).then(function () { frame++; progress(0.03 + 0.94 * frame / plan.frames); return step(); });
    }
    return session.ready.then(step).then(function (buffer) { return { blob: new Blob([buffer], { type: "image/gif" }), ext: "gif" }; }).finally(function () { session.close(); if (gifSession === session) gifSession = null; });
  }

  async function exportImage(m) {
    if (!state || exporting) { post({ type: "exportFailed", reqId: m.reqId, error: "busy" }); return; }
    var snap = m.snapshot || state.snapshot;
    var at = m.time === undefined ? currentTime() : Number(m.time);
    if (!Number.isFinite(at) || at < 0) { post({ type: "exportFailed", reqId: m.reqId, error: "Invalid frame time" }); return; }
    stopPlaying(); exporting = true; exportAborted = false; videoJobId = m.reqId;
    var fontTimer;
    var check = function () { if (exportAborted || videoJobId !== m.reqId) throw new Error("Export cancelled"); };
    try {
      await waitForDesignFonts(snap, m.fontCss);
      clearTimeout(fontTimer); check();
      var W = snap.settings.width, H = snap.settings.height;
      var t = Math.max(0, Math.min(at, timelineEnd(snap.clips, snap.settings) - 1 / Math.max(1, snap.settings.fps)));
      var ops = computeRenderOps(snap, t, W, false);
      if (m.settled) ops = ops.map(function(op) { return Object.assign({}, op, { clip: Object.assign({}, op.clip, { animateIn: undefined, animateOut: undefined }) }); });
      ops.forEach(function (op) {
        if (op.clip.kind === "image" && !images.has(op.clip.mediaId)) throw new Error("Page media is still loading");
        if (op.clip.kind === "video" && !videos.has(op.clip.mediaId)) throw new Error("Page media is still loading");
      });
      assertVideoMattes(ops.map(function (op) { return op.clip; }), function (id, width, height) { var meta = matteMeta.get(id); return !!meta && meta.width === width && meta.height === height; });
      prepareVideoSources(ops);
      await Promise.all([prepareMatteOps(ops, t, false)].concat(ops.filter(function (op) { return op.clip.kind === "video"; }).map(function (op) { return seekVideo(videoAliases.get(op.clip.id), localTimeOf(op, t)); })));
      check();
      var previewScale = m.maxEdge === undefined ? 1 : Math.min(1, Math.max(256, Math.min(4096, Number(m.maxEdge) || 2048)) / Math.max(W, H));
      var cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(W * previewScale)); cv.height = Math.max(1, Math.round(H * previewScale));
      var g = cv.getContext("2d"); if (!g) throw new Error("Image canvas");
      g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
      if (!(m.format === "png" && m.transparent)) { g.fillStyle = snap.settings.background; g.fillRect(0, 0, W, H); }
      drawOps(g, W, H, ops, t); check();
      var links = m.links ? ops.flatMap(function(op) {
        if (!op.clip.href || op.alpha <= 0.001) return [];
        var clip = resolveClipAt(op.clip, t);
        if (getTransform(clip).opacity === 0) return [];
        var box = clipBox(g, clip, W, H);
        var link = box ? designPdfLink(clip.href, box, W, H, computeClipAnimation(clip, t), op.translateX, op.clipRect) : null;
        return link ? [link] : [];
      }) : [];
      post({ type: "exported", reqId: m.reqId, links: links, dataUrl: cv.toDataURL(m.format === "png" ? "image/png" : "image/jpeg", m.quality || 0.92) });
    } catch (error) { post({ type: "exportFailed", reqId: m.reqId, error: String(error.message || error) }); }
    finally {
      clearTimeout(fontTimer);
      if (videoJobId === m.reqId) { videoJobId = null; exporting = false; schedule(); }
    }
  }

  async function exportVideo(m) {
    if (!state || exporting) { post({ type: "videoFailed", reqId: m.reqId, error: "busy" }); return; }
    stopPlaying();
    exporting = true;
    videoJobId = m.reqId;
    exportAborted = false;
    var snap = m.snapshot || state.snapshot;
    if (m.replaceEnding && snap.clips.length === 1 && snap.clips[0].kind === "video") {
      try {
        var sourceClip = snap.clips[0], sourceBlob = blobs.get(sourceClip.mediaId);
        if (!sourceBlob) throw new Error("Video source missing");
        var boundary = readEndingBoundary(new Uint8Array(await sourceBlob.slice(-48).arrayBuffer()), sourceClip.sourceDuration);
        if (boundary == null) {
          var artwork = await loadBrandOutroArtwork();
          var probe = document.createElement("video"), probeUrl = URL.createObjectURL(sourceBlob);
          probe.muted = true; probe.playsInline = true; probe.preload = "auto";
          try {
            await new Promise(function(resolve, reject) {
              var timer = setTimeout(function() { reject(new Error("Video probe timed out")); }, 20000);
              probe.onloadeddata = function() { clearTimeout(timer); resolve(); };
              probe.onerror = function() { clearTimeout(timer); reject(new Error("Video probe failed")); };
              probe.src = probeUrl;
            });
            boundary = await legacyEndingBoundary(probe, artwork.logo, drawBrandOutro);
          } finally { probe.pause(); probe.removeAttribute("src"); probe.load(); URL.revokeObjectURL(probeUrl); }
        }
        if (videoJobId !== m.reqId || exportAborted) return;
        if (boundary != null) snap = Object.assign({}, snap, { clips: [Object.assign({}, sourceClip, { duration: boundary })] });
      } catch (e) {
        if (videoJobId === m.reqId) { exporting = false; videoJobId = null; post({ type: "videoFailed", reqId: m.reqId, error: String(e.message || e) }); }
        return;
      }
    }
    try {
      assertVideoMattes(snap.clips.filter(function(c) { var track = trackOf(snap, c.trackId); return !c.hidden && track && !track.hidden; }), function(id, width, height) { var meta = matteMeta.get(id); return !!meta && meta.width === width && meta.height === height; });
    } catch (error) { exporting = false; videoJobId = null; post({ type: "videoFailed", reqId: m.reqId, error: String(error.message || error) }); return; }
    var fps = snap.settings.fps || 30;
    var W = m.format === "gif" ? Math.max(1, Math.round(m.width)) : Math.max(2, Math.round(m.width) & ~1);
    var H = m.format === "gif" ? Math.max(1, Math.round(m.height)) : Math.max(2, Math.round(m.height) & ~1);
    var range;
    try { range = exportTimeRange(timelineEnd(snap.clips, snap.settings), m.range); }
    catch (error) { exporting = false; videoJobId = null; post({ type: "videoFailed", reqId: m.reqId, error: String(error.message || error) }); return; }
    var contentDuration = range.duration;
    if (m.format === "gif" && contentDuration > 60) { exporting = false; post({ type: "videoFailed", reqId: m.reqId, error: "GIF supports up to 60 seconds" }); return; }
    var duration = contentDuration + brandOutroDuration;
    var ending = { contentDuration: contentDuration, rangeStart: range.start, username: outroUsername(m.username), logo: null, artwork: null };
    var portrait = new AbortController();
    portraitController = portrait;
    var logoReady = loadBrandOutroArtwork(m.avatarUrl, portrait.signal, m.badgeUrl).then(function (artwork) {
      ending.artwork = artwork;
      ending.logo = artwork.logo;
    }).finally(function () { if (portraitController === portrait) portraitController = null; });
    var lastP = -1;
    var progress = function (p) {
      var r = Math.round(p * 100);
      if (r !== lastP) { lastP = r; post({ type: "videoProgress", reqId: m.reqId, progress: p }); }
    };
    progress(0);
    var ready = waitForDesignFonts(snap);
    Promise.all([logoReady, ready])
      .then(function () { return m.format === "gif" ? null : mixAudio(snap, duration, range); })
      .then(function (mixed) {
        if (exportAborted) throw new Error("aborted");
        if (m.format === "gif") return encodeGif(snap, W, H, fps, duration, progress, ending);
        progress(0.04);
        var canCodecs = typeof VideoEncoder === "function" && typeof VideoFrame === "function";
        return (canCodecs ? pickVideoConfig(W, H, fps, m.bitrate) : Promise.resolve(null)).then(function (vcfg) {
          return (mixed ? audioSupported() : Promise.resolve(true)).then(function (audioOk) {
            if (vcfg && audioOk) return encodeWithCodecs(snap, W, H, fps, m.bitrate, duration, mixed, vcfg, progress, ending);
            return recordRealtime(snap, W, H, fps, m.bitrate, duration, mixed, progress, ending);
          });
        });
      })
      .then(function (out) {
        if (videoJobId !== m.reqId || exportAborted) return;
        videoJobId = null;
        exporting = false;
        schedule();
        outgoing.set(m.reqId, { blob: out.ext === "gif" ? out.blob : stampEnding(out.blob, contentDuration, out.ext), ext: out.ext, offset: 0 });
        sendNextChunk(m.reqId);
      })
      .catch(function (e) {
        if (videoJobId !== m.reqId) return;
        videoJobId = null;
        exporting = false;
        schedule();
        post({ type: "videoFailed", reqId: m.reqId, error: String((e && e.message) || e) });
      });
  }

  // ── reverse ──
  // A span of one video played backwards, as a new file the editor imports
  // like any other clip. Same steps as web's reverseMedia.ts: frames are read
  // from the end of the span to its start on a private decoder, encoded with
  // WebCodecs, and the sound is decoded and reversed sample by sample.
  function reverseVideo(m) {
    var blob = blobs.get(m.mediaId);
    if (!state || exporting) { post({ type: "videoFailed", reqId: m.reqId, error: "busy" }); return; }
    if (!blob || typeof VideoEncoder !== "function" || typeof VideoFrame !== "function") { post({ type: "videoFailed", reqId: m.reqId, error: "unsupported" }); return; }
    stopPlaying(); exporting = true; exportAborted = false; videoJobId = m.reqId;
    var job = m.reqId, start = Math.max(0, Number(m.start) || 0), end = Number(m.end) || 0, fps = 30;
    var url = URL.createObjectURL(blob), v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto";
    holder.appendChild(v);
    var lastP = -1;
    function progress(p) { var r = Math.round(p * 100); if (r !== lastP) { lastP = r; post({ type: "videoProgress", reqId: job, progress: p }); } }
    function checkEncoding() { if (exportAborted || videoJobId !== job) throw new Error("aborted"); }
    var venc = null, aenc = null;
    new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error("Video load timed out")); }, 20000);
      v.onloadeddata = function () { clearTimeout(timer); resolve(); };
      v.onerror = function () { clearTimeout(timer); reject(new Error("Video load failed")); };
      v.src = url;
    }).then(function () {
      end = Math.min(end, v.duration || end);
      if (!(end - start > 0.05)) throw new Error("Nothing to reverse");
      var scale = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight, 1));
      var W = Math.max(2, Math.floor(v.videoWidth * scale / 2) * 2), H = Math.max(2, Math.floor(v.videoHeight * scale / 2) * 2);
      var bitrate = Math.round(Math.min(12000000, Math.max(2000000, W * H * fps * 0.12)));
      return Promise.all([pickVideoConfig(W, H, fps, bitrate), blob.arrayBuffer().then(decodeAudio), audioSupported(), import(MUXER_URL)]).then(function (r) {
        var vcfg = r[0], decoded = r[1], audioOk = r[2], M = r[3];
        if (!vcfg) throw new Error("unsupported");
        var sound = null;
        if (decoded && audioOk) {
          var from = Math.max(0, Math.floor(start * decoded.sampleRate)), to = Math.min(decoded.length, Math.ceil(end * decoded.sampleRate));
          if (to - from > decoded.sampleRate * 0.05) {
            sound = [0, 1].map(function (c) {
              var src = decoded.getChannelData(Math.min(c, decoded.numberOfChannels - 1)), out = new Float32Array(to - from);
              for (var i = 0; i < out.length; i++) out[i] = src[to - 1 - i];
              return out;
            });
          }
        }
        var target = new M.ArrayBufferTarget();
        var opts = { target: target, video: { codec: "avc", width: W, height: H, frameRate: fps }, fastStart: "in-memory", firstTimestampBehavior: "offset" };
        if (sound) opts.audio = { codec: "aac", numberOfChannels: 2, sampleRate: decoded.sampleRate };
        var muxer = new M.Muxer(opts), failure = null;
        venc = new VideoEncoder({ output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); }, error: function (e) { failure = e; } });
        venc.configure(vcfg);
        var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        var g = cv.getContext("2d");
        var total = Math.max(1, Math.round((end - start) * fps)), step = (end - start) / total, f = 0;
        function check() { if (failure) throw failure; checkEncoding(); }
        function frame() {
          check();
          if (f >= total) return Promise.resolve();
          return seekVideo(v, Math.max(start, end - (f + 0.5) * step)).then(function () {
            g.drawImage(v, 0, 0, W, H);
            var vf = new VideoFrame(cv, { timestamp: Math.round((f / fps) * 1e6), duration: Math.round(1e6 / fps) });
            try { venc.encode(vf, { keyFrame: f % (fps * 2) === 0 }); } finally { vf.close(); }
            f++;
            if (f % 3 === 0) progress((f / total) * 0.9);
            return waitForEncoderCapacity(venc, 6, check).then(frame);
          });
        }
        return frame().then(function () { return venc.flush(); }).then(function () {
          venc.close();
          if (!sound) return;
          aenc = new AudioEncoder({ output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); }, error: function (e) { failure = e; } });
          aenc.configure({ codec: "mp4a.40.2", sampleRate: decoded.sampleRate, numberOfChannels: 2, bitrate: 160000 });
          var L = sound[0], R = sound[1], CH = 1024;
          function encodeAudio(i) {
            check();
            if (i >= L.length) return aenc.flush();
            var n = Math.min(CH, L.length - i), data = new Float32Array(n * 2);
            for (var j = 0; j < n; j++) { data[j * 2] = L[i + j]; data[j * 2 + 1] = R[i + j]; }
            var ad = new AudioData({ format: "f32", sampleRate: decoded.sampleRate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / decoded.sampleRate) * 1e6), data: data });
            try { aenc.encode(ad); } finally { ad.close(); }
            return waitForEncoderCapacity(aenc, 8, check).then(function () { return encodeAudio(i + CH); });
          }
          return encodeAudio(0).then(function () { aenc.close(); });
        }).then(function () {
          check();
          muxer.finalize();
          return new Blob([target.buffer], { type: "video/mp4" });
        });
      });
    }).then(function (out) {
      if (videoJobId !== job || exportAborted) return;
      videoJobId = null; exporting = false; schedule();
      outgoing.set(job, { blob: out, ext: "mp4", offset: 0 });
      sendNextChunk(job);
    }).catch(function (e) {
      if (videoJobId !== job) return;
      videoJobId = null; exporting = false; schedule();
      post({ type: "videoFailed", reqId: job, error: String((e && e.message) || e) });
    }).finally(function () {
      if (venc && venc.state !== "closed") venc.close();
      if (aenc && aenc.state !== "closed") aenc.close();
      v.pause(); v.removeAttribute("src"); v.load(); v.remove(); URL.revokeObjectURL(url);
    });
  }

  // ── frame loop ──
  function render() {
    if (!state || exporting) return;
    var snap = state.snapshot;
    var W = snap.settings.width, H = snap.settings.height;
    var t = currentTime();
    var end = timelineEnd(snap.clips, snap.settings);
    var now = performance.now();
    if (playing && t >= end) {
      t = end;
      stopPlaying();
      state.time = t;
      post({ type: "ended", time: t });
    }
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = snap.settings.background;
    ctx.fillRect(0, 0, W, H);
    var ops = computeRenderOps(snap, t, W, !playing);
    syncMedia(snap, t, playing, ops, false);
    drawOps(ctx, W, H, ops, t);
    if (playing && now - lastTimePost > 100) { lastTimePost = now; post({ type: "time", time: t }); }
    // Boxes for hit testing; a few times a second is plenty while playing.
    if (!playing || now - lastLayersPost > 150) {
      lastLayersPost = now;
      var layers = [];
      var missing = [];
      ops.forEach(function (op) {
        // Boxes follow keyed motion, so selection and hit testing track the pixels.
        var box = clipBox(ctx, resolveClipAt(op.clip, t), W, H);
        if (box) layers.push({ id: op.clip.id, cx: box.cx + (op.translateX || 0), cy: box.cy, w: box.w, h: box.h, rotation: box.rotation });
        else if (op.clip.mediaId && !images.has(op.clip.mediaId) && !videos.has(op.clip.mediaId)) missing.push(op.clip.mediaId);
      });
      var frame = JSON.stringify({ type: "frame", layers: layers, missing: missing });
      if (frame !== lastFrame) { lastFrame = frame; post(JSON.parse(frame)); }
    }
    if (playing) requestAnimationFrame(render);
  }
  function schedule() {
    // While playing, the frame loop is already running.
    if (queued || playing) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; render(); });
  }

  // ── background removal ──
  // Same model and library as the web's lite mode (dehubweb
  // public/editor/bg-remove-worker.js): MODNet, 6.6 MB uint8, on WASM, via
  // transformers.js from a pinned jsdelivr URL. On the phone, nothing is
  // uploaded and nothing is billed. It runs in a worker so the canvas keeps
  // drawing, and the model is downloaded once and then comes from the
  // WebView's cache.
  function cutoutWorkerMain() {
    var LIB_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.0/dist/transformers.min.js";
    var pipePromise = null;
    self.onmessage = function (event) {
      var d = event.data || {};
      var id = d.id;
      var files = {};
      import(LIB_URL).then(function (T) {
        T.env.allowLocalModels = false;
        if (!pipePromise) {
          pipePromise = T.pipeline("background-removal", "Xenova/modnet", {
            device: "wasm",
            dtype: "uint8",
            progress_callback: function (p) {
              if (!p || p.status !== "progress" || !p.file || !p.total) return;
              files[p.file] = { loaded: p.loaded || 0, total: p.total };
              var loaded = 0, total = 0;
              Object.keys(files).forEach(function (k) { loaded += files[k].loaded; total += files[k].total; });
              self.postMessage({ id: id, type: "progress", loaded: loaded, total: total });
            }
          });
          pipePromise.catch(function () { pipePromise = null; });
        }
        return Promise.all([T.RawImage.fromBlob(d.blob), pipePromise]);
      }).then(function (r) {
        self.postMessage({ id: id, type: "running" });
        return r[1](r[0]);
      }).then(function (out) {
        var result = Array.isArray(out) ? out[0] : out;
        return result.toBlob("image/png");
      }).then(function (png) {
        self.postMessage({ id: id, type: "done", blob: png });
      }).catch(function (e) {
        self.postMessage({ id: id, type: "error", message: String((e && e.message) || e) });
      });
    };
  }
  var cutoutWorker = null;
  function getCutoutWorker() {
    if (cutoutWorker) return cutoutWorker;
    var src = "(" + cutoutWorkerMain.toString() + ")();";
    var url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    cutoutWorker = new Worker(url, { type: "module" });
    cutoutWorker.onmessage = function (ev) {
      var d = ev.data || {};
      if (d.type === "progress") post({ type: "cutoutProgress", reqId: d.id, loaded: d.loaded, total: d.total });
      else if (d.type === "running") post({ type: "cutoutProgress", reqId: d.id, loaded: 1, total: 1 });
      else if (d.type === "error") post({ type: "cutoutFailed", reqId: d.id, error: d.message });
      else if (d.type === "done") {
        var img = new Image();
        var blobUrl = URL.createObjectURL(d.blob);
        img.onload = function () {
          var reader = new FileReader();
          reader.onload = function () {
            post({ type: "cutout", reqId: d.id, dataUrl: reader.result, width: img.naturalWidth, height: img.naturalHeight });
            URL.revokeObjectURL(blobUrl);
          };
          reader.onerror = function () { post({ type: "cutoutFailed", reqId: d.id, error: "read" }); };
          reader.readAsDataURL(d.blob);
        };
        img.onerror = function () { post({ type: "cutoutFailed", reqId: d.id, error: "decode" }); };
        img.src = blobUrl;
      }
    };
    cutoutWorker.onerror = function (e) {
      // A worker that failed to start is useless; the next request makes a new one.
      cutoutWorker = null;
      post({ type: "cutoutFailed", reqId: null, error: String((e && e.message) || "worker") });
    };
    return cutoutWorker;
  }
  function cutout(m) {
    var src = images.get(m.mediaId);
    if (!src) { post({ type: "cutoutFailed", reqId: m.reqId, error: "missing" }); return; }
    var c = document.createElement("canvas");
    c.width = src.naturalWidth || src.width;
    c.height = src.naturalHeight || src.height;
    c.getContext("2d").drawImage(src, 0, 0);
    c.toBlob(function (blob) {
      if (!blob) { post({ type: "cutoutFailed", reqId: m.reqId, error: "encode" }); return; }
      try { getCutoutWorker().postMessage({ id: m.reqId, blob: blob }); }
      catch (e) { post({ type: "cutoutFailed", reqId: m.reqId, error: String((e && e.message) || e) }); }
    }, "image/png");
  }

  var videoMatteJob = null;
  function cancelVideoMatte(reqId) {
    if (videoMatteJob && (!reqId || videoMatteJob.reqId === reqId)) { videoMatteJob.controller.abort(); videoMatteJob = null; }
  }
  function processVideoMatte(m) {
    if (videoMatteJob) { post({ type: "videoMatteFailed", reqId: m.reqId, error: "Background removal is already running" }); return; }
    var source = videos.get(m.clip.mediaId);
    if (!source) { post({ type: "videoMatteFailed", reqId: m.reqId, error: "Video source is still loading" }); return; }
    var job = { reqId: m.reqId, controller: new AbortController(), pendingPage: null }; videoMatteJob = job;
    function storePage(page, plan, pageIndex) {
      return new Promise(function(resolve, reject) {
        function aborted() { job.pendingPage = null; reject(new DOMException("Background removal cancelled", "AbortError")); }
        if (job.controller.signal.aborted) { aborted(); return; }
        job.controller.signal.addEventListener("abort", aborted, { once: true });
        job.pendingPage = { pageIndex: pageIndex, resolve: function(id) { job.controller.signal.removeEventListener("abort", aborted); job.pendingPage = null; resolve(id); } };
        post({ type: "videoMattePage", reqId: job.reqId, plan: plan, page: page, pageIndex: pageIndex });
      });
    }
    createVideoMatte(source.currentSrc || source.src, m.clip, m.fps, function(progress) {
      if (videoMatteJob === job) post({ type: "videoMatteProgress", reqId: m.reqId, progress: progress });
    }, job.controller.signal, m.paged ? storePage : null).then(function(result) {
      if (videoMatteJob === job) post({ type: "videoMatteDone", reqId: m.reqId, result: result });
    }, function(error) {
      if (videoMatteJob === job) post({ type: "videoMatteFailed", reqId: m.reqId, error: String(error.message || error) });
    }).finally(function() { if (videoMatteJob === job) videoMatteJob = null; });
  }
  window.addEventListener("pagehide", function() { cancelVideoMatte(); });

  var lastEvent = null;
  __AUDIO_TOOLS_RUNTIME__
  var audioJob = null;
  var audioOutgoing = new Map();
  function cancelAudioTool(reqId) {
    audioOutgoing.delete(reqId);
    if (!audioJob || audioJob.reqId !== reqId) return;
    if (audioJob.worker) audioJob.worker.terminate();
    if (audioJob.context) { audioJob.context.close().catch(function () {}); audioJob.context = null; }
    audioJob = null;
  }
  function sendAudioChunk(reqId) {
    var entry = audioOutgoing.get(reqId);
    if (!entry) return;
    var end = Math.min(entry.blob.size, entry.offset + 768 * 1024), reader = new FileReader();
    reader.onload = function () {
      if (!audioOutgoing.has(reqId)) return;
      var value = String(reader.result), last = end >= entry.blob.size;
      entry.offset = end;
      post({ type: "audioChunk", reqId: reqId, b64: value.slice(value.indexOf(",") + 1), last: last, done: end, total: entry.blob.size, duration: entry.duration });
      if (last) { audioOutgoing.delete(reqId); audioJob = null; }
    };
    reader.onerror = function () { cancelAudioTool(reqId); post({ type: "audioFailed", reqId: reqId, error: "read" }); };
    reader.readAsDataURL(entry.blob.slice(entry.offset, end));
  }
  var visualJob = null, visualIncoming = new Map();
  function releaseVisualScan(job) {
    if (job.url) { URL.revokeObjectURL(job.url); job.url = null; }
    if (visualJob === job) visualJob = null;
  }
  function cancelVisualScan(reqId) {
    visualIncoming.delete(reqId);
    if (!visualJob || visualJob.reqId !== reqId) return;
    var job = visualJob; job.abort.abort(); releaseVisualScan(job);
  }
  function processVisualScan(m) {
    var supplied = visualIncoming.get(m.reqId); visualIncoming.delete(m.reqId);
    var blob = supplied ? new Blob(supplied.parts, { type: supplied.mime }) : blobs.get(m.clip.mediaId);
    if (visualJob || !blob) { post({ type: "visualFailed", reqId: m.reqId, error: "video unavailable" }); return; }
    var job = { reqId: m.reqId, abort: new AbortController(), url: URL.createObjectURL(blob) }; visualJob = job;
    sampleVisualFrames(job.url, m.clip, m.windows, job.abort.signal, function (fraction) { post({ type: "visualProgress", reqId: m.reqId, fraction: fraction }); }).then(function (frames) {
      releaseVisualScan(job);
      if (!job.abort.signal.aborted) post({ type: "visualReady", reqId: m.reqId, frames: frames });
    }).catch(function (error) {
      releaseVisualScan(job);
      if (!job.abort.signal.aborted) post({ type: "visualFailed", reqId: m.reqId, error: String(error.message || error) });
    }).finally(function () { releaseVisualScan(job); });
  }
  var shotJob = null;
  function cancelShotScan(reqId) {
    if (!shotJob || shotJob.reqId !== reqId) return;
    shotJob.abort.abort(); URL.revokeObjectURL(shotJob.url); shotJob = null;
  }
  function processShotScan(m) {
    var blob = blobs.get(m.clip.mediaId);
    if (shotJob || !blob) { post({ type: "shotsFailed", reqId: m.reqId, error: "video unavailable" }); return; }
    var job = { reqId: m.reqId, abort: new AbortController(), url: URL.createObjectURL(blob) }; shotJob = job;
    scanVideoShots(job.url, m.clip, job.abort.signal, function (fraction) { post({ type: "shotsProgress", reqId: m.reqId, fraction: fraction }); }).then(function (result) {
      if (!job.abort.signal.aborted) post({ type: "shotsReady", reqId: m.reqId, times: result.times, sampled: result.sampled, precision: result.precision });
    }).catch(function (error) {
      if (!job.abort.signal.aborted) post({ type: "shotsFailed", reqId: m.reqId, error: String(error.message || error) });
    }).finally(function () { URL.revokeObjectURL(job.url); if (shotJob === job) shotJob = null; });
  }
  function processAudioClip(m) {
    if (audioJob) { post({ type: "audioFailed", reqId: m.reqId, error: "busy" }); return; }
    var c = m.clip, blob = blobs.get(c.mediaId);
    if (!blob || c.locked || c.duration > 600 || ["normalize", "denoise", "voice", "beats"].indexOf(m.mode) < 0) { post({ type: "audioFailed", reqId: m.reqId, error: "audio" }); return; }
    var job = { reqId: m.reqId, context: null, worker: null }; audioJob = job;
    Promise.resolve().then(function () {
      job.context = new (window.AudioContext || window.webkitAudioContext)();
      return blob.arrayBuffer().then(function (bytes) { return job.context.decodeAudioData(bytes); });
    }).then(function (decoded) {
      if (audioJob !== job) return null;
      var selection = audioToolRange(c, decoded.duration), rate = Math.min(48000, decoded.sampleRate);
      var off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(Math.min(2, decoded.numberOfChannels), Math.ceil(selection.duration * rate), rate);
      var source = off.createBufferSource(); source.buffer = decoded; source.playbackRate.value = selection.speed; source.connect(off.destination); source.start(0, selection.offset, selection.sourceSeconds);
      return off.startRendering();
    }).then(function (rendered) {
      if (job.context) { job.context.close().catch(function () {}); job.context = null; }
      if (!rendered || audioJob !== job) return;
      var volume = Math.max(0, Math.min(2, c.audio && c.audio.volume != null ? c.audio.volume : 1)), channels = [];
      for (var i = 0; i < rendered.numberOfChannels; i++) channels.push(rendered.getChannelData(i).map(function (v) { return v * volume; }));
      var url = URL.createObjectURL(new Blob([__AUDIO_TOOLS_WORKER__], { type: "text/javascript" }));
      try { job.worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
      job.worker.onmessage = function (event) {
        if (audioJob !== job) return;
        var data = event.data;
        if (data.type === "progress") post({ type: "audioProgress", reqId: m.reqId, fraction: data.fraction * 0.9 });
        else if (data.type === "error") { cancelAudioTool(m.reqId); post({ type: "audioFailed", reqId: m.reqId, error: data.message }); }
        else if (data.type === "beats") {
          cancelAudioTool(m.reqId);
          post({ type: "beatsReady", reqId: m.reqId, times: data.times, bpm: data.bpm, confidence: data.confidence });
        }
        else if (data.type === "done") {
          job.worker.terminate(); job.worker = null;
          audioOutgoing.set(m.reqId, { blob: new Blob([data.wav], { type: "audio/wav" }), offset: 0, duration: c.duration }); sendAudioChunk(m.reqId);
        }
      };
      job.worker.onerror = function () { cancelAudioTool(m.reqId); post({ type: "audioFailed", reqId: m.reqId, error: "worker" }); };
      job.worker.postMessage({ channels: channels, rate: rendered.sampleRate, mode: m.mode }, channels.map(function (channel) { return channel.buffer; }));
    }).catch(function (error) { if (audioJob !== job) return; cancelAudioTool(m.reqId); post({ type: "audioFailed", reqId: m.reqId, error: String(error.message || error) }); });
  }
  var captionsWorker = null;
  var captionsBusy = false;
  var captionsJob = null;
  function transcribeClip(m) {
    if (captionsBusy) { post({ type: "captionsFailed", reqId: m.reqId, error: "busy" }); return; }
    var c = m.clip;
    if (!(c.duration * (c.speed || 1) > 0) || c.duration * (c.speed || 1) > 600) { post({ type: "captionsFailed", reqId: m.reqId, error: "highlight_limit" }); return; }
    var src = videos.get(c.mediaId) || audios.get(c.mediaId);
    if (!src || !blobs.has(c.mediaId)) { post({ type: "captionsFailed", reqId: m.reqId, error: "media" }); return; }
    captionsBusy = true;
    captionsJob = m.reqId;
    var ac = new (window.AudioContext || window.webkitAudioContext)();
    blobs.get(c.mediaId).arrayBuffer().then(function (bytes) { return ac.decodeAudioData(bytes); })
      .then(function (decoded) {
        if (captionsJob !== m.reqId) { ac.close(); return null; }
        var seconds = Math.min(c.duration * (c.speed || 1), decoded.duration - c.trimIn, 600);
        if (seconds <= 0) throw new Error("empty");
        var off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.ceil(seconds * 16000), 16000);
        var source = off.createBufferSource(); source.buffer = decoded; source.connect(off.destination); source.start(0, c.trimIn, seconds);
        return off.startRendering();
      }).then(function (decoded) {
        ac.close();
        if (!decoded || captionsJob !== m.reqId) return;
        if (!captionsWorker) {
          var workerUrl = URL.createObjectURL(new Blob([__CAPTIONS_WORKER_SOURCE__], { type: "text/javascript" }));
          captionsWorker = new Worker(workerUrl, { type: "module" }); URL.revokeObjectURL(workerUrl);
        }
        captionsWorker.onmessage = function (event) {
          var data = event.data || {};
          if (data.id !== m.reqId || captionsJob !== m.reqId) return;
          if (data.type === "done" || data.type === "error") { captionsBusy = false; captionsJob = null; }
          post({ type: data.type === "done" ? "captionsDone" : data.type === "error" ? "captionsFailed" : "captionsProgress", reqId: m.reqId, words: data.words, error: data.message, stage: data.type, loaded: data.loaded, total: data.total, done: data.done });
        };
        captionsWorker.onerror = function () { if (captionsJob !== m.reqId) return; captionsBusy = false; captionsJob = null; captionsWorker.terminate(); captionsWorker = null; post({ type: "captionsFailed", reqId: m.reqId, error: "worker" }); };
        var audio = decoded.getChannelData(0).slice();
        captionsWorker.postMessage({ id: m.reqId, audio: audio }, [audio.buffer]);
      }).catch(function (error) { ac.close(); if (captionsJob !== m.reqId) return; captionsBusy = false; captionsJob = null; post({ type: "captionsFailed", reqId: m.reqId, error: String(error.message || error) }); });
  }
  function onMessage(ev) {
    // Android dispatches on document, which bubbles to window: handle it once.
    if (ev === lastEvent) return;
    lastEvent = ev;
    var m;
    try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (!m || !m.type) return;
    if (m.type === "render") {
      // While playing, the page's clock owns the time.
      if (playing && state) m.time = state.time;
      state = m;
      addFontCss(m.fontCss);
      ensureFonts(m.snapshot);
      schedule();
    } else if (m.type === "seek") {
      if (state && !playing) { state.time = m.time; schedule(); }
    } else if (m.type === "play") {
      if (!state || exporting) return;
      var wasPlaying = playing;
      playing = true;
      playStart = { wall: performance.now(), time: m.time };
      state.time = m.time;
      if (!wasPlaying) requestAnimationFrame(render);
    } else if (m.type === "pause") {
      var at = currentTime();
      stopPlaying();
      post({ type: "time", time: at });
      schedule();
    } else if (m.type === "mediaBegin") {
      incoming.set(m.id, { parts: [], mime: m.mime, kind: m.kind });
      post({ type: "mediaAck", id: m.id });
    } else if (m.type === "mediaChunk") {
      var inc = incoming.get(m.id);
      if (!inc) return;
      inc.parts.push(b64ToBytes(m.b64));
      post({ type: "mediaAck", id: m.id });
    } else if (m.type === "mediaEnd") {
      finishMedia(m.id);
    } else if (m.type === "exportVideo") {
      exportVideo(m);
    } else if (m.type === "reverseVideo") {
      reverseVideo(m);
    } else if (m.type === "exportAbort") {
      exportAborted = true;
      if (portraitController) portraitController.abort();
      videoJobId = null;
      outgoing.clear();
      if (gifSession) gifSession.close();
      exporting = false;
      outgoing.clear();
      schedule();
    } else if (m.type === "videoAck") {
      sendNextChunk(m.reqId);
    } else if (m.type === "matteMeta") {
      if (allowedMatteImages.has(m.id)) {
        matteMeta.set(m.id, { width: m.width, height: m.height });
        mattePageCache.refreshSources(); schedule();
      }
    } else if (m.type === "mattePage") {
      var request = matteRequests.get(m.reqId); if (!request) return;
      if (m.error || typeof m.src !== "string" || !m.src.startsWith("data:image/png;base64,") || m.src.length > 22 + 4 * Math.ceil(16 * 1024 * 1024 / 3)) { request.finish(new Error(m.error || "Invalid background page")); return; }
      var image = new Image();
      image.onload = function() { image.onload = null; image.onerror = null; request.finish(null, image); schedule(); };
      image.onerror = function() { image.src = ""; request.finish(new Error("Background page could not be decoded")); };
      image.src = m.src;
    } else if (m.type === "mattePrune") {
      mattePageCache.refreshSources();
      allowedMatteImages = new Set(m.ids || []);
      matteMeta.forEach(function(_, id) { if (!allowedMatteImages.has(id)) matteMeta.delete(id); });
      matteImages.forEach(function(id) { if (!allowedMatteImages.has(id)) { var image = images.get(id); if (image) image.src = ""; images.delete(id); matteImages.delete(id); } });
    } else if (m.type === "imagePrune") {
      var livePictures = new Set(m.ids || []);
      images.forEach(function(image, id) {
        if (!livePictures.has(id) && !matteImages.has(id)) { image.src = ""; images.delete(id); gifImages.delete(id); }
      });
      imageLoads.forEach(function(image, id) {
        if (!livePictures.has(id)) { image.src = ""; imageLoads.delete(id); }
      });
    } else if (m.type === "media") {
      var img = new Image();
      var replaced = imageLoads.get(m.id); if (replaced) replaced.src = "";
      imageLoads.set(m.id, img);
      if (m.internalMatte) matteImages.add(m.id);
      var gif = null;
      try {
        if (/^data:image\/gif(?:;[^,]*)?;base64,/i.test(m.src)) gif = createGifCanvas(b64ToBytes(m.src.slice(m.src.indexOf(",") + 1)));
      } catch (error) { imageLoads.delete(m.id); post({ type: "mediaFailed", id: m.id }); return; }
      img.onload = function () {
        if (imageLoads.get(m.id) !== img || (m.internalMatte && !allowedMatteImages.has(m.id))) { img.src = ""; return; }
        imageLoads.delete(m.id); images.set(m.id, img);
        if (gif) gifImages.set(m.id, gif); else gifImages.delete(m.id);
        filterCache.clear(); schedule();
      };
      img.onerror = function () { if (imageLoads.get(m.id) !== img) return; imageLoads.delete(m.id); post({ type: "mediaFailed", id: m.id }); };
      img.src = m.src;
    } else if (m.type === "dataVisualSvg") {
      (async function(message) { try {
        if (!message.value || JSON.stringify(message.value).length > 250000) throw new Error("Invalid graphic data");
        await waitForDesignFonts({ clips: [Object.assign({ kind: "shape" }, message.value)] }, message.fontCss);
        var metricCanvas = document.createElement("canvas"), metricContext = metricCanvas.getContext("2d");
        if (!metricContext) throw new Error("Text measurement is unavailable");
        var svg = drawDataVisualSvg(message.value, Number(message.width), Number(message.height), function(text, font) { metricContext.font = font; return metricContext.measureText(text).width; });
        post({ type: "dataVisualSvg", reqId: message.reqId, svg: svg });
      } catch (error) { post({ type: "dataVisualSvg", reqId: message.reqId, error: error && error.message || "Could not render vector graphic" }); } })(m);
    } else if (m.type === "paletteImage") {
      (function(message) {
        if (typeof message.source !== "string" || message.source.length > 1024 * 1024 || !/^data:image\/(jpeg|png);base64,/.test(message.source)) { post({ type: "paletteImage", reqId: message.reqId, error: "Invalid page preview" }); return; }
        var image = new Image(), finished = false;
        var cleanup = function() { clearTimeout(timer); image.onload = null; image.onerror = null; image.src = ""; };
        var fail = function() { if (finished) return; finished = true; cleanup(); post({ type: "paletteImage", reqId: message.reqId, error: "Could not read page colours" }); };
        var timer = setTimeout(fail, 12000);
        image.onload = function() { if (finished) return; try {
          var preview = document.createElement("canvas"), ratio = Math.min(1, 128 / Math.max(image.naturalWidth, image.naturalHeight));
          preview.width = Math.max(1, Math.round(image.naturalWidth * ratio)); preview.height = Math.max(1, Math.round(image.naturalHeight * ratio));
          var context = preview.getContext("2d"); context.drawImage(image, 0, 0, preview.width, preview.height);
          var colours = extractDominantColours(context.getImageData(0, 0, preview.width, preview.height).data);
          finished = true; cleanup(); post({ type: "paletteImage", reqId: message.reqId, colours: colours });
        } catch (error) { fail(); } };
        image.onerror = fail; image.src = message.source;
      })(m);
    } else if (m.type === "sampleColour") {
      try {
        if (!state || !state.snapshot || state.snapshot.id !== m.projectId || !Number.isFinite(m.x) || !Number.isFinite(m.y)) throw new Error("The design changed before sampling");
        var sampleX = Math.max(0, Math.min(canvas.width - 1, Math.floor(m.x * canvas.width))), sampleY = Math.max(0, Math.min(canvas.height - 1, Math.floor(m.y * canvas.height)));
        var pixel = ctx.getImageData(sampleX, sampleY, 1, 1).data;
        var colour = "#" + Array.from(pixel.slice(0, 3)).map(function(value) { return value.toString(16).padStart(2, "0"); }).join("");
        post({ type: "colourSampled", token: m.token, colour: colour });
      } catch (error) { post({ type: "colourSampled", token: m.token, error: "Could not read the canvas colour. Try again or enter a colour value." }); }
    } else if (m.type === "stats") {
      // Picture statistics for Auto enhance, from a 64x64 sample (web autoEnhance.ts).
      var src = images.get(m.mediaId);
      var none = { type: "stats", reqId: m.reqId, mean: null, std: null, sat: null };
      if (!src) { post(none); return; }
      var S = 64;
      var sc = document.createElement("canvas");
      sc.width = S; sc.height = S;
      var sg = sc.getContext("2d");
      sg.drawImage(src, 0, 0, S, S);
      var px = sg.getImageData(0, 0, S, S).data;
      var sum = 0, sumSq = 0, sat = 0, n = 0;
      for (var q = 0; q < px.length; q += 4) {
        if (px[q + 3] < 16) continue; // skip transparent cut-out areas
        var R = px[q] / 255, G = px[q + 1] / 255, B = px[q + 2] / 255;
        var L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        var mx = Math.max(R, G, B), mn = Math.min(R, G, B);
        sum += L; sumSq += L * L; sat += mx === 0 ? 0 : (mx - mn) / mx; n++;
      }
      if (!n) { post(none); return; }
      var mean = sum / n;
      post({ type: "stats", reqId: m.reqId, mean: mean, std: Math.sqrt(Math.max(0, sumSq / n - mean * mean)), sat: sat / n });
    } else if (m.type === "letterbox" || m.type === "reframe") {
      // Small frame samples for black-bar crops and auto reframe (web clipTools.ts, reframe.ts).
      (function(message) {
        var source = videos.get(message.mediaId), reframe = message.type === "reframe";
        var done = function(result, error) { post({ type: message.type, reqId: message.reqId, crop: reframe ? undefined : (result || null), centres: reframe ? (result || null) : undefined, error: error || null }); };
        if (!source || !Array.isArray(message.times) || !message.times.length) { done(null, "unavailable"); return; }
        var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.preload = "auto"; v.src = source.src;
        var c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
        var times = message.times.slice(0, reframe ? 60 : 5), frames = [], finished = false;
        var timer = setTimeout(function() { finish(null, "timeout"); }, reframe ? 60000 : 20000);
        var finish = function(result, error) { if (finished) return; finished = true; clearTimeout(timer); v.onseeked = null; v.onerror = null; v.removeAttribute("src"); v.load(); done(result, error); };
        var lum = function(d, i) { return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; };
        var frameBars = function(f) {
          var data = f.data, w = f.width, h = f.height;
          var dark = function(x, y) { return lum(data, (y * w + x) * 4) < 28; };
          var rowDark = function(y) { var n = 0; for (var x = 0; x < w; x++) if (dark(x, y)) n++; return n >= w * 0.97; };
          var colDark = function(x, y0, y1) { var n = 0; for (var y = y0; y < y1; y++) if (dark(x, y)) n++; return n >= (y1 - y0) * 0.97; };
          var top = 0; while (top < h / 2 && rowDark(top)) top++;
          var bottom = 0; while (bottom < h / 2 && rowDark(h - 1 - bottom)) bottom++;
          var y0 = top, y1 = Math.max(y0 + 1, h - bottom);
          var left = 0; while (left < w / 2 && colDark(left, y0, y1)) left++;
          var right = 0; while (right < w / 2 && colDark(w - 1 - right, y0, y1)) right++;
          if (top >= h / 2 || left >= w / 2) return { left: 0, top: 0, right: 0, bottom: 0 };
          return { left: left / w, top: top / h, right: right / w, bottom: bottom / h };
        };
        var centreOf = function(f, prev) {
          var d = f.data, w = f.width, h = f.height, cols = new Array(w).fill(0), same = prev && prev.width === w && prev.height === h;
          for (var y = 1; y < h; y++) for (var x = 1; x < w; x++) {
            var i = (y * w + x) * 4, l = lum(d, i);
            cols[x] += (same ? Math.abs(l - lum(prev.data, i)) * 3 : 0) + (Math.abs(l - lum(d, i - 4)) + Math.abs(l - lum(d, i - w * 4))) * 0.25;
          }
          var win = Math.max(1, Math.round(w / 3)), run = 0, best = 0, at = 0;
          for (var k = 0; k < win; k++) run += cols[k];
          best = run;
          for (var x2 = 1; x2 + win <= w; x2++) { run += cols[x2 + win - 1] - cols[x2 - 1]; if (run > best) { best = run; at = x2; } }
          var weight = 0, sum = 0;
          for (var x3 = at; x3 < at + win; x3++) { weight += cols[x3]; sum += cols[x3] * (x3 + 0.5); }
          return weight > 0 ? sum / weight / w : null;
        };
        var next = function() {
          if (!times.length) {
            if (reframe) {
              var centres = [];
              frames.forEach(function(f, i) { var value = centreOf(f, frames[i - 1] || frames[i + 1]); centres.push(value === null ? (i ? centres[i - 1] : 0.5) : value); });
              finish(centres, null); return;
            }
            var bars = frames.map(frameBars);
            var edge = function(key) { var value = Math.min.apply(null, bars.map(function(b) { return b[key]; })); return value >= 0.02 ? Math.min(0.45, Math.round(value * 1000) / 1000) : 0; };
            var crop = { left: edge("left"), top: edge("top"), right: edge("right"), bottom: edge("bottom") };
            finish(crop.left || crop.top || crop.right || crop.bottom ? crop : null, null); return;
          }
          var t = Number(times.shift()) || 0;
          v.onseeked = function() { requestAnimationFrame(function() { try {
            var w = Math.min(reframe ? 96 : 240, v.videoWidth || 240), h = Math.max(2, Math.round(w * (v.videoHeight || 1) / (v.videoWidth || 1)));
            c.width = w; c.height = h; g.drawImage(v, 0, 0, w, h);
            var img = g.getImageData(0, 0, w, h); frames.push({ data: img.data, width: w, height: h }); next();
          } catch (error) { finish(null, "unreadable"); } }); };
          v.currentTime = Math.max(0, Math.min(t, (v.duration || t + 1) - 0.05));
        };
        v.onerror = function() { finish(null, "unreadable"); };
        v.onloadedmetadata = function() { v.onloadedmetadata = null; next(); };
      })(m);
    } else if (m.type === "videoMatte") {
      processVideoMatte(m);
    } else if (m.type === "videoMattePageSaved") {
      var job = videoMatteJob;
      if (job && job.reqId === m.reqId && job.pendingPage && job.pendingPage.pageIndex === m.pageIndex) job.pendingPage.resolve(m.mediaId);
    } else if (m.type === "videoMatteCancel") {
      cancelVideoMatte(m.reqId);
    } else if (m.type === "cutout") {
      cutout(m);
    } else if (m.type === "captions") {
      transcribeClip(m);
    } else if (m.type === "visualSourceBegin") {
      if (visualJob || visualIncoming.size || typeof m.mime !== "string" || !/^(image|video)\//.test(m.mime)) { post({ type: "visualFailed", reqId: m.reqId, error: "visual media unavailable" }); return; }
      visualIncoming.set(m.reqId, { parts: [], mime: m.mime });
      post({ type: "visualSourceAck", reqId: m.reqId });
    } else if (m.type === "visualSourceChunk") {
      var source = visualIncoming.get(m.reqId);
      if (!source || typeof m.b64 !== "string" || !m.b64.length || m.b64.length > 1398104 || !/^[A-Za-z0-9+/]+={0,2}$/.test(m.b64) || m.b64.length % 4) { cancelVisualScan(m.reqId); post({ type: "visualFailed", reqId: m.reqId, error: "visual media unavailable" }); return; }
      source.parts.push(b64ToBytes(m.b64)); post({ type: "visualSourceAck", reqId: m.reqId });
    } else if (m.type === "visualFrames") {
      processVisualScan(m);
    } else if (m.type === "visualCancel") {
      cancelVisualScan(m.reqId);
    } else if (m.type === "shots") {
      processShotScan(m);
    } else if (m.type === "shotsCancel") {
      cancelShotScan(m.reqId);
    } else if (m.type === "processAudio") {
      processAudioClip(m);
    } else if (m.type === "audioAck") {
      sendAudioChunk(m.reqId);
    } else if (m.type === "audioCancel") {
      cancelAudioTool(m.reqId);
    } else if (m.type === "captionsCancel") {
      if (!m.reqId || captionsJob === m.reqId) {
        if (captionsWorker) captionsWorker.terminate();
        captionsWorker = null; captionsBusy = false; captionsJob = null;
      }
    } else if (m.type === "path") {
      // Where a keyed layer's centre travels over its clip (web Compositor
      // motionPath): the same boxes the handles use, sampled across the clip.
      var pc = m.clip, PW = m.width, PH = m.height, N = m.samples || 64;
      var centreAt = function (tt) {
        var rc = resolveClipAt(pc, tt);
        var bx = clipBox(ctx, rc, PW, PH);
        var ptr = getTransform(rc);
        return bx ? [bx.cx, bx.cy] : [ptr.x * PW, ptr.y * PH];
      };
      var pts = [];
      for (var si = 0; si <= N; si++) pts.push(centreAt(pc.start + (pc.duration * si) / N));
      var kpts = (m.keys || []).map(function (kt) { return centreAt(pc.start + kt); });
      post({ type: "path", reqId: m.reqId, pts: pts, keys: kpts });
    } else if (m.type === "export") {
      exportImage(m);
    }
  }
  document.addEventListener("message", onMessage);
  window.addEventListener("message", onMessage);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule, function () {});
  post({ type: "ready" });
})();
</script>
</body></html>`;

// Each placeholder appears once in the page above, and all of them are filled in one pass over it.
// A chain of thirty .replace() calls searched and copied the whole growing page (about 460 KB)
// thirty times when the editor was first opened.
const EDITOR_CANVAS_PARTS: Record<string, string> = {
  __ENCODER_QUEUE_RUNTIME__: ENCODER_QUEUE_RUNTIME,
  __VIDEO_MATTE_PAGE_CACHE_RUNTIME__: VIDEO_MATTE_PAGE_CACHE_RUNTIME,
  __VIDEO_MATTE_RUNTIME__: VIDEO_MATTE_RUNTIME,
  __TEXT_LAYOUT_RUNTIME__: TEXT_DIRECTION_RUNTIME + "\n" + BALANCED_TEXT_WRAP_RUNTIME + "\n" + TEXT_LAYOUT_RUNTIME,
  __ENDING_VISUAL_RUNTIME__: ENDING_VISUAL_RUNTIME,
  __ENDING_FILE_RUNTIME__: ENDING_FILE_RUNTIME,
  __SHOT_RUNTIME__: SHOT_RUNTIME,
  __VISUAL_FRAME_RUNTIME__: VISUAL_FRAME_RUNTIME,
  __CAPTIONS_WORKER_SOURCE__: JSON.stringify(CAPTIONS_WORKER),
  __BRAND_OUTRO_RUNTIME__: BRAND_OUTRO_RUNTIME + "; var brandOutroDuration = " + BRAND_OUTRO_DURATION + "; var BRAND_OUTRO_SOURCES = " + JSON.stringify(BRAND_OUTRO_SOURCES) + ";",
  __MEDIA_LEASES_RUNTIME__: MEDIA_LEASES_RUNTIME,
  __EXPORT_RANGES_RUNTIME__: EXPORT_RANGES_RUNTIME,
  __VIDEO_FRAME_RUNTIME__: VIDEO_FRAME_RUNTIME,
  __AUDIO_TOOLS_RUNTIME__: AUDIO_TOOLS_RUNTIME,
  __AUDIO_TOOLS_WORKER__: JSON.stringify(AUDIO_TOOLS_WORKER),
  __GIF_RUNTIME__: GIF_RUNTIME + "; var gifWorkerSource = " + JSON.stringify(GIF_WORKER) + ";",
  __GIF_TIMELINE_RUNTIME__: GIF_TIMELINE_RUNTIME,
  __MULTI_SERIES_CHARTS_RUNTIME__: CHART_ROW_FILTERS_RUNTIME + "\n" + GRAPHIC_TEXT_RUNTIME + "\n" + CHART_MARKS_RUNTIME + "\n" + PERCENT_STACKED_SERIES_RUNTIME + "\n" + STACKED_AREA_BANDS_RUNTIME + "\n" + CHART_LINE_STYLE_RUNTIME + "\n" + CHART_LEGEND_RUNTIME + "\n" + CHART_VALUE_FORMAT_RUNTIME + "\n" + CHART_DATE_AXIS_RUNTIME + "\n" + GRAPHIC_FONT_RUNTIME + "\n" + CHART_REFERENCE_RUNTIME + "\n" + FUNNEL_CHART_RUNTIME + "\n" + HISTOGRAM_CHART_RUNTIME + "\n" + TREEMAP_CHART_RUNTIME + "\n" + PACKED_CIRCLES_CHART_RUNTIME + "\n" + PICTOGRAM_SYMBOL_RUNTIME + "\n" + PICTOGRAM_CHART_RUNTIME + "\n" + CHART_RACE_RUNTIME + "\n" + PROGRESS_CHARTS_RUNTIME + "\n" + CHART_CATEGORY_LABEL_RUNTIME + "\n" + MULTI_SERIES_CHARTS_RUNTIME,
  __TABLE_RENDERING_RUNTIME__: TABLE_RENDERING_RUNTIME,
  __PALETTE_QUANTIZATION_RUNTIME__: PALETTE_QUANTIZATION_RUNTIME,
  __DATA_VISUAL_RUNTIME__: DATA_VISUAL_RUNTIME + "\n" + DATA_VISUAL_SVG_RUNTIME,
  __GRADIENT_FILL_RUNTIME__: GRADIENT_FILL_RUNTIME,
  __QR_GRAPHIC_RUNTIME__: QR_GRAPHIC_RUNTIME,
  __SHAPE_GEOMETRY_RUNTIME__: SHAPE_GEOMETRY_RUNTIME,
  __FREEHAND_RUNTIME__: FREEHAND_RUNTIME,
  __VECTOR_SYMBOLS_RUNTIME__: VECTOR_SYMBOLS_RUNTIME,
  __CONNECTORS_RUNTIME__: CONNECTORS_RUNTIME,
  __TEXT_REVEAL_RUNTIME__: TEXT_REVEAL_RUNTIME,
  __DESIGN_LINKS_RUNTIME__: DESIGN_LINKS_RUNTIME,
  __PHOTO_TONE_RUNTIME__: PHOTO_TONE_RUNTIME,
};
export const EDITOR_CANVAS_HTML = EDITOR_CANVAS_PAGE.replace(/__[A-Z_]+__/g, token => EDITOR_CANVAS_PARTS[token] ?? token);
