/* ESUM Cep — yonetim panelinin telefon uygulamasi: KDV kontrol sonuclari, defter berat PDF'leri, lisans onayi.
 * Acilista son veriler telefondan aninda gosterilir, guncel veri arkadan gelir (WhatsApp gibi).
 * Luca'ya / GIB'e hicbir sey yazmaz. Sifre saklanmaz; yalniz oturum anahtari saklanir. */
'use strict';
var API = 'https://script.google.com/macros/s/AKfycbyKBlKe9EtHGAn8C7x8X6d3yeU2SH3cbSEw92y_fLYcGcwrg_AyHUHC2hse15gOQK1H/exec';
var AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
var AYLAR_UZUN = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
var SEKMELER = { kdv: 'KDV Kontrol', isler: 'Biriken İşler', bulten: 'Bülten ve Mevzuat', berat: 'Defter Berat', tebligat: 'e-Tebligat', gelen: 'Gelen Bildirimler', lisans: 'Lisans' };

var D = {
  sekme: SEKMELER[localStorage.getItem('cep_sekme')] ? localStorage.getItem('cep_sekme') : 'kdv',
  ozet: oku('cep_ozet'), ed: oku('cep_ed'), kon: oku('cep_kon'), bel: oku('cep_bel'), bul: oku('cep_bul'), isl: oku('cep_isl'), iSuz: 'acik', teb: oku('cep_teb'), tSuz: 'onemli', gel: oku('cep_gel'), gSuz: 'acik',
  bSuz: 'bugun', bGorulen: oku('cep_bgorulen') || {}, bKay: '',
  yil: String(new Date().getFullYear()), yukleniyor: 0,
  kSuz: 'sorunlu', kAra: '', kDonemler: oku('cep_kdonemler'), kYillar: oku('cep_kyillar'), eSuz: 'hepsi', eAra: '',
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
    return oturumlu(tur, ek).then(function (j) {
      D[alan] = j; yaz(ad, j);
      if (tur === 'cep_ozet' && j.rol) localStorage.setItem('cep_rol', j.rol);
    }).catch(function (e) { hata = hata || e; });
  }
  return Promise.all([
    al('cep_kontrol', y, 'cep_kon', 'kon'), al('cep_belge', y, 'cep_bel', 'bel'),
    al('cep_ozet', y, 'cep_ozet', 'ozet'), al('cep_edefter', { yil: D.yil, yenile: !!zorla }, 'cep_ed', 'ed'),
    al('cep_bulten', y, 'cep_bul', 'bul'), al('cep_is_liste', {}, 'cep_isl', 'isl'), al('cep_tebligat_liste', {}, 'cep_teb', 'teb')
  ]).then(function () { if (hata) bildir(hata.message || 'Güncellenemedi'); D.yukleniyor--; D.davet = null; ciz(); durumYaz(); });
}
function durumYaz() {
  var d = $('#durum'), y = $('#yenile');
  if (D.yukleniyor > 0) { d.textContent = 'Güncelleniyor…'; d.classList.add('calisiyor'); y.classList.add('donuyor'); return; }
  d.classList.remove('calisiyor'); y.classList.remove('donuyor');
  var s = (D.kon && D.kon.saat) || (D.ozet && D.ozet.saat);
  d.textContent = s ? 'Son güncelleme: ' + once(s) + (navigator.onLine ? '' : ' • çevrimdışı') : 'Henüz veri yok';
  var n = (D.ozet && D.ozet.talepler ? D.ozet.talepler.length : 0) + ((D.ozet && D.ozet.erisim) || 0), r = $('#rozet');
  r.textContent = n; r.classList.toggle('gizli', !n);
  var b = bultenYeni().length, rb = $('#rozet-b');
  if (rb) { rb.textContent = b; rb.classList.toggle('gizli', !b); }
  var ni = isAcik().length + isListe().reduce(function (t, x) { return t + (x.durum === 'Tamamlandı' ? isOkunmamis(x) : 0); }, 0), ri = $('#rozet-i');
  if (ri) { ri.textContent = ni; ri.classList.toggle('gizli', !ni); }
  var nt = tebDikkat().length, rt = $('#rozet-t');
  if (rt) { rt.textContent = nt; rt.classList.toggle('gizli', !nt); }
  var ng = kisitli() ? 0 : gelenYeni(), rg = $('#rozet-g');
  if (rg) { rg.textContent = ng; rg.classList.toggle('gizli', !ng); }
}

// ------------------------------------------------------------------ giris / cikis
function girisGoster() { $('#giris').classList.remove('gizli'); $('#uyg').classList.add('gizli'); }
function uygGoster() { $('#giris').classList.add('gizli'); $('#uyg').classList.remove('gizli'); ciz(); durumYaz(); }
// Rol: 'yonetici' (panel sifresiyle girer) ya da 'kullanici' (kisiye ozel giris koduyla girer; Lisans sekmesi yok,
// panel de lisans islemlerini reddeder). Eski telefonlarda kayit yoksa yonetici sayilir.
function kisitli() { return localStorage.getItem('cep_rol') === 'kullanici'; }
// Giris ekrani uc halde: 'sifre' (yonetici panel sifresiyle girer), 'iste' (sifresi olmayan adini yazip erisim ister),
// 'bekle' (talep yoneticide; onaylaninca uygulama kendiliginden acilir — bilgisayar lisans talebi gibi).
function girisModu(m) {
  D.gMod = m; var s = $('#g-sifre'), ad = $('#g-ad'), btn = $('#g-btn');
  s.value = ''; $('#g-hata').textContent = '';
  s.classList.toggle('gizli', m !== 'sifre'); ad.classList.toggle('gizli', m === 'bekle');
  ad.placeholder = m === 'iste' ? 'Adınız soyadınız (ör. Ayşe Yılmaz)' : 'Bu telefonun adı (ör. Umut telefon)';
  btn.textContent = { sifre: 'Giriş', iste: 'Erişim iste', bekle: 'Şimdi kontrol et' }[m];
  $('#g-acik').textContent = {
    sifre: 'Yönetim panelinin şifresiyle bir kez giriş yapın. Şifre telefonda saklanmaz.',
    iste: 'Adınızı yazıp erişim isteyin. Yönetici telefonundan onaylayınca uygulama açılır.',
    bekle: '⏳ ' + (localStorage.getItem('cep_talep_ad') || '') + ' adına erişim talebi yöneticiye gitti. Onaylanınca uygulama kendiliğinden açılır.'
  }[m];
  $('#g-mod').textContent = { sifre: '📱 Şifrem yok, erişim iste', iste: '🔒 Panel şifresiyle gir', bekle: 'Talepten vazgeç' }[m];
  clearInterval(girisModu.z);
  if (m === 'bekle') girisModu.z = setInterval(function () { if (document.visibilityState === 'visible') talepKontrol(true); }, 8000);
}
function giris() {
  if (D.gMod === 'bekle') { talepKontrol(); return; }
  var sifre = $('#g-sifre').value.trim(), ad = $('#g-ad').value.trim(), btn = $('#g-btn'), eski = btn.textContent;
  if (D.gMod === 'iste') {
    if (ad.length < 2) { $('#g-hata').textContent = 'Adınızı yazın.'; return; }
    btn.disabled = true; btn.textContent = 'Gönderiliyor…'; $('#g-hata').textContent = '';
    istek({ tur: 'cep_erisim_iste', ad: ad }).then(function (j) {
      localStorage.setItem('cep_talep', j.talep); localStorage.setItem('cep_talep_ad', ad); girisModu('bekle');
    }).catch(function (e) { $('#g-hata').textContent = e.message; btn.textContent = eski; })
      .then(function () { btn.disabled = false; });
    return;
  }
  if (!sifre) { $('#g-hata').textContent = 'Şifre girin.'; return; }
  btn.disabled = true; btn.textContent = 'Giriş yapılıyor…'; $('#g-hata').textContent = '';
  istek({ tur: 'cep_giris', sifre: sifre, ad: ad || 'Telefon' }).then(function (j) {
    localStorage.setItem('cep_oturum', j.oturum); localStorage.setItem('cep_rol', j.rol || 'yonetici'); $('#g-sifre').value = '';
    uygGoster(); guncelle();
  }).catch(function (e) { $('#g-hata').textContent = e.message; })
    .then(function () { btn.disabled = false; btn.textContent = 'Giriş'; });
}
function talepBitir() { localStorage.removeItem('cep_talep'); localStorage.removeItem('cep_talep_ad'); clearInterval(girisModu.z); }
function talepKontrol(sessiz) {
  var tok = localStorage.getItem('cep_talep'); if (!tok || talepKontrol.c) return; talepKontrol.c = 1;
  if (!sessiz) $('#g-hata').textContent = 'Kontrol ediliyor…';
  istek({ tur: 'cep_erisim_durum', talep: tok }).then(function (j) {
    if (j.durum === 'onay') {
      talepBitir(); localStorage.setItem('cep_oturum', j.oturum); localStorage.setItem('cep_rol', 'kullanici');
      $('#g-hata').textContent = ''; uygGoster(); guncelle(); bildir('✔ Erişim onaylandı');
    } else if (j.durum === 'bekliyor') { if (!sessiz) $('#g-hata').textContent = 'Henüz onaylanmadı.'; }
    else { talepBitir(); girisModu('iste'); $('#g-hata').textContent = j.durum === 'red' ? 'Erişim talebiniz reddedildi.' : 'Talep bulunamadı; yeniden isteyin.'; }
  }).catch(function (e) { if (!sessiz) $('#g-hata').textContent = e.message; })
    .then(function () { talepKontrol.c = 0; });
}
function cikis(sessiz) {
  var tok = localStorage.getItem('cep_oturum');
  if (!sessiz && tok) oturumlu('cep_cikis').catch(function () {});
  ['cep_oturum', 'cep_rol', 'cep_ozet', 'cep_ed', 'cep_kon', 'cep_bel', 'cep_bul', 'cep_isl', 'cep_isgor', 'cep_gel'].forEach(function (k) { localStorage.removeItem(k); });
  D.ozet = D.ed = D.kon = D.bel = D.bul = D.davet = D.gel = null; D.detay = {}; girisGoster();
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
    if (!son || son > bitisAy(f) || son < basAy(f)) return;
    var x = f.m[son];
    if (x && x.s === 2) r.onayli++; else if (x && x.s === 1) r.onaysiz++; else r.yok++;
    var e = firmaEksik(f, son); if (e.length) r.eksik.push([f, e]);
  });
  return r;
}
// Berat yukleme suresi (TURMOB tablosu, 10 gun uzatilmis hali): ay + 4. ayin son gunu; gercek kisi (TCKN) 10'u,
// kurum 14'u. Aralik: kurumlar beyannamesi bir ay sonra (Nisan) verildiginden kurumlarda +5. ay.
// Suresi gelmemis ay eksik sayilmaz (gri); o ayi yukleyen firma yine yesil gorunur.
function vadeAy(f) {
  var yil = +((D.ed && D.ed.yil) || new Date().getFullYear()), bugun = new Date(), gun = mukellef(f) === 'gelir' ? 10 : 14;
  for (var a = 12; a >= 1; a--) {
    var son = new Date(yil, a - 1 + 4 + (a === 12 && gun === 14 ? 1 : 0), gun + 1);   // son gunun ertesi 00:00
    if (bugun >= son) return a;
  }
  return 0;
}
function firmaEksik(f, son) { var e = [], b = bitisAy(f); son = Math.min(son, vadeAy(f)); for (var a = basAy(f); a <= Math.min(son, b); a++) { var x = f.m[a]; if (!x || x.s === 0) e.push(a); } return e; }
// Firma bizden ayrildiysa panelde "bizdeki son ay" (YYYY-MM) tutulur; sonraki aylar eksik sayilmaz.
function bitisDonem(f) { var b = (D.ed && D.ed.bitis) || {}; var x = b[f.v]; return x ? String(x.d || x) : ''; }
function bitisAy(f) {               // bu yil icin sayilacak son ay (12 = surekli)
  var d = bitisDonem(f), m = /^(\d{4})-(\d{2})$/.exec(d); if (!m) return 12;
  var yil = +((D.ed && D.ed.yil) || new Date().getFullYear());
  return +m[1] < yil ? 0 : +m[1] > yil ? 12 : +m[2];
}
// Firma bize yil icinde geldiyse panelde "bizdeki ilk ay" (YYYY-MM) tutulur; onceki aylar eksik sayilmaz.
function basDonem(f) { var b = (D.ed && D.ed.baslangic) || {}; var x = b[f.v]; return x ? String(x.d || x) : ''; }
function basAy(f) {                 // bu yil icin sayilacak ilk ay (1 = yil basindan, 13 = bu yil hic)
  var d = basDonem(f), m = /^(\d{4})-(\d{2})$/.exec(d); if (!m) return 1;
  var yil = +((D.ed && D.ed.yil) || new Date().getFullYear());
  return +m[1] < yil ? 1 : +m[1] > yil ? 13 : +m[2];
}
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
  var kis = kisitli();
  if (D.sekme === 'gelen') D.sekme = 'tebligat';          // Gelen sekmesi kaldirildi (kullanici istegi)
  if (kis && D.sekme === 'lisans') D.sekme = 'kdv';
  document.querySelectorAll('.sek').forEach(function (b) {
    b.classList.toggle('secili', b.dataset.s === D.sekme);
    if (b.dataset.s === 'lisans' || b.dataset.s === 'gelen') b.classList.toggle('gizli', kis);
  });
  $('#baslik').textContent = SEKMELER[D.sekme];
  var m = $('#icerik'), ust = m.scrollTop, ayni = ciz.son === D.sekme;
  m.innerHTML = { kdv: ekranKontrol, isler: ekranIsler, bulten: ekranBulten, berat: ekranBerat, tebligat: ekranTebligat, gelen: ekranGelen, lisans: ekranLisans }[D.sekme]() +
    (kis && D.sekme === 'kdv' ? '<button class="btn devami" id="cikis">Bu telefondan çıkış yap</button>' : '');
  ciz.son = D.sekme; m.scrollTop = ayni ? ust : 0;
  if (D.sekme === 'bulten') bultenGoruldu();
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

