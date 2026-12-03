export interface BotConfig {
  botToken: string;
  webhookSecret: string;
  adminId: number | null;
  appUrl: string | null;
  adminPassword: string;
}

export interface WebhookSetupConfig {
  botToken: string;
  webhookSecret: string;
  appUrl: string;
}

export interface EnvDiagnostics {
  hasBotToken: boolean;
  hasWebhookSecret: boolean;
  hasValidWebhookSecret: boolean;
  hasAdminId: boolean;
  hasAppUrl: boolean;
  hasCustomAdminPassword: boolean;
  adminId: number | null;
  appUrl: string | null;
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

export function normalizeHttpsUrl(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL: must be a valid https:// URL');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Invalid URL: Telegram webhooks require HTTPS');
  }

  return parsedUrl.origin + parsedUrl.pathname.replace(/\/+$/, '');
}

export function isValidTelegramSecretToken(secret: string): boolean {
  return TELEGRAM_SECRET_TOKEN_REGEX.test(secret);
}

export function getBotConfig(): BotConfig {
  const botToken = readRequiredEnv('BOT_TOKEN');
  const webhookSecret = readRequiredEnv('WEBHOOK_SECRET');
  const adminId = parseAdminId(process.env.ADMIN_ID);
  const appUrl = normalizeHttpsUrl(process.env.APP_URL);
  const customAdminPassword = process.env.ADMIN_PASSWORD?.trim();

  return {
    botToken,
    webhookSecret,
    adminId,
    appUrl,
    adminPassword: customAdminPassword || webhookSecret,
  };
}

export function getWebhookSetupConfig(): WebhookSetupConfig {
  const botToken = readRequiredEnv('BOT_TOKEN');
  const webhookSecret = readRequiredEnv('WEBHOOK_SECRET');

  if (!isValidTelegramSecretToken(webhookSecret)) {
    throw new Error(
      'Invalid WEBHOOK_SECRET: Telegram allows only 1-256 characters matching [A-Za-z0-9_-]'
    );
  }

  const rawAppUrl = readRequiredEnv('APP_URL');
  const appUrl = normalizeHttpsUrl(rawAppUrl);
  if (!appUrl) {
    throw new Error('Missing required environment variable: APP_URL');
  }

  return {
    botToken,
    webhookSecret,
    appUrl,
  };
}

export function getEnvDiagnostics(): EnvDiagnostics {
  const botToken = process.env.BOT_TOKEN?.trim() ?? '';
  const webhookSecret = process.env.WEBHOOK_SECRET?.trim() ?? '';
  const customAdminPassword = process.env.ADMIN_PASSWORD?.trim() ?? '';

  let adminId: number | null = null;
  let hasAdminId = false;
  try {
    adminId = parseAdminId(process.env.ADMIN_ID);
    hasAdminId = adminId !== null;
  } catch {
    hasAdminId = false;
  }

  let appUrl: string | null = null;
  let hasAppUrl = false;
  try {
    appUrl = normalizeHttpsUrl(process.env.APP_URL);
    hasAppUrl = appUrl !== null && !appUrl.includes('your-project-name.vercel.app');
  } catch {
    hasAppUrl = false;
  }

  return {
    hasBotToken: botToken.length > 0,
    hasWebhookSecret: webhookSecret.length > 0,
    hasValidWebhookSecret: isValidTelegramSecretToken(webhookSecret),
    hasAdminId,
    hasAppUrl,
    hasCustomAdminPassword: customAdminPassword.length > 0,
    adminId,
    appUrl,
  };
}
