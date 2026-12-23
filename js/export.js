/*
 * Quick Tap — Standalone Public NFC Card HTML Exporter
 * Generates a single self-contained HTML file ready for GitHub Pages / NFC tap hosting,
 * with pre-rendered offline QR data URLs for Wi-Fi & UPI links!
 */
(function (global) {
  'use strict';

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderQrDataUrl(text) {
    try {
      const c = document.createElement('canvas');
      global.QuickTapQR.renderToCanvas(c, text, { size: 260, margin: 3, dark: '#000000', light: '#ffffff' });
      return c.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  function buildStandaloneHtml(state) {
    const S = global.QuickTapState;
    const I = global.QuickTapIcons;
    const p = state.profile;
    const b = state.brand;
    const d = state.design;
    const title = b.customTitleEnabled && b.customTitle ? b.customTitle : `${p.name} - Quick Tap`;

    // Pre-generate QR images for UPI links
    const qrMap = {};
    state.groups.forEach((g) => {
      g.links.forEach((l) => {
        if (l.enabled === false) return;
        if (l.type === 'upi') {
          qrMap[l.id] = renderQrDataUrl(S.buildUpiUrl({
            upiId: l.upiId,
            payeeName: l.payeeName || p.name,
            amount: l.amount,
            note: l.note,
            scheme: 'upi',
          }));
        }
      });
    });

    const dataJson = JSON.stringify({
      profile: p,
      brand: b,
      design: d,
      groups: state.groups.map((g) => ({
        id: g.id,
        name: g.name,
        links: g.links.filter((l) => l.enabled !== false),
      })),
      qrMap,
      reviewCategories: S.REVIEW_CATEGORIES,
    }).replace(/<\/script>/gi, '<\\/script>');

    // Compute card background style
    let bgCss = d.bgColor || '#000000';
    if (d.bgType === 'gradient') {
      bgCss = `linear-gradient(${d.bgGradientAngle || 145}deg, ${d.bgGradientStart || '#050505'}, ${d.bgGradientEnd || '#2b2108'})`;
    } else if (d.bgType === 'image' && d.bgImage) {
      bgCss = `linear-gradient(rgba(0,0,0,${d.bgOverlay ?? 0.45}), rgba(0,0,0,${d.bgOverlay ?? 0.45})), url('${String(d.bgImage).replace(/['"\\]/g, (ch) => '\\' + ch)}') center/cover no-repeat`;
    }

    const avatarRadius = d.avatarShape === 'square' ? '6px' : d.avatarShape === 'rounded' ? '22px' : '50%';
    const widthMap = { s: '280px', m: '330px', l: '380px', xl: '440px', '2xl': '520px' };
    const linkMaxW = widthMap[d.linkWidth] || '440px';

    const faviconTag = b.customIconEnabled && b.customIconImage
      ? `<link rel="icon" href="${escHtml(b.customIconImage)}">`
      : '';

    const groupsHtml = state.groups.map((g) => {
      const visible = g.links.filter((l) => l.enabled !== false);
      if (!visible.length) return '';
      const linksHtml = visible.map((l) => {
        const iconSvg = I.detectLinkIcon(l);
        const iconRight = d.linkIconPosition === 'right';
        let videoBlock = '';
        if (l.type === 'video') {
          const emb = S.getVideoEmbedUrl(l.url);
          if (emb && emb.kind === 'iframe') {
            videoBlock = `<div class="qt-video"><iframe src="${escHtml(emb.src)}" allowfullscreen loading="lazy"></iframe></div>`;
          } else if (emb && emb.kind === 'video') {
            videoBlock = `<div class="qt-video"><video src="${escHtml(emb.src)}" controls preload="metadata"></video></div>`;
          }
        }
        return `<button class="qt-btn" data-link-id="${escHtml(l.id)}" type="button">
          ${iconRight ? '' : `<span class="qt-ico">${iconSvg}</span>`}
          <span class="qt-lbl">${escHtml(l.title || S.linkTypeLabel(l.type))}</span>
          ${iconRight ? `<span class="qt-ico">${iconSvg}</span>` : ''}
        </button>${videoBlock}`;
      }).join('\n');
      return `<section class="qt-group">
        <div class="qt-gtitle qt-gb-${escHtml(d.groupBorderStyle)}" style="text-align:${escHtml(d.groupAlign)}">${escHtml(g.name)}</div>
        <div class="qt-links">${linksHtml}</div>
      </section>`;
    }).join('\n');

    const [styleKind, styleShape] = String(d.linkStyle || 'solid-rounded').split('-');
    const btnRadius = styleShape === 'sharp' ? '2px' : styleShape === 'pill' ? '999px' : '12px';
    let btnStyleCss = `background:${d.linkButtonColor};border:1px solid transparent;`;
    if (styleKind === 'outline') {
      btnStyleCss = `background:transparent;border:1.8px solid ${d.linkTextColor};`;
    } else if (styleKind === 'shadow') {
      btnStyleCss = `background:${d.linkButtonColor};border:1.5px solid ${d.linkTextColor};box-shadow:4px 4px 0 ${d.linkTextColor};`;
    } else if (styleKind === 'glass') {
      btnStyleCss = `background:rgba(255,255,255,0.08);backdrop-filter:blur(10px);border:1px solid rgba(212,175,55,0.45);`;
    }

    const avatarHtml = p.avatar
      ? `<img src="${escHtml(p.avatar)}" alt="${escHtml(p.name)}" class="qt-avatar">`
      : `<div class="qt-avatar qt-avatar-fallback">${escHtml((p.name || 'Q').charAt(0).toUpperCase())}</div>`;

    const logoHtml = b.customLogoEnabled
      ? (b.customLogoImage
          ? `<img src="${escHtml(b.customLogoImage)}" alt="${escHtml(b.customLogoText || 'Quick Tap')}" class="qt-footer-logo">`
          : `<span class="qt-brand-badge">${escHtml(b.customLogoText || 'Quick Tap')}</span>`)
      : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${escHtml(title)}</title>
${faviconTag}
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;background:${bgCss};background-attachment:fixed;color:${escHtml(d.nameColor)};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;display:flex;flex-direction:column;align-items:center;padding:48px 18px 40px}
  .qt-wrap{width:100%;max-width:${linkMaxW};display:flex;flex-direction:column;align-items:center;gap:14px}
  .qt-avatar{width:108px;height:108px;border-radius:${avatarRadius};object-fit:cover;border:3px solid ${escHtml(d.avatarBorderColor || '#d4af37')};box-shadow:0 8px 30px rgba(212,175,55,0.22)}
  .qt-avatar-fallback{display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#2a220a,#0c0c0e);color:#f3d473;font-size:40px;font-weight:700}
  .qt-name{font-size:1.55rem;font-weight:700;color:${escHtml(d.nameColor)};text-align:center}
  .qt-desc{font-size:0.95rem;color:${escHtml(d.descriptionColor)};text-align:center;opacity:.92;margin-top:-6px}
  .qt-group{width:100%;margin-top:16px}
  .qt-gtitle{font-size:0.88rem;font-weight:600;color:${escHtml(d.groupTextColor)};padding:6px 10px;margin-bottom:10px;letter-spacing:0.03em}
  .qt-gb-underline{border-bottom:1.5px solid ${escHtml(d.groupBorderColor)}}
  .qt-gb-overline{border-top:1.5px solid ${escHtml(d.groupBorderColor)}}
  .qt-gb-both{border-top:1.5px solid ${escHtml(d.groupBorderColor)};border-bottom:1.5px solid ${escHtml(d.groupBorderColor)}}
  .qt-gb-left{border-left:3px solid ${escHtml(d.groupBorderColor)}}
  .qt-gb-right{border-right:3px solid ${escHtml(d.groupBorderColor)}}
  .qt-gb-box{border:1.5px solid ${escHtml(d.groupBorderColor)};border-radius:8px}
  .qt-gb-pill{border:1.5px solid ${escHtml(d.groupBorderColor)};border-radius:999px}
  .qt-links{display:flex;flex-direction:column;gap:12px}
  .qt-btn{width:100%;display:flex;align-items:center;gap:12px;padding:15px 18px;border-radius:${btnRadius};${btnStyleCss}color:${escHtml(d.linkTextColor)};font-size:1rem;font-weight:600;cursor:pointer;transition:transform .16s ease,box-shadow .16s ease;text-align:${escHtml(d.linkAlign)}}
  .qt-btn:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(212,175,55,0.2)}
  .qt-ico{width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;color:${escHtml(d.linkIconColor)};flex-shrink:0}
  .qt-ico svg{width:20px;height:20px}
  .qt-lbl{flex:1}
  .qt-video{width:100%;border-radius:12px;overflow:hidden;border:1px solid rgba(212,175,55,0.35);background:#000}
  .qt-video iframe,.qt-video video{width:100%;aspect-ratio:16/9;display:block;border:none}
  .qt-footer{margin-top:42px;display:flex;justify-content:center}
  .qt-brand-badge{background:linear-gradient(135deg,#2a2107,#0f0f12);border:1px solid rgba(212,175,55,0.55);color:#f3d473;padding:7px 16px;border-radius:999px;font-size:.82rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
  .qt-footer-logo{max-height:36px;object-fit:contain}
  .qt-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,0.8);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:18px;z-index:99}
  .qt-modal-bg.open{display:flex}
  .qt-modal{width:100%;max-width:400px;background:#101013;border:1px solid rgba(212,175,55,0.4);border-radius:18px;padding:22px;color:#f5f5f5;box-shadow:0 20px 60px rgba(0,0,0,0.7)}
  .qt-modal h3{color:#f3d473;margin-bottom:6px;font-size:1.15rem}
  .qt-modal p{font-size:0.88rem;color:#c7c7cf;margin-bottom:14px}
  .qt-qr-box{background:#fff;border-radius:12px;padding:10px;width:210px;margin:0 auto 14px;text-align:center}
  .qt-qr-box img{width:190px;height:190px;display:block}
  .qt-field{background:#18181d;border:1px solid rgba(212,175,55,0.28);border-radius:10px;padding:10px 12px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px}
  .qt-field input{width:100%;background:transparent;border:none;color:#fff;font-size:.95rem;outline:none}
  .qt-action{width:100%;display:block;text-align:center;text-decoration:none;border:none;border-radius:10px;padding:12px;font-weight:700;cursor:pointer;margin-top:8px;font-size:.95rem}
  .qt-action-gold{background:linear-gradient(135deg,#f7df8d,#d4af37,#a67c00);color:#09090b}
  .qt-action-dark{background:#1c1c22;color:#f3d473;border:1px solid rgba(212,175,55,0.4)}
  .qt-app-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
  .qt-close{float:right;background:none;border:none;color:#aaa;font-size:1.3rem;cursor:pointer}
</style>
</head>
<body>
<main class="qt-wrap">
  ${avatarHtml}
  <h1 class="qt-name">${escHtml(p.name)}</h1>
  ${p.showDescription && p.description ? `<p class="qt-desc">${escHtml(p.description)}</p>` : ''}
  ${groupsHtml}
  <footer class="qt-footer">${logoHtml}</footer>
</main>
<div class="qt-modal-bg" id="qtModalBg">
  <div class="qt-modal" id="qtModalBody"></div>
</div>
<script>
const QT_DATA = ${dataJson};
const modalBg = document.getElementById('qtModalBg');
const modalBody = document.getElementById('qtModalBody');
modalBg.addEventListener('click', (e) => { if (e.target === modalBg) modalBg.classList.remove('open'); });
function closeModal(){ modalBg.classList.remove('open'); }
function findLink(id){ for(const g of QT_DATA.groups){ const f = g.links.find(x => x.id === id); if(f) return f; } return null; }
function esc(s){ return String(s||'').replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
function upiUrl(id, name, amt, note, scheme){
  const q = new URLSearchParams({ pa: id, pn: name||'', cu: 'INR' });
  if (parseFloat(amt) > 0) q.set('am', parseFloat(amt).toFixed(2));
  if (note) q.set('tn', note);
  const qs = q.toString().replace(/\\+/g,'%20');
  return scheme==='gpay'?'tez://upi/pay?'+qs:scheme==='phonepe'?'phonepe://pay?'+qs:scheme==='paytm'?'paytmmp://pay?'+qs:'upi://pay?'+qs;
}
function openUpi(l){
  const qr = QT_DATA.qrMap[l.id] || '';
  const name = l.payeeName || QT_DATA.profile.name;
  modalBody.innerHTML = '<button class="qt-close" onclick="closeModal()">×</button>'
    + '<h3>Pay via UPI</h3><p>Pay '+esc(name)+' ('+esc(l.upiId)+') using any UPI app.</p>'
    + (qr ? '<div class="qt-qr-box"><img src="'+qr+'" alt="UPI QR"></div>' : '')
    + '<div class="qt-field"><input id="upiAmt" type="number" min="1" step="0.01" placeholder="Enter amount in ₹ (optional)" value="'+esc(l.amount||'')+'"></div>'
    + '<a class="qt-action qt-action-gold" id="upiAny" href="'+upiUrl(l.upiId,name,l.amount,l.note,'upi')+'">Open Default UPI App</a>'
    + '<div class="qt-app-grid">'
    + '<a class="qt-action qt-action-dark" id="upiGpay" href="'+upiUrl(l.upiId,name,l.amount,l.note,'gpay')+'">Google Pay</a>'
    + '<a class="qt-action qt-action-dark" id="upiPhonepe" href="'+upiUrl(l.upiId,name,l.amount,l.note,'phonepe')+'">PhonePe</a>'
    + '<a class="qt-action qt-action-dark" id="upiPaytm" href="'+upiUrl(l.upiId,name,l.amount,l.note,'paytm')+'">Paytm</a>'
    + '<button class="qt-action qt-action-dark" id="copyUpiBtn" type="button">Copy UPI ID</button>'
    + '</div>';
  modalBg.classList.add('open');
  document.getElementById('copyUpiBtn').addEventListener('click', () => navigator.clipboard.writeText(l.upiId||''));
  document.getElementById('upiAmt').addEventListener('input', (e)=>{
    const v = e.target.value;
    document.getElementById('upiAny').href = upiUrl(l.upiId,name,v,l.note,'upi');
    document.getElementById('upiGpay').href = upiUrl(l.upiId,name,v,l.note,'gpay');
    document.getElementById('upiPhonepe').href = upiUrl(l.upiId,name,v,l.note,'phonepe');
    document.getElementById('upiPaytm').href = upiUrl(l.upiId,name,v,l.note,'paytm');
  });
}
function openReview(l){
  const biz = (l.businessName || QT_DATA.profile.name || 'this business').trim();
  const cat = (QT_DATA.reviewCategories && QT_DATA.reviewCategories[l.category]) || { label: 'General Business', prompts: ['Great experience with {biz}!'] };
  const url = l.url || '';
  const wa = String(l.feedbackPhone || '').replace(/\\D/g, '');
  let stars = 0;
  function draw(){
    const sHtml = [1,2,3,4,5].map(n => '<button type="button" data-st="'+n+'" style="width:42px;height:42px;border-radius:10px;border:1px solid '+(n<=stars?'#facc15':'rgba(212,175,55,0.3)')+';background:'+(n<=stars?'rgba(250,204,21,0.16)':'#0a0a0d')+';color:'+(n<=stars?'#facc15':'#555')+';font-size:1.3rem;cursor:pointer">★</button>').join('');
    let body = '<p style="text-align:center">Tap a star rating above to continue.</p>';
    if (stars >= 1 && stars <= 3) {
      body = '<p>Tell <strong>'+esc(biz)+'</strong> what we can improve:</p>'
        + '<div class="qt-field"><textarea id="fbTxt" placeholder="Your feedback..." style="width:100%;min-height:70px;background:transparent;border:none;color:#fff;outline:none"></textarea></div>'
        + (wa.length>=10?'<button class="qt-action qt-action-gold" id="fbWa" type="button">Send Feedback on WhatsApp</button>':'')
        + (url?'<p style="text-align:center;margin-top:10px"><a href="'+esc(url)+'" target="_blank" rel="noopener" style="color:#aaa;font-size:.82rem">Or post a review directly on Google</a></p>':'');
    } else if (stars >= 4) {
      const prompts = cat.prompts.map(t => t.replace(/\\{biz\\}/g, biz));
      body = '<p>Pick a starter idea ('+esc(cat.label)+') & edit in your own words:</p>'
        + prompts.map((p,i) => '<button type="button" data-pr="'+i+'" class="qt-action qt-action-dark" style="text-align:left;font-weight:500;font-size:.82rem;margin-top:6px">'+esc(p)+'</button>').join('')
        + '<div class="qt-field" style="margin-top:10px"><textarea id="rvTxt" style="width:100%;min-height:76px;background:transparent;border:none;color:#fff;outline:none">'+esc(prompts[0])+'</textarea></div>'
        + '<button class="qt-action qt-action-gold" id="rvGo" type="button">Copy & Open Google Review</button>';
    }
    modalBody.innerHTML = '<button class="qt-close" onclick="closeModal()">×</button>'
      + '<h3>Review '+esc(biz)+'</h3><div style="display:flex;justify-content:center;gap:6px;margin:10px 0 12px">'+sHtml+'</div>'+body;
    modalBg.classList.add('open');
    modalBody.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { stars = Number(b.dataset.st); draw(); });
    const waBtn = document.getElementById('fbWa');
    if (waBtn) waBtn.onclick = () => { const n = wa.length===10?'91'+wa:wa; window.open('https://wa.me/'+n+'?text='+encodeURIComponent('Feedback ('+stars+'/5★) for '+biz+': '+(document.getElementById('fbTxt').value||'')),'_blank','noopener'); };
    const rvEl = document.getElementById('rvTxt');
    if (rvEl) {
      const prompts = cat.prompts.map(t => t.replace(/\\{biz\\}/g, biz));
      modalBody.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { rvEl.value = prompts[Number(b.dataset.pr)] || ''; });
      document.getElementById('rvGo').onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(rvEl.value.trim()).catch(()=>{}); if (url) window.open(url,'_blank','noopener'); };
    }
  }
  draw();
}
document.querySelectorAll('.qt-btn').forEach(btn=>{
  btn.addEventListener('click',()=>{
    const l = findLink(btn.dataset.linkId);
    if(!l) return;
    if(l.type==='upi') return openUpi(l);
    if(l.type==='review') return openReview(l);
    if(l.type==='email') { location.href='mailto:'+encodeURIComponent(l.email||'')+(l.subject?'?subject='+encodeURIComponent(l.subject):''); return; }
    if(l.type==='phone') { location.href='tel:'+String(l.phone||'').replace(/\\s+/g,''); return; }
    if(l.type==='sms') { location.href='sms:'+String(l.phone||'').replace(/\\s+/g,'')+(l.message?'?body='+encodeURIComponent(l.message):''); return; }
    if(l.type==='vcard') {
      const fn = String(l.fullName||QT_DATA.profile.name||'Contact').trim();
      const parts = fn.split(/\\s+/);
      const lines = ['BEGIN:VCARD','VERSION:3.0','N:'+parts.slice(1).join(' ')+';'+(parts[0]||'')+';;;','FN:'+fn];
      if(l.org) lines.push('ORG:'+l.org);
      if(l.jobTitle) lines.push('TITLE:'+l.jobTitle);
      if(l.phone) lines.push('TEL;TYPE=CELL:'+l.phone);
      if(l.email) lines.push('EMAIL;TYPE=INTERNET:'+l.email);
      if(l.website) lines.push('URL:'+l.website);
      if(l.address) lines.push('ADR;TYPE=WORK:;;'+l.address+';;;;');
      if(l.note) lines.push('NOTE:'+l.note);
      lines.push('END:VCARD');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\\r\\n')],{type:'text/vcard;charset=utf-8'})); a.download=fn.replace(/[^a-z0-9_-]/gi,'_')+'.vcf'; a.click(); return;
    }
    window.open(l.url,'_blank','noopener');
  });
});
</script>
</body>
</html>`;
  }

  global.QuickTapExport = { buildStandaloneHtml };
})(window);
