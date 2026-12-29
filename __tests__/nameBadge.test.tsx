import React from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NameBadge } from '../components/NameBadge';
import { badgeArt } from '../lib/badges';
import { type } from '../config/theme';

const { create, act } = require('react-test-renderer');
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('../lib/premium', () => ({ useIsPremium: (address?: string) => address === '0xpaid' }));

const TIERS = ['Crab', 'Ghost Lobster', 'Piranha', 'Giant Tortoise', 'King Cobra', 'Octopus', 'Crocodile', 'Dolphin', 'Tiger Shark', 'Great White Shark', 'Killer Whale', 'Blue Whale', 'Megalodon'];

function draw(props: object) {
  let tree: any;
  act(() => { tree = create(<NameBadge variant="body" {...props} />); });
  return tree;
}

it('gives every tier and the tick one height, with its feet on the line of the name', () => {
  const { fontSize } = type.body;
  for (const props of [...TIERS.map((tier) => ({ tier })), { address: '0xpaid', tier: 'Crab' }]) {
    const { height, transform } = draw(props).toJSON().props.style;
    expect(height).toBeCloseTo(fontSize * 0.72 * 1.27);
    expect(transform[0].translateY + height / 2).toBeCloseTo(fontSize * 0.383);
  }
});

it('shows the tick or the animal, never both, and nothing for everyone else', () => {
  const pictures = (props: object) => draw(props).root.findAllByType('Image').map((node: any) => node.props.source);
  expect(pictures({ address: '0xpaid', tier: 'Crab' })).toHaveLength(1);
  expect(pictures({ address: '0xother', tier: 'Crab' })).toEqual([badgeArt('Crab')]);
  expect(pictures({ address: '0xother', tier: null })).toEqual([]);
});

it('is the only thing that draws a badge', () => {
  const root = join(__dirname, '..');
  const own = ['components', 'screens'].flatMap((folder) => readdirSync(join(root, folder)).map((name) => join(folder, name)))
    .filter((name) => name.endsWith('.tsx') && !name.endsWith('NameBadge.tsx'))
    .filter((name) => /badgeArt|assets\/badges/.test(readFileSync(join(root, name), 'utf8')));
  expect(own).toEqual([]);
});
