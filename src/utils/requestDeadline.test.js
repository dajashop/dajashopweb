import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { requestDeadline as checkoutDeadline } from './requestDeadline.js';

test('a checkout request expires even when its parent remains active', async () => {
  const parent = new AbortController();
  const deadline = checkoutDeadline(5, parent.signal);
  await once(deadline.signal, 'abort');
  assert.equal(parent.signal.aborted, false);
  deadline.dispose();
});

test('checkout respects an ongoing or previously cancelled action', () => {
  const parent = new AbortController();
  const pending = checkoutDeadline(100, parent.signal);
  parent.abort();
  const retry = checkoutDeadline(100, parent.signal);
  assert.equal(pending.signal.aborted, true);
  assert.equal(retry.signal.aborted, true);
  pending.dispose();
  retry.dispose();
});

test('completed requests detach from the checkout action', () => {
  const parent = new AbortController();
  const deadline = checkoutDeadline(100, parent.signal);
  deadline.dispose();
  parent.abort();
  assert.equal(deadline.signal.aborted, false);
});
