import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrendScoutConfigPrompt,
  DEFAULT_TREND_SCOUT_CONFIG,
  evaluateTrendSignals,
  TREND_SCOUT_RAW_SIGNALS,
} from './trendScoutEngine';

test('evaluateTrendSignals validates emerging high-velocity signals under default config', () => {
  const summary = evaluateTrendSignals(TREND_SCOUT_RAW_SIGNALS, DEFAULT_TREND_SCOUT_CONFIG);
  assert.equal(summary.totalCount, TREND_SCOUT_RAW_SIGNALS.length);
  assert.ok(summary.passedCount >= 3);
  assert.ok(summary.avgTrendScore > 75);
  assert.ok(summary.maxZScore >= DEFAULT_TREND_SCOUT_CONFIG.zScoreThreshold);

  // Every passed signal respects niche, language, volume, saturation, velocity, and z-score
  for (const sig of summary.passedSignals) {
    assert.ok(sig.growthVelocityPct >= DEFAULT_TREND_SCOUT_CONFIG.velocityThresholdPct);
    assert.ok(sig.zScore >= DEFAULT_TREND_SCOUT_CONFIG.zScoreThreshold);
    assert.ok(sig.volumeCurrent >= DEFAULT_TREND_SCOUT_CONFIG.minVideoCount);
    assert.notEqual(sig.saturation, 'high');
  }
});

test('evaluateTrendSignals responds dynamically when Velocity and Z-Score thresholds tighten', () => {
  const relaxed = evaluateTrendSignals(TREND_SCOUT_RAW_SIGNALS, {
    ...DEFAULT_TREND_SCOUT_CONFIG,
    velocityThresholdPct: 100,
    zScoreThreshold: 1.5,
  });
  const strict = evaluateTrendSignals(TREND_SCOUT_RAW_SIGNALS, {
    ...DEFAULT_TREND_SCOUT_CONFIG,
    velocityThresholdPct: 350,
    zScoreThreshold: 4.0,
  });

  assert.ok(relaxed.passedCount > strict.passedCount);
  assert.equal(strict.passedCount, 0);
  assert.ok(strict.rejectedThresholdCount >= 1);
});

test('evaluateTrendSignals filters accurately by niche and language', () => {
  const onlySaas = evaluateTrendSignals(TREND_SCOUT_RAW_SIGNALS, {
    ...DEFAULT_TREND_SCOUT_CONFIG,
    velocityThresholdPct: 100,
    zScoreThreshold: 1.5,
    niches: ['saas'],
    languages: ['en'],
  });
  assert.ok(onlySaas.passedCount >= 1);
  assert.ok(onlySaas.passedSignals.every((s) => s.niche === 'saas' && s.language === 'en'));

  const spanishNoCode = evaluateTrendSignals(TREND_SCOUT_RAW_SIGNALS, {
    ...DEFAULT_TREND_SCOUT_CONFIG,
    velocityThresholdPct: 150,
    zScoreThreshold: 2.0,
    niches: ['no-code tools'],
    languages: ['es'],
  });
  assert.equal(spanishNoCode.passedCount, 1);
  assert.equal(spanishNoCode.passedSignals[0].id, 'sig-09');
});

test('buildTrendScoutConfigPrompt serializes active thresholds and validated signals', () => {
  const summary = evaluateTrendSignals(TREND_SCOUT_RAW_SIGNALS, DEFAULT_TREND_SCOUT_CONFIG);
  const prompt = buildTrendScoutConfigPrompt(DEFAULT_TREND_SCOUT_CONFIG, summary);
  assert.ok(prompt.includes('"velocity_threshold_pct":180'));
  assert.ok(prompt.includes('"z_score_threshold":2.5'));
  assert.ok(prompt.includes('validated_signals_preview'));
});
