import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DATABASE, fill, STAND_INS } from '../../deploy/oracle/fill-build.mjs';

const env = {
  NEXT_PUBLIC_SUPABASE_URL: DATABASE,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'public.key-of_this.server',
  NEXT_PUBLIC_APP_URL: 'https://example.com',
};

function build(work) {
  const folder = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    mkdirSync(join(folder, 'server'));
    mkdirSync(join(folder, 'static'));
    const put = (name, text) => writeFileSync(join(folder, name), text);
    put('BUILD_ID', 'abc');
    put('prerender-manifest.json', JSON.stringify({ preview: { previewModeId: 'a'.repeat(32), previewModeSigningKey: 'b'.repeat(64) } }));
    put('server/preview-props.json', JSON.stringify({ previewModeId: 'a'.repeat(32), previewModeSigningKey: 'b'.repeat(64) }));
    put('server/server-reference-manifest.json', JSON.stringify({ encryptionKey: 'c2VjcmV0LWtleS1mb3ItdGVzdHM=' }));
    put('static/app.js', `make("${DATABASE}","${STAND_INS.NEXT_PUBLIC_SUPABASE_ANON_KEY}");go("${STAND_INS.NEXT_PUBLIC_APP_URL}")`);
    return work(folder, (name) => readFileSync(join(folder, name), 'utf8'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('a downloaded build gets the settings and fresh secrets of the server', () => {
  build((folder, read) => {
    fill(folder, env);
    assert.equal(read('static/app.js'), `make("${DATABASE}","${env.NEXT_PUBLIC_SUPABASE_ANON_KEY}");go("https://example.com")`);
    const { preview } = JSON.parse(read('prerender-manifest.json'));
    assert.match(preview.previewModeId, /^[0-9a-f]{32}$/);
    assert.match(preview.previewModeSigningKey, /^[0-9a-f]{64}$/);
    assert.notEqual(preview.previewModeId, 'a'.repeat(32));
    assert.deepEqual(JSON.parse(read('server/preview-props.json')), preview);
    assert.doesNotMatch(read('server/server-reference-manifest.json'), /c2VjcmV0/);
  });
});

test('a build that does not fit this server is refused', () => {
  build((folder) => {
    assert.throws(() => fill(folder, { ...env, NEXT_PUBLIC_SUPABASE_URL: 'https://other.supabase.co' }), /another database/);
    assert.throws(() => fill(folder, { ...env, NEXT_PUBLIC_APP_URL: '' }), /NEXT_PUBLIC_APP_URL/);
    assert.throws(() => fill(folder, { ...env, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x");alert("1' }), /unexpected characters/);
  });
});

test('the live folder is only touched once the new version is complete', () => {
  const script = readFileSync('deploy/oracle/deploy.sh', 'utf8');
  const main = script.slice(script.indexOf('\nmain() {'));
  assert.doesNotMatch(main, /npm run build/);
  assert.ok(main.indexOf('download_build "$target" || build_here') < main.indexOf('mv .next "$STAGE/old-next"'));
  assert.ok(main.indexOf('git merge -q --ff-only') > main.indexOf('next/BUILD_ID'));
  // No secret may ever be used by the build on GitHub: its result is public.
  assert.doesNotMatch(readFileSync('.github/workflows/build-site.yml', 'utf8'), /secrets\./);
});
