import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  BotConfig,
  getBotConfig,
  getEnvDiagnostics,
  isValidTelegramSecretToken,
  normalizeHttpsUrl,
} from '../src/config';
import { generateQrPngBuffer, QrValidationError } from '../src/qr';
import { getSessionStats } from '../src/stats';
import {
  deleteWebhook,
  getMe,
  getWebhookInfo,
  sendMessage,
  setWebhook,
} from '../src/telegram';

const SESSION_COOKIE_NAME = 'qr_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface AdminSessionPayload {
  exp: number;
}

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function getSigningKey(config: BotConfig): Buffer {
  return crypto
    .createHash('sha256')
    .update(`qr-admin-session:${config.adminPassword}:${config.botToken}`)
    .digest();
}

function signSessionToken(config: BotConfig): string {
  const payload: AdminSessionPayload = {
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningKey(config))
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${signature}`;
}

function verifySessionToken(token: string | undefined, config: BotConfig): boolean {
  if (!token) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return false;
  }

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey(config))
    .update(payloadB64)
    .digest('base64url');

  if (!timingSafeMatch(providedSig, expectedSig)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<AdminSessionPayload>;
    return typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }

  return cookies;
}

function isHttpsRequest(req: VercelRequest): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0]?.trim().toLowerCase() === 'https';
  }
  return false;
}

function detectRequestOrigin(req: VercelRequest): string | null {
  const hostHeader = req.headers['x-forwarded-host'] ?? req.headers.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  if (!host) {
    return null;
  }

  const proto = isHttpsRequest(req) ? 'https' : 'http';
  return `${proto}://${host}`;
}

function setSessionCookie(res: VercelResponse, token: string, secure: boolean): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: VercelResponse, secure: boolean): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (secure) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function parseJsonBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body) as unknown;
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }

  return {};
}

