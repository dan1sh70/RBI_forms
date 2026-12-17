import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paging, pageMeta, MAX_PAGE_SIZE } from '../src/utils/paging.js';

test('paging reads page and limit and keeps them in range', () => {
  assert.deepEqual(paging({ page: '3', limit: '10' }), { page: 3, limit: 10, skip: 20 });
  assert.deepEqual(paging({}, 50), { page: 1, limit: 50, skip: 0 });
  assert.equal(paging({ limit: '100000' }).limit, MAX_PAGE_SIZE);
  assert.equal(paging({ limit: '-4' }).limit, 1);
  assert.equal(paging({ page: '0' }).page, 1);
  assert.equal(paging({ page: 'abc', limit: 'x' }, 20).limit, 20);
});

test('pageMeta counts pages, with at least one', () => {
  assert.deepEqual(pageMeta(134, { page: 2, limit: 50 }), { total: 134, page: 2, limit: 50, pages: 3 });
  assert.equal(pageMeta(0, { page: 1, limit: 10 }).pages, 1);
});
