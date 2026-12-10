import { translateCopy as _translateCopy } from '../i18n/copy';
import { IS_APP_STORE_BUILD } from './storefront';
import type { ArcadeCreator } from './arcade-creators';
/**
 * The Arcade registry (native).
 * =============================
 * One entry per playable game, and the single source of truth behind the
 * Arcade grid and the Arcade player. Mirrors dehubweb's
 * `src/config/arcade-games.ts` — same slugs, same copy, same art — so the two
 * catalogues stay diffable by eye.
 *
 * HOW THE OTHER TWO BECAME PLAYABLE
 * ---------------------------------
 * This list was one game long when the arcade first shipped here. Claude of
 * Duty and Jungle Trail are mouse-look-and-WASD upstream — between them four
 * `requestPointerLock` calls, `mousemove` for the head and `keydown`/`keyup`
 * for the legs, and no touch handler in either engine — so a phone reached the
 * end of a long bake and stood somewhere it could neither move nor look. A
 * WebView is never granted pointer lock, so a keyboard would not have helped.
 *
 * They are here now because dehubweb grew a touch layer for them
 * (`public/arcade-touch/`, plus a per-game adapter in each vendored
 * `index.html`): an on-screen stick, a look-drag surface and action buttons,
 * behind a coarse-pointer check so a desktop player never sees them. Since the
 * games are loaded from dehub.io rather than bundled, that arrived here with no
 * release of this app at all.
 *
 * WHAT THAT MEANS FOR THIS FILE
 * -----------------------------
 * Nothing in this repo makes those two playable, and nothing here can tell
 * whether they still are. **If the stick or the buttons regress on the web,
 * these two entries become cards that open a game nobody can move in** — the
 * exact state they were kept out of the list to avoid. The guard against that
 * lives with the code it protects, in dehubweb's `src/test/arcade.test.ts`,
 * which asserts the adapters still line up with the engines they reach into.
 *
 * King's Gambit needs none of that: it is a different engine that was always
 * touch-native, with pointer events, `setPointerCapture`, a coarse-pointer
 * media query and a phone breakpoint at 600px.
 *
 * WHERE THE GAMES COME FROM
 * -------------------------
 * The builds are vendored in dehubweb under `public/<slug>-game/` and served
 * from dehub.io. They are NOT bundled into the app: the arcade would add
 * megabytes to every install for something most sessions never open, and
 * King's Gambit fetches ~44 MB of armies from upstream's bucket at runtime
 * regardless. Loading the same URL the web arcade loads also means a re-vendor
 * on the web reaches this app with no mobile release at all.
 *
 * The consequence to keep in mind: the app is a client of dehub.io here, so
 * the games follow that deploy and not this one.
 */

// Games stay on dehub.io after the riftn.com move: installed builds and the
// game pages are pinned to that origin.
const WEBSITE_LINK = 'https://dehub.io';

export interface ArcadeGameCredit {
  author?: string;
  /** Upstream project name, as its authors write it. */
  name: string;
  /** Upstream repository. */
  url: string;
  /** SPDX-ish short name. */
  licence: string;
  /**
   * Full licence text, which lives at the root of the DEHUBWEB repo alongside
   * the vendored build it covers. Recorded here for provenance; there is no
   * copy of it in this repo to point at.
   */
  licenceFile: string;
}

