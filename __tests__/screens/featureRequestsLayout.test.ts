import { readFileSync } from 'fs';
import { join } from 'path';

const board = readFileSync(join(__dirname, '../../screens/FeatureRequestsScreen.tsx'), 'utf8');
const tabs = board.slice(board.indexOf('<View style={[styles.tabStrip'), board.indexOf('style={styles.bentoFooter}'));
const style = (name: string) => board.match(new RegExp(`\\b${name}: \\{([^}]+)\\}`))?.[1] ?? '';

describe('Build status tabs', () => {
  it('keeps the row layout out of the active class conversion in System Light', () => {
    expect(tabs).toContain('<TouchableOpacity');
    expect(tabs).toContain('activeOpacity={0.7}');
    expect(tabs).not.toContain('active:');
    expect(style('tabStrip')).toContain('flexDirection: "row"');
    expect(style('tab')).toContain('flexDirection: "row"');
    expect(style('tab')).toContain('alignItems: "center"');
    expect(style('tab')).toContain('flexGrow: 1');
  });

  it('keeps the count beside a single-line label and announces the full tab', () => {
    expect(tabs.match(/numberOfLines=\{1\}/g)).toHaveLength(2);
    expect(tabs).toContain('adjustsFontSizeToFit');
    expect(style('tabBadge')).toContain('flexShrink: 0');
    expect(tabs).toContain('accessibilityRole="tab"');
    expect(tabs).toContain('accessibilityState={{ selected: active }}');
    expect(tabs).toMatch(/accessibilityLabel=.*tabDef\.label.*tabDef\.count/);
    expect(tabs).toContain('changeTab(tabDef.key)');
  });
});
