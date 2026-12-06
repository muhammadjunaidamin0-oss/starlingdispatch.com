# Starling Dispatch — WhatsApp lead notifications

The website keeps its existing design and form. The Google Apps Script backend saves the lead, attempts the existing email notification, and optionally sends an owner-only WhatsApp alert via Meta's official WhatsApp Cloud API. No carrier is messaged automatically.

## Setup

1. In https://developers.facebook.com/apps/ create or select your Meta app and configure WhatsApp Business Platform. Set up a registered sender and a separate receiving WhatsApp number you control. For a test sender, add/verify the recipient using Meta's API Setup screen.
2. Create a message template named `starling_new_carrier` in WhatsApp Manager, language English (US), with six positional body parameters in exactly the order below. Choose the applicable category and wait for approval. Use fictional sample values for template review. Meta determines the category and availability. The recipient must agree to receive these alerts.

Template body:

```
New Starling Dispatch carrier application.
Company / contact: {{1}}
Phone: {{2}}
Email: {{3}}
Equipment: {{4}}
MC/DOT and operating notes: {{5}}
Submitted: {{6}}
Please follow up with the carrier.
```

3. In the existing Starling Dispatch Leads Google Sheet, open Extensions > Apps Script. Back up the deployed Code.gs and reconcile any existing customizations. Copy the updated `google-apps-script.js` from this review branch to Code.gs. Under Project Settings > Script Properties, set these keys privately:

| Property | Value |
|---|---|
| WA_ENABLED | false until ready to test |
| WA_ACCESS_TOKEN | Authorized Meta access token with whatsapp_business_messaging permission |
| WA_PHONE_NUMBER_ID | Registered sending phone number ID from Meta |
| WA_RECIPIENT | Your receiving WhatsApp number with country code, digits only |
| WA_GRAPH_VERSION | Supported Graph API version shown in your Meta API setup, e.g. vXX.X |
| WA_TEMPLATE_NAME | starling_new_carrier (or actual approved name) |
| WA_TEMPLATE_LANGUAGE | en_US (or actual approved language code) |
| WA_DAILY_LIMIT | 20 by default; permitted range 1–100 |

Never place your token in HTML, GitHub, or chat. Restrict access to Apps Script and rotate credentials if exposed.

4. Before enabling: confirm the receiving number, update the website privacy notice to accurately disclose processing and sharing of submitted contact details with messaging service providers, ensure the appropriate lawful basis/notice and access controls, and add abuse protection suitable for the public lead form. The script includes a daily alert cap, but that alone is not full anti-spam protection.
5. In Apps Script, use Deploy > Manage deployments > Edit the existing web app > New version > Deploy to retain the existing webhook URL where possible. Authorize the external request scope if prompted. Set WA_ENABLED to true only after the sender, recipient and approved template are ready. If the deployment URL changes, update the website webhook URL on the review branch before publishing.
6. Submit one clearly fictional test lead through the form and confirm all three destinations: Google Sheet, email and the actual receiving WhatsApp device. An API success response is acceptance, not proof of delivery. Review Apps Script Executions for status. Turn WA_ENABLED back to false if the test fails.

## Operational notes

- Alerts include the five submitted fields plus timestamp. Template limits require bounded field lengths; notes above 350 characters are shortened, and unusually long other fields may also be shortened. Full original details remain in the sheet.
- The website's existing no-cors form flow cannot independently confirm the webhook saved the submission; end-to-end testing is required.
- Do not install both the direct-webhook and a duplicate form-submit notification trigger for the same lead. If the existing Google Form fallback is actively used, configure its separate form-submit trigger as appropriate and verify its column mapping.
- The default daily cap counts send attempts, not deliveries; excess leads remain available via the existing channels. No automatic retry is included. WhatsApp provider fees may apply.
- This integration is not deployed or enabled by committing these files. The owner must complete the above configuration and test.

Official references: https://www.postman.com/meta/whatsapp-business-platform/request/o65u5m5/send-message-template-text and https://developers.facebook.com/docs/whatsapp/
