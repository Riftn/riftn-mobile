# R145 · Single tap in the Live viewer

Proposal for the dedicated viewer of an active live stream. Leave replays,
feed cards, Shorts, previews, embedded players, host tools and other viewers
unchanged. Keep the current gesture defaults until the viewer supplies an
accessible Play/Pause button using its existing playback action.

## Why the playback button comes first

Both clients use the middle band (20% through 78% of picture height) for
playback. A single tap there pauses or resumes. Only outer taps clear or
restore controls. Rotation is a separate action. Moving the single tap to
viewing mode removes a playback shortcut. A visible, labelled button in
the restored controls preserves playback at the cost of one extra tap
when the controls are hidden. Keep keyboard and screen reader playback
actions available in either state.

## Proposed interaction

- Only an unobstructed picture tap qualifies. Give buttons, chat, input
  dismissal, heart protection, scrubbing, holds, scroll, room swipes, back
  gestures and multi-touch priority. Cancel pending taps when they win.
- Reuse the 280 ms window where a second tap could like or seek. A center
  double tap invokes the existing eligible like once. Side doubles and
  repeated seeks retain their current behavior. Neither changes viewing mode.
  Outside those zones a single tap can act immediately. Cancel a pending
  side tap first so it cannot pause after the screen clears.
- On a confirmed single tap, hide overlays and fit the whole picture.
  Request landscape where supported. The next confirmed single tap restores
  the controls and previous orientation, even if rotation is still pending.
  Avoid remounting the player or changing playback, audio or chat state.
- Expose named clear and restore actions. Remove hidden controls from focus
  and hit testing. Restore focus on return. Preserve exit, Escape and system
  back. Keep state local to the viewer. Cancel timers and stale completions
  on room or account change, exit or unmount. Never transfer a pending like.

## Rotation and fallback

Web should keep existing fullscreen sessions intact. A delayed tap may
lose browser activation. If fullscreen or orientation lock is denied, keep
the picture clear in its current orientation and offer explicit rotation.
Only release fullscreen or a lock acquired by this viewer. Handle browser
fullscreen exit and stale async results.

Mobile should capture the prior lock before changing it, respect supported
orientations and restore that lock instead of assuming portrait. A failed
lock must leave layout and swipe handling consistent with actual dimensions.
Already-landscape viewers should stay landscape on restore.

## Synthetic checks before adoption

Exercise center, sides and outer regions with controls shown and hidden.
Assert one mode change per single tap and zero playback changes. Verify
double taps, side then outer tap, hold, scroll, chat, scrub, exit and room
or account changes with pending timers. Test denied and delayed rotation,
existing fullscreen, prior landscape, rapid restore and unmount. Check
keyboard and screen reader focus and unchanged replay and embedded behavior.
Use local fixtures and spies for all actions.
