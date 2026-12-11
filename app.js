/* ESUM Cep — yonetim panelinin telefon uygulamasi: kontrol, belgeler (PDF), raporlar, lisans onayi.
 * Acilista son veriler telefondan aninda gosterilir, guncel veri arkadan gelir (WhatsApp gibi).
 * Luca'ya / GIB'e hicbir sey yazmaz. Sifre saklanmaz; yalniz oturum anahtari saklanir. */
'use strict';
var API = 'https://script.google.com/macros/s/AKfycbyKBlKe9EtHGAn8C7x8X6d3yeU2SH3cbSEw92y_fLYcGcwrg_AyHUHC2hse15gOQK1H/exec';
var AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
var AYLAR_UZUN = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
var SEKMELER = { kontrol: 'Kontrol', belge: 'Belgeler', rapor: 'Raporlar', diger: 'Diğer' };

var D = {
  sekme: SEKMELER[localStorage.getItem('cep_sekme')] ? localStorage.getItem('cep_sekme') : 'kontrol',
  ozet: oku('cep_ozet'), ed: oku('cep_ed'), kon: oku('cep_kon'), bel: oku('cep_bel'),
  yil: String(new Date().getFullYear()), yukleniyor: 0,
  kSuz: 'sorunlu', kAra: '', bSuz: 'hepsi', bAra: '', bDonem: '', rAra: '', dAlt: 'talep', akSuz: 'hepsi', akAra: '', akSay: 60,
  detay: {}
};

