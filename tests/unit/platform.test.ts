import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_STORAGE_KEY } from '../../src/config/app';
import { effectiveDuration, prefersReducedMotion } from '../../src/design/motion';
import { resolveTheme } from '../../src/design/themes';
import { probeCapabilities, toTierProbe } from '../../src/platform/capabilities';
import { isAllowedExternalUrl, openAllowedExternal } from '../../src/platform/external';
import { createWebPlatform } from '../../src/platform/web';

beforeEach(() => {
  window.localStorage.clear();
});

describe('external link allowlist', () => {
  it.each([
    'https://t.me/mozrd',
    'https://rubika.ir/angosht0',
    'https://github.com/khiyarusa/Physia/releases/latest',
  ])('allows %s', (url) => {
    expect(isAllowedExternalUrl(url)).toBe(true);
  });

  it.each([
    'http://t.me/mozrd',
    'https://evil.example/t.me',
    'https://t.me.evil.example/',
    'https://www.t.me/mozrd',
    'javascript:alert(1)',
    'not a url',
  ])('rejects %s', (url) => {
    expect(isAllowedExternalUrl(url)).toBe(false);
  });

  it('never calls the opener for a disallowed URL', async () => {
    const opener = vi.fn(async () => undefined);
    await expect(openAllowedExternal('https://example.com', opener)).rejects.toThrow();
    expect(opener).not.toHaveBeenCalled();
  });

  it('calls the opener with the normalized allowed URL', async () => {
    const opener = vi.fn(async () => undefined);
    await openAllowedExternal('https://t.me/mozrd', opener);
    expect(opener).toHaveBeenCalledWith('https://t.me/mozrd');
  });
});

describe('web platform adapter', () => {
  it('reads and writes settings under the versioned localStorage key', async () => {
    const platform = createWebPlatform();
    expect(platform.kind).toBe('web');
    expect(await platform.readSettings()).toBeNull();
    await platform.writeSettings('{"schema":1}');
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBe('{"schema":1}');
    expect(await platform.readSettings()).toBe('{"schema":1}');
  });

  it('returns the app version', async () => {
    const platform = createWebPlatform();
    expect(await platform.appVersion()).toBe('2.0.0');
  });

  it('opens allowed links in a new browser tab', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const platform = createWebPlatform();
    await platform.openExternal('https://rubika.ir/angosht0');
    expect(openSpy).toHaveBeenCalledWith(
      'https://rubika.ir/angosht0',
      '_blank',
      'noopener,noreferrer',
    );
  });
});

describe('capability probe', () => {
  it('creates a throwaway WebGL2 context, reads limits, and loses the context', () => {
    const loseContext = vi.fn();
    const getExtension = vi.fn((name: string) => {
      if (name === 'WEBGL_debug_renderer_info') {
        return { UNMASKED_RENDERER_WEBGL: 0x9246 };
      }
      if (name === 'WEBGL_lose_context') {
        return { loseContext };
      }
      return null;
    });
    const fakeGl = {
      MAX_TEXTURE_SIZE: 0x0d33,
      getParameter: vi.fn((param: number) => (param === 0x0d33 ? 16384 : 'Fake GPU Renderer')),
      getExtension,
    };
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(fakeGl as unknown as RenderingContext);

    const capabilities = probeCapabilities();
    expect(capabilities.webgl2).toBe(true);
    expect(capabilities.maxTextureSize).toBe(16384);
    expect(capabilities.rendererString).toBe('Fake GPU Renderer');
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect(toTierProbe(capabilities).rendererString).toBe('Fake GPU Renderer');
    getContext.mockRestore();
  });

  it('reports WebGL2 unavailable when the context is null', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const capabilities = probeCapabilities();
    expect(capabilities.webgl2).toBe(false);
    expect(capabilities.maxTextureSize).toBe(0);
    expect(capabilities.rendererString).toBeNull();
    getContext.mockRestore();
  });

  it('returns the deterministic fixture when screenshot mode is requested', () => {
    window.history.replaceState({}, '', '/?screenshot=1');
    try {
      const capabilities = probeCapabilities();
      expect(capabilities.webgl2).toBe(true);
      expect(capabilities.maxTextureSize).toBe(16_384);
      expect(capabilities.hardwareConcurrency).toBe(8);
      expect(capabilities.rendererString).toBeNull();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });
});

describe('themes and motion helpers', () => {
  it('resolves system theme against the dark preference', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('maps non-essential motion to 120 ms when reduced motion is on', () => {
    expect(effectiveDuration(600, false)).toBe(600);
    expect(effectiveDuration(600, true)).toBe(120);
    expect(effectiveDuration(120, true)).toBe(120);
  });

  it('reads prefers-reduced-motion safely', () => {
    expect(prefersReducedMotion()).toBe(false);
  });
});
