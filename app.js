/* Blood Donor & Emergency Blood Bank - Multi-Hospital Public & Admin App */
import { neon } from 'https://esm.sh/@neondatabase/serverless@0.10.4';

const DATABASE_URL = 'postgresql://neondb_owner:npg_LiqWu3jh4apM@ep-empty-salad-aw0528c4-pooler.c-12.us-east-1.aws.neon.tech/neondb?sslmode=require';
const sql = neon(DATABASE_URL);

const MODE = document.body.dataset.mode || 'public';
const GROUPS = ['A+','A-','B+','B-','AB+','AB-','O+','O-'];
const SECURITY_QUESTIONS = [
  ['What is your city name?', 'What is your city name?'],
  ['What was your first school name?', 'What was your first school name?'],
  ['What is your favorite book or teacher?', 'What is your favorite book or teacher?'],
  ['What is your childhood nickname?', 'What is your childhood nickname?'],
  ['What is your mother\'s maiden name?', 'What is your mother\'s maiden name?'],
  ['__custom__', 'Write your own custom question...']
];
const GIVES = {
  'O-': GROUPS,
  'O+': ['O+','A+','B+','AB+'],
  'A-': ['A-','A+','AB-','AB+'],
  'A+': ['A+','AB+'],
  'B-': ['B-','B+','AB-','AB+'],
  'B+': ['B+','AB+'],
  'AB-': ['AB-','AB+'],
  'AB+': ['AB+']
};
const COMPAT_RECEIVES = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-']
};
const COOL = 90;

/* ---------- helpers & auto-formatters ---------- */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset()*6e4).toISOString().slice(0,10); };
const toD = s => new Date(s + 'T00:00:00Z');
const diff = (a, b) => Math.round((toD(a) - toD(b)) / 864e5);
const pad = n => String(n).padStart(4, '0');
const table = (head, rows) => `<table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${
  rows.length ? rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td class="empty" colspan="${head.length}">No records found.</td></tr>`}</tbody></table>`;

function timeRemainingLabel(expiresStr) {
  if (!expiresStr) return '';
  const norm = expiresStr.replace(' ', 'T');
  const target = new Date(norm);
  if (Number.isNaN(target.getTime())) return '';
  const msLeft = target.getTime() - Date.now();
  if (msLeft <= 0) return 'Expiring soon';
  const totalMins = Math.floor(msLeft / 60000);
  const days = Math.floor(totalMins / 1440);
  const hrs = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hrs}h left`;
  return `${hrs}h ${mins}m left`;
}

function dropSvg(count, isLow, hasHold = false) {
  const pct = count === 0 && hasHold ? 35 : Math.max(12, Math.min(100, count * 20));
  const fillColor = count === 0 && hasHold ? '#d97706' : isLow ? '#dc2626' : '#0f766e';
  const id = 'bd-' + Math.random().toString(36).slice(2, 8);
  const clipY = 22 - (pct / 100) * 18;
  return `<svg class="drop-icon" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    <defs><clipPath id="${id}"><rect x="3" y="${clipY.toFixed(1)}" width="18" height="20"/></clipPath></defs>
    <path d="M12 2.5C12 2.5 5.5 10.6 5.5 15.2a6.5 6.5 0 0 0 13 0C18.5 10.6 12 2.5 12 2.5Z" fill="#e2e8f0" stroke="${fillColor}" stroke-width="1.6"/>
    <path d="M12 2.5C12 2.5 5.5 10.6 5.5 15.2a6.5 6.5 0 0 0 13 0C18.5 10.6 12 2.5 12 2.5Z" fill="${fillColor}" clip-path="url(#${id})"/>
  </svg>`;
}

function formatCnic(raw) {
  const d = String(raw ?? '').replace(/\D/g, '').slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

function formatPhone(raw) {
  const d = String(raw ?? '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 4) return d;
  return `${d.slice(0, 4)}-${d.slice(4)}`;
}

const isValidPhone = v => /^03\d{2}-\d{7}$/.test(v);

let toastT;
const toast = (m, type = 'default') => {
  const t = $('#toast');
  if (!t) return;
  t.textContent = m;
  t.style.background = type === 'ok' ? '#15803d' : type === 'err' ? '#b91c1c' : '#0f172a';
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 3500);
};

function copyPhone(rawPhone) {
  const clean = String(rawPhone || '').trim();
  if (!clean || clean === '-') return;
  navigator.clipboard?.writeText(clean).then(
    () => toast(`Copied phone: ${clean}`, 'ok'),
    () => toast(`Phone: ${clean}`)
  );
}

const err = (k, m) => { const el=$('#e-'+k), inp=$('#'+k); if(el) el.textContent=m; if(inp) inp.classList.toggle('invalid', !!m); };
const chk = (k, bad, m) => { err(k, bad ? m : ''); return !bad; };

/* ---------- PNG Emergency Appeal Card Generator & Preview Modal ---------- */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ensurePngModal() {
  if ($('#png-preview-modal')) return;
  const div = document.createElement('div');
  div.id = 'png-preview-modal';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.65);display:none;align-items:center;justify-content:center;padding:16px;z-index:50;';
  div.innerHTML = `
    <div style="background:#fff;border-radius:12px;padding:18px;max-width:640px;width:100%;box-shadow:0 16px 40px rgba(0,0,0,.3);">
      <div class="bar" style="margin-bottom:10px">
        <h2 style="margin:0;font-size:1.05rem">Emergency Blood Appeal Card (PNG)</h2>
        <button type="button" class="pill" id="close-png-modal">Close</button>
      </div>
      <div style="text-align:center;background:#f8fafc;padding:10px;border-radius:8px;border:1px solid #cbd5e1">
        <img id="png-preview-img" alt="Appeal Card" style="max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto">
      </div>
      <p class="hint" id="png-modal-hint" style="margin:10px 0">PNG Card copied to clipboard! Inside WhatsApp chat, just press <b>Ctrl + V</b> and <b>Enter</b> to send the image.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end">
        <a id="png-dl-link" class="btn ghost dark" download="Blood_Appeal.png">Download PNG</a>
        <button type="button" class="btn ghost dark" id="png-copy-btn">Copy Image</button>
        <button type="button" class="btn ghost dark" id="png-share-btn" style="display:none">Share Image</button>
        <button type="button" class="btn wa" id="png-wa-btn" style="padding:10px 16px;font-size:.9rem;border-radius:7px">Open WhatsApp</button>
      </div>
    </div>
  `;
  document.body.appendChild(div);
  $('#close-png-modal').addEventListener('click', () => { div.style.display = 'none'; });
  div.addEventListener('click', e => { if (e.target === div) div.style.display = 'none'; });
}

async function copyBlobToClipboard(blob) {
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    }
  } catch (_) {}
  return false;
}

function generateAppealPng({ donorName, donorGroup, neededGroup, city, hospital, bankPhone, openWa, donorPhone }) {
  ensurePngModal();
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, 900, 540);

  roundRect(ctx, 20, 20, 860, 500, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0f766e';
  ctx.stroke();

  const grad = ctx.createLinearGradient(20, 20, 880, 140);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#0f766e');
  ctx.save();
  roundRect(ctx, 20, 20, 860, 125, 22);
  ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(20, 20, 860, 125);
  ctx.restore();

  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 48, 38, 230, 32, 16);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('URGENT BLOOD APPEAL', 66, 59);

  ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
  ctx.fillText('Emergency Blood Donor Request', 48, 108);

  ctx.font = '15px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#ccfbf1';
  ctx.fillText(`Date: ${today()}`, 735, 60);

  ctx.beginPath();
  ctx.arc(760, 275, 82, 0, Math.PI * 2);
  ctx.fillStyle = '#e6f4f1';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#0f766e';
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('REQUIRED', 760, 238);

  ctx.fillStyle = '#b91c1c';
  ctx.font = 'bold 54px system-ui, -apple-system, sans-serif';
  ctx.fillText(neededGroup, 760, 296);

  ctx.fillStyle = '#15803d';
  ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Donor: ${donorGroup}`, 760, 326);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Assalam-o-Alaikum, ${donorName}!`, 48, 198);

  ctx.fillStyle = '#334155';
  ctx.font = '18px system-ui, -apple-system, sans-serif';
  ctx.fillText(`A patient urgently needs ${neededGroup} blood.`, 48, 234);
  ctx.fillText('You are registered as an eligible life-saving donor.', 48, 262);

  roundRect(ctx, 48, 292, 580, 128, 14);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#cbd5e1';
  ctx.stroke();

  const hospDisplay = hospital || (currentAdmin ? currentAdmin.bank_name : 'Emergency Blood Bank');
  const cityDisplay = city || (currentAdmin ? currentAdmin.city : 'Pakistan');
  const contactDisplay = bankPhone ? formatPhone(bankPhone) : 'Contact Blood Bank Desk';

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('HOSPITAL / BLOOD BANK', 68, 320);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(hospDisplay.slice(0, 38), 68, 346);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('CITY', 68, 378);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
  ctx.fillText(cityDisplay, 68, 401);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('EMERGENCY HELPLINE', 330, 378);
  ctx.fillStyle = '#b91c1c';
  ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
  ctx.fillText(contactDisplay, 330, 401);

  ctx.fillStyle = '#475569';
  ctx.font = 'italic 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('"Whoever saves one life, it is as if he had saved mankind entirely."', 48, 466);

  ctx.fillStyle = '#15803d';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Verified Blood Bank Network', 670, 466);

  const dataUrl = canvas.toDataURL('image/png');
  const safeName = donorName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  const fileName = `Blood_Appeal_${neededGroup}_${safeName}.png`;

  const modal = $('#png-preview-modal');
  $('#png-preview-img').src = dataUrl;
  const dlLink = $('#png-dl-link');
  dlLink.href = dataUrl;
  dlLink.download = fileName;
  modal.style.display = 'flex';

  let clean = String(donorPhone || '').replace(/\D/g, '');
  if (clean.startsWith('0')) clean = '92' + clean.slice(1);
  const msg = `Assalam-o-Alaikum ${donorName}, urgent ${neededGroup} blood is needed at ${hospDisplay} (${cityDisplay}). Please reply if available to donate.`;
  const waUrl = `whatsapp://send?phone=${clean}&text=${encodeURIComponent(msg)}`;

  canvas.toBlob(async blob => {
    if (!blob) return;
    const copied = await copyBlobToClipboard(blob);
    if (copied) {
      toast('PNG copied! Opening WhatsApp — just press Ctrl+V to send image.', 'ok');
    } else {
      dlLink.click();
      toast('PNG downloaded! Attach it inside WhatsApp chat.', 'ok');
    }

    const file = new File([blob], fileName, { type: 'image/png' });
    const shareBtn = $('#png-share-btn');
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      shareBtn.style.display = 'inline-block';
      shareBtn.onclick = () => navigator.share({ files: [file], title: 'Urgent Blood Appeal', text: msg }).catch(() => {});
    } else {
      shareBtn.style.display = 'none';
    }

    $('#png-copy-btn').onclick = async () => {
      const ok = await copyBlobToClipboard(blob);
      toast(ok ? 'PNG Image copied! Press Ctrl+V in WhatsApp.' : 'Use Download PNG and attach in WhatsApp.', ok ? 'ok' : 'err');
    };

    $('#png-wa-btn').onclick = () => {
      window.location.href = waUrl;
    };

    if (openWa && clean) {
      setTimeout(() => {
        window.location.href = waUrl;
      }, 450);
    }
  }, 'image/png');
}

/* ---------- state, 24h hold auto-release & 3-day appeal auto-expiry ---------- */
let S = { donors: [], banks: [], donations: [], units: [], requests: [], allocations: [], orders: [], logs: [] };
let currentAdmin = null;
let firstLoad = true;
let chartStock = null, chartStatus = null;

async function logAudit(action, details, customActor = null) {
  const actor = customActor || (currentAdmin ? `${currentAdmin.username} (${currentAdmin.bank_name})` : 'system');
  try {
    await sql`INSERT INTO audit_logs (actor, action, details) VALUES (${actor}, ${action}, ${details})`;
  } catch (_) {}
}

async function releaseExpiredReservationsAndAppeals() {
  try {
    const expiredOrders = await sql`
      UPDATE blood_orders
      SET status = 'Expired'
      WHERE status = 'Active' AND expires_at <= NOW()
      RETURNING order_id, patient_name, blood_group, units_reserved
    `;
    await sql`
      UPDATE blood_units
      SET status = 'Available', reserved_until = NULL, reserved_order_id = NULL
      WHERE status = 'Reserved' AND (reserved_until IS NULL OR reserved_until <= NOW())
    `;
    for (const o of expiredOrders) {
      await logAudit(
        'AUTO_RELEASE_HOLD',
        `24h reservation ORD-${pad(o.order_id)} (${o.patient_name}, ${o.blood_group} x${o.units_reserved}) expired — units returned to stock`,
        'system (24h hold)'
      );
    }

    const expiredAppeals = await sql`
      DELETE FROM blood_units
      WHERE is_public_appeal = TRUE
        AND screening_status = 'Pending'
        AND appeal_expires_at IS NOT NULL
        AND appeal_expires_at <= NOW()
      RETURNING unit_id, appeal_donor_name, blood_group
    `;
    for (const a of expiredAppeals) {
      await logAudit(
        'AUTO_EXPIRE_APPEAL',
        `Walk-in appeal U-${pad(a.unit_id)} (${a.appeal_donor_name || 'Donor'}, ${a.blood_group}) removed after 3-day window`,
        'system (3d lab)'
      );
    }
  } catch (_) {}
}

