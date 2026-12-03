# Telegram QR Code Generator Bot

**Node.js**, **TypeScript**, **Vercel Serverless Functions** va **Telegram Webhook** texnologiyalari asosida yaratilgan professional Telegram QR kod generator boti.

Bot foydalanuvchi yuborgan istalgan matn, havola (URL), telefon raqam yoki Unicode matnni (O‘zbek, Rus, Ingliz va boshqa tillarda) yuqori sifatli oq fonda qora **PNG** formatidagi QR kodga aylantirib beradi.

---

## Loyiha tuzilishi

```text
.
├── api/
│   ├── admin.ts          # Veb Admin Panel backend API (/api/admin)
│   └── webhook.ts        # Vercel Serverless Webhook endpoint (/api/webhook)
├── public/
│   └── index.html        # Veb Admin Panel interfeysi (/ va /admin)
├── src/
│   ├── bot.ts            # Bot buyruqlari, tugmalar va xabarlarni qayta ishlash
│   ├── config.ts         # Muhit o‘zgaruvchilari (env) validatsiyasi
│   ├── qr.ts             # PNG formatida QR kod generatsiyasi va tekshiruvlar
│   ├── stats.ts          # Vaqtinchalik sessiya statistikasi va deduplikatsiya
│   └── telegram.ts       # Native Fetch API orqali Telegram Bot API mijozi
├── scripts/
│   └── set-webhook.ts    # Telegram Webhook ro‘yxatdan o‘tkazish skripti
├── .env.example          # Muhit o‘zgaruvchilari namunasi
├── .gitignore
├── package.json
├── tsconfig.json
├── vercel.json
└── README.md
```

---

## 1. Kutubxonalarni (Dependencies) o‘rnatish

Loyiha papkasida PowerShell terminalini oching va quyidagi buyruqni bajaring:

```powershell
npm install
```

TypeScript xatolari yo‘qligini tekshirish uchun:

```powershell
npm run typecheck
```

---

## 2. Muhit o‘zgaruvchilarini (Environment Variables) sozlash

Loyiha ildizida `.env.example` faylidan nusxa olib `.env` faylini yarating:

```powershell
Copy-Item .env.example .env
```

`.env` faylini ochib, o‘z ma’lumotlaringizni kiriting:

```env
BOT_TOKEN=1234567890:AAExampleYourTelegramBotTokenHere
ADMIN_ID=1840817356
WEBHOOK_SECRET=mening_maxfiy_webhook_kalitim_2026
APP_URL=https://sizning-loyihangiz.vercel.app
```

O‘zgaruvchilar tavsifi:
- `BOT_TOKEN` — Telegram'dagi `@BotFather` botidan olingan maxfiy token.
- `ADMIN_ID` — `/admin` paneliga kirish huquqiga ega administratorning Telegram ID raqami (masalan, `1840817356`).
- `WEBHOOK_SECRET` — Telegram webhook so‘rovlarini tekshirish uchun maxfiy kalit (`A-Z`, `a-z`, `0-9`, `_` va `-` belgilaridan iborat bo‘lishi shart, 1–256 belgi).
- `APP_URL` — Vercel'ga deploy qilingandan keyin olinadigan `https://...` manzilingiz (oxirida `/` bo‘lmasin).

> **Muhim xavfsizlik eslatmasi:** `.env` faylini hech qachon GitHub'ga yuklamang va `BOT_TOKEN` ni kod ichida yozmang.

---

## 3. Loyihani lokal kompyuterda ishga tushirish

Vercel muhitini lokal tarzda sinab ko‘rish uchun Vercel CLI o‘rnatilgan bo‘lishi kerak:

```powershell
npm install -g vercel
```

Lokal serverni ishga tushirish:

```powershell
npm run dev
```

Bu buyruq `vercel dev` ni ishga tushiradi va endpoint lokal manzilda ochiladi:
`http://localhost:3000/api/webhook`

> **Eslatma:** Telegram serverlari lokal kompyuteringizga (`localhost`) to‘g‘ridan-to‘g‘ri webhook yubora olmaydi. Telegram orqali to‘liq sinash uchun loyihani Vercel'ga deploy qiling (yoki lokal test uchun HTTPS tunnel — masalan, `ngrok` dan foydalaning).

---

## 4. Loyihani GitHub'ga yuklash

1. GitHub'da yangi repository yarating (masalan, `telegram-qr-bot`).
2. PowerShell orqali loyihani GitHub'ga yuklang:

```powershell
git init
git add .
git commit -m "Initial commit: Telegram QR Code Generator Bot"
git branch -M main
git remote add origin https://github.com/SIZNING_USERNAME/telegram-qr-bot.git
git push -u origin main
```

---

## 5. Vercel'ga deploy qilish (Vercel Free Hosting)

