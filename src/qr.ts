import QRCode from 'qrcode';

export const MAX_QR_BYTES = 2000;

export class QrValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QrValidationError';
  }
}

export function validateQrInput(rawText: string): string {
  const normalized = rawText.trim();

  if (normalized.length === 0) {
    throw new QrValidationError(
      '⚠️ Matn bo‘sh bo‘lmasligi kerak. Iltimos, QR kod yaratish uchun matn yoki havola yuboring.'
    );
  }

  const byteLength = Buffer.byteLength(normalized, 'utf8');
  if (byteLength > MAX_QR_BYTES) {
    throw new QrValidationError(
      `⚠️ Yuborilgan matn juda uzun (${byteLength} bayt). Maksimal ruxsat etilgan hajm: ${MAX_QR_BYTES} bayt.\n\nIltimos, qisqaroq matn yoki havola yuboring.`
    );
  }

  return normalized;
}

export async function generateQrPngBuffer(rawText: string): Promise<Buffer> {
  const text = validateQrInput(rawText);

  try {
    const buffer = await QRCode.toBuffer(text, {
      type: 'png',
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 600,
      color: {
        dark: '#000000FF',
        light: '#FFFFFFFF',
      },
    });

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new Error('Empty QR buffer generated');
    }

    return buffer;
  } catch (error) {
    if (error instanceof QrValidationError) {
      throw error;
    }

    const message = error instanceof Error ? error.message : 'Unknown QR generation error';
    if (message.toLowerCase().includes('too big') || message.toLowerCase().includes('amount of data')) {
      throw new QrValidationError(
        '⚠️ Matn QR kod sig‘imidan oshib ketdi. Iltimos, qisqaroq matn yuboring.'
      );
    }

    throw new Error(`QR code generation failed: ${message}`);
  }
}