async function loadState(showConnToast = false) {
  try {
    await releaseExpiredReservationsAndAppeals();

    const queries = [
      sql`SELECT bank_id AS id, name, city, phone FROM blood_banks ORDER BY bank_id DESC`,
      sql`SELECT donor_id AS id, full_name AS name, cnic, blood_group AS "group",
                 phone, city, TO_CHAR(last_donation_date, 'YYYY-MM-DD') AS "lastDonation"
          FROM donors ORDER BY donor_id DESC`,
      sql`SELECT donation_id AS id, donor_id AS "donorId", bank_id AS "bankId",
                 volume_ml AS volume, TO_CHAR(donation_date, 'YYYY-MM-DD') AS date
          FROM donations ORDER BY donation_id DESC`,
      sql`SELECT unit_id AS id, donation_id AS "donationId", donor_id AS "donorId",
                 blood_group AS "group", bank_id AS "bankId",
                 TO_CHAR(collection_date, 'YYYY-MM-DD') AS collected,
                 TO_CHAR(expiry_date, 'YYYY-MM-DD') AS expiry,
                 screening_status AS screening,
                 status AS "unitStatus",
                 reserved_order_id AS "orderId",
                 TO_CHAR(reserved_until, 'YYYY-MM-DD HH24:MI') AS "reservedUntil",
                 COALESCE(is_public_appeal, FALSE) AS "isAppeal",
                 appeal_donor_name AS "appealName",
                 appeal_cnic AS "appealCnic",
                 appeal_phone AS "appealPhone",
                 appeal_city AS "appealCity",
                 TO_CHAR(appeal_expires_at, 'YYYY-MM-DD HH24:MI') AS "appealExpires",
                 (status = 'Used') AS used
          FROM blood_units ORDER BY unit_id DESC`,
      sql`SELECT request_id AS id, bank_id AS "bankId", TO_CHAR(request_date, 'YYYY-MM-DD HH24:MI') AS date,
                 patient_name AS patient, hospital, blood_group AS "group",
                 units_required AS units, urgency, status,
                 (SELECT COUNT(*)::int FROM emergency_allocations ea WHERE ea.request_id = er.request_id) AS issued
          FROM emergency_requests er ORDER BY request_id DESC`,
      sql`SELECT request_id AS "reqId", unit_id AS "unitId" FROM emergency_allocations ORDER BY allocation_id DESC`,
      sql`SELECT order_id AS id, bank_id AS "bankId", patient_name AS patient, phone,
                 blood_group AS "group", units_reserved AS units, status,
                 TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI') AS created,
                 TO_CHAR(expires_at, 'YYYY-MM-DD HH24:MI') AS expires
          FROM blood_orders ORDER BY order_id DESC`
        .catch(() => [])
    ];

    if (MODE === 'admin') {
      queries.push(sql`SELECT log_id AS id, actor, action, details, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI') AS time FROM audit_logs ORDER BY log_id DESC LIMIT 50`);
    }

    const res = await Promise.all(queries);
    S = {
      banks: res[0],
      donors: res[1],
      donations: res[2],
      units: res[3],
      requests: res[4],
      allocations: res[5],
      orders: res[6] || [],
      logs: res[7] || []
    };

    render();

    if (firstLoad || showConnToast) {
      toast('Neon Database Connected', 'ok');
      firstLoad = false;
    }
  } catch (e) {
    toast('Neon Connection Failed: ' + e.message, 'err');
  }
}

/* ---------- helpers for hospital-scoped admin view ---------- */
const myBankId = () => currentAdmin ? Number(currentAdmin.bank_id) : null;
const myUnits = () => MODE === 'admin' ? S.units.filter(u => u.bankId === myBankId()) : S.units;
const myDonations = () => MODE === 'admin' ? S.donations.filter(d => d.bankId === myBankId()) : S.donations;
const myRequests = () => MODE === 'admin' ? S.requests.filter(r => r.bankId === myBankId()) : S.requests;
const myOrders = () => MODE === 'admin' ? S.orders.filter(o => o.bankId === myBankId()) : S.orders;

/* ---------- unit status & lab screening ---------- */
const daysLeft = u => diff(u.expiry, today());
function status(u) {
  if (u.used || u.unitStatus === 'Used') return 'Used';
  if (u.screening === 'Rejected') return 'Rejected';
  if (daysLeft(u) < 0) return 'Expired';
  if (u.screening === 'Pending') return 'Pending';
  if (u.unitStatus === 'Reserved') return 'Reserved';
  return daysLeft(u) <= 7 ? 'Expiring Soon' : 'Available';
}
const live = u => { const s = status(u); return s === 'Available' || s === 'Expiring Soon'; };
const isReserved = u => status(u) === 'Reserved';
const BADGE = {
  'Available': 'ok',
  'Expiring Soon': 'warn',
  'Reserved': 'warn',
  'Pending': 'warn',
  'Expired': 'bad',
  'Rejected': 'bad',
  'Used': 'mute'
};
const cooldown = d => d.lastDonation ? Math.max(0, COOL - diff(today(), d.lastDonation)) : 0;
const bankObj = id => S.banks.find(b=>b.id===id) || {name:'?', city:'?', phone:''};
const bankName = id => bankObj(id).name;
const donorOf = id => S.donors.find(d=>d.id===id);

function unitDonorLabel(u) {
  if (u.isAppeal && !u.donorId) {
    return `${u.appealName || 'Walk-in Donor'} (Appeal)`;
  }
  return (donorOf(u.donorId) || { name: u.appealName || '?' }).name;
}

/* ---------- renderers ---------- */
function fill(sel, opts, ph) {
  const el = $(sel);
  if (!el) return;
  const v = el.value;
  el.innerHTML = (ph ? `<option value="">${ph}</option>` : '') + opts.map(o=>`<option value="${o[0]}">${esc(o[1])}</option>`).join('');
  if ([...el.options].some(o => o.value === v)) el.value = v;
}

function renderKpis() {
  const strip = $('#kpi-strip');
  if (!strip) return;
  const uList = myUnits();
  const ready = uList.filter(live).length;
  const reservedUnits = uList.filter(isReserved).length;
  const eligibleDonors = S.donors.filter(d => cooldown(d) === 0).length;

  if (MODE === 'admin') {
    const pending = uList.filter(u => status(u) === 'Pending').length;
    strip.innerHTML = [
      ['Cleared Ready Units', ready],
      ['Reserved (24h Hold)', reservedUnits],
      ['Pending Lab Screening', pending],
      ['Verified Donors', `${eligibleDonors} / ${S.donors.length} eligible`]
    ].map(([label, val]) => `<div class="kpi"><small>${esc(label)}</small><b>${esc(val)}</b></div>`).join('');
  } else {
    strip.innerHTML = [
      ['Registered Hospitals', S.banks.length],
      ['Cleared Ready Units', ready],
      ['Reserved (24h Hold)', reservedUnits],
      ['Eligible Donors', `${eligibleDonors} / ${S.donors.length}`]
    ].map(([label, val]) => `<div class="kpi"><small>${esc(label)}</small><b>${esc(val)}</b></div>`).join('');
  }
}

function renderAdminDashboardWidgets() {
  if (MODE !== 'admin') return;
  const relevantUnits = myUnits();

  const dashGroups = $('#admin-dash-groups');
  if (dashGroups) {
    dashGroups.innerHTML = GROUPS.map(g => {
      const cnt = relevantUnits.filter(u => u.group === g && live(u)).length;
      const holdCnt = relevantUnits.filter(u => u.group === g && isReserved(u)).length;
      const isLow = cnt < 2;
      const subText = holdCnt > 0
        ? `${cnt} ready · <span style="color:#b45309;font-weight:700">${holdCnt} held</span>`
        : `${cnt} ready`;
      return `<button type="button" class="mini-drop-card ${isLow ? 'is-low' : ''}" data-dash-filter="${g}">
        ${dropSvg(cnt, isLow, holdCnt > 0)}
        <b>${g}</b>
        <span>${subText}</span>
      </button>`;
    }).join('');
  }

  const alertsBox = $('#admin-dash-alerts');
  if (alertsBox) {
    const low = GROUPS.map(x => [x, relevantUnits.filter(u => u.group === x && live(u)).length]).filter(x => x[1] < 2);
    const lowHtml = low.length
      ? low.map(([x, n]) => `<span class="badge ${n ? 'warn' : 'bad'} alert">${x}: ${n}</span>`).join('')
      : '<span class="badge ok">All groups healthy</span>';
    const pendingCount = relevantUnits.filter(u => status(u) === 'Pending').length;
    const activeHolds = myOrders().filter(o => o.status === 'Active').length;

    alertsBox.innerHTML = `<div class="dash-alert-row">
      <div><b>Pending Lab Units:</b> <span class="badge ${pendingCount ? 'warn' : 'ok'}">${pendingCount} unit(s)</span></div>
      <div><b>Active 24h Holds:</b> <span class="badge ${activeHolds ? 'warn' : 'ok'}">${activeHolds} order(s)</span></div>
      <div><b>Low Stock (&lt;2 units):</b> ${lowHtml}</div>
    </div>`;
  }

  const actBox = $('#admin-dash-activity');
  if (actBox) {
    const recent = S.logs.slice(0, 4);
    if (!recent.length) {
      actBox.innerHTML = '<p class="hint">Recent hospital activity will appear here.</p>';
    } else {
      actBox.innerHTML = '<ul class="mini-activity">' + recent.map(l =>
        `<li><span>${esc(l.time)}</span><strong>${esc(l.action)}</strong> — ${esc(l.details)}</li>`
      ).join('') + '</ul>';
    }
  }
}

function renderOrders() {
  const ORD_BADGE = { Active: 'warn', Used: 'ok', Released: 'mute', Expired: 'bad' };

  if (MODE === 'public' && $('#pub-orders-table')) {
    const cityF = $('#pub-city-filter') ? $('#pub-city-filter').value : '';
    const bankF = $('#pub-bank-filter') ? $('#pub-bank-filter').value : '';
    const list = S.orders.filter(o => {
      const b = bankObj(o.bankId);
      if (cityF && b.city !== cityF) return false;
      if (bankF && String(o.bankId) !== bankF) return false;
      return true;
    }).slice(0, 20);

    $('#pub-orders-table').innerHTML = table(
      ['Order #', 'Hospital', 'Patient', 'Group', 'Units', 'Status', 'Hold Timer / Expiry', 'Slip'],
      list.map(o => {
        const leftTxt = timeRemainingLabel(o.expires);
        const expCell = o.status === 'Active'
          ? `${esc(o.expires)}<br><small style="color:var(--warn);font-weight:700">${esc(leftTxt)}</small>`
          : '-';
        return [
          'ORD-' + pad(o.id),
          esc(bankName(o.bankId)),
          esc(o.patient),
          `<b>${esc(o.group)}</b>`,
          o.units,
          `<span class="badge ${ORD_BADGE[o.status] || 'mute'}">${esc(o.status)}</span>`,
          expCell,
          `<button class="pill" data-slip-order="${o.id}">Print Slip</button>`
        ];
      })
    );
  }

  if (MODE === 'admin') {
    const list = myOrders().slice(0, 25);
    const rows = list.map(o => {
      const pFmt = formatPhone(o.phone);
      const leftTxt = timeRemainingLabel(o.expires);
      const expCell = o.status === 'Active'
        ? `${esc(o.expires)}<br><small style="color:var(--warn);font-weight:700">${esc(leftTxt)}</small>`
        : '-';
      const actions = o.status === 'Active'
        ? `<button class="pill" data-use-order="${o.id}" style="color:#15803d;border-color:#86efac;font-weight:700;">Mark Used</button> ` +
          `<button class="pill" data-release-order="${o.id}" style="color:#b91c1c;border-color:#fca5a5;">Release</button> `
        : '';
      return [
        'ORD-' + pad(o.id),
        esc(o.patient),
        pFmt ? `<button type="button" class="copy-phone" data-copy-phone="${esc(pFmt)}">${esc(pFmt)}</button>` : '-',
        `<b>${esc(o.group)}</b>`,
        o.units,
        `<span class="badge ${ORD_BADGE[o.status] || 'mute'}">${esc(o.status)}</span>`,
        expCell,
        actions + `<button class="pill" data-slip-order="${o.id}">Print Slip</button>`
      ];
    });
    const html = table(['Order #', 'Patient', 'Phone', 'Group', 'Units', 'Status', 'Hold Timer / Expiry', 'Actions'], rows);
    if ($('#admin-dash-orders')) $('#admin-dash-orders').innerHTML = html;
    if ($('#admin-orders-table')) $('#admin-orders-table').innerHTML = html;
  }
}

