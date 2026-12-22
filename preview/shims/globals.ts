// The Node globals the server code uses, for the browser preview (esbuild "inject").
export { Buffer } from './buffer.js';
export const process = {
  env: { ECB_USD_RATE: '1.08' } as Record<string, string | undefined>, // a fixed rate: the preview asks no other site
  platform: 'browser', versions: {}, argv: [] as string[],
  cwd: () => '/',
  on: () => process,
  emit: () => false,
  exit: (code?: number) => { throw new Error(`process.exit(${code}) in the preview`); },
  loadEnvFile: () => { throw new Error('no .env in the preview'); },
};
