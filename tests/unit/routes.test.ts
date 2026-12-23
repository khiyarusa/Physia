import { describe, expect, it } from 'vitest';
import { navigateToRoute, parseRoute, routeToHash } from '../../src/app/routes';

describe('hash routes (Tauri file protocol friendly)', () => {
  it.each([
    ['', 'home'],
    ['#', 'home'],
    ['#/', 'home'],
    ['#/play', 'play'],
    ['#/learn', 'learn'],
    ['#/build', 'build'],
    ['#/PLAY', 'play'],
    ['#/unknown', 'home'],
    ['#/play?x=1', 'play'],
  ] as const)('parses %s as %s', (hash, expected) => {
    expect(parseRoute(hash)).toBe(expected);
  });

  it('builds hashes from routes', () => {
    expect(routeToHash('home')).toBe('#/');
    expect(routeToHash('play')).toBe('#/play');
    expect(routeToHash('build')).toBe('#/build');
  });

  it('navigates by updating the hash', () => {
    navigateToRoute('learn');
    expect(window.location.hash).toBe('#/learn');
  });
});