function renderDropdowns() {
  if ($('#n-donor')) {
    fill('#n-donor', S.donors.map(d => [d.id, `${d.name} (${d.group})${cooldown(d) ? ' - cooldown '+cooldown(d)+'d' : ''}`]), S.donors.length ? 'Select donor' : 'Register a donor first');
  }
  if ($('#ord-bank')) {
    fill('#ord-bank', S.banks.map(b => [b.id, `${b.name} (${b.city})`]), S.banks.length ? 'Select hospital' : 'No hospitals available');
  }
  if ($('#ord-group')) {
    fill('#ord-group', GROUPS.map(g => [g, g]), 'Select group');
  }
  if ($('#pd-bank')) {
    fill('#pd-bank', S.banks.map(b => [b.id, `${b.name} (${b.city})`]), S.banks.length ? 'Select hospital' : 'No hospitals available');
  }
  if ($('#pd-group')) {
    fill('#pd-group', GROUPS.map(g => [g, g]), 'Select group');
  }
  if ($('#my-bank-label') && currentAdmin) {
    $('#my-bank-label').innerHTML = `Recording for: <b>${esc(currentAdmin.bank_name)}</b> (${esc(currentAdmin.city)}) · Today: <b>${today()}</b>`;
  }
  if ($('#pub-bank-filter')) {
    fill('#pub-bank-filter', S.banks.map(b => [b.id, `${b.name} (${b.city})`]), 'All hospitals');
  }
  const cities = [...new Set([...S.banks.map(b => b.city), ...S.donors.map(d => d.city)])].sort();
  if ($('#pub-city-filter')) {
    fill('#pub-city-filter', cities.map(c => [c, c]), 'All cities');
  }
  fill('#m-city', cities.map(c => [c, c]), 'Any city');
}

function renderDonors() {
  if (MODE === 'public' && $('#pub-appeals-table')) {
    const appeals = S.units.filter(u => u.isAppeal && status(u) === 'Pending');
    $('#pub-appeals-table').innerHTML = table(
      ['Appeal #', 'Donor Name', 'Claimed Group', 'Hospital', 'City', 'Lab Deadline (3d)', 'Slip'],
      appeals.map(a => {
        const leftTxt = timeRemainingLabel(a.appealExpires);
        return [
          'U-' + pad(a.id),
          esc(a.appealName || 'Walk-in Donor'),
          `<b>${esc(a.group)}</b>`,
          esc(bankName(a.bankId)),
          esc(a.appealCity || '-'),
          `<span class="badge warn">${esc(leftTxt || a.appealExpires || '3 days')}</span>`,
          `<button class="pill" data-slip-appeal="${a.id}">Print Slip</button>`
        ];
      })
    );
  }

  if (!$('#donor-table')) return;
  const q = $('#f-search').value.trim().toLowerCase(), g = $('#f-group').value, e = $('#f-elig').value;
  const qDigits = q.replace(/\D/g, '');
  const list = S.donors.filter(d => {
    const cd = cooldown(d);
    const hitText = !q || [d.name, formatCnic(d.cnic), d.phone||'', d.city].some(x => x.toLowerCase().includes(q)) ||
                    (qDigits && (d.cnic.includes(qDigits) || (d.phone||'').replace(/\D/g,'').includes(qDigits)));
    return hitText && (!g || d.group === g) && (!e || (e === 'eligible' ? cd === 0 : cd > 0));
  });

  if (MODE === 'admin') {
    $('#donor-table').innerHTML = table(['Name','CNIC','Group','Phone','City','Last donation','Status','Actions'], list.map(d => {
      const cd = cooldown(d);
      const pFmt = formatPhone(d.phone);
      const donateBtn = cd === 0
        ? `<button class="pill" data-donate-today="${d.id}" data-donor-name="${esc(d.name)}" style="background:#e6f4f1;color:#0f766e;border-color:#0f766e;font-weight:700;">Donate Today</button> `
        : `<button class="pill" disabled title="Eligible in ${cd} day(s)" style="opacity:.45;cursor:not-allowed;">Wait ${cd}d</button> `;
      return [
        esc(d.name), formatCnic(d.cnic), `<b>${d.group}</b>`,
        pFmt ? `<button type="button" class="copy-phone" data-copy-phone="${esc(pFmt)}" title="Click to copy phone">${esc(pFmt)}</button>` : '-',
        esc(d.city), d.lastDonation || '-',
        cd ? `<span class="badge warn">Cooldown: ${cd}d</span>` : '<span class="badge ok">Eligible</span>',
        donateBtn +
        `<button class="pill" data-history-donor="${d.id}">History</button> ` +
        `<button class="pill" data-edit-donor="${d.id}" style="color:#15803d;border-color:#86efac;">Edit</button> ` +
        `<button class="pill" data-card-donor="${d.id}">Card</button> ` +
        `<button class="pill" data-del-donor="${d.id}" data-del-name="${esc(d.name)}" style="color:#b91c1c;border-color:#fca5a5;">Delete</button>`
      ];
    }));
  } else {
    $('#donor-table').innerHTML = table(['Donor Name','Blood Group','City','Last Donation','Availability'], list.map(d => {
      const cd = cooldown(d);
      return [
        esc(d.name), `<b>${d.group}</b>`, esc(d.city), d.lastDonation || 'No prior record',
        cd ? `<span class="badge warn">Cooldown (${cd}d left)</span>` : '<span class="badge ok">Eligible Now</span>'
      ];
    }));
  }
  $('#donor-count').textContent = `(${list.length} of ${S.donors.length})`;
}

let stockFilter = 'All';
function renderStock() {
  if (!$('#stock-cards')) return;
  const cityF = $('#pub-city-filter') ? $('#pub-city-filter').value : '';
  const bankF = $('#pub-bank-filter') ? $('#pub-bank-filter').value : '';

  const relevantUnits = MODE === 'admin'
    ? myUnits()
    : S.units.filter(u => {
        const b = bankObj(u.bankId);
        if (cityF && b.city !== cityF) return false;
        if (bankF && String(u.bankId) !== bankF) return false;
        return true;
      });

  $('#stock-cards').innerHTML = GROUPS.map(g => {
    const n = relevantUnits.filter(u => u.group === g && live(u)).length;
    const hold = relevantUnits.filter(u => u.group === g && isReserved(u)).length;
    const isLow = n < 2;
    const holdLine = hold > 0
      ? `<div style="margin-top:5px"><span class="badge warn" style="font-size:.7rem;padding:2px 7px">${hold} on 24h hold</span></div>`
      : '';
    const subLabel = n === 0 && hold > 0
      ? 'all held (24h)'
      : n === 1 ? 'ready unit' : 'ready units';

    return `<div class="stat${isLow ? ' low' : ''}" data-stat-group="${g}" data-decorated="1" title="Click to filter by ${g}">
      <div class="stat-head">${dropSvg(n, isLow, hold > 0)}<b>${g}</b></div>
      <span>${n}</span>
      <small>${subLabel}</small>
      ${holdLine}
    </div>`;
  }).join('');

  if (MODE === 'admin') {
    const pendingUnits = relevantUnits.filter(u => !u.used && u.unitStatus !== 'Used' && u.screening === 'Pending');
    const expiredUnits = relevantUnits.filter(u => !u.used && u.unitStatus !== 'Used' && status(u) === 'Expired');
    if ($('#clear-pending-btn')) {
      $('#clear-pending-btn').textContent = `Clear All Pending (${pendingUnits.length})`;
      $('#clear-pending-btn').disabled = pendingUnits.length === 0;
      $('#clear-pending-btn').style.opacity = pendingUnits.length === 0 ? '.45' : '1';
    }
    if ($('#discard-expired-btn')) {
      $('#discard-expired-btn').textContent = `Discard All Expired (${expiredUnits.length})`;
      $('#discard-expired-btn').disabled = expiredUnits.length === 0;
      $('#discard-expired-btn').style.opacity = expiredUnits.length === 0 ? '.45' : '1';
    }

    const rows = relevantUnits.filter(u => stockFilter === 'All' || status(u) === stockFilter)
      .sort((a,b) => b.id - a.id)
      .map(u => {
        const st = status(u), dl = daysLeft(u);
        let actions = '-';
        if (!u.used && u.unitStatus !== 'Used') {
          const btns = [];
          if (u.screening === 'Pending') {
            btns.push(`<button class="pill" data-screen="${u.id}" data-val="Cleared" style="color:#15803d;border-color:#86efac;font-weight:700;">Clear Lab</button>`);
            btns.push(`<button class="pill" data-screen="${u.id}" data-val="Rejected" style="color:#b91c1c;border-color:#fca5a5;">Reject</button>`);
          }
          if (st === 'Reserved' && u.orderId) {
            btns.push(`<button class="pill" data-use-order="${u.orderId}" style="color:#15803d;border-color:#86efac;font-weight:700;">Mark Used</button>`);
            btns.push(`<button class="pill" data-release-order="${u.orderId}" style="color:#b45309;border-color:#fcd34d;">Release Hold</button>`);
          }
          btns.push(`<button class="pill" data-del-unit="${u.id}" style="color:#b91c1c;border-color:#fca5a5;">Discard</button>`);
          actions = btns.join(' ');
        }

        // Editable blood group dropdown in Pending Lab so admin can change group if lab test differs
        const grpCell = (u.screening === 'Pending' && !u.used && u.unitStatus !== 'Used')
          ? `<select data-unit-group="${u.id}" style="padding:4px 8px;margin:0;width:auto;font-weight:700;border-color:var(--primary)">${
              GROUPS.map(g => `<option value="${g}" ${g === u.group ? 'selected' : ''}>${g}</option>`).join('')
            }</select>`
          : `<b>${u.group}</b>`;

        const appealLeft = u.isAppeal && u.screening === 'Pending' ? timeRemainingLabel(u.appealExpires) : '';
        const stLabel = st === 'Reserved' && u.orderId
          ? `Reserved (ORD-${pad(u.orderId)})`
          : u.isAppeal && st === 'Pending'
            ? `Appeal Pending (${appealLeft || '3d window'})`
            : st;

        const donorInfo = u.isAppeal && !u.donorId
          ? `${esc(u.appealName || 'Walk-in')} <small style="color:var(--mute)">(${esc(formatPhone(u.appealPhone) || '')})</small>`
          : esc(unitDonorLabel(u));

        return [
          'U-'+pad(u.id), grpCell, donorInfo,
          u.collected, u.expiry, st === 'Used' ? '-' : dl < 0 ? `${-dl}d overdue` : dl + 'd',
          `<span class="badge ${BADGE[st]}">${esc(stLabel)}</span>`, actions
        ];
      });
    $('#stock-table').innerHTML = table(['Unit ID','Group (Lab Edit)','Donor','Collected','Expiry','Remaining','Status','Lab & Stock Actions'], rows);
    $$('#stock-filters .pill').forEach(p => p.classList.toggle('active', p.dataset.f === stockFilter));
  } else {
    if ($('#banks-list')) {
      const filteredBanks = S.banks.filter(b => (!cityF || b.city === cityF) && (!bankF || String(b.id) === bankF));
      $('#banks-list').innerHTML = table(['Hospital / Blood Bank','City','Contact Phone','Available & Reserved Blood Groups'], filteredBanks.map(b => {
        const bReady = S.units.filter(u => u.bankId === b.id && live(u));
        const bHold = S.units.filter(u => u.bankId === b.id && isReserved(u));
        const pFmt = b.phone ? formatPhone(b.phone) : '';
        const summary = GROUPS.map(g => {
          const cnt = bReady.filter(u => u.group === g).length;
          const hCnt = bHold.filter(u => u.group === g).length;
          const parts = [];
          if (cnt > 0) parts.push(`<span class="badge ok" style="margin-right:4px">${g}: ${cnt} ready</span>`);
          if (hCnt > 0) parts.push(`<span class="badge warn" style="margin-right:4px">${g}: ${hCnt} on 24h hold</span>`);
          return parts.join('');
        }).filter(Boolean).join('') || '<span class="hint">No cleared units yet</span>';
        return [
          `<b>${esc(b.name)}</b>`,
          esc(b.city),
          pFmt ? `<button type="button" class="copy-phone" data-copy-phone="${esc(pFmt)}" title="Click to copy phone">${esc(pFmt)}</button>` : '-',
          summary
        ];
      }));
    }

    const rows = relevantUnits.filter(u => live(u) || isReserved(u))
      .sort((a,b) => b.id - a.id)
      .map(u => {
        const st = status(u), b = bankObj(u.bankId);
        const leftTxt = timeRemainingLabel(u.reservedUntil);
        const stText = st === 'Reserved'
          ? `Reserved (24h Hold${leftTxt ? ' · ' + leftTxt : ''})`
          : st;
        return ['U-'+pad(u.id), `<b>${u.group}</b>`, esc(b.name), esc(b.city), u.collected, u.expiry, `<span class="badge ${BADGE[st]}">${esc(stText)}</span>`];
      });
    $('#stock-table').innerHTML = table(['Unit ID','Blood Group','Hospital / Blood Bank','City','Collected','Expiry Date','Status'], rows);
  }
}