async function handleGetDashboard(
  req: VercelRequest,
  res: VercelResponse,
  config: BotConfig | null
): Promise<void> {
  const env = getEnvDiagnostics();
  const detectedOrigin = detectRequestOrigin(req);

  if (!config) {
    res.status(200).json({
      ok: true,
      authenticated: false,
      setupRequired: true,
      env,
      detectedOrigin,
    });
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  const authenticated = verifySessionToken(cookies[SESSION_COOKIE_NAME], config);

  if (!authenticated) {
    res.status(200).json({
      ok: true,
      authenticated: false,
      setupRequired: false,
      detectedOrigin,
    });
    return;
  }

  const [meResult, webhookResult] = await Promise.allSettled([
    getMe(config.botToken),
    getWebhookInfo(config.botToken),
  ]);

  res.status(200).json({
    ok: true,
    authenticated: true,
    setupRequired: false,
    env,
    detectedOrigin,
    bot:
      meResult.status === 'fulfilled'
        ? { ok: true, data: meResult.value }
        : { ok: false, error: meResult.reason instanceof Error ? meResult.reason.message : 'Error' },
    webhook:
      webhookResult.status === 'fulfilled'
        ? { ok: true, data: webhookResult.value }
        : {
            ok: false,
            error: webhookResult.reason instanceof Error ? webhookResult.reason.message : 'Error',
          },
    stats: getSessionStats(),
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  let config: BotConfig | null = null;
  try {
    config = getBotConfig();
  } catch {
    config = null;
  }

  if (req.method === 'GET') {
    await handleGetDashboard(req, res, config);
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  const body = parseJsonBody(req.body);
  const action = typeof body.action === 'string' ? body.action : '';
  const secureCookie = isHttpsRequest(req);

  if (action === 'logout') {
    clearSessionCookie(res, secureCookie);
    res.status(200).json({ ok: true });
    return;
  }

  if (!config) {
    res.status(503).json({
      ok: false,
      error:
        'Vercel Environment Variables (BOT_TOKEN va WEBHOOK_SECRET) hali to‘liq sozlanmagan.',
    });
    return;
  }

  if (action === 'login') {
    const secret = typeof body.secret === 'string' ? body.secret.trim() : '';
    if (!secret || !timingSafeMatch(secret, config.adminPassword)) {
      res.status(401).json({ ok: false, error: 'Noto‘g‘ri maxfiy kalit kiritildi.' });
      return;
    }

    const token = signSessionToken(config);
    setSessionCookie(res, token, secureCookie);
    res.status(200).json({ ok: true });
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  if (!verifySessionToken(cookies[SESSION_COOKIE_NAME], config)) {
    res.status(401).json({ ok: false, error: 'Sessiya tugagan yoki ruxsat yo‘q.' });
    return;
  }

  try {
    switch (action) {
      case 'set_webhook': {
        if (!isValidTelegramSecretToken(config.webhookSecret)) {
          res.status(400).json({
            ok: false,
            error:
              'WEBHOOK_SECRET faqat A-Z, a-z, 0-9, _ va - belgilaridan iborat bo‘lishi kerak (1–256 belgi).',
          });
          return;
        }

        const customOrigin = typeof body.appUrl === 'string' ? body.appUrl.trim() : '';
        const detectedOrigin = detectRequestOrigin(req);
        const validConfigUrl =
          config.appUrl && !config.appUrl.includes('your-project-name.vercel.app')
            ? config.appUrl
            : null;
        const validDetectedUrl =
          detectedOrigin && detectedOrigin.startsWith('https://') ? detectedOrigin : null;
        const baseUrl = normalizeHttpsUrl(
          customOrigin || validDetectedUrl || validConfigUrl || undefined
        );

        if (!baseUrl) {
          res.status(400).json({
            ok: false,
            error: 'HTTPS formatidagi Vercel manzili aniqlanmadi. URL kiriting.',
          });
          return;
        }

        const webhookUrl = baseUrl.endsWith('/api/webhook') ? baseUrl : `${baseUrl}/api/webhook`;
        const dropPendingUpdates = Boolean(body.dropPendingUpdates);

        await setWebhook(config.botToken, {
          url: webhookUrl,
          secretToken: config.webhookSecret,
          allowedUpdates: ['message', 'callback_query'],
          dropPendingUpdates,
        });

        const info = await getWebhookInfo(config.botToken);
        res.status(200).json({ ok: true, webhook: info });
        return;
      }

      case 'delete_webhook': {
        await deleteWebhook(config.botToken, Boolean(body.dropPendingUpdates));
        const info = await getWebhookInfo(config.botToken);
        res.status(200).json({ ok: true, webhook: info });
        return;
      }

      case 'send_test_message': {
        if (!config.adminId) {
          res.status(400).json({
            ok: false,
            error: 'ADMIN_ID environment o‘zgaruvchisi sozlanmagan.',
          });
          return;
        }

        await sendMessage(config.botToken, {
          chatId: config.adminId,
          text: [
            '✅ <b>Admin Veb Panelidan test xabari!</b>',
            '',
            'Botning Telegram API bilan chiqish aloqasi muammosiz ishlayapti.',
            `🕒 Vaqt: <code>${new Date().toISOString()}</code>`,
          ].join('\n'),
          parseMode: 'HTML',
        });

        res.status(200).json({ ok: true });
        return;
      }

      case 'generate_qr': {
        const text = typeof body.text === 'string' ? body.text : '';
        const buffer = await generateQrPngBuffer(text);
        res.status(200).json({
          ok: true,
          imageBase64: buffer.toString('base64'),
          byteLength: buffer.length,
        });
        return;
      }

      default:
        res.status(400).json({ ok: false, error: 'Noma’lum amal.' });
    }
  } catch (error) {
    if (error instanceof QrValidationError) {
      res.status(400).json({ ok: false, error: error.message });
      return;
    }

    const message = error instanceof Error ? error.message : 'Server xatoligi';
    res.status(500).json({ ok: false, error: message });
  }
}
