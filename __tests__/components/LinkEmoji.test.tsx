import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { renderLinkEmojis, LINK_EMOJI } from '../../components/common/LinkEmoji';
import { openInApp } from '../../libs/links.utils';

jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({ Text: 'Text', StyleSheet: { flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s) : s) } }));
jest.mock('../../libs/links.utils', () => ({ openInApp: jest.fn() }));
// The link icon reads as 🔗 here so the text checks stay simple.
jest.mock('../../components/ui/cut-icons', () => ({ Link: () => require('react').createElement('Text', null, '🔗') }));
jest.mock('../../context/ThemeContext', () => ({ useOptionalIsLight: () => false }));

describe('renderLinkEmojis', () => {
  beforeEach(() => jest.clearAllMocks());

  it('swaps a link for the tappable link icon and keeps the words around it', () => {
    const { getByText, getByLabelText, queryByText } = render(<Text>{renderLinkEmojis('look https://github.com/riftn now')}</Text>);
    expect(getByLabelText('https://github.com/riftn')).toBeTruthy();
    expect(queryByText(/github\.com/)).toBeNull();
    expect(getByText(/look/)).toBeTruthy();
    fireEvent.press(getByLabelText('https://github.com/riftn'));
    expect(openInApp).toHaveBeenCalledWith('https://github.com/riftn');
  });

  it('shows a <link> as its short address instead of the 🔗', () => {
    const { getByText, queryByText } = render(<Text>{renderLinkEmojis('go to <https://www.riftn.com/app/features>')}</Text>);
    expect(getByText('riftn.com/app/features')).toBeTruthy();
    expect(queryByText(LINK_EMOJI)).toBeNull();
  });

  it('leaves text with no link as plain strings', () => {
    expect(renderLinkEmojis('just words')).toEqual(['just words']);
  });
});

describe('renderLinkEmojis with .eth names', () => {
  it('shows a .eth name as the name, not a link icon, and opens its card', () => {
    const events = require('../../libs/ens-card-events');
    const opened: string[] = [];
    const off = events.onEnsCardOpen((name: string) => opened.push(name));
    const { getByLabelText, queryByText } = render(<Text>{renderLinkEmojis('ask nick.eth.')}</Text>);
    expect(queryByText(LINK_EMOJI)).toBeNull();
    fireEvent.press(getByLabelText('nick.eth'));
    expect(opened).toEqual(['nick.eth']);
    expect(openInApp).not.toHaveBeenCalled();
    off();
  });
});
