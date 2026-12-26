jest.mock('../libs/api.client', () => ({ apiClient: { fetch: jest.fn() } }));
jest.mock('../libs/auth.utils', () => ({ getAuthToken: async () => null }));
jest.mock('../config/env', () => ({ __esModule: true, default: { API_URL: 'https://example.test/api' } }));

import { apiClient } from '../libs/api.client';
import { booksApi, knownBook } from '../libs/books-api';
import { pollLoaded } from '../libs/poll-loaded';

const fetch = apiClient.fetch as jest.Mock;

test('a book seen on the shelves opens with its cover and name', async () => {
  fetch.mockResolvedValueOnce({ result: { classics: [{ slug: 'emma', title: 'Emma' }], continue: [{ book: { slug: 'dune', title: 'Dune' } }] } });
  await booksApi.home();
  expect(knownBook('emma')?.title).toBe('Emma');
  expect(knownBook('dune')?.title).toBe('Dune');
  expect(knownBook('never-seen')).toBeUndefined();
});

test('the page of a book replaces what the shelf knew', async () => {
  fetch.mockResolvedValueOnce({ result: { book: { slug: 'emma', title: 'Emma, revised' } } });
  await booksApi.detail('emma');
  expect(knownBook('emma')?.title).toBe('Emma, revised');
});

test('an empty answer does not break the shelves', async () => {
  fetch.mockResolvedValueOnce({ result: {} });
  await expect(booksApi.home()).resolves.toEqual({});
});

test('a list on a timer asks again only once it has something', () => {
  expect(pollLoaded(5000)({ state: { data: undefined } })).toBe(false);
  expect(pollLoaded(5000)({ state: { data: [] } })).toBe(5000);
  expect(pollLoaded(false)({ state: { data: [] } })).toBe(false);
});
