/**
 * Secret Gift Exchange: email relay for Google Apps Script.
 *
 * Setup (details in README.md):
 *  1. Paste this file into a new project at https://script.google.com
 *  2. Project Settings → Script properties → add TOKEN = <a long random secret>
 *  3. Run `authorize` once and allow Gmail access
 *  4. Deploy → New deployment → Web app; Execute as: Me; Who has access: Anyone
 *  5. Paste the Web app URL and the TOKEN into the app's "Email setup" tab
 */

// Handles requests from the app: { token, action: 'ping' | 'send', ... }
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || data.token !== token) return reply({ ok: false, error: 'Wrong or missing access token.' });

    if (data.action === 'ping') {
      return reply({ ok: true, quota: MailApp.getRemainingDailyQuota() });
    }

    if (data.action === 'send') {
      const to = String(data.to || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return reply({ ok: false, error: 'Invalid email address.' });

      const giver = clean(data.giverName);
      const receiver = clean(data.receiverName);
      const eventName = clean(data.eventName) || 'Gift Exchange';
      if (!giver || !receiver) return reply({ ok: false, error: 'Missing giver or receiver name.' });

      MailApp.sendEmail({
        to: to,
        subject: (data.test ? '[TEST] ' : '') + eventName + ': your secret gift match 🎁',
        body: textBody(giver, receiver, eventName),
        htmlBody: htmlBody(giver, receiver, eventName),
        name: eventName,
      });
      return reply({ ok: true, quota: MailApp.getRemainingDailyQuota() });
    }

    return reply({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    return reply({ ok: false, error: String((err && err.message) || err) });
  }
}

// Lets you open the URL in a browser to confirm the deployment works.
function doGet() {
  return reply({ ok: true, message: 'Gift exchange relay is running.' });
}

// Run once from the editor to grant Gmail permission.
function authorize() {
  Logger.log('Emails left today: ' + MailApp.getRemainingDailyQuota());
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Single-line, length-limited text so the endpoint can't be abused for arbitrary content.
function clean(s) {
  return String(s || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100);
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Keep wording in sync with buildEmail() in draw.js.
function textBody(giver, receiver, eventName) {
  return 'Hi ' + giver + ',\n\n' +
    'The names have been drawn for ' + eventName + "! You'll be giving a present to:\n\n" +
    '    ' + receiver + '\n\n' +
    "Keep it a secret. They don't know it's you. 🤫\n\n" +
    'Happy gifting!';
}

function htmlBody(giver, receiver, eventName) {
  return '<div style="font-family:Arial,sans-serif;font-size:16px;color:#1f2937;max-width:480px">' +
    '<p>Hi ' + esc(giver) + ',</p>' +
    '<p>The names have been drawn for <strong>' + esc(eventName) + "</strong>! You'll be giving a present to:</p>" +
    '<p style="font-size:24px;font-weight:bold;color:#b91c1c;background:#fef2f2;border-radius:8px;padding:16px;text-align:center">🎁 ' +
    esc(receiver) + '</p>' +
    "<p>Keep it a secret. They don't know it's you. 🤫</p>" +
    '<p>Happy gifting!</p></div>';
}
