import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { RowWall, wallRows } from '../../components/common/RowWall';
import { dropPersistedQueryCache, restartApp } from '../../libs/crashRecovery';

jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
const mockLog = jest.fn();
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ error: (...args: unknown[]) => mockLog(...args) }) }));
jest.mock('../../libs/crashRecovery', () => ({ dropPersistedQueryCache: jest.fn(), restartApp: jest.fn() }));

const Text = 'Text' as unknown as React.FC<{ children: React.ReactNode }>;

type Line = { id: string; reactions?: Record<string, string[]> | null };

/** Counts its reactions the way a chat line does: an odd shape stops it. */
function ChatLine({ line }: { line: Line }) {
  const total = Object.values(line.reactions ?? {}).reduce((n, who) => n + who.length, 0);
  return <Text>{`${line.id}:${total}`}</Text>;
}

const good = (id: string): Line => ({ id, reactions: { '🔥': ['0x1'] } });
const odd = (id: string): Line => ({ id, reactions: { '🔥': null } as unknown as Record<string, string[]> });

const words = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map((t) => t.props.children);

/** Draws its rows the way FlatList does: one cell each, calling renderItem while the cell draws. */
function Cell({ item, index, renderItem }: { item: Line; index: number; renderItem: (info: { item: Line; index: number }) => React.ReactElement | null }) {
  return renderItem({ item, index });
}

let tree: ReactTestRenderer;
let quiet: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  act(() => tree.unmount());
  quiet.mockRestore();
});

const List = ({ lines, draw }: { lines: Line[]; draw: (info: { item: Line }) => React.ReactElement | null }) => (
  <>{lines.map((item, index) => <Cell key={item.id} item={item} index={index} renderItem={wallRows(draw, 'test-chat')} />)}</>
);

describe('a list with one odd row', () => {
  it('leaves that row out and keeps the rest', () => {
    act(() => { tree = create(<List lines={[good('a'), odd('b'), good('c')]} draw={({ item }) => <ChatLine line={item} />} />); });
    expect(words(tree)).toEqual(['a:1', 'c:1']);
  });

  it('covers what renderItem works out by itself', () => {
    const draw = ({ item }: { item: Line }) => <Text>{`${item.id}:${Object.values(item.reactions ?? {}).map((who) => who.length)}`}</Text>;
    act(() => { tree = create(<List lines={[odd('a'), good('b')]} draw={draw} />); });
    expect(words(tree)).toEqual(['b:1']);
  });

  it('never drops the saved cache or restarts the app, however often it comes by', () => {
    act(() => { tree = create(<List lines={[good('a'), odd('b')]} draw={({ item }) => <ChatLine line={item} />} />); });
    for (let i = 0; i < 5; i += 1) act(() => { tree.update(<List lines={[good('a'), odd('b')]} draw={({ item }) => <ChatLine line={item} />} />); });
    expect(words(tree)).toEqual(['a:1']);
    expect(dropPersistedQueryCache).not.toHaveBeenCalled();
    expect(restartApp).not.toHaveBeenCalled();
  });
});

describe('RowWall', () => {
  it('draws the next item that gets the place of an odd one', () => {
    const draw = (line: Line) => <RowWall item={line} scope="test-place"><ChatLine line={line} /></RowWall>;
    act(() => { tree = create(draw(odd('a'))); });
    expect(tree.toJSON()).toBeNull();
    act(() => { tree.update(draw(good('b'))); });
    expect(words(tree)).toEqual(['b:1']);
  });

  it('logs one fault once', () => {
    const line = odd('a');
    const draw = (item: Line) => <RowWall item={item} scope="test-log"><ChatLine line={item} /></RowWall>;
    act(() => { tree = create(draw(line)); });
    act(() => { tree.update(draw({ ...line })); });
    act(() => { tree.update(draw({ ...line })); });
    expect(mockLog).toHaveBeenCalledTimes(1);
    expect(mockLog.mock.calls[0][2]).toMatchObject({ scope: 'test-log' });
  });
});

describe('wallRows', () => {
  it('gives the same function for the same renderItem', () => {
    const draw = ({ item }: { item: Line }) => <ChatLine line={item} />;
    expect(wallRows(draw, 'x')).toBe(wallRows(draw, 'x'));
    act(() => { tree = create(<Text>x</Text>); });
  });
});
