# Lily Talk — نسخه APK

این پروژه Capacitor است و **بدون سرور** کار می‌کند (مستقیم به Gemini وصل می‌شود).
کلید API را بعد از نصب، داخل اپ و از ⚙ تنظیمات وارد کن (داخل APK ذخیره نشده).

## روش ۱ — ساخت APK با GitHub Actions (بدون نصب چیزی)
1. یک ریپوی جدید در GitHub بساز و کل محتویات این پوشه را در آن push کن.
2. به تب **Actions** برو → workflow به نام **Build APK** → خودکار اجرا می‌شود (یا Run workflow).
3. بعد از ~۵-۸ دقیقه، از پایین صفحه‌ی اجرا، artifact به نام **lily-talk-apk** را دانلود کن؛ داخلش `app-debug.apk` است.

## روش ۲ — Android Studio
1. Node 20+ و Android Studio نصب باشد.
2. `npm install` ، سپس `npx capacitor-assets generate --android` ، سپس `npx cap sync android`
3. `npx cap open android` → Build > Build APK(s)

## Live talk (مکالمه‌ی صوتی لحظه‌ای)
- دکمه‌ی **📞 Live talk** روی صحنه‌ی آواتار: تماس صوتی دوطرفه با Gemini Live API (بدون مکث، با امکان وسط حرف پریدن).
- حتماً با **هدفون** استفاده کن؛ بدون هدفون صدای بلندگو وارد میکروفون می‌شود و Lily خودش را قطع می‌کند.
- اسم مدل Live در منابع گوگل مدام عوض می‌شود. اپ خودکار چند مدل را امتحان می‌کند؛ اگر خطای «model not found» دیدی، اسم مدل فعلی را از مستندات Live API بگیر و در تنظیمات (Live model) بنویس.
- Live API به اتصال پایدار حساس است؛ با اینترنت ضعیف/فیلترشکن کند صدا قطع‌وصل می‌شود.

## نکته‌ها
- فیلد «Custom API address» در تنظیمات برای وقتی است که Gemini از شبکه‌ات مستقیم باز نمی‌شود و پروکسی/آدرس واسط داری.
- تشخیص گفتار به Google app / Speech Services روی گوشی نیاز دارد.
- APK از نوع debug است و برای نصب شخصی کافی است (برای Play Store باید release امضاشده بسازی).
