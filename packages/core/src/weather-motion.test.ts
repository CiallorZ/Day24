import assert from 'node:assert/strict';
import { test } from 'node:test';
import { weatherParticles } from './weather-motion.js';

test('天气粒子位置稳定且均匀分布于绘制区域', () => {
  const particles = weatherParticles(24, 42);
  assert.deepEqual(particles, weatherParticles(24, 42));
  assert.notDeepEqual(particles, weatherParticles(24, 43));
  assert.equal(particles.length, 24);
  particles.forEach((p, index) => {
    assert.ok(p.x >= index / 24 && p.x < (index + 1) / 24);
    assert.ok(p.y >= 0 && p.y < 1);
    assert.ok(p.size >= 0.5 && p.size <= 1);
  });
});
