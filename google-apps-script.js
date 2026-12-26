/**
 * ============================================================================
 * STARLING DISPATCH — LEADS CAPTURE & INSTANT EMAIL NOTIFICATION SCRIPT
 * ============================================================================
 * 
 * Instructions:
 * 1. Open Google Sheets (https://sheets.new) and name it "Starling Dispatch Leads"
 * 2. In the menu, go to: Extensions > Apps Script
 * 3. Delete any existing code in Code.gs and PASTE ALL OF THIS CODE
 * 4. Set LEAD_NOTIFICATION_EMAIL and LEAD_SPREADSHEET_ID in private Script Properties. Do not commit personal accounts, sheet identifiers or tokens.
 * 5. Click "Deploy" (top right) > "New deployment"
 * 6. Select type: "Web app"
 * 7. Set:
 *    - Execute as: "Me"
 *    - Who has access: "Anyone"  <--- (CRITICAL for website form to work)
 * 8. Click "Deploy", Authorize permissions, and COPY the Web App URL!
 * 9. Paste the Web App URL into `contact.html` in your website code.
 * ============================================================================
 */

// ── CONFIGURATION SETTINGS ──
const CONFIG = {
  // Private destination; supply LEAD_NOTIFICATION_EMAIL in Apps Script Properties.
  NOTIFICATION_EMAIL: PropertiesService.getScriptProperties().getProperty("LEAD_NOTIFICATION_EMAIL") || "",

  // Optional: Add secondary email(s) separated by commas
  CC_EMAILS: "",

  // The name of the sheet/tab inside your Google Spreadsheet
  SHEET_NAME: "Leads",

  // ─────────────────────────────────────────────────────────────────────────
  // LEAD_SPREADSHEET_ID: Open your Google Sheet, look at the URL:
  // https://docs.google.com/spreadsheets/d/  <<<THIS_PART>>>  /edit
  // Set that ID in private Apps Script Properties, not in public GitHub.
  // Required for standalone web app deployments.
  // ─────────────────────────────────────────────────────────────────────────
  SPREADSHEET_ID: PropertiesService.getScriptProperties().getProperty("LEAD_SPREADSHEET_ID") || "", // Private lead spreadsheet

  // Company Branding for Email Notifications
  COMPANY_NAME: "Starling Dispatch",
  HOTLINE_PHONE: "+1 (743) 888-2266",
  WEBSITE_URL: "https://starlingdispatch.com"
};

/**
 * Returns the Google Spreadsheet — works both as a Web App and bound script.
 * Uses SPREADSHEET_ID from CONFIG if set (required for Web App deployment),
 * otherwise falls back to the active/bound spreadsheet.
 */
function getSpreadsheet() {
  if (CONFIG.SPREADSHEET_ID && CONFIG.SPREADSHEET_ID.trim() !== "") {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID.trim());
  }
  // Fallback: works when the script is opened directly from a sheet
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * Handle POST request from website contact form (fetch or XMLHttpRequest)
 */