### A-usul: GitHub orqali (Tavsiya etiladi)
1. [vercel.com](https://vercel.com) saytiga kiring va GitHub hisobingiz bilan tizimga kiring.
2. **Add New... → Project** tugmasini bosing.
3. GitHub'dagi `telegram-qr-bot` repository'sini tanlang (**Import**).
4. **Framework Preset** ni `Other` holatida qoldiring.
5. **Deploy** tugmasini bosing.

### B-usul: Vercel CLI orqali
```powershell
vercel login
vercel --prod
```

Deploy yakunlangach, Vercel sizga `https://sizning-loyihangiz.vercel.app` ko‘rinishida domenni beradi.

---

## 6. Vercel Environment Variables sozlash

1. Vercel Dashboard'da loyihangiz sahifasiga kiring.
2. **Settings → Environment Variables** bo‘limini oching.
3. Quyidagi 4 ta o‘zgaruvchini qo‘shing (`Production`, `Preview`, `Development` uchun):
   - `BOT_TOKEN` = `@BotFather` dan olingan token
   - `ADMIN_ID` = `1840817356`
   - `WEBHOOK_SECRET` = `.env` dagi maxfiy kalitingiz bilan bir xil qiymat
   - `APP_URL` = `https://sizning-loyihangiz.vercel.app` (Vercel bergan domen)
4. O‘zgaruvchilarni saqlagandan so‘ng **Deployments** bo‘limidan oxirgi deployment'ni **Redeploy** qiling (yoki `vercel --prod` ni qayta ishga tushiring).

---

## 7. Telegram Webhook'ni ro‘yxatdan o‘tkazish

### A-usul: Veb Admin Panel orqali (Eng oson usul)
1. Brauzerda Vercel saytingizni oching: `https://sizning-loyihangiz.vercel.app/admin` (yoki asosiy `/` sahifa).
2. `WEBHOOK_SECRET` (yoki `ADMIN_PASSWORD`) bilan tizimga kiring.
3. **"🔗 Webhook'ni ulash / yangilash"** tugmasini bosing — panel avtomatik ravishda joriy Vercel domeningizni aniqlab, Telegram'ga ulaydi va holatni ko‘rsatadi.

### B-usul: PowerShell skripti orqali
`.env` faylingizda `BOT_TOKEN`, `WEBHOOK_SECRET` va `APP_URL` (haqiqiy Vercel `https://...` manzilingiz) to‘g‘ri yozilganiga ishonch hosil qiling. So‘ngra PowerShell'da quyidagi buyruqni bajaring:

```powershell
npm run set-webhook
```

Yoki muhit o‘zgaruvchilarini to‘g‘ridan-to‘g‘ri PowerShell sessiyasida berib ishga tushirishingiz mumkin:

```powershell
$env:BOT_TOKEN="1234567890:AAExampleToken"
$env:WEBHOOK_SECRET="mening_maxfiy_webhook_kalitim_2026"
$env:APP_URL="https://sizning-loyihangiz.vercel.app"
npm run set-webhook
```

Muvaffaqiyatli bo‘lsa, terminalda quyidagi xabar chiqadi:
`✅ Webhook muvaffaqiyatli ro‘yxatdan o‘tkazildi!`

---

## 8. Botni sinab ko‘rish (Test)

1. Telegram'da o‘zingiz yaratgan botni oching.
2. `/start` buyrug‘ini yuboring — salomlashish xabari va 3 ta inline tugma (`📷 QR Code yaratish`, `ℹ️ Yordam`, `👨‍💻 Bot haqida`) chiqishi kerak.
3. Istalgan matn yoki havola yuboring:
   - `https://uzbekistan.travel`
   - `Assalomu alaykum, O‘zbekiston!`
   - `Привет мир!`
   - `Hello World!`
4. Bot sizga bir necha soniyada oq fonda qora PNG QR kod rasmini caption bilan qaytaradi.
5. `/help` va `/about` buyruqlarini tekshiring.
6. Administrator (`ADMIN_ID`) hisobidan `/admin` buyrug‘ini yuborib, bot holati va vaqtinchalik sessiya statistikasini tekshiring.

---

## Xavfsizlik va eslatmalar

- Webhook endpoint (`/api/webhook`) har bir kiruvchi so‘rovda `X-Telegram-Bot-Api-Secret-Token` sarlavhasini `timingSafeEqual` orqali tekshiradi.
- `BOT_TOKEN` hech qachon kodda saqlanmaydi va loglarga chiqarilmaydi.
- Loyihada pullik ma’lumotlar bazasi ishlatilmagan. Shu sababli `/admin` panelidagi foydalanuvchilar va QR kodlar statistikasi faqat joriy serverless instansiya xotirasidagi **vaqtinchalik** ma’lumotlardir.
