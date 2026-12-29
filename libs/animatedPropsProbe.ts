import { runOnJS, runOnUI } from 'react-native-reanimated';

/**
 * Which views the animation runtime has written to since the probe started,
 * grouped by the props written. Every one of them is re-applied on each later
 * commit of the tree, scroll frames included, so a long list here is a cost
 * paid on every frame of a scroll.
 *
 *   adb shell am start -a android.intent.action.VIEW -d "dehub://scroll-tune/props"
 *   ... "dehub://scroll-tune/props-dump"   one line per group in logcat
 *
 * The numbers are view tags; `dumpsys activity top` lists views by the same id.
 */
type Seen = Record<string, Record<number, number>>;
type Manager = { update: (views: { value: { tag: number }[] }, updates: Record<string, unknown>) => void };

function report(lines: string[]) {
  for (const line of lines) console.warn(line);
}

export function startAnimatedPropsProbe() {
  runOnUI(() => {
    'worklet';
    const scope = global as unknown as { UpdatePropsManager?: Manager; __propsProbe?: Seen };
    const manager = scope.UpdatePropsManager;
    if (!manager || scope.__propsProbe) return;
    const seen: Seen = {};
    scope.__propsProbe = seen;
    const update = manager.update;
    manager.update = (views, updates) => {
      const keys = Object.keys(updates).sort().join(',');
      const group = seen[keys] ?? (seen[keys] = {});
      const list = views.value;
      for (let i = 0; i < list.length; i++) {
        const tag = list[i].tag;
        group[tag] = (group[tag] ?? 0) + 1;
      }
      update.call(manager, views, updates);
    };
  })();
}

export function dumpAnimatedPropsProbe() {
  runOnUI(() => {
    'worklet';
    const seen = (global as unknown as { __propsProbe?: Seen }).__propsProbe;
    const lines: string[] = [];
    if (!seen) {
      lines.push('[props] the probe is not running');
    } else {
      for (const keys in seen) {
        const tags = Object.keys(seen[keys]);
        let line = `[props] ${tags.length} views {${keys}}:`;
        for (let i = 0; i < tags.length; i++) {
          line += ` ${tags[i]}x${seen[keys][Number(tags[i])]}`;
          if (line.length > 700) {
            lines.push(line);
            line = `[props] ... {${keys}}:`;
          }
        }
        lines.push(line);
      }
    }
    runOnJS(report)(lines);
  })();
}