export interface ArcadeGame {
  creator?: ArcadeCreator;
  /** Route param under the Arcade, and the key everything else joins on. */
  slug: string;
  title: string;
  /** One line, card-sized. */
  tagline: string;
  /**
   * One sentence, kept to roughly the same length as every other entry's so a
   * multi-card grid does not go ragged. Same copy as the web registry.
   */
  description: string;
  /** Verb for the card's button — these are different kinds of game. */
  action: string;
  /** Card art: a real capture from the game, not marketing material. */
  art: string;
  /** Alt text for the art. */
  artAlt: string;
  /** Bundled logo and wordmark for the arcade card and loading screen. */
  brand?: number;
  credit: ArcadeGameCredit;
  /** Absolute URL the WebView loads. */
  url: string;
  /**
   * Time constant for the modelled progress bar, in ms. Progress passes 63% at
   * tau and 86% at 2x tau; it is a shape, not a measurement.
   */
  bootTauMs: number;
  /**
   * The game can be played against other signed-in people. The player then
   * sees a lobby first and the screen carries the room's messages to the page:
   * see libs/arena-session.
   */
  online?: boolean;
  /**
   * `postMessage({ source })` value the game's own page uses to announce that
   * its engine is up, for the games whose boot is long enough to need one.
   *
   * Without this the readout would retire at `onLoadEnd` — the moment the
   * DOCUMENT finished loading, which for these two is the moment a bake of
   * 25-60 seconds BEGINS, and it renders black throughout. That is
   * indistinguishable from a crash, and is exactly how the web embed was first
   * reported.
   *
   * It works here for a reason worth writing down, because the neighbouring
   * exit bridge does not (see the note below): the readiness scripts are not
   * gated on being framed. They call `parent.postMessage` unconditionally, and
   * in a top-level WebView `parent === window`, so the message is dispatched to
   * the game's own window — where the forwarder ArcadeGameScreen injects picks
   * it up and hands it to React Native.
   */
  readySource?: string;
  /**
   * Lock the screen to landscape for the game's whole visit.
   *
   * The default is to UNLOCK: the 3D games render to whatever shape they are
   * given and a player is free to turn the phone either way. A fixed-aspect 2D
   * game is different — Street Slayer is an 854x480 layout with its touch pad
   * and buttons placed for that shape, and letterbox scaling in portrait
   * shrinks the whole thing to a strip across the middle with controls too
   * small to hit. Its page carries a "rotate your phone" overlay for the web,
   * which is advisory because a browser cannot turn the device. This app can,
   * so it does, and that overlay is never seen here.
   */
  landscape?: boolean;
  /**
   * Where the host's exit control sits. `left` (the default) is the top-left
   * corner; `center` is the top edge's midpoint, for a game whose own HUD
   * already lives in that corner.
   */
  exitPlacement?: 'left' | 'center';
  /** Enables the Riftn opt-in location bridge in the player WebView. */
  socialPresence?: boolean;
}

/**
 * NOT PORTED: the web registry's `exitSource`.
 *
 * On the web each build adds a "Leave Game" item to its own settings menu that
 * posts `{ source, type: 'exit' }` to the host. That control is built only when
 * `window.parent !== window`, because it exists to solve an iframe problem —
 * host chrome cannot be clicked through a pointer lock. A WebView loads the
 * game as a top-level document, so the button is never created and the channel
 * can never carry anything. ArcadeGameScreen draws its own exit instead, and
 * deliberately registers no listener for a message that cannot arrive.
 */

