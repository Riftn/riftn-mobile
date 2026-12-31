/**
 * Book genres, in the same order and with the same stable ids as the server
 * (backend src/books/book-genres.ts) and web. Ids never change; labels are
 * translated as books.genre_<id>.
 */
export const FICTION_GENRES = [
  'fantasy', 'romance', 'scifi', 'mystery', 'thriller', 'horror', 'literary', 'poetry', 'kids',
  'adventure', 'action', 'historical', 'crime', 'paranormal', 'dystopian', 'contemporary', 'comedy', 'drama',
  'youngadult', 'lgbtq', 'shortstories', 'graphicnovel', 'fanfiction', 'litrpg', 'cultivation', 'western', 'war',
] as const;

export const NONFICTION_GENRES = [
  'nonfiction', 'biography', 'memoir', 'selfhelp', 'business', 'history', 'science', 'tech', 'philosophy',
  'religion', 'health', 'travel', 'food', 'art', 'education', 'politics', 'truecrime',
] as const;

export const MAX_BOOK_GENRES = 3;
