const TELEGRAM_API_BASE = 'https://api.telegram.org';
const REQUEST_TIMEOUT_MS = 8000;

export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  date: number;
  text?: string;
  caption?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface TelegramWebhookInfo {
  url: string;
  has_custom_certificate: boolean;
  pending_update_count: number;
  last_error_date?: number;
  last_error_message?: string;
  max_connections?: number;
  allowed_updates?: string[];
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
}

export class TelegramApiError extends Error {
  readonly method: string;
  readonly errorCode?: number;

  constructor(method: string, message: string, errorCode?: number) {
    super(`Telegram API error [${method}]: ${message}`);
    this.name = 'TelegramApiError';
    this.method = method;
    this.errorCode = errorCode;
  }
}

function sanitizeErrorText(text: string, token: string): string {
  if (!token) {
    return text;
  }
  return text.split(token).join('[REDACTED]');
}

async function executeTelegramRequest<T>(
  token: string,
  method: string,
  init: RequestInit
): Promise<T> {
  const endpoint = `${TELEGRAM_API_BASE}/bot${token}/${method}`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : 'Network request failed';
    throw new TelegramApiError(method, sanitizeErrorText(rawMessage, token));
  }

  let data: TelegramApiResponse<T>;
  try {
    data = (await response.json()) as TelegramApiResponse<T>;
  } catch {
    throw new TelegramApiError(
      method,
      `Invalid JSON response (HTTP ${response.status})`,
      response.status
    );
  }

  if (!response.ok || !data.ok || data.result === undefined) {
    const description = data.description
      ? sanitizeErrorText(data.description, token)
      : `HTTP ${response.status}`;
    throw new TelegramApiError(method, description, data.error_code ?? response.status);
  }

  return data.result;
}

async function callTelegramJson<T>(
  token: string,
  method: string,
  payload?: Record<string, unknown>
): Promise<T> {
  return executeTelegramRequest<T>(token, method, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
}

export interface SendMessageOptions {
  chatId: number;
  text: string;
  parseMode?: 'HTML' | 'MarkdownV2';
  replyMarkup?: InlineKeyboardMarkup;
  disableWebPagePreview?: boolean;
}

export async function sendMessage(
  token: string,
  options: SendMessageOptions
): Promise<TelegramMessage> {
  const payload: Record<string, unknown> = {
    chat_id: options.chatId,
    text: options.text,
  };

  if (options.parseMode) {
    payload.parse_mode = options.parseMode;
  }
  if (options.replyMarkup) {
    payload.reply_markup = options.replyMarkup;
  }
  if (options.disableWebPagePreview !== undefined) {
    payload.link_preview_options = {
      is_disabled: options.disableWebPagePreview,
    };
  }

  return callTelegramJson<TelegramMessage>(token, 'sendMessage', payload);
}

export interface SendPhotoOptions {
  chatId: number;
  photoBuffer: Buffer;
  filename?: string;
  caption?: string;
  parseMode?: 'HTML' | 'MarkdownV2';
  replyMarkup?: InlineKeyboardMarkup;
}

export async function sendPhoto(
  token: string,
  options: SendPhotoOptions
): Promise<TelegramMessage> {
  const formData = new FormData();
  formData.append('chat_id', String(options.chatId));

  const blob = new Blob([new Uint8Array(options.photoBuffer)], { type: 'image/png' });
  formData.append('photo', blob, options.filename ?? 'qrcode.png');

  if (options.caption) {
    formData.append('caption', options.caption);
  }
  if (options.parseMode) {
    formData.append('parse_mode', options.parseMode);
  }
  if (options.replyMarkup) {
    formData.append('reply_markup', JSON.stringify(options.replyMarkup));
  }

  return executeTelegramRequest<TelegramMessage>(token, 'sendPhoto', {
    method: 'POST',
    body: formData,
  });
}

export interface AnswerCallbackQueryOptions {
  callbackQueryId: string;
  text?: string;
  showAlert?: boolean;
}

export async function answerCallbackQuery(
  token: string,
  options: AnswerCallbackQueryOptions
): Promise<boolean> {
  const payload: Record<string, unknown> = {
    callback_query_id: options.callbackQueryId,
  };

  if (options.text) {
    payload.text = options.text;
  }
  if (options.showAlert !== undefined) {
    payload.show_alert = options.showAlert;
  }

  return callTelegramJson<boolean>(token, 'answerCallbackQuery', payload);
}

export async function sendChatAction(
  token: string,
  chatId: number,
  action: 'typing' | 'upload_photo'
): Promise<boolean> {
  return callTelegramJson<boolean>(token, 'sendChatAction', {
    chat_id: chatId,
    action,
  });
}

export async function getMe(token: string): Promise<TelegramUser> {
  return callTelegramJson<TelegramUser>(token, 'getMe');
}

export interface SetWebhookOptions {
  url: string;
  secretToken: string;
  allowedUpdates?: string[];
  dropPendingUpdates?: boolean;
}

export async function setWebhook(
  token: string,
  options: SetWebhookOptions
): Promise<boolean> {
  return callTelegramJson<boolean>(token, 'setWebhook', {
    url: options.url,
    secret_token: options.secretToken,
    allowed_updates: options.allowedUpdates ?? ['message', 'callback_query'],
    drop_pending_updates: options.dropPendingUpdates ?? false,
  });
}

export async function getWebhookInfo(token: string): Promise<TelegramWebhookInfo> {
  return callTelegramJson<TelegramWebhookInfo>(token, 'getWebhookInfo');
}

export async function deleteWebhook(
  token: string,
  dropPendingUpdates = false
): Promise<boolean> {
  return callTelegramJson<boolean>(token, 'deleteWebhook', {
    drop_pending_updates: dropPendingUpdates,
  });
}
