/**
 * Plays a widget's own moment on the preview. It goes out on this screen's
 * local buses and no further: nothing is sent to the server, to OBS or to
 * anyone's player.
 */
import type { TFunction } from 'i18next';
import type { LiveRoomEvent } from '../../LiveOverlay/overlayEvents';
import type { OverlayWidget } from '../../../libs/live-overlay/types';
import type { Stage } from '../../../libs/live-overlay/fx/stage';
import type { RuleBus } from '../../LiveOverlay/ruleBus';

interface Preview {
  bus: { publish: (event: LiveRoomEvent) => void };
  ruleBus: RuleBus;
  stage: Stage | null;
  t: TFunction;
}

let n = 0;

export function playSample(widget: Pick<OverlayWidget, 'id' | 'kind' | 'settings'>, { bus, ruleBus, stage, t }: Preview) {
  n += 1;
  // Somebody new each time, so a second press is never taken for the same moment.
  const user = { address: `sample-${n}`, displayName: t(`liveStudio.fx.sample.${'abc'[n % 3]}`) };
  switch (widget.kind) {
    case 'tip_alert':
    case 'tip_jar':
    case 'goal_bar': {
      const amount = Math.max(25_000, Number(widget.settings?.minAmount) || 0);
      const transactionHash = `sample-${Date.now()}-${n}`;
      bus.publish({ type: 'tip', amount, user, message: t('liveStudio.testMessage'), transactionHash });
      bus.publish({ type: 'tipConfirmed', paidAmount: amount, address: user.address, user, message: t('liveStudio.testMessage'), transactionHash });
      return;
    }
    case 'follow_alert':
      return bus.publish({ type: 'follow', user });
    case 'share_alert':
      return bus.publish({ type: 'share', user });
    case 'join_alert':
      return bus.publish({ type: 'join', user });
    case 'subscribe_alert':
      return bus.publish({ type: 'subscribe', user });
    case 'event_feed':
    case 'ticker':
      return bus.publish({ type: 'follow', user });
    case 'reaction_counter':
      return bus.publish({ type: 'reaction', reactionType: 'heart', user });
    case 'chat_box':
      return stage?.publish({ type: 'chat', id: `sample-${n}`, text: t('liveOverlay.chatPreview'), user });
    case 'rule_alert':
      return ruleBus.publish({ ruleId: 'sample', user, alerts: [{ text: t('liveStudio.rules.presetText.thankFollowers').replace('{name}', user.displayName), durationMs: 5000 }], sounds: [], say: [], wheels: [], test: true });
    case 'spin_wheel': {
      const segments = ['a', 'b', 'c'].map((k) => t(`liveStudio.polls.sample.${k}`));
      return ruleBus.publish({ ruleId: 'sample', user, alerts: [], sounds: [], say: [], wheels: [{ segments, result: n % segments.length }], test: true });
    }
    default:
      stage?.enter(widget.id);
  }
}
