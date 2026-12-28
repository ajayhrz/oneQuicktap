/**
 * Quick Tap (oneQuicktap) — Google Sheets Backend (Apps Script Web App)
 *
 * SETUP:
 * 1. Create a new Google Sheet (e.g. "QuickTap Database").
 * 2. Open Extensions -> Apps Script.
 * 3. Delete any code in Code.gs and paste this entire file.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Click Deploy, authorize permissions, and copy the Web App URL (ends in /exec).
 * 6. Paste that URL into js/config.js -> SHEET_API_URL (or send it to your developer).
 */

var USERS_SHEET = 'Users';
var CARDS_SHEET = 'Cards';

function getOrCreateSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9_-]/g, '');
}

function normalizeDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function sha256Hex(str) {
  var raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    str,
    Utilities.Charset.UTF_8
  );
  return raw
    .map(function (b) {
      var v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    })
    .join('');
}

function findUserRow(sheet, identifier) {
  var values = sheet.getDataRange().getValues();
  var idRaw = String(identifier || '').trim().toLowerCase();
  var idNoAt = idRaw.replace(/^@/, '');
  var idDigits = normalizeDigits(idRaw);

  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var username = String(row[0] || '').trim().toLowerCase();
    var mobile = String(row[2] || '').trim();
    var mobileDigits = normalizeDigits(mobile);
    var email = String(row[3] || '').trim().toLowerCase();

    var mobileMatch =
      idDigits.length >= 10 &&
      (mobileDigits === idDigits ||
        mobileDigits.slice(-10) === idDigits.slice(-10));

    if (username === idNoAt || email === idRaw || mobileMatch) {
      return {
        rowIndex: i + 1,
        username: String(row[0] || ''),
        name: String(row[1] || ''),
        mobile: mobile,
        email: String(row[3] || ''),
        salt: String(row[4] || ''),
        passwordHash: String(row[5] || ''),
        createdAt: String(row[6] || ''),
      };
    }
  }
  return null;
}

function readCardJson(username) {
  var clean = normalizeUsername(username);
  if (!clean) return null;
  var sheet = getOrCreateSheet(CARDS_SHEET, ['username', 'cardJson', 'updatedAt']);
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (normalizeUsername(values[i][0]) === clean) {
      try {
        return JSON.parse(String(values[i][1] || '{}'));
      } catch (err) {
        return null;
      }
    }
  }
  return null;
}

function saveCardJson(username, cardObj) {
  var clean = normalizeUsername(username);
  if (!clean || !cardObj) return false;
  var json = JSON.stringify(cardObj);
  // Google Sheets single cell limit is 50,000 chars
  if (json.length > 48000) {
    throw new Error('Card data is too large for a single Google Sheet cell. Use smaller images or image URLs.');
  }
  var sheet = getOrCreateSheet(CARDS_SHEET, ['username', 'cardJson', 'updatedAt']);
  var values = sheet.getDataRange().getValues();
  var now = new Date().toISOString();
  for (var i = 1; i < values.length; i++) {
    if (normalizeUsername(values[i][0]) === clean) {
      sheet.getRange(i + 1, 2, 1, 2).setValues([[json, now]]);
      return true;
    }
  }
  sheet.appendRow([clean, json, now]);
  return true;
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'health';
    if (action === 'health') {
      return jsonOut({ ok: true, service: 'Quick Tap Google Sheets Backend' });
    }
    if (action === 'getCard') {
      var u = (e && e.parameter && e.parameter.u) || '';
      var card = readCardJson(u);
      if (!card) {
        return jsonOut({ ok: false, error: 'Card not found for @' + normalizeUsername(u) });
      }
      return jsonOut({ ok: true, card: card });
    }
    return jsonOut({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err.message || err) });
  }
}

function createSessionToken(username) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('tok:' + token, normalizeUsername(username));
  return token;
}

