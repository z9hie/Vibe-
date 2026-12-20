import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('./app.js', import.meta.url), 'utf8');

for (const separator of [' ', '.', '-', '_']) {
  test(`download buttons resolve installer and portable using ${JSON.stringify(separator)} separator`, async (t) => {
    const dom = new JSDOM(html, { url: 'https://example.com/', runScripts: 'outside-only' });
    t.after(() => dom.window.close());
    const assets = [
      { name: `VibePlayer${separator}Setup${separator}0.1.2.exe`, browser_download_url: 'https://example.com/setup.exe', size: 108000000 },
      { name: `VibePlayer${separator}0.1.2.exe`, browser_download_url: 'https://example.com/portable.exe', size: 108000000 },
    ];
    dom.window.fetch = async (url) => {
      assert.equal(url, 'https://api.github.com/repos/z9hie/Vibe-/releases/latest');
      return { ok: true, json: async () => ({ tag_name: 'v0.1.2', assets }) };
    };
    dom.window.eval(script);
    await setImmediate();
    const { document } = dom.window;
    assert.equal(document.querySelector('[data-installer]').href, assets[0].browser_download_url);
    assert.equal(document.querySelector('[data-portable]').href, assets[1].browser_download_url);
    assert.equal(document.querySelector('[data-portable]').hasAttribute('aria-disabled'), false);
    assert.equal(document.querySelector('[data-version]').textContent, 'VibePlayer v0.1.2');
  });
}

test('missing release files never enable a fabricated download', async (t) => {
  const dom = new JSDOM(html, { url: 'https://example.com/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  dom.window.fetch = async () => ({ ok: true, json: async () => ({ tag_name: 'v0.1.2', assets: [] }) });
  dom.window.eval(script);
  await setImmediate();
  for (const selector of ['[data-installer]', '[data-portable]']) {
    const link = dom.window.document.querySelector(selector);
    assert.equal(link.getAttribute('aria-disabled'), 'true');
    assert.equal(link.href, 'https://github.com/z9hie/Vibe-/releases');
  }
});
