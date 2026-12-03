export interface BotConfig {
  botToken: string;
  webhookSecret: string;
  adminId: number | null;
  appUrl: string | null;
}

export interface WebhookSetupConfig {
  botToken: string;
  webhookSecret: string;
  appUrl: string;
}

const TELEGRAM_SECRET_TOKEN_REGEX = /^[A-Za-z0-9_-]{1,256}$/;

function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parseAdminId(rawValue: string | undefined): number | null {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return null;
  }

  if (!/^\d+$/.test(trimmed)) {
    throw new Error('Invalid ADMIN_ID environment variable: must be a numeric Telegram user ID');
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error('Invalid ADMIN_ID environment variable: out of safe integer range');
  }

  return parsed;
}

function normalizeAppUrl(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new Error('Invalid APP_URL environment variable: must be a valid URL');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Invalid APP_URL environment variable: Telegram webhooks require HTTPS');
  }

  return parsedUrl.origin + parsedUrl.pathname.replace(/\/+$/, '');
}

export function getBotConfig(): BotConfig {
  const botToken = readRequiredEnv('BOT_TOKEN');
  const webhookSecret = readRequiredEnv('WEBHOOK_SECRET');
  const adminId = parseAdminId(process.env.ADMIN_ID);
  const appUrl = normalizeAppUrl(process.env.APP_URL);

  return {
    botToken,
    webhookSecret,
    adminId,
    appUrl,
  };
}

export function getWebhookSetupConfig(): WebhookSetupConfig {
  const botToken = readRequiredEnv('BOT_TOKEN');
  const webhookSecret = readRequiredEnv('WEBHOOK_SECRET');

  if (!TELEGRAM_SECRET_TOKEN_REGEX.test(webhookSecret)) {
    throw new Error(
      'Invalid WEBHOOK_SECRET: Telegram allows only 1-256 characters matching [A-Za-z0-9_-]'
    );
  }

  const rawAppUrl = readRequiredEnv('APP_URL');
  const appUrl = normalizeAppUrl(rawAppUrl);
  if (!appUrl) {
    throw new Error('Missing required environment variable: APP_URL');
  }

  return {
    botToken,
    webhookSecret,
    appUrl,
  };
}