function verifySessionToken(username, token) {
  if (!username || !token) return false;
  var saved = PropertiesService.getScriptProperties().getProperty('tok:' + String(token));
  return saved === normalizeUsername(username);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = body.action || '';
    var usersSheet = getOrCreateSheet(USERS_SHEET, [
      'username',
      'name',
      'mobile',
      'email',
      'salt',
      'passwordHash',
      'createdAt',
    ]);

    if (action === 'register') {
      var name = String(body.name || '').trim();
      var username = normalizeUsername(body.username);
      var mobile = String(body.mobile || '').trim();
      var digits = normalizeDigits(mobile);
      var email = String(body.email || '').trim().toLowerCase();
      var password = String(body.password || '');

      if (name.length < 2) return jsonOut({ ok: false, error: 'Please enter your full name.' });
      if (username.length < 3) return jsonOut({ ok: false, error: 'Username must be at least 3 characters.' });
      if (digits.length < 10) return jsonOut({ ok: false, error: 'Please enter a valid mobile number (at least 10 digits).' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonOut({ ok: false, error: 'Please enter a valid email address.' });
      if (password.length < 6) return jsonOut({ ok: false, error: 'Password must be at least 6 characters.' });

      if (findUserRow(usersSheet, username)) {
        return jsonOut({ ok: false, error: 'That username is already taken. Please choose another.' });
      }
      if (findUserRow(usersSheet, email)) {
        return jsonOut({ ok: false, error: 'An account with this email already exists. Please login instead.' });
      }

      var salt = Utilities.getUuid().replace(/-/g, '');
      var passwordHash = sha256Hex(salt + ':' + password);
      var createdAt = new Date().toISOString();

      usersSheet.appendRow([username, name, mobile, email, salt, passwordHash, createdAt]);
      var regToken = createSessionToken(username);

      return jsonOut({
        ok: true,
        sessionToken: regToken,
        user: {
          username: username,
          name: name,
          mobile: mobile,
          email: email,
          createdAt: createdAt,
        },
      });
    }

    if (action === 'login') {
      var identifier = String(body.identifier || '').trim();
      var pwd = String(body.password || '');
      if (!identifier) return jsonOut({ ok: false, error: 'Please enter your username, email, or mobile number.' });
      if (!pwd) return jsonOut({ ok: false, error: 'Please enter your password.' });

      var found = findUserRow(usersSheet, identifier);
      if (!found) {
        return jsonOut({ ok: false, error: 'Account not found. Please check your username or register first.' });
      }

      var candidate = sha256Hex(found.salt + ':' + pwd);
      if (candidate !== found.passwordHash) {
        return jsonOut({ ok: false, error: 'Incorrect password. Please try again.' });
      }

      var card = readCardJson(found.username);
      var loginToken = createSessionToken(found.username);
      return jsonOut({
        ok: true,
        sessionToken: loginToken,
        user: {
          username: found.username,
          name: found.name,
          mobile: found.mobile,
          email: found.email,
          createdAt: found.createdAt,
        },
        card: card,
      });
    }

    if (action === 'saveCard') {
      var ownerUser = String(body.username || '').trim();
      var sessionToken = String(body.sessionToken || '');
      var cardData = body.card;
      if (!ownerUser || !cardData) {
        return jsonOut({ ok: false, error: 'Missing username or card data.' });
      }
      if (!verifySessionToken(ownerUser, sessionToken)) {
        return jsonOut({ ok: false, error: 'Unauthorized card update. Please login again.' });
      }
      saveCardJson(ownerUser, cardData);
      return jsonOut({ ok: true });
    }

    if (action === 'logout') {
      var tok = String(body.sessionToken || '');
      if (tok) PropertiesService.getScriptProperties().deleteProperty('tok:' + tok);
      return jsonOut({ ok: true });
    }

    if (action === 'scanCard') {
      var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
      if (!apiKey) return jsonOut({ ok: false, error: 'GEMINI_API_KEY not configured in Script Properties.' });
      var imgBase64 = String(body.imageBase64 || '');
      if (!imgBase64) return jsonOut({ ok: false, error: 'Missing imageBase64.' });
      var mime = String(body.mimeType || 'image/jpeg');
      var payload = {
        contents: [
          {
            parts: [
              {
                text:
                  'Extract the contact details from this business card image. Return ONLY clean plain text lines (Name, Company, Mobile Numbers, Email, Website/Address) with no markdown or extra commentary.'
              },
              { inline_data: { mime_type: mime, data: imgBase64 } }
            ]
          }
        ]
      };
      var resp = UrlFetchApp.fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(apiKey),
        {
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify(payload),
          muteHttpExceptions: true
        }
      );
      var data = JSON.parse(resp.getContentText() || '{}');
      var text =
        (data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts &&
          data.candidates[0].content.parts[0] &&
          data.candidates[0].content.parts[0].text) ||
        '';
      if (!text) return jsonOut({ ok: false, error: (data.error && data.error.message) || 'AI extraction failed.' });
      return jsonOut({ ok: true, text: text.trim() });
    }

    return jsonOut({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}