// ------------------------------------------------------------------ yardimcilar
function $(s, k) { return (k || document).querySelector(s); }
function oku(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function yaz(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
  return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function trB(s) { return String(s || '').toLocaleUpperCase('tr-TR'); }
function trK(s) { return String(s || '').toLocaleLowerCase('tr-TR'); }
function tarih(s) {
  var m = /^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s || ''));
  return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
}
function once(s) {
  var t = tarih(s); if (!t) return s || '';
  var d = (Date.now() - t.getTime()) / 60000;
  if (d < 1) return 'şimdi';
  if (d < 60) return Math.floor(d) + ' dk önce';
  if (d < 1440) return Math.floor(d / 60) + ' sa önce';
  if (d < 2880) return 'dün ' + String(s).slice(11, 16);
  return String(s).slice(0, 10);
}
function bas(s) { var p = String(s || '?').trim().split(/\s+/); return esc(trB((p[0] || '?')[0] + ((p[1] || '')[0] || ''))); }
function boyut(b) { b = +b || 0; return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
function seviyeRenk(s) { s = trK(s); return /hata|kritik|err/.test(s) ? 'kirmizi' : /uyar|warn/.test(s) ? 'amber' : /temiz|basari|tamam/.test(s) ? 'yesil' : ''; }
function sayiCoz(x) {          // JS sayisi ya da Turkce bicimli metin ('1.234,56') -> sayi
  if (typeof x === 'number') return x;
  var s = String(x == null ? '' : x).trim(); if (!s) return NaN;
  if (s.indexOf(',') >= 0 || /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  return Number(s);
}
function para(x) { var n = sayiCoz(x); if (isNaN(n)) return esc(x); return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function sayi(x) { var n = sayiCoz(x); return isNaN(n) ? 0 : n; }
function bildir(m) {
  var b = $('#bildiri'); b.textContent = m; b.classList.remove('gizli');
  clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.classList.add('gizli'); }, 3000);
}
function donemAd(d) {           // '2026-11' -> 'Kasım 2026', '2026-3' -> '3. dönem 2026'
  var m = /^(\d{4})-(\d{1,2})$/.exec(String(d || '').trim()); if (!m) return d || '';
  return String(d).length === 6 ? m[2] + '. dönem ' + m[1] : (AYLAR_UZUN[+m[2] - 1] || m[2]) + ' ' + m[1];
}
// Firma adlari: Luca'daki kisa ad ile E-Defter unvani eslessin diye sadelestirilir
var EK_SOZ = /^(LTD|LİMİTED|LIMITED|ŞTİ|ŞİRKETİ|STI|A|Ş|AŞ|TİC|TİCARET|SAN|SANAYİ|VE|İTH|İHR|PAZ|İNŞ|İNŞAAT|DIŞ|TAAH|TAAHHÜT|ANONİM|KOLLEKTİF|ŞİRKET|SAN\.|TİC\.)$/;
function firmaJeton(s) {
  return trB(s).replace(/[^0-9A-ZÇĞİÖŞÜ]+/g, ' ').trim().split(/\s+/).filter(function (w) { return w && !EK_SOZ.test(w); });
}
function firmaAyni(a, b) {
  var x = firmaJeton(a), y = firmaJeton(b); if (!x.length || !y.length) return false;
  var n = Math.min(x.length, y.length, 2);
  for (var i = 0; i < n; i++) if (x[i] !== y[i]) return false;
  return (x.slice(0, n).join(' ')).length >= 4;
}

// ------------------------------------------------------------------ panel ile konusma
function istek(govde) {
  return fetch(API, { method: 'POST', body: JSON.stringify(govde), redirect: 'follow' })
    .then(function (r) { if (!r.ok) throw new Error('Bağlantı hatası (' + r.status + ')'); return r.json(); })
    .then(function (j) {
      if (!j.ok && j.hata === 'oturum') { cikis(true); throw new Error('Oturum kapandı, tekrar giriş yapın.'); }
      if (!j.ok) throw new Error(String(j.hata || 'Hata').replace(/^Error:\s*/, ''));
      return j;
    });
}
function oturumlu(tur, ek) {
  var g = { tur: tur, oturum: localStorage.getItem('cep_oturum') || '' };
  for (var k in (ek || {})) g[k] = ek[k];
  return istek(g);
}
function guncelle(zorla) {
  if (!localStorage.getItem('cep_oturum')) return Promise.resolve();
  D.yukleniyor++; durumYaz();
  var y = { yenile: !!zorla }, hata = null;
  function al(tur, ek, ad, alan) {
    return oturumlu(tur, ek).then(function (j) { D[alan] = j; yaz(ad, j); }).catch(function (e) { hata = hata || e; });
  }
  return Promise.all([
    al('cep_kontrol', y, 'cep_kon', 'kon'), al('cep_belge', y, 'cep_bel', 'bel'),
    al('cep_ozet', y, 'cep_ozet', 'ozet'), al('cep_edefter', { yil: D.yil, yenile: !!zorla }, 'cep_ed', 'ed')
  ]).then(function () { if (hata) bildir(hata.message || 'Güncellenemedi'); D.yukleniyor--; ciz(); durumYaz(); });
}
function durumYaz() {
  var d = $('#durum'), y = $('#yenile');
  if (D.yukleniyor > 0) { d.textContent = 'Güncelleniyor…'; d.classList.add('calisiyor'); y.classList.add('donuyor'); return; }
  d.classList.remove('calisiyor'); y.classList.remove('donuyor');
  var s = (D.kon && D.kon.saat) || (D.ozet && D.ozet.saat);
  d.textContent = s ? 'Son güncelleme: ' + once(s) + (navigator.onLine ? '' : ' • çevrimdışı') : 'Henüz veri yok';
  var n = D.ozet && D.ozet.talepler ? D.ozet.talepler.length : 0, r = $('#rozet');
  r.textContent = n; r.classList.toggle('gizli', !n);
}

// ------------------------------------------------------------------ giris / cikis
function girisGoster() { $('#giris').classList.remove('gizli'); $('#uyg').classList.add('gizli'); }
function uygGoster() { $('#giris').classList.add('gizli'); $('#uyg').classList.remove('gizli'); ciz(); durumYaz(); }
function giris() {
  var sifre = $('#g-sifre').value, ad = $('#g-ad').value.trim() || 'Telefon', btn = $('#g-btn');
  if (!sifre) { $('#g-hata').textContent = 'Şifre girin.'; return; }
  btn.disabled = true; btn.textContent = 'Giriş yapılıyor…'; $('#g-hata').textContent = '';
  istek({ tur: 'cep_giris', sifre: sifre, ad: ad }).then(function (j) {
    localStorage.setItem('cep_oturum', j.oturum); $('#g-sifre').value = '';
    uygGoster(); guncelle();
  }).catch(function (e) { $('#g-hata').textContent = e.message; })
    .then(function () { btn.disabled = false; btn.textContent = 'Giriş'; });
}
function cikis(sessiz) {
  var tok = localStorage.getItem('cep_oturum');
  if (!sessiz && tok) oturumlu('cep_cikis').catch(function () {});
  ['cep_oturum', 'cep_ozet', 'cep_ed', 'cep_kon', 'cep_bel'].forEach(function (k) { localStorage.removeItem(k); });
  D.ozet = D.ed = D.kon = D.bel = null; D.detay = {}; girisGoster();
}

// ------------------------------------------------------------------ veri modelleri
// KDV satiri (KdvDurum): 0 anahtar 1 firma 2 donem 3 hazirlayan 5 guncelleme 6 seviye 7 uyum 8-13 satis/alis
// 14 kar 15 kdv net 16 kdv farki 17 sorun 18 kritik 19 ozet 20 kontrol 21 eden 22 not 23 zaman
// Gecici satiri (GeciciDurum): 0 anahtar 1 ofis 2 firma 3 donem 4 hazirlayan 5 pc 6 kullanici 8 guncelleme 9 seviye
// 10 uyum 11 tamam 12 uyari 13 hata 14 eksik 15 sorgu 16 ozet
function kontrolKayitlari() {
  var k = D.kon; if (!k) return [];
  var a = (k.kdv || []).map(function (r) {
    var sv = trK(r[6]), rk = sv === 'kritik' || +r[18] ? 'kirmizi' : sv === 'uyari' || +r[17] ? 'amber' : 'yesil';
    return { tur: 'kdv', anahtar: r[0], firma: r[1], donem: r[2], kisi: r[3], zaman: r[5], renk: rk, uyum: r[7],
             ozet: r[19], kontrol: r[20], r: r };
  });
  var b = (k.gecici || []).map(function (r) {
    var rk = +r[13] ? 'kirmizi' : +r[12] || +r[14] ? 'amber' : 'yesil';
    return { tur: 'gecici', anahtar: r[0], firma: r[2], donem: r[3], kisi: r[4] || r[6], zaman: r[8], renk: rk, uyum: r[10],
             ozet: r[16], r: r };
  });
  return a.concat(b).sort(function (x, y) { return (tarih(y.zaman) || 0) - (tarih(x.zaman) || 0); });
}
function edOzet() {
  var ed = D.ed; if (!ed || !ed.firmalar) return null;
  var son = 0;
  ed.firmalar.forEach(function (f) { for (var a in f.m) if (f.m[a].s > 0 && +a > son) son = +a; });
  var r = { son: son, onayli: 0, onaysiz: 0, yok: 0, eksik: [], toplam: ed.firmalar.length };
  ed.firmalar.forEach(function (f) {
    if (!son) return;
    var x = f.m[son];
    if (x && x.s === 2) r.onayli++; else if (x && x.s === 1) r.onaysiz++; else r.yok++;
    var e = firmaEksik(f, son); if (e.length) r.eksik.push([f, e]);
  });
  return r;
}
function firmaEksik(f, son) { var e = []; for (var a = 1; a <= son; a++) { var x = f.m[a]; if (!x || x.s === 0) e.push(a); } return e; }
function edAdi(f) { return f.a || ('VKN ' + f.v); }
function belgeTuru(ad) {
  var a = trK(ad);
  if (/kontrol_raporu|kontrol raporu/.test(a)) return 'rapor';
  if (/\.pdf$/.test(a)) return 'fatura';
  return 'diger';
}
function tumBelgeler() {      // arsiv (fatura / rapor) + e-defter beratlari
  var l = [];
  ((D.bel && D.bel.belgeler) || []).forEach(function (r) {
    l.push({ kaynak: 'arsiv', firma: r[0], donem: r[1], ad: r[2], boyut: r[3], kisi: r[4], zaman: r[5], id: r[6], tur: belgeTuru(r[2]) });
  });
  ((D.ed && D.ed.firmalar) || []).forEach(function (f) {
    for (var a in f.m) (f.m[a].p || []).forEach(function (p) {
      l.push({ kaynak: 'edefter', firma: edAdi(f), vkn: f.v, donem: D.ed.yil + '-' + ('0' + a).slice(-2), ad: p[0], boyut: p[2], id: p[1], tur: 'berat' });
    });
  });
  return l;
}
var TUR_AD = { fatura: 'Fatura PDF', rapor: 'Kontrol raporu', berat: 'E-Defter beratı', diger: 'Belge' };
var TUR_SIMGE = { fatura: '🧾', rapor: '📊', berat: '📒', diger: '📄' };

// ------------------------------------------------------------------ cizim
function ciz() {
  document.querySelectorAll('.sek').forEach(function (b) { b.classList.toggle('secili', b.dataset.s === D.sekme); });
  $('#baslik').textContent = SEKMELER[D.sekme];
  var m = $('#icerik'), ust = m.scrollTop, ayni = ciz.son === D.sekme;
  m.innerHTML = { kontrol: ekranKontrol, belge: ekranBelge, rapor: ekranRapor, diger: ekranDiger }[D.sekme]();
  ciz.son = D.sekme; m.scrollTop = ayni ? ust : 0;
  var ara = $('#ara', m); if (ara && ciz.odak) { ara.focus(); ara.setSelectionRange(ara.value.length, ara.value.length); }
}
function veriYok() { return '<div class="bos">' + (D.yukleniyor ? 'Veriler yükleniyor…' : 'Veri yok. Yenile düğmesine basın.') + '</div>'; }
function cipler(alan, liste) {
  return '<div class="cipler">' + liste.map(function (c) {
    return '<button class="cip' + (D[alan] === c[0] ? ' secili' : '') + '" data-cip="' + alan + '" data-v="' + esc(c[0]) + '">' + c[1] +
      (c[2] != null ? ' <b>' + c[2] + '</b>' : '') + '</button>';
  }).join('') + '</div>';
}
function araKutu(alan, yer) { return '<input id="ara" data-ara="' + alan + '" placeholder="' + yer + '" value="' + esc(D[alan]) + '">'; }

// ---- KONTROL
function ekranKontrol() {
  if (!D.kon) return veriYok();
  var hepsi = kontrolKayitlari(), q = trK(D.kAra);
  var say = { sorunlu: 0, bekleyen: 0, kdv: 0, gecici: 0 };
  hepsi.forEach(function (k) {
    if (k.renk !== 'yesil') say.sorunlu++;
    if (k.tur === 'kdv' && (!k.kontrol || k.kontrol === 'Bekliyor')) say.bekleyen++;
    say[k.tur]++;
  });
  var liste = hepsi.filter(function (k) {
    if (q && trK(k.firma + ' ' + k.donem + ' ' + k.kisi).indexOf(q) < 0) return false;
    if (D.kSuz === 'sorunlu') return k.renk !== 'yesil';
    if (D.kSuz === 'bekleyen') return k.tur === 'kdv' && (!k.kontrol || k.kontrol === 'Bekliyor');
    if (D.kSuz === 'kdv' || D.kSuz === 'gecici') return k.tur === D.kSuz;
    return true;
  });
  var kr = hepsi.filter(function (k) { return k.renk === 'kirmizi'; }).length, am = hepsi.filter(function (k) { return k.renk === 'amber'; }).length;
  var h = '<div class="izgara3">' +
    '<div class="sayac kirmizi"><b>' + kr + '</b><small>Kritik / hata</small></div>' +
    '<div class="sayac amber"><b>' + am + '</b><small>Uyarı</small></div>' +
    '<div class="sayac yesil"><b>' + (hepsi.length - kr - am) + '</b><small>Temiz</small></div></div>';
  h += '<div class="arac">' + araKutu('kAra', 'Firma, dönem ya da hazırlayan ara') +
    cipler('kSuz', [['sorunlu', 'Sorunlu', say.sorunlu], ['bekleyen', 'Onay bekleyen', say.bekleyen], ['kdv', 'KDV', say.kdv],
                    ['gecici', 'Geçici vergi', say.gecici], ['hepsi', 'Tümü', hepsi.length]]) + '</div>';
  if (!liste.length) return h + '<div class="bos">' + (D.kSuz === 'sorunlu' ? '✔ Sorunlu kontrol yok.' : 'Kayıt yok.') + '</div>';
  return h + '<div class="kart liste">' + liste.map(kontrolSatir).join('') + '</div>';
}
function kontrolSatir(k) {
  var r = k.r, ek = '';
  if (k.tur === 'kdv') {
    if (+r[18]) ek += '<span class="hap kirmizi">' + r[18] + ' kritik</span>';
    if (+r[17]) ek += '<span class="hap amber">' + r[17] + ' sorun</span>';
    if (r[16] && sayi(r[16])) ek += '<span class="hap">KDV farkı ' + para(r[16]) + '</span>';
    ek += k.kontrol && k.kontrol !== 'Bekliyor' ? '<span class="hap mavi">' + esc(k.kontrol) + '</span>' : '<span class="hap">Onay bekliyor</span>';
  } else {
    if (+r[13]) ek += '<span class="hap kirmizi">' + r[13] + ' hata</span>';
    if (+r[12]) ek += '<span class="hap amber">' + r[12] + ' uyarı</span>';
    if (+r[14]) ek += '<span class="hap amber">' + r[14] + ' eksik</span>';
    if (+r[11]) ek += '<span class="hap yesil">' + r[11] + ' tamam</span>';
  }
  return '<div class="satir dokun" data-kontrol="' + esc(k.anahtar) + '"><span class="serit ' + k.renk + '"></span><div class="govde">' +
    '<div class="ad">' + esc(k.firma) + '</div>' +
    '<div class="ac"><span class="etiket ' + k.tur + '">' + (k.tur === 'kdv' ? 'KDV' : 'Geçici') + '</span> ' + esc(donemAd(k.donem)) +
    (k.uyum !== '' && k.uyum != null ? ' • uyum %' + esc(k.uyum) : '') + '</div>' +
    '<div class="ac">' + ek + '</div></div><div class="sag">' + esc(once(k.zaman)) + '<br><span class="soluk">' + esc(k.kisi) + '</span></div></div>';
}
function kontrolBul(anahtar) { return kontrolKayitlari().filter(function (k) { return k.anahtar === anahtar; })[0]; }

function zAc(z) {               // zlib + base64 -> JSON (PC'deki ESUM'un detay paketi)
  if (!z) return Promise.resolve(null);
  if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Bu telefonun tarayıcısı ayrıntıyı açamıyor.'));
  var bin = atob(z.trim()), u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  var st = new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Response(st).text().then(function (t) { return JSON.parse(t); });
}
function kontrolSayfa(anahtar) {
  var k = kontrolBul(anahtar); if (!k) return;
  var r = k.r, h = '<div class="tutamak"></div><h2>' + esc(k.firma) + '</h2>' +
    '<div class="ac soluk"><span class="etiket ' + k.tur + '">' + (k.tur === 'kdv' ? 'KDV kontrol' : 'Geçici vergi kontrol') + '</span> ' +
    esc(donemAd(k.donem)) + ' • ' + esc(k.kisi) + ' • ' + esc(once(k.zaman)) + '</div>';
  if (k.tur === 'kdv') {
    h += '<div class="tablo2">' +
      '<div><small>Satış</small><b>' + esc(r[8]) + ' fatura</b><span>Matrah ' + para(r[9]) + '</span><span>KDV ' + para(r[10]) + '</span></div>' +
      '<div><small>Alış</small><b>' + esc(r[11]) + ' fatura</b><span>Matrah ' + para(r[12]) + '</span><span>KDV ' + para(r[13]) + '</span></div>' +
      '<div><small>KDV net</small><b>' + para(r[15]) + '</b></div>' +
      '<div><small>KDV farkı</small><b class="' + (sayi(r[16]) ? 'kirmizi-y' : 'yesil-y') + '">' + para(r[16]) + '</b></div></div>';
    if (r[20] && r[20] !== 'Bekliyor') h += '<div class="not">Mali müşavir kontrolü: <b>' + esc(r[20]) + '</b> ' + esc(r[21]) + (r[22] ? ' — ' + esc(r[22]) : '') + '</div>';
  } else {
    h += '<div class="tablo2">' +
      '<div><small>Tamam</small><b class="yesil-y">' + esc(r[11] || 0) + '</b></div><div><small>Uyarı</small><b class="amber-y">' + esc(r[12] || 0) + '</b></div>' +
      '<div><small>Hata</small><b class="kirmizi-y">' + esc(r[13] || 0) + '</b></div><div><small>Eksik</small><b>' + esc(r[14] || 0) + '</b></div></div>';
  }
  if (k.ozet) h += '<div class="ozet-metin">' + esc(k.ozet).replace(/ \| /g, '<br>') + '</div>';
  h += '<div id="detay"><div class="bos" style="padding:16px">Ayrıntı yükleniyor…</div></div>';
  var bl = tumBelgeler().filter(function (b) { return b.kaynak === 'arsiv' && b.donem === k.donem && firmaAyni(b.firma, k.firma); });
  if (bl.length) h += '<h3 class="ara-baslik">Bu döneme ait belgeler</h3>' + bl.map(belgeDugme).join('');
  sayfaAc(h);
  var bellek = D.detay[k.tur + '|' + anahtar];
  (bellek ? Promise.resolve(bellek) : oturumlu('cep_detay', { ne: k.tur, anahtar: anahtar }).then(function (j) { return zAc(j.z); })
    .then(function (v) { D.detay[k.tur + '|' + anahtar] = v; return v; }))
    .then(function (v) { var d = $('#detay'); if (d) d.innerHTML = v ? (k.tur === 'kdv' ? kdvDetay(v) : geciciDetay(v)) : '<div class="bos" style="padding:16px">Bu kontrol için ayrıntı gönderilmemiş.</div>'; })
    .catch(function (e) { var d = $('#detay'); if (d) d.innerHTML = '<div class="hata" style="padding:12px">' + esc(e.message) + '</div>'; });
}
var KDV_LISTE = [['eksik', 'Muhasebede eksik', 'kirmizi'], ['fazla', 'Muhasebede fazla', 'amber'], ['tutar_farki', 'Tutar farkı', 'amber'],
  ['mukerrer', 'Mükerrer kayıt', 'amber'], ['fat_mukerrer', 'Mükerrer fatura', 'amber'], ['iptal_muhasebede', 'İptal ama kayıtlı', 'kirmizi'],
  ['nosuz', 'Numarasız kayıt', '']];
function faturaMetin(f) {
  if (f == null || typeof f !== 'object') return esc(f);
  var p = [];
  ['no', 'tarih', 'unvan', 'ad', 'karsi', 'aciklama'].forEach(function (a) { if (f[a]) p.push(esc(f[a])); });
  ['tutar', 'matrah', 'kdv', 'fark'].forEach(function (a) { if (f[a] !== undefined && f[a] !== '' && typeof f[a] !== 'object') p.push(a + ' ' + para(f[a])); });
  return p.join(' • ') || esc(JSON.stringify(f).slice(0, 120));
}
function kdvDetay(v) {
  var h = '';
  Object.keys(v.sonuc || {}).forEach(function (ad) {
    var r = (v.sonuc[ad] || [])[0] || {};
    h += '<div class="kart ic"><h3>' + esc(ad) + ' <span class="sag">' + (r.fatura_sayisi || 0) + ' fatura • ' + (r.eslesen || 0) + ' eşleşti</span></h3>' +
      '<div class="ac">e-Fatura KDV ' + para(r.efatura_kdv_toplam) + ' • Muhasebe ' + para(r.muavin_toplam) + (r.muavin_yok ? ' • <b class="kirmizi-y">muavin yok</b>' : '') + '</div>';
    var sorun = 0;
    KDV_LISTE.forEach(function (L) {
      var l = r[L[0]] || []; if (!l.length) return; sorun++;
      h += '<details><summary><span class="hap ' + L[2] + '">' + l.length + '</span> ' + L[1] + '</summary><div class="fat">' +
        l.slice(0, 100).map(function (f) { return '<div>' + faturaMetin(f) + '</div>'; }).join('') + (l.length > 100 ? '<div class="soluk">… ' + (l.length - 100) + ' tane daha</div>' : '') + '</div></details>';
    });
    if (!sorun) h += '<div class="ac yesil-y" style="margin-top:6px">✔ Sorun yok</div>';
    h += '</div>';
  });
  if ((v.notlar || []).length) h += '<div class="kart ic"><h3>Notlar</h3>' + v.notlar.map(function (n) { return '<div class="ac">• ' + esc(n) + '</div>'; }).join('') + '</div>';
  return h || '<div class="bos">Ayrıntı boş.</div>';
}
function hucre(x) { return Array.isArray(x) ? x.map(function (y) { return typeof y === 'number' ? para(y) : esc(y); }).join(' • ') : (x && typeof x === 'object') ? esc(Object.values(x).join(' • ')) : esc(x); }
function geciciDetay(v) {
  var renk = { tamam: 'yesil', uyari: 'amber', hata: 'kirmizi', eksik: 'amber' };
  var ml = (v.maddeler || []).slice().sort(function (a, b) {
    var o = { hata: 0, uyari: 1, eksik: 2, tamam: 3 }; return (o[a.durum] - o[b.durum]) || (a.no - b.no);
  });
  return ml.map(function (m) {
    var ic = (m.satirlar || []).map(function (s) { return '<div>' + hucre(s) + '</div>'; }).join('') +
      (m.notlar || []).map(function (n) { return '<div class="soluk">• ' + esc(n) + '</div>'; }).join('');
    if ((m.liste || []).length) {
      ic += '<div class="tablo-kay"><table>' + ((m.liste_baslik || []).length ? '<tr>' + m.liste_baslik.map(function (b) { return '<th>' + esc(b) + '</th>'; }).join('') + '</tr>' : '') +
        m.liste.slice(0, 60).map(function (r) { return '<tr>' + (Array.isArray(r) ? r : [r]).map(function (c) { return '<td>' + (typeof c === 'number' ? para(c) : esc(c)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
    }
    return '<details' + (m.durum === 'hata' || m.durum === 'uyari' ? ' open' : '') + '><summary><span class="nokta ' + (renk[m.durum] || '') + '"></span>' +
      esc(m.no) + '. ' + esc(m.baslik) + '</summary><div class="fat">' + (ic || '<div class="soluk">—</div>') + '</div></details>';
  }).join('') || '<div class="bos">Ayrıntı boş.</div>';
}

// ---- BELGELER
function ekranBelge() {
  if (!D.bel && !D.ed) return veriYok();
  var tum = tumBelgeler(), q = trK(D.bAra);
  var donemler = {}; tum.forEach(function (b) { if (b.donem) donemler[b.donem] = 1; });
  var dl = Object.keys(donemler).sort().reverse().slice(0, 8);
  var say = { hepsi: tum.length, fatura: 0, rapor: 0, berat: 0 }; tum.forEach(function (b) { say[b.tur] = (say[b.tur] || 0) + 1; });
  var liste = tum.filter(function (b) {
    if (D.bSuz !== 'hepsi' && b.tur !== D.bSuz) return false;
    if (D.bDonem && b.donem !== D.bDonem) return false;
    return !q || trK(b.firma + ' ' + b.ad + ' ' + (b.vkn || '')).indexOf(q) >= 0;
  });
  var h = '<div class="arac">' + araKutu('bAra', 'Firma, VKN ya da belge adı ara') +
    cipler('bSuz', [['hepsi', 'Tümü', say.hepsi], ['fatura', 'Fatura PDF', say.fatura], ['rapor', 'Kontrol raporu', say.rapor], ['berat', 'E-Defter beratı', say.berat]]) +
    cipler('bDonem', [['', 'Tüm dönemler']].concat(dl.map(function (d) { return [d, donemAd(d)]; }))) + '</div>';
  if (!liste.length) return h + '<div class="bos">Belge yok.</div>';
  var gr = belgeGrupla(liste), sira = Object.keys(gr).sort(function (a, b) { return gr[a].ad.localeCompare(gr[b].ad, 'tr'); });
  belgeGrupla.son = gr;
  h += '<div class="kart liste">' + sira.slice(0, 150).map(function (k) {
    var g = gr[k], s = {}; g.l.forEach(function (b) { s[b.tur] = (s[b.tur] || 0) + 1; });
    var son = g.l.reduce(function (m, b) { return b.donem > m ? b.donem : m; }, '');
    return '<div class="satir dokun" data-bfirma="' + esc(k) + '"><div class="avatar">' + bas(g.ad) + '</div><div class="govde">' +
      '<div class="ad">' + esc(g.ad) + '</div><div class="ac">' +
      ['fatura', 'rapor', 'berat', 'diger'].filter(function (t) { return s[t]; }).map(function (t) { return TUR_SIMGE[t] + ' ' + s[t]; }).join('  ') +
      '</div></div><div class="sag">' + esc(donemAd(son)) + ' ›</div></div>';
  }).join('') + '</div>';
  if (sira.length > 150) h += '<div class="bos" style="padding:10px">' + (sira.length - 150) + ' firma daha — aramayla bulun.</div>';
  return h;
}
function belgeGrupla(liste) {
  var gr = {};
  liste.forEach(function (b) {
    var k = firmaJeton(b.firma).slice(0, 2).join(' ') || b.firma;
    var g = gr[k] = gr[k] || { ad: b.firma, l: [] };
    g.l.push(b); if (b.kaynak === 'arsiv' && b.firma.length < g.ad.length) g.ad = b.firma;
  });
  return gr;
}
function belgeFirmaSayfa(k) {
  var g = (belgeGrupla.son || {})[k]; if (!g) return;
  var dn = {}; g.l.forEach(function (b) { (dn[b.donem] = dn[b.donem] || []).push(b); });
  var h = '<div class="tutamak"></div><h2>' + esc(g.ad) + '</h2><div class="ac soluk">' + g.l.length + ' belge</div>';
  Object.keys(dn).sort().reverse().forEach(function (d) {
    var l = dn[d].sort(function (a, b) { return ({ fatura: 0, rapor: 1, berat: 2, diger: 3 }[a.tur] - { fatura: 0, rapor: 1, berat: 2, diger: 3 }[b.tur]) || a.ad.localeCompare(b.ad, 'tr'); });
    h += '<h3 class="ara-baslik">' + esc(donemAd(d)) + '</h3>' + l.map(belgeDugme).join('');
  });
  sayfaAc(h);
}
function belgeDugme(b) {
  return '<button class="pdf" data-belge="' + esc(b.id) + '" data-kaynak="' + b.kaynak + '" data-ad="' + esc(b.firma + ' ' + b.donem + ' ' + b.ad) + '">' +
    '<span class="simge">' + TUR_SIMGE[b.tur] + '</span><span class="govde"><div class="ad">' + esc(b.ad) + '</div>' +
    '<div class="ac soluk tek">' + esc(donemAd(b.donem)) + ' • ' + TUR_AD[b.tur] + ' • ' + boyut(b.boyut) + '</div></span><span class="paylas">⤴</span></button>';
}

// ---- RAPORLAR
function firmaListesi() {
  var l = [];
  function ekle(ad, vkn) {
    if (!ad) return;
    for (var i = 0; i < l.length; i++) if (firmaAyni(l[i].ad, ad) || (vkn && l[i].vkn === vkn)) {
      if (!l[i].vkn && vkn) l[i].vkn = vkn; if (!vkn && ad.length < l[i].ad.length) l[i].ad = ad; return;
    }
    l.push({ ad: ad, vkn: vkn || '' });
  }
  kontrolKayitlari().forEach(function (k) { ekle(k.firma); });
  ((D.bel && D.bel.belgeler) || []).forEach(function (r) { ekle(r[0]); });
  ((D.ed && D.ed.firmalar) || []).forEach(function (f) { ekle(f.a || ('VKN ' + f.v), f.v); });
  return l.sort(function (a, b) { return a.ad.localeCompare(b.ad, 'tr'); });
}
function ekranRapor() {
  if (!D.kon && !D.ed) return veriYok();
  var e = edOzet() || { eksik: [], son: 0 }, kk = kontrolKayitlari();
  var kdvSorun = kk.filter(function (k) { return k.tur === 'kdv' && k.renk !== 'yesil'; });
  var kdvBek = kk.filter(function (k) { return k.tur === 'kdv' && (!k.kontrol || k.kontrol === 'Bekliyor'); });
  var gecSorun = kk.filter(function (k) { return k.tur === 'gecici' && k.renk !== 'yesil'; });
  var onaysiz = ((D.ed && D.ed.firmalar) || []).filter(function (f) { for (var a in f.m) if (f.m[a].s === 1) return true; return false; });
  var h = '<h3 class="ara-baslik" style="margin-top:0">Ofis listeleri</h3><div class="izgara">' +
    raporKart('edeksik', '📒', 'E-Defter eksik', e.eksik.length, 'kirmizi', e.son ? AYLAR_UZUN[e.son - 1] + ' dahil' : '') +
    raporKart('edonaysiz', '⏳', 'GİB onayı bekleyen', onaysiz.length, 'amber', 'E-Defter') +
    raporKart('kdvsorun', '💰', 'KDV sorunlu', kdvSorun.length, 'kirmizi', 'kontrol sonucu') +
    raporKart('kdvbekleyen', '✍', 'KDV onay bekleyen', kdvBek.length, 'amber', 'mali müşavir') +
    raporKart('gecsorun', '🧾', 'Geçici vergi sorunlu', gecSorun.length, 'kirmizi', 'hata / uyarı') +
    raporKart('edozet', '📈', 'E-Defter özeti', e.onayli || 0, 'yesil', e.son ? AYLAR_UZUN[e.son - 1] + ' onaylı' : '') + '</div>';
  var q = trK(D.rAra), fl = firmaListesi().filter(function (f) { return !q || trK(f.ad + ' ' + f.vkn).indexOf(q) >= 0; });
  h += '<h3 class="ara-baslik">Firma karnesi</h3><div class="arac">' + araKutu('rAra', 'Firma ya da VKN ara') + '</div>';
  h += '<div class="kart liste">' + fl.slice(0, 80).map(function (f) {
    return '<div class="satir dokun" data-karne="' + esc(f.ad) + '" data-vkn="' + esc(f.vkn) + '"><div class="avatar">' + bas(f.ad) + '</div><div class="govde">' +
      '<div class="ad">' + esc(f.ad) + '</div><div class="ac">' + (f.vkn ? 'VKN ' + esc(f.vkn) : '&nbsp;') + '</div></div><div class="sag">›</div></div>';
  }).join('') + (fl.length > 80 ? '<div class="bos" style="padding:10px">… ' + (fl.length - 80) + ' firma daha</div>' : '') + '</div>';
  return h;
}
function raporKart(id, simge, ad, n, renk, alt) {
  return '<div class="sayac ' + (n ? renk : '') + ' dokun" data-rapor="' + id + '"><b>' + n + '</b><small>' + simge + ' ' + ad + '</small>' +
    (alt ? '<small class="alt2">' + esc(alt) + '</small>' : '') + '</div>';
}
function raporSayfa(id) {
  var e = edOzet() || { eksik: [], son: 0 }, kk = kontrolKayitlari(), baslik = '', satirlar = [], metin = [];
  if (id === 'edeksik') {
    baslik = 'E-Defter eksik firmalar';
    e.eksik.sort(function (a, b) { return edAdi(a[0]).localeCompare(edAdi(b[0]), 'tr'); }).forEach(function (x) {
      var ay = x[1].map(function (a) { return AYLAR[a - 1]; }).join(', ');
      satirlar.push(['kirmizi', edAdi(x[0]), 'VKN ' + x[0].v + ' • eksik: ' + ay]); metin.push('• ' + edAdi(x[0]) + ' — eksik: ' + ay);
    });
  } else if (id === 'edonaysiz') {
    baslik = 'GİB onayı bekleyen E-Defterler';
    ((D.ed && D.ed.firmalar) || []).forEach(function (f) {
      var a = []; for (var m in f.m) if (f.m[m].s === 1) a.push(AYLAR[m - 1]);
      if (a.length) { satirlar.push(['amber', edAdi(f), 'VKN ' + f.v + ' • ' + a.join(', ')]); metin.push('• ' + edAdi(f) + ' — ' + a.join(', ')); }
    });
  } else if (id === 'edozet') {
    baslik = 'E-Defter özeti ' + D.yil;
    for (var a = 1; a <= (e.son || 0); a++) {
      var on = 0, bk = 0, yk = 0;
      ((D.ed && D.ed.firmalar) || []).forEach(function (f) { var x = f.m[a]; if (x && x.s === 2) on++; else if (x && x.s === 1) bk++; else yk++; });
      satirlar.push([yk ? 'amber' : 'yesil', AYLAR_UZUN[a - 1], on + ' onaylı • ' + bk + ' onay bekliyor • ' + yk + ' yok']);
      metin.push(AYLAR_UZUN[a - 1] + ': ' + on + ' onaylı, ' + bk + ' bekliyor, ' + yk + ' yok');
    }
  } else {
    var f = { kdvsorun: function (k) { return k.tur === 'kdv' && k.renk !== 'yesil'; },
              kdvbekleyen: function (k) { return k.tur === 'kdv' && (!k.kontrol || k.kontrol === 'Bekliyor'); },
              gecsorun: function (k) { return k.tur === 'gecici' && k.renk !== 'yesil'; } }[id];
    baslik = { kdvsorun: 'KDV kontrolü sorunlu firmalar', kdvbekleyen: 'KDV onayı bekleyenler', gecsorun: 'Geçici vergi sorunlu firmalar' }[id];
    kk.filter(f).forEach(function (k) {
      satirlar.push([k.renk, k.firma, donemAd(k.donem) + ' • ' + String(k.ozet || '').slice(0, 120), k.anahtar]);
      metin.push('• ' + k.firma + ' (' + donemAd(k.donem) + ')' + (k.ozet ? ' — ' + String(k.ozet).slice(0, 100) : ''));
    });
  }
  var h = '<div class="tutamak"></div><div class="baslik-satir"><h2>' + esc(baslik) + '</h2><button class="btn kucuk" id="rp-paylas">⤴ Paylaş</button></div>' +
    '<div class="ac soluk">' + satirlar.length + ' kayıt • ' + esc(once((D.kon && D.kon.saat) || (D.ed && D.ed.saat))) + '</div>' +
    (satirlar.length ? '<div class="liste">' + satirlar.map(function (s) {
      return '<div class="satir' + (s[3] ? ' dokun" data-kontrol="' + esc(s[3]) : '') + '"><span class="serit ' + s[0] + '"></span><div class="govde"><div class="ad">' + esc(s[1]) + '</div><div class="ac">' + esc(s[2]) + '</div></div></div>';
    }).join('') + '</div>' : '<div class="bos">✔ Liste boş.</div>');
  sayfaAc(h);
  raporSayfa.metin = baslik + ' (' + new Date().toLocaleDateString('tr-TR') + ')\n\n' + (metin.join('\n') || 'Kayıt yok.') + '\n\n— ESUM Cep';
}
function karneSayfa(ad, vkn) {
  var f = ((D.ed && D.ed.firmalar) || []).filter(function (x) { return (vkn && x.v === vkn) || firmaAyni(x.a, ad); })[0];
  var h = '<div class="tutamak"></div><h2>' + esc(ad) + '</h2><div class="ac soluk">' + (f ? 'VKN ' + esc(f.v) + (f.b ? ' • ' + esc(f.b) + ' berat' : '') : 'Firma karnesi') + '</div>';
  var son = (edOzet() || {}).son || 0;
  if (f) {
    h += '<h3 class="ara-baslik">E-Defter ' + esc(D.ed.yil) + '</h3><div class="ay-buyuk">';
    for (var a = 1; a <= 12; a++) {
      var x = f.m[a], c = x && x.s ? 's' + x.s : (a <= son ? 'eksik' : '');
      var t = x && x.s === 2 ? '✔ Onaylı' : x && x.s === 1 ? '⏳ Onaysız' : (a <= son ? '✖ Yok' : '');
      h += '<div class="ay ' + c + '">' + AYLAR[a - 1] + '<small>' + t + '</small></div>';
    }
    h += '</div>';
  }
  var kk = kontrolKayitlari().filter(function (k) { return firmaAyni(k.firma, ad); });
  h += '<h3 class="ara-baslik">Kontroller</h3>' + (kk.length ? '<div class="liste">' + kk.map(kontrolSatir).join('') + '</div>' : '<div class="ac soluk">Kontrol kaydı yok.</div>');
  var bl = tumBelgeler().filter(function (b) { return (vkn && b.vkn === vkn) || firmaAyni(b.firma, ad); })
    .sort(function (a, b) { return String(b.donem).localeCompare(String(a.donem)); });
  h += '<h3 class="ara-baslik">Belgeler</h3>' + (bl.length ? bl.slice(0, 40).map(belgeDugme).join('') : '<div class="ac soluk">Belge yok.</div>');
  sayfaAc(h);
}

// ---- DIGER (lisans talepleri, cihazlar, akis)
function ekranDiger() {
  var o = D.ozet; if (!o) return veriYok();
  var h = cipler('dAlt', [['talep', 'Lisans talepleri', o.talepler.length], ['cihaz', 'Cihazlar', o.cihazlar.length], ['akis', 'Akış'], ['bildirim', 'Geri bildirim']]);
  if (D.dAlt === 'talep') {
    h += o.talepler.length ? '<div class="kart liste">' + o.talepler.map(function (t) {
      return '<div class="satir"><span class="serit amber"></span><div class="govde"><div class="ad">' + esc(t[2] || t[1]) + '</div>' +
        '<div class="ac">' + esc(t[3]) + ' • ' + esc(once(t[0])) + '</div><div class="ac kod">' + esc(t[1]) + '</div>' + (t[4] ? '<div class="ac">“' + esc(t[4]) + '”</div>' : '') +
        '<div class="dugmeler"><button class="btn ana kucuk" data-onay="' + esc(t[1]) + '">✔ Onayla</button><button class="btn kucuk" data-red="' + esc(t[1]) + '">Reddet</button></div></div></div>';
    }).join('') + '</div>' : '<div class="bos">✔ Bekleyen lisans talebi yok.</div>';
    h += '<div class="ac soluk" style="padding:4px 6px">Telefondan yalnızca normal lisans verilir; yönetici lisansı yalnız panelden verilir.</div>';
  } else if (D.dAlt === 'cihaz') {
    var gr = {};
    o.cihazlar.slice().sort(function (a, b) { return (tarih(b[5]) || 0) - (tarih(a[5]) || 0); })
      .forEach(function (c) { var g = c[7] || 'DAĞDELEN MÜŞAVİRLİK'; (gr[g] = gr[g] || []).push(c); });
    Object.keys(gr).sort().forEach(function (g) {
      h += '<div class="kart liste"><h3>🏢 ' + esc(g) + ' <span class="sag">' + gr[g].length + '</span></h3>' + gr[g].map(function (c) {
        var t = tarih(c[5]), dk = t ? (Date.now() - t) / 60000 : 1e9;
        var rk = c[6] === 'İptal' ? 'kirmizi' : dk < 15 ? 'yesil' : dk < 1440 ? 'amber' : '';
        var dr = c[6] === 'İptal' ? 'Kapalı' : dk < 15 ? 'Açık' : once(c[5]);
        return '<div class="satir"><div class="avatar">' + bas(c[2]) + '</div><div class="govde"><div class="ad">' + esc(c[2] || c[0]) + '</div>' +
          '<div class="ac">' + esc(c[3]) + ' • ' + esc(c[1]) + '</div><div class="ac">' +
          (c[8] ? '<span class="hap ' + (/Yönetici/.test(c[8]) ? 'mavi' : 'yesil') + '">' + esc(c[8]) + '</span>' : '<span class="hap kirmizi">Lisans yok</span>') +
          '<span class="hap">' + esc(c[4]) + '</span></div></div><div class="sag"><span class="nokta ' + rk + '"></span> ' + esc(dr) + '</div></div>';
      }).join('') + '</div>';
    });
  } else if (D.dAlt === 'akis') {
    h += '<div class="arac">' + araKutu('akAra', 'Firma, bilgisayar, işlem ara') + cipler('akSuz', [['hepsi', 'Tümü'], ['hata', 'Hatalar'], ['uyari', 'Uyarılar']]) + '</div>';
    var q = trK(D.akAra), l = o.hareketler.filter(function (r) {
      if (D.akSuz === 'hata' && seviyeRenk(r[5]) !== 'kirmizi') return false;
      if (D.akSuz === 'uyari' && seviyeRenk(r[5]) !== 'amber') return false;
      return !q || trK(r.join(' ')).indexOf(q) >= 0;
    });
    h += l.length ? '<div class="kart liste">' + l.slice(0, D.akSay).map(function (r) {
      return '<div class="satir"><span class="nokta ' + seviyeRenk(r[5]) + '"></span><div class="govde"><div class="ad">' + esc(r[8] || r[4]) + '</div>' +
        '<div class="ac">' + esc(r[2] || r[1]) + (r[6] ? ' • ' + esc(r[6]) : '') + (r[7] ? ' • ' + esc(r[7]) : '') + '</div></div><div class="sag">' + esc(once(r[0])) + '</div></div>';
    }).join('') + '</div>' + (l.length > D.akSay ? '<button class="btn devami" id="devami">Daha fazla göster</button>' : '') : '<div class="bos">Kayıt yok.</div>';
  } else {
    var bl = o.bildirim || [];
    h += bl.length ? '<div class="kart liste">' + bl.map(function (b) {
      var acik = !/kapand|çözüld|tamam/i.test(b[8] || '');
      return '<div class="satir"><span class="nokta ' + (acik ? 'amber' : 'yesil') + '"></span><div class="govde"><div class="ad">' + esc(b[5]) + (b[6] ? ' • ' + esc(b[6]) : '') + '</div>' +
        '<div class="ac" style="white-space:pre-wrap">' + esc(b[7]) + '</div><div class="ac">' + esc(b[4]) + ' • ' + esc(b[2]) + ' <span class="hap ' + (acik ? 'amber' : 'yesil') + '">' + esc(b[8] || 'Yeni') + '</span></div>' +
        (b[9] ? '<div class="ac mavi-y">↳ ' + esc(b[9]) + '</div>' : '') + '</div><div class="sag">' + esc(once(b[1])) + '</div></div>';
    }).join('') + '</div>' : '<div class="bos">Geri bildirim yok.</div>';
  }
  h += '<button class="btn devami" id="cikis">Bu telefondan çıkış yap</button>';
  return h;
}
function onaySayfa(cihaz) {
  var t = ((D.ozet && D.ozet.talepler) || []).filter(function (x) { return x[1] === cihaz; })[0]; if (!t) return;
  var ofisler = (D.ozet.ofisler && D.ozet.ofisler.length) ? D.ozet.ofisler : ['DAĞDELEN MÜŞAVİRLİK'];
  var yil = new Date(); yil.setFullYear(yil.getFullYear() + 1);
  var h = '<div class="tutamak"></div><h2>Lisans onayı</h2><div class="ac soluk">' + esc(t[2]) + ' • ' + esc(t[3]) + '</div><div class="ac kod">' + esc(cihaz) + '</div>' +
    '<label class="etk">Müşteri adı</label><input id="l-musteri" value="' + esc(trB(t[3] || '')) + '">' +
    '<label class="etk">Ofis</label><select id="l-ofis">' + ofisler.map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select>' +
    '<label class="etk">Süre</label><select id="l-sure"><option value="">Süresiz</option><option value="' + yil.toISOString().slice(0, 10) + '">1 yıl (' + yil.toLocaleDateString('tr-TR') + ')</option><option value="tarih">Tarih seç…</option></select>' +
    '<input id="l-tarih" type="date" class="gizli">' +
    '<div class="ac soluk" style="margin:10px 0">Normal lisans verilir (yönetici değil). Lisans bilgisayara kendiliğinden iner.</div>' +
    '<button class="btn ana devami" id="l-onay" data-cihaz="' + esc(cihaz) + '">✔ Lisansı onayla</button><div id="l-hata" class="hata"></div>';
  sayfaAc(h);
}
function lisansOnayla(btn) {
  var cihaz = btn.dataset.cihaz, mus = $('#l-musteri').value.trim(), ofis = $('#l-ofis').value, sure = $('#l-sure').value;
  if (sure === 'tarih') sure = $('#l-tarih').value;
  if (!mus) { $('#l-hata').textContent = 'Müşteri adı girin.'; return; }
  if (!confirm(mus + ' (' + ofis + ') için lisans onaylansın mı?')) return;
  btn.disabled = true; btn.textContent = 'Onaylanıyor…';
  oturumlu('cep_lisans_onay', { cihaz: cihaz, musteri: mus, ofis: ofis, bitis: sure }).then(function () {
    bildir('✔ Lisans onaylandı: ' + mus); history.back();
    D.ozet.talepler = D.ozet.talepler.filter(function (x) { return x[1] !== cihaz; }); yaz('cep_ozet', D.ozet); ciz(); durumYaz();
    setTimeout(function () { guncelle(true); }, 800);
  }).catch(function (e) { $('#l-hata').textContent = e.message; btn.disabled = false; btn.textContent = '✔ Lisansı onayla'; });
}
function talepReddet(cihaz) {
  if (!confirm('Bu lisans talebi reddedilsin mi?')) return;
  oturumlu('cep_talep_reddet', { cihaz: cihaz }).then(function () {
    bildir('Talep reddedildi.');
    D.ozet.talepler = D.ozet.talepler.filter(function (x) { return x[1] !== cihaz; }); yaz('cep_ozet', D.ozet); ciz(); durumYaz();
  }).catch(function (e) { bildir(e.message); });
}

// ------------------------------------------------------------------ alt sayfa + belge acma
function sayfaAc(h) {
  var s = $('#sayfa'), acik = !s.classList.contains('gizli');
  s.innerHTML = h; s.scrollTop = 0; s.classList.remove('gizli'); $('#perde').classList.remove('gizli');
  if (!acik) history.pushState({ s: 1 }, ''); else history.replaceState({ s: 1 }, '');
}
function sayfaKapat() { $('#sayfa').classList.add('gizli'); $('#perde').classList.add('gizli'); }
window.addEventListener('popstate', function () { if (!$('#sayfa').classList.contains('gizli')) sayfaKapat(); });

var MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
             zip: 'application/zip', xml: 'application/xml', html: 'text/html' };
function belgeAc(dugme) {
  var id = dugme.dataset.belge, kaynak = dugme.dataset.kaynak, ad = dugme.dataset.ad || 'belge';
  var uz = (/\.([a-z0-9]+)$/i.exec(ad) || [, 'pdf'])[1].toLowerCase(), mime = MIME[uz] || 'application/octet-stream';
  var eski = dugme.innerHTML, parcalar = [], basl = 0, ac = $('.ac', dugme);
  dugme.disabled = true;
  function sonraki() {
    ac.textContent = 'İndiriliyor… ' + (basl ? boyut(basl) : '');
    return oturumlu(kaynak === 'edefter' ? 'cep_indir' : 'cep_arsiv_indir', { id: id, bas: basl }).then(function (j) {
      var ikili = atob(j.veri), u = new Uint8Array(ikili.length);
      for (var i = 0; i < ikili.length; i++) u[i] = ikili.charCodeAt(i);
      parcalar.push(u); basl += u.length;
      if (basl < j.toplam && u.length) return sonraki();
    });
  }
  sonraki().then(function () {
    var blob = new Blob(parcalar, { type: mime });
    var adi = ad.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/\.[a-z0-9]+$/i.test(adi)) adi += '.' + uz;
    var file = null; try { file = new File([blob], adi, { type: mime }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: adi }).catch(function () {});
    }
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = adi; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }).catch(function (e) { bildir(e.message); })
    .then(function () { dugme.disabled = false; dugme.innerHTML = eski; });
}
function metinPaylas(metin) {
  if (navigator.share) { navigator.share({ text: metin }).catch(function () {}); return; }
  try { navigator.clipboard.writeText(metin); bildir('Liste kopyalandı.'); } catch (e) { bildir('Paylaşılamadı.'); }
}

// ------------------------------------------------------------------ olaylar
document.addEventListener('click', function (e) {
  var t = e.target.closest('button, [data-kontrol], [data-karne], [data-rapor], [data-bfirma]'); if (!t) return;
  if (t.dataset.bfirma) { belgeFirmaSayfa(t.dataset.bfirma); return; }
  if (t.classList.contains('sek')) { D.sekme = t.dataset.s; localStorage.setItem('cep_sekme', D.sekme); ciz.odak = false; ciz(); return; }
  if (t.id === 'yenile') { guncelle(true); return; }
  if (t.id === 'g-btn') { giris(); return; }
  if (t.id === 'cikis') { if (confirm('Bu telefondan çıkış yapılsın mı?')) cikis(); return; }
  if (t.id === 'devami') { D.akSay += 100; ciz(); return; }
  if (t.id === 'rp-paylas') { metinPaylas(raporSayfa.metin || ''); return; }
  if (t.id === 'l-onay') { lisansOnayla(t); return; }
  if (t.dataset.cip) { D[t.dataset.cip] = t.dataset.v; if (t.dataset.cip === 'akSuz') D.akSay = 60; ciz.odak = false; ciz(); return; }
  if (t.dataset.belge) { belgeAc(t); return; }
  if (t.dataset.kontrol) { kontrolSayfa(t.dataset.kontrol); return; }
  if (t.dataset.karne) { karneSayfa(t.dataset.karne, t.dataset.vkn); return; }
  if (t.dataset.rapor) { raporSayfa(t.dataset.rapor); return; }
  if (t.dataset.onay) { onaySayfa(t.dataset.onay); return; }
  if (t.dataset.red) { talepReddet(t.dataset.red); return; }
});
document.addEventListener('change', function (e) {
  if (e.target.id === 'l-sure') $('#l-tarih').classList.toggle('gizli', e.target.value !== 'tarih');
});
$('#perde').addEventListener('click', function () { history.back(); });
document.addEventListener('input', function (e) {
  var a = e.target.dataset && e.target.dataset.ara; if (!a) return;
  D[a] = e.target.value; if (a === 'akAra') D.akSay = 60;
  ciz.odak = true; clearTimeout(ciz.t); ciz.t = setTimeout(ciz, 150);
});
$('#g-sifre').addEventListener('keydown', function (e) { if (e.key === 'Enter') giris(); });
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && localStorage.getItem('cep_oturum')) {
    var t = D.kon && tarih(D.kon.saat);
    if (!t || Date.now() - t > 60000) guncelle();
  }
});
window.addEventListener('online', function () { guncelle(); });
setInterval(durumYaz, 30000);

// ------------------------------------------------------------------ basla
if ('serviceWorker' in navigator) {
  var eskiSw = !!navigator.serviceWorker.controller;   // yeni surum yuklenince bir kez kendini yeniler
  navigator.serviceWorker.addEventListener('controllerchange', function () { if (eskiSw && !cikis.yenilendi) { cikis.yenilendi = 1; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(function (r) { r.update(); }).catch(function () {});
}
if (localStorage.getItem('cep_oturum')) { uygGoster(); guncelle(); } else girisGoster();