function doPost(e) {
  try {
    let data = {};

    // Support both JSON body and standard Form POST (FormData / URL-encoded)
    if (e && e.postData && e.postData.contents) {
      try {
        data = JSON.parse(e.postData.contents);
      } catch (jsonErr) {
        data = e.parameter || {};
      }
    } else if (e && e.parameter) {
      data = e.parameter;
    }

    // Extract lead information (supports both standard names and Google Form entry IDs)
    const companyName = data.name || data.company_name || data['entry.1884550941'] || "N/A";
    const phoneNumber = data.phone || data.phone_number || data['entry.441313333'] || "N/A";
    const emailAddress = data.email || data.email_address || data['entry.1623815691'] || "N/A";
    const equipmentType = data.truck || data.equipment || data.equipment_type || data['entry.824233526'] || "Not Specified";
    const messageNotes = data.message || data.notes || data.mc_dot || data['entry.1538572422'] || "None provided";
    // Reject incomplete, malformed or excessive public submissions before storing or notifying.
    if (companyName === "N/A" || !String(companyName).trim() || String(companyName).length > 180 ||
        !/^[+()\d\s.\-]{7,45}$/.test(String(phoneNumber)) || String(phoneNumber).replace(/\D/g, "").length < 7 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(emailAddress)) || String(emailAddress).length > 254 ||
        !["Dry Van (53')","Reefer","Flatbed / Step Deck","Power Only","Box Truck (26')","Hotshot (40')"].includes(String(equipmentType)) ||
        String(messageNotes).length > 6000) {
      return ContentService.createTextOutput(JSON.stringify({status:"error",message:"Please provide valid contact details and equipment."})).setMimeType(ContentService.MimeType.JSON);
    }
    const requestId = String(data.request_id || "");
    if (requestId && !validReceiptId_(requestId)) return leadJson_({status:"error", message:"Invalid submission reference."});
    const timestamp = new Date();
    const formattedDate = Utilities.formatDate(timestamp, "Asia/Karachi", "MMM dd, yyyy hh:mm a z");

    // 1. Record Lead into Google Sheet
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getOrCreateLeadsSheet();
      if (requestId) {
        const header = sheet.getRange(1,8);
        if (!header.getValue()) header.setValue("Submission ID");
        if (header.getValue() !== "Submission ID") throw new Error("Receipt column is unavailable.");
        if (receiptExists_(sheet,requestId)) return leadJson_({status:"success"});
      }
      sheet.appendRow([
        formattedDate,
        sheetSafeText_(companyName),
        sheetSafeText_(phoneNumber),
        sheetSafeText_(emailAddress),
        sheetSafeText_(equipmentType),
        sheetSafeText_(messageNotes),
        "New Lead",
        requestId
      ]);
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }

    // 2. Notify the owner after saving the lead. Each channel is independent.
    const lead = {
      date: formattedDate,
      companyName: companyName,
      phoneNumber: phoneNumber,
      emailAddress: emailAddress,
      equipmentType: equipmentType,
      messageNotes: messageNotes
    };
    try {
      sendLeadEmailNotification(lead);
    } catch (emailError) {
      Logger.log("Lead email notification failed; lead was saved.");
    }
    sendLeadWhatsAppNotification(lead);
    sendLeadTelegramNotification(lead);

    // 3. Return JSON Success Response
    return ContentService.createTextOutput(
      JSON.stringify({
        status: "success",
        message: "Carrier application received successfully!"
      })
    ).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    Logger.log("Failed to process carrier application.");
    return ContentService.createTextOutput(
      JSON.stringify({
        status: "error",
        message: "Unable to save carrier application."
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Handle GET request (Used for checking if the script URL is active)
 */
function validReceiptId_(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ""));
}
function leadJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function receiptExists_(sheet,id) {
  if (!validReceiptId_(id) || sheet.getLastRow() < 2 || sheet.getRange(1,8).getValue() !== "Submission ID") return false;
  return !!sheet.getRange(2,8,sheet.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).findNext();
}
function doGet(e) {
  const id = e && e.parameter && e.parameter.receipt;
  if (!id) return leadJson_({status:"online",message:"Starling Dispatch Lead Webhook is active and running."});
  // A public receipt contains only an unguessable reference and saved/pending status, never applicant data.
  if (!validReceiptId_(id)) return leadJson_({status:"error"});
  let saved = false;
  try { saved = receiptExists_(getSpreadsheet().getSheetByName(CONFIG.SHEET_NAME),id); } catch (_) {}
  // Use a fixed callback, not caller-provided source code.
  return ContentService.createTextOutput("starlingReceiptCallback(" + JSON.stringify({id:id,status:saved?"success":"pending"}) + ");")
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

/**
 * Helper to get or create the styled "Leads" sheet tab
 */
function getOrCreateLeadsSheet() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_NAME);
    // Setup Header Row
    const headers = [
      "Submission Date / Time",
      "Company / Contact Name",
      "Phone Number",
      "Email Address",
      "Equipment Type",
      "MC/DOT & Operating Lanes / Notes",
      "Status"
    ];

    sheet.appendRow(headers);

    // Style Header Row
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground("#0A1930"); // Navy
    headerRange.setFontColor("#D4A017"); // Gold
    headerRange.setFontWeight("bold");
    headerRange.setFontSize(11);
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, headers.length);
  }

  return sheet;
}

/**
 * Sends a rich, branded HTML email notification to support@starlingdispatch.com
 */
