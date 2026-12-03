import { BotConfig } from './config';
import { generateQrPngBuffer, MAX_QR_BYTES, QrValidationError } from './qr';
import {
  answerCallbackQuery,
  getMe,
  InlineKeyboardMarkup,
  sendChatAction,
  sendMessage,
  sendPhoto,
  TelegramCallbackQuery,
  TelegramMessage,
  TelegramUpdate,
  TelegramUser,
} from './telegram';

const WELCOME_MESSAGE = [
  '👋 Assalomu alaykum!',
  '',
  'QR Code Generator botiga xush kelibsiz!',
  '',
  "Bu bot orqali istalgan matn, havola yoki ma'lumotni QR Code formatiga aylantirishingiz mumkin.",
  '',
  '📌 QR kod yaratish uchun menga matn yoki havola yuboring.',
].join('\n');

const QR_SUCCESS_CAPTION = [
  '✅ QR Code muvaffaqiyatli yaratildi!',
  '',
  '📌 Sizning QR kodingiz tayyor.',
  'Yana QR kod yaratish uchun yangi matn yuboring.',
].join('\n');

const START_KEYBOARD: InlineKeyboardMarkup = {
  inline_keyboard: [
    [{ text: '📷 QR Code yaratish', callback_data: 'create_qr' }],
    [
      { text: 'ℹ️ Yordam', callback_data: 'help' },
      { text: '👨‍💻 Bot haqida', callback_data: 'about' },
    ],
  ],
};

const CREATE_QR_PROMPT_MESSAGE = [
  '📷 <b>QR kod yaratish</b>',
  '',
  'Menga QR kodga aylantirmoqchi bo‘lgan matn, havola (URL), telefon raqam yoki boshqa ma’lumotni yuboring.',
  '',
  '<b>Misollar:</b>',
  '• https://uzbekistan.travel',
  '• Assalomu alaykum, O‘zbekiston!',
  '• +998901234567',
].join('\n');

const HELP_MESSAGE = [
  'ℹ️ <b>Botdan foydalanish bo‘yicha qo‘llanma</b>',
  '',
  '1️⃣ Botga istalgan matn yoki veb-sayt havolasini (URL) yuboring.',
  '2️⃣ Bot ma’lumotni tekshirib, bir necha soniya ichida yuqori sifatli <b>PNG</b> formatidagi QR kodni tayyorlaydi.',
  '3️⃣ Tayyor QR kod rasm ko‘rinishida sizga yuboriladi.',
  '',
  '<b>Qo‘llab-quvvatlanadigan ma’lumotlar:</b>',
  '• Veb-sayt havolalari (https://...)',
  '• O‘zbek, rus, ingliz va barcha Unicode matnlar',
  '• Telefon raqamlar, matnli eslatmalar va boshqa yozuvlar',
  '',
  `⚠️ <b>Cheklov:</b> Matn bo‘sh bo‘lmasligi va hajmi <b>${MAX_QR_BYTES} bayt</b>dan oshmasligi kerak.`,
  '',
  '<b>Mavjud buyruqlar:</b>',
  '/start — Botni ishga tushirish',
  '/help — Yordam va qo‘llanma',
  '/about — Bot haqida ma’lumot',
].join('\n');

const ABOUT_MESSAGE = [
  '👨‍💻 <b>Bot haqida</b>',
  '',
  '<b>QR Code Generator Bot</b> — matn va havolalarni tez, sifatli va bepul tarzda QR kod rasmiga (PNG) aylantiruvchi Telegram bot.',
  '',
  '⚙️ <b>Texnik imkoniyatlar:</b>',
  '• Yuqori aniqlikdagi oq fonda qora QR kodlar',
  '• O‘zbek, rus, ingliz va Unicode matnlarini to‘liq qo‘llab-quvvatlash',
  '• Tezkor Vercel Serverless + Webhook arxitekturasi',
  '',
  '🔒 <b>Maxfiylik:</b>',
  'Yuborilgan matn va havolalar ma’lumotlar bazasida saqlanmaydi — faqat QR kod yaratish vaqtida qayta ishlanadi.',
].join('\n');

