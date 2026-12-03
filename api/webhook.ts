import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleTelegramUpdate } from '../src/bot';
import { getBotConfig } from '../src/config';
import type { TelegramUpdate } from '../src/telegram';

function extractSecretHeader(req: VercelRequest): string | null {
  const header = req.headers['x-telegram-bot-api-secret-token'];
  if (typeof header === 'string') {
    return header;
  }
  if (Array.isArray(header) && header.length > 0 && typeof header[0] === 'string') {
    return header[0];
  }
  return null;
}

function isValidSecretToken(provided: string | null, expected: string): boolean {
  if (!provided) {
    return false;
  }

  const providedHash = crypto.createHash('sha256').update(provided).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

function parseTelegramUpdate(body: unknown): TelegramUpdate | null {
  let parsed: unknown = body;

  if (typeof body === 'string') {
    try {
      parsed = JSON.parse(body);
    } catch {
      return null;
    }
  } else if (Buffer.isBuffer(body)) {
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      return null;
    }
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const candidate = parsed as Partial<TelegramUpdate>;
  if (typeof candidate.update_id !== 'number' || !Number.isInteger(candidate.update_id)) {
    return null;
  }

  return candidate as TelegramUpdate;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      status: 'Telegram QR Bot Webhook endpoint is active',
    });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  let config;
  try {
    config = getBotConfig();
  } catch (error) {
    console.error(
      'Server configuration error:',
      error instanceof Error ? error.message : 'Invalid configuration'
    );
    res.status(500).json({ ok: false, error: 'Server configuration error' });
    return;
  }

  const providedSecret = extractSecretHeader(req);
  if (!isValidSecretToken(providedSecret, config.webhookSecret)) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }

  const update = parseTelegramUpdate(req.body);
  if (!update) {
    res.status(400).json({ ok: false, error: 'Invalid Telegram update payload' });
    return;
  }

  try {
    const result = await handleTelegramUpdate(update, config);
    res.status(200).json({ ok: true, duplicate: result.duplicate });
  } catch (error) {
    console.error(
      'Failed to process Telegram update:',
      error instanceof Error ? error.message : 'Unknown error'
    );
    // Return 200 to prevent Telegram from infinitely retrying a problematic update.
    res.status(200).json({ ok: true, handledWithError: true });
  }
}
