import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getOpenCliConfigDir } from './config-paths.js';

// Public identity derived from extension/manifest.json's SPKI, never a user credential.
export const DASHENG_EXTENSION_ID = 'bnplbcpjdgiplbkbabkgkneffajdgmfa';
export const DASHENG_COMMAND_PATH = '/dasheng/command';
export const DASHENG_CONTEXT = /^[23456789abcdefghjkmnpqrstuvwxyz]{8}$/;

export function buildSource(): string | undefined {
  try {
    return readFileSync(new URL('../../SOURCE', import.meta.url), 'utf8').trim();
  } catch {
    // Development checkouts have no installed revision marker.
    return undefined;
  }
}

export function pairedContext(): string | undefined {
  try {
    const id = readFileSync(join(getOpenCliConfigDir(), 'dasheng.profile'), 'utf8').trim();
    return DASHENG_CONTEXT.test(id) ? id : undefined;
  } catch {
    // An unpaired, unreadable or damaged installation must never select a fallback.
    return undefined;
  }
}
