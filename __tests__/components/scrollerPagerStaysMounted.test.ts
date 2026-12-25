import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const screen = readFileSync(join(__dirname, '../../screens/ShortsViewerScreen.tsx'), 'utf8');

// React Native draws a list with a refresh control as a different native view
// from one without it. Adding or removing the control as the pager moved threw
// every slide away and put the list back at the top after the first swipe.
it('never adds or removes the pager refresh control while swiping', () => {
  const control = screen.match(/refreshControl=\{([^?]+)\?/);
  expect(control).not.toBeNull();
  expect(control![1]).not.toMatch(/activeIndex/);
  expect(control![1]).toMatch(/Platform\.OS === "ios"/);
});

it('lets waiting scroll reports in before pulling a page back into place', () => {
  expect(screen).toMatch(/resnapTimer\.current = setTimeout\(check, 50\)/);
});
