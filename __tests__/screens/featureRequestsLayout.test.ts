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
    expect(tabs).not.toContain('adjustsFontSizeToFit');
    expect(tabs).toMatch(/<ScrollView [^>]*horizontal/);
    // The open tab is brought into view again when its count arrives.
    expect(tabs).toContain('if (active) revealTab(false);');
    expect(style('tabCount')).toContain('flexShrink: 0');
    expect(tabs).toContain('accessibilityRole="tab"');
    expect(tabs).toContain('accessibilityState={{ selected: active }}');
    expect(tabs).toMatch(/accessibilityLabel=.*tabDef\.label.*tabDef\.count/);
    expect(tabs).toContain('changeTab(tabDef.key)');
  });
});

describe('Build request sharing', () => {
  it('only offers sharing for explicitly public requests with settled visibility', () => {
    expect(board).toContain('feature.is_private === false && !privacyMutation.isPending');
    expect(board).toMatch(/shareUrl && \(\s*<ActionButton icon="Share2"/);
    expect(board).toMatch(/shareOpen && isAuthed && shareUrl && \(\s*<ShareToDmSheet visible url=\{shareUrl\}/);
  });

  it('opens the picker with the Build link and keeps system sharing available', () => {
    expect(board).toContain('https://riftn.com/build?feature=${encodeURIComponent(feature.id)}');
    expect(board).toContain('onPress={isAuthed ? () => setShareOpen(true) : systemShare}');
    expect(board).toContain('onSystemShare={systemShare}');
  });
});

it('resets the linked Build reply and attachments when the request changes', () => {
  expect(board).toMatch(/<FeatureCard\s+key=\{focusedRequest\.id\}\s+feature=\{focusedRequest\}/);
});