function sendLeadEmailNotification(lead) {
  const subject = "🚨 New Carrier Lead: " + lead.companyName + " (" + lead.equipmentType + ")";
  const ssUrl = getSpreadsheet().getUrl();

  const plainTextBody = 
    "NEW CARRIER APPLICATION RECEIVED\n\n" +
    "Company / Contact: " + lead.companyName + "\n" +
    "Phone: " + lead.phoneNumber + "\n" +
    "Email: " + lead.emailAddress + "\n" +
    "Equipment: " + lead.equipmentType + "\n" +
    "MC/DOT & Lanes: " + lead.messageNotes + "\n" +
    "Submitted At: " + lead.date + "\n\n" +
    "View full leads spreadsheet:\n" + ssUrl;

  const htmlBody = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f6f8; margin: 0; padding: 20px; color: #1e293b; }
      .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08); border: 1px solid #e2e8f0; }
      .header { background: #030b14; padding: 24px 30px; text-align: center; border-bottom: 3px solid #d4a017; }
      .header h1 { margin: 0; color: #ffffff; font-size: 20px; letter-spacing: 0.05em; font-weight: 800; text-transform: uppercase; }
      .header p { margin: 6px 0 0 0; color: #d4a017; font-size: 12px; font-weight: 700; letter-spacing: 0.15em; text-transform: uppercase; }
      .content { padding: 30px; }
      .alert-banner { background: #eff6ff; border-left: 4px solid #d4a017; padding: 12px 16px; border-radius: 4px; margin-bottom: 24px; }
      .alert-banner strong { color: #0a1930; font-size: 14px; }
      .lead-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
      .lead-table td { padding: 12px 14px; border-bottom: 1px solid #f1f5f9; font-size: 14px; }
      .lead-table td.label { width: 35%; font-weight: 700; color: #64748b; text-transform: uppercase; font-size: 11px; letter-spacing: 0.05em; background-color: #f8fafc; }
      .lead-table td.value { color: #0f172a; font-weight: 600; }
      .lead-table td.highlight { color: #0a1930; font-weight: 700; font-size: 15px; }
      .actions { display: flex; gap: 12px; margin: 25px 0 10px 0; text-align: center; }
      .btn { display: inline-block; padding: 12px 22px; border-radius: 6px; text-decoration: none; font-weight: 700; font-size: 13px; margin: 4px; }
      .btn-call { background-color: #00c896; color: #ffffff !important; }
      .btn-email { background-color: #0a1930; color: #ffffff !important; }
      .btn-sheet { background-color: #d4a017; color: #030b14 !important; }
      .footer { background: #f8fafc; padding: 16px 30px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <h1>Starling Dispatch</h1>
        <p>🚛 New Carrier Application — 7-Day Trial Inquiry</p>
      </div>
      <div class="content">
        <div class="alert-banner">
          <strong>⚡ Action Required:</strong> Follow up with this carrier to discuss service availability and requirements.
        </div>

        <table class="lead-table">
          <tr>
            <td class="label">Company / Contact</td>
            <td class="value highlight">${escapeHtml(lead.companyName)}</td>
          </tr>
          <tr>
            <td class="label">Phone Number</td>
            <td class="value"><a href="tel:${escapeHtml(lead.phoneNumber)}" style="color: #0284c7; text-decoration: none; font-weight: 700;">${escapeHtml(lead.phoneNumber)}</a></td>
          </tr>
          <tr>
            <td class="label">Email Address</td>
            <td class="value"><a href="mailto:${escapeHtml(lead.emailAddress)}" style="color: #0284c7; text-decoration: none;">${escapeHtml(lead.emailAddress)}</a></td>
          </tr>
          <tr>
            <td class="label">Equipment Type</td>
            <td class="value"><span style="background: #fef3c7; color: #92400e; padding: 3px 10px; border-radius: 12px; font-size: 12px; font-weight: 700;">${escapeHtml(lead.equipmentType)}</span></td>
          </tr>
          <tr>
            <td class="label">MC / DOT & Lanes</td>
            <td class="value" style="white-space: pre-wrap; font-family: monospace; font-size: 13px; color: #334155;">${escapeHtml(lead.messageNotes)}</td>
          </tr>
          <tr>
            <td class="label">Submitted At</td>
            <td class="value" style="color: #64748b; font-size: 13px;">${escapeHtml(lead.date)}</td>
          </tr>
        </table>

        <div style="text-align: center; margin-top: 24px;">
          <a href="tel:${escapeHtml(lead.phoneNumber)}" class="btn btn-call">📞 Call Carrier</a>
          <a href="mailto:${escapeHtml(lead.emailAddress)}?subject=Starling%20Dispatch%20-%20Your%207-Day%20Free%20Trial" class="btn btn-email">✉️ Reply by Email</a>
          <a href="${ssUrl}" target="_blank" class="btn btn-sheet">📊 Open Leads Sheet</a>
        </div>
      </div>
      <div class="footer">
        Automated lead delivery system · <a href="${CONFIG.WEBSITE_URL}" style="color: #64748b; text-decoration: none;">${CONFIG.COMPANY_NAME}</a>
      </div>
    </div>
  </body>
  </html>
  `;

  // Send the email via Google MailApp
  const mailOptions = {
    to: CONFIG.NOTIFICATION_EMAIL,
    subject: subject,
    body: plainTextBody,
    htmlBody: htmlBody
  };

  if (CONFIG.CC_EMAILS && CONFIG.CC_EMAILS.trim() !== "") {
    mailOptions.cc = CONFIG.CC_EMAILS.trim();
  }

  MailApp.sendEmail(mailOptions);
}

/**
 * Escapes HTML characters for email template safety
 */
function escapeHtml(text) {
  if (!text) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * OPTIONAL: Trigger handler if you connect this sheet to a Google Form response
 */
function onFormSubmit(e) {
  if (!e || !e.values) return;
  // e.values: [Timestamp, Company, Phone, Email, Truck, Notes]
  const vals = e.values;
  const lead = {
    date: vals[0] || new Date().toLocaleString(),
    companyName: vals[1] || "N/A",
    phoneNumber: vals[2] || "N/A",
    emailAddress: vals[3] || "N/A",
    equipmentType: vals[4] || "Not specified",
    messageNotes: vals[5] || "None"
  };
  try {
    sendLeadEmailNotification(lead);
  } catch (emailError) {
    Logger.log("Lead email notification failed.");
  }
  sendLeadWhatsAppNotification(lead);
  sendLeadTelegramNotification(lead);
}


/**
 * Optional owner-only WhatsApp lead alerts via the official Meta Cloud API.
 * Disabled until the owner completes setup; never store tokens in GitHub.
 * See WHATSAPP_SETUP_GUIDE.md for Script Properties and template details.
 */
function sendLeadWhatsAppNotification(lead) {
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty("WA_ENABLED") !== "true") return;
    const token = props.getProperty("WA_ACCESS_TOKEN");
    const sender = props.getProperty("WA_PHONE_NUMBER_ID");
    const recipient = (props.getProperty("WA_RECIPIENT") || "").replace(/^\+/, "");
    const version = props.getProperty("WA_GRAPH_VERSION") || "";
    const template = props.getProperty("WA_TEMPLATE_NAME") || "starling_new_carrier";
    const language = props.getProperty("WA_TEMPLATE_LANGUAGE") || "en_US";
    if (!token || !/^\d+$/.test(sender || "") || !/^[1-9]\d{7,14}$/.test(recipient) ||
        !/^v\d+\.\d+$/.test(version) || !/^[a-z0-9_]+$/.test(template)) {
      Logger.log("WhatsApp alert skipped: incomplete or invalid setup.");
      return;
    }

    // Public website endpoint: do not send alerts for empty or malformed leads.
    if (!lead.companyName || lead.companyName === "N/A" ||
        !/^[+()\d\s.-]{7,30}$/.test(String(lead.phoneNumber || "")) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(lead.emailAddress || ""))) {
      Logger.log("WhatsApp alert skipped: invalid required fields.");
      return;
    }

    // Daily safeguard against abusive submissions and unexpected messaging costs.
    // Counts send attempts, not deliveries; email and the sheet are unaffected.
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) {
      Logger.log("WhatsApp alert skipped: rate-limit lock unavailable.");
      return;
    }
    try {
      const day = Utilities.formatDate(new Date(), "UTC", "yyyy-MM-dd");
      const key = "WA_DAILY_COUNT";
      const saved = (props.getProperty(key) || "").split(":");
      const count = saved[0] === day ? Number(saved[1]) || 0 : 0;
      const configuredLimit = Number(props.getProperty("WA_DAILY_LIMIT") || "20");
      const limit = Number.isFinite(configuredLimit) ? Math.max(1, Math.min(100, Math.floor(configuredLimit))) : 20;
      if (count >= limit) {
        Logger.log("WhatsApp daily alert limit reached; lead remains in backup channels.");
        return;
      }
      props.setProperty(key, day + ":" + (count + 1));
    } finally {
      lock.releaseLock();
    }

    // The approved template has six positional body parameters. Clean whitespace
    // and bound lengths for template delivery. Complete original data stays in the sheet.
    function field(value, max) {
      const text = String(value || "Not provided").replace(/\s+/g, " ").trim() || "Not provided";
      return text.length > max ? text.slice(0, max - 1) + "…" : text;
    }
    const values = [
      field(lead.companyName, 100), field(lead.phoneNumber, 30),
      field(lead.emailAddress, 120), field(lead.equipmentType, 60),
      field(lead.messageNotes, 350), field(lead.date, 60)
    ];
    const payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "template",
      template: {
        name: template,
        language: { code: language },
        components: [{
          type: "body",
          parameters: values.map(function (value) {
            return { type: "text", text: value };
          })
        }]
      }
    };
    const response = UrlFetchApp.fetch("https://graph.facebook.com/" + version + "/" + sender + "/messages", {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + token },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const status = response.getResponseCode();
    // No personal data, credentials, or raw API response bodies in logs.
    if (status >= 200 && status < 300) {
      Logger.log("WhatsApp alert accepted by API; delivery not yet verified.");
    } else {
      Logger.log("WhatsApp alert rejected (HTTP " + status + "); lead retained in backup channels.");
    }
  } catch (error) {
    Logger.log("WhatsApp notification failed; check configuration and backup channels.");
  }
}


/**
 * Owner-only Telegram lead alerts. Disabled by default.
 * See TELEGRAM_SETUP_GUIDE.md. Never publish bot tokens or chat IDs.
 */
function telegramRequest_(token, method, payload) {
  // Only these two Telegram Bot API methods are used.
  if (!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token || "") ||
      ["getUpdates", "sendMessage"].indexOf(method) === -1) {
    throw new Error("Telegram configuration is incomplete.");
  }
  try {
    const response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/" + method, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const status = response.getResponseCode();
    if (status < 200 || status >= 300) {
      throw new Error("Telegram API request rejected.");
    }
    const result = JSON.parse(response.getContentText());
    if (!result.ok) throw new Error("Telegram API request rejected.");
    return result.result;
  } catch (err) {
    // Never return or log the URL, token, chat ID, API response or lead data.
    throw new Error("Telegram API request failed. Check private script properties and bot status.");
  }
}

/**
 * Link an owner-controlled PRIVATE chat using a one-time secret.
 * 1. Add TG_BOT_TOKEN and TG_SETUP_CODE in Script Properties.
 * 2. In Telegram, open your bot and send /start YOUR_PRIVATE_SETUP_CODE.
 * 3. Run linkTelegramChat in Apps Script. It never enables notifications.
 */
function linkTelegramChat() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("TG_BOT_TOKEN");
  const code = props.getProperty("TG_SETUP_CODE") || "";
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(code)) {
    throw new Error("Set a unique random TG_SETUP_CODE of 12–64 letters, digits, dashes or underscores.");
  }
  const updates = telegramRequest_(token, "getUpdates", {limit: 100, timeout: 0, allowed_updates: ["message"]});
  const ids = {};
  updates.forEach(function (update) {
    const msg = update.message;
    if (msg && msg.chat && msg.chat.type === "private" &&
        /^[1-9][0-9]*$/.test(String(msg.chat.id)) &&
        String(msg.text || "").trim() === "/start " + code) {
      ids[String(msg.chat.id)] = true;
    }
  });
  const matches = Object.keys(ids);
  if (matches.length !== 1) {
    throw new Error("No unique private chat matched. Send the exact /start code to your NEW bot and try again.");
  }
  // Disable delivery while setting or replacing the destination.
  props.setProperty("TG_ENABLED", "false");
  props.setProperty("TG_CHAT_ID", matches[0]);
  props.deleteProperty("TG_SETUP_CODE");
  Logger.log("Private Telegram chat linked. Run testTelegramNotification, then enable TG_ENABLED only after confirming receipt.");
}

function telegramSendLead_(lead, isTest) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("TG_BOT_TOKEN");
  const chat = props.getProperty("TG_CHAT_ID") || "";
  // Direct user chats use positive numeric IDs; exclude public channels/groups.
  if (!/^[1-9][0-9]*$/.test(chat)) throw new Error("Private Telegram chat is not linked.");
  function field(value, max) {
    const clean = String(value || "Not provided").trim() || "Not provided";
    // Bound all fields so the complete plain-text message remains within the
    // Telegram sendMessage limit. Full original details remain in Google Sheets.
    return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
  }
  const message = [
    isTest ? "STARLING DISPATCH — TEST ONLY" : "STARLING DISPATCH — NEW CARRIER APPLICATION",
    "",
    "Company / contact: " + field(lead.companyName, 150),
    "Phone: " + field(lead.phoneNumber, 45),
    "Email: " + field(lead.emailAddress, 180),
    "Equipment: " + field(lead.equipmentType, 100),
    "MC/DOT, lanes and notes: " + field(lead.messageNotes, 2800),
    "Submitted: " + field(lead.date, 80),
    "",
    isTest ? "Fictional example — no real carrier or application." :
      "Saved in your lead sheet. Check the sheet for complete details if a field is shortened."
  ].join("\n");
  // Plain text prevents submitted text from being interpreted as markup.
  telegramRequest_(token, "sendMessage", {
    chat_id: chat,
    text: message,
    link_preview_options: {is_disabled: true}
  });
}

/** Run manually before enabling, using fictional test data only. */
function testTelegramNotification() {
  telegramSendLead_({
    date: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "Asia/Karachi", "MMM dd, yyyy hh:mm a z"),
    companyName: "TEST Carrier (fictional)",
    phoneNumber: "+1 202 555 0142",
    emailAddress: "test@example.com",
    equipmentType: "Dry Van (53')",
    messageNotes: "TEST ONLY — MC/DOT and lane preferences; not an actual application."
  }, true);
  Logger.log("Test message accepted by Telegram. Check your own private bot conversation to confirm receipt.");
}

/** Runs after the lead is stored; never interrupts the email/Sheets workflow. */
function sendLeadTelegramNotification(lead) {
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty("TG_ENABLED") !== "true") return;
    if (!lead.companyName || lead.companyName === "N/A" ||
        !/^[+()\d\s.-]{7,45}$/.test(String(lead.phoneNumber || "")) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(lead.emailAddress || ""))) {
      Logger.log("Telegram alert skipped: invalid required lead fields.");
      return;
    }
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) {
      Logger.log("Telegram alert skipped: safeguard lock unavailable; check the lead sheet.");
      return;
    }
    try {
      const day = Utilities.formatDate(new Date(), "UTC", "yyyy-MM-dd");
      const key = "TG_DAILY_COUNT";
      const previous = (props.getProperty(key) || "").split(":");
      const count = previous[0] === day ? Number(previous[1]) || 0 : 0;
      const configured = Number(props.getProperty("TG_DAILY_LIMIT") || "50");
      const limit = Number.isFinite(configured) ? Math.max(1, Math.min(200, Math.floor(configured))) : 50;
      if (count >= limit) {
        Logger.log("Telegram daily alert limit reached. Check email and the lead sheet for additional applications.");
        return;
      }
      props.setProperty(key, day + ":" + (count + 1));
    } finally {
      lock.releaseLock();
    }
    telegramSendLead_(lead, false);
    Logger.log("Telegram alert accepted. Lead is stored in Google Sheets.");
  } catch (err) {
    Logger.log("Telegram notification failed. Lead is retained in backup channels; check private setup.");
  }
}
/** Preserve applicant text as literal values, including leading phone-number plus signs. */
function sheetSafeText_(value) {
  const text = String(value == null ? "" : value);
  return /^[=+\-@]/.test(text.trimStart()) ? "'" + text : text;
}

/** Verify that the private destination is the expected lead sheet before deployment. */
function verifyLeadSheet() {
  const sheet = getSpreadsheet().getSheetByName(CONFIG.SHEET_NAME);
  const expected = ["Submission Date / Time", "Company / Contact Name", "Phone Number", "Email Address", "Equipment Type", "MC/DOT & Operating Lanes / Notes", "Status"];
  if (!sheet || JSON.stringify(sheet.getRange(1,1,1,7).getValues()[0]) !== JSON.stringify(expected)) throw new Error("Lead sheet headers do not match the expected configuration.");
  Logger.log("Lead sheet is accessible and all seven headers match.");
}
