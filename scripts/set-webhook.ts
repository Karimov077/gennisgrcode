import 'dotenv/config';
import { getWebhookSetupConfig } from '../src/config';
import { getWebhookInfo, setWebhook } from '../src/telegram';

async function main(): Promise<void> {
  try {
    const config = getWebhookSetupConfig();

    if (config.appUrl.includes('your-project-name.vercel.app')) {
      console.error(
        '❌ Xatolik: .env faylidagi APP_URL hali namuna qiymatda (https://your-project-name.vercel.app).'
      );
      console.error(
        'Iltimos, APP_URL o‘rniga haqiqiy Vercel domeningizni yozing (masalan: https://my-qr-bot.vercel.app).'
      );
      process.exitCode = 1;
      return;
    }

    const webhookUrl = `${config.appUrl}/api/webhook`;

    console.log(`Registering Telegram webhook to: ${webhookUrl}`);

    const registered = await setWebhook(config.botToken, {
      url: webhookUrl,
      secretToken: config.webhookSecret,
      allowedUpdates: ['message', 'callback_query'],
      dropPendingUpdates: false,
    });

    if (!registered) {
      console.error('❌ Webhook registration returned false.');
      process.exitCode = 1;
      return;
    }

    const info = await getWebhookInfo(config.botToken);

    console.log('✅ Webhook muvaffaqiyatli ro‘yxatdan o‘tkazildi!');
    console.log(`• Webhook URL: ${info.url}`);
    console.log(`• Kutilayotgan update'lar: ${info.pending_update_count}`);

    if (info.last_error_message) {
      console.warn(`⚠️ Oxirgi xatolik xabari: ${info.last_error_message}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`❌ Webhook ro‘yxatdan o‘tkazishda xatolik: ${message}`);
    process.exitCode = 1;
  }
}

void main();
