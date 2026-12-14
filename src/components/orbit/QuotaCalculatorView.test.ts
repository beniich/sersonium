import test from 'node:test';
import assert from 'node:assert/strict';

test('quota calculations compute monthly requests and token volumes correctly', () => {
  const agents = 36;
  const reqPerDay = 100;
  const tokensPerReq = 1000;
  const dailyReq = agents * reqPerDay;
  const monthlyReq = dailyReq * 30;
  const monthlyTokens = dailyReq * tokensPerReq * 30;

  assert.equal(monthlyReq, 108000);
  assert.equal(monthlyTokens, 108000000);
});
