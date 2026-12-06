import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const root = fileURLToPath(new URL('.', import.meta.url));
const [outputLocation, propsFile, publicDir, cacheDir] = process.argv.slice(2);
const hash = createHash('sha256');

function hashFiles(paths) {
  for (const path of paths) {
    hash.update(path).update('\0').update(readFileSync(join(root, path))).update('\0');
  }
}

function sourceFiles(dir) {
  return readdirSync(join(root, dir), { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? sourceFiles(path) : [path];
    });
}

async function getBundle() {
  hashFiles(['package.json', 'package-lock.json', 'tsconfig.json', 'render.mjs', ...sourceFiles('src')]);
  hash.update(publicDir);
  const bundleDir = join(cacheDir, hash.digest('hex'));
  if (existsSync(join(bundleDir, 'index.html'))) {
    console.log('Remotion: reusing cached bundle');
    return bundleDir;
  }
  console.log('Remotion: building bundle');
  mkdirSync(cacheDir, { recursive: true });
  const tempDir = mkdtempSync(join(cacheDir, 'bundle-'));
  try {
    await bundle({
      entryPoint: join(root, 'src', 'export.ts'),
      outDir: tempDir,
      publicDir: join(tempDir, 'empty-public'),
    });
    symlinkSync(publicDir, join(tempDir, 'public'), 'junction');
    try {
      renameSync(tempDir, bundleDir);
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code) || !existsSync(join(bundleDir, 'index.html'))) {
        throw error;
      }
    }
    return bundleDir;
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

const VALID_X264_PRESETS = new Set([
  'ultrafast',
  'superfast',
  'veryfast',
  'faster',
  'fast',
  'medium',
  'slow',
  'slower',
  'veryslow',
]);

function parseRenderEnv() {
  const rawConcurrency = process.env.REMOTION_CONCURRENCY?.trim();
  const parsedConcurrency = rawConcurrency ? Number.parseInt(rawConcurrency, 10) : NaN;
  const concurrency =
    Number.isFinite(parsedConcurrency) && parsedConcurrency > 0 ? parsedConcurrency : undefined;

  const rawJpegQuality = process.env.REMOTION_JPEG_QUALITY?.trim();
  const parsedJpegQuality = rawJpegQuality ? Number.parseInt(rawJpegQuality, 10) : NaN;
  const jpegQuality = Number.isFinite(parsedJpegQuality)
    ? Math.max(1, Math.min(100, parsedJpegQuality))
    : 80;

  const rawPreset = process.env.REMOTION_X264_PRESET?.trim().toLowerCase();
  const x264Preset = rawPreset && VALID_X264_PRESETS.has(rawPreset) ? rawPreset : 'medium';

  return { concurrency, jpegQuality, x264Preset };
}

try {
  const inputProps = JSON.parse(readFileSync(propsFile, 'utf8'));
  const serveUrl = await getBundle();
  const chromiumOptions = { gl: 'angle' };
  const composition = await selectComposition({ serveUrl, id: 'MusicRecVideo', inputProps, chromiumOptions });
  const { concurrency, jpegQuality, x264Preset } = parseRenderEnv();
  let emittedPercent = -1;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: 'h264',
    imageFormat: 'jpeg',
    jpegQuality,
    x264Preset,
    ...(concurrency ? { concurrency } : {}),
    chromiumOptions,
    outputLocation,
    overwrite: true,
    onProgress({ progress, renderedFrames }) {
      const percent = Math.min(99, Math.floor(progress * 100));
      if (percent <= emittedPercent) return;
      emittedPercent = percent;
      console.log('MRV_PROGRESS ' + JSON.stringify({ percent, renderedFrames, totalFrames: composition.durationInFrames }));
    },
  });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