const ALL_ARCADE_GAMES: ArcadeGame[] = [
  {
    slug: 'faultline',
    title: 'Faultline',
    tagline: 'Drop crystal pairs into a grid of your own size.',
    description: 'Steer falling crystal pairs, connect four of a colour, and set off chain reactions on a grid you can resize before each run.',
    action: 'Play',
    art: 'https://riftn.com/og/arcade-faultline.jpg',
    artAlt: 'Coloured crystal pairs on the Faultline playing field',
    credit: { name: 'Faultline', author: 'Riftn', url: 'https://github.com/Riftn/riftn-web', licence: 'MIT', licenceFile: 'LICENSE' },
    bootTauMs: 200,
    url: 'https://riftn.com/faultline-game/index.html',
  },
  {
    slug: 'gods-eye',
    get title() { return _translateCopy("copy.925917aad5b0", { defaultValue: "God's Eye" }); },
    get tagline() { return _translateCopy("copy.d81e05376674", { defaultValue: "Find the Riftn community across a living 3D Earth." }); },
    get description() { return _translateCopy("copy.9cc9f71c23f2", { defaultValue: "Explore a live spatial-intelligence globe and, if you choose, place a deliberately approximate version of yourself among the Riftn community." }); },
    get action() { return _translateCopy("copy.c7dd40da23fc", { defaultValue: "Open the globe" }); },
    art: `${WEBSITE_LINK}/arcade/gods-eye.gif`,
    get artAlt() { return _translateCopy("copy.5d75b8f91016", { defaultValue: "God's Eye View orbiting a live 3D globe through its spatial-intelligence displays" }); },
    credit: {
      name: "God's Eye View",
      url: 'https://github.com/bilawalsidhu/gods-eye-view',
      licence: 'MIT',
      licenceFile: 'LICENSE-GodsEyeView',
    },
    url: `${WEBSITE_LINK}/gods-eye-game/index.html?v=yPIb7IAb`,
    bootTauMs: 8000,
    socialPresence: true,
  },
  {
    slug: 'kings-gambit',
    get title() { return _translateCopy("copy.f0052e2e699b", { defaultValue: "King's Gambit" }); },
    get tagline() { return _translateCopy("copy.2493f427a7d1", { defaultValue: "Cinematic 3D chess. Three civilisations, one board." }); },
    get description() { return _translateCopy("copy.81631a8fce75", { defaultValue: "Chess with an army behind every piece. Three rigged civilisations march, strike and fall across a marble board in four battlegrounds, at three engine strengths." }); },
    get action() { return _translateCopy("copy.436e61016e26", { defaultValue: "Play" }); },
    art: `${WEBSITE_LINK}/arcade/kings-gambit.webp`,
    get artAlt() { return _translateCopy("copy.f5b17eee7801", { defaultValue: "Two armies of sculpted 3D chess figures facing each other across a lit board in King's Gambit" }); },
    credit: {
      name: "King's Gambit",
      url: 'https://github.com/alexngdev99/rork-medieval-3d-chess',
      licence: 'MIT',
      licenceFile: 'LICENSE-KingsGambit',
    },
    // The engine reads no settings from the URL: it detects a quality preset
    // itself, steps down on sustained bad frame times, and remembers the
    // player's override. There is nothing useful to pass in.
    url: `${WEBSITE_LINK}/chess-game/index.html`,
    // The game has a real loading screen with a real count ("carving 3 of 6
    // figures"), driven by actual download completions. Its own readout is
    // better than anything modelled out here, so this bar only covers the gap
    // before the WebView's first paint — hence the short tau.
    bootTauMs: 6000,
  },
  {
    slug: 'claude-of-duty',
    creator: 'riftn',
    get title() { return _translateCopy("copy.60b676c3ea06", { defaultValue: "Riftoff" }); },
    get tagline() { return _translateCopy("copy.c35def1a8ba2", { defaultValue: "A browser FPS with every asset generated at boot." }); },
    get description() { return _translateCopy("copy.7242e3ca17b3", { defaultValue: "A first-person shooter that ships no art at all: every mesh, texture, weapon and sound is generated in JavaScript on your machine while the level loads." }); },
    get action() { return _translateCopy("copy.4c236daafb44", { defaultValue: "Deploy" }); },
    art: `${WEBSITE_LINK}/arcade/riftoff.webp`,
    get artAlt() { return _translateCopy("copy.c4e568f92ce6", { defaultValue: "First-person view down a weapon across the procedurally generated terrain of Riftoff" }); },
    credit: {
      name: 'Claude of Duty',
      url: 'https://github.com/mshumer/Claude-of-Duty',
      licence: 'MIT',
      licenceFile: 'LICENSE-ClaudeOfDuty',
    },
    /*
     * Both settings are pinned rather than negotiated, because unlike the web
     * host there is nothing here to negotiate with: that page picks `q` from a
     * live GPU probe, and this side has no DOM to probe from before the WebView
     * exists. `low` is what the same probe resolves to on any coarse pointer
     * anyway, so this is the answer it would have reached, arrived at earlier.
     *
     * `prewarm=0` is not an optimisation but a hang fix — see the long note in
     * dehubweb's WarGameLauncher, which owns this URL's history.
     */
    // `phone` is the low tier with a shorter shadow range, made for mobile GPUs.
    url: `${WEBSITE_LINK}/war-game/index.html?q=phone&prewarm=0`,
    // 25-60s of procedural baking with no loading UI of its own, and it renders
    // black throughout. Without a readout that is indistinguishable from a
    // crash, which is exactly how it was first reported on the web.
    bootTauMs: 22000,
    readySource: 'war-game',
    online: true,
  },
  {
    slug: 'jungle-trail',
    get title() { return _translateCopy("copy.b4c84bb16148", { defaultValue: "Jungle Trail" }); },
    get tagline() { return _translateCopy("copy.31d619c4fc45", { defaultValue: "Walk a rainforest that is built the moment you arrive." }); },
    get description() { return _translateCopy("copy.96b3207d2940", { defaultValue: "A first-person walk through a procedurally generated rainforest — a hundred thousand plants, weather and a day cycle, all grown on your machine as you arrive." }); },
    get action() { return _translateCopy("copy.9596e412512f", { defaultValue: "Walk in" }); },
    art: `${WEBSITE_LINK}/arcade/jungle-trail.webp`,
    get artAlt() { return _translateCopy("copy.38d4c602d69c", { defaultValue: "A path through dense procedurally generated rainforest canopy in Jungle Trail" }); },
    credit: {
      name: 'Jungle Trail',
      url: 'https://github.com/StarKnightt/jungle-trail',
      licence: 'MIT',
      licenceFile: 'LICENSE-JungleTrail',
    },
    /*
     * The tier goes in the HASH, not the query string — that is where this
     * engine reads its settings (`new URLSearchParams(location.hash.slice(1))`).
     * `?tier=low` is silently ignored, which is the kind of bug that looks like
     * "the quality setting does nothing".
     *
     * Pinning also switches OFF the engine's own adaptive downgrade, which is
     * normally the better judge because it watches real frame times. It is
     * still right here: this is a phone, which is the one case the web host
     * pins for too.
     */
    url: `${WEBSITE_LINK}/jungle-game/index.html#tier=low`,
    // The world is built inside one synchronous constructor, so there is no
    // progress to report from inside — this bar is modelled against a clock.
    bootTauMs: 14000,
    readySource: 'jungle-game',
  },
  {
    slug: 'trenchstar',
    creator: 'riftn',
    get title() { return _translateCopy("copy.d9bac180ccc1", { defaultValue: "Chartopia" }); },
    brand: require('../assets/brand/chartopia-brand-v1.webp'),
    get tagline() { return _translateCopy("copy.52c873592957", { defaultValue: "Stand in a trading floor built out of live markets." }); },
    get description() { return _translateCopy("copy.a61d44ba33d5", { defaultValue: "The mother of all arenas. Trade like a time traveller with dozens of screens. Enjoy live feeds from Binance, Dexscreener or any thing you want from videos, to browser tabs and all between." }); },
    get action() { return _translateCopy("copy.d8e27d2f63dc", { defaultValue: "Take the desk" }); },
    art: `${WEBSITE_LINK}/arcade/trenchstar.webp`,
    get artAlt() { return _translateCopy("copy.0fa895900e3b", { defaultValue: "A curved wall of live candle charts and market panels around a dark trading floor in Chartopia" }); },
    credit: {
      name: 'Chartopia',
      url: 'https://dehub.io',
      licence: 'MIT',
      licenceFile: 'LICENSE-Trenchstar',
    },
    /*
     * Touch-native from the start, unlike the two shooters above: a thumbstick
     * appears under the left thumb in walk mode, a one-finger drag looks
     * around, two fingers fly the desk camera along its view ray, and every
     * panel on the wall is a tap. Nothing here had to wait for an adapter.
     *
     * `q=phone` pins the room's quality tier. The page would reach the same
     * answer from a coarse-pointer media query, but a WebView is not obliged to
     * report one, and the wrong guess is a dpr-3 phone rendering a 4K frame
     * through a post chain with a live mirror floor. Pinned, it starts at a
     * capped pixel ratio, no shadow map, a quarter-size reflection and a small
     * room probe, and still degrades further on its own if the frame time says
     * so. Same host as the web arcade, so a re-vendor there reaches this app
     * with no release.
     */
    url: `${WEBSITE_LINK}/trenchstar-game/index.html?q=phone&v=20261025-trading`,
    exitPlacement: 'center',
    // It draws its own boot readout — engine, markets, world, paint — with a
    // real percentage, so the modelled bar only has to cover the gap before
    // the WebView's first paint and retires at `onLoadEnd`. No readySource:
    // the room never announces readiness to anyone — its own boot screen is
    // the readout — so there is nothing for a bridge to forward.
    bootTauMs: 6000,
  },
  {
    slug: 'street-slayer',
    creator: 'riftn',
    get title() { return _translateCopy("copy.71b386d38529", { defaultValue: "Street Slayer" }); },
    get tagline() { return _translateCopy("copy.883791f091e3", { defaultValue: "A neon-street brawler, made for Riftn alone." }); },
    get description() { return _translateCopy("copy.7a56c707abec", { defaultValue: "A side-scrolling beat ’em up down a neon-lit street: pick one of three fighters, then punch, kick and throw your way through everything the block sends at you." }); },
    get action() { return _translateCopy("copy.1ef142c8213e", { defaultValue: "Fight" }); },
    art: `${WEBSITE_LINK}/arcade/street-slayer.webp`,
    get artAlt() { return _translateCopy("copy.4b6b806e9540", { defaultValue: "Three street fighters closing in on the player character outside a neon-lit shopfront in Street Slayer" }); },
    credit: {
      name: 'Street Slayer',
      author: 'Studio Shook Pixel',
      // Commissioned for Riftn from Studio Shook Pixel rather than found: there
      // is no public repository, so this points at the arcade that hosts it.
      url: 'https://dehub.io/arcade/street-slayer',
      licence: 'Proprietary',
      licenceFile: 'LICENSE-StreetSlayer',
    },
    /*
     * A Construct 2 export, and the only 2D game here. It reads nothing from
     * the URL: the project is fixed at 854x480 with "Letterbox scale", so it
     * fills whatever it is given, and there is no quality tier to pin.
     *
     * Touch-native out of the box — the Touch plugin is in its plugin list and
     * the layout draws its own directional pad bottom-left and six action
     * buttons bottom-right on any touchscreen — so, like Trenchstar, it needed
     * no adapter from dehubweb's `public/arcade-touch/` to be playable here.
     *
     * Two things the other entries do not ask of the host, both because the
     * layout is a fixed landscape shape rather than a resizable 3D viewport:
     * the screen is locked to landscape for the visit (see `landscape` on the
     * interface), and the exit control moves to the top centre because the
     * player's portrait and life bar own the top-left corner. Top centre is the
     * one empty strip in the HUD — the same reasoning that put the web build's
     * own exit chip there.
     */
    url: `${WEBSITE_LINK}/street-slayer-game/index.html`,
    // "Loader style: Percentage text" in the project, wrapped by dehubweb in a
    // boot screen carrying the game's own wordmark and a bar driven by the
    // runtime's real `loadingprogress`. That readout is better than anything
    // modelled here, so this bar only covers the gap before the WebView's
    // first paint and retires at `onLoadEnd`. No readySource: the page has no
    // readiness bridge, its boot screen retires itself.
    bootTauMs: 6000,
    landscape: true,
    exitPlacement: 'center',
  },
];

/**
 * Left out of the App Store build, on the grid and by slug alike, so a deep
 * link or a notification lands on the "no such game" panel instead:
 *  - Chartopia (`trenchstar`) is a live trading floor — exchange keys, real
 *    orders and swaps — which is not a game Apple will list as one.
 *  - Riftoff was left out under its old name, which borrowed a trademark. It
 *    stays out until the renamed game has been through a store review.
 * Android and the web keep both.
 */
const APP_STORE_EXCLUDED = new Set(['trenchstar', 'claude-of-duty']);

export const ARCADE_GAMES: ArcadeGame[] = IS_APP_STORE_BUILD
  ? ALL_ARCADE_GAMES.filter((game) => !APP_STORE_EXCLUDED.has(game.slug))
  : ALL_ARCADE_GAMES;

export function getArcadeGame(slug: string | undefined): ArcadeGame | undefined {
  return ARCADE_GAMES.find((game) => game.slug === slug);
}
