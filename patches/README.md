Patches in this folder are applied by patch-package during postinstall.

`@shopify+flash-list+2.3.2.patch` preserves the native row-positioning container
with `collapsable={false}`. Flattening that container can discard the profile
header offset on Android, leaving the first post underneath the header. Both
the source and distributed JavaScript entry are patched. Track upstream
https://github.com/Shopify/flash-list/issues/2399 before removing this patch.

The same patch keeps a list's last real layout while it sits under a
`display: none` ancestor (Home hides off-screen tab pages that way). Hidden,
the list measures 0x0; laying out at that size zeroed every row, and each swipe
back in re-measured the page, which made posts jump in size.

If a patch fails to parse, temporarily disable it by renaming the file extension (e.g., add `.disabled`) and re-run install. Then recreate the patch against the current dependency version if needed.

Expo's own libraries come with their Android code already compiled, and Android
builds use that copy: a patch to their Kotlin files changes nothing unless the
library is also named under `expo.autolinking.android.buildFromSource` in
`package.json`. `__tests__/libs/patchedLibraries.test.ts` checks that every
patched one is.

`expo-blur+55.0.18.patch` keeps a closing page's content on screen (Android).
The page asks each view to go on drawing its children while it leaves, but the
blur target passed its children on and not that request, so a post emptied
before the page under it was drawn. Recreate it when expo-blur is upgraded.

`expo-image+55.0.11.patch` adds `setHardwareBitmapsEnabled` (Android). When on,
Glide decodes pictures as hardware bitmaps (Android 9+, no blur), so a
scrolling frame no longer uploads each new picture on the render thread. It
defaults to off; `libs/hardwareImageDecode.ts` turns it on for a share of
installs (`HARDWARE_IMAGE_ROLLOUT_PERCENT`), and an update setting that back to
0 switches it off. It also stops a GIF or moving WebP that leaves the screen,
and rests them all while the app is in the background (Android): nothing else
did, so they went on decoding until the system closed the app for using too
much power. That part is JavaScript, so it ships in an
update. Recreate the patch when expo-image is upgraded.

`react-native+0.83.10.patch` keeps a frozen page's native views on iPhone.
react-navigation freezes a page you have left (`freezeOnBlur`) with a Suspense
boundary, and React hides a suspended subtree with `display: none`. On iOS,
Fabric leaves a `display: none` subtree out of the mounted tree altogether, so
every tab you left, and every page two or more below the open one, had all of
its native views destroyed and then rebuilt on the way back; Android only
stops drawing them. The patch skips that hide for react-native-screens' own
page views (`RNSScreen`, `RNSModalScreen`) on iOS: the page still stops
rendering while frozen, and the screen container already takes it off screen.
It touches the three Fabric renderer builds (dev, prod, profiling) and nothing
native, so it ships in an update. Recreate it when react-native is upgraded.

The same patch makes a modal that iPhone did not present harmless. iOS shows
one modal per presenter: a second one asked for while another is still up (a
timed prompt while a sheet is open, say) is dropped by UIKit, and React is
never told. It stayed "visible" in React, never appeared, and its host view
(an empty, screen-sized view in the page) then took every touch in the app
once the first modal closed. `Libraries/Modal/Modal.js` now gives that host
`pointerEvents="none"` on iOS, and a modal that has not reported `onShow`
asks again: a few times on a timer, and whenever another modal has finished
closing. JavaScript only, so it ships in an update.

The same patch makes sure an iPhone keyboard can always be closed (an iPhone
has no back button for it). `Libraries/Components/TextInput/TextInput.js`
passes `inputAccessoryViewButtonLabel` on iOS, which makes iOS put a bar with
one "Done" button over number pads, the keyboards with no return key; the word
comes from `global.__keyboardDoneLabel`, set in `i18n/index.ts`. And
`Libraries/Components/ScrollView/ScrollView.js` defaults `keyboardDismissMode`
to `on-drag` for up-and-down lists on iOS, so dragging any page closes the
keyboard; a list that sets its own mode keeps it. JavaScript only.

The same patch keeps the tails of g, y and p whole on Android. A line is cut
off at its own height there, and Manrope needs about 1.28 times the text size;
with less (16 on 20, say) the last line lost the bottom of its letters.
`Libraries/Text/Text.js` gives such a text the missing room as bottom padding
and takes the same back as a negative margin, so nothing around it moves. Text
with a fill, a border, a set height or an `onLayout` is left alone. JavaScript
only.

`react-native-reanimated+4.2.1.patch` stops an animated style from writing
values it already has. `useAnimatedStyle` wrote its values to every view it was
attached to, even when they were exactly what React had rendered (a transform
is a new array on each run, so it always read as changed). Every view written
to is kept in a registry that is re-applied on each later commit of the tree,
and a scroll commits the tree every frame: about 200 idle views on Home, 2 to
4 ms of each scroll frame on Android. With the patch a style is first written
when its values differ from the rendered ones; after that it behaves as before.
A style attached to a view after its first render is now rendered with its
values as well (`createAnimatedComponent/PropsFilter`), since nothing else
would give them to the view any more.
JavaScript only (source and built copies), so it ships in an update. Recreate it when react-native-reanimated is upgraded.

`@react-navigation+bottom-tabs+7.4.4.patch` adds `peekRouteKey` and
`peekAwake` props to the tab view. The tab `peekRouteKey` names stays attached
(activity state "below top") under the focused tab, frozen unless `peekAwake`.
On iPhone that is Home under every other tab, so a swipe back from Messages,
the Assistant, Explore or your profile drags the page off with Home already
behind it, like a stack page's swipe back (`navigation/tabPeek.ts`,
`components/common/SwipeBackBoundary.tsx`); the swipe wakes Home as it starts.
Three things it has to get right: Home is attached before the finger goes down
(attaching a screen makes the container take the open page off the window and
put it back, which cancels the touch); while the prop is given the tab view
uses the plain screen container, since iOS's two-state container only ever
draws the top screen; and a page kept under must not be re-rendered while
idle. JavaScript only (`lib/module`, the copy Metro bundles), so it ships in an
update. Recreate it
when @react-navigation/bottom-tabs is upgraded.

`react-native-screens+4.23.0.patch` keeps a page's content in view while it
leaves on Android. A closed page has to be marked as leaving before its views
are removed; the library posted that mark to the main thread, and whenever
anything was animating (a loading shape, a playing post) the removal ran first.
The page went empty at once and Back showed a blank screen until the page
underneath arrived. It is the library's own fix from 4.31.0. Native, so it
needs a store build. Drop it when react-native-screens reaches 4.31.

`@react-native-community+slider+5.1.2.patch` gives a slider its full width on
the first frame (JavaScript only). The library measures its holder first and
draws the track 0 wide until then, so every slider opened with its thumb at the
left edge and jumped to its value. Recreate it when the slider is upgraded.
