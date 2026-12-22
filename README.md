# Quick Tap (`oneQuicktap`)

Luxury **Black & Metallic Gold** digital NFC smart card studio built with pure HTML, CSS, and JavaScript.

**Live App:** https://ajayhrz.github.io/oneQuicktap/

## Features
- **Login & Register Gate**: Account registration (name, username, mobile number, email, salted SHA-256 hashed password) and per-user isolated card storage (local browser mode).
- **Profile & Brand Customization**: Upload profile picture, edit alias & name, short bio, activation toggle, custom browser tab title, custom footer logo, and favicon.
- **8 Link Types**: URL, Wi-Fi Connect, UPI Payment, Phone, Email, SMS, vCard (`.vcf`), and Video (YouTube/Vimeo/MP4 embed) — with drag-and-drop reordering and live click analytics.
- **Wi-Fi Connect (Private by Default)**: Password hidden from visitors by default (`Protected (Hidden)`), standard ISO/IEC 18004 `WIFI:` QR code, and downloadable Apple iOS/macOS `.mobileconfig` auto-join profile.
- **Multi-App UPI Payments**: Universal `upi://pay` plus direct launch buttons for Google Pay, PhonePe, and Paytm with optional amount and live scannable UPI QR code.
- **Design Studio**: 5 preset templates, Solid / Gradient / Image backgrounds, avatar shapes, 8 group border styles, 12 button styles, live color pickers, and sticky mobile preview.
- **Share & NFC Tools**: Offline pure-JS QR code generator (`Classic Black` & `Luxury Gold`), Web NFC tag writer (Android Chrome over HTTPS), JSON backup/import, and standalone single-file HTML card export.

> **Note:** Auth and profile storage currently run in local browser mode (`localStorage` with salted SHA-256 password hashes). For multi-device cloud sync, connect Firebase Auth + Cloud Firestore or Supabase.
