# Starling Dispatch — Private Telegram lead notifications

This is an optional owner-only notification channel, in addition to the existing Google Sheets and email delivery. It is disabled by default. No applicant is messaged automatically. The public U.S. phone number and website design remain unchanged. No Pakistani phone number is published.

## 1. Create the bot

1. In your own Telegram account, open the official [@BotFather](https://t.me/BotFather).
2. Send `/newbot`, choose the display name **Starling Dispatch Lead Alerts**, and an available username ending in `bot`.
3. Keep the token private. Do not paste it into chat, GitHub, HTML, a URL in the browser, or email. Enter it directly into Script Properties.

## 2. Configure the existing Apps Script securely

Open the Google account that owns the current Starling Dispatch Leads spreadsheet. In the spreadsheet choose Extensions → Apps Script. Back up Code.gs, review the changes, reconcile any live customizations, then copy the updated `google-apps-script.js` into Code.gs. Save.

Under Project Settings → Script Properties add:
- `TG_ENABLED` = `false`
- `TG_BOT_TOKEN` = token from BotFather, entered privately
- `TG_SETUP_CODE` = a unique random 12–64 character code using letters, digits, underscores or dashes (create it yourself; do not use the example or share it)
- `TG_DAILY_LIMIT` = `50` (default; 1–200 supported)

Open your new bot on Telegram using its exact username. Send `/start YOUR_PRIVATE_SETUP_CODE` (replace the placeholder with your own actual code). Return to Apps Script and run `linkTelegramChat` once. Approve Apps Script's normal permissions if needed; you may need to sign in to the owning account. This function reads private incoming messages from your new bot, requires exactly one matching personal chat, stores the private chat ID, deletes the temporary code and keeps alerts disabled.

If the bot is already linked to a different service, use a new bot instead; do not disrupt an existing integration.

## 3. Verify then enable and deploy

1. Run `testTelegramNotification` from the script editor. It sends fictional data to your linked chat.
2. Check your phone to confirm receipt. Set `TG_ENABLED` to `true` only after verifying it. The existing optional WhatsApp integration remains separate; leave `WA_ENABLED` false unless intentionally using it.
3. Deploy → Manage deployments → Edit the existing web app → New version → Deploy. Preserve the existing webhook URL if possible. Verify any authorization prompts. If Google issues a different URL, update the website's webhook only after verifying the correct deployment.
4. Check the public contact form's Telegram processing notice and Privacy Policy before enabling. Keep the linked chat private and prevent unauthorized device access.
5. Submit one clearly fictional application to the actual website and verify the same lead appears in the spreadsheet, email, and private Telegram conversation. Do not use real customer details for testing. Run a second check that the form remains usable.

## Operational safeguards

- Each valid submission attempts a Telegram notification immediately after lead storage; failed requests do not disrupt Sheets/email. If the Google Form fallback is in use, verify its column mapping and avoid duplicate notification triggers.
- The Telegram message includes the submitted company, phone, email, equipment, operating notes, and timestamp. Long fields are shortened to meet the Bot API message length limit; full details remain in the lead sheet.
- The configurable daily attempt limit (default 50, up to 200) protects against abusive public submissions; excess or failed notifications remain in the backup channels. No automatic retry is included.
- Only the privately linked one-to-one Telegram chat is supported. Bot messages are not Secret Chats; limit access and avoid unnecessary retention or sensitive documents.
- The repository update alone does not deploy or enable the bot. Confirm actual receipt on the intended device. Keep credentials in private Apps Script Properties, rotate a compromised token using BotFather, and never log or share it.

Official references: [Bot creation](https://core.telegram.org/bots/features#botfather) · [Bot API](https://core.telegram.org/bots/api#sendmessage) · [Telegram Privacy Policy](https://telegram.org/privacy).
