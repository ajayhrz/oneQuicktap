# Quick Tap (`oneQuicktap`)

Luxury **Black & Metallic Gold** digital NFC smart card studio built with pure HTML, CSS, and JavaScript.

**Live App:** https://ajayhrz.github.io/oneQuicktap/

## Features
- **Login & Register Gate**: Account registration (name, username, mobile number, email, salted SHA-256 hashed password) and per-user isolated card storage (local browser mode).
- **Profile & Brand Customization**: Upload profile picture, edit alias & name, short bio, activation toggle, custom browser tab title, custom footer logo, and favicon.
- **8 Link Types**: URL, UPI Payment, Google Review & Feedback Helper, Phone, Email, SMS, vCard (`.vcf`), and Video (YouTube/Vimeo/MP4 embed) — with drag-and-drop reordering and live click analytics.
- **Google Review & Feedback Helper**: Policy-safe 1–5★ rating flow with private feedback (WhatsApp/Email) + always-available Google Review link for 1–3★, and editable category-specific review prompt ideas (Food, Clothing, Salon, Electronics, Clinic, Gym, Hotel, Education, Auto, Real Estate, General) for 4–5★.
- **Multi-App UPI Payments**: Universal `upi://pay` plus direct launch buttons for Google Pay, PhonePe, and Paytm with optional amount and live scannable UPI QR code.
- **Design Studio**: 5 preset templates, Solid / Gradient / Image backgrounds, avatar shapes, 8 group border styles, 12 button styles, live color pickers, and sticky mobile preview.
- **Share & NFC Tools**: Offline pure-JS QR code generator (`Classic Black` & `Luxury Gold`), Web NFC tag writer (Android Chrome over HTTPS), JSON backup/import, and standalone single-file HTML card export.

## Free Google Sheets Database Setup (2 Minutes)
1. Create a new Google Sheet (e.g. **QuickTap Database**).
2. Open **Extensions → Apps Script**.
3. Replace the default code in `Code.gs` with the contents of [`google-apps-script/Code.gs`](google-apps-script/Code.gs).
4. Click **Deploy → New deployment → Web app**:
   - **Execute as:** Me
   - **Who has access:** Anyone
5. Copy the Web App URL (ends in `/exec`) and paste it into `js/config.js`:
   ```js
   SHEET_API_URL: 'https://script.google.com/macros/s/YOUR_ID/exec',
   ```
6. Commit & push — **Register**, **Login** (on any phone/laptop), **Cloud Card Sync**, and direct **Public NFC Card Links** (`https://ajayhrz.github.io/oneQuicktap/?u=<username>`) go live immediately!