function renderEmergency() {
  if (!$('#x-history')) return;
  const U = {Critical:'bad', High:'warn', Normal:'mute'}, ST = {Fulfilled:'ok', Partial:'warn', Unfulfilled:'bad'};
  $('#x-history').innerHTML = table(['Req #','Date','Patient','Ward / Hospital','Group','Issued / Req','Urgency','Status','Units Issued','Voucher'],
    myRequests().map(r => {
      const unitsStr = S.allocations.filter(a => a.reqId === r.id).map(a => 'U-'+pad(a.unitId)).join(', ') || '-';
      return [
        r.id, r.date, esc(r.patient), esc(r.hospital), `<b>${r.group}</b>`, `${r.issued} / ${r.units}`,
        `<span class="badge ${U[r.urgency]}">${r.urgency}</span>`, `<span class="badge ${ST[r.status]}">${r.status}</span>`,
        unitsStr,
        r.issued > 0 ? `<button class="pill" data-slip-req="${r.id}">Print Slip</button>` : '-'
      ];
    }));
}

function renderMatch() {
  if (!$('#m-table')) return;
  const g = $('#m-group').value, city = $('#m-city').value, hosp = ($('#m-hosp')?.value || '').trim();
  const pool = S.donors.filter(d => GIVES[d.group].includes(g));
  const ok = pool.filter(d => !cooldown(d));
  const ranked = ok.map(d => {
    let s = 50; const why = [d.group === g ? 'Exact match' : 'Compatible'];
    if (d.group === g) s += 25;
    if (city && d.city === city) { s += 20; why.push('Same city'); }
    s += Math.min(10, Math.round((d.lastDonation ? diff(today(), d.lastDonation) - COOL : 90) / 9));
    return {d, s:Math.min(100, s), why:why.join(', ')};
  }).sort((a,b) => b.s - a.s || b.d.id - a.d.id);

  $('#m-note').textContent = `${ranked.length} eligible donor(s) can give to ${g}; ${pool.length - ok.length} excluded (90-day cooldown).`;
  $('#m-table').innerHTML = table(['Rank','Donor','Group','City','Phone','Score','Why','Emergency Appeal'], ranked.map((r,i) => {
    const pFmt = formatPhone(r.d.phone);
    return [
      i+1, esc(r.d.name), `<b>${r.d.group}</b>`, esc(r.d.city),
      pFmt ? `<button type="button" class="copy-phone" data-copy-phone="${esc(pFmt)}" title="Click to copy phone">${esc(pFmt)}</button>` : '-',
      `<span class="score" style="width:${r.s*0.7}px"></span>${r.s}`, r.why,
      `<button type="button" class="pill" data-png-donor="${r.d.id}" data-png-group="${esc(g)}" data-png-hosp="${esc(hosp)}" style="margin-right:4px">PNG Card</button>` +
      `<button type="button" class="btn wa" data-wa-donor="${r.d.id}" data-wa-group="${esc(g)}" data-wa-hosp="${esc(hosp)}">WhatsApp + PNG</button>`
    ];
  }));

  const relevantUnits = myUnits();
  if ($('#low-alerts')) {
    const low = GROUPS.map(x => [x, relevantUnits.filter(u => u.group === x && live(u)).length]).filter(x => x[1] < 2);
    $('#low-alerts').innerHTML = low.length ? low.map(([x,n]) => `<span class="badge ${n?'warn':'bad'} alert">${x}: ${n} unit${n===1?'':'s'}</span>`).join('') : '<p class="hint">All groups have at least 2 cleared units.</p>';
  }
  if ($('#exp-alerts')) {
    const exp = relevantUnits.filter(u => live(u) && daysLeft(u) <= 7).sort((a,b) => a.expiry.localeCompare(b.expiry));
    $('#exp-alerts').innerHTML = table(['Unit','Group','Bank','Expires','Left'], exp.map(u => ['U-'+pad(u.id), `<b>${u.group}</b>`, esc(bankName(u.bankId)), u.expiry, daysLeft(u)+'d']));
  }
}

