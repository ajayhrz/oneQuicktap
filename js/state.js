/*
 * Quick Tap — Data model, persistence, presets, Wi-Fi/UPI/vCard builders & i18n
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'quicktap_nfc_state_v1';

  const DEFAULT_DESIGN = {
    template: 'quicktap-gold',
    bgType: 'solid', // 'solid' | 'gradient' | 'image'
    bgColor: '#000000',
    bgGradientStart: '#050505',
    bgGradientEnd: '#2b2108',
    bgGradientAngle: 145,
    bgImage: '',
    bgOverlay: 0.45,
    avatarShape: 'circle', // 'square' | 'rounded' | 'circle'
    avatarBorderColor: '#d4af37',
    nameColor: '#d4af37',
    descriptionColor: '#d4af37',
    groupTextColor: '#d4af37',
    groupBorderColor: '#d4af37',
    groupAlign: 'left', // 'left' | 'center' | 'right'
    groupBorderStyle: 'underline', // 'none' | 'underline' | 'overline' | 'both' | 'left' | 'right' | 'box' | 'pill'
    linkTextColor: '#d4af37',
    linkIconColor: '#000000',
    linkButtonColor: '#ffffff',
    linkWidth: 'xl', // 's' | 'm' | 'l' | 'xl' | '2xl'
    linkAlign: 'left', // 'left' | 'center' | 'right'
    linkIconPosition: 'left', // 'left' | 'right'
    linkStyle: 'solid-rounded', // 12 styles: {solid|outline|shadow|glass}-{sharp|rounded|pill}
  };

  const DESIGN_TEMPLATES = [
    {
      id: 'quicktap-gold',
      label: 'Quick Tap Gold',
      design: { ...DEFAULT_DESIGN },
    },
    {
      id: 'obsidian-stealth',
      label: 'Obsidian Stealth',
      design: {
        ...DEFAULT_DESIGN,
        template: 'obsidian-stealth',
        bgType: 'gradient',
        bgGradientStart: '#050505',
        bgGradientEnd: '#1b1710',
        bgGradientAngle: 160,
        linkButtonColor: '#121215',
        linkTextColor: '#f3d473',
        linkIconColor: '#d4af37',
        linkStyle: 'outline-rounded',
        groupBorderStyle: 'underline',
      },
    },
    {
      id: 'champagne-luxe',
      label: 'Champagne Luxe',
      design: {
        ...DEFAULT_DESIGN,
        template: 'champagne-luxe',
        bgType: 'gradient',
        bgGradientStart: '#14110b',
        bgGradientEnd: '#3b2d0d',
        bgGradientAngle: 135,
        nameColor: '#f8e3a1',
        descriptionColor: '#e2c574',
        groupTextColor: '#f8e3a1',
        groupBorderColor: '#d4af37',
        linkButtonColor: '#d4af37',
        linkTextColor: '#0b0b0c',
        linkIconColor: '#0b0b0c',
        linkStyle: 'shadow-pill',
      },
    },
    {
      id: 'brushed-bronze',
      label: 'Brushed Bronze',
      design: {
        ...DEFAULT_DESIGN,
        template: 'brushed-bronze',
        bgType: 'gradient',
        bgGradientStart: '#09090b',
        bgGradientEnd: '#2c1f14',
        bgGradientAngle: 180,
        avatarShape: 'rounded',
        nameColor: '#eab676',
        descriptionColor: '#d7a86e',
        groupTextColor: '#eab676',
        groupBorderColor: '#a67c00',
        linkButtonColor: '#181411',
        linkTextColor: '#f6d4a8',
        linkIconColor: '#eab676',
        linkStyle: 'glass-rounded',
        groupAlign: 'center',
        groupBorderStyle: 'both',
      },
    },
    {
      id: 'classic-light',
      label: 'Ivory & Gold',
      design: {
        ...DEFAULT_DESIGN,
        template: 'classic-light',
        bgType: 'solid',
        bgColor: '#f8f6f0',
        nameColor: '#141414',
        descriptionColor: '#66521b',
        groupTextColor: '#8d6c14',
        groupBorderColor: '#d4af37',
        linkButtonColor: '#111113',
        linkTextColor: '#f3d473',
        linkIconColor: '#d4af37',
        linkStyle: 'solid-pill',
      },
    },
  ];

  function uid(prefix) {
    return `${prefix || 'id'}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
  }

  function createDefaultState() {
    return {
      profile: {
        avatar: '',
        alias: 'ajay-mishra',
        name: 'Ajay Mishra',
        showDescription: true,
        description: 'Founder • Quick Tap NFC Smart Cards',
        enabled: true,
      },
      brand: {
        customTitleEnabled: true,
        customTitle: 'Ajay Mishra - Quick Tap',
        customLogoEnabled: true,
        customLogoText: 'Quick Tap',
        customLogoImage: '',
        customIconEnabled: false,
        customIconImage: '',
      },
      groups: [
        {
          id: 'grp_main',
          name: 'Group 1',
          links: [
            {
              id: 'lnk_quicktap',
              type: 'url',
              title: 'Quicktap',
              url: 'https://ajayhrz.github.io/quicktap/#checkout',
              enabled: true,
              clicks: 14,
              clickLog: [],
            },
            {
              id: 'lnk_whatsapp',
              type: 'url',
              title: 'whatsapp',
              url: 'https://wa.me/916394254064?s=p',
              enabled: true,
              clicks: 28,
              clickLog: [],
            },
            {
              id: 'lnk_instagram',
              type: 'url',
              title: 'instagram',
              url: 'https://www.instagram.com/skilltohiresolutions?knvt=ZGRvcnNwZ3NoZ2k%3D&utm_source=qr',
              enabled: true,
              clicks: 19,
              clickLog: [],
            },
            {
              id: 'lnk_youtube',
              type: 'url',
              title: 'Youtube',
              url: 'https://youtube.com/@ajaymishra9278?si=fmEZ4A6nvPMk2-uH',
              enabled: true,
              clicks: 11,
              clickLog: [],
            },
            {
              id: 'lnk_linkedin',
              type: 'url',
              title: 'Linkdin',
              url: 'https://www.linkedin.com/in/ajaymishra-sdet/',
              enabled: true,
              clicks: 16,
              clickLog: [],
            },
            {
              id: 'lnk_catalog',
              type: 'url',
              title: 'Catalog',
              url: 'https://drive.google.com/file/d/1YAF9lwKNlPlx27cWYq_UGXaERefYY-9m/view?usp=drive_link',
              enabled: true,
              clicks: 9,
              clickLog: [],
            },
            {
              id: 'lnk_phone',
              type: 'phone',
              title: 'AJAY MISHRA',
              phone: '+916394254064',
              enabled: true,
              clicks: 22,
              clickLog: [],
            },
          ],
        },
        {
          id: 'grp_payment',
          name: 'Payment Option',
          links: [
            {
              id: 'lnk_upi',
              type: 'upi',
              title: 'Pay upi',
              upiId: '6394254064@ybl',
              payeeName: 'Ajay Mishra',
              amount: '',
              note: 'Quick Tap Payment',
              enabled: true,
              clicks: 31,
              clickLog: [],
            },
          ],
        },
        {
          id: 'grp_wifi',
          name: 'Wi-Fi Access',
          links: [
            {
              id: 'lnk_wifi',
              type: 'wifi',
              title: 'Connect Wi-Fi',
              ssid: 'QuickTap_Guest',
              password: '',
              encryption: 'WPA',
              hidden: false,
              hidePassword: true,
              enabled: true,
              clicks: 12,
              clickLog: [],
            },
          ],
        },
      ],
      design: { ...DEFAULT_DESIGN },
      shareBaseUrl: 'https://ajayhrz.github.io/oneQuicktap',
      qrStyle: 'classic', // 'classic' | 'gold'
      language: 'en',
      updatedAt: Date.now(),
    };
  }

  function createStateForUser(user) {
    if (!user) return createDefaultState();
    const digits = String(user.mobile || '').replace(/\D/g, '').slice(-10);
    return {
      profile: {
        avatar: '',
        alias: user.username || 'quicktap-user',
        name: user.name || 'Quick Tap User',
        showDescription: true,
        description: 'Quick Tap NFC Digital Card',
        enabled: true,
      },
      brand: {
        customTitleEnabled: true,
        customTitle: `${user.name || 'Quick Tap'} - Quick Tap`,
        customLogoEnabled: true,
        customLogoText: 'Quick Tap',
        customLogoImage: '',
        customIconEnabled: false,
        customIconImage: '',
      },
      groups: [
        {
          id: uid('grp'),
          name: 'Connect & Contact',
          links: [
            {
              id: uid('lnk'),
              type: 'phone',
              title: `Call ${user.name || 'Me'}`,
              phone: user.mobile || '',
              enabled: true,
              clicks: 0,
              clickLog: [],
            },
            {
              id: uid('lnk'),
              type: 'email',
              title: 'Email Me',
              email: user.email || '',
              subject: 'Hello from Quick Tap',
              enabled: true,
              clicks: 0,
              clickLog: [],
            },
            ...(digits.length >= 10
              ? [{
                  id: uid('lnk'),
                  type: 'url',
                  title: 'WhatsApp',
                  url: `https://wa.me/91${digits}`,
                  enabled: true,
                  clicks: 0,
                  clickLog: [],
                }]
              : []),
          ],
        },
        {
          id: uid('grp'),
          name: 'Payment Option',
          links: [
            {
              id: uid('lnk'),
              type: 'upi',
              title: 'Pay upi',
              upiId: digits.length >= 10 ? `${digits}@ybl` : '',
              payeeName: user.name || '',
              amount: '',
              note: 'Quick Tap Payment',
              enabled: true,
              clicks: 0,
              clickLog: [],
            },
          ],
        },
        {
          id: uid('grp'),
          name: 'Wi-Fi Access',
          links: [
            {
              id: uid('lnk'),
              type: 'wifi',
              title: 'Connect Wi-Fi',
              ssid: 'Guest_WiFi',
              password: '',
              encryption: 'WPA',
              hidden: false,
              hidePassword: true,
              enabled: true,
              clicks: 0,
              clickLog: [],
            },
          ],
        },
      ],
      design: { ...DEFAULT_DESIGN },
      shareBaseUrl: 'https://ajayhrz.github.io/oneQuicktap',
      qrStyle: 'classic',
      language: 'en',
      updatedAt: Date.now(),
    };
  }

  function loadState(key, userFallback) {
    const targetKey = key || STORAGE_KEY;
    try {
      const raw = localStorage.getItem(targetKey);
      if (!raw) return userFallback ? createStateForUser(userFallback) : createDefaultState();
      const parsed = JSON.parse(raw);
      const base = userFallback ? createStateForUser(userFallback) : createDefaultState();
      return {
        ...base,
        ...parsed,
        profile: { ...base.profile, ...(parsed.profile || {}) },
        brand: { ...base.brand, ...(parsed.brand || {}) },
        design: { ...DEFAULT_DESIGN, ...(parsed.design || {}) },
        groups: Array.isArray(parsed.groups) ? parsed.groups : base.groups,
      };
    } catch (err) {
      console.warn('Quick Tap: failed to load state, resetting to defaults.', err);
      return userFallback ? createStateForUser(userFallback) : createDefaultState();
    }
  }

  function saveState(state, key) {
    const targetKey = key || STORAGE_KEY;
    state.updatedAt = Date.now();
    try {
      localStorage.setItem(targetKey, JSON.stringify(state));
      return true;
    } catch (err) {
      console.warn('Quick Tap: storage quota exceeded or blocked.', err);
      return false;
    }
  }

  function escapeWifiField(val) {
    return String(val || '').replace(/([\\;,:"])/g, '\\$1');
  }

  function buildWifiQrPayload(link) {
    const enc = (link.encryption || 'WPA').toUpperCase();
    const ssid = escapeWifiField(String(link.ssid || '').trim());
    const pass = enc === 'NOPASS' ? '' : escapeWifiField(link.password || '');
    const hiddenPart = link.hidden ? 'H:true;' : '';
    return `WIFI:T:${enc};S:${ssid};P:${pass};${hiddenPart};`;
  }

  function xmlEsc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function makeUuid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID().toUpperCase();
    }
    return 'XXXXXXXX-XXXX-4XXX-YXXX-XXXXXXXXXXXX'.replace(/[XY]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'X' ? r : (r & 0x3) | 0x8;
      return v.toString(16).toUpperCase();
    });
  }

  function buildWifiMobileConfig(link) {
    const ssid = String(link.ssid || 'QuickTap Wi-Fi').trim();
    const pass = String(link.password || '');
    const enc = (link.encryption || 'WPA').toUpperCase();
    // Apple recommends "Any" for WPA/WPA2/WPA3 routers (avoids join failures on WPA2/WPA3 APs)
    const encType = enc === 'NOPASS' ? 'None' : enc === 'WEP' ? 'WEP' : 'Any';
    const passXml = enc === 'NOPASS'
      ? ''
      : `\n        <key>Password</key>\n        <string>${xmlEsc(pass)}</string>`;
    const hidden = link.hidden ? 'true' : 'false';
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>AutoJoin</key>
      <true/>
      <key>EncryptionType</key>
      <string>${encType}</string>
      <key>HIDDEN_NETWORK</key>
      <${hidden}/>
      <key>IsHotspot</key>
      <false/>${passXml}
      <key>PayloadDescription</key>
      <string>Quick Tap NFC Wi-Fi Auto-Configuration</string>
      <key>PayloadDisplayName</key>
      <string>${xmlEsc(ssid)} Wi-Fi</string>
      <key>PayloadIdentifier</key>
      <string>com.quicktap.wifi.${makeUuid()}</string>
      <key>PayloadType</key>
      <string>com.apple.wifi.managed</string>
      <key>PayloadUUID</key>
      <string>${makeUuid()}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>ProxyType</key>
      <string>None</string>
      <key>SSID_STR</key>
      <string>${xmlEsc(ssid)}</string>
    </dict>
  </array>
  <key>PayloadDisplayName</key>
  <string>Quick Tap — ${xmlEsc(ssid)}</string>
  <key>PayloadIdentifier</key>
  <string>com.quicktap.profile.${makeUuid()}</string>
  <key>PayloadOrganization</key>
  <string>Quick Tap</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${makeUuid()}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>`;
  }

  function buildUpiUrl({ upiId, payeeName, amount, note, scheme }) {
    const cleanId = String(upiId || '').trim();
    const params = new URLSearchParams();
    params.set('pa', cleanId);
    if (payeeName) params.set('pn', String(payeeName).trim());
    params.set('cu', 'INR');
    const numAmt = parseFloat(amount);
    if (!Number.isNaN(numAmt) && numAmt > 0) params.set('am', numAmt.toFixed(2));
    if (note) params.set('tn', String(note).trim());

    const query = params.toString().replace(/\+/g, '%20');
    switch (scheme) {
      case 'gpay':
        return `tez://upi/pay?${query}`;
      case 'phonepe':
        return `phonepe://pay?${query}`;
      case 'paytm':
        return `paytmmp://pay?${query}`;
      default:
        return `upi://pay?${query}`;
    }
  }

  function buildVCard(link, profile) {
    const fullName = (link.fullName || profile.name || 'Quick Tap Contact').trim();
    const parts = fullName.split(/\s+/);
    const first = parts[0] || '';
    const last = parts.slice(1).join(' ') || '';
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${last};${first};;;`,
      `FN:${fullName}`,
    ];
    if (link.org) lines.push(`ORG:${link.org}`);
    if (link.jobTitle) lines.push(`TITLE:${link.jobTitle}`);
    if (link.phone) lines.push(`TEL;TYPE=CELL:${link.phone}`);
    if (link.email) lines.push(`EMAIL;TYPE=INTERNET:${link.email}`);
    if (link.website) lines.push(`URL:${link.website}`);
    if (link.address) lines.push(`ADR;TYPE=WORK:;;${link.address};;;;`);
    if (link.note) lines.push(`NOTE:${link.note}`);
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  function getVideoEmbedUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return null;
    // YouTube
    let m = raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/);
    if (m) return { kind: 'iframe', src: `https://www.youtube.com/embed/${m[1]}` };
    // Vimeo
    m = raw.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (m) return { kind: 'iframe', src: `https://player.vimeo.com/video/${m[1]}` };
    // Direct MP4 / WebM
    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(raw)) return { kind: 'video', src: raw };
    return { kind: 'link', src: raw };
  }

  function formatLinkSubtitle(link) {
    switch (link.type) {
      case 'email': return link.email || '';
      case 'phone': return link.phone || '';
      case 'sms': return `${link.phone || ''}${link.message ? ' — ' + link.message : ''}`;
      case 'vcard': return [link.phone, link.email, link.org].filter(Boolean).join(' • ') || 'Download contact card (.vcf)';
      case 'video': return link.url || '';
      case 'wifi': return `SSID: ${link.ssid || '—'} • ${(link.encryption || 'WPA').toUpperCase()}`;
      case 'upi': return `${link.upiId || 'Set UPI ID'}${link.amount ? ' • ₹' + link.amount : ''}`;
      default: return link.url || '';
    }
  }

  function linkTypeLabel(type) {
    const map = {
      url: 'URL',
      email: 'Email',
      phone: 'Phone',
      sms: 'SMS',
      vcard: 'vCard',
      video: 'Video',
      wifi: 'Wi-Fi',
      upi: 'UPI Payment',
    };
    return map[type] || 'URL';
  }

  function safeUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '#';
    if (/^(https?:|mailto:|tel:|sms:|upi:|tez:|phonepe:|paytmmp:|#)/i.test(trimmed)) return trimmed;
    return 'https://' + trimmed;
  }

  function getShareUrl(state) {
    const alias = (state.profile.alias || 'quicktap').replace(/^@/, '').replace(/[^a-zA-Z0-9_-]/g, '-');
    const base = String(state.shareBaseUrl || 'https://ajayhrz.github.io/oneQuicktap').replace(/\/+$/, '');
    return `${base}/${encodeURIComponent(alias)}`;
  }

  function encodeCardSnapshot(state) {
    const slim = {
      profile: {
        ...state.profile,
        avatar: state.profile.avatar && state.profile.avatar.length < 4000 ? state.profile.avatar : '',
      },
      brand: {
        ...state.brand,
        customLogoImage: '',
        customIconImage: '',
      },
      design: {
        ...state.design,
        bgImage: state.design.bgImage && !state.design.bgImage.startsWith('data:') ? state.design.bgImage : '',
      },
      groups: state.groups.map((g) => ({
        id: g.id,
        name: g.name,
        links: g.links.filter((l) => l.enabled !== false).map((l) => ({ ...l, clickLog: [] })),
      })),
    };
    const json = JSON.stringify(slim);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeCardSnapshot(encoded) {
    try {
      const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64 + '==='.slice((b64.length + 3) % 4);
      const bin = atob(pad);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return null;
    }
  }

  const I18N = {
    en: {
      home: 'Home',
      pricing: 'Pricing',
      support: 'Support',
      tabProfile: 'Profile',
      tabLinks: 'Links',
      tabDesign: 'Design',
      tabShare: 'Share',
      tabPreview: 'Preview',
      general: 'General',
      brandCustomization: 'Brand customization',
      saveChanges: 'Save changes',
      resetDesign: 'Reset design to default values',
      myLinkToShare: 'My link to share',
      copyMyLink: 'Copy my link',
      downloadQr: 'Download QR Code',
      addLink: 'Add link',
      addGroup: 'Add group',
    },
    hi: {
      home: 'होम',
      pricing: 'प्लान्स',
      support: 'सहायता',
      tabProfile: 'प्रोफ़ाइल',
      tabLinks: 'लिंक्स',
      tabDesign: 'डिज़ाइन',
      tabShare: 'शेयर',
      tabPreview: 'प्रीव्यू',
      general: 'सामान्य जानकारी',
      brandCustomization: 'ब्रांड कस्टमाइज़ेशन',
      saveChanges: 'बदलाव सहेजें',
      resetDesign: 'डिज़ाइन रीसेट करें',
      myLinkToShare: 'मेरा शेयर लिंक',
      copyMyLink: 'लिंक कॉपी करें',
      downloadQr: 'QR कोड डाउनलोड करें',
      addLink: 'लिंक जोड़ें',
      addGroup: 'ग्रुप जोड़ें',
    },
    es: {
      home: 'Inicio',
      pricing: 'Precios',
      support: 'Soporte',
      tabProfile: 'Perfil',
      tabLinks: 'Enlaces',
      tabDesign: 'Diseño',
      tabShare: 'Compartir',
      tabPreview: 'Vista previa',
      general: 'General',
      brandCustomization: 'Personalización de marca',
      saveChanges: 'Guardar cambios',
      resetDesign: 'Restablecer diseño',
      myLinkToShare: 'Mi enlace para compartir',
      copyMyLink: 'Copiar enlace',
      downloadQr: 'Descargar QR',
      addLink: 'Añadir enlace',
      addGroup: 'Añadir grupo',
    },
  };

  function t(lang, key) {
    const dict = I18N[lang] || I18N.en;
    return dict[key] || I18N.en[key] || key;
  }

  global.QuickTapState = {
    STORAGE_KEY,
    DEFAULT_DESIGN,
    DESIGN_TEMPLATES,
    uid,
    createDefaultState,
    createStateForUser,
    loadState,
    saveState,
    buildWifiQrPayload,
    buildWifiMobileConfig,
    buildUpiUrl,
    buildVCard,
    getVideoEmbedUrl,
    formatLinkSubtitle,
    linkTypeLabel,
    safeUrl,
    getShareUrl,
    encodeCardSnapshot,
    decodeCardSnapshot,
    t,
  };
})(window);