// ---- SON GUN TAKVIMI (KDV ekraninin ustunde). Hafta sonuna denk gelen son gun pazartesiye kayar;
// resmi tatiller hesaba katilmaz.
function isGunu(d) { while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d; }
function tarihKisa(d) { return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear(); }
function sonGunler(bugun) {
  bugun = bugun || new Date(); bugun.setHours(0, 0, 0, 0);
  var l = [];
  function aylik(ad, gun) {           // donemi izleyen ayin <gun>'u
    for (var k = 0; k < 2; k++) {
      var d = isGunu(new Date(bugun.getFullYear(), bugun.getMonth() + k, gun));
      if (d >= bugun) { var p = new Date(d.getFullYear(), d.getMonth() - 1, 1); l.push({ ad: ad, donem: p, tarih: d }); return; }
    }
  }
  aylik('KDV beyannamesi', 28);
  aylik('Muhtasar ve prim hizmet', 26);
  // E-defter berati: ilgili ayi izleyen 3. ayin 10'u (gelir vergisi, TCKN) / 14'u (kurumlar, VKN)
  [['gelir', 'gelir vergisi', 10], ['kurum', 'kurumlar', 14]].forEach(function (t) {
    for (var k = 0; k < 2; k++) {
      var d = isGunu(new Date(bugun.getFullYear(), bugun.getMonth() + k, t[2]));
      if (d >= bugun) { l.push({ ad: 'E-defter beratı (' + t[1] + ')', donem: new Date(bugun.getFullYear(), bugun.getMonth() + k - 3, 1), tarih: d, berat: t[0] }); return; }
    }
  });
  // Gecici vergi: 1-3. donem, donemi izleyen 2. ayin 17'si; 30 gun kala gosterilir
  [[0, 4, 17], [1, 7, 17], [2, 10, 17]].forEach(function (g) {
    var d = isGunu(new Date(bugun.getFullYear(), g[1], g[2])), fark = (d - bugun) / 864e5;
    if (fark >= 0 && fark <= 30) l.push({ ad: 'Geçici vergi (' + (g[0] + 1) + '. dönem)', tarih: d });
  });
  l.forEach(function (x) { x.kalan = Math.round((x.tarih - bugun) / 864e5); });
  return l.sort(function (a, b) { return a.tarih - b.tarih; });
}
function mukellef(f) { return String(f.v || '').replace(/\D/g, '').length === 11 ? 'gelir' : 'kurum'; }  // TCKN = sahis
function beratDurumu(donem, tur) {    // o ay icin berati yuklenmemis / onay bekleyen firma sayisi (mukellef turune gore)
  if (!D.ed || !D.ed.firmalar || +D.ed.yil !== donem.getFullYear()) return null;
  var ay = donem.getMonth() + 1, r = { eksik: 0, bekleyen: 0 };
  D.ed.firmalar.forEach(function (f) {
    if (tur && mukellef(f) !== tur) return;
    if (ay > bitisAy(f) || ay < basAy(f)) return;     // firma o ay bizde degil (ayrildi / henuz gelmedi)
    var m = f.m[ay]; if (!m || !m.s) r.eksik++; else if (m.s === 1) r.bekleyen++;
  });
  return r;
}
function takvimKart() {
  // Yan yana kaydirilan kucuk kutucuklar: en yakin son gun solda; renk aciliyete gore
  var l = sonGunler();
  if (!l.length) return '';
  var kisa = function (x) {
    if (x.berat) return ['Berat', x.berat === 'kurum' ? 'Kurumlar' : 'Gelir vergisi'];
    if (/^KDV/.test(x.ad)) return ['KDV', 'Beyanname'];
    if (/^Muhtasar/.test(x.ad)) return ['Muhtasar', 'Prim hizmet'];
    var m = /\((\d)\./.exec(x.ad); return ['Geçici vergi', (m ? m[1] + '. dönem' : '')];
  };
  return '<div class="takvim2">' + l.map(function (x) {
    var renk = x.kalan <= 3 ? 'kirmizi' : x.kalan <= 7 ? 'amber' : 'sakin';
    var k = kisa(x), b = x.berat ? beratDurumu(x.donem, x.berat) : null;
    var gun = x.kalan === 0 ? 'BUGÜN' : x.kalan === 1 ? 'YARIN' : x.kalan + ' gün';
    var alt = b ? (b.eksik ? '<b class="kirmizi-y">' + b.eksik + ' eksik</b>' : '<span class="yesil-y">✔ tamam</span>') +
      (b.bekleyen ? ' <span class="amber-y">⏳' + b.bekleyen + '</span>' : '') : '';
    return '<div class="tk2 ' + renk + (x.berat ? ' dokun" data-takvim="berat' : '') + '">' +
      '<div class="tk2-gun">' + gun + '</div>' +
      '<div class="tk2-ad">' + esc(k[0]) + '</div>' +
      '<div class="tk2-alt">' + esc(k[1]) + (x.donem ? ' · ' + AYLAR_UZUN[x.donem.getMonth()].slice(0, 3) : '') + '</div>' +
      '<div class="tk2-tarih">' + x.tarih.getDate() + ' ' + AYLAR_UZUN[x.tarih.getMonth()].slice(0, 3) + (alt ? ' · ' + alt : '') + '</div></div>';
  }).join('') + '</div>';
}

// ---- KONTROL
function ekranKontrol() {
  if (!D.kon) return veriYok();
  var tum = kontrolKayitlari().filter(function (k) { return k.tur === 'kdv' && k.donem >= ILK_DONEM; }), q = trK(D.kAra);
  // Yil > Ay agaci (Kasim 2026'dan itibaren). Ay basligina dokununca firmalar acilir / kapanir; birden fazla ay acik kalabilir
  var bugun = new Date(), simdiki = bugun.getFullYear() + '-' + ('0' + (bugun.getMonth() + 1)).slice(-2);
  var aylar = {};
  for (var y = 2026, a = 11; ;) {          // Kasim 2026'dan bu aya kadar her ay listelenir (kontrol olmasa da)
    var dd = y + '-' + ('0' + a).slice(-2); if (dd > simdiki) break;
    aylar[dd] = 1;
    if (++a > 12) { a = 1; y++; }
  }
  tum.forEach(function (k) { aylar[k.donem] = 1; });
  var donemler = Object.keys(aylar).sort();
  var acik = D.kDonemler, acikYil = D.kYillar;
  if (!acik) { acik = []; for (var i = donemler.length - 1; i >= 0; i--) if (tum.some(function (k) { return k.donem === donemler[i]; })) { acik = [donemler[i]]; break; } }
  if (!acikYil) acikYil = acik.length ? [acik[0].slice(0, 4)] : [simdiki.slice(0, 4)];
  D.kDonemler = acik; D.kYillar = acikYil;
  var gorunen = tum.filter(function (k) { return acik.indexOf(k.donem) >= 0 && acikYil.indexOf(k.donem.slice(0, 4)) >= 0; });
  var say = { sorunlu: 0, bekleyen: 0 };
  gorunen.forEach(function (k) {
    if (k.renk !== 'yesil') say.sorunlu++;
    if (!k.kontrol || k.kontrol === 'Bekliyor') say.bekleyen++;
  });
  var suz = function (k) {
    if (q && trK(k.firma + ' ' + k.kisi).indexOf(q) < 0) return false;
    if (D.kSuz === 'sorunlu') return k.renk !== 'yesil';
    if (D.kSuz === 'bekleyen') return !k.kontrol || k.kontrol === 'Bekliyor';
    return true;
  };
  var h = bultenKart() + takvimKart() + '<div class="arac">' + araKutu('kAra', 'Firma ara') +
    cipler('kSuz', [['sorunlu', 'Sorunlu', say.sorunlu], ['bekleyen', 'Onay bekleyen', say.bekleyen], ['hepsi', 'Tümü', gorunen.length]]) + '</div>';
  var oncelik = { kirmizi: 0, amber: 1, yesil: 2 };       // her ayda once sorunlu, sonra uyari, sonra temiz
  var yillar = {}; donemler.forEach(function (d) { (yillar[d.slice(0, 4)] = yillar[d.slice(0, 4)] || []).push(d); });
  Object.keys(yillar).sort().forEach(function (yil) {
    var yAcik = acikYil.indexOf(yil) >= 0, yN = tum.filter(function (k) { return k.donem.slice(0, 4) === yil; }).length;
    h += '<button class="agac-yil" data-yil="' + yil + '"><b>' + yil + '</b><span class="ok' + (yAcik ? ' acik' : '') + '">⌄</span>' +
      '<span class="sag">' + yN + ' kontrol</span></button>';
    if (!yAcik) return;
    yillar[yil].forEach(function (d) {
      var dk = tum.filter(function (k) { return k.donem === d; }), rs = { kirmizi: 0, amber: 0, yesil: 0 };
      dk.forEach(function (k) { rs[k.renk]++; });
      var aAcik = acik.indexOf(d) >= 0;
      h += '<button class="agac-ay' + (aAcik ? ' acik' : '') + '" data-ay="' + d + '"><span class="ad">' + esc(AYLAR_UZUN[+d.slice(5) - 1]) + '</span>' +
        (dk.length ? '<span class="ozet"><i class="kirmizi-y">' + (rs.kirmizi ? '✖ ' + rs.kirmizi : '') + '</i><i class="amber-y">' + (rs.amber ? '! ' + rs.amber : '') +
          '</i><i class="yesil-y">' + (rs.yesil ? '✔ ' + rs.yesil : '') + '</i></span>' : '<span class="ozet soluk">—</span>') +
        '<span class="ok' + (aAcik ? ' acik' : '') + '">›</span></button>';
      if (!aAcik) return;
      var dl = dk.filter(suz).sort(function (a, b) { return (oncelik[a.renk] - oncelik[b.renk]) || a.firma.localeCompare(b.firma, 'tr'); });
      h += '<div class="agac-ic">' + (dl.length ? '<div class="ksat-liste">' + dl.map(kdvKart).join('') + '</div>' :
        '<div class="bos" style="padding:10px">' + (!dk.length ? 'Bu ay henüz kontrol yok.' : D.kSuz === 'sorunlu' ? '✔ Bu ayda sorunlu kontrol yok.' : 'Kayıt yok.') + '</div>') + '</div>';
    });
  });
  return h;
}
var ILK_DONEM = '2026-11';   // KDV ekrani Kasim 2026'dan itibaren
function agacAc(tur, v) {
  var alan = tur === 'yil' ? 'kYillar' : 'kDonemler', l = (D[alan] || []).slice();
  if (l.indexOf(v) >= 0) l.splice(l.indexOf(v), 1); else l.push(v);
  D[alan] = l; yaz(tur === 'yil' ? 'cep_kyillar' : 'cep_kdonemler', l);
  ciz.odak = false; ciz();
}
function kdvKart(k) {      // v10: ince liste satiri; ayrinti (PDF'ler, matrahlar) dokununca acilan sayfada
  var r = k.r, fark = sayi(r[16]), onay = k.kontrol && k.kontrol !== 'Bekliyor';
  var alt = [];
  if (+r[18]) alt.push('<span class="kirmizi-y">' + r[18] + ' kritik</span>');
  if (+r[17]) alt.push('<span class="amber-y">' + r[17] + ' sorun</span>');
  alt.push(onay ? '<span class="mavi-y">✔ ' + esc(k.kontrol) + '</span>' : 'Onay bekliyor');
  alt.push(esc(k.kisi));
  var pdf = kdvBelgeleri(k).filter(function (b) { return /\.pdf$/i.test(b.ad); }).length;
  return '<div class="ksat ' + k.renk + '" data-kontrol="' + esc(k.anahtar) + '">' +
    '<div class="ks-govde"><div class="ks-ad">' + esc(k.firma) + '</div>' +
    '<div class="ks-alt">' + alt.join(' · ') + '</div></div>' +
    '<div class="ks-sag"><b class="' + (fark ? 'kirmizi-y' : 'yesil-y') + '">' + para(r[16] || 0) + ' ₺</b>' +
    '<small>' + (pdf ? '📄 ' + pdf : 'PDF yok') + '</small></div><span class="ks-ok">›</span></div>';
}
function kontrolSatir(k) {
  var r = k.r, ek = '';
  if (k.tur === 'kdv') {
    if (+r[18]) ek += '<span class="hap kirmizi">' + r[18] + ' kritik</span>';
    if (+r[17]) ek += '<span class="hap amber">' + r[17] + ' sorun</span>';
    if (r[16] && sayi(r[16])) ek += '<span class="hap">KDV farkı ' + para(r[16]) + '</span>';
    ek += k.kontrol && k.kontrol !== 'Bekliyor' ? '<span class="hap mavi">' + esc(k.kontrol) + '</span>' : '<span class="hap">Onay bekliyor</span>';
    var np = kdvBelgeleri(k).filter(function (b) { return /\.pdf$/i.test(b.ad); }).length;
    if (np) ek += '<span class="hap mavi">📄 ' + np + ' PDF</span>';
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
// KDV kaydinin Drive arsivindeki dosyalari: once ayni firma adi, yoksa benzer ad; PDF'ler (Alis, Satis) once
function kdvBelgeleri(k) {
  var l = ((D.bel && D.bel.belgeler) || []).filter(function (r) { return String(r[1]).replace(/^'/, '') === k.donem; });
  var tam = l.filter(function (r) { return trB(r[0]).trim() === trB(k.firma).trim(); });
  if (!tam.length) tam = l.filter(function (r) { return firmaAyni(r[0], k.firma); });
  var sira = function (ad) { ad = trK(ad); return /alış faturaları/.test(ad) ? 0 : /satış faturaları/.test(ad) ? 1 : /\.pdf$/.test(ad) ? 2 : /kontrol_raporu/.test(ad) ? 3 : 4; };
  return tam.map(function (r) {
    return { kaynak: 'arsiv', firma: r[0], donem: k.donem, ad: r[2], boyut: r[3], kisi: r[4], zaman: r[5], id: r[6], tur: belgeTuru(r[2]) };
  }).sort(function (a, b) { return sira(a.ad) - sira(b.ad) || a.ad.localeCompare(b.ad, 'tr'); });
}
function kontrolSayfa(anahtar) {
  var k = kontrolBul(anahtar); if (!k) return;
  var r = k.r, h = '<div class="tutamak"></div><h2>' + esc(k.firma) + '</h2>' +
    '<div class="ac soluk"><span class="etiket ' + k.tur + '">' + (k.tur === 'kdv' ? 'KDV kontrol' : 'Geçici vergi kontrol') + '</span> ' +
    esc(donemAd(k.donem)) + ' • ' + esc(k.kisi) + ' • ' + esc(once(k.zaman)) + '</div>';
  if (k.tur === 'kdv') {
    var kb = kdvBelgeleri(k);
    h += '<h3 class="ara-baslik">Drive’daki faturalar ve raporlar</h3>' +
      (kb.length ? kb.map(belgeDugme).join('') : '<div class="ac soluk" style="padding:0 4px">Bu dönem için Drive’a dosya gönderilmemiş.</div>');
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

// ---- MESLEKI BULTEN (panel her sabah 07:00 Resmi Gazete / GIB / SGK'dan ofisi ilgilendirenleri suzer)
// Madde: 0 kimlik 1 tarih 2 kaynak 3 baslik 4 ozet 5 link 6 etiket 7 eklenme 8 yapilacak 9 ykim 10 tamam 11 tkim 12 not
function bugunStr() { return tarihKisa(new Date()); }
function bultenMaddeler() { return (D.bul && D.bul.maddeler) || []; }
function bultenBugun(r) { return String(r[7]).slice(0, 10) === bugunStr() || String(r[1]).replace(/^'/, '') === bugunStr(); }
function mevzuatMi(r) { return /Mevzuat$/.test(String(r[2])); }   // 'GİB Mevzuat' / 'SGK Mevzuat': ayri sekmede
function bListe(mev) { return bultenMaddeler().filter(function (r) { return mevzuatMi(r) === !!mev; }); }
function bultenYeni() { return bultenMaddeler().filter(function (r) { return bultenBugun(r) && !D.bGorulen[r[0]]; }); }
function bultenGoruldu() {
  var y = bultenYeni(); if (!y.length) return;
  var g = {}, sinir = Date.now() - 60 * 864e5;
  for (var k in D.bGorulen) if (D.bGorulen[k] > sinir) g[k] = D.bGorulen[k];
  y.forEach(function (r) { g[r[0]] = Date.now(); });
  D.bGorulen = g; yaz('cep_bgorulen', g);
  setTimeout(durumYaz, 0);
}
function bultenKart() {          // KDV ekraninin ustunde: bugunun bulteni (yeni madde varsa)
  var y = bultenYeni(); if (!y.length) return '';
  return '<div class="takvim bkart dokun" data-git="bulten"><div class="tk-baslik">📰 Bugünün mesleki bülteni <span class="sag">' + y.length + ' yeni ›</span></div>' +
    y.slice(0, 3).map(function (r) { return '<div class="tk-satir"><span class="bkay ' + bKayCls(r[2]) + '">' + esc(r[2]) + '</span><div class="govde"><div class="ad tek">' + esc(r[3]) + '</div></div></div>'; }).join('') +
    (y.length > 3 ? '<div class="ac soluk" style="padding:4px 0 8px">… ve ' + (y.length - 3) + ' madde daha</div>' : '') + '</div>';
}
function bKayCls(k) { return /gazete/i.test(k) ? 'rg' : /ismmmo|İsmmmo|İSMMMO/i.test(k) ? 'ism' : /gib|gİb/i.test(k) ? 'gib' : /sgk/i.test(k) ? 'sgk' : ''; }
function bKayUyar(r) {             // kaynak cipi: RG / GIB / SGK / ISMMMO / mevzuat
  var k = String(r[2]);
  if (!D.bKay) return true;
  if (D.bKay === 'mev') return mevzuatMi(r);
  if (D.bKay === 'RG') return /gazete/i.test(k);
  return k.indexOf(D.bKay) === 0;
}
function ekranBulten() {           // Bulten + mevzuat tek sayfada (Resmi Gazete, GIB, SGK, ISMMMO; izleme listesi)
  if (!D.bul) return veriYok();
  var l = bultenMaddeler(), q = trK(D.bAra || '');
  var say = { bugun: 0, aktif: 0, izle: 0, hepsi: l.length };
  l.forEach(function (r) { if (bultenBugun(r)) say.bugun++; if (r[8] && !r[10]) say.aktif++; if (izlenen(r).length) say.izle++; });
  if (D.bSuz === 'bugun' && !say.bugun && !bultenGoruldu.ilk) { bultenGoruldu.ilk = 1; if (say.aktif) D.bSuz = 'aktif'; }
  var g = l.filter(function (r) {
    if (q && trK(r[2] + ' ' + r[3] + ' ' + r[4] + ' ' + r[6]).indexOf(q) < 0) return false;
    if (!bKayUyar(r)) return false;
    if (D.bSuz === 'bugun') return bultenBugun(r);
    if (D.bSuz === 'aktif') return r[8] && !r[10];
    if (D.bSuz === 'izle') return izlenen(r).length > 0;
    return true;
  });
  function kutu(k, ik, ad, n, cls) {
    return '<button class="bs-kutu ' + cls + (D.bSuz === k ? ' secili' : '') + '" data-cip="bSuz" data-v="' + k + '">' +
      '<span class="bs-n">' + n + '</span><span class="bs-ad">' + ik + ' ' + ad + '</span></button>';
  }
  var h = '<div class="bs-serit dort">' + kutu('bugun', '🗞', 'Bugün', say.bugun, 'b') + kutu('aktif', '★', 'Yapılacak', say.aktif, 'y') +
    kutu('izle', '👁', 'İzlenen', say.izle, 'i') + kutu('hepsi', '🗂', '45 gün', say.hepsi, 'h') + '</div>';
  h += cipler('bKay', [['', 'Hepsi'], ['RG', 'RG'], ['GİB', 'GİB'], ['SGK', 'SGK'], ['İSMMMO', 'İSMMMO'], ['mev', '⚖ Mevzuat']]) +
    '<div class="bs-ara">' + araKutu('bAra', 'Ara (KDV, tebliğ, 5510, e-Fatura…)') + '</div>';
  if (D.bSuz === 'izle')
    h += '<div class="izle-kutu"><div class="izle-baslik">👁 İzleme listesi <span>ofis ortak • başlığında geçen madde işaretlenir</span></div><div class="izle-hap">' +
      izleListe().map(function (i) {
        return '<span class="izle-t" title="' + esc(i.k || '') + '">' + esc(i.t) + '<button data-izlesil="' + esc(i.t) + '" aria-label="Sil">×</button></span>';
      }).join('') + '<button class="izle-ekle" data-izleekle="1">＋ Ekle</button></div></div>';
  if (D.bul.son) h += '<div class="bs-tarama">🔄 Son tarama ' + esc(String(D.bul.son).split(' • ')[0]) + ' • Resmî Gazete, GİB, SGK, İSMMMO</div>';
  if (!g.length) return h + '<div class="bs-bos"><div class="bs-bos-ik">' + (D.bSuz === 'aktif' ? '✅' : D.bSuz === 'izle' ? '👁' : '☕') + '</div>' +
    (D.bSuz === 'bugun' ? 'Bugün yeni madde yok.' : D.bSuz === 'aktif' ? 'Yapılacak iş kalmadı.' :
     D.bSuz === 'izle' ? (izleListe().length ? 'İzlenen terimlere uyan madde yok.' : 'İzlemek istediğiniz mevzuatı ekleyin (ör. KDV Genel Uygulama Tebliği, 5510).') : 'Madde yok.') + '</div>';
  var son = '';
  g.sort(function (a, b) { return (a[10] ? 1 : 0) - (b[10] ? 1 : 0); });       // tamamlananlar gunun sonunda (sira tarihe gore korunur)
  g.sort(function (a, b) { return (tarih(String(b[1]).replace(/^'/, '')) || 0) - (tarih(String(a[1]).replace(/^'/, '')) || 0); });
  g.forEach(function (r) {
    var t = String(r[1]).replace(/^'/, '');
    if (t !== son) { son = t; h += '<div class="bgun"><span>' + esc(gunAdi(t)) + '</span></div>'; }
    h += bultenMadde(r);
  });
  return h;
}
// ---- MEVZUAT TAKIBI (GIB "yeni eklenen mevzuat" + SGK genelge/genel yazi; izleme listesi ofis ortak)
function izleListe() { return (D.bul && D.bul.izle) || []; }
function izlenen(r) {            // maddeye uyan izleme terimleri (listeye sonradan eklenen terim eski maddelere de uyar)
  var m = ' ' + trK(r[2] + ' ' + r[3] + ' ' + r[4] + ' ' + r[6]) + ' ';
  return izleListe().filter(function (i) {
    var t = trK(i.t).trim(); if (!t) return false;
    return /^\d+$/.test(t) ? new RegExp('(^|\\D)' + t + '(\\D|$)').test(m) : m.indexOf(t) >= 0;
  }).map(function (i) { return i.t; });
}
function izleDegis(islem, terim) {
  if (islem === 'ekle') {
    terim = prompt('İzlenecek mevzuat / kelime (ör. KDV Genel Uygulama Tebliği, 5510, e-Defter):', ''); if (terim === null) return;
    terim = terim.trim(); if (terim.length < 3) { bildir('En az 3 harf yazın.'); return; }
  } else if (!confirm('"' + terim + '" izleme listesinden çıkarılsın mı?')) return;
  oturumlu('cep_bulten_izle', { islem: islem, terim: terim }).then(function (j) {
    D.bul.izle = j.izle || []; yaz('cep_bul', D.bul); ciz.odak = false; ciz();
    bildir(islem === 'ekle' ? '✔ İzleniyor: ' + terim : 'Çıkarıldı: ' + terim);
  }).catch(function (e) { bildir(e.message || 'Kaydedilemedi'); });
}
function gunAdi(t) {
  var d = tarih(t); if (!d) return t;
  var b = new Date(); b.setHours(0, 0, 0, 0);
  var f = Math.round((b - d) / 864e5);
  var gun = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'][d.getDay()];
  return (f === 0 ? 'Bugün • ' : f === 1 ? 'Dün • ' : '') + d.getDate() + ' ' + AYLAR_UZUN[d.getMonth()] + ' ' + d.getFullYear() + ' ' + gun;
}
function bultenMadde(r) {
  var yap = !!r[8], tam = !!r[10];
  var et = String(r[6] || '').split(/,\s*/).filter(function (e) { return e && e !== r[2]; }).map(function (e) { return '<span class="hap">' + esc(e) + '</span>'; }).join(' ');
  var cls = bKayCls(r[2]), kisa = { rg: 'RG', gib: 'GİB', sgk: 'SGK', ism: 'İSM' }[cls] || String(r[2]).slice(0, 3);
  function kimSaat(s, ik) {
    var p = String(s || '').split(' • '); var ad = p[0].replace(/\s*\((Cep|ESUM)\)$/, '');
    var saat = (p[1] || '').replace(/^(\d\d\.\d\d)\.\d{4} (\d\d:\d\d).*$/, '$1 $2');
    return '<span class="bm-kim ' + ik + '">' + (ik === 'y' ? '★' : '✔') + ' ' + esc(ad) + (saat ? ' <i>' + esc(saat) + '</i>' : '') + '</span>';
  }
  var kim = (yap ? kimSaat(r[9], 'y') : '') + (tam ? kimSaat(r[11], 't') : '');
  var oz = r[4] && r[4] !== r[3] ? String(r[4]) : '';
  var iz = izlenen(r);
  if (iz.length) et = iz.filter(function (t) { return String(r[6]).indexOf('👁 ' + t) < 0; }).map(function (t) { return '<span class="hap izle">👁 ' + esc(t) + '</span>'; }).join(' ') + (et ? ' ' + et : '');
  return '<div class="bmadde ' + cls + (iz.length ? ' izlenen' : '') + (tam ? ' tamam' : yap ? ' yapilacak' : '') + '">' +
    '<div class="bm-gov">' +
      '<div class="bm-ikon ' + cls + '">' + esc(kisa) + '</div>' +
      '<div class="bm-ic">' +
        '<div class="bm-baslik">' + esc(r[3]) + '</div>' +
        (et ? '<div class="bm-ust">' + et + '</div>' : '') +
        (oz ? '<div class="bm-ozet" data-bozet="1">' + esc(oz) + '</div>' : '') +
        (r[12] ? '<div class="bm-not">📝 ' + esc(r[12]) + '</div>' : '') +
        (kim ? '<div class="bm-kimler">' + kim + '</div>' : '') +
      '</div>' +
    '</div>' +
    '<div class="bm-dug">' +
      '<button class="bdug' + (yap ? ' acik y' : '') + '" data-bisaret="yapilacak" data-k="' + esc(r[0]) + '"><b>★</b>' + (yap ? 'Yapılacak' : 'İlgili') + '</button>' +
      '<button class="bdug' + (tam ? ' acik t' : '') + '" data-bisaret="tamam" data-k="' + esc(r[0]) + '"><b>✔</b>Tamam</button>' +
      '<button class="bdug' + (r[12] ? ' acik n' : '') + '" data-bisaret="not" data-k="' + esc(r[0]) + '"><b>📝</b>Not</button>' +
      (r[5] ? '<a class="bdug" href="' + esc(r[5]) + '" target="_blank" rel="noopener"><b>↗</b>Kaynak</a>' : '') +
      (D.isl && D.isl.yetki ? '<button class="bdug" data-bulis="' + esc(r[0]) + '"><b>📋</b>İş ver</button>' : '') +
    '</div></div>';
}
document.addEventListener('click', function (e) {     // bulten: ozete dokununca tamami acilir / kapanir
  var oz = e.target.closest('[data-bozet]'); if (oz) oz.classList.toggle('acik');
});
function bultenIsaretle(btn) {
  var k = btn.dataset.k, alan = btn.dataset.bisaret;
  var r = bultenMaddeler().filter(function (x) { return x[0] === k; })[0]; if (!r) return;
  var deger, eski = r.slice();
  if (alan === 'not') {
    var n = prompt('Not (ofiste herkes görür):', r[12] || ''); if (n === null) return;
    deger = n.trim(); r[12] = deger;
  } else {
    var i = alan === 'yapilacak' ? 8 : 10;
    deger = !r[i]; r[i] = deger ? '✔' : ''; r[i + 1] = deger ? 'Bu telefon' : '';
    if (alan === 'tamam' && deger && !r[8]) { r[8] = '✔'; r[9] = 'Bu telefon'; }     // tamam = ilgilendiriyordu
  }
  yaz('cep_bul', D.bul); ciz.odak = false; ciz();
  oturumlu('cep_bulten_isaret', { kimlik: k, alan: alan, deger: deger }).then(function (j) {
    if (j && j.satir) { var s = j.satir; for (var a = 0; a < s.length; a++) r[a] = s[a]; yaz('cep_bul', D.bul); ciz(); }
  }).catch(function (e) {
    for (var a = 0; a < eski.length; a++) r[a] = eski[a]; yaz('cep_bul', D.bul); ciz(); bildir(e.message || 'Kaydedilemedi');
  });
}

// ---- DEFTER BERAT
function ekranBerat() {
  if (!D.ed || !D.ed.firmalar) return veriYok();
  var son = (edOzet() || {}).son || 0, q = trK(D.eAra), say = { hepsi: 0, eksik: 0, onaysiz: 0 };
  var l = D.ed.firmalar.map(function (f) {
    var on = false; for (var a in f.m) if (f.m[a].s === 1) on = true;
    var x = { f: f, eksik: firmaEksik(f, 12).length, onaysiz: on };
    say.hepsi++; if (x.eksik) say.eksik++; if (on) say.onaysiz++;
    return x;
  }).filter(function (x) {
    if (D.eSuz === 'eksik' && !x.eksik) return false;
    if (D.eSuz === 'onaysiz' && !x.onaysiz) return false;
    return !q || trK(edAdi(x.f) + ' ' + x.f.v).indexOf(q) >= 0;
  }).sort(function (a, b) { return edAdi(a.f).localeCompare(edAdi(b.f), 'tr'); });
  var h = '<div class="arac">' + araKutu('eAra', 'Firma ya da VKN ara') +
    cipler('eSuz', [['hepsi', 'Tümü', say.hepsi], ['eksik', 'Eksik ay', say.eksik], ['onaysiz', 'Onay bekleyen', say.onaysiz]]) + '</div>';
  if (!l.length) return h + '<div class="bos">Firma yok.</div>';
  return h + '<div class="kart liste">' + l.slice(0, 200).map(function (x) {
    var f = x.f, s = '', bt = bitisAy(f), bs = basAy(f), va = vadeAy(f);
    for (var a = 1; a <= 12; a++) {
      var m = f.m[a], c = m && m.s ? 's' + m.s : a > bt || a < bs ? 'bitti' : (a <= va ? 'eksik' : '');
      s += '<span class="ay ' + c + ((m && (m.p || []).length) ? ' dolu' : '') + '">' + AYLAR[a - 1][0] + '</span>';
    }
    var bd = bitisDonem(f), sd = basDonem(f);
    return '<div class="satir dokun" data-berat="' + esc(f.v) + '"><div class="govde"><div class="ad">' + esc(edAdi(f)) + '</div>' +
      '<div class="ac">VKN ' + esc(f.v) + (x.eksik ? ' • <span class="kirmizi-y">' + x.eksik + ' ay eksik</span>' : '') +
      (sd && bs > 1 ? ' • <span class="bitis-y">▶ ' + esc(donemAd(sd)) + ' itibarıyla bizde</span>' : '') +
      (bd ? ' • <span class="bitis-y">⏹ ' + esc(donemAd(bd)) + ' sonrası bizde değil</span>' : '') + '</div>' +
      '<div class="aylar">' + s + '</div></div><div class="sag">›</div></div>';
  }).join('') + '</div>' + (l.length > 200 ? '<div class="bos" style="padding:10px">' + (l.length - 200) + ' firma daha — aramayla bulun.</div>' : '');
}
function beratSayfa(vkn) {
  var f = ((D.ed && D.ed.firmalar) || []).filter(function (x) { return x.v === vkn; })[0]; if (!f) return;
  var son = (edOzet() || {}).son || 0;
  var h = '<div class="tutamak"></div><h2>' + esc(edAdi(f)) + '</h2><div class="ac soluk">VKN ' + esc(f.v) + ' • E-Defter ' + esc(D.ed.yil) + '</div>';
  // Bizdeki donem: ilk ay (yil icinde geldiyse) ve son ay (bizden ayrildiysa) — ofis ortak, panelde saklanir
  var bd = bitisDonem(f), sd = basDonem(f), yil = +D.ed.yil;
  var sec = '<option value="">Devam ediyor (bizde)</option>', secB = '<option value="">Önceden beri bizde</option>';
  [yil - 1, yil].forEach(function (y) {
    for (var a = 1; a <= 12; a++) {
      var d = y + '-' + ('0' + a).slice(-2);
      sec += '<option value="' + d + '"' + (d === bd ? ' selected' : '') + '>' + AYLAR_UZUN[a - 1] + ' ' + y + ' sonrası bizde değil</option>';
      secB += '<option value="' + d + '"' + (d === sd ? ' selected' : '') + '>' + AYLAR_UZUN[a - 1] + ' ' + y + ' itibarıyla bizde</option>';
    }
  });
  var bk = ((D.ed.bitis || {})[f.v] || {}).k, sk = ((D.ed.baslangic || {})[f.v] || {}).k;
  h += '<div class="bitis-kutu"><div class="bitis-baslik">📅 Firma bizde hangi aylarda?</div>' +
    '<div class="ac soluk">Bu aylar dışındaki beratlar eksik sayılmaz. Ofiste herkes görür.</div>' +
    '<label class="bitis-et">▶ Bizde başlangıç ayı</label>' +
    '<select id="bas-sec">' + secB + '</select>' +
    (sd && sk ? '<div class="ac soluk">Giren: ' + esc(String(sk)) + '</div>' : '') +
    '<label class="bitis-et">⏹ Firma bizden ayrıldı mı?</label>' +
    '<select id="bitis-sec" data-vkn="' + esc(f.v) + '">' + sec + '</select>' +
    (bd && bk ? '<div class="ac soluk">Giren: ' + esc(String(bk)) + '</div>' : '') +
    '<button class="btn ana" id="bitis-kaydet" data-vkn="' + esc(f.v) + '">Kaydet</button></div>';
  var bt = bitisAy(f), bs = basAy(f);
  var var_ = false;
  for (var a = 12; a >= 1; a--) {
    var m = f.m[a]; if (!m && (a > vadeAy(f) || a > bt || a < bs)) continue;
    var p = (m && m.p) || [];
    var hp = m && m.s === 2 ? '<span class="hap yesil">✔ Onaylı</span>' : m && m.s === 1 && m.e ? '<span class="hap amber">⚠ ' + (m.e === 'KB' ? 'Kebir' : 'Yevmiye') + ' beratı yok</span>' : m && m.s === 1 ? '<span class="hap amber">⏳ Onay bekliyor</span>' : '<span class="hap kirmizi">✖ Yok</span>';
    h += '<div class="ay-satir"><h3>' + AYLAR_UZUN[a - 1] + '</h3>' + hp + '</div>';
    h += p.length ? p.map(function (x) {
      return belgeDugme({ kaynak: 'edefter', firma: edAdi(f), donem: D.ed.yil + '-' + ('0' + a).slice(-2), ad: x[0], boyut: x[2], id: x[1], tur: 'berat' });
    }).join('') : '<div class="ac soluk" style="padding:0 4px">PDF yok.</div>';
    var_ = true;
  }
  if (!var_) h += '<div class="bos">Bu yıl için kayıt yok.</div>';
  sayfaAc(h);
}
function bitisKaydet(btn) {
  var vkn = btn.dataset.vkn, d = $('#bitis-sec').value, sb = $('#bas-sec').value;
  if (d && sb && sb > d) { bildir('Başlangıç ayı ayrılış ayından sonra olamaz'); return; }
  btn.disabled = true; btn.textContent = 'Kaydediliyor…';
  oturumlu('cep_berat_bitis', { vkn: vkn, donem: d, baslangic: sb }).then(function (j) {
    D.ed.bitis = j.bitis || {}; if (j.baslangic) D.ed.baslangic = j.baslangic; yaz('cep_ed', D.ed);
    bildir('✔ Kaydedildi' + (sb ? ' • ' + donemAd(sb) + ' öncesi' : '') + (d ? (sb ? ' ve ' : ' • ') + donemAd(d) + ' sonrası' : '') + (sb || d ? ' eksik sayılmayacak' : ''));
    ciz(); beratSayfa(vkn);
  }).catch(function (e) { btn.disabled = false; btn.textContent = 'Kaydet'; bildir(e.message || 'Kaydedilemedi'); });
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('#bitis-kaydet'); if (b) bitisKaydet(b);
});
function belgeDugme(b) {
  var pdf = /\.pdf$/i.test(b.ad);
  return '<button class="pdf" data-belge="' + esc(b.id) + '" data-kaynak="' + b.kaynak + '" data-ad="' + esc(b.ad) + '" data-baslik="' + esc(b.firma + ' • ' + donemAd(b.donem)) + '">' +
    '<span class="simge">' + TUR_SIMGE[b.tur] + '</span><span class="govde"><div class="ad">' + esc(b.ad) + '</div>' +
    '<div class="ac soluk tek">' + esc(donemAd(b.donem)) + ' • ' + TUR_AD[b.tur] + ' • ' + boyut(b.boyut) + '</div></span><span class="paylas">' + (pdf ? '👁' : '⤴') + '</span></button>';
}

// ---- LISANS
function ekranLisans() {
  var o = D.ozet; if (!o) return veriYok();
  var t = o.talepler || [];
  if (!D.davet) davetYukle();
  var h = telefonTalepKarti() + (t.length ? '<div class="kart liste"><h3>Bekleyen lisans talepleri <span class="sag">' + t.length + '</span></h3>' + t.map(function (t) {
    return '<div class="satir"><span class="serit amber"></span><div class="govde"><div class="ad">' + esc(t[2] || t[1]) + '</div>' +
      '<div class="ac">' + esc(t[3]) + ' • ' + esc(once(t[0])) + '</div><div class="ac kod">' + esc(t[1]) + '</div>' + (t[4] ? '<div class="ac">“' + esc(t[4]) + '”</div>' : '') +
      '<div class="dugmeler"><button class="btn ana kucuk" data-onay="' + esc(t[1]) + '">✔ Onayla</button><button class="btn kucuk" data-red="' + esc(t[1]) + '">Reddet</button></div></div></div>';
  }).join('') + '</div>' : '<div class="bos">✔ Bekleyen lisans talebi yok.</div>');
  h += '<div class="ac soluk" style="padding:4px 6px">Telefondan yalnızca normal lisans verilir; yönetici lisansı yalnız panelden verilir.</div>';
  // Yetkilendirme: Ofis KDV yetkisi (tum kullanicilarin KDV kontrollerini gorur ve onaylar)
  var tg = o.tumunuGoren || [], yon = o.yoneticiler || [], gr = {};
  (o.cihazlar || []).filter(function (c) { return c[6] !== 'İptal'; }).forEach(function (c) {
    var g = c[7] || 'DAĞDELEN MÜŞAVİRLİK'; (gr[g] = gr[g] || []).push(c);
  });
  h += '<h3 class="ara-baslik">Yetkilendirme — Ofis KDV yetkisi</h3>';
  Object.keys(gr).sort().forEach(function (g) {
    h += '<div class="kart liste"><h3>🏢 ' + esc(g) + '</h3>' + gr[g].sort(function (a, b) { return String(a[2]).localeCompare(String(b[2]), 'tr'); }).map(function (c) {
      var yn = yon.indexOf(c[0]) >= 0, var_ = yn || tg.indexOf(c[0]) >= 0;
      var dg = yn ? '<span class="hap mavi">Yönetici</span>' :
        '<button class="btn kucuk' + (var_ ? '' : ' ana') + '" data-yetki="' + esc(c[0]) + '" data-ver="' + (var_ ? '' : '1') + '" data-ad="' + esc((c[2] || c[0]) + ' / ' + g) + '">' + (var_ ? 'Kaldır' : '👁 Yetki ver') + '</button>';
      return '<div class="satir"><div class="avatar">' + bas(c[2]) + '</div><div class="govde"><div class="ad">' + esc(c[2] || c[0]) + '</div>' +
        '<div class="ac">' + esc(c[3]) + (c[1] ? ' • ' + esc(c[1]) : '') + '</div><div class="ac">' +
        (var_ ? '<span class="hap yesil">👁 Tüm ofisi görür</span>' : '<span class="hap">Sadece kendi kayıtları</span>') + '</div></div><div class="sag">' + dg + '</div></div>';
    }).join('') + '</div>';
  });
  h += '<div class="ac soluk" style="padding:4px 6px">Yetkili bilgisayar, ESUM\'da tüm kullanıcıların KDV kontrollerini görür ve onaylayabilir.</div>';
  h += davetBolumu();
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
function yetkiDegistir(btn) {
  var cihaz = btn.dataset.yetki, ver = !!btn.dataset.ver;
  if (!confirm(ver ? btn.dataset.ad + ' tüm kullanıcıların KDV kontrollerini görsün ve onaylayabilsin mi?' : btn.dataset.ad + ' için ofis KDV yetkisi kaldırılsın mı?')) return;
  btn.disabled = true;
  oturumlu('cep_yetki', { cihaz: cihaz, ver: ver }).then(function (j) {
    D.ozet.tumunuGoren = j.tumunuGoren || []; yaz('cep_ozet', D.ozet); ciz();
    bildir(ver ? '👁 Yetki verildi' : 'Yetki kaldırıldı');
  }).catch(function (e) { bildir(e.message); btn.disabled = false; });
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
window.addEventListener('popstate', function () {
  if (!$('#gorunum').classList.contains('gizli')) pdfKapat();
  else if (!$('#sayfa').classList.contains('gizli')) sayfaKapat();
});

var MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
             zip: 'application/zip', xml: 'application/xml', html: 'text/html' };
// Belge baytlari: once telefondaki onbellek, yoksa panelden 4 MB'lik parcalarla
var PDF_ONB = 'esum-cep-pdf';
function onbAnahtar(kaynak, id) { return new Request(location.pathname.replace(/[^/]*$/, '') + '__belge/' + kaynak + '/' + encodeURIComponent(id)); }
function belgeIndir(kaynak, id, ilerle) {
  var ck = window.caches ? caches.open(PDF_ONB) : Promise.reject();
  return ck.then(function (c) { return c.match(onbAnahtar(kaynak, id)); })
    .then(function (r) { if (!r) throw 0; return r.arrayBuffer().then(function (b) { return new Uint8Array(b); }); })
    .catch(function () {
      var parcalar = [], basl = 0;
      function sonraki() {
        ilerle(basl);
        return oturumlu(kaynak === 'edefter' ? 'cep_indir' : 'cep_arsiv_indir', { id: id, bas: basl }).then(function (j) {
          var ikili = atob(j.veri), u = new Uint8Array(ikili.length);
          for (var i = 0; i < ikili.length; i++) u[i] = ikili.charCodeAt(i);
          parcalar.push(u); basl += u.length;
          if (basl < j.toplam && u.length) return sonraki();
        });
      }
      return sonraki().then(function () {
        var t = new Uint8Array(basl), o = 0;
        parcalar.forEach(function (p) { t.set(p, o); o += p.length; });
        if (window.caches) caches.open(PDF_ONB).then(function (c) {
          return c.put(onbAnahtar(kaynak, id), new Response(t.slice())).then(function () { return c.keys(); })
            .then(function (ks) { ks.slice(0, Math.max(0, ks.length - 60)).forEach(function (k) { c.delete(k); }); });
        }).catch(function () {});
        return t;
      });
    });
}
function belgeAc(dugme) {
  var id = dugme.dataset.belge, kaynak = dugme.dataset.kaynak, ad = dugme.dataset.ad || 'belge';
  var uz = (/\.([a-z0-9]+)$/i.exec(ad) || [, 'pdf'])[1].toLowerCase();
  var eski = dugme.innerHTML, ac = $('.ac', dugme);
  dugme.disabled = true;
  belgeIndir(kaynak, id, function (b) { ac.textContent = 'Açılıyor… ' + (b ? boyut(b) : ''); }).then(function (u8) {
    if (uz === 'pdf') return pdfGoster(ad, dugme.dataset.baslik || '', u8);
    dosyaPaylas(ad, uz, u8);
  }).catch(function (e) { bildir(e.message || 'Açılamadı'); })
    .then(function () { dugme.disabled = false; dugme.innerHTML = eski; });
}
function dosyaPaylas(ad, uz, u8) {
  var mime = MIME[uz] || 'application/octet-stream', blob = new Blob([u8], { type: mime });
  var adi = ad.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/\.[a-z0-9]+$/i.test(adi)) adi += '.' + uz;
  var file = null; try { file = new File([blob], adi, { type: mime }); } catch (e) {}
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: adi }).catch(function () {});
  var url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = adi; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
}

// ---- uygulama ici PDF goruntuleyici (PDF.js; butunluk ozetiyle dogrulanarak yuklenir)
var PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
var PDFJS_SRI = { lib: 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
                  isci: 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2' };
function pdfjsYukle() {
  if (pdfjsYukle.p) return pdfjsYukle.p;
  pdfjsYukle.p = new Promise(function (tamam, hata) {
    var s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js'; s.integrity = PDFJS_SRI.lib; s.crossOrigin = 'anonymous';
    s.onload = tamam; s.onerror = function () { hata(new Error('PDF görüntüleyici yüklenemedi (internet bağlantısı?)')); };
    document.head.appendChild(s);
  }).then(function () {
    return fetch(PDFJS + 'pdf.worker.min.js', { integrity: PDFJS_SRI.isci }).then(function (r) { return r.blob(); });
  }).then(function (b) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([b], { type: 'text/javascript' }));
  });
  pdfjsYukle.p.catch(function () { pdfjsYukle.p = null; });
  return pdfjsYukle.p;
}
var G = { pdf: null, zum: 1, ad: '', u8: null, gozcu: null };
function pdfGoster(ad, baslik, u8) {
  var g = $('#gorunum');
  G.ad = ad; G.u8 = u8; G.zum = 1;
  g.innerHTML = '<div class="g-ust"><button id="g-kapat" aria-label="Kapat">‹</button><div class="g-ad">' + esc(ad) +
    (baslik ? '<div class="ac soluk" style="font-weight:400">' + esc(baslik) + '</div>' : '') + '</div>' +
    '<button id="g-kucult" aria-label="Küçült">−</button><button id="g-buyut" aria-label="Büyüt">+</button><button id="g-paylas" aria-label="Paylaş">⤴</button></div>' +
    '<div class="g-govde" id="g-govde"><div class="bos">Açılıyor…</div></div><div class="g-alt" id="g-alt"></div>';
  if (g.classList.contains('gizli')) { g.classList.remove('gizli'); history.pushState({ g: 1 }, ''); }
  return pdfjsYukle().then(function () {
    return window.pdfjsLib.getDocument({ data: u8.slice(), isEvalSupported: false,
      cMapUrl: PDFJS + '../cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + '../standard_fonts/' }).promise;
  }).then(function (pdf) {
    if (g.classList.contains('gizli')) { pdf.destroy(); return; }
    G.pdf = pdf; $('#g-alt').textContent = pdf.numPages + ' sayfa';
    return pdf.getPage(1).then(function (s) { G.oran = s.getViewport({ scale: 1 }); sayfalariKur(); });
  }).catch(function (e) {
    var gv = $('#g-govde'); if (gv) gv.innerHTML = '<div class="hata" style="padding:16px">' + esc(e.message || 'PDF açılamadı') +
      '</div><button class="btn devami" id="g-paylas2">Telefonda başka uygulamayla aç</button>';
  });
}
function sayfalariKur() {
  var gv = $('#g-govde'); if (!gv || !G.pdf) return;
  if (G.gozcu) G.gozcu.disconnect();
  var gen = Math.max(200, gv.clientWidth - 16) * G.zum;
  gv.innerHTML = '';
  G.gozcu = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { G.gozcu.unobserve(e.target); sayfaCiz(e.target); } });
  }, { root: gv, rootMargin: '600px 0px' });
  for (var i = 1; i <= G.pdf.numPages; i++) {
    var d = document.createElement('div');
    d.className = 'g-sayfa'; d.dataset.no = i;
    d.style.width = gen + 'px'; d.style.height = Math.round(gen * G.oran.height / G.oran.width) + 'px';
    gv.appendChild(d); G.gozcu.observe(d);
  }
}
function sayfaCiz(d) {
  var pdf = G.pdf, zum = G.zum; if (!pdf) return;
  pdf.getPage(+d.dataset.no).then(function (s) {
    if (pdf !== G.pdf || zum !== G.zum) return;
    var v1 = s.getViewport({ scale: 1 }), gen = parseFloat(d.style.width);
    d.style.height = Math.round(gen * v1.height / v1.width) + 'px';
    var dpr = Math.min(window.devicePixelRatio || 1, 3), vp = s.getViewport({ scale: gen / v1.width * dpr });
    var c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    d.innerHTML = ''; d.appendChild(c);
    return s.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }).catch(function () {});
}
function pdfZum(k) {
  var z = [1, 1.5, 2, 3], i = z.indexOf(G.zum) + k; if (i < 0 || i >= z.length || !G.pdf) return;
  var gv = $('#g-govde'), oy = gv.scrollTop / (gv.scrollHeight || 1), ox = (gv.scrollLeft + gv.clientWidth / 2) / (gv.scrollWidth || 1);
  G.zum = z[i]; sayfalariKur();
  gv.scrollTop = oy * gv.scrollHeight; gv.scrollLeft = ox * gv.scrollWidth - gv.clientWidth / 2;
}
function pdfKapat() {
  var g = $('#gorunum'); g.classList.add('gizli'); g.innerHTML = '';
  if (G.gozcu) G.gozcu.disconnect();
  if (G.pdf) G.pdf.destroy();
  G.pdf = null; G.u8 = null;
}
// ------------------------------------------------------------------ olaylar
document.addEventListener('click', function (e) {
  var t = e.target.closest('button, [data-kontrol], [data-berat], [data-takvim], [data-git], [data-isac], [data-gelac], [data-kayac], [data-tebac]'); if (!t) return;
  if (t.dataset.tebac) { if (t.dataset.tebac === 'liste') tebSayfa(); else tebDetay(t.dataset.tebac); return; }
  if (t.dataset.tebsuz) { D.tSuz = t.dataset.tebsuz; tebSayfa(); return; }
  if (t.dataset.tebgizle) { tebGizle(t); return; }
  if (t.dataset.tebislem) { tebIslem(t); return; }
  if (t.dataset.tebpdf !== undefined) { tebPdf(t); return; }
  if (t.dataset.gelac) { gelenSayfa(t.dataset.gelac); return; }
  if (t.dataset.kayac) { kayitSayfa(t.dataset.kayac); return; }
  if (t.dataset.gelhizli) { gelenKaydet(t, t.dataset.gelhizli); return; }
  if (t.id === 'gel-kaydet') { gelenKaydet(t); return; }
  if (t.id === 'gel-log') { gelenLog(t); return; }
  if (t.dataset.bisaret) { bultenIsaretle(t); return; }
  if (t.dataset.izleekle) { izleDegis('ekle'); return; }
  if (t.dataset.izlesil) { izleDegis('sil', t.dataset.izlesil); return; }
  if (t.dataset.git) { D.sekme = t.dataset.git; D.bSuz = 'bugun'; localStorage.setItem('cep_sekme', D.sekme); ciz.odak = false; ciz(); return; }
  if (t.id === 'g-kapat') { history.back(); return; }
  if (t.id === 'g-buyut') { pdfZum(1); return; }
  if (t.id === 'g-kucult') { pdfZum(-1); return; }
  if (t.id === 'g-paylas' || t.id === 'g-paylas2') { if (G.u8) dosyaPaylas(G.ad, 'pdf', G.u8); return; }
  if (t.dataset.berat) { beratSayfa(t.dataset.berat); return; }
  if (t.classList.contains('sek')) { D.sekme = t.dataset.s; localStorage.setItem('cep_sekme', D.sekme); ciz.odak = false; ciz(); return; }
  if (t.id === 'yenile') { guncelle(true); return; }
  if (t.id === 'g-btn') { giris(); return; }
  if (t.id === 'g-mod') {
    if (D.gMod === 'bekle') { if (confirm('Erişim talebinden vazgeçilsin mi?')) { talepBitir(); girisModu('iste'); } return; }
    girisModu(D.gMod === 'iste' ? 'sifre' : 'iste'); return;
  }
  if (t.dataset.eonay) { erisimYanitla(t, true); return; }
  if (t.dataset.ered) { erisimYanitla(t, false); return; }
  if (t.id === 'd-ekle') { davetEkleSayfa(); return; }
  if (t.id === 'd-uret') { davetUret(t); return; }
  if (t.id === 'd-kopyala') { davetKopyala(t); return; }
  if (t.id === 'd-paylas') { davetPaylas(t); return; }
  if (t.dataset.diptal) { davetIptal(t); return; }
  if (t.dataset.disyetki) { isYetkiDegistir(t); return; }
  if (t.id === 'is-yeni') { isYeniSayfa(); return; }
  if (t.dataset.bulis) { bultenIsYap(t.dataset.bulis); return; }
  if (t.id === 'is-kaydet') { isKaydet(t); return; }
  if (t.id === 'is-gonder') { isMesajGonder(t); return; }
  if (t.dataset.isac) { isSayfa(t.dataset.isac); return; }
  if (t.dataset.isislem) { isIslem(t); return; }
  if (t.id === 'cikis') { if (confirm('Bu telefondan çıkış yapılsın mı?')) cikis(); return; }
  if (t.id === 'l-onay') { lisansOnayla(t); return; }
  if (t.dataset.takvim === 'berat') { D.sekme = 'berat'; D.eSuz = 'hepsi'; localStorage.setItem('cep_sekme', 'berat'); ciz.odak = false; ciz(); return; }
  if (t.dataset.yil) { agacAc('yil', t.dataset.yil); return; }
  if (t.dataset.ay) { agacAc('ay', t.dataset.ay); return; }
  if (t.dataset.cip) {
    D[t.dataset.cip] = t.dataset.v; ciz.odak = false;
    ciz(); return;
  }
  if (t.dataset.belge) { belgeAc(t); return; }
  if (t.dataset.kontrol) { kontrolSayfa(t.dataset.kontrol); return; }
  if (t.dataset.onay) { onaySayfa(t.dataset.onay); return; }
  if (t.dataset.red) { talepReddet(t.dataset.red); return; }
  if (t.dataset.yetki) { yetkiDegistir(t); return; }
});
document.addEventListener('change', function (e) {
  if (e.target.id === 'is-onc') { isOncelik(e.target); return; }
  if (e.target.id === 'l-sure') $('#l-tarih').classList.toggle('gizli', e.target.value !== 'tarih');
});
$('#perde').addEventListener('click', function () { history.back(); });
document.addEventListener('input', function (e) {
  var a = e.target.dataset && e.target.dataset.ara; if (!a) return;
  D[a] = e.target.value;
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
// Gelen sekmesi sabitleri acilista ilk cizimden once tanimli olmali (son sekme 'gelen' ise)
var GEL_SIMGE = { 'Sorun': '🐞', 'Öneri': '💡', 'Şikayet': '⚠️', 'Soru': '❓' };
var GEL_RENK = { 'Yeni': 'kirmizi', 'İnceleniyor': 'amber', 'Çözüldü': 'yesil', 'Kapatıldı': '' };
if (localStorage.getItem('cep_oturum')) { uygGoster(); guncelle(); }
else { girisGoster(); if (localStorage.getItem('cep_talep')) { girisModu('bekle'); talepKontrol(true); } }

// ------------------------------------------------------------------ telefon erisimi: kisiye ozel giris kodlari (yalniz yonetici)
function davetYukle() {
  if (davetYukle.c) return; davetYukle.c = 1;
  oturumlu('cep_davet_liste').then(function (j) { D.davet = j.liste || []; D.davetTalep = j.talepler || []; D.davetHata = ''; })
    .catch(function (e) { D.davet = []; D.davetHata = e.message; })
    .then(function () { davetYukle.c = 0; if (D.sekme === 'lisans') ciz(); });
}
function telefonTalepKarti() {
  var h = '';
  var tl = D.davetTalep || [];
  if (tl.length) h += '<div class="kart liste"><h3>Bekleyen telefon talepleri <span class="sag">' + tl.length + '</span></h3>' + tl.map(function (x) {
    return '<div class="satir"><span class="serit amber"></span><div class="govde"><div class="ad">📱 ' + esc(x.ad) + '</div>' +
      '<div class="ac">' + esc(once(x.t)) + ' istedi</div>' +
      '<div class="dugmeler"><button class="btn ana kucuk" data-eonay="' + esc(x.id) + '" data-ad="' + esc(x.ad) + '">✔ Onayla</button>' +
      '<button class="btn kucuk" data-ered="' + esc(x.id) + '" data-ad="' + esc(x.ad) + '">Reddet</button></div></div></div>';
  }).join('') + '</div>';
  return h;
}
function davetBolumu() {
  var h = '<h3 class="ara-baslik">Telefon erişimi</h3>';
  if (!D.davet) { davetYukle(); return h + '<div class="bos">Yükleniyor…</div>'; }
  h += '<div class="kart liste">' + (D.davet.length ? D.davet.map(function (d) {
    return '<div class="satir"><div class="avatar">' + bas(d.ad) + '</div><div class="govde"><div class="ad">' + esc(d.ad) + '</div>' +
      '<div class="ac">Onaylandı: ' + esc(once(d.t)) + (d.son ? ' • Son giriş: ' + esc(once(d.son)) : ' • Henüz girmedi') + '</div>' +
      '<div class="ac">' + (d.is ? '<span class="hap mavi">📋 İş verebilir</span>' : '<span class="hap">Yalnız görür</span>') + '</div>' +
      '<div class="dugmeler"><button class="btn kucuk' + (d.is ? '' : ' ana') + '" data-disyetki="' + esc(d.id) + '" data-ver="' + (d.is ? '' : '1') + '" data-ad="' + esc(d.ad) + '">' + (d.is ? 'İş yetkisini kaldır' : '📋 İş verme yetkisi ver') + '</button></div></div>' +
      '<div class="sag"><button class="btn kucuk" data-diptal="' + esc(d.id) + '" data-ad="' + esc(d.ad) + '">İptal</button></div></div>';
  }).join('') : '<div class="bos">Onaylı telefon yok.</div>') + '</div>';
  if (D.davetHata) h += '<div class="hata">' + esc(D.davetHata) + '</div>';
  h += '<div class="ac soluk" style="padding:4px 6px">Yeni kişi uygulamayı açıp "📱 Şifrem yok, erişim iste"ye basar ve adını yazar; talep burada çıkar. Onaylanan telefon KDV Kontrol, Bülten ve Defter Berat\'ı görür; Lisans sekmesi olmaz, lisans veremez. İptal edince o telefonun oturumu kapanır. "İş verme yetkisi" alan telefon (ör. mali müşavir) İşler sekmesinden iş yazar; iş ofisteki tüm ESUM bilgisayarlarına düşer. Bu yetki lisans yetkisi değildir.</div>';
  return h;
}
function davetEkleSayfa() {
  sayfaAc('<div class="tutamak"></div><h2>Kişiye giriş kodu ver</h2>' +
    '<div class="ac soluk">Kod yalnız bir kez gösterilir. Kişi uygulamada "Giriş kodum var"a basıp bu kodla girer.</div>' +
    '<label class="etk">Kişinin adı</label><input id="d-ad" placeholder="ör. Ayşe" maxlength="40">' +
    '<button class="btn ana devami" id="d-uret">Kod üret</button><div id="d-hata" class="hata"></div>');
}
function davetUret(btn) {
  var ad = $('#d-ad').value.trim(); if (!ad) { $('#d-hata').textContent = 'Kişinin adını yazın.'; return; }
  btn.disabled = true; btn.textContent = 'Üretiliyor…';
  oturumlu('cep_davet_olustur', { ad: ad }).then(function (j) {
    D.davet = null;
    sayfaAc('<div class="tutamak"></div><h2>Giriş kodu: ' + esc(j.ad) + '</h2>' +
      '<div class="kart" style="text-align:center;padding:18px"><div class="kod" style="font-size:26px;letter-spacing:2px;font-weight:700">' + esc(j.kod) + '</div></div>' +
      '<div class="ac soluk" style="margin:8px 0">Bu kod bir daha gösterilmez; şimdi kopyalayıp kişiye iletin. Kişi uygulamayı ' + esc(UYG_ADRES) + ' adresinden açıp "Giriş kodum var"a basar.</div>' +
      '<div class="dugmeler"><button class="btn ana" id="d-kopyala" data-kod="' + esc(j.kod) + '">Kopyala</button>' +
      (navigator.share ? '<button class="btn" id="d-paylas" data-kod="' + esc(j.kod) + '" data-ad="' + esc(j.ad) + '">Paylaş</button>' : '') + '</div>');
    if (D.sekme === 'lisans') ciz();
  }).catch(function (e) { $('#d-hata').textContent = e.message; btn.disabled = false; btn.textContent = 'Kod üret'; });
}
var UYG_ADRES = location.origin + location.pathname.replace(/index\.html$/, '');
function davetKopyala(btn) {
  var k = btn.dataset.kod;
  (navigator.clipboard ? navigator.clipboard.writeText(k) : Promise.reject()).then(function () { bildir('Kod kopyalandı.'); })
    .catch(function () { bildir('Kopyalanamadı; kodu elle yazın.'); });
}
function davetPaylas(btn) {
  navigator.share({ title: 'ESUM Cep', text: 'ESUM Cep: ' + UYG_ADRES + '\n"Giriş kodum var"a basıp bu kodu girin: ' + btn.dataset.kod }).catch(function () {});
}
function davetIptal(btn) {
  if (!confirm(btn.dataset.ad + ' için giriş kodu iptal edilsin mi? O telefonun oturumu da kapanır.')) return;
  btn.disabled = true;
  oturumlu('cep_davet_iptal', { id: btn.dataset.diptal }).then(function (j) {
    D.davet = j.liste || []; D.davetTalep = j.talepler || []; bildir('Kod iptal edildi: ' + btn.dataset.ad); ciz();
  }).catch(function (e) { bildir(e.message); btn.disabled = false; });
}
function erisimYanitla(btn, ver) {
  var ad = btn.dataset.ad;
  if (!confirm(ver ? ad + ' bu uygulamayı kullanabilsin mi? (Lisans sekmesi olmaz, lisans veremez.)' : ad + ' adlı talep reddedilsin mi?')) return;
  btn.disabled = true;
  oturumlu('cep_erisim_onay', { id: ver ? btn.dataset.eonay : btn.dataset.ered, ver: ver }).then(function (j) {
    D.davet = j.liste || []; D.davetTalep = j.talepler || [];
    if (D.ozet) { D.ozet.erisim = D.davetTalep.length; yaz('cep_ozet', D.ozet); }
    bildir(ver ? '✔ Onaylandı: ' + ad : 'Reddedildi: ' + ad); ciz(); durumYaz();
  }).catch(function (e) { bildir(e.message); btn.disabled = false; });
}

// ------------------------------------------------------------------ BIRIKEN ISLER
// Is verme yetkili telefon (mali musavir) is yazar; is ofisteki tum ESUM bilgisayarlarina duser.
// Calisan bilgisayardan Ustlendim / Tamamlandi isaretler; burada kim, ne zaman yaptigi gorunur.
function isListe() { return (D.isl && D.isl.isler) || []; }
function isAcik() { return isListe().filter(function (x) { return x.durum !== 'Tamamlandı'; }); }
function isGun(s) { var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
function isGecikti(x) { var d = isGun(x.son); if (!d || x.durum === 'Tamamlandı') return false; var b = new Date(); b.setHours(0, 0, 0, 0); return d < b; }
function isSonYazi(x) {
  var d = isGun(x.son); if (!d) return '';
  var b = new Date(); b.setHours(0, 0, 0, 0); var k = Math.round((d - b) / 864e5);
  return tarihKisa(d) + (x.durum === 'Tamamlandı' ? '' : k < 0 ? ' • ' + (-k) + ' gün geçti' : k === 0 ? ' • bugün' : k === 1 ? ' • yarın' : ' • ' + k + ' gün kaldı');
}
function isOnc(x) { return x.oncelik === 'Acil' ? '<span class="hap kirmizi">ACİL</span> ' : x.oncelik === 'Önemli' ? '<span class="hap amber">★ ÖNEMLİ</span> ' : ''; }
function isRenk(x) { return x.durum === 'Tamamlandı' ? 'yesil' : isGecikti(x) || x.oncelik === 'Acil' ? 'kirmizi' : x.durum === 'Üstlenildi' ? 'mavi' : 'amber'; }
function isDurumHap(x) {
  if (x.durum === 'Tamamlandı') return '<span class="hap yesil">✔ Tamamlandı</span>';
  if (x.durum === 'Üstlenildi') return '<span class="hap mavi">⏳ ' + esc(x.ustlenen || 'Üstlenildi') + '</span>';
  return '<span class="hap amber">Yeni</span>';
}
function ekranIsler() {
  if (!D.isl) return veriYok();
  var l = isListe(), yet = !!D.isl.yetki, acik = isAcik();
  var say = { acik: acik.length, gec: acik.filter(isGecikti).length, bitti: l.length - acik.length };
  var h = '';
  if (yet) h += '<button class="btn ana devami" id="is-yeni" style="margin:0 0 12px">＋ Yeni iş yaz</button>';
  h += '<div class="arac">' + cipler('iSuz', [['acik', 'Açık', say.acik], ['gec', '⚠ Geciken', say.gec], ['bitti', '✔ Tamamlanan', say.bitti]]) + '</div>';
  var g = l.filter(function (x) {
    if (D.iSuz === 'acik') return x.durum !== 'Tamamlandı';
    if (D.iSuz === 'gec') return isGecikti(x);
    return x.durum === 'Tamamlandı';
  });
  if (D.iSuz !== 'bitti') g.sort(function (a, b) {
    var p = function (x) { return (isGecikti(x) ? 0 : 3) + (x.oncelik === 'Acil' ? 0 : x.oncelik === 'Önemli' ? 1 : 2); };
    return p(a) - p(b) || String(a.son || '9999').localeCompare(String(b.son || '9999')) || String(a.no).localeCompare(String(b.no));
  });
  if (!g.length) return h + '<div class="bos">' + (D.iSuz === 'bitti' ? 'Son 45 günde tamamlanan iş yok.' : '✔ Bekleyen iş yok.') + '</div>' +
    (yet ? '' : '<div class="ac soluk" style="padding:4px 6px">İşleri mali müşavir yazar; ESUM\'da "Biriken İşler"de görünür.</div>');
  h += '<div class="ksat-liste">' + g.map(function (x) {
    var alt = [];
    if (x.firma) alt.push('🏢 ' + esc(x.firma));
    alt.push(x.kime ? '👤 ' + esc(x.kime) : '👥 Herkes');
    if (x.son) alt.push((isGecikti(x) ? '<span class="kirmizi-y">⏰ ' : '📅 ') + esc(isSonYazi(x)) + (isGecikti(x) ? '</span>' : ''));
    return '<div class="ksat ' + (isRenk(x) === 'mavi' ? '' : isRenk(x)) + '" data-isac="' + esc(x.no) + '" style="cursor:pointer">' +
      '<div class="govde" style="flex:1;min-width:0"><div class="ad">' + isOnc(x) + esc(x.baslik) + '</div>' +
      '<div class="ac soluk">' + alt.join(' • ') + '</div>' +
      '<div class="ac">' + isDurumHap(x) + ' <span class="soluk">' + esc(once(x.tarih)) + '</span>' + isKartMesaj(x) + '</div></div><span class="soluk">›</span></div>';
  }).join('') + '</div>';
  return h;
}
function isKartMesaj(x) {
  var ms = isMesajlar(x).filter(function (m) { return !m.s; }); if (!ms.length) return '';
  var n = isOkunmamis(x);
  return ' <span class="hap ' + (n ? 'kirmizi' : '') + '">💬 ' + (n ? n + ' yeni' : ms.length) + '</span>';
}
function isBul(no) { return isListe().filter(function (x) { return x.no === no; })[0]; }
function isSayfa(no) {
  var x = isBul(no); if (!x) return;
  var yet = D.isl && D.isl.yetki;
  var sat = function (e, v) { return v ? '<div class="ac"><span class="soluk">' + e + ':</span> ' + v + '</div>' : ''; };
  var h = '<div class="tutamak"></div><h2>' + isOnc(x) + esc(x.baslik) + '</h2>' +
    '<div style="margin:6px 0 10px">' + isDurumHap(x) + '</div>' +
    (x.aciklama ? '<div class="kart" style="white-space:pre-wrap">' + esc(x.aciklama) + '</div>' : '') +
    '<div class="kart">' + sat('Firma', esc(x.firma)) + sat('Kime', esc(x.kime || 'Herkes (ofis)')) + sat('Son tarih', esc(isSonYazi(x))) +
      sat('Yazan', esc(x.yazan) + ' • ' + esc(x.tarih)) + sat('Üstlenen', x.ustlenen ? esc(x.ustlenen) + ' • ' + esc(x.ustlenme) : '') +
      sat('Tamamlayan', x.tamamlayan ? esc(x.tamamlayan) + ' • ' + esc(x.tamamlanma) : '') + '</div>' +
    isSohbet(x) +
    '<div class="dugmeler" style="flex-wrap:wrap;gap:8px">' +
      (x.durum === 'Yeni' ? '<button class="btn kucuk" data-isislem="ustlen" data-no="' + esc(x.no) + '">⏳ Üstlendim</button>' : '') +
      (x.durum !== 'Tamamlandı' ? '<button class="btn ana kucuk" data-isislem="tamamla" data-no="' + esc(x.no) + '">✔ Tamamlandı</button>'
                                : '<button class="btn kucuk" data-isislem="geri" data-no="' + esc(x.no) + '">↺ Yeniden aç</button>') +
      (yet && x.durum !== 'Tamamlandı' ? '<select class="btn kucuk" id="is-onc" data-no="' + esc(x.no) + '">' +
        [['Normal', 'Öncelik: Normal'], ['Önemli', '★ Önemli'], ['Acil', '🔴 Acil']].map(function (o) {
          return '<option value="' + o[0] + '"' + ((x.oncelik || 'Normal') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' : '') +
      (yet ? '<button class="btn kucuk" data-isislem="sil" data-no="' + esc(x.no) + '">🗑 Sil</button>' : '') +
    '</div><div id="is-hata" class="hata"></div>';
  var eski = $('#is-mesaj'), yazi = eski && isSayfa.no === no ? eski.value : '';
  sayfaAc(h); isSayfa.no = no; isGordu(x);
  var m = $('#is-mesaj'); if (m && yazi) m.value = yazi;
  var sh = $('#is-sohbet'); if (sh) sh.scrollTop = sh.scrollHeight;
  clearInterval(isSayfa.z);
  isSayfa.z = setInterval(function () {       // sayfa acikken 15 sn'de bir yeni mesaj
    if ($('#sayfa').classList.contains('gizli') || !$('#is-sohbet')) { clearInterval(isSayfa.z); return; }
    if (document.visibilityState !== 'visible' || isSayfa.c) return; isSayfa.c = 1;
    oturumlu('cep_is_liste').then(function (j) {
      var once_ = JSON.stringify(isBul(no) || {}); D.isl = j; yaz('cep_isl', j);
      var y = isBul(no); if (y && JSON.stringify(y) !== once_ && $('#is-sohbet')) isSayfa(no);
      durumYaz();
    }).catch(function () {}).then(function () { isSayfa.c = 0; });
  }, 15000);
}
// ---- is sohbeti: kim yazdi, ne zaman; sistem satirlari (ustlendi / tamamlandi) ortada soluk
function isMesajlar(x) { return x.mesajlar || []; }
function isBen() { return (D.isl && D.isl.ben) || ''; }
function isOkunmamis(x) {
  var g = (oku('cep_isgor') || {})[x.no] || 0, ben = isBen();
  return isMesajlar(x).slice(g).filter(function (m) { return !m.s && m.k !== ben; }).length;
}
function isGordu(x) { var g = oku('cep_isgor') || {}; g[x.no] = isMesajlar(x).length; yaz('cep_isgor', g); durumYaz(); }
function isSohbet(x) {
  var ben = isBen(), ms = isMesajlar(x);
  var h = '<div class="kart" style="padding:10px"><h3>💬 Sohbet <span class="sag">' + ms.filter(function (m) { return !m.s; }).length + ' mesaj</span></h3>' +
    '<div id="is-sohbet" class="sohbet">';
  if (!ms.length) h += '<div class="ac soluk" style="text-align:center;padding:10px">Henüz mesaj yok. “Bunu ne yaptınız?” gibi yazabilirsiniz.</div>';
  ms.forEach(function (m) {
    var z = String(m.z || '').slice(0, 16);
    if (m.s) { h += '<div class="sb-sis">' + esc(m.k) + ' ' + esc(m.m) + ' • ' + esc(z.slice(0, 5) + ' ' + z.slice(11)) + '</div>'; return; }
    var b = m.k === ben;
    h += '<div class="sb ' + (b ? 'ben' : 'o') + '">' + (b ? '' : '<div class="sb-kim">' + esc(m.k) + '</div>') +
      '<div class="sb-m">' + esc(m.m) + '</div><div class="sb-z">' + esc(z.slice(0, 5) + ' ' + z.slice(11)) + '</div></div>';
  });
  return h + '</div><div class="sohbet-yaz"><textarea id="is-mesaj" rows="1" maxlength="1500" placeholder="Mesaj yazın…"></textarea>' +
    '<button class="btn ana" id="is-gonder" data-no="' + esc(x.no) + '">➤</button></div></div>';
}
function isMesajGonder(btn) {
  var m = $('#is-mesaj'), t = m.value.trim(), no = btn.dataset.no; if (!t) return;
  btn.disabled = true; m.disabled = true;
  oturumlu('cep_is_durum', { no: no, islem: 'not', not: t }).then(function (j) {
    var l = isListe(); for (var i = 0; i < l.length; i++) if (l[i].no === no && j.is) l[i] = j.is;
    yaz('cep_isl', D.isl); m.value = ''; isSayfa(no); ciz();
  }).catch(function (e) { btn.disabled = false; m.disabled = false; bildir(e.message); });
}
function isIslem(btn) {
  var no = btn.dataset.no, islem = btn.dataset.isislem, x = isBul(no); if (!x) return;
  var not = '';
  if (islem === 'tamamla') { not = prompt('Tamamlandı. İsterseniz kısa not yazın (boş bırakabilirsiniz):', ''); if (not === null) return; }
  else if (islem === 'sil' && !confirm('"' + x.baslik + '" silinsin mi? Bilgisayarlardan da kalkar.')) return;
  btn.disabled = true;
  oturumlu('cep_is_durum', { no: no, islem: islem, not: not || '' }).then(function (j) {
    var l = isListe();
    for (var i = 0; i < l.length; i++) if (l[i].no === no) { if (islem === 'sil') l.splice(i, 1); else if (j.is) l[i] = j.is; break; }
    yaz('cep_isl', D.isl); durumYaz();
    bildir({ ustlen: '⏳ Üstlenildi', tamamla: '✔ Tamamlandı', geri: '↺ Yeniden açıldı', sil: '🗑 Silindi' }[islem]);
    if (islem === 'sil') history.back(); else isSayfa(no);
    ciz();
  }).catch(function (e) { btn.disabled = false; var h = $('#is-hata'); if (h) h.textContent = e.message; else bildir(e.message); });
}
function isYeniSayfa(on) {
  on = on || {};
  var k = (D.isl && D.isl.kisiler) || [], of = (D.isl && D.isl.ofisler) || [];
  var firmalar = {}; kontrolKayitlari().forEach(function (r) { if (r.firma) firmalar[r.firma] = 1; });
  ((D.ed && D.ed.firmalar) || []).forEach(function (f) { if (f.a) firmalar[f.a] = 1; });
  var fl = Object.keys(firmalar).sort(function (a, b) { return a.localeCompare(b, 'tr'); });
  sayfaAc('<div class="tutamak"></div><h2>Yeni iş</h2>' +
    '<label class="etk">Ne yapılacak?</label><input id="is-baslik" maxlength="200" placeholder="ör. Sermaye raporu hazırlanmalı" value="' + esc(on.baslik || '') + '">' +
    '<label class="etk">Firma (isteğe bağlı)</label><input id="is-firma" list="is-firmalar" maxlength="120" placeholder="Firma adı">' +
    '<datalist id="is-firmalar">' + fl.map(function (f) { return '<option value="' + esc(f) + '">'; }).join('') + '</datalist>' +
    '<label class="etk">Açıklama (isteğe bağlı)</label><textarea id="is-aciklama" rows="3" maxlength="2000" placeholder="Ayrıntı, belge, kişi…" style="width:100%">' + esc(on.aciklama || '') + '</textarea>' +
    '<label class="etk">Kime</label><select id="is-kime"><option value="">👥 Herkes (tüm ofis)</option>' + k.map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('') + '</select>' +
    (of.length > 1 ? '<label class="etk">Ofis</label><select id="is-ofis">' + of.map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select>' : '') +
    '<label class="etk">Son tarih (isteğe bağlı)</label><input id="is-son" type="date">' +
    '<label class="etk">Öncelik</label><select id="is-oncelik"><option value="Normal">Normal</option><option value="Önemli">★ Önemli</option><option value="Acil">🔴 Acil</option></select>' +
    '<button class="btn ana devami" id="is-kaydet">📋 İşi gönder</button><div id="is-hata" class="hata"></div>');
}
function isKaydet(btn) {
  var b = $('#is-baslik').value.trim(); if (!b) { $('#is-hata').textContent = 'Ne yapılacağını yazın.'; return; }
  btn.disabled = true; btn.textContent = 'Gönderiliyor…';
  oturumlu('cep_is_ekle', { baslik: b, firma: $('#is-firma').value.trim(), aciklama: $('#is-aciklama').value, kime: $('#is-kime').value,
    ofis: $('#is-ofis') ? $('#is-ofis').value : '', son: $('#is-son').value, oncelik: $('#is-oncelik').value }).then(function () {
    bildir('📋 İş gönderildi; bilgisayarlara düşecek'); history.back(); D.iSuz = 'acik';
    return oturumlu('cep_is_liste').then(function (j) { D.isl = j; yaz('cep_isl', j); ciz(); durumYaz(); });
  }).catch(function (e) { btn.disabled = false; btn.textContent = '📋 İşi gönder'; $('#is-hata').textContent = e.message; });
}
function isYetkiDegistir(btn) {
  var ver = !!btn.dataset.ver;
  if (!confirm(ver ? btn.dataset.ad + ' iş yazabilsin mi? (Lisans yetkisi verilmez.)' : btn.dataset.ad + ' için iş verme yetkisi kaldırılsın mı?')) return;
  btn.disabled = true;
  oturumlu('cep_davet_is', { id: btn.dataset.disyetki, ver: ver }).then(function (j) {
    D.davet = j.liste || []; D.davetTalep = j.talepler || []; ciz(); bildir(ver ? '📋 İş verme yetkisi verildi' : 'Yetki kaldırıldı');
  }).catch(function (e) { btn.disabled = false; bildir(e.message); });
}
function isOncelik(sel) {
  var no = sel.dataset.no, v = sel.value; sel.disabled = true;
  oturumlu('cep_is_durum', { no: no, islem: 'oncelik', oncelik: v }).then(function (j) {
    var l = isListe(); for (var i = 0; i < l.length; i++) if (l[i].no === no && j.is) l[i] = j.is;
    yaz('cep_isl', D.isl); bildir(v === 'Normal' ? 'Öncelik: Normal' : v === 'Önemli' ? '★ Önemli işaretlendi' : '🔴 Acil işaretlendi'); isSayfa(no); ciz();
  }).catch(function (e) { sel.disabled = false; bildir(e.message); });
}
// Bulten / mevzuat maddesinden is: baslik + kaynak linki hazir gelir (yalniz is verme yetkili telefonda)
function bultenIsYap(k) {
  var r = bultenMaddeler().filter(function (x) { return x[0] === k; })[0]; if (!r) return;
  isYeniSayfa({ baslik: String(r[3] || '').slice(0, 200),
    aciklama: [r[2] ? 'Kaynak: ' + r[2] + (r[1] ? ' (' + r[1] + ')' : '') : '', r[4] || '', r[5] || ''].filter(Boolean).join('\n').slice(0, 2000) });
}


// ------------------------------------------------------------------ GELEN BILDIRIMLER (yalniz yonetici telefonu)
// ESUM'daki "Sorun / Öneri" bildirimleri ve "Kaydı gönder" ile gelen islem kayitlari. Durum + yanit buradan verilir;
// yanit kullanicinin ESUM'unda "Bildirimlerim"de gorunur.
function gelenler() { return (D.gel && D.gel.bildirimler) || []; }
function gelenKayitlar() { return (D.gel && D.gel.kayitlar) || []; }
function gelenYeni() { return gelenler().filter(function (b) { return b.durum === 'Yeni'; }).length; }
function gelenKim(b) {
  var k = [b.musteri, b.kullanici].filter(Boolean).join(' / ') || String(b.kim || '').replace(/^ \/ /, '') || b.pc || '';
  if (b.pc && k.indexOf(b.pc) < 0) k += ' • ' + b.pc;
  if (b.ofis && trB(b.ofis).indexOf('DAĞDELEN') < 0) k += ' (' + b.ofis + ')';
  return k;
}
function gelenBul(no) { return gelenler().filter(function (b) { return b.no === no; })[0]; }
function ekranGelen() {
  if (!D.gel) return veriYok();
  var l = gelenler(), k = gelenKayitlar();
  var acik = l.filter(function (b) { return b.durum === 'Yeni' || b.durum === 'İnceleniyor'; });
  var h = '<div class="arac">' + cipler('gSuz', [['acik', 'Açık', acik.length], ['hepsi', 'Tümü', l.length], ['kayit', '📤 Kayıtlar', k.length]]) + '</div>';
  if (D.gSuz === 'kayit') {
    if (!k.length) return h + '<div class="bos">Gönderilen kayıt yok. ESUM\'da "📤 Kaydı gönder" ile gelir; 30 gün saklanır.</div>';
    return h + '<div class="ksat-liste">' + k.map(function (r) {
      var alt = [esc(gelenKim(r))]; if (r.firma) alt.push('🏢 ' + esc(r.firma)); if (r.donem) alt.push(esc(donemAd(r.donem)));
      return '<div class="ksat" data-kayac="' + esc(r.no) + '" style="cursor:pointer"><div class="govde" style="flex:1;min-width:0">' +
        '<div class="ad">📤 ' + esc(r.not || 'İşlem kaydı') + '</div><div class="ac soluk">' + alt.join(' • ') + '</div>' +
        '<div class="ac"><span class="hap">' + boyut(r.boyut) + '</span> <span class="soluk">' + esc(once(r.tarih)) + '</span></div></div><span class="soluk">›</span></div>';
    }).join('') + '</div>';
  }
  var g = D.gSuz === 'acik' ? acik : l;
  if (!g.length) return h + '<div class="bos">' + (D.gSuz === 'acik' ? '✔ Bekleyen bildirim yok.' : 'Henüz bildirim yok.') + '</div>';
  return h + '<div class="ksat-liste">' + g.map(function (b) {
    var alt = [esc(gelenKim(b))]; if (b.firma) alt.push('🏢 ' + esc(b.firma));
    return '<div class="ksat ' + (b.durum === 'Yeni' ? 'kirmizi' : '') + '" data-gelac="' + esc(b.no) + '" style="cursor:pointer"><div class="govde" style="flex:1;min-width:0">' +
      '<div class="ad">' + (GEL_SIMGE[b.tur] || '💬') + ' ' + esc(String(b.mesaj || '').slice(0, 140)) + '</div>' +
      '<div class="ac soluk">' + alt.join(' • ') + '</div>' +
      '<div class="ac"><span class="hap ' + (GEL_RENK[b.durum] || '') + '">' + esc(b.durum || 'Yeni') + '</span> <span class="hap">' + esc(b.tur || '') + '</span> ' +
      '<span class="soluk">' + esc(once(b.tarih)) + '</span>' + (b.yanit ? ' <span class="hap mavi">↳ yanıtlandı</span>' : '') + '</div></div><span class="soluk">›</span></div>';
  }).join('') + '</div>';
}
function gelenSayfa(no) {
  var b = gelenBul(no); if (!b) return;
  var sat = function (e, v) { return v ? '<div class="ac"><span class="soluk">' + e + ':</span> ' + esc(v) + '</div>' : ''; };
  var durumlar = (D.gel && D.gel.durumlar) || ['Yeni', 'İnceleniyor', 'Çözüldü', 'Kapatıldı'];
  sayfaAc('<div class="tutamak"></div><h2>' + (GEL_SIMGE[b.tur] || '💬') + ' ' + esc(b.tur || 'Bildirim') + '</h2>' +
    '<div style="margin:6px 0 10px"><span class="hap ' + (GEL_RENK[b.durum] || '') + '">' + esc(b.durum || 'Yeni') + '</span> <span class="soluk">' + esc(b.tarih) + '</span></div>' +
    '<div class="kart" style="white-space:pre-wrap">' + esc(b.mesaj) + '</div>' +
    '<div class="kart">' + sat('Gönderen', gelenKim(b)) + sat('Firma', b.firma) + sat('Dönem', donemAd(b.donem)) + sat('ESUM sürümü', b.surum) + sat('No', b.no) +
      (b.log ? '<button class="btn kucuk" id="gel-log" data-no="' + esc(b.no) + '" style="margin-top:8px">📜 Eklenen log</button><div id="gel-logk"></div>' : '') + '</div>' +
    '<div class="kart"><h3>Yanıt</h3>' +
      '<textarea id="gel-yanit" rows="3" maxlength="3000" placeholder="Kullanıcıya yanıt (ESUM\'da Bildirimlerim\'de görünür)" style="width:100%">' + esc(b.yanit || '') + '</textarea>' +
      (b.yanit_zaman ? '<div class="ac soluk">Son yanıt: ' + esc(b.yanit_zaman) + '</div>' : '') +
      '<label class="etk">Durum</label><select id="gel-durum">' + durumlar.map(function (d) {
        return '<option' + ((b.durum || 'Yeni') === d ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select>' +
      '<button class="btn ana devami" id="gel-kaydet" data-no="' + esc(b.no) + '">Kaydet</button>' +
      '<div class="dugmeler" style="gap:8px;margin-top:8px">' +
        (b.durum === 'Yeni' ? '<button class="btn kucuk" data-gelhizli="İnceleniyor" data-no="' + esc(b.no) + '">⏳ İnceleniyor</button>' : '') +
        (b.durum !== 'Çözüldü' ? '<button class="btn kucuk" data-gelhizli="Çözüldü" data-no="' + esc(b.no) + '">✔ Çözüldü</button>' : '') +
      '</div><div id="gel-hata" class="hata"></div></div>');
}
function gelenKaydet(btn, hizli) {
  var no = btn.dataset.no, durum = hizli || $('#gel-durum').value, yanitK = $('#gel-yanit');
  var g = { no: no, durum: durum }; if (!hizli && yanitK) g.yanit = yanitK.value.trim();
  btn.disabled = true;
  oturumlu('cep_gelen_yanit', g).then(function () {
    var b = gelenBul(no); if (b) { b.durum = durum; if (g.yanit != null) { if (g.yanit !== (b.yanit || '')) b.yanit_zaman = 'şimdi'; b.yanit = g.yanit; } }
    yaz('cep_gel', D.gel); durumYaz(); ciz(); bildir('✔ Kaydedildi'); gelenSayfa(no);
  }).catch(function (e) { btn.disabled = false; var h = $('#gel-hata'); if (h) h.textContent = e.message; else bildir(e.message); });
}
function logBoya(t) {   // hata / uyari satirlari renkli
  return esc(t).split('\n').map(function (s) {
    return /\[(HATA|ARAYUZ HATASI)\]|Traceback|Error|✖/.test(s) ? '<span class="kirmizi-y">' + s + '</span>' :
           /\[UYARI\]|⚠/.test(s) ? '<span style="color:#fdba74">' + s + '</span>' : s;
  }).join('\n');
}
function gelenLog(btn) {
  btn.disabled = true; btn.textContent = 'Yükleniyor…';
  oturumlu('cep_gelen_log', { no: btn.dataset.no }).then(function (j) {
    btn.remove(); $('#gel-logk').innerHTML = '<div class="logkutu">' + logBoya(j.log || '(boş)') + '</div>';
  }).catch(function (e) { btn.disabled = false; btn.textContent = '📜 Eklenen log'; bildir(e.message); });
}
function kayitSayfa(no) {
  var r = gelenKayitlar().filter(function (x) { return x.no === no; })[0]; if (!r) return;
  sayfaAc('<div class="tutamak"></div><h2>📤 İşlem kaydı</h2>' +
    '<div class="kart">' + [['Gönderen', gelenKim(r)], ['Firma', r.firma], ['Dönem', donemAd(r.donem)], ['Not', r.not], ['Tarih', r.tarih], ['Boyut', boyut(r.boyut)]]
      .filter(function (x) { return x[1]; }).map(function (x) { return '<div class="ac"><span class="soluk">' + x[0] + ':</span> ' + esc(x[1]) + '</div>'; }).join('') + '</div>' +
    '<div id="kay-metin" class="bos">Kayıt açılıyor…</div>');
  oturumlu('cep_gelen_kayit', { no: no }).then(function (j) {
    var k = $('#kay-metin'); if (!k) return;
    k.className = ''; k.innerHTML = '<div class="ac soluk" style="margin-bottom:6px">Son kısım gösteriliyor; hatalar kırmızı. Tamamı yönetici bilgisayarında ESUM → Gelen bildirimler.</div>' +
      '<div class="logkutu" id="kay-kutu">' + logBoya(j.metin || '') + '</div>';
    var kk = $('#kay-kutu'); if (kk) kk.scrollTop = kk.scrollHeight;
  }).catch(function (e) { var k = $('#kay-metin'); if (k) k.textContent = e.message; });
}


// ------------------------------------------------------------------ e-TEBLIGAT
// ESUM masaustu e-Mukellef raporundan okur (tebligat acilmaz). Burada: Onemli / Odeme emri, son gun = teblig + sure.
function tebHam() { return (D.teb && D.teb.tebligatlar) || []; }
// Ayni mukellef + birim + tur + tarihler tek satir (or. "IHBARNAME x13"); hepsi yapildiysa grup yapildi
function tebListe() {
  var g = {}, l = [];
  tebHam().forEach(function (x) {
    var k = [tebNorm(x.mukellef), tebNorm(x.birim), x.gonderim, x.teblig, tebNorm(x.aciklama)].join('|');
    if (!g[k]) { g[k] = Object.assign({}, x, { anahtarlar: [], adet: 0, _y: 0 }); l.push(g[k]); }
    var y = g[k]; y.anahtarlar.push(x.anahtar); y.adet++;
    y.pdf_hepsi = (y.pdf_hepsi || []).concat((x.pdfler || []).map(function (p) { return { ad: p.ad, id: p.id, anahtar: x.anahtar, sira: y.adet }; }));
    if ((x.durum || 'Bekliyor') === 'Yapıldı') { y._y++; y.yapan = x.yapan; y.yapilma = x.yapilma; }
    if (x.not && !y.not) y.not = x.not;
  });
  l.forEach(function (y) { y.durum = y._y === y.adet ? 'Yapıldı' : 'Bekliyor'; y.anahtar = y.anahtarlar[0]; });
  return l;
}
function tebNorm(s) { return String(s || '').toLocaleUpperCase('tr-TR').replace(/[ÇĞİÖŞÜ]/g, function (c) { return 'CGIOSU'['ÇĞİÖŞÜ'.indexOf(c)]; }).replace(/\s+/g, ' ').trim(); }
function tebGrup(x) {   // Ödeme emri (+ idari para cezası) / İhbarname / Önemli
  var a = tebNorm(x.aciklama).replace(/\s+/g, '');
  return /ODEMEEMR|PARACEZA/.test(a) ? 'Ödeme emri' : /IHBARNAME/.test(a) ? 'İhbarname' : 'Önemli';
}
function tebSure(x) {
  var su = (D.teb && D.teb.sureler) || { '*': 15 }, a = tebNorm(x.aciklama), en = null;
  Object.keys(su).forEach(function (k) { if (k !== '*' && a.indexOf(tebNorm(k)) >= 0 && (!en || k.length > en.length)) en = k; });
  return Number(en ? su[en] : su['*']) || 15;
}
function tebSon(x) {
  var m = String(x.teblig || '').match(/^(\d{2})\.(\d{2})\.(\d{4})/); if (!m) return null;
  var d = new Date(+m[3], +m[2] - 1, +m[1] + tebSure(x)), b = new Date(); b.setHours(0, 0, 0, 0);
  return { tarih: d, kalan: Math.round((d - b) / 864e5) };
}
function tebYeni(x) {   // son 3 gunun raporu (pazartesi: cmt + paz + pzt), yapilmamis
  var m = String(x.rapor || '').match(/^(\d{2})\.(\d{2})\.(\d{4})/); if (!m || !tebBekliyor(x)) return false;
  var b = new Date(); b.setHours(0, 0, 0, 0);
  return (b - new Date(+m[3], +m[2] - 1, +m[1])) / 864e5 <= 2;
}
function tebBekliyor(x) { return (x.durum || 'Bekliyor') !== 'Yapıldı'; }
function tebDikkat() { return tebListe().filter(function (x) { var s = tebSon(x); return tebBekliyor(x) && s && s.kalan <= 5; }); }
function tebKalan(x) {
  var s = tebSon(x); if (!s) return '';
  if (!tebBekliyor(x)) return '✔ ' + tarihKisa(s.tarih);
  return tarihKisa(s.tarih) + ' • ' + (s.kalan < 0 ? (-s.kalan) + ' gün geçti' : s.kalan === 0 ? 'BUGÜN' : s.kalan + ' gün kaldı');
}
function tebRenk(x) { var s = tebSon(x); return !tebBekliyor(x) ? 'yesil' : s && s.kalan <= 5 ? 'kirmizi' : s && s.kalan <= 10 ? 'amber' : ''; }
function tebKart() {
  if (!D.teb || !tebListe().length && !(D.teb.hatalar && D.teb.hatalar.liste && D.teb.hatalar.liste.length)) return '';
  var b = tebListe().filter(tebBekliyor), on = b.filter(function (x) { return tebGrup(x) === 'Önemli'; }).length, dk = tebDikkat().length;
  return '<div class="kart" data-tebac="liste" style="cursor:pointer;display:flex;align-items:center;gap:12px">' +
    '<div style="font-size:26px">📬</div><div style="flex:1;min-width:0"><div class="ad" style="font-weight:700">e-Tebligat</div>' +
    '<div class="ac">' + (on ? '<span class="hap kirmizi">⚠ ' + on + ' önemli</span> ' : '<span class="hap yesil">✔ Önemli bekleyen yok</span> ') +
    (dk ? '<span class="hap amber">⏰ ' + dk + ' son gün yakın</span> ' : '') +
    '<span class="soluk">İhbarname ' + b.filter(function (x) { return tebGrup(x) === 'İhbarname'; }).length + ' • Ödeme emri/İPC ' + b.filter(function (x) { return tebGrup(x) === 'Ödeme emri'; }).length + '</span></div></div><span class="soluk">›</span></div>';
}
function ekranTebligat() { return D.teb ? tebIcerik(true) : veriYok(); }
function tebSayfa() { if (D.sekme === 'tebligat') { ciz.odak = false; ciz(); } else sayfaAc(tebIcerik(false)); }
function tebIcerik(sekme) {
  var l = tebListe(), b = l.filter(tebBekliyor), on = b.filter(function (x) { return tebGrup(x) === 'Önemli'; });
  var ih = b.filter(function (x) { return tebGrup(x) === 'İhbarname'; });
  var od = b.filter(function (x) { return tebGrup(x) === 'Ödeme emri'; }), yp = l.filter(function (x) { return !tebBekliyor(x); });
  var hat = (D.teb && D.teb.hatalar && D.teb.hatalar.liste) || [], gzl = (D.teb && D.teb.hatalar && D.teb.hatalar.gizlenen) || [];
  var cip = function (k, ad, n) { return '<button class="cip' + (D.tSuz === k ? ' secili' : '') + '" data-tebsuz="' + k + '">' + ad + ' <b>' + n + '</b></button>'; };
  var dk = tebDikkat(), on0 = on.reduce(function (t, x) { return t + x.adet; }, 0), ih0 = ih.reduce(function (t, x) { return t + x.adet; }, 0);
  var h = (sekme ? '' : '<div class="tutamak"></div><h2>📬 e-Tebligat</h2>') +
    '<div class="kart" style="margin-bottom:10px"><div class="ad" style="font-weight:700">' + (on0 ? '⚠ ' + on0 + ' önemli' : '✔ Önemli yok') + (ih0 ? ' • ' + ih0 + ' ihbarname bekliyor' : ' • ihbarname yok') + '</div>' +
    (dk.length ? '<div class="ac kirmizi-y">⏰ ' + dk.length + ' tebligatın son gününe 5 günden az kaldı</div>' : '') + '</div>' +
    '<div class="cipler" style="margin:6px 0 10px">' +
    cip('onemli', '⚠ Önemli', on.length) + cip('ihbar', '📄 İhbarname', ih.length) + cip('odeme', '💳 Ödeme emri/İPC', od.length) + cip('yapildi', '✔ Yapılan', yp.length) +
    (hat.length || gzl.length ? cip('hata', '🔑 Şifresi hatalı', hat.length) : '') + '</div>';
  if (D.tSuz === 'hata') {
    h += '<div class="ac soluk" style="margin-bottom:8px">e-Mükellef bu firmaları sorgulayamadı; bilgileri e-Mükellef\'te düzeltilmeli.</div>' +
      '<div class="ksat-liste">' + hat.map(function (x) { return '<div class="ksat"><div class="govde" style="flex:1;min-width:0"><div class="ad">' + esc(x[0]) + '</div><div class="ac soluk">' + esc(x[1]) + '</div></div><button class="btn kucuk" data-tebgizle="1" data-ad="' + esc(x[0]) + '">🚪 Ayrıldı</button></div>'; }).join('') + '</div>' +
      (gzl.length ? '<div class="ac soluk" style="margin:12px 0 6px">🚪 Bizden ayrılanlar (hata sayılmıyor)</div><div class="ksat-liste">' + gzl.map(function (x) { return '<div class="ksat"><div class="govde" style="flex:1;min-width:0"><div class="ad soluk">' + esc(x[0]) + '</div></div><button class="btn kucuk" data-tebgizle="0" data-ad="' + esc(x[0]) + '">↺ Geri al</button></div>'; }).join('') + '</div>' : '');
  } else {
    var g = { onemli: on, ihbar: ih, odeme: od, yapildi: yp }[D.tSuz] || on;
    var rms = function (x) { var m = String(x.rapor || '').match(/^(\d{2})\.(\d{2})\.(\d{4})/); return m ? +new Date(+m[3], +m[2] - 1, +m[1]) : 0; };
    if (D.tSuz !== 'yapildi') g = g.slice().sort(function (a, c) { var x = tebSon(a), y = tebSon(c); return (rms(c) - rms(a)) || ((x ? x.kalan : 1e4) - (y ? y.kalan : 1e4)); });
    var sonG = null;
    h += g.length ? '<div class="ksat-liste">' + g.map(function (x) {
      var ara = '';
      if (D.tSuz !== 'yapildi' && x.rapor !== sonG) { sonG = x.rapor; ara = '<div class="ac" style="padding:8px 4px 4px;font-weight:700;color:#fb923c">📥 ' + esc(x.rapor || 'Tarihsiz') + ' raporunda geldi</div>'; }
      return ara + '<div class="ksat ' + tebRenk(x) + '" data-tebac="' + esc(x.anahtar) + '" style="cursor:pointer"><div class="govde" style="flex:1;min-width:0">' +
        '<div class="ad">' + (tebYeni(x) ? '🆕 ' : '') + esc(x.mukellef) + '</div><div class="ac soluk">' + esc(x.aciklama) + (x.adet > 1 ? ' <b>×' + x.adet + '</b>' : '') + ' • ' + esc(x.birim) + (x.not ? ' • 📝' : '') + '</div>' +
        '<div class="ac">' + (tebRenk(x) === 'kirmizi' ? '<span class="kirmizi-y">⏰ ' : '📅 ') + esc(tebKalan(x)) + (tebRenk(x) === 'kirmizi' ? '</span>' : '') +
        ' <span class="soluk">tebliğ ' + esc(x.teblig) + '</span></div></div><span class="soluk">›</span></div>';
    }).join('') + '</div>' : '<div class="bos">' + (D.tSuz === 'yapildi' ? 'Yapılan yok.' : '✔ Bekleyen tebligat yok.') + '</div>';
  }
  h += '<div class="ac soluk" style="padding:6px">Liste ESUM\'daki "📬 Tebligat → e-Mükellef\'ten sorgula" ile güncellenir. Tebligatlar açılmaz, yalnız listelenir.' +
    (D.teb && D.teb.saat ? ' • ' + esc(once(D.teb.saat)) : '') + '</div>';
  return h;
}
function tebBul(a) { return tebListe().filter(function (x) { return x.anahtar === a; })[0]; }
function tebDetay(a) {
  var x = tebBul(a); if (!x) return;
  var sat = function (e, v) { return v ? '<div class="ac"><span class="soluk">' + e + ':</span> ' + v + '</div>' : ''; };
  var nt = String(x.not || '').split('  — ')[0];
  var h = '<div class="tutamak"></div><h2>' + esc(x.mukellef) + '</h2>' +
    '<div style="margin:6px 0 10px"><span class="hap ' + (tebGrup(x) === 'Önemli' ? 'kirmizi' : tebGrup(x) === 'İhbarname' ? 'amber' : 'mavi') + '">' + esc(x.aciklama) + (x.adet > 1 ? ' ×' + x.adet : '') + '</span> ' +
    (tebBekliyor(x) ? '<span class="hap amber">Bekliyor</span>' : '<span class="hap yesil">✔ Yapıldı</span>') + '</div>' +
    '<div class="kart">' + sat('Birim', esc(x.birim)) + sat('Gönderim', esc(x.gonderim)) + sat('Tebliğ', esc(x.teblig)) +
      sat('Son gün', '<b>' + esc(tebKalan(x)) + '</b> (' + tebSure(x) + ' gün)') +
      sat('Yapan', x.yapan ? esc(x.yapan) + ' • ' + esc(x.yapilma) : '') + sat('Not', x.not ? esc(x.not) : '') + '</div>' +
    tebPdfDugme(x) +
    '<textarea id="teb-not" rows="3" placeholder="Not (ofis ortak)" style="width:100%;box-sizing:border-box">' + esc(nt) + '</textarea>' +
    '<div class="dugmeler" style="flex-wrap:wrap;gap:8px;margin-top:8px">' +
      (tebBekliyor(x) ? '<button class="btn ana kucuk" data-tebislem="yapildi" data-a="' + esc(x.anahtar) + '">✔ Yapıldı</button>'
                      : '<button class="btn kucuk" data-tebislem="geri" data-a="' + esc(x.anahtar) + '">↺ Geri al</button>') +
      '<button class="btn kucuk" data-tebislem="not" data-a="' + esc(x.anahtar) + '">💾 Notu kaydet</button>' +
    '</div><div id="teb-hata" class="hata"></div>';
  sayfaAc(h);
  tebPdfOnden(x);
}
function tebPdfDugme(x) {
  var l = x.pdf_hepsi || [];
  if (!l.length) return '';
  return '<div class="dugmeler" style="flex-wrap:wrap;gap:8px;margin:0 0 10px">' + l.map(function (p, i) {
    var ad = String(p.ad || '').split(' - ').pop().replace(/\.pdf$/i, '') || 'Tebligat';
    return '<button class="btn ana kucuk" data-tebpdf="' + i + '" data-a="' + esc(x.anahtar) + '">📄 ' + esc(ad) + (x.adet > 1 ? ' #' + p.sira : '') + '</button>';
  }).join('') + '</div><div id="teb-pdf"></div>';
}
// PDF: once telefon hafizasi (Cache API), yoksa panelden; ayrinti acilinca arka planda onceden alinir -> tiklayinca aninda
var TEB_PDF = {};
function tebPdfAl(p) {
  if (TEB_PDF[p.id]) return TEB_PDF[p.id];
  var anahtar = '/esum-teb-pdf/' + encodeURIComponent(p.id);
  var depo = window.caches ? caches.open('esum-cep-pdf').catch(function () { return null; }) : Promise.resolve(null);
  TEB_PDF[p.id] = depo.then(function (c) {
    return (c ? c.match(anahtar) : Promise.resolve(null)).then(function (r) {
      if (r) return r.blob().then(function (b) { return { ad: decodeURIComponent(r.headers.get('X-Ad') || '') || p.ad, blob: b }; });
      return oturumlu('cep_tebligat_pdf_al', { anahtar: p.anahtar, id: p.id }).then(function (j) {
        var s = atob(j.veri || ''), a = new Uint8Array(s.length);
        for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
        var b = new Blob([a], { type: 'application/pdf' });
        if (c) c.put(anahtar, new Response(b, { headers: { 'Content-Type': 'application/pdf', 'X-Ad': encodeURIComponent(j.ad || p.ad || '') } })).catch(function () {});
        return { ad: j.ad || p.ad, blob: b };
      });
    });
  });
  TEB_PDF[p.id].catch(function () { delete TEB_PDF[p.id]; });
  return TEB_PDF[p.id];
}
function tebPdfOnden(x) { (x.pdf_hepsi || []).slice(0, 4).forEach(function (p) { tebPdfAl(p).catch(function () {}); }); }
function tebPdf(btn) {
  var x = tebBul(btn.dataset.a); if (!x) return;
  var p = (x.pdf_hepsi || [])[+btn.dataset.tebpdf]; if (!p) return;
  var eski = btn.textContent; btn.disabled = true; btn.textContent = '⏳ Açılıyor…';
  tebPdfAl(p).then(function (r) {
    var u = URL.createObjectURL(r.blob);
    var k = $('#teb-pdf');
    if (k) k.innerHTML = '<a class="btn kucuk" style="display:inline-block;margin-bottom:10px" target="_blank" href="' + u + '" download="' + esc(r.ad || 'tebligat.pdf') + '">👉 ' + esc(r.ad || 'PDF') + ' — aç</a>';
    btn.textContent = eski; btn.disabled = false;
    try { window.open(u, '_blank'); } catch (e) {}
  }).catch(function (e) { var h = $('#teb-hata'); if (h) h.textContent = e.message; btn.textContent = eski; btn.disabled = false; });
}
function tebGizle(btn) {
  var ad = btn.dataset.ad, gizle = btn.dataset.tebgizle === '1';
  if (gizle && !confirm(ad + '\n\nBizden ayrıldı olarak işaretlensin mi? Artık hata sayılmaz.')) return;
  btn.disabled = true;
  oturumlu('cep_tebligat_gizle', { ad: ad, gizle: gizle }).then(function (j) {
    D.teb = j; yaz('cep_teb', D.teb); bildir(gizle ? '✔ Hata listesinden çıkarıldı' : '✔ Geri alındı'); tebSayfa();
  }).catch(function (e) { bildir(e.message); btn.disabled = false; });
}
function tebIslem(btn) {
  var a = btn.dataset.a, islem = btn.dataset.tebislem, x = tebBul(a); if (!x) return;
  var n = ($('#teb-not') || {}).value || '', eski = String(x.not || '').split('  — ')[0];
  if (islem !== 'not' && n.trim() === eski.trim()) n = '';
  btn.disabled = true;
  oturumlu('cep_tebligat_durum', { anahtar: a, anahtarlar: x.anahtarlar, islem: islem, not: n.trim() }).then(function (j) {
    var yen = {}; (j.tebligatlar || [j.tebligat]).forEach(function (y) { if (y) yen[y.anahtar] = y; });
    var l = tebHam(); for (var i = 0; i < l.length; i++) if (yen[l[i].anahtar]) l[i] = yen[l[i].anahtar];
    yaz('cep_teb', D.teb); bildir('✔ Kaydedildi'); ciz(); durumYaz(); tebDetay(a);
  }).catch(function (e) { var h = $('#teb-hata'); if (h) h.textContent = e.message; btn.disabled = false; });
}
