# Riftn TV on Samsung TVs

Samsung TVs run web apps, so this is the TV app built for the browser.

- `npm run build:samsung` writes the app to `dist-samsung/samsung-tv/`. It is served at `https://riftn.com/samsung-tv/`, so a fix reaches every TV without a store review.
- `samsung/app` is the package in Samsung's store. It opens that address in a frame, closes the app, holds the screen saver back during video and shows the "no connection" screen. It only changes when one of those does, or `config.xml`.

## Which TVs

2022 and newer (Tizen 6.5, Chromium 85). Older sets lack CSS the screens are built on.

## Serving it

The Xbox package opens the same bundle at `https://riftn.com/samsung-tv/?host=xbox-v1` in a top-level WebView2. Keep this address and the version 1 messages in `lib/xbox.ts` compatible when adding other TV hosts. The package waits for the first render, then sends controller, visibility and media events. A query string alone cannot enable the bridge. The build keeps the same content and purchase limits on every host.

Put shared features in the TV screens and services. Keep package-specific actions at the bridge. Check the pairing name in both Link TV clients and exercise Back, play, pause, games and resume with the previous package before promoting a TV web release.

- `index.html` and `version.json`: `Cache-Control: no-cache`. `js/` and `assets/`: a year, immutable.
- `version.json` needs `Access-Control-Allow-Origin: *`, because the package asks for it.
- No `X-Frame-Options` and no `frame-ancestors`: the package is the frame. The page itself refuses to open inside another website.

## Packaging

With Tizen Studio's command line tools and the Riftn author certificate:

    tizen package -t wgt -s <profile> -- samsung/app

Every update has to be signed with the same author certificate, or Samsung refuses it. Raise `version` in `config.xml` each time.

## What differs from Android

- `*.web.ts` files replace what Android gives a TV app: moving focus with the arrows, Back, and the video player.
- Tips, world channels and mature posts are off (`lib/storefront.ts`).