const MAX_PROCESSED_UPDATES = 1000;
const processedUpdateIds = new Set<number>();

// Ephemeral in-memory statistics for the current warm serverless instance only.
const instanceStartedAt = new Date();
const sessionUserIds = new Set<number>();
let sessionGeneratedQrCount = 0;

function markUpdateAsProcessed(updateId: number): boolean {
  if (processedUpdateIds.has(updateId)) {
    return false;
  }

  if (processedUpdateIds.size >= MAX_PROCESSED_UPDATES) {
    const oldestId = processedUpdateIds.values().next().value;
    if (oldestId !== undefined) {
      processedUpdateIds.delete(oldestId);
    }
  }

  processedUpdateIds.add(updateId);
  return true;
}

function trackSessionUser(userId?: number): void {
  if (typeof userId === 'number' && Number.isSafeInteger(userId) && userId > 0) {
    sessionUserIds.add(userId);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractCommand(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) {
    return null;
  }

  const firstToken = trimmed.split(/\s+/)[0] ?? '';
  const commandWithoutMention = firstToken.split('@')[0] ?? '';
  return commandWithoutMention.toLowerCase();
}

async function handleStartCommand(token: string, chatId: number): Promise<void> {
  await sendMessage(token, {
    chatId,
    text: WELCOME_MESSAGE,
    replyMarkup: START_KEYBOARD,
  });
}

async function handleHelpCommand(token: string, chatId: number): Promise<void> {
  await sendMessage(token, {
    chatId,
    text: HELP_MESSAGE,
    parseMode: 'HTML',
    disableWebPagePreview: true,
    replyMarkup: {
      inline_keyboard: [[{ text: '📷 QR Code yaratish', callback_data: 'create_qr' }]],
    },
  });
}

async function handleAboutCommand(token: string, chatId: number): Promise<void> {
  await sendMessage(token, {
    chatId,
    text: ABOUT_MESSAGE,
    parseMode: 'HTML',
    disableWebPagePreview: true,
    replyMarkup: {
      inline_keyboard: [[{ text: '📷 QR Code yaratish', callback_data: 'create_qr' }]],
    },
  });
}

async function handleAdminCommand(
  config: BotConfig,
  chatId: number,
  senderId?: number
): Promise<void> {
  if (config.adminId === null || senderId !== config.adminId) {
    await sendMessage(config.botToken, {
      chatId,
      text: '⛔ Sizda ushbu buyruqdan foydalanish uchun ruxsat yo‘q.',
    });
    return;
  }

  let botInfo: TelegramUser | null = null;
  try {
    botInfo = await getMe(config.botToken);
  } catch (error) {
    console.error(
      'Failed to fetch bot info for /admin:',
      error instanceof Error ? error.message : 'Unknown error'
    );
  }

  const botName = botInfo ? escapeHtml(botInfo.first_name) : 'Noma’lum';
  const botUsername = botInfo?.username ? `@${escapeHtml(botInfo.username)}` : 'Noma’lum';
  const botId = botInfo ? String(botInfo.id) : 'Noma’lum';

  const lines = [
    '🛡 <b>Admin Panel</b>',
    '',
    '📊 <b>Statistika (vaqtinchalik / xotira):</b>',
    `• Jami foydalanuvchilar (joriy sessiya): <b>${sessionUserIds.size}</b>`,
    `• Yaratilgan QR kodlar (joriy sessiya): <b>${sessionGeneratedQrCount}</b>`,
    '',
    '⚙️ <b>Bot holati:</b>',
    '• Holat: 🟢 Faol (Webhook / Vercel Serverless)',
    `• Ishga tushgan vaqt (instansiya): <code>${instanceStartedAt.toISOString()}</code>`,
    `• Node.js versiyasi: <code>${process.version}</code>`,
    '',
    '🤖 <b>Bot ma’lumotlari:</b>',
    `• Nomi: ${botName}`,
    `• Username: ${botUsername}`,
    `• Bot ID: <code>${botId}</code>`,
    '',
    'ℹ️ <i>Eslatma: Doimiy ma’lumotlar bazasi ulanmagan. Vercel Serverless funksiyalari vaqtinchalik xotiraga ega bo‘lgani sababli statistika faqat joriy faol instansiya uchun saqlanadi va qayta ishga tushganda yangilanadi.</i>',
  ];

  await sendMessage(config.botToken, {
    chatId,
    text: lines.join('\n'),
    parseMode: 'HTML',
  });
}

async function handleQrGeneration(
  token: string,
  chatId: number,
  rawText: string
): Promise<void> {
  try {
    try {
      await sendChatAction(token, chatId, 'upload_photo');
    } catch {
      // Non-critical visual feedback; continue generating the QR code.
    }

    const qrPngBuffer = await generateQrPngBuffer(rawText);

    await sendPhoto(token, {
      chatId,
      photoBuffer: qrPngBuffer,
      filename: 'qrcode.png',
      caption: QR_SUCCESS_CAPTION,
    });

    sessionGeneratedQrCount += 1;
  } catch (error) {
    if (error instanceof QrValidationError) {
      await sendMessage(token, {
        chatId,
        text: error.message,
      });
      return;
    }

    console.error(
      'QR generation or delivery error:',
      error instanceof Error ? error.message : 'Unknown error'
    );

    await sendMessage(token, {
      chatId,
      text: '❌ Kechirasiz, QR kod yaratishda texnik xatolik yuz berdi. Iltimos, birozdan so‘ng qayta urinib ko‘ring.',
    });
  }
}

async function handleMessage(config: BotConfig, message: TelegramMessage): Promise<void> {
  const chatId = message.chat.id;
  trackSessionUser(message.from?.id);

  if (typeof message.text !== 'string') {
    await sendMessage(config.botToken, {
      chatId,
      text: '⚠️ Iltimos, QR kod yaratish uchun faqat matn yoki havola yuboring.\n\nRasm, stiker, ovozli xabar yoki fayllardan QR kod yaratib bo‘lmaydi.',
    });
    return;
  }

  const command = extractCommand(message.text);
  if (command !== null) {
    switch (command) {
      case '/start':
        await handleStartCommand(config.botToken, chatId);
        return;
      case '/help':
        await handleHelpCommand(config.botToken, chatId);
        return;
      case '/about':
        await handleAboutCommand(config.botToken, chatId);
        return;
      case '/admin':
        await handleAdminCommand(config, chatId, message.from?.id);
        return;
      default:
        await sendMessage(config.botToken, {
          chatId,
          text: '❓ Noma’lum buyruq.\n\nQR kod yaratish uchun oddiy matn yoki havola yuboring, yoki /help buyrug‘idan foydalaning.',
        });
        return;
    }
  }

  await handleQrGeneration(config.botToken, chatId, message.text);
}

async function handleCallbackQuery(
  config: BotConfig,
  callbackQuery: TelegramCallbackQuery
): Promise<void> {
  trackSessionUser(callbackQuery.from.id);

  try {
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: callbackQuery.id,
    });
  } catch (error) {
    console.error(
      'Failed to answer callback query:',
      error instanceof Error ? error.message : 'Unknown error'
    );
  }

  const chatId = callbackQuery.message?.chat.id;
  if (!chatId) {
    return;
  }

  switch (callbackQuery.data) {
    case 'create_qr':
      await sendMessage(config.botToken, {
        chatId,
        text: CREATE_QR_PROMPT_MESSAGE,
        parseMode: 'HTML',
        disableWebPagePreview: true,
      });
      return;
    case 'help':
      await handleHelpCommand(config.botToken, chatId);
      return;
    case 'about':
      await handleAboutCommand(config.botToken, chatId);
      return;
    default:
      await sendMessage(config.botToken, {
        chatId,
        text: '⚠️ Noma’lum tugma amali. Qaytadan /start buyrug‘ini bosing.',
      });
  }
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  config: BotConfig
): Promise<{ duplicate: boolean }> {
  if (!markUpdateAsProcessed(update.update_id)) {
    return { duplicate: true };
  }

  if (update.message) {
    await handleMessage(config, update.message);
  } else if (update.callback_query) {
    await handleCallbackQuery(config, update.callback_query);
  }

  return { duplicate: false };
}
