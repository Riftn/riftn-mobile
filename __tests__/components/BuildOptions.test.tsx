import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { OptionsPanel, OptionsTab } from '../../components/FeatureRequests/BuildOptions';

it('opens Options, marks only the poster, focuses the prompt and pages on demand', () => {
  const openPrompt = jest.fn();
  const loadMore = jest.fn();
  const select = jest.fn();
  const request = { id: 'r', title: 'Search', status: 'open', author_wallet_address: 'owner', is_private: false };
  const page = { viewer: 'owner', scope: 'all', cursor: null, nextCursor: 'next',
    items: [{ requestId: 'r', promptId: 'p' }] };
  const source = { viewer: 'owner', scope: 'all', pages: [page], visible: new Map([['r', request]]) };
  const props = { source, openPrompt, loadMore };
  const tab = render(<OptionsTab selected={false} onSelect={select} />);
  fireEvent.press(tab.getByText('Options'));
  expect(select).toHaveBeenCalledTimes(1);
  tab.unmount();
  const ui = render(<OptionsPanel {...props} />);
  expect(ui.getByText('Waiting for your answer')).toBeTruthy();
  fireEvent.press(ui.getByText('Search'));
  expect(openPrompt).toHaveBeenCalledWith('r', 'p');
  fireEvent.press(ui.getByText('Load more'));
  expect(loadMore).toHaveBeenCalledWith('next');
  ui.rerender(<OptionsPanel {...props} loading />);
  expect(ui.queryByText('Load more')).toBeNull();
  ui.rerender(<OptionsPanel {...props} source={{ ...source, viewer: 'other' }} />);
  expect(ui.queryByText('Search')).toBeNull();
  ui.rerender(<OptionsPanel {...props} source={{ ...source, viewer: 'other', pages: [{ ...page, viewer: 'other' }] }} />);
  expect(ui.getByText('Search')).toBeTruthy();
  expect(ui.queryByText('Waiting for your answer')).toBeNull();
  ui.unmount();
});
