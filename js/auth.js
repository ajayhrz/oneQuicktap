/*
 * Quick Tap — Local Authentication & Per-User Account Store
 * Stores salted SHA-256 password hashes (never plaintext passwords) in localStorage.
 * Note: For multi-device / cloud production auth, replace this adapter with Firebase Auth or Supabase.
 */
(function (global) {
  'use strict';

  const USERS_KEY = 'quicktap_users_v1';
  const SESSION_KEY = 'quicktap_session_v1';
  const SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

  // Pure-JS FIPS 180-4 SHA-256 fallback for non-secure contexts (e.g. file://)
  function sha256Fallback(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    const lengthProperty = 'length';
    let i, j;
    let result = '';
    const words = [];
    const bytes = Array.from(new TextEncoder().encode(ascii));
    const bitLength = bytes.length * 8;
    const hash = (sha256Fallback.h = sha256Fallback.h || []);
    const k = (sha256Fallback.k = sha256Fallback.k || []);
    let primeCounter = k[lengthProperty];
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    for (i = 0; i < bytes.length; i++) {
      j = bytes[i];
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = (bitLength / maxWord) | 0;
    words[words.length] = bitLength;
    const h = hash.slice(0, 8);
    for (j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = h.slice(0);
      for (i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = h[0], e = h[4];
        const temp1 =
          h[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & h[5]) ^ (~e & h[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
        h[7] = h[6]; h[6] = h[5]; h[5] = h[4];
        h[4] = (h[3] + temp1) | 0;
        h[3] = h[2]; h[2] = h[1]; h[1] = h[0];
        h[0] = (temp1 + temp2) | 0;
      }
      for (i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        const b = (h[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function randomSalt() {
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const arr = new Uint8Array(16);
      global.crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  async function hashPassword(password, salt) {
    const input = `${salt}:${password}`;
    if (global.crypto && global.crypto.subtle && typeof global.crypto.subtle.digest === 'function') {
      try {
        const buf = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
        return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
      } catch {
        return sha256Fallback(input);
      }
    }
    return sha256Fallback(input);
  }

  function readUsers() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function writeUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }

  function getSheetUrl() {
    const fromCfg = (global.QuickTapConfig && global.QuickTapConfig.SHEET_API_URL) || '';
    const fromLocal = (() => {
      try { return localStorage.getItem('quicktap_sheet_api_url') || ''; } catch { return ''; }
    })();
    return String(fromCfg || fromLocal || '').trim();
  }

  function isCloudEnabled() {
    const url = getSheetUrl();
    return /^https:\/\/script\.google\.com\/macros\/s\//i.test(url);
  }

  async function postToSheet(payload) {
    const url = getSheetUrl();
    if (!url) return { ok: false, error: 'Google Sheet URL is not configured.' };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight on Apps Script
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Network error (' + res.status + ')');
    return await res.json();
  }

  function readSessionRaw() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function getSession() {
    const sess = readSessionRaw();
    if (!sess || !sess.username) return null;
    if (sess.loggedInAt && Date.now() - sess.loggedInAt >= SESSION_MAX_AGE_MS) {
      logout();
      return null;
    }
    if (isCloudEnabled() && sess.user && sess.sessionToken) {
      return sanitizeUser(sess.user);
    }
    const user = readUsers().find((u) => u.username === sess.username);
    return user ? sanitizeUser(user) : null;
  }

  function sanitizeUser(u) {
    return {
      username: u.username,
      name: u.name,
      mobile: u.mobile,
      email: u.email,
      createdAt: u.createdAt,
    };
  }

  function setSession(userObj, sessionToken) {
    const u = typeof userObj === 'string' ? { username: userObj } : sanitizeUser(userObj);
    const token = sessionToken || ('local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        username: u.username,
        user: u,
        sessionToken: token,
        loggedInAt: Date.now(),
      })
    );
  }

  function getSessionToken() {
    const sess = readSessionRaw();
    return (sess && sess.sessionToken) || '';
  }

  function slimCardForSheet(cardState) {
    const copy = JSON.parse(JSON.stringify(cardState || {}));
    // Google Sheets has a 50,000-character per-cell limit; keep large base64 images trimmed only if needed
    let str = JSON.stringify(copy);
    if (str.length > 46000 && copy.design && String(copy.design.bgImage || '').startsWith('data:')) {
      copy.design.bgImage = '';
      str = JSON.stringify(copy);
    }
    if (str.length > 46000 && copy.brand && String(copy.brand.customLogoImage || '').startsWith('data:')) {
      copy.brand.customLogoImage = '';
      str = JSON.stringify(copy);
    }
    if (str.length > 46000 && copy.brand && String(copy.brand.customIconImage || '').startsWith('data:')) {
      copy.brand.customIconImage = '';
      str = JSON.stringify(copy);
    }
    if (str.length > 46000 && copy.profile && String(copy.profile.avatar || '').startsWith('data:')) {
      copy.profile.avatar = '';
    }
    return copy;
  }

  async function saveCardToCloud(username, cardState) {
    if (!isCloudEnabled()) return { ok: false, skipped: true };
    const sessionToken = getSessionToken();
    if (!sessionToken || !username) return { ok: false, error: 'Not signed in.' };
    try {
      return await postToSheet({
        action: 'saveCard',
        username: normalizeUsername(username),
        sessionToken,
        card: slimCardForSheet(cardState),
      });
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  }

  async function fetchPublicCard(username) {
    if (!isCloudEnabled()) return { ok: false, error: 'Cloud database not connected yet.' };
    const clean = normalizeUsername(username);
    if (!clean) return { ok: false, error: 'Invalid card username.' };
    try {
      const url = `${getSheetUrl()}?action=getCard&u=${encodeURIComponent(clean)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Network error (' + res.status + ')');
      return await res.json();
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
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

  async function register({ name, username, mobile, email, password, confirmPassword }) {
    const cleanName = String(name || '').trim();
    const cleanUser = normalizeUsername(username);
    const cleanMobile = String(mobile || '').trim();
    const digits = normalizeDigits(cleanMobile);
    const cleanEmail = String(email || '').trim().toLowerCase();
    const pwd = String(password || '');
    const confirm = String(confirmPassword ?? pwd);

    if (!cleanName || cleanName.length < 2) return { ok: false, error: 'Please enter your full name.' };
    if (!cleanUser || cleanUser.length < 3) return { ok: false, error: 'Username must be at least 3 characters (letters, numbers, - or _).' };
    if (digits.length < 10) return { ok: false, error: 'Please enter a valid mobile number (at least 10 digits).' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return { ok: false, error: 'Please enter a valid email address.' };
    if (pwd.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
    if (pwd !== confirm) return { ok: false, error: 'Passwords do not match.' };

    if (isCloudEnabled()) {
      try {
        const res = await postToSheet({
          action: 'register',
          name: cleanName,
          username: cleanUser,
          mobile: cleanMobile,
          email: cleanEmail,
          password: pwd,
        });
        if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'Registration failed.' };
        setSession(res.user, res.sessionToken);
        return { ok: true, user: sanitizeUser(res.user), cloud: true };
      } catch (err) {
        return { ok: false, error: 'Could not reach Google Sheet database: ' + (err.message || err) };
      }
    }

    const users = readUsers();
    if (users.some((u) => u.username === cleanUser)) {
      return { ok: false, error: 'That username is already taken. Please choose another.' };
    }
    if (users.some((u) => u.email === cleanEmail)) {
      return { ok: false, error: 'An account with this email already exists. Please login instead.' };
    }

    const salt = randomSalt();
    const passwordHash = await hashPassword(pwd, salt);
    const newUser = {
      username: cleanUser,
      name: cleanName,
      mobile: cleanMobile,
      mobileDigits: digits,
      email: cleanEmail,
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    users.push(newUser);
    writeUsers(users);
    setSession(cleanUser);
    return { ok: true, user: sanitizeUser(newUser) };
  }

  async function login({ identifier, password }) {
    const idRaw = String(identifier || '').trim().toLowerCase();
    const idDigits = normalizeDigits(idRaw);
    const pwd = String(password || '');

    if (!idRaw) return { ok: false, error: 'Please enter your username, email, or mobile number.' };
    if (!pwd) return { ok: false, error: 'Please enter your password.' };

    if (isCloudEnabled()) {
      try {
        const res = await postToSheet({
          action: 'login',
          identifier: idRaw,
          password: pwd,
        });
        if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'Login failed.' };
        setSession(res.user, res.sessionToken);
        return { ok: true, user: sanitizeUser(res.user), card: res.card || null, cloud: true };
      } catch (err) {
        return { ok: false, error: 'Could not reach Google Sheet database: ' + (err.message || err) };
      }
    }

    const users = readUsers();
    const user = users.find(
      (u) =>
        u.username === idRaw.replace(/^@/, '') ||
        u.email === idRaw ||
        (idDigits.length >= 10 &&
          (u.mobileDigits === idDigits || u.mobileDigits.slice(-10) === idDigits.slice(-10)))
    );
    if (!user) return { ok: false, error: 'Account not found. Please check your username or register first.' };

    const candidate = await hashPassword(pwd, user.salt);
    if (candidate !== user.passwordHash) {
      return { ok: false, error: 'Incorrect password. Please try again.' };
    }

    setSession(user.username);
    return { ok: true, user: sanitizeUser(user) };
  }

  function logout() {
    const tok = getSessionToken();
    if (isCloudEnabled() && tok) {
      postToSheet({ action: 'logout', sessionToken: tok }).catch(() => {});
    }
    localStorage.removeItem(SESSION_KEY);
  }

  function userStateKey(username) {
    return `quicktap_nfc_user_${normalizeUsername(username)}`;
  }

  function hasAnyUsers() {
    return readUsers().length > 0;
  }

  global.QuickTapAuth = {
    USERS_KEY,
    SESSION_KEY,
    SESSION_MAX_AGE_MS,
    readSessionRaw,
    getSheetUrl,
    isCloudEnabled,
    getSession,
    register,
    login,
    logout,
    saveCardToCloud,
    fetchPublicCard,
    normalizeUsername,
    userStateKey,
    hasAnyUsers,
  };
})(window);
