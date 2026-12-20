(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = n => n.toLocaleString('sk-SK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const API = 'https://ekasa.financnasprava.sk/mdu/api/v1/opd/receipt/find';
  const KEY = 'pocketa_blocky_v1';

  // Obálky ako v Pockete (id musí sedieť s Pocketou)
  const CATS = [['dom', 'Dom: stavba (mimo rozpočtu)'], ['potraviny', 'Potraviny'], ['drogeria', 'Drogéria a domácnosť'], ['doprava', 'Cestovanie (nafta, parkovné)'], ['auto', 'Auto: servis a opravy'], ['deti', 'Deti'], ['zdravie', 'Zdravie a lekáreň'], ['vzdelavanie', 'Vzdelávanie a kurzy'], ['oblecenie', 'Oblečenie'], ['starostlivost', 'Kaderníčka a krása'], ['restauracie', 'Reštaurácie a kaviarne'], ['volny', 'Voľný čas a zábava'], ['predplatne', 'Predplatné a aplikácie'], ['nakupy', 'Online nákupy a veci'], ['zariadenie', 'Zariadenie domu'], ['biznis', 'Výdavky na podnikanie'], ['sviatky', 'Darčeky a sviatky'], ['ostatne', 'Ostatné']];
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const STORE = [[/lidl|tesco|billa|kaufland|coop|jednota|fresh|terno|potraviny|pekaren|pekar|mäso|maso|mlyn|cukrar|zeleninar|ovocie/, 'potraviny'], [/dm drog|teta|drogeri|rossmann/, 'drogeria'], [/lekaren|benu|dr\.? ?max|apotek|optik/, 'zdravie'], [/slovnaft|omv|shell|benzin|mol |tank|ea?s? gas|orlen/, 'doprava'], [/h&m|kik|ccc|deichmann|answear|zara|reserved|sinsay|pepco|textil/, 'oblecenie'], [/restaur|bistro|pizz|kaviar|cafe|kebab|mcdonald|kfc|pub\b|bufet|cukrar/, 'restauracie'], [/hornbach|\bobi\b|castorama|bauhaus|stavebniny|garbiar|vrabcek|merkury|mountfield|ts farby|farby|elektro|elhard|kolejak|megabet|ferona|bricolage|stavmat|sanitino|aquaterm/, 'dom'], [/jysk|ikea/, 'zariadenie'], [/decathlon|sport|kino|bowling|bazen|aquapark|hracky|toys|ticket/, 'volny']];
  const ITEM = [
    [/zlab|zľab|odkvap|tehl|tvarnic|cement|betón|beton|malta|omietk|sadrokart|sadra|stavebn|skrutk|vrut|hmozdink|silikon|drevo|hranol|dosk|lamin|dlazb|obklad|izolac|polystyr|stirodur|strecha|krytin|rura|rúr|kabel|vypinac|zasuvk/, 'dom'],
    [/benzin|nafta|diesel|natural 95|parkovn|dialnic|vignet/, 'doprava'],
    [/olej motor|ostrekovac|stierac|brzd|pneu|akumulator|chladiac|autokozm/, 'auto'],
    [/prasok|prací|praci|avivaz|mydlo|sampon|sprchov|gel |zubn|zubna pasta|toaletn|papier|utierky|obrus|savo|\bjar\b|fairy|domestos|cistic|cistiac|houbic|hubk|vrece|sacky na odpad|sviečk|\bsviecka\b|\bsviecky\b|zarovk|baterk|batéri|bateri|panvic|hrniec|pokrievk|kuchyn|riad|tanier|pohar|hrncek|kefa|metla|\bmop|kos |zavarovac|alobal|potravinov|folia|zubna|dezodor|vlhcen|kapesn|servitk/, 'drogeria'],
    [/plienk|detsk|dojc|bobule|kasa pre deti|hracka|lego|pastelk|zosit|ceruz/, 'deti'],
    [/\b(tablet|liek|paralen|ibalgin|vitamin|nosn|nasal|masti|naplast|teplomer|ibuprofen|probiotik)/, 'zdravie'],
    [/darcekov|balici|blahoze|svieca hrob|kvet|ruze|tulipan/, 'sviatky'],
  ];
  function guess(item, store) {
    const n = norm(item);
    for (const [re, c] of ITEM) if (re.test(n)) return c;
    const s = norm(store);
    for (const [re, c] of STORE) if (re.test(s)) return c;
    return 'ostatne';
  }

  let db = []; try { db = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { db = []; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast('Nepodarilo sa uložiť do telefónu.'); } };
  let cur = null;
  function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
  const msg = (t, c) => { $('msg').className = 'hint ' + (c || ''); $('msg').textContent = t; };

  function extractId(text) {
    const m = String(text).match(/O-[0-9A-Fa-f]{20,64}/);
    if (m) return m[0].toUpperCase();
    const t = String(text).trim();
    return /^O-/i.test(t) ? t.toUpperCase() : null;
  }
  function parseDate(r) {
    const s = r.issueDate || r.createDate;
    if (typeof s === 'number') return new Date(s);
    const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 12), +(m[5] || 0));
    const d = new Date(s); return isNaN(d) ? new Date() : d;
  }
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function build(r) {
    const store = (r.organization && r.organization.name) || (r.unit && (r.unit.name || r.unit.address)) || 'Predajňa';
    const total = Math.abs(+r.totalPrice || 0);
    let items = (r.items || []).map(i => ({ n: String(i.name || '').trim() || 'Položka', q: +i.quantity || 1, a: +i.price || 0, t: i.type }));
    const sum = arr => arr.reduce((t, x) => t + x.a, 0);
    if (Math.abs(sum(items) - total) > 0.02) {
      const alt = items.map(x => ({ ...x, a: Math.round(x.a * x.q * 100) / 100 }));
      if (Math.abs(sum(alt) - total) <= 0.02) items = alt;
    }
    items = items.filter(x => x.a !== 0 || x.n);
    items.forEach(x => { x.cat = guess(x.n, store); delete x.t; });
    return { id: r.receiptId, d: iso(parseDate(r)), store, total, items, sumOk: Math.abs(sum(items) - total) <= 0.02, exported: false };
  }

  let mode = localStorage.getItem('pocketa_mode') || 'home';
  function setMode(m) {
    mode = m; localStorage.setItem('pocketa_mode', m);
    $('mDom').className = 'btn' + (m === 'dom' ? '' : ' ghost'); $('mHome').className = 'btn' + (m === 'home' ? '' : ' ghost');
    $('mHint').textContent = m === 'dom' ? 'Všetko, čo naskenuješ, ide na stavbu domu (mimo rozpočtu).' : 'Bločky idú do rodinného rozpočtu. Stavebné veci skener spozná sám.';
  }
  $('mDom').onclick = () => setMode('dom'); $('mHome').onclick = () => setMode('home'); setMode(mode);
  async function load(id, fromCam) {
    if (db.some(x => x.id === id)) { cur = db.find(x => x.id === id); msg('Tento bloček už máš uložený.', 'ok'); showCur(); return; }
    msg('Sťahujem bloček z eKasy…');
    let j;
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ receiptId: id }) });
      j = await res.json();
    } catch (e) { msg('Nepodarilo sa pripojiť k eKase. Skontroluj internet a skús znova.', 'bad'); return; }
    if (!j || !j.receipt) { msg('Bloček sa v eKase nenašiel. Môže byť veľmi čerstvý (skús o chvíľu) alebo nejde o bloček z eKasy.', 'bad'); return; }
    cur = build(j.receipt);
    if (mode === 'dom') cur.items.forEach(x => { x.cat = 'dom'; });
    cur.exported = false; db.unshift(cur); save(); renderList(); showCur();
    msg('Bloček uložený. Skopíruj ho tlačidlom dolu a vlož v Pockete.', 'ok'); toast('Uložené');
    if (fromCam) setTimeout(() => { if (!stream) startCam(); }, 1500);
  }

  function showCur() {
    if (!cur) { $('cur').innerHTML = ''; return; }
    const opts = sel => CATS.map(([id, n]) => `<option value="${id}"${id === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
    $('cur').innerHTML = `<div class="card"><div class="head"><h2>${esc(cur.store)}</h2><span class="pill">${cur.d.split('-').reverse().join('. ')}</span></div>
      ${cur.items.map((x, i) => `<div class="it"><span class="n">${esc(x.n)}${x.q !== 1 ? ` <small>× ${x.q}</small>` : ''}</span><span class="a">${eur(x.a)}</span><select data-i="${i}">${opts(x.cat)}</select></div>`).join('')}
      <div class="row"><button class="btn ghost sm" id="allDom">Celý bloček = stavba</button><button class="btn ghost sm" id="allHome">Celý bloček = domácnosť</button></div>
      <div class="tot"><span>Spolu</span><span>${eur(cur.total)}</span></div>
      ${cur.sumOk ? '' : `<p class="bad">Súčet položiek (${eur(cur.items.reduce((t, x) => t + x.a, 0))}) sa nezhoduje so sumou bločku. Skontroluj to.</p>`}
      <div class="row"><button class="btn" id="saveCur">Hotovo</button><button class="btn ghost" id="dropCur">Zahodiť</button></div></div>`;
    $('cur').querySelectorAll('select').forEach(s => s.onchange = () => { cur.items[+s.dataset.i].cat = s.value; cur.exported = false; save(); renderList(); });
    const setAll = c => { cur.items.forEach(x => { x.cat = c; }); cur.exported = false; save(); renderList(); showCur(); };
    $('allDom').onclick = () => setAll('dom'); $('allHome').onclick = () => setAll('drogeria');
    $('saveCur').onclick = () => { cur.exported = false; save(); cur = null; showCur(); renderList(); toast('Zmeny uložené'); };
    $('dropCur').onclick = () => { db = db.filter(x => x.id !== cur.id); save(); renderList(); cur = null; showCur(); msg('Namier kameru na QR kód na bločku.'); };
    $('cur').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderList() {
    const nw = db.filter(x => !x.exported).length;
    $('cnt').textContent = `${db.length} spolu, ${nw} nových`;
    $('list').innerHTML = db.length ? db.map((x, i) => `<div class="rc" data-i="${i}"><span>${esc(x.store)}<small>${x.d.split('-').reverse().join('. ')} · ${x.items.length} položiek${x.exported ? ' · skopírované' : ''}</small></span><b>${eur(x.total)}</b></div>`).join('') : '<p class="hint">Zatiaľ žiadne bločky.</p>';
    $('list').querySelectorAll('.rc').forEach(el => el.onclick = () => { cur = db[+el.dataset.i]; showCur(); });
  }
  async function copy(all) {
    const rows = db.filter(x => all || !x.exported);
    if (!rows.length) { toast('Nie sú žiadne nové bločky.'); return; }
    const text = 'POCKETA-BLOCKY:' + JSON.stringify(rows.map(({ id, d, store, total, items }) => ({ id, d, store, total, items: items.map(i => ({ n: i.n, q: i.q, a: i.a, c: i.cat })) })));
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch {} ta.remove();
    }
    if (!ok) { toast('Kopírovanie zlyhalo. Skús znova.'); return; }
    rows.forEach(x => { x.exported = true; }); save(); renderList(); toast(`Skopírovaných ${rows.length} bločkov. Vlož ich v Pockete.`);
  }
  $('copyNew').onclick = () => copy(false); $('copyAll').onclick = () => copy(true);

  // kamera
  let stream = null, raf = 0, busy = false;
  async function startCam() {
    const v = $('cam');
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); }
    catch { msg('Kamera nie je povolená. Povoľ ju v nastaveniach prehliadača alebo použi „Z fotky".', 'bad'); return; }
    v.srcObject = stream; v.hidden = false; await v.play(); $('start').textContent = 'Zastaviť'; msg('Hľadám QR kód…');
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      if (!stream) return;
      if (v.readyState >= 2 && !busy) {
        const w = v.videoWidth, h = v.videoHeight, k = Math.min(1, 720 / Math.max(w, h)); c.width = w * k; c.height = h * k; x.drawImage(v, 0, 0, c.width, c.height);
        const r = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
        const id = r && extractId(r.data);
        if (id) { busy = true; stopCam(); if (navigator.vibrate) navigator.vibrate(60); load(id, true).finally(() => { busy = false; }); return; }
        if (r && !id) msg('QR kód sa našiel, ale nie je z eKasy.', 'bad');
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  }
  function stopCam() { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('cam').hidden = true; $('start').textContent = 'Skenovať kamerou'; }
  $('start').onclick = () => stream ? stopCam() : startCam();

  $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const img = new Image(); img.src = URL.createObjectURL(f);
    try { await img.decode(); } catch { msg('Obrázok sa nepodarilo otvoriť.', 'bad'); return; }
    let found = null;
    for (const max of [1600, 1000, 2400, 700]) {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
      const r = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
      if (r) { found = r; break; }
    }
    URL.revokeObjectURL(img.src);
    if (!found) { msg('V obrázku som nenašiel QR kód. Skús fotku zblízka a ostrejšiu.', 'bad'); return; }
    const id = extractId(found.data); if (!id) { msg('QR kód nie je z eKasy.', 'bad'); return; } load(id);
  };
  $('manualGo').onclick = () => { const id = extractId($('manual').value); if (!id) { msg('Kód musí začínať „O-".', 'bad'); return; } load(id); };

  window.__sk = { build, guess, extractId };
  renderList(); showCur();
})();
