import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ProfilePostReview } from '../../components/Profile/ProfilePostReview';
import type { ReviewContext } from '../../libs/profilePostReview';

const context: ReviewContext = {
  viewer: 'Owner', profile: 'owner',
  posts: [
    { tokenId: 1, title: 'A', kind: 'post', authorAddress: 'owner' },
    { tokenId: 2, title: 'B', kind: 'image', isOwner: true },
    { tokenId: 3, title: 'Other', kind: 'video', authorAddress: 'other' },
  ],
};

it('opens empty, reviews in tap order and allows explicit deselection and cancel', () => {
  const ui = render(<ProfilePostReview context={context} />);
  const press = (label: string) => fireEvent.press(ui.getByText(label));
  press('Select posts');
  expect(ui.getByRole('button', { name: 'Review' })).toBeDisabled();
  expect(ui.getAllByRole('checkbox')).toHaveLength(2);
  press('B');
  press('A');
  press('Review');
  expect(ui.getAllByRole('checkbox')[0].props.accessibilityLabel).toMatch(/^B,/);
  press('B');
  expect(ui.getByText('1 selected')).toBeTruthy();
  press('Cancel');
  press('Select posts');
  expect(ui.getByText('0 selected')).toBeTruthy();
});

it('drops missing items on refresh and closes when the viewer changes', () => {
  const ui = render(<ProfilePostReview context={context} />);
  fireEvent.press(ui.getByText('Select posts'));
  fireEvent.press(ui.getByText('A'));
  fireEvent.press(ui.getByText('Review'));
  ui.rerender(<ProfilePostReview context={{ ...context, posts: context.posts.slice(1) }} />);
  ui.rerender(<ProfilePostReview context={context} />);
  expect(ui.getByText('0 selected')).toBeTruthy();
  ui.rerender(<ProfilePostReview context={{ ...context, viewer: 'other' }} />);
  expect(ui.queryByText('Select posts')).toBeNull();
});