/* ---------- charts & reports (Admin) ---------- */
function renderCharts() {
  if (MODE !== 'admin' || typeof Chart === 'undefined' || !$('#chart-stock')) return;
  const relevantUnits = myUnits();
  const stockCounts = GROUPS.map(g => relevantUnits.filter(u => u.group === g && live(u)).length);
  if (chartStock) chartStock.destroy();
  chartStock = new Chart($('#chart-stock'), {
    type: 'bar',
    data: {
      labels: GROUPS,
      datasets: [{ label: 'Cleared Available Units', data: stockCounts, backgroundColor: '#0f766e', borderRadius: 6 }]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
  });

  const stLabels = ['Available', 'Reserved', 'Pending', 'Expiring Soon', 'Used', 'Expired', 'Rejected'];
  const stCounts = stLabels.map(l => relevantUnits.filter(u => status(u) === l).length);
  if (chartStatus) chartStatus.destroy();
  chartStatus = new Chart($('#chart-status'), {
    type: 'doughnut',
    data: {
      labels: stLabels,
      datasets: [{
        data: stCounts,
        backgroundColor: ['#15803d', '#0284c7', '#d97706', '#f59e0b', '#64748b', '#b91c1c', '#7f1d1d']
      }]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

const vol = u => (S.donations.find(d => d.id === u.donationId) || {volume:450}).volume;
const REPORTS = {
  stock: {
    title: 'Blood Group Stock Summary',
    run: () => ({
      head: ['Blood Group','Total Units','Cleared Ready','Reserved (24h)','Pending Lab','Expiring Soon','Expired/Rejected','Used'],
      rows: GROUPS.map(g => {
        const u = myUnits().filter(x => x.group === g), c = s => u.filter(x => status(x) === s).length;
        return [g, u.length, c('Available'), c('Reserved'), c('Pending'), c('Expiring Soon'), c('Expired') + c('Rejected'), c('Used')];
      }).filter(r => r[1] > 0)
    })
  },
  monthly: {
    title: 'Monthly Donations Report',
    run: () => {
      const m = {};
      myDonations().forEach(d => {
        const k = d.date.slice(0,7);
        m[k] = m[k] || {n:0, ml:0, ds:new Set()};
        m[k].n++; m[k].ml += d.volume; m[k].ds.add(d.donorId);
      });
      return {
        head: ['Month','Donations','Total ml','Distinct Donors'],
        rows: Object.keys(m).sort().reverse().map(k => [k, m[k].n, m[k].ml, m[k].ds.size])
      };
    }
  },
  waste: {
    title: 'Expiry & Lab Wastage Analysis',
    run: () => {
      const rows = [];
      GROUPS.forEach(g => {
        const u = myUnits().filter(x => x.group === g);
        const bad = u.filter(x => status(x) === 'Expired' || status(x) === 'Rejected');
        if (bad.length) rows.push([g, u.length, bad.length, bad.reduce((a,x) => a + vol(x), 0), (100*bad.length/u.length).toFixed(1)]);
      });
      rows.sort((a,b) => b[3] - a[3]);
      return { head: ['Blood Group','Units Collected','Wasted/Rejected','Wasted ml','Wastage %'], rows };
    }
  },
  top: {
    title: 'Top Active Donors',
    run: () => ({
      head: ['Donor','Blood Group','City','Donations','Total ml','Last Donation'],
      rows: S.donors.map(d => {
        const ds = myDonations().filter(x => x.donorId === d.id);
        return { d, n: ds.length, ml: ds.reduce((a,x) => a + x.volume, 0), last: ds.reduce((a,x) => x.date > a ? x.date : a, '') };
      })
      .filter(r => r.n >= 1)
      .sort((a,b) => b.n - a.n || b.ml - a.ml || b.d.id - a.d.id)
      .slice(0,5)
      .map(r => [r.d.name, r.d.group, r.d.city, r.n, r.ml, r.last])
    })
  }
};

let lastReport;
function renderReport() {
  if (!$('#rp-select')) return;
  const R = REPORTS[$('#rp-select').value];
  lastReport = { name: $('#rp-select').value, ...R.run() };
  $('#rp-title').textContent = R.title;
  $('#rp-table').innerHTML = table(lastReport.head, lastReport.rows.map(r => r.map(c => esc(c))));
}

function renderAudit() {
  if (!$('#audit-table')) return;
  $('#audit-table').innerHTML = table(['Time','Staff / Hospital','Action','Details'],
    S.logs.map(l => [l.time, `<b>${esc(l.actor)}</b>`, `<span class="badge mute">${esc(l.action)}</span>`, esc(l.details)]));
}

function exportCsv() {
  const lines = [lastReport.head, ...lastReport.rows].map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], {type:'text/csv'}));
  a.download = `report_${lastReport.name}_${today()}.csv`; a.click(); URL.revokeObjectURL(a.href);
}

/* ---------- printable slips with sharp, scannable QR verification ---------- */
function ensurePrintSlipContainer() {
  if ($('#print-slip')) return;
  const div = document.createElement('div');
  div.id = 'print-slip';
  document.body.appendChild(div);
}

function triggerPrintWithQr(qrText) {
  const holder = $('#slip-qr-code');
  if (!holder) {
    window.print();
    return;
  }
  holder.innerHTML = '';

  if (typeof QRCode !== 'undefined') {
    const temp = document.createElement('div');
    new QRCode(temp, {
      text: qrText,
      width: 116,
      height: 116,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.L
    });

    setTimeout(() => {
      const canvas = temp.querySelector('canvas');
      if (canvas) {
        const img = document.createElement('img');
        img.src = canvas.toDataURL('image/png');
        img.alt = 'Slip QR Code';
        img.style.cssText = 'width:116px;height:116px;display:block;image-rendering:pixelated;';
        holder.appendChild(img);
      } else {
        const fallbackImg = temp.querySelector('img');
        if (fallbackImg) {
          fallbackImg.style.cssText = 'width:116px;height:116px;display:block;';
          holder.appendChild(fallbackImg);
        }
      }
      setTimeout(() => window.print(), 140);
    }, 160);
  } else {
    holder.textContent = qrText;
    window.print();
  }
}

function printAppealSlip(unitId) {
  ensurePrintSlipContainer();
  const u = S.units.find(x => x.id === unitId);
  if (!u) return;
  const b = bankObj(u.bankId);
  $('#print-slip').innerHTML = `
    <div class="slip-box">
      <h2>${esc(b.name || 'BLOOD BANK')} — WALK-IN DONATION APPEAL SLIP</h2>
      <div class="slip-grid">
        <div><b>Appeal / Unit #:</b> U-${pad(u.id)}</div>
        <div><b>Status:</b> ${esc(status(u))}</div>
        <div><b>Donor Name:</b> ${esc(u.appealName || 'Walk-in Donor')}</div>
        <div><b>CNIC:</b> ${esc(formatCnic(u.appealCnic || ''))}</div>
        <div><b>Phone:</b> ${esc(formatPhone(u.appealPhone || ''))}</div>
        <div><b>Claimed Blood Group:</b> <span style="font-size:1.25rem">${esc(u.group)}</span></div>
        <div><b>Hospital &amp; City:</b> ${esc(b.name)} (${esc(b.city)})</div>
        <div><b>3-Day Lab Deadline:</b> ${esc(u.appealExpires || 'Within 3 Days')}</div>
      </div>
      <div class="slip-qr-row">
        <div>
          <p style="margin:0 0 8px;font-size:.9rem"><b>Instructions:</b> Visit the hospital lab within <b>3 days</b> for blood grouping &amp; screening. If lab test shows a different blood group, lab staff will update it before clearing into stock.</p>
          <p style="margin:0">Lab Verification Stamp: ______________________</p>
        </div>
        <div class="slip-qr-box">
          <div id="slip-qr-code"></div>
          <div style="font-size:.78rem"><b>QR Appeal</b><br>U-${pad(u.id)}<br>${esc(u.group)} · 3d Lab</div>
        </div>
      </div>
    </div>`;

  const qrText = `DONATION APPEAL: U-${pad(u.id)} | DONOR: ${u.appealName || 'Donor'} | CLAIMED GROUP: ${u.group} | HOSP: ${b.name} | DEADLINE: ${u.appealExpires || '3d'}`;
  triggerPrintWithQr(qrText);
}

function printOrderSlip(orderId) {
  ensurePrintSlipContainer();
  const o = S.orders.find(x => x.id === orderId);
  if (!o) return;
  const b = bankObj(o.bankId);
  const heldUnits = S.units.filter(u => u.orderId === o.id);
  const unitCodes = heldUnits.map(u => 'U-' + pad(u.id)).join(',') || 'None';
  $('#print-slip').innerHTML = `
    <div class="slip-box">
      <h2>${esc(b.name || 'BLOOD BANK')} — 24-HOUR BLOOD RESERVATION / HOLD SLIP</h2>
      <div class="slip-grid">
        <div><b>Order / Hold #:</b> ORD-${pad(o.id)}</div>
        <div><b>Status:</b> ${esc(o.status)}</div>
        <div><b>Patient Name:</b> ${esc(o.patient)}</div>
        <div><b>Contact Phone:</b> ${esc(formatPhone(o.phone) || o.phone)}</div>
        <div><b>Blood Group:</b> <span style="font-size:1.25rem">${esc(o.group)}</span></div>
        <div><b>Units Held:</b> ${esc(o.units)}</div>
        <div><b>Hospital &amp; City:</b> ${esc(b.name)} (${esc(b.city)})</div>
        <div><b>Created / 24h Expiry:</b> ${esc(o.created)} &rarr; ${esc(o.expires)}</div>
      </div>
      <h3>Associated Blood Units</h3>
      ${table(['Unit ID','Group','Collected','Expiry','Current Status'], heldUnits.map(u => [
        'U-'+pad(u.id), u.group, u.collected, u.expiry, status(u)
      ]))}
      <div class="slip-qr-row">
        <div>
          <p style="margin:0 0 8px;font-size:.9rem"><b>Note:</b> Units are reserved for 24 hours. If marked <b>Used</b> by hospital staff, they remain issued; otherwise un-used holds automatically return to stock after 24 hours.</p>
          <p style="margin:0">Authorized / Desk Record: <b>${esc(currentAdmin?.full_name || 'Blood Bank Desk')}</b> &nbsp;&nbsp;|&nbsp;&nbsp; Signature: ______________________</p>
        </div>
        <div class="slip-qr-box">
          <div id="slip-qr-code"></div>
          <div style="font-size:.78rem"><b>QR Verify</b><br>ORD-${pad(o.id)}<br>${esc(o.group)} · ${esc(o.status)}</div>
        </div>
      </div>
    </div>`;

  const qrText = `HOLD SLIP: ORD-${pad(o.id)} | PATIENT: ${o.patient} | GROUP: ${o.group} (${o.units}) | UNITS: ${unitCodes} | HOSP: ${b.name} | STATUS: ${o.status} | EXP: ${o.expires}`;
  triggerPrintWithQr(qrText);
}

function printIssueSlip(reqId) {
  ensurePrintSlipContainer();
  const r = S.requests.find(x => x.id === reqId);
  if (!r) return;
  const units = S.allocations.filter(a => a.reqId === reqId).map(a => S.units.find(u => u.id === a.unitId)).filter(Boolean);
  const unitCodes = units.map(u => 'U-' + pad(u.id)).join(',') || 'None';
  $('#print-slip').innerHTML = `
    <div class="slip-box">
      <h2>${esc(currentAdmin?.bank_name || 'BLOOD BANK')} — EMERGENCY ISSUE VOUCHER</h2>
      <div class="slip-grid">
        <div><b>Voucher / Request #:</b> REQ-${pad(r.id)}</div>
        <div><b>Issue Date:</b> ${esc(r.date)}</div>
        <div><b>Patient Name:</b> ${esc(r.patient)}</div>
        <div><b>Receiving Ward/Hospital:</b> ${esc(r.hospital)}</div>
        <div><b>Requested Group:</b> ${esc(r.group)}</div>
        <div><b>Urgency / Status:</b> ${esc(r.urgency)} (${esc(r.status)})</div>
      </div>
      <h3>Allocated Blood Units (FIFO Verified &amp; Lab Cleared)</h3>
      ${table(['Unit ID','Group','Blood Bank','Collected','Expiry'], units.map(u => ['U-'+pad(u.id), u.group, esc(bankName(u.bankId)), u.collected, u.expiry]))}
      <div class="slip-qr-row">
        <p style="margin:0">Issued By: <b>${esc(currentAdmin?.full_name || 'Blood Bank Staff')}</b> (${esc(currentAdmin?.city || '')}) &nbsp;&nbsp;|&nbsp;&nbsp; Signature: ______________________</p>
        <div class="slip-qr-box">
          <div id="slip-qr-code"></div>
          <div style="font-size:.78rem"><b>QR Verify</b><br>REQ-${pad(r.id)}<br>${esc(r.group)} · ${esc(r.status)}</div>
        </div>
      </div>
    </div>`;

  const qrText = `ISSUE VOUCHER: REQ-${pad(r.id)} | PATIENT: ${r.patient} | GROUP: ${r.group} | ISSUED: ${r.issued}/${r.units} | UNITS: ${unitCodes} | WARD: ${r.hospital} | STATUS: ${r.status}`;
  triggerPrintWithQr(qrText);
}

function printDonorCard(donorId) {
  ensurePrintSlipContainer();
  const d = donorOf(donorId);
  if (!d) return;
  const count = S.donations.filter(x => x.donorId === donorId).length;
  $('#print-slip').innerHTML = `
    <div class="slip-box" style="max-width:560px">
      <h2>REGISTERED BLOOD DONOR CARD</h2>
      <div class="slip-grid">
        <div><b>Donor ID:</b> DNR-${pad(d.id)}</div>
        <div><b>Blood Group:</b> <span style="font-size:1.3rem">${esc(d.group)}</span></div>
        <div><b>Full Name:</b> ${esc(d.name)}</div>
        <div><b>CNIC:</b> ${esc(formatCnic(d.cnic))}</div>
        <div><b>Phone:</b> ${esc(formatPhone(d.phone))}</div>
        <div><b>City:</b> ${esc(d.city)}</div>
        <div><b>Total Donations:</b> ${count}</div>
        <div><b>Last Donation:</b> ${d.lastDonation || 'N/A'}</div>
      </div>
      <div class="slip-qr-row">
        <p style="margin:0;font-size:.88rem">Issued by: <b>${esc(currentAdmin?.bank_name || 'Blood Bank Network')}</b>. Minimum 90 days interval required between whole blood donations.</p>
        <div class="slip-qr-box">
          <div id="slip-qr-code"></div>
          <div style="font-size:.78rem"><b>QR Donor Pass</b><br>DNR-${pad(d.id)}<br>${esc(d.group)}</div>
        </div>
      </div>
    </div>`;

  const qrText = `DONOR PASS: DNR-${pad(d.id)} | NAME: ${d.name} | GROUP: ${d.group} | CITY: ${d.city} | LAST: ${d.lastDonation || 'None'} | COOLDOWN: ${cooldown(d)}d`;
  triggerPrintWithQr(qrText);
}

function render() {
  renderKpis();
  renderDropdowns();
  renderDonors();
  renderStock();
  renderOrders();
  renderEmergency();
  renderMatch();
  renderReport();
  renderCharts();
  renderAudit();
  renderAdminDashboardWidgets();
}

/* ---------- public donation appeal submit & lab blood group change/clearance ---------- */
async function onPublicDonationAppeal(e) {
  e.preventDefault();
  const bankId = +$('#pd-bank').value;
  const name = $('#pd-name').value.trim();
  const cnicDigits = $('#pd-cnic').value.replace(/\D/g, '');
  const group = $('#pd-group').value;
  const phone = $('#pd-phone').value.trim();
  const city = $('#pd-city').value.trim();

  const existing = S.donors.find(d => d.cnic === cnicDigits);
  const cd = existing ? cooldown(existing) : 0;

  const ok = [
    chk('pd-bank', !bankId, 'Select a hospital.'),
    chk('pd-name', name.length < 3 || !/^[A-Za-z .'-]+$/.test(name), 'Enter valid full name (min 3 letters).'),
    chk('pd-cnic', cnicDigits.length !== 13, 'CNIC must be 13 digits (XXXXX-XXXXXXX-X).'),
    chk('pd-group', !group, 'Select your blood group.'),
    chk('pd-phone', !isValidPhone(phone), 'Phone must be in 03XX-XXXXXXX format.'),
    chk('pd-city', !city, 'City is required.')
  ].every(Boolean);
  if (!ok) return;

  if (cd > 0) {
    $('#pd-result').innerHTML = `<div class="msg bad">You are currently in 90-day donation cooldown (<b>${cd} day(s) remaining</b>). Please apply after cooldown ends.</div>`;
    toast(`Donor in cooldown (${cd}d left).`, 'err');
    return;
  }

  try {
    const colDate = today();
    const expDateObj = new Date(Date.now() + 35 * 864e5);
    const expDate = expDateObj.toISOString().slice(0, 10);

    const ins = await sql`
      INSERT INTO blood_units (
        donor_id, bank_id, blood_group, collection_date, expiry_date,
        screening_status, status, is_public_appeal,
        appeal_donor_name, appeal_cnic, appeal_phone, appeal_city, appeal_expires_at
      )
      VALUES (
        ${existing ? existing.id : null}, ${bankId}, ${group}, ${colDate}, ${expDate},
        'Pending', 'Available', TRUE,
        ${name}, ${cnicDigits}, ${phone}, ${city}, NOW() + INTERVAL '3 days'
      )
      RETURNING unit_id AS id, TO_CHAR(appeal_expires_at, 'YYYY-MM-DD HH24:MI') AS deadline
    `;
    const row = ins[0];

    await logAudit(
      'PUBLIC_DONATION_APPEAL',
      `Walk-in appeal U-${pad(row.id)} by ${name} (Claimed: ${group}) at ${bankName(bankId)} — valid till ${row.deadline}`,
      'public portal'
    );

    $('#pd-result').innerHTML = `<div class="msg ok"><b>Appeal Submitted (U-${pad(row.id)})!</b> Sent to <b>${esc(bankName(bankId))}</b> Lab Pending Queue. Please visit within <b>3 days</b> (before <b>${esc(row.deadline)}</b>) for lab test &amp; blood group confirmation. <button type="button" class="pill" data-slip-appeal="${row.id}" style="margin-left:8px">Print Appeal Slip</button></div>`;
    e.target.reset();
    toast(`Donation appeal U-${pad(row.id)} sent to Lab Pending!`, 'ok');
    await loadState();
  } catch (ex) {
    $('#pd-result').innerHTML = `<div class="msg bad">Submission failed: ${esc(ex.message)}</div>`;
    toast('Appeal Error: ' + ex.message, 'err');
  }
}

async function updateUnitBloodGroup(unitId, newGroup) {
  if (!GROUPS.includes(newGroup)) return;
  try {
    await sql`UPDATE blood_units SET blood_group = ${newGroup} WHERE unit_id = ${unitId}`;
    await logAudit('LAB_UPDATE_GROUP', `Lab updated Unit U-${pad(unitId)} blood group to ${newGroup}`);
    toast(`Unit U-${pad(unitId)} blood group updated to ${newGroup}.`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Group Update Error: ' + ex.message, 'err');
  }
}

/* ---------- batch lab clearance, discard expired, donor history & group broadcast ---------- */
async function clearAllPending() {
  const pendingUnits = myUnits().filter(u => !u.used && u.unitStatus !== 'Used' && u.screening === 'Pending');
  if (!pendingUnits.length) return;
  if (!confirm(`Clear lab screening for all ${pendingUnits.length} pending unit(s)?`)) return;
  try {
    for (const u of pendingUnits) {
      await updateScreening(u.id, 'Cleared', true);
    }
    await logAudit('BATCH_CLEAR_LAB', `Cleared ${pendingUnits.length} pending blood unit(s) in batch`);
    toast(`Cleared ${pendingUnits.length} pending unit(s).`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Batch Error: ' + ex.message, 'err');
  }
}

async function discardAllExpired() {
  const expiredIds = myUnits()
    .filter(u => !u.used && u.unitStatus !== 'Used' && status(u) === 'Expired')
    .map(u => u.id);
  if (!expiredIds.length) return;
  if (!confirm(`Permanently discard all ${expiredIds.length} expired unit(s) from inventory?`)) return;
  try {
    await sql`DELETE FROM blood_units WHERE unit_id = ANY(${expiredIds})`;
    await logAudit('BATCH_DISCARD_EXPIRED', `Discarded ${expiredIds.length} expired blood unit(s)`);
    toast(`Discarded ${expiredIds.length} expired unit(s).`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Discard Error: ' + ex.message, 'err');
  }
}

function openDonorHistory(donorId) {
  const d = donorOf(donorId);
  if (!d || !$('#history-modal')) return;
  const dons = S.donations.filter(x => x.donorId === donorId);
  $('#history-modal-title').textContent = `${d.name} (${d.group}) — Donation History`;
  $('#history-modal-sub').textContent = `City: ${d.city} · Phone: ${formatPhone(d.phone) || '-'} · Total Donations: ${dons.length}`;

  const rows = dons.map(dn => {
    const unit = S.units.find(u => u.donationId === dn.id);
    const st = unit ? status(unit) : 'Recorded';
    return [
      esc(dn.date),
      esc(bankName(dn.bankId)),
      `${dn.volume} ml`,
      unit ? 'U-' + pad(unit.id) : '-',
      `<span class="badge ${BADGE[st] || 'mute'}">${esc(st)}</span>`
    ];
  });
  $('#history-modal-body').innerHTML = table(['Date', 'Hospital / Bank', 'Volume', 'Unit ID', 'Unit Status'], rows);
  $('#history-modal').classList.add('open');
}

function closeHistoryModal() {
  $('#history-modal')?.classList.remove('open');
}

function copyGroupBroadcast() {
  const grp = $('#m-group')?.value || 'O+';
  const city = $('#m-city')?.value || 'Any City';
  const hosp = ($('#m-hosp')?.value || '').trim() || (currentAdmin ? currentAdmin.bank_name : 'Emergency Blood Bank');
  const bankMatch = S.banks.find(b => b.city.toLowerCase() === city.toLowerCase()) || (currentAdmin ? bankObj(myBankId()) : null);
  const helpline = bankMatch?.phone ? formatPhone(bankMatch.phone) : '';

  const text = [
    `🚨 *URGENT BLOOD APPEAL (${grp})* 🚨`,
    `🏥 *Hospital:* ${hosp}`,
    `📍 *City:* ${city}`,
    helpline ? `📞 *Helpline:* ${helpline}` : '',
    `Eligible donors for *${grp}* (and compatible groups) are requested to respond urgently.`
  ].filter(Boolean).join('\n');

  navigator.clipboard?.writeText(text).then(
    () => toast(`Copied ${grp} WhatsApp group broadcast message!`, 'ok'),
    () => toast('Could not copy automatically.')
  );
}

/* ---------- public 24-hour reservation & admin order actions ---------- */
async function onPublicOrder(e) {
  e.preventDefault();
  const bankId = +$('#ord-bank').value;
  const group = $('#ord-group').value;
  const patient = $('#ord-patient').value.trim();
  const phone = $('#ord-phone').value.trim();
  const unitsReq = +$('#ord-units').value;

  const ok = [
    chk('ord-bank', !bankId, 'Select a hospital.'),
    chk('ord-group', !group, 'Select a blood group.'),
    chk('ord-patient', patient.length < 3, 'Enter patient name (min 3 letters).'),
    chk('ord-phone', !isValidPhone(phone), 'Phone must be in 03XX-XXXXXXX format.'),
    chk('ord-units', !(Number.isInteger(unitsReq) && unitsReq >= 1 && unitsReq <= 10), 'Enter 1 to 10 units.')
  ].every(Boolean);
  if (!ok) return;

  try {
    const candidates = await sql`
      SELECT unit_id
      FROM blood_units
      WHERE status = 'Available'
        AND screening_status = 'Cleared'
        AND bank_id = ${bankId}
        AND blood_group = ${group}
        AND expiry_date >= CURRENT_DATE
      ORDER BY collection_date ASC, unit_id ASC
      LIMIT ${unitsReq}
    `;

    if (!candidates.length) {
      const heldCount = S.units.filter(u => u.bankId === bankId && u.group === group && isReserved(u)).length;
      const extraHold = heldCount > 0 ? ` (${heldCount} unit(s) are currently on 24h hold by another patient.)` : '';
      $('#ord-result').innerHTML = `<div class="msg bad">No ready <b>${esc(group)}</b> units available at <b>${esc(bankName(bankId))}</b> right now.${esc(extraHold)}</div>`;
      toast(`No ready ${group} stock available at selected hospital.`, 'err');
      return;
    }

    const pickedIds = candidates.map(c => c.unit_id);
    const ordRows = await sql`
      INSERT INTO blood_orders (bank_id, patient_name, phone, blood_group, units_reserved, status, expires_at)
      VALUES (${bankId}, ${patient}, ${phone}, ${group}, ${pickedIds.length}, 'Active', NOW() + INTERVAL '24 hours')
      RETURNING order_id AS id, TO_CHAR(expires_at, 'YYYY-MM-DD HH24:MI') AS expires
    `;
    const order = ordRows[0];

    await sql`
      UPDATE blood_units
      SET status = 'Reserved',
          reserved_until = NOW() + INTERVAL '24 hours',
          reserved_order_id = ${order.id}
      WHERE unit_id = ANY(${pickedIds})
    `;

    await logAudit(
      'RESERVE_24H',
      `Public hold ORD-${pad(order.id)} for ${patient} (${group} x${pickedIds.length}) at ${bankName(bankId)} until ${order.expires}`,
      'public portal'
    );

    const shortNote = pickedIds.length < unitsReq
      ? ` (Only ${pickedIds.length} of ${unitsReq} requested units were available.)`
      : '';
    $('#ord-result').innerHTML = `<div class="msg ok"><b>Reserved (ORD-${pad(order.id)}).</b> Held <b>${pickedIds.length}</b> unit(s) of <b>${esc(group)}</b> for 24 hours until <b>${esc(order.expires)}</b>${esc(shortNote)}. <button type="button" class="pill" data-slip-order="${order.id}" style="margin-left:8px">Print Slip</button></div>`;
    e.target.reset();
    $('#ord-units').value = 1;
    toast(`Reserved ${pickedIds.length} ${group} unit(s) for 24h (ORD-${pad(order.id)}).`, 'ok');
    await loadState();
  } catch (ex) {
    $('#ord-result').innerHTML = `<div class="msg bad">Reservation failed: ${esc(ex.message)}</div>`;
    toast('Order Error: ' + ex.message, 'err');
  }
}

async function markOrderUsed(orderId) {
  if (!confirm(`Confirm blood for ORD-${pad(orderId)} was USED? Reserved units will be marked Used permanently.`)) return;
  try {
    await sql`UPDATE blood_units SET status = 'Used', reserved_until = NULL WHERE reserved_order_id = ${orderId} AND status = 'Reserved'`;
    await sql`UPDATE blood_orders SET status = 'Used' WHERE order_id = ${orderId}`;
    await logAudit('ORDER_USED', `Marked 24h reservation ORD-${pad(orderId)} as Used`);
    toast(`ORD-${pad(orderId)} marked as Used.`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Error: ' + ex.message, 'err');
  }
}

async function releaseOrderStock(orderId) {
  if (!confirm(`Release reserved units for ORD-${pad(orderId)} back to Available stock?`)) return;
  try {
    await sql`UPDATE blood_units SET status = 'Available', reserved_until = NULL, reserved_order_id = NULL WHERE reserved_order_id = ${orderId} AND status = 'Reserved'`;
    await sql`UPDATE blood_orders SET status = 'Released' WHERE order_id = ${orderId}`;
    await logAudit('RELEASE_HOLD', `Released 24h reservation ORD-${pad(orderId)} back to Available stock`);
    toast(`ORD-${pad(orderId)} released back to stock.`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Error: ' + ex.message, 'err');
  }
}

/* ---------- admin actions & edit donor ---------- */
function validateCnic(inputId = 'r-cnic', errId = 'r-cnic', ignoreDonorId = null) {
  const digits = $('#' + inputId).value.replace(/\D/g, '');
  const m = !digits ? 'CNIC is required.'
          : digits.length !== 13 ? 'CNIC must be 13 digits (XXXXX-XXXXXXX-X).'
          : S.donors.some(d => d.cnic === digits && d.id !== ignoreDonorId) ? 'This CNIC is already registered.' : '';
  err(errId, m);
  return !m;
}

function openEditDonor(donorId) {
  const d = donorOf(donorId);
  if (!d) return;
  $('#ed-id').value = d.id;
  $('#ed-name').value = d.name;
  $('#ed-cnic').value = formatCnic(d.cnic);
  $('#ed-group').value = d.group;
  $('#ed-phone').value = formatPhone(d.phone);
  $('#ed-city').value = d.city;
  $('#ed-last').value = d.lastDonation || '';
  ['ed-name','ed-cnic','ed-group','ed-phone','ed-city','ed-last'].forEach(k => err(k, ''));
  $('#edit-modal').classList.add('open');
}

function closeEditModal() {
  $('#edit-modal')?.classList.remove('open');
}

async function onEditDonor(e) {
  e.preventDefault();
  const id = +$('#ed-id').value;
  const name = $('#ed-name').value.trim();
  const cnicDigits = $('#ed-cnic').value.replace(/\D/g, '');
  const group = $('#ed-group').value;
  const phone = $('#ed-phone').value.trim();
  const city = $('#ed-city').value.trim();
  const last = $('#ed-last').value || null;

  const ok = [
    validateCnic('ed-cnic', 'ed-cnic', id),
    chk('ed-name', name.length < 3 || !/^[A-Za-z .'-]+$/.test(name), 'Enter a valid full name (min 3 letters).'),
    chk('ed-group', !group, 'Select a blood group.'),
    chk('ed-phone', !isValidPhone(phone), 'Phone must be in 03XX-XXXXXXX format (11 digits).'),
    chk('ed-city', !city, 'City is required.'),
    chk('ed-last', last && last > today(), 'Last donation date cannot be in the future.')
  ].every(Boolean);
  if (!ok) return;

  try {
    await sql`
      UPDATE donors
      SET full_name = ${name},
          cnic = ${cnicDigits},
          blood_group = ${group},
          phone = ${phone},
          city = ${city},
          last_donation_date = ${last}
      WHERE donor_id = ${id}
    `;
    await sql`UPDATE blood_units SET blood_group = ${group} WHERE donor_id = ${id}`;
    await logAudit('EDIT_DONOR', `Updated donor ID ${id}: ${name} (${group}, ${phone}, ${city})`);
    closeEditModal();
    toast(`Donor "${name}" updated.`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Update Error: ' + ex.message, 'err');
  }
}

async function onRegister(e) {
  e.preventDefault();
  const name = $('#r-name').value.trim();
  const cnicDigits = $('#r-cnic').value.replace(/\D/g, '');
  const group = $('#r-group').value;
  const phone = $('#r-phone').value.trim();
  const city = $('#r-city').value.trim();
  const last = $('#r-last').value || null;

  const ok = [validateCnic(),
    chk('r-name', name.length < 3 || !/^[A-Za-z .'-]+$/.test(name), 'Enter a valid full name (min 3 letters).'),
    chk('r-group', !group, 'Select a blood group.'),
    chk('r-phone', !isValidPhone(phone), 'Phone must be in 03XX-XXXXXXX format (11 digits).'),
    chk('r-city', !city, 'City is required.'),
    chk('r-last', last && last > today(), 'Last donation date cannot be in the future.')].every(Boolean);
  if (!ok) return;

  try {
    await sql`INSERT INTO donors (full_name, cnic, blood_group, phone, city, last_donation_date)
              VALUES (${name}, ${cnicDigits}, ${group}, ${phone}, ${city}, ${last})`;
    await logAudit('REGISTER_DONOR', `Registered donor ${name} (${group}, CNIC: ${formatCnic(cnicDigits)})`);
    e.target.reset();
    if (currentAdmin) $('#r-city').value = currentAdmin.city;
    toast(`Donor ${name} registered.`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Error: ' + ex.message, 'err');
  }
}

async function recordDonationEntry(did, bid, v, date) {
  const d = donorOf(did);
  if (!d) throw new Error('Donor not found.');
  const donRows = await sql`
    INSERT INTO donations (donor_id, bank_id, donation_date, volume_ml)
    VALUES (${did}, ${bid}, ${date}, ${v})
    RETURNING donation_id AS id
  `;
  const unitRows = await sql`SELECT unit_id AS id FROM blood_units WHERE donation_id = ${donRows[0].id}`;
  await logAudit('RECORD_DONATION', `Donor ${d.name} donated ${v}ml on ${date} -> Unit U-${pad(unitRows[0].id)} (Pending Lab)`);
  return unitRows[0].id;
}

async function donateTodayForDonor(did, name) {
  const d = donorOf(did);
  if (!d) return;
  const cd = cooldown(d);
  if (cd > 0) {
    toast(`${name} is still in 90-day cooldown (${cd} day(s) left).`, 'err');
    return;
  }
  const dToday = today();
  if (!confirm(`Record 450ml donation for "${name}" (${d.group}) on TODAY (${dToday})?`)) return;
  try {
    const unitId = await recordDonationEntry(did, myBankId(), 450, dToday);
    toast(`Today's donation recorded for ${name}! Unit U-${pad(unitId)} added (Pending Lab).`, 'ok');
    await loadState();
  } catch (ex) {
    toast('Blocked: ' + ex.message, 'err');
  }
}

async function onDonation(e) {
  e.preventDefault();
  const did = +$('#n-donor').value, bid = myBankId(), v = +$('#n-vol').value, date = $('#n-date').value;
  const d = donorOf(did);
  const ok = [chk('n-donor', !d, 'Select a donor.'),
    chk('n-vol', !(v >= 200 && v <= 600), 'Volume must be 200-600 ml.'),
    chk('n-date', !date || date > today(), !date ? 'Date required.' : 'Cannot be in the future.')].every(Boolean);
  if (!ok) return;

  err('n-donor', '');
  try {
    const unitId = await recordDonationEntry(did, bid, v, date);
    toast(`Unit U-${pad(unitId)} created on ${date} (Pending Lab Screening).`, 'ok');
    await loadState();
  } catch (ex) {
    err('n-donor', ex.message);
    toast('Blocked: ' + ex.message, 'err');
  }
}

async function updateScreening(unitId, val, silent = false) {
  try {
    const unit = S.units.find(x => x.id === unitId);

    // If clearing a walk-in public donation appeal, register/update donor with verified lab blood group & activate 90d cooldown
    if (val === 'Cleared' && unit && unit.isAppeal) {
      let donorId = unit.donorId;
      const verifiedGroup = unit.group;
      const dToday = today();

      if (!donorId && unit.appealCnic) {
        const existingRows = await sql`SELECT donor_id FROM donors WHERE cnic = ${unit.appealCnic} LIMIT 1`;
        if (existingRows.length) {
          donorId = existingRows[0].donor_id;
          await sql`
            UPDATE donors
            SET blood_group = ${verifiedGroup},
                last_donation_date = ${dToday}
            WHERE donor_id = ${donorId}
          `;
        } else {
          const newDonor = await sql`
            INSERT INTO donors (full_name, cnic, blood_group, phone, city, last_donation_date)
            VALUES (
              ${unit.appealName || 'Verified Donor'},
              ${unit.appealCnic},
              ${verifiedGroup},
              ${unit.appealPhone || '0300-0000000'},
              ${unit.appealCity || (currentAdmin ? currentAdmin.city : 'Pakistan')},
              ${dToday}
            )
            RETURNING donor_id
          `;
          donorId = newDonor[0].donor_id;
        }
      } else if (donorId) {
        await sql`
          UPDATE donors
          SET blood_group = ${verifiedGroup},
              last_donation_date = ${dToday}
          WHERE donor_id = ${donorId}
        `;
      }

      await sql`
        UPDATE blood_units
        SET screening_status = 'Cleared',
            donor_id = ${donorId},
            collection_date = ${dToday},
            expiry_date = CURRENT_DATE + INTERVAL '35 days',
            appeal_expires_at = NULL
        WHERE unit_id = ${unitId}
      `;
    } else {
      await sql`UPDATE blood_units SET screening_status = ${val} WHERE unit_id = ${unitId}`;
    }

    if (!silent) {
      await logAudit('LAB_SCREENING', `Marked Unit U-${pad(unitId)} (${unit?.group || ''}) as ${val}`);
      toast(`Unit U-${pad(unitId)} marked ${val}.`, val === 'Cleared' ? 'ok' : 'err');
      await loadState();
    }
  } catch (ex) {
    if (!silent) toast(ex.message, 'err');
    else throw ex;
  }
}

async function deleteDonor(id, name) {
  if (!confirm(`Delete donor "${name}" and all their records?`)) return;
  try {
    await sql`DELETE FROM donors WHERE donor_id = ${id}`;
    await logAudit('DELETE_DONOR', `Deleted donor ${name} (ID: ${id})`);
    toast(`Donor ${name} deleted.`);
    await loadState();
  } catch (e) {
    toast(e.message, 'err');
  }
}

async function deleteUnit(id) {
  if (!confirm(`Discard blood unit U-${pad(id)} from inventory?`)) return;
  try {
    await sql`DELETE FROM blood_units WHERE unit_id = ${id}`;
    await logAudit('DISCARD_UNIT', `Discarded blood unit U-${pad(id)}`);
    toast(`Unit U-${pad(id)} discarded.`);
    await loadState();
  } catch (e) {
    toast(e.message, 'err');
  }
}

async function onRequest(e) {
  e.preventDefault();
  const patient = $('#x-patient').value.trim();
  const hospital = $('#x-hospital').value.trim();
  const group = $('#x-group').value;
  const units = +$('#x-units').value;
  const urgency = $('#x-urg').value;
  const compat = $('#x-compat').checked;
  const bid = myBankId();

  const ok = [
    chk('x-patient', patient.length < 3, 'Enter patient name.'),
    chk('x-hospital', !hospital, 'Ward/Hospital required.'),
    chk('x-group', !group, 'Select blood group.'),
    chk('x-units', !(Number.isInteger(units) && units >= 1 && units <= 20), 'Enter 1-20 units.')
  ].every(Boolean);
  if (!ok) return;

  const allowed = compat ? (COMPAT_RECEIVES[group] || [group]) : [group];

  try {
    const candidates = await sql`
      SELECT unit_id, blood_group, TO_CHAR(collection_date, 'YYYY-MM-DD') AS collected
      FROM blood_units
      WHERE status = 'Available'
        AND screening_status = 'Cleared'
        AND bank_id = ${bid}
        AND expiry_date >= CURRENT_DATE
        AND blood_group = ANY(${allowed})
      ORDER BY (CASE WHEN blood_group = ${group} THEN 0 ELSE 1 END),
               collection_date ASC,
               unit_id ASC
    `;

    const exactAvailableCount = candidates.filter(u => u.blood_group === group).length;
    const picked = candidates.slice(0, units);
    const exactPicked = picked.filter(u => u.blood_group === group);
    const compatPicked = picked.filter(u => u.blood_group !== group);

    const st = picked.length === units
      ? 'Fulfilled'
      : picked.length > 0
        ? 'Partial'
        : 'Unfulfilled';

    const reqRows = await sql`
      INSERT INTO emergency_requests (bank_id, patient_name, hospital, blood_group, units_required, urgency, status)
      VALUES (${bid}, ${patient}, ${hospital}, ${group}, ${units}, ${urgency}, ${st})
      RETURNING request_id AS id
    `;
    const reqId = reqRows[0].id;

    for (const u of picked) {
      await sql`INSERT INTO emergency_allocations (request_id, unit_id) VALUES (${reqId}, ${u.unit_id})`;
      await sql`UPDATE blood_units SET status = 'Used' WHERE unit_id = ${u.unit_id}`;
    }

    await logAudit(
      'EMERGENCY_ISSUE',
      `REQ-${pad(reqId)} (${patient}, ${group}): ${st} (${picked.length}/${units} units; exact available: ${exactAvailableCount})`
    );

    const cls = { Fulfilled: 'ok', Partial: 'warn', Unfulfilled: 'bad' }[st];
    let msgHtml = `<b>${st}.</b> `;

    if (exactAvailableCount === 0) {
      msgHtml += `<b>${esc(group)}</b> blood group is <b>not available</b> at your hospital right now. `;
    } else if (exactPicked.length < Math.min(units, exactAvailableCount)) {
      msgHtml += `Only <b>${exactPicked.length}</b> unit(s) of <b>${esc(group)}</b> were issued; additional <b>${esc(group)}</b> units are <b>not available</b> right now. `;
    }

    if (picked.length > 0) {
      const unitLabels = picked.map(u => `U-${pad(u.unit_id)} (${u.blood_group})`).join(', ');
      if (exactAvailableCount === 0 && compatPicked.length > 0) {
        msgHtml += `Compatible units allocated instead (${picked.length}/${units}): ${unitLabels}.`;
      } else {
        msgHtml += `Issued ${picked.length} of ${units} cleared unit(s) FIFO: ${unitLabels}.`;
      }
    } else {
      msgHtml += `No cleared, non-expired <b>${esc(group)}</b>${compat ? ' or compatible' : ''} units available at your hospital right now.`;
    }

    $('#x-result').innerHTML = `<div class="msg ${cls}">${msgHtml}</div>`;
    e.target.reset();
    $('#x-compat').checked = true;
    await loadState();
  } catch (ex) {
    toast('Error: ' + ex.message, 'err');
  }
}

/* ---------- clear auth forms, signup, login, forgot password & security settings ---------- */
function clearAuthFields() {
  ['s-hosp','s-city','s-phone','s-name','s-user','s-pass','l-user','l-pass','fp-user','fp-answer','fp-new-pass'].forEach(id => {
    const el = $('#' + id);
    if (el) el.value = '';
    err(id, '');
  });
  $('#e-login').textContent = '';
  if ($('#fp-step2')) $('#fp-step2').style.display = 'none';
}

function switchAuthView(view) {
  $('#signup-form').style.display = view === 'signup' ? 'block' : 'none';
  $('#login-form').style.display = view === 'login' ? 'block' : 'none';
  $('#forgot-form').style.display = view === 'forgot' ? 'block' : 'none';
  $('#show-signup-btn').classList.toggle('active', view === 'signup');
  $('#show-login-btn').classList.toggle('active', view === 'login' || view === 'forgot');
}

async function loadCurrentSecurityQuestion() {
  if (!currentAdmin || !$('#cur-sec-q-display')) return;
  try {
    const rows = await sql`SELECT security_question FROM staff_users WHERE user_id = ${currentAdmin.user_id} LIMIT 1`;
    if (rows.length) {
      $('#cur-sec-q-display').textContent = rows[0].security_question;
    }
  } catch (_) {}
}

function setAdminSession(user) {
  currentAdmin = user;
  if (user) {
    sessionStorage.setItem('bb_admin', JSON.stringify(user));
    $('#login-view').style.display = 'none';
    $('#admin-app').style.display = 'block';
    $('#refresh-btn').style.display = 'inline-block';
    $('#logout-btn').style.display = 'inline-block';
    $('#admin-welcome').textContent = `${user.bank_name} (${user.city}) — Staff: ${user.full_name}`;
    if ($('#r-city')) $('#r-city').value = user.city;
    loadCurrentSecurityQuestion();
    loadState();
  } else {
    sessionStorage.removeItem('bb_admin');
    clearAuthFields();
    $('#login-view').style.display = 'block';
    $('#admin-app').style.display = 'none';
    $('#refresh-btn').style.display = 'none';
    $('#logout-btn').style.display = 'none';
    $('#admin-welcome').textContent = 'Create a Hospital Account or Login';
  }
}

async function onSignup(e) {
  e.preventDefault();
  const hosp = $('#s-hosp').value.trim();
  const city = $('#s-city').value.trim();
  const phone = $('#s-phone').value.trim();
  const name = $('#s-name').value.trim();
  const user = $('#s-user').value.trim().toLowerCase();
  const pass = $('#s-pass').value;

  const ok = [
    chk('s-hosp', hosp.length < 3, 'Enter hospital or blood bank name.'),
    chk('s-city', !city, 'City is required.'),
    chk('s-phone', !isValidPhone(phone), 'Phone must be in 03XX-XXXXXXX format (11 digits).'),
    chk('s-name', name.length < 3, 'Enter admin full name.'),
    chk('s-user', !/^[a-z0-9_]{3,20}$/.test(user), 'Username must be 3-20 lowercase letters, numbers, or _'),
    chk('s-pass', pass.length < 4, 'Password must be at least 4 characters.')
  ].every(Boolean);
  if (!ok) return;

  try {
    let bankRows = await sql`SELECT bank_id, name, city FROM blood_banks WHERE LOWER(name) = LOWER(${hosp}) LIMIT 1`;
    if (!bankRows.length) {
      bankRows = await sql`
        INSERT INTO blood_banks (name, city, phone)
        VALUES (${hosp}, ${city}, ${phone})
        RETURNING bank_id, name, city
      `;
    }
    const bank = bankRows[0];

    const userRows = await sql`
      INSERT INTO staff_users (bank_id, username, password, full_name, role, security_question, security_answer)
      VALUES (${bank.bank_id}, ${user}, ${pass}, ${name}, 'Hospital Admin', 'What is your city name?', ${city.toLowerCase()})
      RETURNING user_id, username, full_name, role, bank_id
    `;

    const sessionUser = {
      ...userRows[0],
      bank_name: bank.name,
      city: bank.city
    };

    clearAuthFields();
    setAdminSession(sessionUser);
    await logAudit('CREATE_HOSPITAL_ACCOUNT', `Created staff account ${user} for ${bank.name} (${bank.city})`);
    toast(`Account created! Set your Security Question in "Account & Security" tab.`, 'ok');
  } catch (ex) {
    toast('Registration Error: ' + ex.message, 'err');
  }
}

async function onLogin(e) {
  e.preventDefault();
  const u = $('#l-user').value.trim().toLowerCase(), p = $('#l-pass').value;
  $('#e-login').textContent = '';
  try {
    const rows = await sql`
      SELECT s.user_id, s.username, s.full_name, s.role, s.bank_id,
             b.name AS bank_name, b.city
      FROM staff_users s
      JOIN blood_banks b ON b.bank_id = s.bank_id
      WHERE s.username = ${u} AND s.password = ${p}
      LIMIT 1
    `;
    if (!rows.length) {
      $('#e-login').textContent = 'Invalid username or password.';
      return;
    }
    clearAuthFields();
    setAdminSession(rows[0]);
    await logAudit('LOGIN', `Staff user ${rows[0].username} logged in`);
  } catch (ex) {
    $('#e-login').textContent = 'Database error: ' + ex.message;
  }
}

let foundResetUser = null;
async function onFindForgotAccount() {
  const u = $('#fp-user').value.trim().toLowerCase();
  err('fp-user', '');
  $('#fp-step2').style.display = 'none';
  foundResetUser = null;

  if (!u) {
    err('fp-user', 'Enter your username first.');
    return;
  }

  try {
    const rows = await sql`
      SELECT s.user_id, s.username, s.security_question, s.security_answer, b.name AS bank_name
      FROM staff_users s
      JOIN blood_banks b ON b.bank_id = s.bank_id
      WHERE s.username = ${u}
      LIMIT 1
    `;
    if (!rows.length) {
      err('fp-user', 'No staff account found with this username.');
      return;
    }
    foundResetUser = rows[0];
    $('#fp-question-text').textContent = foundResetUser.security_question;
    $('#fp-step2').style.display = 'block';
    $('#fp-answer').value = '';
    $('#fp-new-pass').value = '';
  } catch (ex) {
    err('fp-user', 'Database error: ' + ex.message);
  }
}

async function onResetPassword(e) {
  e.preventDefault();
  if (!foundResetUser) {
    await onFindForgotAccount();
    return;
  }
  const ans = $('#fp-answer').value.trim().toLowerCase();
  const newPass = $('#fp-new-pass').value;

  const ok = [
    chk('fp-answer', !ans || ans !== String(foundResetUser.security_answer).trim().toLowerCase(), 'Incorrect security answer.'),
    chk('fp-new-pass', newPass.length < 4, 'New password must be at least 4 characters.')
  ].every(Boolean);
  if (!ok) return;

  try {
    await sql`UPDATE staff_users SET password = ${newPass} WHERE user_id = ${foundResetUser.user_id}`;
    await logAudit('RESET_PASSWORD', `Password reset via security question for ${foundResetUser.username}`, `${foundResetUser.username} (${foundResetUser.bank_name})`);
    toast('Password reset successfully! Please login with your new password.', 'ok');
    clearAuthFields();
    foundResetUser = null;
    switchAuthView('login');
  } catch (ex) {
    toast('Reset Error: ' + ex.message, 'err');
  }
}

async function onChangePassword(e) {
  e.preventDefault();
  if (!currentAdmin) return;
  const oldPass = $('#cp-old').value;
  const newPass = $('#cp-new').value;
  const confirmPass = $('#cp-confirm').value;

  const ok = [
    chk('cp-old', !oldPass, 'Enter your current password.'),
    chk('cp-new', newPass.length < 4, 'New password must be at least 4 characters.'),
    chk('cp-confirm', newPass !== confirmPass, 'Passwords do not match.')
  ].every(Boolean);
  if (!ok) return;

  try {
    const rows = await sql`SELECT password FROM staff_users WHERE user_id = ${currentAdmin.user_id} LIMIT 1`;
    if (!rows.length || rows[0].password !== oldPass) {
      err('cp-old', 'Current password is incorrect.');
      return;
    }
    await sql`UPDATE staff_users SET password = ${newPass} WHERE user_id = ${currentAdmin.user_id}`;
    await logAudit('CHANGE_PASSWORD', `Admin ${currentAdmin.username} updated login password`);
    e.target.reset();
    toast('Password updated successfully!', 'ok');
  } catch (ex) {
    toast('Error: ' + ex.message, 'err');
  }
}

async function onUpdateSecurityQA(e) {
  e.preventDefault();
  if (!currentAdmin) return;
  const selQ = $('#adm-sec-q').value;
  const customQ = $('#adm-custom-q').value.trim();
  const isCustom = selQ === '__custom__';
  const finalQ = isCustom ? customQ : selQ;
  const newAns = $('#adm-sec-a').value.trim();
  const curPass = $('#adm-sec-pass').value;

  const ok = [
    chk('adm-custom-q', isCustom && customQ.length < 4, 'Write your custom security question.'),
    chk('adm-sec-a', newAns.length < 2, 'Enter a security answer (min 2 characters).'),
    chk('adm-sec-pass', !curPass, 'Enter your current password to confirm.')
  ].every(Boolean);
  if (!ok) return;

  try {
    const rows = await sql`SELECT password FROM staff_users WHERE user_id = ${currentAdmin.user_id} LIMIT 1`;
    if (!rows.length || rows[0].password !== curPass) {
      err('adm-sec-pass', 'Current password is incorrect.');
      return;
    }
    await sql`
      UPDATE staff_users
      SET security_question = ${finalQ},
          security_answer = ${newAns.toLowerCase()}
      WHERE user_id = ${currentAdmin.user_id}
    `;
    await logAudit('UPDATE_SECURITY_QA', `Admin ${currentAdmin.username} updated security question`);
    e.target.reset();
    $('#adm-custom-q-wrap').style.display = 'none';
    await loadCurrentSecurityQuestion();
    await loadState();
    toast('Security question & answer updated!', 'ok');
  } catch (ex) {
    toast('Error: ' + ex.message, 'err');
  }
}

function handleAppealClick(donorId, neededGroup, customHosp, openWa) {
  const d = donorOf(donorId);
  if (!d) return;
  const matchingBank = S.banks.find(b => b.city.toLowerCase() === (customHosp || d.city).toLowerCase()) ||
                       (currentAdmin ? bankObj(myBankId()) : S.banks[0]);
  generateAppealPng({
    donorName: d.name,
    donorGroup: d.group,
    neededGroup,
    city: currentAdmin ? currentAdmin.city : d.city,
    hospital: customHosp || (matchingBank ? matchingBank.name : ''),
    bankPhone: matchingBank ? matchingBank.phone : '',
    openWa,
    donorPhone: d.phone
  });
}

function init() {
  ['#r-group','#x-group','#m-group','#ed-group'].forEach(s => fill(s, GROUPS.map(g => [g,g]), s === '#r-group' ? 'Select' : ''));
  fill('#adm-sec-q', SECURITY_QUESTIONS, '');
  fill('#f-group', GROUPS.map(g => [g,g]), 'All groups');
  if ($('#m-group')) $('#m-group').value = 'O+';
  if ($('#n-date')) $('#n-date').value = today();

  $$('.tab').forEach(t => t.addEventListener('click', () => {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + t.dataset.tab));
  }));

  $('#pub-order-form')?.addEventListener('submit', onPublicOrder);
  $('#ord-phone')?.addEventListener('input', e => {
    e.target.value = formatPhone(e.target.value);
    chk('ord-phone', e.target.value && !isValidPhone(e.target.value), 'Format: 03XX-XXXXXXX');
  });

  $('#pub-donate-form')?.addEventListener('submit', onPublicDonationAppeal);
  $('#pd-cnic')?.addEventListener('input', e => {
    e.target.value = formatCnic(e.target.value);
    const digits = e.target.value.replace(/\D/g, '');
    chk('pd-cnic', digits.length > 0 && digits.length !== 13, 'Format: XXXXX-XXXXXXX-X');
  });
  $('#pd-phone')?.addEventListener('input', e => {
    e.target.value = formatPhone(e.target.value);
    chk('pd-phone', e.target.value && !isValidPhone(e.target.value), 'Format: 03XX-XXXXXXX');
  });

  $('#copy-broadcast-btn')?.addEventListener('click', copyGroupBroadcast);

  ['#f-search','#f-group','#f-elig'].forEach(s => $(s)?.addEventListener('input', renderDonors));
  ['#m-group','#m-city'].forEach(s => $(s)?.addEventListener('change', renderMatch));
  $('#m-hosp')?.addEventListener('input', renderMatch);
  $('#pub-city-filter')?.addEventListener('change', () => { renderStock(); renderOrders(); });
  $('#pub-bank-filter')?.addEventListener('change', () => { renderStock(); renderOrders(); });
  $('#refresh-btn')?.addEventListener('click', () => loadState(true));

  document.addEventListener('click', e => {
    const copyBtn = e.target.closest('[data-copy-phone]');
    if (copyBtn) copyPhone(copyBtn.dataset.copyPhone);

    const statCard = e.target.closest('[data-stat-group]');
    if (statCard) {
      const grp = statCard.dataset.statGroup;
      if ($('#f-group')) {
        $('#f-group').value = $('#f-group').value === grp ? '' : grp;
        renderDonors();
      }
      if ($('#m-group')) {
        $('#m-group').value = grp;
        renderMatch();
      }
      toast(`Filtered by blood group ${grp}`, 'ok');
    }

    const slipOrd = e.target.closest('[data-slip-order]');
    if (slipOrd) printOrderSlip(+slipOrd.dataset.slipOrder);

    const slipApp = e.target.closest('[data-slip-appeal]');
    if (slipApp) printAppealSlip(+slipApp.dataset.slipAppeal);

    const pngBtn = e.target.closest('[data-png-donor]');
    if (pngBtn) {
      handleAppealClick(+pngBtn.dataset.pngDonor, pngBtn.dataset.pngGroup, pngBtn.dataset.pngHosp, false);
    }
    const waBtn = e.target.closest('[data-wa-donor]');
    if (waBtn) {
      handleAppealClick(+waBtn.dataset.waDonor, waBtn.dataset.waGroup, waBtn.dataset.waHosp, true);
    }
  });

  if (MODE === 'admin') {
    clearAuthFields();
    setTimeout(clearAuthFields, 150);

    $('#show-signup-btn').addEventListener('click', () => switchAuthView('signup'));
    $('#show-login-btn').addEventListener('click', () => switchAuthView('login'));
    $('#forgot-link-btn').addEventListener('click', () => {
      foundResetUser = null;
      $('#fp-step2').style.display = 'none';
      switchAuthView('forgot');
    });
    $('#back-to-login-btn').addEventListener('click', () => switchAuthView('login'));
    $('#fp-find-btn').addEventListener('click', onFindForgotAccount);
    $('#forgot-form').addEventListener('submit', onResetPassword);

    $('#adm-sec-q').addEventListener('change', e => {
      const isCustom = e.target.value === '__custom__';
      $('#adm-custom-q-wrap').style.display = isCustom ? 'block' : 'none';
      if (isCustom) $('#adm-custom-q').focus();
    });

    $('#signup-form').addEventListener('submit', onSignup);
    $('#login-form').addEventListener('submit', onLogin);
    $('#sec-pass-form').addEventListener('submit', onChangePassword);
    $('#sec-qa-form').addEventListener('submit', onUpdateSecurityQA);
    $('#logout-btn').addEventListener('click', () => setAdminSession(null));
    $('#reg-form').addEventListener('submit', onRegister);
    $('#edit-form').addEventListener('submit', onEditDonor);
    $('#close-edit-btn').addEventListener('click', closeEditModal);
    $('#close-history-btn')?.addEventListener('click', closeHistoryModal);
    $('#clear-pending-btn')?.addEventListener('click', clearAllPending);
    $('#discard-expired-btn')?.addEventListener('click', discardAllExpired);
    $('#don-form').addEventListener('submit', onDonation);
    $('#req-form').addEventListener('submit', onRequest);

    $('#r-cnic').addEventListener('input', e => {
      e.target.value = formatCnic(e.target.value);
      validateCnic();
    });
    $('#ed-cnic').addEventListener('input', e => {
      e.target.value = formatCnic(e.target.value);
      validateCnic('ed-cnic', 'ed-cnic', +$('#ed-id').value);
    });
    $('#r-phone').addEventListener('input', e => {
      e.target.value = formatPhone(e.target.value);
      chk('r-phone', e.target.value && !isValidPhone(e.target.value), 'Format: 03XX-XXXXXXX');
    });
    $('#ed-phone').addEventListener('input', e => {
      e.target.value = formatPhone(e.target.value);
      chk('ed-phone', e.target.value && !isValidPhone(e.target.value), 'Format: 03XX-XXXXXXX');
    });
    $('#s-phone').addEventListener('input', e => {
      e.target.value = formatPhone(e.target.value);
      chk('s-phone', e.target.value && !isValidPhone(e.target.value), 'Format: 03XX-XXXXXXX');
    });

    $('#stock-filters').addEventListener('click', e => { if (e.target.dataset.f) { stockFilter = e.target.dataset.f; renderStock(); } });
    $('#rp-select').addEventListener('change', renderReport);
    $('#rp-csv').addEventListener('click', exportCsv);
    $('#rp-print').addEventListener('click', () => window.print());

    document.addEventListener('change', e => {
      const grpSel = e.target.closest('[data-unit-group]');
      if (grpSel) updateUnitBloodGroup(+grpSel.dataset.unitGroup, grpSel.value);
    });

    document.addEventListener('click', e => {
      const togglePass = e.target.closest('.pass-toggle');
      if (togglePass) {
        const inp = document.getElementById(togglePass.dataset.target);
        if (inp) {
          const isHidden = inp.type === 'password';
          inp.type = isHidden ? 'text' : 'password';
          togglePass.textContent = isHidden ? 'Hide' : 'Show';
        }
      }
      const useOrd = e.target.closest('[data-use-order]');
      if (useOrd) markOrderUsed(+useOrd.dataset.useOrder);
      const relOrd = e.target.closest('[data-release-order]');
      if (relOrd) releaseOrderStock(+relOrd.dataset.releaseOrder);
      const donToday = e.target.closest('[data-donate-today]');
      if (donToday) donateTodayForDonor(+donToday.dataset.donateToday, donToday.dataset.donorName);
      const histD = e.target.closest('[data-history-donor]');
      if (histD) openDonorHistory(+histD.dataset.historyDonor);
      const editD = e.target.closest('[data-edit-donor]');
      if (editD) openEditDonor(+editD.dataset.editDonor);
      const scr = e.target.closest('[data-screen]');
      if (scr) updateScreening(+scr.dataset.screen, scr.dataset.val);
      const delD = e.target.closest('[data-del-donor]');
      if (delD) deleteDonor(+delD.dataset.delDonor, delD.dataset.delName);
      const delU = e.target.closest('[data-del-unit]');
      if (delU) deleteUnit(+delU.dataset.delUnit);
      const slip = e.target.closest('[data-slip-req]');
      if (slip) printIssueSlip(+slip.dataset.slipReq);
      const card = e.target.closest('[data-card-donor]');
      if (card) printDonorCard(+card.dataset.cardDonor);
    });

    const saved = sessionStorage.getItem('bb_admin');
    if (saved) setAdminSession(JSON.parse(saved));
  } else {
    loadState();
  }
}
init();