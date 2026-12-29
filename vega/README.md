# Riftn TV on Vega OS Fire TV sticks

The Fire TV Stick 4K Select, the 2026 HD and 4K sticks, and later ones run Vega OS, which has no Android. Older Fire TVs take the Android app.

This is a small app that opens the web build at `https://riftn.com/samsung-tv/` (see `samsung/README.md`), so a fix reaches these sticks and Samsung TVs together, without a store review. It closes the app when asked and shows the "no connection" screen. It only changes when one of those does.

## Building

With Amazon's Vega SDK 2.0 installed:

    npm ci
    npm run build:release

Upload `build/armv7-release` and `build/aarch64-release` (`.vpkg`) to the Riftn TV listing in Amazon's console. Raise `build-number` in `manifest.toml` every time.

## Testing

Amazon's virtual device has no web view on Linux or Intel Macs. Use a stick, or the virtual device on an Apple Silicon Mac.
