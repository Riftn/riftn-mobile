# Riftn Mobile

[![CI](https://github.com/Riftn/riftn-mobile/actions/workflows/ci.yml/badge.svg)](https://github.com/Riftn/riftn-mobile/actions/workflows/ci.yml)

[Riftn](https://riftn.com) · [User guide](https://riftn.com/docs/dapps) · [Riftn Git](https://git.riftn.com/Riftn/riftn-mobile) · [GitHub mirror](https://github.com/Riftn/riftn-mobile)

## Download the Riftn app

[iPhone App Store](https://apps.apple.com/app/id6770382811) · [Android on Google Play](https://play.google.com/store/apps/details?id=io.dehub.mobile) · [Official downloads and APK](https://riftn.com/dehub-app)

Look for **Riftn** with an **n** at the end. The iPhone listing shows **DeLabs LTD** and Google Play shows **Riftn**. Rift Chat is a separate app. If you used DeHub, sign in with your existing account.

Riftn for Android and iOS uses Expo and React Native.

- Choose Scroller for wide-screen feed navigation and select one of nine accent colours.
- Tap the centre of a live stream or replay to show playback controls. Use Share in the player to copy a link to the live stream or replay. Shorts keeps the action row at the bottom on phones.
- Confirm with your wallet to unlock encrypted messages when prompted.
- Open Buy to compare Peer estimates for USDC on Base by amount, currency and payment platform. Review the net amount, fees and any deposit requirement. With a verified account, you can review and confirm offers that release automatically and require no security deposit. The $RIFT launch list is separate.

| Stack | Version |
|-------|---------|
| React Native | 0.83.10 |
| Expo SDK | 55 |
| React | 19.2.0 |
| TypeScript | 5.x |
| Node | 22 |

## Prerequisites

- **Node.js 22** and **npm**
- **Xcode 16+** (iOS) or **Android Studio** (Android)
- **JDK 17** for Android. Set JAVA_HOME and Android Studio’s Gradle JDK to a local JDK 17 installation before running Gradle.
- **EAS CLI** — `npm i -g eas-cli` (>= 16.19.0)
- **CocoaPods** — `gem install cocoapods` (iOS only)

## Getting Started

```bash
# 1. Clone the repo
git clone https://git.riftn.com/Riftn/riftn-mobile.git && cd riftn-mobile

# 2. Install dependencies
npm ci

# 3. Create environment file
cp .env.sample .env
# Fill in the required values (see Environment Variables below)

# 4. Install iOS pods
cd ios && pod install && cd ..

# 5. Start the dev server
npm start
```

### Run on Device / Simulator

```bash
# iOS
npm run ios

# Android
npm run android
```

## Environment Variables

Create a `.env` file in the project root. Required variables:

| Variable | Description |
|----------|-------------|
| `API_URL` | Backend API base URL |
| `APP_ENV` | `development` / `staging` / `production` |
| `CDN_BASE_URL` | CDN for media assets |
| `WEBSOCKET_URL` | WebSocket server URL |
| `REOWN_PROJECT_ID` | Reown (WalletConnect) project ID |
| `WEB3AUTH_CLIENT_ID` | Web3Auth client ID |
| `ALCHEMY_API_KEY` | Alchemy RPC key for Ethereum mainnet (optional — falls back to a public endpoint) |
| `LIVEPEER_API_KEY` | Livepeer streaming API key |
| `STRIPE_PUBLISHABLE_KEY` | Stripe payments key |
| `TENOR_API_KEY` | Tenor GIF API key |
| `SUPABASE_EDGE_BASE_URL` | Supabase edge functions URL |
| `APP_ORIGIN` | Deep link origin (`riftn.com`) |
| `LEGACY_APP_ORIGIN` | Legacy deep link origin |
| `AUTH_PROVIDER` | Auth provider identifier |
| `DEBUG` | Enable debug logging |

### Gasless posting (Pimlico)

There is deliberately no `PIMLICO_API_KEY` here. The bundler/paymaster URLs are
fetched at runtime from the `get-pimlico-config` Supabase edge function, which is
shared with the web app and reads the key from the **Supabase project secret** of
the same name. Setting a `PIMLICO_API_KEY` in this app's `.env` does nothing —
rotate the key in Supabase instead.

## Project Structure

```
├── assets/            # Images, icons, animations (Rive, Lottie)
├── components/        # UI components organized by feature
│   ├── ui/            # Shared primitives (Icon, Button, Glass, etc.)
│   ├── Feed/          # Feed cards, grid, viewers
│   ├── Chat/          # Chat components
│   ├── DM/            # Direct messaging
│   ├── Profile/       # User profile
│   └── ...
├── config/            # App configuration, ABIs, constants
├── context/           # React contexts (Auth, DM, WebSocket)
├── hooks/             # Custom hooks
├── libs/              # Utility functions, API client, auth helpers
├── navigation/        # React Navigation stacks & tabs
├── screens/           # Screen components
├── services/          # API service layer (auth, feed, nft, dpay, etc.)
├── store/             # State management (Valtio)
├── theme/             # Theming & colors
├── __tests__/         # Test suites
│   ├── libs/          # Utility tests
│   ├── services/      # Service layer tests
│   └── hooks/         # Hook tests
├── __mocks__/         # Jest mock infrastructure
└── .github/workflows/ # CI pipeline
```

## Creator studio

`screens/CreatorScreen.tsx` opens the native Creator studio for image, video,
audio, and 3D generation. Its composer is implemented by
`components/Assistant/CreatorStudioControls.tsx`, with the model catalog and
generation settings kept in step with the web client's `CreatorStudio.tsx`.
Creator Flow and the media editor remain native too.

## Testing

```bash
npm test               # Run all tests
npm run test:watch     # Watch mode
npm run test:coverage  # With coverage report
npm run test:ci        # CI mode (coverage + junit)
```

See [docs/testing.md](docs/testing.md) for the full testing guide — writing tests, adding mocks, and coverage thresholds.

## CI Pipeline

Submit changes against `main` on Riftn Git. Hosted checks cover lint, types, guardrails and four Jest groups. Coverage limits apply to the combined results.

After merge, the public mirror has its own checks. Compatible JavaScript and asset changes can reach existing builds through EAS Update. Changes to native dependencies or runtime compatibility require a new binary.

## EAS Builds

```bash
# Development build (dev client)
eas build --profile development --platform ios

# Preview (internal distribution)
eas build --profile preview --platform all

# Production
eas build --profile production --platform all

# Submit to stores
eas submit --platform ios
eas submit --platform android
```

## Tech Stack

- **Navigation** — React Navigation 7 (native stack + bottom tabs)
- **Styling** — NativeWind 4 (Tailwind via `className`)
- **State** — Valtio (proxy-based reactive state)
- **Icons** — lucide-react-native via `<Icon>` wrapper
- **Animations** — Reanimated 3 + Gesture Handler
- **Streaming** — Livepeer
- **Web3** — ethers.js 5, Reown AppKit, Web3Auth
- **Payments** — Stripe, DPay (on-chain)
- **Real-time** — Socket.IO (chat, DMs, live)
- **Media** — expo-camera, expo-av, expo-image-picker

## Scripts

| Script | Description |
|--------|-------------|
| `npm start` | Start Expo dev server |
| `npm run ios` | Run on iOS simulator |
| `npm run android` | Run on Android emulator |
| `npm test` | Run test suite |
| `npm run test:coverage` | Run tests with coverage |
| `npm run typecheck` | TypeScript type check |

## Patches

Native dependency patches live in `patches/` and are applied automatically via `patch-package` on `postinstall`. See [patches/README.md](patches/README.md) for details.

## License

Proprietary — All rights reserved.
