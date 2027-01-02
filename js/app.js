/*
 * Quick Tap — Complete Interactive Application Controller
 * Clones full digital NFC card studio functionality with every feature free and open.
 */
(function () {
  'use strict';

  const S = window.QuickTapState;
  const I = window.QuickTapIcons;
  const QR = window.QuickTapQR;
  const Auth = window.QuickTapAuth;
  const Exporter = window.QuickTapExport;

  let currentUser = Auth ? Auth.getSession() : null;
  let authMode = 'login'; // 'login' | 'register'
  let stateStorageKey = currentUser ? Auth.userStateKey(currentUser.username) : S.STORAGE_KEY;
  let state = currentUser ? S.loadState(stateStorageKey, currentUser) : S.loadState();
  let activeView = 'editor'; // 'editor' | 'home' | 'pricing' | 'support'
  let activeTab = 'profile'; // 'profile' | 'links' | 'design' | 'share' | 'preview'
  let isPublicCardMode = false;
  let isDirectPublicRoute = false;
  let editingField = null; // 'alias' | 'name' | null
  let dragState = null; // { kind: 'group'|'link', groupId, linkId }
  let savedFaviconHref = '';

  const mainArea = document.getElementById('mainArea');
  const subTabsEl = document.getElementById('subTabs');
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalBox = document.getElementById('modalBox');
  const toastContainer = document.getElementById('toastContainer');
  const publicExitFab = document.getElementById('publicExitFab');

  /* ------------------------------------------------------------------
     Helpers
  ------------------------------------------------------------------ */
  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let cloudSyncTimer = null;

  function scheduleCloudSync() {
    if (!Auth || !Auth.isCloudEnabled() || !currentUser || isPublicCardMode) return;
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
      Auth.saveCardToCloud(currentUser.username, state).then((res) => {
        if (res && !res.ok && !res.skipped) {
          console.warn('Quick Tap cloud sync:', res.error);
        }
      });
    }, 900);
  }

  function persist(silent) {
    const ok = S.saveState(state, stateStorageKey);
    applyDocumentBranding();
    updateNavAvatar();
    scheduleCloudSync();
    if (!ok && !silent) {
      toast('Storage full — try using a smaller uploaded image.');
    }
    return ok;
  }

  function toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `${I.get('check')}<span>${esc(message)}</span>`;
    toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2400);
  }

  function copyText(text, successMsg) {
    const val = String(text ?? '');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(val).then(
        () => toast(successMsg || 'Copied to clipboard!'),
        () => fallbackCopy(val, successMsg)
      );
    } else {
      fallbackCopy(val, successMsg);
    }
  }

  function fallbackCopy(val, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast(successMsg || 'Copied to clipboard!');
    } catch {
      toast('Copy failed — please select and copy manually.');
    }
    ta.remove();
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openModal(html, onBind) {
    modalBox.innerHTML = html;
    modalBackdrop.classList.add('open');
    modalBox.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', closeModal);
    });
    if (typeof onBind === 'function') onBind(modalBox);
  }

  function closeModal() {
    modalBackdrop.classList.remove('open');
    modalBox.innerHTML = '';
  }

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalBackdrop.classList.contains('open')) closeModal();
  });

  function readFileAsDataUrl(file, maxDim, cb, keepAlpha) {
    const reader = new FileReader();
    reader.onload = () => {
      if (!maxDim || !file.type.startsWith('image/') || file.type === 'image/svg+xml') {
        cb(reader.result);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        const outType = keepAlpha && (file.type === 'image/png' || file.type === 'image/webp')
          ? 'image/png'
          : 'image/jpeg';
        if (outType === 'image/jpeg') {
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        cb(canvas.toDataURL(outType, 0.82));
      };
      img.onerror = () => cb(reader.result);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function applyDocumentBranding() {
    const b = state.brand;
    const p = state.profile;
    document.title = b.customTitleEnabled && b.customTitle ? b.customTitle : `${p.name} - Quick Tap`;

    const linkEl = document.getElementById('qtFavicon');
    if (linkEl) {
      if (!savedFaviconHref) savedFaviconHref = linkEl.getAttribute('href') || '';
      if (b.customIconEnabled && b.customIconImage) {
        linkEl.setAttribute('href', b.customIconImage);
      } else {
        linkEl.setAttribute('href', savedFaviconHref);
      }
    }
  }

  function updateNavAvatar() {
    const btn = document.getElementById('navAvatarBtn');
    if (!btn) return;
    if (state.profile.avatar) {
      btn.innerHTML = `<img src="${esc(state.profile.avatar)}" alt="${esc(state.profile.name)}">`;
    } else {
      btn.innerHTML = I.get('userCircle');
    }
  }

  function applyI18n() {
    const lang = state.language || 'en';
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = S.t(lang, el.dataset.i18n);
    });
    const langSel = document.getElementById('langSelect');
    if (langSel) langSel.value = lang;
  }

  function findLink(linkId) {
    for (const g of state.groups) {
      const idx = g.links.findIndex((l) => l.id === linkId);
      if (idx !== -1) return { group: g, link: g.links[idx], index: idx };
    }
    return null;
  }

  function totalClicks() {
    let sum = 0;
    state.groups.forEach((g) => g.links.forEach((l) => { sum += Number(l.clicks || 0); }));
    return sum;
  }

  function totalLinks() {
    let sum = 0;
    state.groups.forEach((g) => { sum += g.links.length; });
    return sum;
  }

  function computeCardBackgroundCss(d) {
    if (d.bgType === 'gradient') {
      return `linear-gradient(${Number(d.bgGradientAngle) || 145}deg, ${d.bgGradientStart || '#050505'}, ${d.bgGradientEnd || '#2b2108'})`;
    }
    if (d.bgType === 'image' && d.bgImage) {
      const ov = Number(d.bgOverlay ?? 0.45);
      const safeImg = String(d.bgImage).replace(/['"\\]/g, (ch) => '\\' + ch);
      return `linear-gradient(rgba(0,0,0,${ov}), rgba(0,0,0,${ov})), url('${safeImg}') center/cover no-repeat`;
    }
    return d.bgColor || '#000000';
  }

  function computeGroupBorderStyleCss(d) {
    const c = d.groupBorderColor || '#d4af37';
    switch (d.groupBorderStyle) {
      case 'none': return 'border:none;';
      case 'overline': return `border-top:1.5px solid ${c};`;
      case 'both': return `border-top:1.5px solid ${c};border-bottom:1.5px solid ${c};`;
      case 'left': return `border-left:3px solid ${c};`;
      case 'right': return `border-right:3px solid ${c};`;
      case 'box': return `border:1.5px solid ${c};border-radius:8px;`;
      case 'pill': return `border:1.5px solid ${c};border-radius:999px;`;
      default: return `border-bottom:1.5px solid ${c};`;
    }
  }

  function computeLinkButtonStyleCss(d) {
    const [kind, shape] = String(d.linkStyle || 'solid-rounded').split('-');
    const radius = shape === 'sharp' ? '2px' : shape === 'pill' ? '999px' : '12px';
    const bg = d.linkButtonColor || '#ffffff';
    const txt = d.linkTextColor || '#d4af37';
    let look = `background:${bg};border:1px solid transparent;`;
    if (kind === 'outline') {
      look = `background:transparent;border:1.8px solid ${txt};`;
    } else if (kind === 'shadow') {
      look = `background:${bg};border:1.5px solid ${txt};box-shadow:4px 4px 0 ${txt};`;
    } else if (kind === 'glass') {
      look = `background:rgba(255,255,255,0.09);backdrop-filter:blur(10px);border:1px solid rgba(212,175,55,0.45);`;
    }
    return `border-radius:${radius};${look}color:${txt};text-align:${d.linkAlign || 'left'};`;
  }

  function cardMaxWidth(d, isMini) {
    if (isMini) {
      return { s: '72%', m: '82%', l: '90%', xl: '96%', '2xl': '100%' }[d.linkWidth] || '96%';
    }
    return { s: '280px', m: '340px', l: '400px', xl: '470px', '2xl': '560px' }[d.linkWidth] || '470px';
  }

  /* ------------------------------------------------------------------
     Shared Card Renderer (Design Preview & Full Preview / Public Mode)
  ------------------------------------------------------------------ */
  function renderCardMarkup(dataState, isMini) {
    const p = dataState.profile;
    const b = dataState.brand;
    const d = dataState.design;
    const maxW = cardMaxWidth(d, isMini);
    const shape = d.avatarShape || 'circle';

    const avatarInner = p.avatar
      ? `<img src="${esc(p.avatar)}" alt="${esc(p.name)}">`
      : esc((p.name || 'Q').charAt(0).toUpperCase());

    const groupsHtml = dataState.groups
      .map((g) => {
        const visible = g.links.filter((l) => l.enabled !== false);
        if (!visible.length) return '';
        const itemsHtml = visible
          .map((l) => {
            const iconSvg = I.detectLinkIcon(l);
            const iconRight = d.linkIconPosition === 'right';
            const btnStyle = computeLinkButtonStyleCss(d);
            const iconHtml = `<span class="qt-card-link-icon" style="color:${esc(d.linkIconColor || '#000000')}">${iconSvg}</span>`;
            const labelAlign = d.linkAlign === 'center' ? 'center' : d.linkAlign === 'right' ? 'right' : 'left';
            let videoBlock = '';
            if (l.type === 'video' && !isMini) {
              const emb = S.getVideoEmbedUrl(l.url);
              if (emb && emb.kind === 'iframe') {
                videoBlock = `<div class="qt-card-video-wrap"><iframe src="${esc(emb.src)}" allowfullscreen loading="lazy"></iframe></div>`;
              } else if (emb && emb.kind === 'video') {
                videoBlock = `<div class="qt-card-video-wrap"><video src="${esc(emb.src)}" controls preload="metadata"></video></div>`;
              }
            }
            return `
              <button type="button" class="qt-card-link-tile" data-card-link="${esc(l.id)}">
                <span class="qt-card-link-icon">${iconSvg}</span>
                <span class="qt-card-link-label">${esc(l.title || S.linkTypeLabel(l.type))}</span>
              </button>
              ${videoBlock}
            `;
          })
          .join('');

        return `
          <div class="qt-card-group">
            <div class="qt-card-gtitle" style="color:${esc(d.groupTextColor)};text-align:${esc(d.groupAlign || 'left')};${computeGroupBorderStyleCss(d)}">
              ${esc(g.name)}
            </div>
            <div class="qt-card-links-grid">${itemsHtml}</div>
          </div>
        `;
      })
      .join('');

    const footerBadge = b.customLogoEnabled
      ? b.customLogoImage
        ? `<img src="${esc(b.customLogoImage)}" alt="${esc(b.customLogoText || 'Quick Tap')}" class="qt-card-brand-img">`
        : `<span class="qt-card-brand-badge">${I.get('brandMark')}<span>${esc(b.customLogoText || 'Quick Tap')}</span></span>`
      : '';

    const apptLink = dataState.groups
      .flatMap((g) => g.links)
      .find((l) => l.type === 'appointment' && l.enabled !== false);
    const bizHoursHtml = apptLink
      ? `<div class="qt-card-desc" style="color:${esc(d.descriptionColor)};font-size:.78rem;opacity:.85;margin-top:4px">Business Hours: ${esc(apptLink.bizStart || '09:00')} – ${esc(apptLink.bizEnd || '18:00')}</div>`
      : '';

    const phoneLink = dataState.groups.flatMap((g) => g.links).find((l) => l.type === 'phone' && l.phone);
    const waLink = dataState.groups.flatMap((g) => g.links).find((l) => /wa\.me|whatsapp/i.test(l.url || ''));
    const vcardLink = dataState.groups.flatMap((g) => g.links).find((l) => l.type === 'vcard');
    const fallbackPhone = (phoneLink && phoneLink.phone) || (vcardLink && vcardLink.phone) || '';

    const bannerHtml = p.banner
      ? `<div class="qt-card-banner"><img src="${esc(p.banner)}" alt="Profile Banner"></div>`
      : '';

    return `
      <div class="qt-card-canvas" style="max-width:${maxW}">
        ${bannerHtml}
        <div class="qt-card-avatar ${esc(shape)}${p.banner ? ' has-banner' : ''}" style="border-color:${esc(d.avatarBorderColor || '#d4af37')}">${avatarInner}</div>
        <div class="qt-card-name" style="color:${esc(d.nameColor)}">${esc(p.name || 'Your Name')}</div>
        ${p.showDescription && p.description ? `<div class="qt-card-desc" style="color:${esc(d.descriptionColor)}">${esc(p.description)}</div>` : ''}
        ${bizHoursHtml}
        <div class="qt-quick-actions">
          <button type="button" class="qt-quick-btn" data-quick-action="call" data-target="${esc(phoneLink ? phoneLink.id : '')}" data-phone="${esc(fallbackPhone)}">${I.get('phone')}<span>Call</span></button>
          <button type="button" class="qt-quick-btn" data-quick-action="chat" data-target="${esc(waLink ? waLink.id : '')}">${I.get('whatsapp')}<span>Chat</span></button>
          <button type="button" class="qt-quick-btn" data-quick-action="save" data-target="${esc(vcardLink ? vcardLink.id : '')}">${I.get('vcard')}<span>Save</span></button>
          <button type="button" class="qt-quick-btn" data-quick-action="share">${I.get('share')}<span>Share</span></button>
        </div>
        <button type="button" class="qt-exchange-btn" data-quick-action="exchange" data-target="${esc(vcardLink ? vcardLink.id : '')}">Exchange Contact Details</button>
        ${groupsHtml || `<div style="color:${esc(d.descriptionColor)};opacity:.65;font-size:.86rem;margin-top:14px">Add links to see them appear here.</div>`}
        ${footerBadge ? `<div class="qt-card-footer">${footerBadge}</div>` : ''}
      </div>
    `;
  }

  function openExchangeContactModal(vcardLinkId) {
    const ownerName = (state.profile.name || 'this business').trim();
    const phoneHit = state.groups.flatMap((g) => g.links).find((l) => l.type === 'phone' && l.phone);
    const waDigits = String(phoneHit ? phoneHit.phone : '').replace(/\D/g, '');

    openModal(
      `
      <div class="modal-head">
        <h3>${I.get('vcard')}<span>Let's Connect</span></h3>
        <button class="icon-btn" data-close-modal aria-label="Close">${I.get('close')}</button>
      </div>
      <p style="font-size:.86rem;color:var(--text-secondary)">
        Share your details with <strong>${esc(ownerName)}</strong>
      </p>
      <div style="margin-bottom:10px">
        <input type="file" id="exScanInput" accept="image/*" style="display:none">
        <button type="button" class="btn btn-outline btn-full" id="exScanBtn">${I.get('qr')}<span>Scan Business Card (Camera / Gallery)</span></button>
        <div id="exScanStatus" style="font-size:.75rem;color:var(--gold-light);margin-top:4px;text-align:center"></div>
        <div id="exScanPreview" style="display:none;margin-top:8px;padding:8px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(212,175,55,0.2)">
          <img id="exScanImg" alt="Scanned card" style="width:100%;max-height:140px;object-fit:contain;border-radius:6px;margin-bottom:6px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap">
            <label style="font-size:.72rem;color:var(--text-secondary);display:flex;align-items:center;gap:4px;cursor:pointer">
              <input type="checkbox" id="exHindiOpt"><span>Hindi OCR</span>
            </label>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn btn-outline btn-sm" id="exRotateBtn">Rotate 90°</button>
              <button type="button" class="btn btn-gold btn-sm" id="exExtractBtn">Extract Text</button>
            </div>
          </div>
          <textarea class="textarea" id="exRawText" readonly rows="3" style="font-size:.75rem;user-select:text" placeholder="Extracted text will appear here to copy/paste..."></textarea>
        </div>
      </div>
      <div class="field">
        <label>Full name *</label>
        <input class="input" id="exName" placeholder="Enter your full name">
      </div>
      <div class="field">
        <label>Mobile number *</label>
        <input class="input" id="exPhone" type="tel" placeholder="+91 9876543210">
      </div>
      <div class="field">
        <label>Second mobile number (optional)</label>
        <input class="input" id="exPhone2" type="tel" placeholder="Optional second number">
      </div>
      <div class="field">
        <label>Email address</label>
        <input class="input" id="exEmail" type="email" placeholder="you@example.com">
      </div>
      <div class="field">
        <label>Company name</label>
        <input class="input" id="exCompany" placeholder="Your company (optional)">
      </div>
      <label style="display:flex;align-items:flex-start;gap:8px;font-size:.8rem;color:var(--text-secondary);margin-top:10px;cursor:pointer">
        <input type="checkbox" id="exAgree" style="margin-top:3px">
        <span>I agree to share my details with this business for follow-up.</span>
      </label>
      <div style="margin-top:14px">
        <button type="button" class="btn btn-gold btn-full" id="exSubmitBtn">${I.get('vcard')}<span>Exchange Contact</span></button>
      </div>
      <div style="text-align:center;font-size:.72rem;color:var(--text-muted);margin-top:12px">
        Powered by QuickTap
      </div>
      `,
      (box) => {
        const scanInput = box.querySelector('#exScanInput');
        const scanBtn = box.querySelector('#exScanBtn');
        const scanStatus = box.querySelector('#exScanStatus');

        function loadTesseract() {
          if (window.Tesseract) return Promise.resolve(window.Tesseract);
          return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
            s.onload = () => resolve(window.Tesseract);
            s.onerror = () => reject(new Error('Failed to load OCR engine'));
            document.head.appendChild(s);
          });
        }

        function parseCardText(rawText) {
          const lines = String(rawText || '')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l.length > 1);
          const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
          const phoneCandidates = rawText.match(/(?:\+?\d[\d\s\-()]{8,18}\d)/g) || [];
          const validPhone = phoneCandidates.find((p) => {
            const d = p.replace(/\D/g, '');
            return d.length >= 10 && d.length <= 15;
          });
          const bizWords = /\b(pvt|ltd|llp|llc|inc|corp|solutions|services|studio|enterprises|clinic|chambers|properties|associates|group|hotel|palace|agency|hospital|digital|tech|www\.|http)\b/i;
          const nameLine = lines.find(
            (l) => !/[@\d]/.test(l) && !bizWords.test(l) && l.split(/\s+/).length <= 4
          );
          const companyLine = lines.find(
            (l) => l !== nameLine && bizWords.test(l) && !/www\.|http/i.test(l)
          );
          return {
            name: nameLine || '',
            phone: validPhone ? validPhone.replace(/\s+/g, ' ').trim() : '',
            email: emailMatch ? emailMatch[0] : '',
            company: companyLine || '',
          };
        }

        let lastScanFile = null;
        let scanRotation = 0;

        function preprocessCardImage(file, rotDeg = 0) {
          return new Promise((resolve) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
              URL.revokeObjectURL(url);
              const maxW = 1400;
              const scale = img.width > maxW ? maxW / img.width : 1;
              const w = Math.round(img.width * scale);
              const h = Math.round(img.height * scale);
              const swap = rotDeg % 180 !== 0;
              const canvas = document.createElement('canvas');
              canvas.width = swap ? h : w;
              canvas.height = swap ? w : h;
              const ctx = canvas.getContext('2d');
              ctx.filter = 'grayscale(1) contrast(1.6) brightness(1.08)';
              ctx.translate(canvas.width / 2, canvas.height / 2);
              ctx.rotate((rotDeg * Math.PI) / 180);
              ctx.drawImage(img, -w / 2, -h / 2, w, h);
              resolve(canvas);
            };
            img.onerror = () => {
              URL.revokeObjectURL(url);
              resolve(file);
            };
            img.src = url;
          });
        }

        async function showPreviewOnly(file, rotDeg) {
          const processed = await preprocessCardImage(file, rotDeg);
          const previewBox = box.querySelector('#exScanPreview');
          const previewImg = box.querySelector('#exScanImg');
          if (previewBox && previewImg) {
            previewImg.src = processed instanceof HTMLCanvasElement ? processed.toDataURL('image/jpeg', 0.85) : URL.createObjectURL(file);
            previewBox.style.display = 'block';
          }
          scanStatus.textContent = 'Rotate if needed, then click Extract Text.';
        }

        async function runCardOcr(file, rotDeg) {
          const extractBtn = box.querySelector('#exExtractBtn');
          scanBtn.disabled = true;
          if (extractBtn) extractBtn.disabled = true;
          const useHindi = Boolean(box.querySelector('#exHindiOpt')?.checked);
          const lang = useHindi ? 'eng+hin' : 'eng';
          scanStatus.textContent = useHindi ? 'Extracting (English + Hindi)...' : 'Extracting text...';
          try {
            const [Tesseract, processed] = await Promise.all([loadTesseract(), preprocessCardImage(file, rotDeg)]);
            const res = await Tesseract.recognize(processed, lang);
            const rawText = res && res.data ? res.data.text : '';
            const cleanLines = rawText
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter((l) => l.length >= 3 && /[a-zA-Z0-9\u0900-\u097F]{2,}/.test(l));
            const rawEl = box.querySelector('#exRawText');
            if (rawEl) rawEl.value = cleanLines.join('\n');
            scanStatus.textContent = cleanLines.length
              ? 'Text extracted! Copy any details below into the form.'
              : 'Could not read clearly — try rotating or type manually.';
          } catch {
            scanStatus.textContent = 'Extraction failed — please enter details manually.';
          } finally {
            scanBtn.disabled = false;
            if (extractBtn) extractBtn.disabled = false;
          }
        }

        scanBtn?.addEventListener('click', () => scanInput?.click());
        scanInput?.addEventListener('change', async () => {
          const file = scanInput.files && scanInput.files[0];
          if (!file) return;
          lastScanFile = file;
          scanRotation = 0;
          const rawEl = box.querySelector('#exRawText');
          if (rawEl) rawEl.value = '';
          await showPreviewOnly(file, 0);
          scanInput.value = '';
        });

        box.querySelector('#exRotateBtn')?.addEventListener('click', async () => {
          if (!lastScanFile) return;
          scanRotation = (scanRotation + 90) % 360;
          await showPreviewOnly(lastScanFile, scanRotation);
        });

        box.querySelector('#exExtractBtn')?.addEventListener('click', async () => {
          if (!lastScanFile) return;
          await runCardOcr(lastScanFile, scanRotation);
        });

        box.querySelector('#exSubmitBtn').addEventListener('click', () => {
          const name = (box.querySelector('#exName').value || '').trim();
          const phone = (box.querySelector('#exPhone').value || '').trim();
          const phone2 = (box.querySelector('#exPhone2').value || '').trim();
          const email = (box.querySelector('#exEmail').value || '').trim();
          const company = (box.querySelector('#exCompany').value || '').trim();
          const agreed = box.querySelector('#exAgree').checked;

          if (name.length < 2) return toast('Please enter a valid full name (at least 2 characters).');
          const phoneDigits = phone.replace(/\D/g, '');
          if (phoneDigits.length < 10 || phoneDigits.length > 15) {
            return toast('Please enter a valid mobile number (10–15 digits).');
          }
          if (phone2) {
            const p2Digits = phone2.replace(/\D/g, '');
            if (p2Digits.length < 10 || p2Digits.length > 15) {
              return toast('Please enter a valid second mobile number (10–15 digits).');
            }
          }
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return toast('Please enter a valid email address.');
          }
          if (!agreed) return toast('Please agree to share your details for follow-up.');

          try {
            const leads = JSON.parse(localStorage.getItem('quicktap_leads_v1') || '[]');
            leads.push({ name, phone, phone2, email, company, owner: ownerName, createdAt: new Date().toISOString() });
            localStorage.setItem('quicktap_leads_v1', JSON.stringify(leads));
          } catch {
            /* ignore storage errors */
          }

          closeModal();

          let customerVcf = S.buildVCard({ fullName: name, phone, email, org: company }, state.profile);
          if (phone2) {
            customerVcf = customerVcf.replace('END:VCARD', `TEL;TYPE=WORK:${phone2}\r\nEND:VCARD`);
          }
          const vcfBlob = new Blob([customerVcf], { type: 'text/vcard;charset=utf-8' });
          const vcfUrl = URL.createObjectURL(vcfBlob);
          const vcfA = document.createElement('a');
          vcfA.href = vcfUrl;
          vcfA.download = `${name.replace(/[^a-z0-9_-]/gi, '_') || 'contact'}.vcf`;
          vcfA.click();
          setTimeout(() => URL.revokeObjectURL(vcfUrl), 1500);

          toast(`Saved ${name}'s contact as vCard (.vcf)!`);
        });
      }
    );
  }

  function bindCardLinkClicks(container) {
    container.querySelectorAll('[data-quick-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.quickAction;
        if (act === 'exchange') {
          openExchangeContactModal(btn.dataset.target);
          return;
        }
        if (act === 'share') {
          const shareUrl = S.getShareUrl(state) || window.location.href;
          if (navigator.share) {
            navigator
              .share({
                title: state.profile.name || 'Quick Tap Digital Card',
                text: `Connect with ${state.profile.name || 'me'} on Quick Tap`,
                url: shareUrl,
              })
              .catch(() => copyText(shareUrl, 'Profile link copied!'));
          } else {
            copyText(shareUrl, 'Profile link copied!');
          }
          return;
        }
        if (act === 'call' && !btn.dataset.target && btn.dataset.phone) {
          handleLinkAction({ type: 'phone', phone: btn.dataset.phone });
          return;
        }
        if (act === 'save' && !btn.dataset.target) {
          const phoneHit = state.groups.flatMap((g) => g.links).find((l) => l.type === 'phone' && l.phone);
          const emailHit = state.groups.flatMap((g) => g.links).find((l) => l.type === 'email' && l.email);
          handleLinkAction({
            type: 'vcard',
            fullName: state.profile.name || 'Quick Tap Contact',
            phone: phoneHit ? phoneHit.phone : '',
            email: emailHit ? emailHit.email : '',
          });
          return;
        }
        const targetId = btn.dataset.target;
        if (targetId) {
          const hit = findLink(targetId);
          if (hit) return handleLinkAction(hit.link);
        }
        toast('Add a matching link in the Links tab to enable this action.');
      });
    });
    container.querySelectorAll('[data-card-link]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hit = findLink(btn.dataset.cardLink);
        if (!hit) return;
        const l = hit.link;
        if (!isPublicCardMode) {
          l.clicks = Number(l.clicks || 0) + 1;
          try {
            localStorage.setItem('quicktap_last_click_v1', JSON.stringify({ linkId: l.id, ts: Date.now() }));
          } catch {
            /* ignore */
          }
          l.clickLog = Array.isArray(l.clickLog) ? l.clickLog : [];
          l.clickLog.unshift({ at: new Date().toISOString() });
          if (l.clickLog.length > 30) l.clickLog.pop();
          persist(true);
        }
        handleLinkAction(l);
      });
    });
  }

  function handleLinkAction(l) {
    switch (l.type) {
      case 'appointment':
        openAppointmentModal(l);
        break;
      case 'review':
        openReviewModal(l);
        break;
      case 'email':
        window.location.href = `mailto:${encodeURIComponent(l.email || '')}${l.subject ? '?subject=' + encodeURIComponent(l.subject) : ''}`;
        break;
      case 'phone': {
        const cleanPhone = String(l.phone || '').replace(/\s+/g, '');
        if (!cleanPhone) {
          toast('No phone number configured.');
          break;
        }
        if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
          copyText(cleanPhone, `Phone number copied: ${cleanPhone}`);
          break;
        }
        window.location.href = `tel:${cleanPhone}`;
        break;
      }
      case 'sms':
        window.location.href = `sms:${String(l.phone || '').replace(/\s+/g, '')}${l.message ? '?body=' + encodeURIComponent(l.message) : ''}`;
        break;
      case 'vcard': {
        const vcf = S.buildVCard(l, state.profile);
        downloadFile(`${(l.fullName || state.profile.name || 'contact').replace(/[^a-z0-9_-]/gi, '_')}.vcf`, vcf, 'text/vcard;charset=utf-8');
        toast('Contact card (.vcf) downloaded!');
        break;
      }
      case 'video':
        if (l.url) window.open(S.safeUrl(l.url), '_blank', 'noopener');
        break;
      default:
        if (l.url) window.open(S.safeUrl(l.url), '_blank', 'noopener');
        break;
    }
  }

  /* ------------------------------------------------------------------
     Google Review & Private Feedback Helper Modal
     Policy-safe: encourages private feedback on 1-3★ while keeping the
     Google Review link accessible for all ratings, and offers editable
     category-based writing prompts on 4-5★ (never auto-posted).
  ------------------------------------------------------------------ */
  function openReviewModal(link) {
    const biz = (link.businessName || state.profile.name || 'this business').trim();
    const cat = S.REVIEW_CATEGORIES[link.category] || S.REVIEW_CATEGORIES.general;
    const reviewUrl = S.safeUrl(link.url || '');
    const waDigits = String(link.feedbackPhone || '').replace(/\D/g, '');
    const ownerEmail = (() => {
      const em = state.groups.flatMap((g) => g.links).find((l) => l.type === 'email' && l.email);
      return em ? em.email : '';
    })();
    let selectedStars = 5;

    function renderReviewStep() {
      const starsHtml = [1, 2, 3, 4, 5]
        .map(
          (n) => `<button type="button" class="star-btn ${n <= selectedStars ? 'lit' : ''}" data-star="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">
            ${I.get('starFilled')}
          </button>`
        )
        .join('');

      let bodyHtml = `<p style="font-size:.84rem;color:var(--text-muted);text-align:center">Tap a star rating above to continue.</p>`;

      if (selectedStars >= 1 && selectedStars <= 3) {
        bodyHtml = `
          <div class="sub-box" style="margin-top:4px">
            <div class="sub-box-label" style="color:var(--gold-light)">Thanks for your honest feedback!</div>
            <p style="font-size:.82rem;color:var(--text-secondary);margin-top:4px">Tell <strong>${esc(biz)}</strong> what went wrong so we can make it right right away.</p>
            <div class="field">
              <label>Your message</label>
              <textarea class="textarea" id="fbMsgInput" placeholder="How can we improve your experience?"></textarea>
            </div>
            <div class="field">
              <label>Your name / phone (optional)</label>
              <input class="input" id="fbContactInput" placeholder="Optional — if you'd like a callback">
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">
              ${
                waDigits.length >= 10
                  ? `<button type="button" class="btn btn-gold btn-full" id="fbSendWa">${I.get('whatsapp')}<span>Send Private Feedback on WhatsApp</span></button>`
                  : ''
              }
              ${
                ownerEmail
                  ? `<button type="button" class="btn btn-outline btn-full" id="fbSendEmail">${I.get('email')}<span>Send Feedback via Email</span></button>`
                  : ''
              }
              ${
                waDigits.length < 10 && !ownerEmail
                  ? `<button type="button" class="btn btn-gold btn-full" id="fbSaveCopy">${I.get('copy')}<span>Copy Feedback Message</span></button>`
                  : ''
              }
            </div>
          </div>
          ${
            link.url
              ? `<div style="text-align:center;margin-top:12px">
                  <a href="${esc(reviewUrl)}" target="_blank" rel="noopener" style="font-size:.8rem;color:var(--text-muted);text-decoration:underline">Or post a review directly on Google</a>
                </div>`
              : ''
          }
        `;
      } else if (selectedStars >= 4) {
        const prompts = cat.prompts.map((tpl) => tpl.replace(/\{biz\}/g, biz));
        bodyHtml = `
          <div class="sub-box" style="margin-top:4px">
            <div class="sub-box-label" style="color:var(--gold-light)">Thank you for the ${selectedStars}-star rating!</div>
            <p style="font-size:.82rem;color:var(--text-secondary);margin-top:4px">Pick a starter idea for <strong>${esc(cat.label)}</strong> and customize it in your own words before posting on Google:</p>
            <div class="prompt-chips">
              ${prompts
                .map(
                  (txt, i) => `<button type="button" class="prompt-chip" data-prompt-idx="${i}">${esc(txt)}</button>`
                )
                .join('')}
            </div>
            <div class="field">
              <label>Your review draft (editable)</label>
              <textarea class="textarea" id="revDraftInput" placeholder="Write your honest experience in your own words...">${esc(prompts[0])}</textarea>
            </div>
            <div style="display:flex;margin-top:12px">
              <button type="button" class="btn btn-gold btn-full" id="openGoogleRevBtn">${I.get('external')}<span>Submit Review</span></button>
            </div>
          </div>
        `;
      }

      openModal(
        `
        <div class="modal-head">
          <h3>${I.get('review')}<span>Review ${esc(biz)}</span></h3>
          <button class="icon-btn" data-close-modal aria-label="Close">${I.get('close')}</button>
        </div>
        <p style="font-size:.86rem;color:var(--text-secondary);text-align:center">Pick a review quote for <strong>${esc(biz)}</strong> and tap <strong>Submit Review</strong>:</p>
        ${bodyHtml}
        `,
        (box) => {
          box.querySelectorAll('[data-star]').forEach((btn) => {
            btn.addEventListener('click', () => {
              selectedStars = Math.max(4, Number(btn.dataset.star));
              renderReviewStep();
            });
          });

          // 1-3★ feedback handlers
          function getFeedbackText() {
            const msg = (box.querySelector('#fbMsgInput')?.value || '').trim();
            const contact = (box.querySelector('#fbContactInput')?.value || '').trim();
            return `Private feedback (${selectedStars}/5★) for ${biz}:\n${msg || '(No message entered)'}${contact ? `\nContact: ${contact}` : ''}`;
          }
          box.querySelector('#fbSendWa')?.addEventListener('click', () => {
            const waNum = waDigits.length === 10 ? `91${waDigits}` : waDigits;
            window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(getFeedbackText())}`, '_blank', 'noopener');
            toast('Opening WhatsApp to send private feedback!');
          });
          box.querySelector('#fbSendEmail')?.addEventListener('click', () => {
            window.location.href = `mailto:${encodeURIComponent(ownerEmail)}?subject=${encodeURIComponent(`Feedback for ${biz} (${selectedStars}★)`)}&body=${encodeURIComponent(getFeedbackText())}`;
          });
          box.querySelector('#fbSaveCopy')?.addEventListener('click', () => {
            copyText(getFeedbackText(), 'Feedback copied!');
          });

          // 4-5★ review starter handlers
          const draftEl = box.querySelector('#revDraftInput');
          if (draftEl) {
            const prompts = cat.prompts.map((tpl) => tpl.replace(/\{biz\}/g, biz));
            box.querySelectorAll('[data-prompt-idx]').forEach((chip) => {
              chip.addEventListener('click', () => {
                draftEl.value = prompts[Number(chip.dataset.promptIdx)] || '';
                box.querySelectorAll('[data-prompt-idx]').forEach((c) => c.classList.remove('active'));
                chip.classList.add('active');
              });
            });
            box.querySelector('#copyRevDraftBtn')?.addEventListener('click', () => {
              copyText(draftEl.value.trim(), 'Review text copied!');
            });
            box.querySelector('#openGoogleRevBtn')?.addEventListener('click', () => {
              const txt = draftEl.value.trim();
              if (txt && navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(txt).catch(() => {});
              }
              closeModal();
              if (!link.url) return toast('No Google Review URL configured yet.');
              window.open(reviewUrl, '_blank', 'noopener');
              toast('Draft copied — paste & personalize it on Google!');
            });
          }
        }
      );
    }

    renderReviewStep();
  }

  /* ------------------------------------------------------------------
     Appointment / Meeting Booking Modal
  ------------------------------------------------------------------ */
  function openAppointmentModal(link) {
    const hostName = (link.businessName || state.profile.name || 'Host').trim();
    const meetingTitle = (link.title || `Meeting with ${hostName}`).trim();
    const durationMins = Math.max(15, parseInt(link.duration || '30', 10) || 30);
    const bizStart = link.bizStart || '09:00';
    const bizEnd = link.bizEnd || '18:00';
    const waDigits = String(link.feedbackPhone || '').replace(/\D/g, '');
    const ownerEmail = (() => {
      const em = state.groups.flatMap((g) => g.links).find((l) => l.type === 'email' && l.email);
      return em ? em.email : '';
    })();

    const today = new Date().toISOString().split('T')[0];

    openModal(
      `
      <div class="modal-head">
        <h3>${I.get('bolt')}<span>Book Appointment</span></h3>
        <button class="icon-btn" data-close-modal aria-label="Close">${I.get('close')}</button>
      </div>
      <p style="font-size:.86rem;color:var(--text-secondary)">
        Schedule a <strong>${durationMins}-minute</strong> meeting with <strong>${esc(hostName)}</strong>.
        <br><span style="font-size:.78rem;color:var(--text-muted)">Business Hours: ${esc(bizStart)} – ${esc(bizEnd)}</span>
      </p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
        <div class="field">
          <label>Date</label>
          <input class="input" id="apptDate" type="date" min="${today}" value="${today}">
        </div>
        <div class="field">
          <label>Time</label>
          <input class="input" id="apptTime" type="time" value="10:00">
        </div>
      </div>
      <div id="apptBookedList" style="font-size:.78rem;color:var(--gold-light);margin-top:4px;min-height:16px"></div>
      <div class="field">
        <label>Your Name</label>
        <input class="input" id="apptName" placeholder="Enter your name">
      </div>
      <div class="field">
        <label>Meeting Agenda / Details</label>
        <textarea class="textarea" id="apptAgenda" placeholder="What would you like to discuss?"></textarea>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">
        <button type="button" class="btn btn-gold btn-full" id="apptCalBtn">${I.get('external')}<span>Add to Google Calendar</span></button>
        ${
          waDigits.length >= 10
            ? `<button type="button" class="btn btn-dark btn-full" id="apptWaBtn">${I.get('whatsapp')}<span>Send Request on WhatsApp</span></button>`
            : ''
        }
        ${
          ownerEmail
            ? `<button type="button" class="btn btn-outline btn-full" id="apptEmailBtn">${I.get('email')}<span>Send Request via Email</span></button>`
            : ''
        }
      </div>
      `,
      (box) => {
        const APPT_STORAGE_KEY = 'quicktap_appts_v1';
        const slotKey = link.id || 'default_appt';

        function readAllSlots() {
          try {
            const raw = localStorage.getItem(APPT_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
          } catch {
            return {};
          }
        }

        function getDateSlots(dateStr) {
          const all = readAllSlots();
          const list = Array.isArray(all[slotKey]) ? all[slotKey] : [];
          return list.filter((s) => s.date === dateStr);
        }

        function renderBookedForDate() {
          const dateVal = box.querySelector('#apptDate').value;
          const el = box.querySelector('#apptBookedList');
          if (!el) return;
          const slots = getDateSlots(dateVal);
          if (!slots.length) {
            el.textContent = '';
            return;
          }
          el.textContent = `Booked on ${dateVal}: ` + slots.map((s) => `${s.startTime}–${s.endTime}`).join(', ');
        }

        function formatHHMM(ms) {
          const d = new Date(ms);
          return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        }

        function validateAndBookSlot(date, time, name) {
          if (!date || !time) {
            toast('Please select a date and time.');
            return false;
          }
          const startMs = new Date(`${date}T${time}:00`).getTime();
          if (Number.isNaN(startMs)) {
            toast('Invalid date or time selected.');
            return false;
          }
          if (startMs <= Date.now()) {
            toast('Please choose a future date and time.');
            return false;
          }
          const toMins = (hhmm) => {
            const [h, m] = String(hhmm).split(':').map(Number);
            return (h || 0) * 60 + (m || 0);
          };
          const reqStartMins = toMins(time);
          const reqEndMins = reqStartMins + durationMins;
          const bStartMins = toMins(bizStart);
          const bEndMins = toMins(bizEnd);
          if (reqStartMins < bStartMins || reqEndMins > bEndMins) {
            toast(`Please select a time within business hours (${bizStart}–${bizEnd}).`);
            return false;
          }
          const endMs = startMs + durationMins * 60000;
          const existing = getDateSlots(date);
          const clash = existing.find((s) => startMs < s.endMs && endMs > s.startMs);
          if (clash) {
            toast(`Time slot clashes with an existing booking (${clash.startTime}–${clash.endTime}).`);
            return false;
          }
          const all = readAllSlots();
          const list = Array.isArray(all[slotKey]) ? all[slotKey] : [];
          list.push({
            date,
            startTime: formatHHMM(startMs),
            endTime: formatHHMM(endMs),
            startMs,
            endMs,
            name: name || 'Guest',
          });
          all[slotKey] = list;
          try {
            localStorage.setItem(APPT_STORAGE_KEY, JSON.stringify(all));
          } catch {
            /* ignore storage quota errors */
          }
          return true;
        }

        renderBookedForDate();
        box.querySelector('#apptDate').addEventListener('change', renderBookedForDate);

        function getDetails() {
          const date = box.querySelector('#apptDate').value;
          const time = box.querySelector('#apptTime').value;
          const name = (box.querySelector('#apptName').value || '').trim();
          const agenda = (box.querySelector('#apptAgenda').value || '').trim();
          return { date, time, name, agenda };
        }

        function formatGCalDates(dateStr, timeStr, mins) {
          const start = new Date(`${dateStr}T${timeStr || '10:00'}:00`);
          const end = new Date(start.getTime() + mins * 60000);
          const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
          return `${fmt(start)}/${fmt(end)}`;
        }

        box.querySelector('#apptCalBtn').addEventListener('click', () => {
          const { date, time, name, agenda } = getDetails();
          if (!validateAndBookSlot(date, time, name)) return;
          const title = name ? `${meetingTitle} (${name})` : meetingTitle;
          const details = `Agenda: ${agenda || 'General discussion'}\nBooked via Quick Tap`;
          const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${formatGCalDates(date, time, durationMins)}&details=${encodeURIComponent(details)}`;
          closeModal();
          window.open(url, '_blank', 'noopener');
          toast('Opening Google Calendar!');
        });

        box.querySelector('#apptWaBtn')?.addEventListener('click', () => {
          const { date, time, name, agenda } = getDetails();
          if (!validateAndBookSlot(date, time, name)) return;
          const msg = `Hi ${hostName}, I'd like to book a ${durationMins}-min meeting:\n• Date: ${date}\n• Time: ${time}${name ? `\n• Name: ${name}` : ''}\n• Agenda: ${agenda || 'General discussion'}`;
          const waNum = waDigits.length === 10 ? `91${waDigits}` : waDigits;
          closeModal();
          window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
          toast('Opening WhatsApp to send booking request!');
        });

        box.querySelector('#apptEmailBtn')?.addEventListener('click', () => {
          const { date, time, name, agenda } = getDetails();
          if (!validateAndBookSlot(date, time, name)) return;
          const subject = `Meeting Request: ${date} at ${time}${name ? ` (${name})` : ''}`;
          const body = `Hi ${hostName},\n\nI would like to schedule a ${durationMins}-minute meeting:\nDate: ${date}\nTime: ${time}${name ? `\nName: ${name}` : ''}\nAgenda: ${agenda || 'General discussion'}`;
          closeModal();
          window.location.href = `mailto:${encodeURIComponent(ownerEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        });
      }
    );
  }

  /* ------------------------------------------------------------------
     Auth Gate (Login / Register shown FIRST before studio features)
  ------------------------------------------------------------------ */
  function bindPasswordToggle(btn, input) {
    if (!btn || !input) return;
    btn.addEventListener('click', () => {
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.innerHTML = I.get(showing ? 'eye' : 'eyeOff');
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });
  }

  function renderAuthGate() {
    const canImportLegacy =
      Auth && !Auth.hasAnyUsers() && Boolean(localStorage.getItem(S.STORAGE_KEY));

    mainArea.innerHTML = `
      <section class="auth-shell" aria-label="Quick Tap Account Access">
        <div class="auth-brand">
          <div class="auth-brand-mark">${I.get('brandMark')}</div>
          <div class="auth-brand-title">Quick Tap</div>
          <div class="auth-brand-sub">${
            authMode === 'login'
              ? 'Sign in to manage your digital NFC cards'
              : 'Create your free Quick Tap account'
          }</div>
        </div>

        <div class="auth-tabs" role="tablist">
          <button type="button" class="auth-tab-btn ${authMode === 'login' ? 'active' : ''}" id="authTabLogin" role="tab" aria-selected="${authMode === 'login'}">Login</button>
          <button type="button" class="auth-tab-btn ${authMode === 'register' ? 'active' : ''}" id="authTabRegister" role="tab" aria-selected="${authMode === 'register'}">Register</button>
        </div>

        <div class="auth-error hidden" id="authError"></div>

        ${
          authMode === 'login'
            ? `
          <form id="loginForm" novalidate>
            <div class="field" style="margin-top:0">
              <label for="loginIdentifier">Username, Email, or Mobile Number</label>
              <input class="input" id="loginIdentifier" autocomplete="username" placeholder="e.g. ajay-mishra or you@email.com">
            </div>
            <div class="field">
              <label for="loginPassword">Password</label>
              <div class="password-wrap">
                <input class="input" id="loginPassword" type="password" autocomplete="current-password" placeholder="Enter your password">
                <button type="button" class="password-eye" id="loginPwdEye" aria-label="Show password">${I.get('eye')}</button>
              </div>
            </div>
            <button type="submit" class="btn btn-gold btn-full" style="margin-top:18px;padding:12px">Sign In to Quick Tap</button>
          </form>
          <div class="auth-switch-hint">
            New to Quick Tap? <button type="button" id="goRegisterBtn">Create an account</button>
          </div>
        `
            : `
          <form id="registerForm" novalidate>
            <div class="field" style="margin-top:0">
              <label for="regName">Full Name</label>
              <input class="input" id="regName" autocomplete="name" placeholder="Ajay Mishra">
            </div>
            <div class="field">
              <label for="regUsername">Username (for login & card link)</label>
              <input class="input" id="regUsername" autocomplete="username" placeholder="ajay-mishra">
            </div>
            <div class="field">
              <label for="regMobile">Mobile Number</label>
              <input class="input" id="regMobile" type="tel" autocomplete="tel" placeholder="+91 9876543210">
            </div>
            <div class="field">
              <label for="regEmail">Email Address</label>
              <input class="input" id="regEmail" type="email" autocomplete="email" placeholder="you@example.com">
            </div>
            <div class="field">
              <label for="regPassword">Password (min 6 characters)</label>
              <div class="password-wrap">
                <input class="input" id="regPassword" type="password" autocomplete="new-password" placeholder="Create a strong password">
                <button type="button" class="password-eye" id="regPwdEye" aria-label="Show password">${I.get('eye')}</button>
              </div>
            </div>
            <div class="field">
              <label for="regConfirm">Confirm Password</label>
              <div class="password-wrap">
                <input class="input" id="regConfirm" type="password" autocomplete="new-password" placeholder="Re-enter your password">
                <button type="button" class="password-eye" id="regConfirmEye" aria-label="Show password">${I.get('eye')}</button>
              </div>
            </div>
            ${
              canImportLegacy
                ? `<label class="auth-check-row">
                    <input type="checkbox" id="importLegacyChk" checked>
                    <span>Keep my existing local Quick Tap card links & design</span>
                  </label>`
                : ''
            }
            <button type="submit" class="btn btn-gold btn-full" style="margin-top:18px;padding:12px">Register & Open Studio</button>
          </form>
          <div class="auth-switch-hint">
            Already have an account? <button type="button" id="goLoginBtn">Sign in here</button>
          </div>
        `
        }

        <div class="auth-note">
          ${
            Auth && Auth.isCloudEnabled()
              ? '✓ Connected to Google Sheets database — login works on any phone or computer.'
              : 'Local mode active. Paste your Google Apps Script URL in <code>js/config.js</code> to sync accounts &amp; NFC cards across all devices.'
          }
        </div>
      </section>
    `;

    const errEl = mainArea.querySelector('#authError');
    function showError(msg) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }

    mainArea.querySelector('#authTabLogin')?.addEventListener('click', () => { authMode = 'login'; render(); });
    mainArea.querySelector('#authTabRegister')?.addEventListener('click', () => { authMode = 'register'; render(); });
    mainArea.querySelector('#goRegisterBtn')?.addEventListener('click', () => { authMode = 'register'; render(); });
    mainArea.querySelector('#goLoginBtn')?.addEventListener('click', () => { authMode = 'login'; render(); });

    if (authMode === 'login') {
      bindPasswordToggle(mainArea.querySelector('#loginPwdEye'), mainArea.querySelector('#loginPassword'));
      mainArea.querySelector('#loginForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.classList.add('hidden');
        const submitBtn = e.target.querySelector('button[type="submit"]');
        const prevHtml = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="btn-spinner" role="status" aria-label="Loading"></span>';
        const res = await Auth.login({
          identifier: mainArea.querySelector('#loginIdentifier').value,
          password: mainArea.querySelector('#loginPassword').value,
        });
        submitBtn.disabled = false;
        submitBtn.innerHTML = prevHtml;
        if (!res.ok) return showError(res.error);
        currentUser = res.user;
        stateStorageKey = Auth.userStateKey(currentUser.username);
        if (res.card && res.card.profile && Array.isArray(res.card.groups)) {
          state = { ...S.createStateForUser(currentUser), ...res.card, groups: S.cleanGroups(res.card.groups) };
          S.saveState(state, stateStorageKey);
        } else {
          state = S.loadState(stateStorageKey, currentUser);
        }
        activeView = 'editor';
        activeTab = 'profile';
        toast(`Welcome back, ${currentUser.name}!`);
        render();
      });
    } else {
      const nameInput = mainArea.querySelector('#regName');
      const userInput = mainArea.querySelector('#regUsername');
      let userManuallyEdited = false;
      userInput.addEventListener('input', () => { userManuallyEdited = true; });
      nameInput.addEventListener('input', () => {
        if (!userManuallyEdited) {
          userInput.value = nameInput.value
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        }
      });

      bindPasswordToggle(mainArea.querySelector('#regPwdEye'), mainArea.querySelector('#regPassword'));
      bindPasswordToggle(mainArea.querySelector('#regConfirmEye'), mainArea.querySelector('#regConfirm'));

      mainArea.querySelector('#registerForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.classList.add('hidden');
        const submitBtn = e.target.querySelector('button[type="submit"]');
        const prevHtml = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="btn-spinner" role="status" aria-label="Loading"></span>';
        const importLegacy = Boolean(mainArea.querySelector('#importLegacyChk')?.checked);
        const res = await Auth.register({
          name: nameInput.value,
          username: userInput.value,
          mobile: mainArea.querySelector('#regMobile').value,
          email: mainArea.querySelector('#regEmail').value,
          password: mainArea.querySelector('#regPassword').value,
          confirmPassword: mainArea.querySelector('#regConfirm').value,
        });
        submitBtn.disabled = false;
        submitBtn.innerHTML = prevHtml;
        if (!res.ok) return showError(res.error);

        currentUser = res.user;
        stateStorageKey = Auth.userStateKey(currentUser.username);
        if (importLegacy && localStorage.getItem(S.STORAGE_KEY)) {
          state = S.loadState(S.STORAGE_KEY);
          state.profile.name = currentUser.name;
          state.profile.alias = currentUser.username;
        } else {
          state = S.createStateForUser(currentUser);
        }
        persist(true);
        if (Auth.isCloudEnabled()) {
          await Auth.saveCardToCloud(currentUser.username, state);
        }
        activeView = 'editor';
        activeTab = 'profile';
        toast(`Account created! Welcome, ${currentUser.name}.`);
        render();
      });
    }
  }

  function openAccountModal() {
    if (!currentUser) return;
    openModal(
      `
      <div class="modal-head">
        <h3>${I.get('profile')}<span>Account</span></h3>
        <button class="icon-btn" data-close-modal aria-label="Close">${I.get('close')}</button>
      </div>
      <div class="cred-row">
        <div class="cred-row-meta">
          <div class="cred-row-label">Full Name</div>
          <div class="cred-row-val">${esc(currentUser.name)}</div>
        </div>
      </div>
      <div class="cred-row">
        <div class="cred-row-meta">
          <div class="cred-row-label">Username</div>
          <div class="cred-row-val">@${esc(currentUser.username)}</div>
        </div>
      </div>
      <div class="cred-row">
        <div class="cred-row-meta">
          <div class="cred-row-label">Mobile Number</div>
          <div class="cred-row-val">${esc(currentUser.mobile)}</div>
        </div>
      </div>
      <div class="cred-row">
        <div class="cred-row-meta">
          <div class="cred-row-label">Email</div>
          <div class="cred-row-val">${esc(currentUser.email)}</div>
        </div>
      </div>
      <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
        <button type="button" class="btn btn-outline" style="flex:1" id="accEditProfileBtn">${I.get('edit')}<span>Edit Card Profile</span></button>
        <button type="button" class="btn btn-danger" style="flex:1" id="accLogoutBtn">Logout</button>
      </div>
      `,
      (box) => {
        box.querySelector('#accEditProfileBtn').addEventListener('click', () => {
          closeModal();
          activeView = 'editor';
          activeTab = 'profile';
          render();
        });
        box.querySelector('#accLogoutBtn').addEventListener('click', () => {
          Auth.logout();
          currentUser = null;
          authMode = 'login';
          closeModal();
          toast('Logged out successfully.');
          render();
        });
      }
    );
  }

  /* ------------------------------------------------------------------
     Render Router
  ------------------------------------------------------------------ */
  function render() {
    applyI18n();
    document.body.classList.toggle('public-card-mode', isPublicCardMode);
    document.body.classList.toggle('auth-gate-mode', !isPublicCardMode && !currentUser);
    publicExitFab.classList.toggle('hidden', !isPublicCardMode || isDirectPublicRoute);

    if (isPublicCardMode) {
      applyDocumentBranding();
      subTabsEl.classList.add('hidden');
      renderPreviewTab(true);
      return;
    }

    if (!currentUser && Auth) {
      document.title = 'Quick Tap — Login / Register';
      subTabsEl.classList.add('hidden');
      renderAuthGate();
      return;
    }

    applyDocumentBranding();
    updateNavAvatar();

    // Update top nav active highlight
    document.querySelectorAll('.nav-link').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === activeView);
    });

    // Update sub tabs visibility and highlight
    subTabsEl.classList.toggle('hidden', activeView !== 'editor');
    document.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });

    if (activeView === 'home') return renderHomeView();
    if (activeView === 'pricing') return renderPricingView();
    if (activeView === 'support') return renderSupportView();

    switch (activeTab) {
      case 'profile': return renderProfileTab();
      case 'links': return renderLinksTab();
      case 'design': return renderDesignTab();
      case 'share': return renderShareTab();
      case 'preview': return renderPreviewTab(false);
      default: return renderProfileTab();
    }
  }

  /* ------------------------------------------------------------------
     TAB 1: Profile (+ Unlocked Brand Customization)
  ------------------------------------------------------------------ */
  function renderProfileTab() {
    const p = state.profile;
    const b = state.brand;
    const avatarHtml = p.avatar
      ? `<img src="${esc(p.avatar)}" alt="${esc(p.name)}">`
      : esc((p.name || 'Q').charAt(0).toUpperCase());

    mainArea.innerHTML = `
      <div class="container-narrow">
        <section class="card">
          <h2 class="card-title"><span>${esc(S.t(state.language, 'general'))}</span></h2>

          <div class="sub-box">
            <div class="sub-box-label">Profile picture</div>
            <div class="avatar-editor">
              <div class="avatar-circle">${avatarHtml}</div>
              <div class="avatar-actions">
                <label class="btn btn-outline btn-sm" style="cursor:pointer">
                  ${I.get('camera')}<span>Upload photo</span>
                  <input type="file" id="avatarInput" accept="image/*" hidden>
                </label>
                ${
                  p.avatar
                    ? `<button type="button" class="icon-btn danger" id="removeAvatarBtn" title="Remove photo">${I.get('trash')}</button>`
                    : ''
                }
              </div>
            </div>
            <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div>
                <div style="font-size:.82rem;font-weight:600;color:var(--text-primary)">Profile Banner (LinkedIn-style)</div>
                <div style="font-size:.75rem;color:var(--text-muted)">${p.banner ? 'Custom banner uploaded' : 'Optional cover banner above your photo'}</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center">
                <label class="btn btn-outline btn-sm" style="cursor:pointer" for="bannerInput">${I.get('plus')}<span>${p.banner ? 'Change Banner' : 'Upload Banner'}</span></label>
                ${p.banner ? `<button type="button" class="btn btn-outline btn-sm" id="removeBannerBtn">Remove</button>` : ''}
                <input type="file" id="bannerInput" accept="image/*" hidden>
              </div>
            </div>
          </div>

          <div class="sub-box">
            <div class="sub-box-head">
              <div>
                <div class="sub-box-label">Alias</div>
                ${
                  editingField === 'alias'
                    ? `<div class="inline-edit-row">
                        <input class="input" id="aliasEditInput" value="${esc(p.alias)}" placeholder="your-alias">
                        <button class="btn btn-gold btn-sm" id="saveAliasBtn">${I.get('check')}</button>
                        <button class="btn btn-dark btn-sm" id="cancelFieldBtn">${I.get('close')}</button>
                      </div>`
                    : `<div class="sub-box-value">@${esc(p.alias)}</div>`
                }
              </div>
              ${editingField === 'alias' ? '' : `<button class="icon-btn" id="editAliasBtn" title="Edit alias">${I.get('edit')}</button>`}
            </div>
          </div>

          <div class="sub-box">
            <div class="sub-box-head">
              <div>
                <div class="sub-box-label">Profile name</div>
                ${
                  editingField === 'name'
                    ? `<div class="inline-edit-row">
                        <input class="input" id="nameEditInput" value="${esc(p.name)}" placeholder="Your name">
                        <button class="btn btn-gold btn-sm" id="saveNameBtn">${I.get('check')}</button>
                        <button class="btn btn-dark btn-sm" id="cancelFieldBtn">${I.get('close')}</button>
                      </div>`
                    : `<div class="sub-box-value" style="color:var(--text-primary);font-weight:700">${esc(p.name)}</div>`
                }
              </div>
              ${editingField === 'name' ? '' : `<button class="icon-btn" id="editNameBtn" title="Edit profile name">${I.get('edit')}</button>`}
            </div>
          </div>

          <div class="sub-box">
            <div class="sub-box-head">
              <div class="sub-box-label">Short description</div>
              <label class="switch">
                <input type="checkbox" id="toggleDesc" ${p.showDescription ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
            ${
              p.showDescription
                ? `<div class="field"><textarea class="textarea" id="descInput" placeholder="Write a short bio, tagline, or role...">${esc(p.description)}</textarea></div>`
                : ''
            }
          </div>

          <div class="sub-box">
            <div class="sub-box-head">
              <div>
                <div class="sub-box-label">Profile activation</div>
                <div class="status-badge ${p.enabled ? 'enabled' : 'disabled'}">
                  ${I.get('profile')}
                  <span>${p.enabled ? 'Profile enabled' : 'Profile disabled'}</span>
                </div>
              </div>
              <label class="switch">
                <input type="checkbox" id="toggleEnabled" ${p.enabled ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title">
            <span>${esc(S.t(state.language, 'brandCustomization'))}</span>
          </h2>

          <div class="sub-box">
            <div class="sub-box-head">
              <span class="sub-box-label">Title</span>
              <label class="switch">
                <input type="checkbox" id="toggleBrandTitle" ${b.customTitleEnabled ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
            <div class="sub-box-hint">${I.get('info')}<span>Displayed in the browser tab and search engines. Default: ${esc(p.name)} - Quick Tap</span></div>
            ${
              b.customTitleEnabled
                ? `<div class="field"><input class="input" id="brandTitleInput" value="${esc(b.customTitle)}" placeholder="e.g. Ajay Mishra - Quick Tap"></div>`
                : ''
            }
          </div>

          <div class="sub-box">
            <div class="sub-box-head">
              <span class="sub-box-label">Logo</span>
              <label class="switch">
                <input type="checkbox" id="toggleBrandLogo" ${b.customLogoEnabled ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
            <div class="sub-box-hint">${I.get('info')}<span>Displayed at the bottom of your Quick Tap profile page.</span></div>
            ${
              b.customLogoEnabled
                ? `<div class="field">
                    <label>Footer badge text</label>
                    <input class="input" id="brandLogoText" value="${esc(b.customLogoText)}" placeholder="Quick Tap">
                    <div style="display:flex;align-items:center;gap:10px;margin-top:8px;flex-wrap:wrap">
                      ${b.customLogoImage ? `<img src="${esc(b.customLogoImage)}" class="logo-upload-preview" alt="Logo">` : ''}
                      <label class="btn btn-dark btn-sm" style="cursor:pointer">
                        ${I.get('upload')}<span>Upload Logo Image</span>
                        <input type="file" id="brandLogoFile" accept="image/*" hidden>
                      </label>
                      ${b.customLogoImage ? `<button type="button" class="btn btn-danger btn-sm" id="removeBrandLogo">${I.get('trash')}<span>Use text badge</span></button>` : ''}
                    </div>
                  </div>`
                : ''
            }
          </div>

          <div class="sub-box">
            <div class="sub-box-head">
              <span class="sub-box-label">Icon (Favicon)</span>
              <label class="switch">
                <input type="checkbox" id="toggleBrandIcon" ${b.customIconEnabled ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
            <div class="sub-box-hint">${I.get('info')}<span>Displayed in the browser tab next to the page title.</span></div>
            ${
              b.customIconEnabled
                ? `<div class="field" style="flex-direction:row;align-items:center;gap:10px;flex-wrap:wrap">
                    ${b.customIconImage ? `<img src="${esc(b.customIconImage)}" class="logo-upload-preview" alt="Favicon">` : ''}
                    <label class="btn btn-dark btn-sm" style="cursor:pointer">
                      ${I.get('upload')}<span>Upload Favicon</span>
                      <input type="file" id="brandIconFile" accept="image/*" hidden>
                    </label>
                    ${b.customIconImage ? `<button type="button" class="btn btn-danger btn-sm" id="removeBrandIcon">${I.get('trash')}<span>Reset</span></button>` : ''}
                  </div>`
                : ''
            }
          </div>
        </section>
      </div>
    `;

    // Profile handlers
    mainArea.querySelector('#bannerInput')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const img = new Image();
      const url = URL.createObjectURL(f);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxW = 900;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        state.profile.banner = canvas.toDataURL('image/jpeg', 0.82);
        persist();
        renderProfileTab();
        toast('Profile banner updated!');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        toast('Could not load banner image.');
      };
      img.src = url;
    });
    mainArea.querySelector('#removeBannerBtn')?.addEventListener('click', () => {
      state.profile.banner = '';
      persist();
      renderProfileTab();
      toast('Profile banner removed.');
    });

    mainArea.querySelector('#avatarInput')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      readFileAsDataUrl(f, 360, (url) => {
        state.profile.avatar = url;
        persist();
        renderProfileTab();
        toast('Profile picture updated!');
      });
    });
    mainArea.querySelector('#removeAvatarBtn')?.addEventListener('click', () => {
      state.profile.avatar = '';
      persist();
      renderProfileTab();
      toast('Profile picture removed.');
    });

    mainArea.querySelector('#editAliasBtn')?.addEventListener('click', () => {
      editingField = 'alias';
      renderProfileTab();
      mainArea.querySelector('#aliasEditInput')?.focus();
    });
    mainArea.querySelector('#editNameBtn')?.addEventListener('click', () => {
      editingField = 'name';
      renderProfileTab();
      mainArea.querySelector('#nameEditInput')?.focus();
    });
    mainArea.querySelector('#cancelFieldBtn')?.addEventListener('click', () => {
      editingField = null;
      renderProfileTab();
    });
    mainArea.querySelector('#saveAliasBtn')?.addEventListener('click', () => {
      const raw = mainArea.querySelector('#aliasEditInput').value.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_-]/g, '-');
      if (raw) state.profile.alias = raw.toLowerCase();
      editingField = null;
      persist();
      renderProfileTab();
      toast('Alias saved!');
    });
    mainArea.querySelector('#saveNameBtn')?.addEventListener('click', () => {
      const val = mainArea.querySelector('#nameEditInput').value.trim();
      if (val) state.profile.name = val;
      editingField = null;
      persist();
      renderProfileTab();
      toast('Profile name saved!');
    });
    mainArea.querySelector('#toggleDesc')?.addEventListener('change', (e) => {
      state.profile.showDescription = e.target.checked;
      persist();
      renderProfileTab();
    });
    mainArea.querySelector('#descInput')?.addEventListener('input', (e) => {
      state.profile.description = e.target.value;
      persist(true);
    });
    mainArea.querySelector('#toggleEnabled')?.addEventListener('change', (e) => {
      state.profile.enabled = e.target.checked;
      persist();
      renderProfileTab();
      toast(e.target.checked ? 'Profile enabled!' : 'Profile disabled.');
    });

    // Brand customization handlers
    mainArea.querySelector('#toggleBrandTitle')?.addEventListener('change', (e) => {
      state.brand.customTitleEnabled = e.target.checked;
      persist();
      renderProfileTab();
    });
    mainArea.querySelector('#brandTitleInput')?.addEventListener('input', (e) => {
      state.brand.customTitle = e.target.value;
      persist(true);
    });
    mainArea.querySelector('#toggleBrandLogo')?.addEventListener('change', (e) => {
      state.brand.customLogoEnabled = e.target.checked;
      persist();
      renderProfileTab();
    });
    mainArea.querySelector('#brandLogoText')?.addEventListener('input', (e) => {
      state.brand.customLogoText = e.target.value;
      persist(true);
    });
    mainArea.querySelector('#brandLogoFile')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      readFileAsDataUrl(f, 260, (url) => {
        state.brand.customLogoImage = url;
        persist();
        renderProfileTab();
        toast('Custom logo uploaded!');
      }, true);
    });
    mainArea.querySelector('#removeBrandLogo')?.addEventListener('click', () => {
      state.brand.customLogoImage = '';
      persist();
      renderProfileTab();
    });
    mainArea.querySelector('#toggleBrandIcon')?.addEventListener('change', (e) => {
      state.brand.customIconEnabled = e.target.checked;
      persist();
      renderProfileTab();
    });
    mainArea.querySelector('#brandIconFile')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      readFileAsDataUrl(f, 128, (url) => {
        state.brand.customIconImage = url;
        persist();
        renderProfileTab();
        toast('Favicon updated!');
      }, true);
    });
    mainArea.querySelector('#removeBrandIcon')?.addEventListener('click', () => {
      state.brand.customIconImage = '';
      persist();
      renderProfileTab();
    });
  }

  /* ------------------------------------------------------------------
     TAB 2: Links (Groups, Drag & Drop, Wi-Fi, UPI, vCard, Video, Clicks)
  ------------------------------------------------------------------ */
  function renderLinksTab() {
    const groupsHtml = state.groups
      .map((g, gIdx) => {
        const linksHtml = g.links
          .map((l, lIdx) => {
            const typeClass = l.type === 'upi' ? 'upi' : l.type === 'review' ? 'review' : '';
            const subtitle = S.formatLinkSubtitle(l);
            return `
              <div class="link-item ${l.enabled === false ? 'disabled-link' : ''}" draggable="true" data-link-id="${esc(l.id)}" data-group-id="${esc(g.id)}">
                <div class="link-item-top">
                  <span class="link-type-pill ${typeClass}">
                    ${I.detectLinkIcon(l)}
                    <span>${esc(S.linkTypeLabel(l.type))}</span>
                  </span>
                  <div class="link-item-actions">
                    <button class="icon-btn" data-move-link-up="${esc(l.id)}" data-gid="${esc(g.id)}" title="Move up" ${lIdx === 0 ? 'disabled style="opacity:.3"' : ''}>${I.get('arrowUp')}</button>
                    <button class="icon-btn" data-move-link-down="${esc(l.id)}" data-gid="${esc(g.id)}" title="Move down" ${lIdx === g.links.length - 1 ? 'disabled style="opacity:.3"' : ''}>${I.get('arrowDown')}</button>
                    <button class="icon-btn" data-edit-link="${esc(l.id)}" title="Edit link">${I.get('edit')}</button>
                    <button class="icon-btn danger" data-del-link="${esc(l.id)}" title="Delete link">${I.get('trash')}</button>
                    <span class="icon-btn drag-handle" title="Drag to reorder">${I.get('grip')}</span>
                  </div>
                </div>
                <div class="link-item-title">${esc(l.title || S.linkTypeLabel(l.type))}</div>
                <div class="link-item-sub">${esc(subtitle)}</div>
                <div class="link-item-footer">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <button type="button" class="clicks-btn" data-clicks-link="${esc(l.id)}">
                      ${I.get('chart')}<span>Clicks: ${Number(l.clicks || 0)}</span>
                    </button>
                    ${l.type === 'upi' ? `<button type="button" class="btn btn-dark btn-sm" data-test-upi="${esc(l.id)}">${I.get('upi')}<span>Test Pay UPI</span></button>` : ''}
                    ${l.type === 'review' ? `<button type="button" class="btn btn-dark btn-sm" data-test-review="${esc(l.id)}">${I.get('review')}<span>Test Review</span></button>` : ''}
                  </div>
                  <label class="switch" title="Show/hide link on card">
                    <input type="checkbox" data-toggle-link="${esc(l.id)}" ${l.enabled !== false ? 'checked' : ''}>
                    <span class="slider"></span>
                  </label>
                </div>
              </div>
            `;
          })
          .join('');

        return `
          <section class="group-card" draggable="true" data-group-card="${esc(g.id)}">
            <div class="group-header">
              <div class="group-header-left">
                <span class="group-bookmark">${I.get('bookmark')}</span>
                <span class="group-name">${esc(g.name)}</span>
              </div>
              <div class="group-header-actions">
                <button class="icon-btn" data-move-group-up="${esc(g.id)}" title="Move group up" ${gIdx === 0 ? 'disabled style="opacity:.3"' : ''}>${I.get('arrowUp')}</button>
                <button class="icon-btn" data-move-group-down="${esc(g.id)}" title="Move group down" ${gIdx === state.groups.length - 1 ? 'disabled style="opacity:.3"' : ''}>${I.get('arrowDown')}</button>
                <button class="icon-btn" data-edit-group="${esc(g.id)}" title="Rename group">${I.get('edit')}</button>
                <button class="icon-btn danger" data-del-group="${esc(g.id)}" title="Delete group">${I.get('trash')}</button>
                <span class="icon-btn drag-handle" title="Drag group">${I.get('grip')}</span>
              </div>
            </div>
            <div class="link-list">
              ${linksHtml || `<div style="font-size:.84rem;color:var(--text-muted);text-align:center;padding:12px">No links in this group yet.</div>`}
            </div>
            <div class="group-add-bar">
              <button type="button" class="btn btn-gold btn-sm" data-add-link="${esc(g.id)}">${I.get('plus')}<span>${esc(S.t(state.language, 'addLink'))}</span></button>
              <button type="button" class="btn btn-outline btn-sm" data-quick-type="review" data-gid="${esc(g.id)}">${I.get('review')}<span>+ Google Review</span></button>
            </div>
          </section>
        `;
      })
      .join('');

    mainArea.innerHTML = `
      <div class="container-narrow">
        <div class="links-toolbar">
          <div class="links-toolbar-title">Manage Links & Groups (${totalLinks()})</div>
          <div class="links-toolbar-actions">
            <button class="btn btn-gold btn-sm" id="addGroupBtn">${I.get('plus')}<span>${esc(S.t(state.language, 'addGroup'))}</span></button>
          </div>
        </div>
        ${groupsHtml || `<div class="card" style="text-align:center;color:var(--text-muted)">Create your first link group to get started.</div>`}
      </div>
    `;

    // Add group
    mainArea.querySelector('#addGroupBtn')?.addEventListener('click', () => openGroupModal(null));
    mainArea.querySelectorAll('[data-edit-group]').forEach((btn) =>
      btn.addEventListener('click', () => openGroupModal(btn.dataset.editGroup))
    );
    mainArea.querySelectorAll('[data-del-group]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const g = state.groups.find((x) => x.id === btn.dataset.delGroup);
        if (!g) return;
        if (!confirm(`Delete group "${g.name}" and all its links?`)) return;
        state.groups = state.groups.filter((x) => x.id !== g.id);
        persist();
        renderLinksTab();
        toast('Group deleted.');
      })
    );

    // Move group up/down
    mainArea.querySelectorAll('[data-move-group-up]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const i = state.groups.findIndex((x) => x.id === btn.dataset.moveGroupUp);
        if (i > 0) {
          [state.groups[i - 1], state.groups[i]] = [state.groups[i], state.groups[i - 1]];
          persist();
          renderLinksTab();
        }
      })
    );
    mainArea.querySelectorAll('[data-move-group-down]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const i = state.groups.findIndex((x) => x.id === btn.dataset.moveGroupDown);
        if (i >= 0 && i < state.groups.length - 1) {
          [state.groups[i], state.groups[i + 1]] = [state.groups[i + 1], state.groups[i]];
          persist();
          renderLinksTab();
        }
      })
    );

    // Add / Edit / Delete / Toggle / Move links
    mainArea.querySelectorAll('[data-add-link]').forEach((btn) =>
      btn.addEventListener('click', () => openLinkModal(btn.dataset.addLink, null, 'url'))
    );
    mainArea.querySelectorAll('[data-quick-type]').forEach((btn) =>
      btn.addEventListener('click', () => openLinkModal(btn.dataset.gid, null, btn.dataset.quickType))
    );
    mainArea.querySelectorAll('[data-edit-link]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const hit = findLink(btn.dataset.editLink);
        if (hit) openLinkModal(hit.group.id, hit.link.id);
      })
    );
    mainArea.querySelectorAll('[data-del-link]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const hit = findLink(btn.dataset.delLink);
        if (!hit) return;
        hit.group.links.splice(hit.index, 1);
        persist();
        renderLinksTab();
        toast('Link deleted.');
      })
    );
    mainArea.querySelectorAll('[data-toggle-link]').forEach((chk) =>
      chk.addEventListener('change', () => {
        const hit = findLink(chk.dataset.toggleLink);
        if (!hit) return;
        hit.link.enabled = chk.checked;
        persist();
        renderLinksTab();
      })
    );
    mainArea.querySelectorAll('[data-move-link-up]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const g = state.groups.find((x) => x.id === btn.dataset.gid);
        if (!g) return;
        const i = g.links.findIndex((x) => x.id === btn.dataset.moveLinkUp);
        if (i > 0) {
          [g.links[i - 1], g.links[i]] = [g.links[i], g.links[i - 1]];
          persist();
          renderLinksTab();
        }
      })
    );
    mainArea.querySelectorAll('[data-move-link-down]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const g = state.groups.find((x) => x.id === btn.dataset.gid);
        if (!g) return;
        const i = g.links.findIndex((x) => x.id === btn.dataset.moveLinkDown);
        if (i >= 0 && i < g.links.length - 1) {
          [g.links[i], g.links[i + 1]] = [g.links[i + 1], g.links[i]];
          persist();
          renderLinksTab();
        }
      })
    );
    mainArea.querySelectorAll('[data-clicks-link]').forEach((btn) =>
      btn.addEventListener('click', () => openClicksModal(btn.dataset.clicksLink))
    );
    mainArea.querySelectorAll('[data-test-review]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const hit = findLink(btn.dataset.testReview);
        if (hit) openReviewModal(hit.link);
      })
    );

    // Drag & Drop for links
    mainArea.querySelectorAll('[data-link-id]').forEach((el) => {
      el.addEventListener('dragstart', (e) => {
        e.stopPropagation();
        dragState = { kind: 'link', linkId: el.dataset.linkId, groupId: el.dataset.groupId };
        el.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragend', () => {
        el.classList.remove('dragging');
        mainArea.querySelectorAll('.drag-over').forEach((x) => x.classList.remove('drag-over'));
        dragState = null;
      });
      el.addEventListener('dragover', (e) => {
        if (!dragState || dragState.kind !== 'link' || dragState.linkId === el.dataset.linkId) return;
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('drag-over');
      });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (e) => {
        if (!dragState || dragState.kind !== 'link') return;
        e.preventDefault();
        e.stopPropagation();
        const src = findLink(dragState.linkId);
        const dst = findLink(el.dataset.linkId);
        if (src && dst && src.link.id !== dst.link.id) {
          src.group.links.splice(src.index, 1);
          const targetIdx = dst.group.links.findIndex((x) => x.id === dst.link.id);
          dst.group.links.splice(targetIdx, 0, src.link);
          persist();
          renderLinksTab();
          toast('Link reordered!');
        }
      });
    });

    // Drag & Drop for groups
    mainArea.querySelectorAll('[data-group-card]').forEach((card) => {
      card.addEventListener('dragstart', () => {
        dragState = { kind: 'group', groupId: card.dataset.groupCard };
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        mainArea.querySelectorAll('.drag-over').forEach((x) => x.classList.remove('drag-over'));
        dragState = null;
      });
      card.addEventListener('dragover', (e) => {
        if (!dragState) return;
        e.preventDefault();
        if (dragState.kind === 'group' && dragState.groupId !== card.dataset.groupCard) {
          card.classList.add('drag-over');
        }
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
      card.addEventListener('drop', (e) => {
        if (!dragState) return;
        e.preventDefault();
        const targetGid = card.dataset.groupCard;
        if (dragState.kind === 'group' && dragState.groupId !== targetGid) {
          const from = state.groups.findIndex((x) => x.id === dragState.groupId);
          const to = state.groups.findIndex((x) => x.id === targetGid);
          if (from >= 0 && to >= 0) {
            const [moved] = state.groups.splice(from, 1);
            state.groups.splice(to, 0, moved);
            persist();
            renderLinksTab();
            toast('Group reordered!');
          }
        } else if (dragState.kind === 'link') {
          const src = findLink(dragState.linkId);
          const dstGroup = state.groups.find((x) => x.id === targetGid);
          if (src && dstGroup && src.group.id !== dstGroup.id) {
            src.group.links.splice(src.index, 1);
            dstGroup.links.push(src.link);
            persist();
            renderLinksTab();
            toast(`Moved to "${dstGroup.name}"!`);
          }
        }
      });
    });
  }

  function openGroupModal(groupId) {
    const existing = groupId ? state.groups.find((g) => g.id === groupId) : null;
    openModal(
      `
      <div class="modal-head">
        <h3>${I.get('bookmark')}<span>${existing ? 'Rename Group' : 'New Link Group'}</span></h3>
        <button class="icon-btn" data-close-modal>${I.get('close')}</button>
      </div>
      <div class="field">
        <label>Group name</label>
        <input class="input" id="groupNameInput" value="${esc(existing ? existing.name : '')}" placeholder="e.g. Payment Option, Wi-Fi Access, Social">
      </div>
      <div class="modal-actions">
        <button class="btn btn-dark" data-close-modal>Cancel</button>
        <button class="btn btn-gold" id="saveGroupBtn">${I.get('save')}<span>Save</span></button>
      </div>
      `,
      (box) => {
        const input = box.querySelector('#groupNameInput');
        input.focus();
        box.querySelector('#saveGroupBtn').addEventListener('click', () => {
          const name = input.value.trim();
          if (!name) return toast('Please enter a group name.');
          if (existing) {
            existing.name = name;
          } else {
            state.groups.push({ id: S.uid('grp'), name, links: [] });
          }
          persist();
          closeModal();
          renderLinksTab();
          toast(existing ? 'Group updated!' : 'Group created!');
        });
      }
    );
  }

  function openLinkModal(groupId, linkId, initialType) {
    const group = state.groups.find((g) => g.id === groupId);
    if (!group) return;
    const existing = linkId ? group.links.find((l) => l.id === linkId) : null;
    let draft = existing
      ? { ...existing }
      : {
          id: S.uid('lnk'),
          type: initialType || 'url',
          title: initialType === 'upi' ? 'Pay upi' : initialType === 'review' ? 'Leave a Google Review' : '',
          url: '',
          email: '',
          subject: '',
          phone: '',
          message: '',
          fullName: state.profile.name,
          org: '',
          jobTitle: '',
          website: '',
          address: '',
          upiId: '',
          payeeName: state.profile.name,
          amount: '',
          note: 'Quick Tap Payment',
          businessName: state.profile.name,
          category: 'general',
          feedbackPhone: '',
          enabled: true,
          clicks: 0,
          clickLog: [],
        };

    const types = ['url', 'appointment', 'review', 'phone', 'email', 'sms', 'vcard', 'video'];

    function renderFields(type) {
      switch (type) {
        case 'email':
          return `
            <div class="field"><label>Email address</label><input class="input" data-f="email" type="email" value="${esc(draft.email)}" placeholder="hello@example.com"></div>
            <div class="field"><label>Subject (optional)</label><input class="input" data-f="subject" value="${esc(draft.subject)}" placeholder="Inquiry from Quick Tap"></div>
          `;
        case 'phone':
          return `<div class="field"><label>Phone number</label><input class="input" data-f="phone" value="${esc(draft.phone)}" placeholder="+91 9876543210"></div>`;
        case 'sms':
          return `
            <div class="field"><label>Phone number</label><input class="input" data-f="phone" value="${esc(draft.phone)}" placeholder="+91 9876543210"></div>
            <div class="field"><label>Default message (optional)</label><input class="input" data-f="message" value="${esc(draft.message)}" placeholder="Hi! I tapped your Quick Tap card."></div>
          `;
        case 'vcard':
          return `
            <div class="field"><label>Full name</label><input class="input" data-f="fullName" value="${esc(draft.fullName)}" placeholder="Ajay Mishra"></div>
            <div class="field"><label>Company / Organization</label><input class="input" data-f="org" value="${esc(draft.org)}" placeholder="Quick Tap"></div>
            <div class="field"><label>Job title</label><input class="input" data-f="jobTitle" value="${esc(draft.jobTitle)}" placeholder="Founder"></div>
            <div class="field"><label>Phone</label><input class="input" data-f="phone" value="${esc(draft.phone)}" placeholder="+91 9876543210"></div>
            <div class="field"><label>Email</label><input class="input" data-f="email" value="${esc(draft.email)}" placeholder="you@company.com"></div>
            <div class="field"><label>Website</label><input class="input" data-f="website" value="${esc(draft.website)}" placeholder="https://quicktap.link"></div>
            <div class="field"><label>Address</label><input class="input" data-f="address" value="${esc(draft.address)}" placeholder="City, Country"></div>
          `;
        case 'video':
          return `<div class="field"><label>Video URL (YouTube, Vimeo, or MP4)</label><input class="input" data-f="url" value="${esc(draft.url)}" placeholder="https://youtube.com/watch?v=..."></div>`;
        case 'appointment':
          return `
            <div class="field"><label>Host / Business Name</label><input class="input" data-f="businessName" value="${esc(draft.businessName)}" placeholder="e.g. Ajay Mishra"></div>
            <div class="field"><label>Duration (minutes)</label><input class="input" data-f="duration" type="number" min="15" step="15" value="${esc(draft.duration || '30')}" placeholder="30"></div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <div class="field"><label>Business Hours Start</label><input class="input" data-f="bizStart" type="time" value="${esc(draft.bizStart || '09:00')}"></div>
              <div class="field"><label>Business Hours End</label><input class="input" data-f="bizEnd" type="time" value="${esc(draft.bizEnd || '18:00')}"></div>
            </div>
            <div class="field"><label>Host WhatsApp Number (optional, for instant booking alerts)</label><input class="input" data-f="feedbackPhone" value="${esc(draft.feedbackPhone)}" placeholder="+91 9876543210"></div>
          `;
        case 'review': {
          const catOpts = Object.entries(S.REVIEW_CATEGORIES)
            .map(([k, v]) => `<option value="${k}" ${(draft.category || 'general') === k ? 'selected' : ''}>${esc(v.label)}</option>`)
            .join('');
          return `
            <div class="field"><label>Google Review Page URL</label><input class="input" data-f="url" value="${esc(draft.url)}" placeholder="https://g.page/r/YOUR_CODE/review"></div>
            <div class="field"><label>Business Name</label><input class="input" data-f="businessName" value="${esc(draft.businessName)}" placeholder="e.g. Royal Spice Cafe"></div>
            <div class="field"><label>Business Category (for review prompt ideas)</label>
              <select class="select" data-f="category">${catOpts}</select>
            </div>
            <div class="field"><label>Private Feedback WhatsApp Number (optional, for 1–3★ feedback)</label><input class="input" data-f="feedbackPhone" value="${esc(draft.feedbackPhone)}" placeholder="+91 9876543210"></div>
            <div class="note-box">1–3★ visitors see a private feedback form plus an always-available Google Review link (policy-safe). 4–5★ visitors see editable starter prompts tailored to your business category.</div>
          `;
        }
        default:
          return `<div class="field"><label>URL</label><input class="input" data-f="url" value="${esc(draft.url)}" placeholder="https://example.com"></div>`;
      }
    }

    function draw() {
      openModal(
        `
        <div class="modal-head">
          <h3>${I.get(draft.type)}<span>${existing ? 'Edit Link' : 'Add New Link'}</span></h3>
          <button class="icon-btn" data-close-modal>${I.get('close')}</button>
        </div>
        <div class="control-label">Link Type</div>
        <div class="type-grid">
          ${types
            .map(
              (t) => `<button type="button" class="type-tile ${draft.type === t ? 'active' : ''}" data-pick-type="${t}">
                ${I.get(t)}<span>${esc(S.linkTypeLabel(t))}</span>
              </button>`
            )
            .join('')}
        </div>
        <div class="field" style="margin-top:14px">
          <label>Button Title</label>
          <input class="input" data-f="title" value="${esc(draft.title)}" placeholder="e.g. Pay upi, Instagram, Website">
        </div>
        <div id="linkTypeFields">${renderFields(draft.type)}</div>
        <div class="modal-actions">
          <button class="btn btn-dark" data-close-modal>Cancel</button>
          <button class="btn btn-gold" id="saveLinkBtn">${I.get('save')}<span>${existing ? 'Update Link' : 'Add Link'}</span></button>
        </div>
        `,
        (box) => {
          function syncDraftFromInputs() {
            box.querySelectorAll('[data-f]').forEach((el) => {
              const key = el.dataset.f;
              draft[key] = el.type === 'checkbox' ? el.checked : el.value;
            });
          }

          box.querySelectorAll('[data-pick-type]').forEach((btn) => {
            btn.addEventListener('click', () => {
              syncDraftFromInputs();
              draft.type = btn.dataset.pickType;
              draw();
            });
          });

          box.querySelector('#saveLinkBtn').addEventListener('click', () => {
            syncDraftFromInputs();
            if (!draft.title.trim()) draft.title = S.linkTypeLabel(draft.type);
            if (draft.type === 'url') {
              if (!draft.url.trim()) return toast('Please enter a URL.');
              if (!/^https?:\/\//i.test(draft.url) && !draft.url.startsWith('#')) {
                draft.url = 'https://' + draft.url.trim();
              }
            }
            if (draft.type === 'video') {
              if (!draft.url.trim()) return toast('Please enter a video URL.');
              if (!/^https?:\/\//i.test(draft.url)) {
                draft.url = 'https://' + draft.url.trim();
              }
            }
            if (draft.type === 'email' && !draft.email.trim()) {
              return toast('Please enter an email address.');
            }
            if ((draft.type === 'phone' || draft.type === 'sms') && !draft.phone.trim()) {
              return toast('Please enter a phone number.');
            }
            if (draft.type === 'vcard') {
              if (!draft.fullName.trim()) return toast('Please enter a full name for the contact.');
              if (draft.website && !/^https?:\/\//i.test(draft.website.trim())) {
                draft.website = 'https://' + draft.website.trim();
              }
            }
            if (draft.type === 'upi' && !draft.upiId.trim()) {
              return toast('Please enter a UPI ID.');
            }
            if (draft.type === 'review') {
              if (!draft.url.trim()) return toast('Please paste your Google Review page URL.');
              if (!/^https?:\/\//i.test(draft.url.trim())) {
                draft.url = 'https://' + draft.url.trim();
              }
            }
            if (existing) {
              Object.assign(existing, draft);
            } else {
              group.links.push(draft);
            }
            persist();
            closeModal();
            renderLinksTab();
            toast(existing ? 'Link updated!' : 'Link added!');
          });
        }
      );
    }

    draw();
  }

  function openClicksModal(linkId) {
    const hit = findLink(linkId);
    if (!hit) return;
    const l = hit.link;
    const logs = Array.isArray(l.clickLog) ? l.clickLog : [];
    openModal(
      `
      <div class="modal-head">
        <h3>${I.get('chart')}<span>Click Analytics</span></h3>
        <button class="icon-btn" data-close-modal>${I.get('close')}</button>
      </div>
      <div class="sub-box" style="text-align:center">
        <div class="stat-num">${Number(l.clicks || 0)}</div>
        <div class="stat-label">Total clicks on <strong>${esc(l.title)}</strong></div>
      </div>
      <div style="margin-top:12px;max-height:180px;overflow-y:auto">
        ${
          logs.length
            ? logs.map((entry) => `<div style="font-size:.8rem;color:var(--text-secondary);padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06)">Clicked on ${esc(new Date(entry.at).toLocaleString())}</div>`).join('')
            : `<div style="font-size:.82rem;color:var(--text-muted);text-align:center;padding:14px">Tap this link in Preview to record live click timestamps.</div>`
        }
      </div>
      <div class="modal-actions">
        <button class="btn btn-danger btn-sm" id="resetClickBtn">Reset counter</button>
        <button class="btn btn-gold btn-sm" data-close-modal>Done</button>
      </div>
      `,
      (box) => {
        box.querySelector('#resetClickBtn').addEventListener('click', () => {
          l.clicks = 0;
          l.clickLog = [];
          persist();
          closeModal();
          renderLinksTab();
          toast('Click counter reset.');
        });
      }
    );
  }

  /* ------------------------------------------------------------------
     TAB 3: Design (Live Phone Preview)
  ------------------------------------------------------------------ */
  function renderDesignTab() {
    const d = state.design;
    const gBorderStyles = ['none', 'underline', 'overline', 'both', 'left', 'right', 'box', 'pill'];
    const lStyles = [
      'solid-sharp', 'solid-rounded', 'solid-pill',
      'outline-sharp', 'outline-rounded', 'outline-pill',
      'shadow-sharp', 'shadow-rounded', 'shadow-pill',
      'glass-sharp', 'glass-rounded', 'glass-pill',
    ];

    function colorControl(label, key) {
      return `
        <div class="control-label">${label}</div>
        <div class="color-row">
          <input type="color" data-color-picker="${key}" value="${esc(d[key] || '#000000')}">
          <input type="text" data-color-text="${key}" value="${esc(d[key] || '#000000')}" maxlength="9">
        </div>
      `;
    }

    mainArea.innerHTML = `
      <div class="container-wide">
        <div class="design-layout">
          <div class="design-controls">
            <button class="btn btn-gold btn-full" id="saveDesignBtn">${I.get('save')}<span>${esc(S.t(state.language, 'saveChanges'))}</span></button>

            <section class="design-section">
              <div class="design-section-title">
                <span>Template — Quick Tap</span>
              </div>
              <div class="template-grid">
                ${S.DESIGN_TEMPLATES.map((tpl) => {
                  const bg = tpl.design.bgType === 'gradient'
                    ? `linear-gradient(135deg, ${tpl.design.bgGradientStart}, ${tpl.design.bgGradientEnd})`
                    : tpl.design.bgColor;
                  return `<button type="button" class="template-chip ${d.template === tpl.id ? 'active' : ''}" data-apply-tpl="${tpl.id}">
                    <span class="template-swatch" style="background:${bg}"></span>
                    <span class="template-name">${esc(tpl.label)}</span>
                  </button>`;
                }).join('')}
              </div>
            </section>

            <section class="design-section">
              <div class="design-section-title"><span>Background</span></div>
              <div class="control-label">
                <span>Background type</span>
              </div>
              <div class="seg-row">
                <button class="seg-btn ${d.bgType === 'solid' ? 'active' : ''}" data-set="bgType" data-val="solid">Solid</button>
                <button class="seg-btn ${d.bgType === 'gradient' ? 'active' : ''}" data-set="bgType" data-val="gradient">Gradient</button>
                <button class="seg-btn ${d.bgType === 'image' ? 'active' : ''}" data-set="bgType" data-val="image">Image</button>
              </div>
              ${
                d.bgType === 'solid'
                  ? colorControl('Solid color', 'bgColor')
                  : d.bgType === 'gradient'
                  ? `
                    ${colorControl('Gradient start', 'bgGradientStart')}
                    ${colorControl('Gradient end', 'bgGradientEnd')}
                    <div class="control-label"><span>Angle: <strong id="gradAngleVal">${Number(d.bgGradientAngle || 145)}°</strong></span></div>
                    <input type="range" min="0" max="360" value="${Number(d.bgGradientAngle || 145)}" id="gradAngleInput" style="width:100%;accent-color:var(--gold)">
                  `
                  : `
                    <div class="field">
                      <label>Background image URL</label>
                      <input class="input" id="bgImageUrl" value="${esc(d.bgImage && !d.bgImage.startsWith('data:') ? d.bgImage : '')}" placeholder="https://...">
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;margin-top:8px;flex-wrap:wrap">
                      ${d.bgImage ? `<img src="${esc(d.bgImage)}" class="logo-upload-preview" alt="Background preview">` : ''}
                      <label class="btn btn-outline btn-sm" style="cursor:pointer">
                        ${I.get('upload')}<span>Upload image</span>
                        <input type="file" id="bgImageFile" accept="image/*" hidden>
                      </label>
                      ${d.bgImage ? `<button class="btn btn-danger btn-sm" id="clearBgImg">${I.get('trash')}<span>Clear</span></button>` : ''}
                    </div>
                    <div class="control-label"><span>Dark overlay: <strong id="bgOvVal">${Math.round((d.bgOverlay ?? 0.45) * 100)}%</strong></span></div>
                    <input type="range" min="0" max="0.85" step="0.05" value="${d.bgOverlay ?? 0.45}" id="bgOverlayInput" style="width:100%;accent-color:var(--gold)">
                  `
              }
            </section>

            <section class="design-section">
              <div class="design-section-title">
                <span>Profile picture</span>
              </div>
              <div class="shape-row">
                ${['square', 'rounded', 'circle']
                  .map(
                    (sh) => `<button type="button" class="shape-btn ${d.avatarShape === sh ? 'active' : ''}" data-set="avatarShape" data-val="${sh}" title="${sh}">
                      <span class="shape-sample ${sh}"></span>
                    </button>`
                  )
                  .join('')}
              </div>
              ${colorControl('Border ring color', 'avatarBorderColor')}
            </section>

            <section class="design-section">
              <div class="design-section-title"><span>Name & Short description</span></div>
              ${colorControl('Name text color', 'nameColor')}
              ${colorControl('Short description color', 'descriptionColor')}
            </section>

            <section class="design-section">
              <div class="design-section-title">
                <span>Link groups</span>
              </div>
              ${colorControl('Text color', 'groupTextColor')}
              ${colorControl('Border color', 'groupBorderColor')}
              <div class="control-label"><span>Text alignment</span></div>
              <div class="seg-row">
                <button class="seg-btn ${d.groupAlign === 'left' ? 'active' : ''}" data-set="groupAlign" data-val="left" title="Left">${I.get('alignLeft')}</button>
                <button class="seg-btn ${d.groupAlign === 'center' ? 'active' : ''}" data-set="groupAlign" data-val="center" title="Center">${I.get('alignCenter')}</button>
                <button class="seg-btn ${d.groupAlign === 'right' ? 'active' : ''}" data-set="groupAlign" data-val="right" title="Right">${I.get('alignRight')}</button>
              </div>
              <div class="control-label"><span>Border style</span></div>
              <div class="gborder-grid">
                ${gBorderStyles
                  .map(
                    (bs) => `<button type="button" class="gborder-btn ${d.groupBorderStyle === bs ? 'active' : ''}" data-set="groupBorderStyle" data-val="${bs}" title="${bs}">
                      <span class="gborder-sample ${bs}"></span>
                    </button>`
                  )
                  .join('')}
              </div>
            </section>

            <section class="design-section">
              <div class="design-section-title">
                <span>Links</span>
              </div>
              ${colorControl('Text color', 'linkTextColor')}
              ${colorControl('Icon color', 'linkIconColor')}
              ${colorControl('Button color', 'linkButtonColor')}

              <div class="control-label"><span>Width</span></div>
              <div class="seg-row">
                ${['s', 'm', 'l', 'xl', '2xl']
                  .map((w) => `<button class="seg-btn ${d.linkWidth === w ? 'active' : ''}" data-set="linkWidth" data-val="${w}">${w.toUpperCase()}</button>`)
                  .join('')}
              </div>

              <div class="control-label"><span>Text alignment</span></div>
              <div class="seg-row">
                <button class="seg-btn ${d.linkAlign === 'left' ? 'active' : ''}" data-set="linkAlign" data-val="left">${I.get('alignLeft')}</button>
                <button class="seg-btn ${d.linkAlign === 'center' ? 'active' : ''}" data-set="linkAlign" data-val="center">${I.get('alignCenter')}</button>
                <button class="seg-btn ${d.linkAlign === 'right' ? 'active' : ''}" data-set="linkAlign" data-val="right">${I.get('alignRight')}</button>
              </div>

              <div class="control-label"><span>Icon position</span></div>
              <div class="seg-row">
                <button class="seg-btn ${d.linkIconPosition === 'left' ? 'active' : ''}" data-set="linkIconPosition" data-val="left">Left</button>
                <button class="seg-btn ${d.linkIconPosition === 'right' ? 'active' : ''}" data-set="linkIconPosition" data-val="right">Right</button>
              </div>

              <div class="control-label"><span>Style (12 presets)</span></div>
              <div class="lstyle-grid">
                ${lStyles
                  .map((st) => {
                    const [k, sh] = st.split('-');
                    return `<button type="button" class="lstyle-btn ${d.linkStyle === st ? 'active' : ''}" data-set="linkStyle" data-val="${st}" title="${st}">
                      <span class="lstyle-sample ${k} ${sh}"></span>
                    </button>`;
                  })
                  .join('')}
              </div>
            </section>

            <button class="btn btn-danger btn-full" id="resetDesignBtn">${I.get('reset')}<span>${esc(S.t(state.language, 'resetDesign'))}</span></button>
          </div>

          <aside class="design-preview-col">
            <div class="phone-frame">
              <div class="phone-frame-bar">
                <span>Live Preview</span>
                <span style="font-size:.72rem;color:var(--text-muted)">@${esc(state.profile.alias)}</span>
              </div>
              <div class="phone-screen" id="miniPhoneScreen" style="background:${computeCardBackgroundCss(d)}">
                ${renderCardMarkup(state, true)}
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;

    function refreshMiniPreview() {
      const screen = mainArea.querySelector('#miniPhoneScreen');
      if (!screen) return;
      screen.style.background = computeCardBackgroundCss(state.design);
      screen.innerHTML = renderCardMarkup(state, true);
      bindCardLinkClicks(screen);
    }

    bindCardLinkClicks(mainArea.querySelector('#miniPhoneScreen'));

    mainArea.querySelector('#saveDesignBtn').addEventListener('click', () => {
      persist();
      toast('Design changes saved!');
    });
    mainArea.querySelector('#resetDesignBtn').addEventListener('click', () => {
      if (!confirm('Reset design to default Quick Tap Gold values?')) return;
      state.design = { ...S.DEFAULT_DESIGN };
      persist();
      renderDesignTab();
      toast('Design reset to Quick Tap Gold.');
    });

    mainArea.querySelectorAll('[data-apply-tpl]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const tpl = S.DESIGN_TEMPLATES.find((t) => t.id === btn.dataset.applyTpl);
        if (!tpl) return;
        state.design = { ...tpl.design };
        persist();
        renderDesignTab();
        toast(`Applied "${tpl.label}" template!`);
      })
    );

    mainArea.querySelectorAll('[data-set]').forEach((btn) =>
      btn.addEventListener('click', () => {
        state.design[btn.dataset.set] = btn.dataset.val;
        persist(true);
        renderDesignTab();
      })
    );

    mainArea.querySelectorAll('[data-color-picker]').forEach((picker) => {
      picker.addEventListener('input', () => {
        const k = picker.dataset.colorPicker;
        state.design[k] = picker.value;
        const txt = mainArea.querySelector(`[data-color-text="${k}"]`);
        if (txt) txt.value = picker.value;
        persist(true);
        refreshMiniPreview();
      });
    });

    mainArea.querySelectorAll('[data-color-text]').forEach((txt) => {
      txt.addEventListener('input', () => {
        const k = txt.dataset.colorText;
        let val = txt.value.trim();
        if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(val)) {
          if (val.length === 4) {
            val = `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`;
          }
          state.design[k] = val.toLowerCase();
          const picker = mainArea.querySelector(`[data-color-picker="${k}"]`);
          if (picker) picker.value = state.design[k];
          persist(true);
          refreshMiniPreview();
        }
      });
    });

    mainArea.querySelector('#gradAngleInput')?.addEventListener('input', (e) => {
      state.design.bgGradientAngle = Number(e.target.value);
      mainArea.querySelector('#gradAngleVal').textContent = `${e.target.value}°`;
      persist(true);
      refreshMiniPreview();
    });

    mainArea.querySelector('#bgImageUrl')?.addEventListener('input', (e) => {
      state.design.bgImage = e.target.value.trim();
      persist(true);
      refreshMiniPreview();
    });

    mainArea.querySelector('#bgImageFile')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      readFileAsDataUrl(f, 900, (url) => {
        state.design.bgImage = url;
        persist();
        renderDesignTab();
        toast('Background image set!');
      });
    });

    mainArea.querySelector('#clearBgImg')?.addEventListener('click', () => {
      state.design.bgImage = '';
      persist();
      renderDesignTab();
    });

    mainArea.querySelector('#bgOverlayInput')?.addEventListener('input', (e) => {
      state.design.bgOverlay = Number(e.target.value);
      mainArea.querySelector('#bgOvVal').textContent = `${Math.round(state.design.bgOverlay * 100)}%`;
      persist(true);
      refreshMiniPreview();
    });
  }

  /* ------------------------------------------------------------------
     TAB 4: Share (QR Code, Copy Link, NFC Card Writer, Standalone Export)
  ------------------------------------------------------------------ */
  function renderShareTab() {
    const shareUrl = S.getShareUrl(state);
    const upiLink = state.groups.flatMap((g) => g.links).find((l) => l.type === 'upi');
    const webNfcSupported = 'NDEFReader' in window;

    mainArea.innerHTML = `
      <div class="container-narrow">
        <section class="card">
          <h2 class="card-title"><span>${esc(S.t(state.language, 'myLinkToShare'))}</span></h2>
          <div class="share-qr-stage">
            <div class="qr-frame ${state.qrStyle === 'gold' ? 'gold-dark' : ''}">
              <canvas id="shareQrCanvas"></canvas>
            </div>
            <div class="seg-row">
              <button class="seg-btn ${state.qrStyle !== 'gold' ? 'active' : ''}" id="qrClassicBtn">Classic Black</button>
              <button class="seg-btn ${state.qrStyle === 'gold' ? 'active' : ''}" id="qrGoldBtn">Luxury Gold</button>
            </div>
            <div class="share-url-display">${esc(shareUrl)}</div>
            <div class="share-actions">
              <button class="btn btn-gold" id="copyShareBtn">${I.get('copy')}<span>${esc(S.t(state.language, 'copyMyLink'))}</span></button>
              <button class="btn btn-outline" id="downloadQrBtn">${I.get('download')}<span>${esc(S.t(state.language, 'downloadQr'))}</span></button>
              <button class="btn btn-dark" id="openPublicModeBtn">${I.get('external')}<span>Open Public Card</span></button>
            </div>
          </div>

          <div class="sub-box" style="margin-top:20px">
            <div class="sub-box-label">Custom share domain / base URL</div>
            <div class="inline-edit-row">
              <input class="input" id="shareBaseInput" value="${esc(state.shareBaseUrl)}" placeholder="https://ajayhrz.github.io/quicktap">
              <button class="btn btn-outline btn-sm" id="saveShareBaseBtn">Update</button>
            </div>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title">
            <span>NFC Card Programming</span>
            <span class="feature-pill">${I.get('nfc')}<span>${webNfcSupported ? 'Web NFC Ready' : 'Copy / Export Ready'}</span></span>
          </h2>
          <p style="font-size:.86rem;color:var(--text-secondary)">
            Write your Quick Tap card directly to an NFC tag (NTAG213 / NTAG215 / NTAG216) on Android Chrome, or copy any payload for iPhone <em>NFC Tools</em>.
          </p>
          <div class="nfc-grid">
            <div class="nfc-tile">
              <h4>${I.get('url')}<span>Profile URL</span></h4>
              <p>Opens your full black & gold Quick Tap digital card on tap.</p>
              <button class="btn btn-gold btn-sm" id="writeNfcUrlBtn">${I.get('nfc')}<span>Write to NFC Tag</span></button>
              <button class="btn btn-dark btn-sm" id="copyNfcUrlBtn">${I.get('copy')}<span>Copy URL</span></button>
            </div>
            <div class="nfc-tile">
              <h4>${I.get('upi')}<span>Direct UPI Pay</span></h4>
              <p>${upiLink ? `UPI: <strong>${esc(upiLink.upiId)}</strong>` : 'Add a UPI link in Links tab to enable.'}</p>
              <button class="btn btn-outline btn-sm" id="writeNfcUpiBtn" ${upiLink ? '' : 'disabled'}>${I.get('nfc')}<span>Write UPI URI</span></button>
              <button class="btn btn-dark btn-sm" id="copyNfcUpiBtn" ${upiLink ? '' : 'disabled'}>${I.get('copy')}<span>Copy upi:// URI</span></button>
            </div>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title"><span>Publish & Backup</span></h2>
          <p style="font-size:.86rem;color:var(--text-secondary);margin-bottom:14px">
            Export a single 100% standalone HTML card (with offline UPI QR code baked right in) to host on GitHub Pages, Netlify, or any domain!
          </p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn btn-gold" id="exportHtmlBtn">${I.get('download')}<span>Export Standalone Card HTML</span></button>
            <button class="btn btn-outline" id="exportJsonBtn">${I.get('save')}<span>Backup Data (JSON)</span></button>
            <label class="btn btn-dark" style="cursor:pointer">
              ${I.get('upload')}<span>Import Backup</span>
              <input type="file" id="importJsonInput" accept="application/json" hidden>
            </label>
          </div>
        </section>
      </div>
    `;

    const qrCanvas = mainArea.querySelector('#shareQrCanvas');
    try {
      QR.renderToCanvas(qrCanvas, shareUrl, {
        size: 230,
        margin: 4,
        dark: state.qrStyle === 'gold' ? '#1c1403' : '#000000',
        light: state.qrStyle === 'gold' ? '#fff9e6' : '#ffffff',
        rounded: false,
      });
    } catch (err) {
      qrCanvas.parentElement.innerHTML = `<span style="color:#000;padding:12px">${esc(err.message)}</span>`;
    }

    mainArea.querySelector('#qrClassicBtn').addEventListener('click', () => {
      state.qrStyle = 'classic';
      persist(true);
      renderShareTab();
    });
    mainArea.querySelector('#qrGoldBtn').addEventListener('click', () => {
      state.qrStyle = 'gold';
      persist(true);
      renderShareTab();
    });
    mainArea.querySelector('#copyShareBtn').addEventListener('click', () => copyText(shareUrl, 'Share link copied!'));
    mainArea.querySelector('#downloadQrBtn').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = qrCanvas.toDataURL('image/png');
      a.download = `quicktap-${state.profile.alias}-qr.png`;
      a.click();
      toast('QR code PNG downloaded!');
    });
    mainArea.querySelector('#openPublicModeBtn').addEventListener('click', () => {
      isPublicCardMode = true;
      render();
    });
    mainArea.querySelector('#saveShareBaseBtn').addEventListener('click', () => {
      const val = mainArea.querySelector('#shareBaseInput').value.trim();
      if (val) state.shareBaseUrl = val.replace(/\/+$/, '');
      persist();
      renderShareTab();
      toast('Share URL updated!');
    });

    async function writeNfcUrl(urlToWrite, label) {
      if (!('NDEFReader' in window)) {
        copyText(urlToWrite, `${label} copied! Use NFC Tools app on iPhone/Desktop to write.`);
        return;
      }
      try {
        toast('Hold your blank NFC card close to the phone...');
        const ndef = new window.NDEFReader();
        await ndef.write({ records: [{ recordType: 'url', data: urlToWrite }] });
        toast(`${label} written to NFC card!`);
      } catch (err) {
        toast(`NFC write failed: ${err.message || 'cancelled'}`);
      }
    }

    mainArea.querySelector('#writeNfcUrlBtn').addEventListener('click', () => writeNfcUrl(shareUrl, 'Profile URL'));
    mainArea.querySelector('#copyNfcUrlBtn').addEventListener('click', () => copyText(shareUrl, 'Profile URL copied!'));

    if (upiLink) {
      const upiUri = S.buildUpiUrl({
        upiId: upiLink.upiId,
        payeeName: upiLink.payeeName || state.profile.name,
        amount: upiLink.amount,
        note: upiLink.note,
        scheme: 'upi',
      });
      mainArea.querySelector('#writeNfcUpiBtn').addEventListener('click', () => writeNfcUrl(upiUri, 'UPI URI'));
      mainArea.querySelector('#copyNfcUpiBtn').addEventListener('click', () => copyText(upiUri, 'UPI URI copied!'));
    }

    mainArea.querySelector('#exportHtmlBtn').addEventListener('click', () => {
      const html = Exporter.buildStandaloneHtml(state);
      downloadFile('quicktap-card.html', html, 'text/html;charset=utf-8');
      toast('Standalone card exported! Upload to GitHub Pages or Netlify.');
    });
    mainArea.querySelector('#exportJsonBtn').addEventListener('click', () => {
      downloadFile(`quicktap-${state.profile.alias}-backup.json`, JSON.stringify(state, null, 2), 'application/json');
      toast('Backup JSON downloaded!');
    });
    mainArea.querySelector('#importJsonInput').addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.profile || !Array.isArray(parsed.groups)) throw new Error('Invalid backup');
          state = { ...S.createDefaultState(), ...parsed };
          persist();
          renderShareTab();
          toast('Backup imported successfully!');
        } catch {
          toast('Invalid Quick Tap backup JSON file.');
        }
      };
      reader.readAsText(f);
    });
  }

  /* ------------------------------------------------------------------
     TAB 5: Preview (Full-Page Public Card)
  ------------------------------------------------------------------ */
  function renderPreviewTab(isStandalone) {
    const bgCss = computeCardBackgroundCss(state.design);
    const disabledBanner =
      !state.profile.enabled && !isStandalone
        ? `<div class="preview-disabled-banner">Your profile is currently disabled in the Profile tab. Enable it before sharing.</div>`
        : '';

    mainArea.innerHTML = `
      <div class="full-preview-stage" style="background:${bgCss}">
        ${disabledBanner}
        ${renderCardMarkup(state, false)}
      </div>
    `;
    bindCardLinkClicks(mainArea);
  }

  /* ------------------------------------------------------------------
     Top Nav Views: Home / Pricing / Support
  ------------------------------------------------------------------ */
  function renderHomeView() {
    mainArea.innerHTML = `
      <div class="container-narrow">
        <section class="hero-card">
          <div style="margin-bottom:10px"><span class="feature-pill">${I.get('nfc')}<span>Quick Tap NFC Studio</span></span></div>
          <h1>Welcome back, ${esc(state.profile.name)}</h1>
          <p>Build, customize, and program luxury black & metallic gold NFC smart cards with instant multi-app UPI payments, vCards, video embeds, and live QR codes.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn btn-gold" data-jump="profile">${I.get('profile')}<span>Edit Profile</span></button>
            <button class="btn btn-outline" data-jump="links">${I.get('links')}<span>Manage Links</span></button>
            <button class="btn btn-outline" data-jump="design">${I.get('design')}<span>Customize Design</span></button>
            <button class="btn btn-dark" data-jump="share">${I.get('qr')}<span>QR & NFC Writer</span></button>
          </div>
        </section>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-num">${totalClicks()}</div>
            <div class="stat-label">Total Link Clicks</div>
          </div>
          <div class="stat-card">
            <div class="stat-num">${totalLinks()}</div>
            <div class="stat-label">Active Cards & Links</div>
          </div>
          <div class="stat-card">
            <div class="stat-num">${state.groups.length}</div>
            <div class="stat-label">Link Groups</div>
          </div>
          <div class="stat-card">
            <div class="stat-num" style="color:var(--success)">FREE</div>
            <div class="stat-label">All Features Included</div>
          </div>
        </div>
      </div>
    `;
    mainArea.querySelectorAll('[data-jump]').forEach((btn) =>
      btn.addEventListener('click', () => {
        activeView = 'editor';
        activeTab = btn.dataset.jump;
        render();
      })
    );
  }

  function renderPricingView() {
    mainArea.innerHTML = `
      <div class="container-wide">
        <div class="hero-card" style="margin-bottom:20px;text-align:center">
          <h1>Everything in Quick Tap is Free</h1>
          <p style="margin:0 auto">Create unlimited digital NFC cards with custom branding, gradients, image backgrounds, button styles, vCards, and multi-app UPI payments at zero cost.</p>
        </div>
        <div class="pricing-grid">
          <div class="price-card featured">
            <span class="feature-pill" style="align-self:flex-start">${I.get('check')}<span>Included for Everyone</span></span>
            <h3>Quick Tap Digital Card</h3>
            <div class="price-amt">₹0 <span style="font-size:0.95rem;font-weight:600;color:var(--text-secondary)">Free Forever</span></div>
            <ul class="price-list">
              <li>${I.get('check')}<span>Custom Title, Logo & Favicon</span></li>
              <li>${I.get('check')}<span>Gradient & Image Backgrounds</span></li>
              <li>${I.get('check')}<span>All 12 Button Styles & Shapes</span></li>
              <li>${I.get('check')}<span>Multi-App UPI (GPay / PhonePe / Paytm)</span></li>
              <li>${I.get('check')}<span>Web NFC Writer & Standalone Export</span></li>
            </ul>
            <button class="btn btn-gold btn-full" data-go-editor>Open Studio</button>
          </div>
          <div class="price-card">
            <h3>Physical Metal NFC Card</h3>
            <div class="price-amt">Custom</div>
            <ul class="price-list">
              <li>${I.get('check')}<span>Laser-Engraved Black & Gold NFC Card</span></li>
              <li>${I.get('check')}<span>Custom Logo & Name Printing</span></li>
              <li>${I.get('check')}<span>Ready-to-Tap Setup & Support</span></li>
            </ul>
            <button class="btn btn-outline btn-full" data-open-contact>Contact Quick Tap</button>
          </div>
        </div>
      </div>
    `;
    mainArea.querySelectorAll('[data-go-editor]').forEach((b) =>
      b.addEventListener('click', () => { activeView = 'editor'; render(); })
    );
    mainArea.querySelector('[data-open-contact]')?.addEventListener('click', () => openInfoModal('Contact Quick Tap'));
  }

  function renderSupportView() {
    mainArea.innerHTML = `
      <div class="container-narrow">
        <section class="card">
          <h2 class="card-title"><span>Quick Tap Support & NFC Guide</span></h2>
          <div class="sub-box">
            <div class="sub-box-label">1. How to connect your physical NFC card</div>
            <p style="font-size:.84rem;color:var(--text-secondary);margin-top:6px">Go to the <strong>Share</strong> tab → click <strong>Export Standalone Card HTML</strong> → upload it to GitHub Pages (e.g. <code>quicktap/index.html</code>) or Netlify → write that URL onto your NFC card using Web NFC (Android Chrome) or the free <em>NFC Tools</em> app (iPhone).</p>
          </div>
          <div class="sub-box">
            <div class="sub-box-label">2. How UPI payment launches the user's app</div>
            <p style="font-size:.84rem;color:var(--text-secondary);margin-top:6px">Enter your UPI ID (e.g. <code>9876543210@ybl</code>) in the <strong>UPI Payment</strong> link. When tapped on mobile, the user can enter any amount and launch Google Pay, PhonePe, Paytm, or their default UPI app directly — or scan the live QR code on screen.</p>
          </div>
          <div style="margin-top:16px">
            <button class="btn btn-gold" id="supportContactBtn">${I.get('email')}<span>Contact Support</span></button>
          </div>
        </section>
      </div>
    `;
    mainArea.querySelector('#supportContactBtn').addEventListener('click', () => openInfoModal('Contact Quick Tap'));
  }

  function openInfoModal(title) {
    openModal(`
      <div class="modal-head">
        <h3>${I.get('info')}<span>${esc(title)}</span></h3>
        <button class="icon-btn" data-close-modal>${I.get('close')}</button>
      </div>
      <p style="font-size:.88rem;color:var(--text-secondary);line-height:1.6">
        <strong>Quick Tap</strong> — Smart NFC Business Cards & Digital Profiles.<br><br>
        All profile settings, links, click counts, and custom designs are stored securely inside your browser's local storage. Use <strong>Share → Backup Data (JSON)</strong> to keep an offline copy anytime.
      </p>
      <div class="modal-actions">
        <button class="btn btn-gold btn-sm" data-close-modal>Close</button>
      </div>
    `);
  }

  /* ------------------------------------------------------------------
     Global Wire-up
  ------------------------------------------------------------------ */
  document.getElementById('brandHomeBtn').addEventListener('click', () => {
    activeView = 'editor';
    activeTab = 'profile';
    render();
  });

  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeView = btn.dataset.nav;
      render();
    });
  });

  document.getElementById('navLogoutBtn')?.addEventListener('click', () => {
    if (!Auth) return;
    Auth.logout();
    currentUser = null;
    authMode = 'login';
    toast('Logged out successfully.');
    render();
  });

  let sessionExpiryTimer = null;
  function scheduleSessionTimeout() {
    if (sessionExpiryTimer) clearTimeout(sessionExpiryTimer);
    if (!Auth || !currentUser) return;
    const sess = Auth.readSessionRaw ? Auth.readSessionRaw() : null;
    const loggedInAt = (sess && sess.loggedInAt) || Date.now();
    const remaining = Math.max(0, (Auth.SESSION_MAX_AGE_MS || 2 * 60 * 60 * 1000) - (Date.now() - loggedInAt));
    sessionExpiryTimer = setTimeout(() => {
      if (!currentUser) return;
      Auth.logout();
      currentUser = null;
      authMode = 'login';
      toast('Session expired after 2 hours. Please sign in again.');
      render();
    }, remaining);
  }

  if (Auth) {
    scheduleSessionTimeout();
    window.addEventListener('storage', (e) => {
      if (e.key === Auth.SESSION_KEY && currentUser) {
        currentUser = null;
        authMode = 'login';
        toast('Signed out because another session was started.');
        render();
        return;
      }
      if (currentUser && e.key === 'quicktap_last_click_v1' && e.newValue) {
        try {
          const info = JSON.parse(e.newValue);
          const hit = info && info.linkId ? findLink(info.linkId) : null;
          if (hit) {
            hit.link.clicks = Number(hit.link.clicks || 0) + 1;
            persist();
            if (activeView === 'editor' && activeTab === 'links') renderLinksTab();
          }
        } catch {
          /* ignore */
        }
        return;
      }
      if (currentUser && e.key === Auth.userStateKey(currentUser.username) && e.newValue) {
        try {
          state = JSON.parse(e.newValue);
          if (activeView === 'editor' && activeTab === 'links') renderLinksTab();
        } catch {
          /* ignore */
        }
      }
    });
  }

  document.getElementById('navAvatarBtn').addEventListener('click', () => {
    if (currentUser) {
      openAccountModal();
    } else {
      activeView = 'editor';
      activeTab = 'profile';
      render();
    }
  });

  document.querySelectorAll('.sub-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeView = 'editor';
      activeTab = btn.dataset.tab;
      render();
    });
  });

  publicExitFab.addEventListener('click', () => {
    isPublicCardMode = false;
    render();
  });

  document.getElementById('langSelect').addEventListener('change', (e) => {
    state.language = e.target.value;
    persist(true);
    render();
    toast('Language updated!');
  });

  document.querySelectorAll('[data-info-modal]').forEach((btn) => {
    btn.addEventListener('click', () => openInfoModal(btn.dataset.infoModal));
  });

  // Clean public card routing (OUTSIDE login):
  //   https://ajayhrz.github.io/oneQuicktap/<username>  (via 404.html SPA redirect -> ?u=<username>)
  //   or ?u=<username> / ?mode=card / #card=...
  const params = new URLSearchParams(window.location.search);
  let publicUsername = params.get('u');

  // Also detect clean path route directly if already at /oneQuicktap/<username>
  const repoBase = '/oneQuicktap';
  const curPath = window.location.pathname || '/';
  const baseIdx = curPath.toLowerCase().indexOf(repoBase.toLowerCase() + '/');
  if (!publicUsername && baseIdx !== -1) {
    const seg = curPath.slice(baseIdx + repoBase.length + 1).replace(/\/+$/, '').split('/')[0] || '';
    const reserved = ['index.html', '404.html', 'css', 'js', 'google-apps-script', 'readme.md'];
    if (seg && !reserved.includes(seg.toLowerCase())) {
      publicUsername = decodeURIComponent(seg);
    }
  }

  function loadLocalPublicCard(username) {
    const clean = Auth ? Auth.normalizeUsername(username) : String(username || '').toLowerCase();
    // 1. Per-user saved card
    if (Auth) {
      const userRaw = localStorage.getItem(Auth.userStateKey(clean));
      if (userRaw) {
        try {
          const parsed = JSON.parse(userRaw);
          if (parsed && parsed.profile) return { ...S.createDefaultState(), ...parsed, groups: S.cleanGroups(parsed.groups) };
        } catch {}
      }
    }
    // 2. Legacy local card if alias matches
    const legacyRaw = localStorage.getItem(S.STORAGE_KEY);
    if (legacyRaw) {
      try {
        const parsed = JSON.parse(legacyRaw);
        const legAlias = Auth ? Auth.normalizeUsername(parsed?.profile?.alias) : String(parsed?.profile?.alias || '').toLowerCase();
        if (parsed && parsed.profile && legAlias === clean) {
          return { ...S.createDefaultState(), ...parsed, groups: S.cleanGroups(parsed.groups) };
        }
      } catch {}
    }
    // 3. Built-in default profile if alias matches starter alias (ajay-mishra)
    const def = S.createDefaultState();
    const defAlias = Auth ? Auth.normalizeUsername(def.profile.alias) : def.profile.alias;
    if (clean === defAlias) return def;
    return null;
  }

  function renderPublicNotFound(username) {
    document.title = 'Card Not Found — Quick Tap';
    mainArea.innerHTML = `<div class="full-preview-stage" style="background:#060607;justify-content:center;text-align:center;gap:14px">
      <div style="width:52px;height:52px">${I.get('brandMark')}</div>
      <h2 style="color:#f3d473">Card not found</h2>
      <p style="color:#b7b1a1;max-width:340px">No Quick Tap card exists for <strong>@${esc(username)}</strong> yet.</p>
      <a class="btn btn-gold" href="${baseIdx !== -1 ? curPath.slice(0, baseIdx + repoBase.length) + '/' : './'}">Create Your Quick Tap Card</a>
    </div>`;
  }

  if (publicUsername) {
    isPublicCardMode = true;
    isDirectPublicRoute = true;
    document.body.classList.add('public-card-mode');
    publicExitFab.classList.add('hidden');
    subTabsEl.classList.add('hidden');

    // Keep the clean URL oneQuicktap/<username> in the browser address bar on GitHub Pages
    if (baseIdx !== -1 && params.has('u') && window.history && window.history.replaceState) {
      const cleanRoute = `${curPath.slice(0, baseIdx + repoBase.length)}/${encodeURIComponent(publicUsername)}`;
      try { window.history.replaceState(null, '', cleanRoute + (window.location.hash || '')); } catch {}
    }

    mainArea.innerHTML = `<div class="full-preview-stage" style="background:#000;justify-content:center;color:#f3d473;font-weight:700">Loading Quick Tap card...</div>`;
    if (Auth && Auth.isCloudEnabled()) {
      Auth.fetchPublicCard(publicUsername).then((res) => {
        if (res && res.ok && res.card && res.card.profile) {
          state = { ...S.createDefaultState(), ...res.card, groups: S.cleanGroups(res.card.groups) };
          render();
        } else {
          const fallback = loadLocalPublicCard(publicUsername);
          if (fallback) {
            state = fallback;
            render();
          } else {
            renderPublicNotFound(publicUsername);
          }
        }
      });
    } else {
      const localCard = loadLocalPublicCard(publicUsername);
      if (localCard) {
        state = localCard;
        render();
      } else {
        renderPublicNotFound(publicUsername);
      }
    }
  } else if (params.get('mode') === 'card') {
    isPublicCardMode = true;
    isDirectPublicRoute = true;
    render();
  } else if (window.location.hash.startsWith('#card=')) {
    const snap = S.decodeCardSnapshot(window.location.hash.slice(6));
    if (snap && snap.profile) {
      state = { ...state, ...snap };
      isPublicCardMode = true;
      isDirectPublicRoute = true;
    }
    render();
  } else {
    render();
  }
})();
