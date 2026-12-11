/* ESUM Cep — yonetim panelinin telefon uygulamasi.
 * Acilista son veriler telefondan aninda gosterilir, guncel veri arkadan gelir (WhatsApp gibi).
 * Yalniz okur: panelde hicbir sey degistirmez. Sifre saklanmaz; yalniz oturum anahtari saklanir. */
'use strict';
var API = 'https://script.google.com/macros/s/AKfycbyKBlKe9EtHGAn8C7x8X6d3yeU2SH3cbSEw92y_fLYcGcwrg_AyHUHC2hse15gOQK1H/exec';
var AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
var AYLAR_UZUN = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

var D = {                       // durum
  sekme: localStorage.getItem('cep_sekme') || 'ozet',
  ozet: oku('cep_ozet'), ed: oku('cep_ed'), yil: localStorage.getItem('cep_yil') || String(new Date().getFullYear()),
  edSuz: 'hepsi', edAra: '', akSuz: 'hepsi', akAra: '', akSay: 80, cihAra: '', yukleniyor: 0
};

function $(s, k) { return (k || document).querySelector(s); }
function oku(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function yaz(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
  return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function trKucuk(s) { return String(s || '').toLocaleLowerCase('tr-TR'); }
function tarih(s) {             // 'dd.MM.yyyy HH:mm:ss' -> Date
  var m = /^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s || ''));
  return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
}
function once(s) {              // '5 dk önce'
  var t = tarih(s); if (!t) return s || '';
  var d = (Date.now() - t.getTime()) / 60000;
  if (d < 1) return 'şimdi';
  if (d < 60) return Math.floor(d) + ' dk önce';
  if (d < 1440) return Math.floor(d / 60) + ' sa önce';
  if (d < 2880) return 'dün ' + String(s).slice(11, 16);
  return String(s).slice(0, 10);
}
function bas(s) { var p = String(s || '?').trim().split(/\s+/); return esc(((p[0] || '?')[0] + ((p[1] || '')[0] || '')).toLocaleUpperCase('tr-TR')); }
function boyut(b) { b = +b || 0; return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
function seviyeRenk(s) { s = trKucuk(s); return /hata|kritik|err/.test(s) ? 'kirmizi' : /uyar|warn/.test(s) ? 'amber' : ''; }
function bildir(m) {
  var b = $('#bildiri'); b.textContent = m; b.classList.remove('gizli');
  clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.classList.add('gizli'); }, 2600);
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
  if (!localStorage.getItem('cep_oturum')) return;
  D.yukleniyor++; durumYaz();
  var a = oturumlu('cep_ozet', { yenile: !!zorla }).then(function (j) { D.ozet = j; yaz('cep_ozet', j); });
  var b = oturumlu('cep_edefter', { yil: D.yil, yenile: !!zorla }).then(function (j) { D.ed = j; yaz('cep_ed', j); });
  return Promise.all([a, b]).catch(function (e) { bildir(e.message || 'Güncellenemedi'); })
    .then(function () { D.yukleniyor--; ciz(); durumYaz(); });
}

function durumYaz() {
  var d = $('#durum'), y = $('#yenile');
  if (D.yukleniyor > 0) { d.textContent = 'Güncelleniyor…'; d.classList.add('calisiyor'); y.classList.add('donuyor'); return; }
  d.classList.remove('calisiyor'); y.classList.remove('donuyor');
  var s = D.ozet && D.ozet.saat;
  d.textContent = s ? 'Son güncelleme: ' + once(s) + (navigator.onLine ? '' : ' • çevrimdışı') : 'Henüz veri yok';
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
  ['cep_oturum', 'cep_ozet', 'cep_ed'].forEach(function (k) { localStorage.removeItem(k); });
  D.ozet = D.ed = null; girisGoster();
}

// ------------------------------------------------------------------ e-defter hesaplari
function edOzet() {
  var ed = D.ed; if (!ed || !ed.firmalar) return null;
  var son = 0;
  ed.firmalar.forEach(function (f) { for (var a in f.m) if (f.m[a].s > 0 && +a > son) son = +a; });
  var r = { son: son, onayli: 0, onaysiz: 0, yok: 0, eksikFirma: 0, toplam: ed.firmalar.length };
  ed.firmalar.forEach(function (f) {
    var x = f.m[son]; if (!son) return;
    if (x && x.s === 2) r.onayli++; else if (x && x.s === 1) r.onaysiz++; else r.yok++;
    if (firmaEksik(f, son).length) r.eksikFirma++;
  });
  return r;
}
function firmaEksik(f, son) {
  var e = []; for (var a = 1; a <= son; a++) { var x = f.m[a]; if (!x || x.s === 0) e.push(a); } return e;
}
function firmaAdi(f) { return f.a || ('VKN ' + f.v); }

// ------------------------------------------------------------------ ekranlar
var BASLIK = { ozet: 'Özet', edefter: 'E-Defter', cihaz: 'Cihazlar', akis: 'Akış' };
function ciz() {
  document.querySelectorAll('.sek').forEach(function (b) { b.classList.toggle('secili', b.dataset.s === D.sekme); });
  $('#baslik').textContent = BASLIK[D.sekme];
  var m = $('#icerik'), ust = m.scrollTop, ayni = ciz.son === D.sekme;
  var f = { ozet: ekranOzet, edefter: ekranEdefter, cihaz: ekranCihaz, akis: ekranAkis }[D.sekme];
  m.innerHTML = f();
  ciz.son = D.sekme; m.scrollTop = ayni ? ust : 0;
  var ara = $('#ara', m); if (ara && ciz.odak) { ara.focus(); ara.setSelectionRange(ara.value.length, ara.value.length); }
}
function veriYok() { return '<div class="bos">' + (D.yukleniyor ? 'Veriler yükleniyor…' : 'Veri yok. Yenile düğmesine basın.') + '</div>'; }

function ekranOzet() {
  var o = D.ozet; if (!o) return veriYok();
  var h = '', e = edOzet();
  if (e && e.son) {
    h += '<div class="kart dokun" data-git="edefter"><h3>📒 E-Defter <span class="sag">' + D.yil + ' • ' + AYLAR_UZUN[e.son - 1] + '</span></h3>' +
      '<div class="izgara">' +
      '<div class="sayac yesil"><b>' + e.onayli + '</b><small>GİB onaylı</small></div>' +
      '<div class="sayac amber"><b>' + e.onaysiz + '</b><small>Onay bekliyor</small></div>' +
      '<div class="sayac kirmizi"><b>' + e.yok + '</b><small>Bu ay yok</small></div>' +
      '<div class="sayac"><b>' + e.eksikFirma + '<small> / ' + e.toplam + '</small></b><small>Eksik ayı olan firma</small></div>' +
      '</div></div>';
  }
  var bugun = new Date(); bugun.setHours(0, 0, 0, 0);
  var acik = o.cihazlar.filter(function (c) { var t = tarih(c[5]); return t && Date.now() - t < 15 * 60000; }).length;
  var hata = o.hareketler.filter(function (r) { var t = tarih(r[0]); return t && t >= bugun && seviyeRenk(r[5]) === 'kirmizi'; }).length;
  var bil = (o.bildirim || []).filter(function (b) { return !/kapand|çözüld|tamam/i.test(b[8] || ''); }).length;
  h += '<div class="izgara" style="margin-bottom:12px">' +
    '<div class="sayac mavi dokun" data-git="cihaz"><b>' + acik + '<small> / ' + o.cihazlar.length + '</small></b><small>Şu an açık bilgisayar</small></div>' +
    '<div class="sayac ' + (hata ? 'kirmizi' : 'yesil') + ' dokun" data-git="akis" data-suz="hata"><b>' + hata + '</b><small>Bugünkü hata</small></div>' +
    '<div class="sayac ' + (o.talepler.length ? 'amber' : '') + ' dokun" data-git="cihaz"><b>' + o.talepler.length + '</b><small>Bekleyen lisans talebi</small></div>' +
    '<div class="sayac ' + (bil ? 'amber' : '') + ' dokun" data-git="akis" data-suz="bildirim"><b>' + bil + '</b><small>Açık geri bildirim</small></div>' +
    '</div>';
  if (o.gecici && o.gecici.length) {
    h += '<div class="kart"><h3>🧾 Geçici vergi</h3>' + o.gecici.slice().sort(function (a, b) { return (tarih(b[4]) || 0) - (tarih(a[4]) || 0); }).slice(0, 8).map(function (r) {
      var rk = +r[9] ? 'kirmizi' : +r[8] ? 'amber' : 'yesil';
      return '<div class="satir"><span class="nokta ' + rk + '"></span><div class="govde"><div class="ad">' + esc(r[1]) + '</div>' +
        '<div class="ac">' + esc(r[2]) + ' • ' + esc(r[3]) + '</div>' +
        '<div class="ac">' + (r[7] ? '<span class="hap yesil">' + esc(r[7]) + ' tamam</span>' : '') +
        (+r[8] ? '<span class="hap amber">' + esc(r[8]) + ' uyarı</span>' : '') + (+r[9] ? '<span class="hap kirmizi">' + esc(r[9]) + ' hata</span>' : '') + '</div></div>' +
        '<div class="sag">' + esc(once(r[4])) + '</div></div>';
    }).join('') + '</div>';
  }
  if (o.kdv && o.kdv.length) {
    h += '<div class="kart"><h3>💰 KDV kontrol</h3>' + o.kdv.slice().sort(function (a, b) { return (tarih(b[3]) || 0) - (tarih(a[3]) || 0); }).slice(0, 8).map(function (r) {
      var rk = seviyeRenk(r[4]) || (+r[8] ? 'kirmizi' : +r[7] ? 'amber' : 'yesil');
      return '<div class="satir"><span class="nokta ' + rk + '"></span><div class="govde"><div class="ad">' + esc(r[0]) + '</div>' +
        '<div class="ac">' + esc(r[1]) + ' • ' + esc(r[2]) + (r[5] ? ' • uyum %' + esc(r[5]) : '') + '</div>' +
        (r[9] ? '<div class="ac"><span class="hap mavi">' + esc(r[9]) + '</span></div>' : '') + '</div>' +
        '<div class="sag">' + esc(once(r[3])) + '</div></div>';
    }).join('') + '</div>';
  }
  h += '<div class="kart"><h3>⚡ Son hareketler <span class="sag dokun" data-git="akis">Tümü ›</span></h3>' +
    o.hareketler.slice(0, 6).map(hareketSatir).join('') + '</div>';
  h += '<button class="btn devami" id="cikis">Çıkış yap</button>';
  return h;
}

function ekranEdefter() {
  var ed = D.ed; if (!ed) return veriYok();
  var son = (edOzet() || {}).son || 0, q = trKucuk(D.edAra);
  var liste = ed.firmalar.filter(function (f) {
    if (q && trKucuk(firmaAdi(f) + ' ' + f.v).indexOf(q) < 0) return false;
    if (D.edSuz === 'eksik') return firmaEksik(f, son).length > 0;
    if (D.edSuz === 'onaysiz') { for (var a in f.m) if (f.m[a].s === 1) return true; return false; }
    if (D.edSuz === '3aylik') return /3/.test(f.b);
    return true;
  }).sort(function (a, b) { return firmaAdi(a).localeCompare(firmaAdi(b), 'tr'); });
  var yy = new Date().getFullYear(), yillar = [];
  for (var y = yy; y >= 2026; y--) yillar.push(y);
  var h = '<div class="arac"><input id="ara" data-ara="ed" placeholder="Firma ya da VKN ara" value="' + esc(D.edAra) + '">' +
    '<div class="cipler">' +
    yillar.map(function (y) { return '<button class="cip' + (String(y) === D.yil ? ' secili' : '') + '" data-yil="' + y + '">' + y + '</button>'; }).join('') +
    [['hepsi', 'Tümü'], ['eksik', 'Eksik'], ['onaysiz', 'Onay bekleyen'], ['3aylik', '3 aylık']].map(function (c) {
      return '<button class="cip' + (D.edSuz === c[0] ? ' secili' : '') + '" data-edsuz="' + c[0] + '">' + c[1] + '</button>';
    }).join('') + '</div></div>';
  if (!liste.length) return h + '<div class="bos">Kayıt yok.</div>';
  h += '<div class="kart" style="padding:4px 12px">' + liste.map(function (f) {
    var ek = firmaEksik(f, son);
    var aylar = ''; for (var a = 1; a <= 12; a++) {
      var x = f.m[a], c = x && x.s ? 's' + x.s : (a <= son ? 'eksik' : '');
      aylar += '<div class="ay ' + c + '">' + AYLAR[a - 1][0] + '</div>';
    }
    return '<div class="satir dokun" data-firma="' + esc(f.v) + '" style="flex-direction:column;gap:0">' +
      '<div style="display:flex;width:100%;gap:8px"><div class="govde"><div class="ad">' + esc(firmaAdi(f)) + '</div>' +
      '<div class="ac">VKN ' + esc(f.v) + (f.b ? ' • ' + esc(f.b) : '') + '</div></div>' +
      (ek.length ? '<span class="hap kirmizi">' + ek.length + ' ay eksik</span>' : '<span class="hap yesil">Tam</span>') + '</div>' +
      '<div class="aylar" style="width:100%">' + aylar + '</div></div>';
  }).join('') + '</div><div class="bos" style="padding:10px">' + liste.length + ' firma • Güncelleme ' + esc(once(ed.saat)) + '</div>';
  return h;
}

function firmaSayfa(v) {
  var f = (D.ed.firmalar || []).filter(function (x) { return x.v === v; })[0]; if (!f) return;
  var son = (edOzet() || {}).son || 0, h = '<div class="tutamak"></div><h2>' + esc(firmaAdi(f)) + '</h2>' +
    '<div class="ac soluk">VKN ' + esc(f.v) + (f.b ? ' • ' + esc(f.b) + ' berat' : '') + ' • ' + D.yil + '</div><div class="ay-buyuk">';
  for (var a = 1; a <= 12; a++) {
    var x = f.m[a], c = x && x.s ? 's' + x.s : (a <= son ? 'eksik' : '');
    var t = x && x.s === 2 ? '✔ Onaylı' : x && x.s === 1 ? '⏳ Onaysız' : (a <= son ? '✖ Yok' : '');
    h += '<div class="ay ' + c + '">' + AYLAR_UZUN[a - 1] + '<small>' + t + '</small></div>';
  }
  h += '</div>';
  var pdfler = [];
  for (var b = 12; b >= 1; b--) if (f.m[b] && f.m[b].p) f.m[b].p.forEach(function (p) { pdfler.push([b, p]); });
  h += '<h3 style="margin:8px 0 0;font-size:15px">Berat PDF’leri</h3>';
  h += pdfler.length ? pdfler.map(function (z) {
    return '<button class="pdf" data-pdf="' + esc(z[1][1]) + '" data-ad="' + esc(firmaAdi(f) + ' ' + AYLAR_UZUN[z[0] - 1] + ' ' + z[1][0]) + '">' +
      '<span class="simge">📄</span><span class="govde"><div class="ad">' + AYLAR_UZUN[z[0] - 1] + ' • ' + esc(z[1][0]) + '</div>' +
      '<div class="ac soluk">' + boyut(z[1][2]) + ' • dokun, aç</div></span></button>';
  }).join('') : '<div class="bos" style="padding:16px">Bu yıl için PDF yok.</div>';
  sayfaAc(h);
}

function ekranCihaz() {
  var o = D.ozet; if (!o) return veriYok();
  var h = '';
  if (o.talepler.length) {
    h += '<div class="kart"><h3>🔑 Bekleyen lisans talepleri</h3>' + o.talepler.map(function (t) {
      return '<div class="satir"><span class="nokta amber"></span><div class="govde"><div class="ad">' + esc(t[2] || t[1]) + '</div>' +
        '<div class="ac">' + esc(t[3]) + ' • ' + esc(t[1]) + '</div>' + (t[4] ? '<div class="ac">' + esc(t[4]) + '</div>' : '') + '</div>' +
        '<div class="sag">' + esc(once(t[0])) + '</div></div>';
    }).join('') + '<div class="ac soluk" style="padding-top:8px">Lisans üretmek için yönetim panelini kullanın.</div></div>';
  }
  var q = trKucuk(D.cihAra);
  var liste = o.cihazlar.filter(function (c) { return !q || trKucuk(c.join(' ')).indexOf(q) >= 0; })
    .sort(function (a, b) { return (tarih(b[5]) || 0) - (tarih(a[5]) || 0); });
  h += '<div class="arac"><input id="ara" data-ara="cih" placeholder="Bilgisayar, kullanıcı, ofis ara" value="' + esc(D.cihAra) + '"></div>';
  var gruplar = {};
  liste.forEach(function (c) { (gruplar[c[7] || 'DAĞDELEN MÜŞAVİRLİK'] = gruplar[c[7] || 'DAĞDELEN MÜŞAVİRLİK'] || []).push(c); });
  Object.keys(gruplar).sort().forEach(function (g) {
    h += '<div class="kart" style="padding:4px 12px"><h3 style="margin:10px 0 0">🏢 ' + esc(g) + ' <span class="sag">' + gruplar[g].length + '</span></h3>' +
      gruplar[g].map(function (c) {
        var t = tarih(c[5]), dk = t ? (Date.now() - t) / 60000 : 1e9;
        var rk = c[6] === 'İptal' ? 'kirmizi' : dk < 15 ? 'yesil' : dk < 1440 ? 'amber' : '';
        var dr = c[6] === 'İptal' ? 'Kapalı' : dk < 15 ? 'Açık' : once(c[5]);
        return '<div class="satir"><div class="avatar">' + bas(c[2]) + '</div><div class="govde">' +
          '<div class="ad">' + esc(c[2] || c[0]) + '</div><div class="ac">' + esc(c[3]) + ' • ' + esc(c[1]) + '</div>' +
          '<div class="ac">' + (c[8] ? '<span class="hap ' + (/Yönetici/.test(c[8]) ? 'mavi' : 'yesil') + '">' + esc(c[8]) + '</span>' : '<span class="hap kirmizi">Lisans yok</span>') +
          '<span class="hap">' + esc(c[4]) + '</span></div></div>' +
          '<div class="sag"><span class="nokta ' + rk + '" style="display:inline-block;margin:0 4px 0 0"></span>' + esc(dr) + '</div></div>';
      }).join('') + '</div>';
  });
  return h;
}

function hareketSatir(r) {
  return '<div class="satir"><span class="nokta ' + seviyeRenk(r[5]) + '"></span><div class="govde">' +
    '<div class="ad">' + esc(r[8] || r[4]) + '</div>' +
    '<div class="ac">' + esc(r[2] || r[1]) + (r[6] ? ' • ' + esc(r[6]) : '') + (r[7] ? ' • ' + esc(r[7]) : '') + '</div>' +
    '<div class="ac"><span class="hap">' + esc(r[4]) + '</span></div></div>' +
    '<div class="sag">' + esc(once(r[0])) + '</div></div>';
}

function ekranAkis() {
  var o = D.ozet; if (!o) return veriYok();
  var h = '<div class="arac"><input id="ara" data-ara="ak" placeholder="Firma, bilgisayar, işlem ara" value="' + esc(D.akAra) + '">' +
    '<div class="cipler">' + [['hepsi', 'Tümü'], ['hata', 'Hatalar'], ['uyari', 'Uyarılar'], ['bildirim', 'Geri bildirimler']].map(function (c) {
      return '<button class="cip' + (D.akSuz === c[0] ? ' secili' : '') + '" data-aksuz="' + c[0] + '">' + c[1] + '</button>';
    }).join('') + '</div></div>';
  var q = trKucuk(D.akAra);
  if (D.akSuz === 'bildirim') {
    var bl = (o.bildirim || []).filter(function (b) { return !q || trKucuk(b.join(' ')).indexOf(q) >= 0; });
    return h + (bl.length ? '<div class="kart" style="padding:4px 12px">' + bl.map(function (b) {
      var acik = !/kapand|çözüld|tamam/i.test(b[8] || '');
      return '<div class="satir"><span class="nokta ' + (acik ? 'amber' : 'yesil') + '"></span><div class="govde">' +
        '<div class="ad">' + esc(b[5]) + (b[6] ? ' • ' + esc(b[6]) : '') + '</div>' +
        '<div class="ac" style="white-space:pre-wrap">' + esc(b[7]) + '</div>' +
        '<div class="ac">' + esc(b[4]) + ' • ' + esc(b[2]) + ' <span class="hap ' + (acik ? 'amber' : 'yesil') + '">' + esc(b[8] || 'Yeni') + '</span></div>' +
        (b[9] ? '<div class="ac" style="color:#93c5fd">↳ ' + esc(b[9]) + '</div>' : '') + '</div>' +
        '<div class="sag">' + esc(once(b[1])) + '</div></div>';
    }).join('') + '</div>' : '<div class="bos">Geri bildirim yok.</div>');
  }
  var liste = o.hareketler.filter(function (r) {
    if (D.akSuz === 'hata' && seviyeRenk(r[5]) !== 'kirmizi') return false;
    if (D.akSuz === 'uyari' && seviyeRenk(r[5]) !== 'amber') return false;
    return !q || trKucuk(r.join(' ')).indexOf(q) >= 0;
  });
  if (!liste.length) return h + '<div class="bos">Kayıt yok.</div>';
  h += '<div class="kart" style="padding:4px 12px">' + liste.slice(0, D.akSay).map(hareketSatir).join('') + '</div>';
  if (liste.length > D.akSay) h += '<button class="btn devami" id="devami">Daha fazla göster (' + (liste.length - D.akSay) + ')</button>';
  return h;
}

// ------------------------------------------------------------------ alt sayfa + pdf
function sayfaAc(h) { var s = $('#sayfa'); s.innerHTML = h; s.scrollTop = 0; s.classList.remove('gizli'); $('#perde').classList.remove('gizli'); history.pushState({ s: 1 }, ''); }
function sayfaKapat() { $('#sayfa').classList.add('gizli'); $('#perde').classList.add('gizli'); }
window.addEventListener('popstate', function () { if (!$('#sayfa').classList.contains('gizli')) sayfaKapat(); });

function pdfAc(id, ad, dugme) {
  var eski = dugme.innerHTML, parcalar = [], bas = 0;
  dugme.disabled = true;
  function sonraki() {
    $('.ac', dugme).textContent = 'İndiriliyor…';
    return oturumlu('cep_indir', { id: id, bas: bas }).then(function (j) {
      var ikili = atob(j.veri), u = new Uint8Array(ikili.length);
      for (var i = 0; i < ikili.length; i++) u[i] = ikili.charCodeAt(i);
      parcalar.push(u); bas += u.length;
      if (bas < j.toplam && u.length) return sonraki();
    });
  }
  sonraki().then(function () {
    var blob = new Blob(parcalar, { type: 'application/pdf' }), url = URL.createObjectURL(blob);
    var adi = ad.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\.pdf$/i, '') + '.pdf';
    var file = null; try { file = new File([blob], adi, { type: 'application/pdf' }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: adi }).catch(function () {});
    }
    var a = document.createElement('a'); a.href = url; a.download = adi; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }).catch(function (e) { bildir(e.message); })
    .then(function () { dugme.disabled = false; dugme.innerHTML = eski; });
}

// ------------------------------------------------------------------ olaylar
document.addEventListener('click', function (e) {
  var t = e.target.closest('button, [data-git], [data-firma]'); if (!t) return;
  if (t.classList.contains('sek')) { D.sekme = t.dataset.s; localStorage.setItem('cep_sekme', D.sekme); ciz.odak = false; ciz(); return; }
  if (t.id === 'yenile') { guncelle(true); return; }
  if (t.id === 'g-btn') { giris(); return; }
  if (t.id === 'cikis') { if (confirm('Bu telefondan çıkış yapılsın mı?')) cikis(); return; }
  if (t.id === 'devami') { D.akSay += 100; ciz(); return; }
  if (t.dataset.git) { D.sekme = t.dataset.git; if (t.dataset.suz) D.akSuz = t.dataset.suz; localStorage.setItem('cep_sekme', D.sekme); ciz.odak = false; ciz(); return; }
  if (t.dataset.yil) {
    if (t.dataset.yil === D.yil) return;
    D.yil = t.dataset.yil; localStorage.setItem('cep_yil', D.yil); D.ed = null; ciz();
    D.yukleniyor++; durumYaz();
    oturumlu('cep_edefter', { yil: D.yil }).then(function (j) { D.ed = j; yaz('cep_ed', j); })
      .catch(function (er) { bildir(er.message); }).then(function () { D.yukleniyor--; ciz(); durumYaz(); });
    return;
  }
  if (t.dataset.edsuz) { D.edSuz = t.dataset.edsuz; ciz.odak = false; ciz(); return; }
  if (t.dataset.aksuz) { D.akSuz = t.dataset.aksuz; D.akSay = 80; ciz.odak = false; ciz(); return; }
  if (t.dataset.firma) { firmaSayfa(t.dataset.firma); return; }
  if (t.dataset.pdf) { pdfAc(t.dataset.pdf, t.dataset.ad || 'berat', t); return; }
});
$('#perde').addEventListener('click', function () { history.back(); });
document.addEventListener('input', function (e) {
  var a = e.target.dataset && e.target.dataset.ara; if (!a) return;
  var v = e.target.value;
  if (a === 'ed') D.edAra = v; else if (a === 'ak') { D.akAra = v; D.akSay = 80; } else D.cihAra = v;
  ciz.odak = true; clearTimeout(ciz.t); ciz.t = setTimeout(ciz, 150);
});
$('#g-sifre').addEventListener('keydown', function (e) { if (e.key === 'Enter') giris(); });
document.addEventListener('visibilitychange', function () {    // uygulamaya donuldugunde sessizce yenile
  if (document.visibilityState === 'visible' && localStorage.getItem('cep_oturum')) {
    var t = D.ozet && tarih(D.ozet.saat);
    if (!t || Date.now() - t > 60000) guncelle();
  }
});
window.addEventListener('online', function () { guncelle(); });
setInterval(durumYaz, 30000);

// ------------------------------------------------------------------ basla
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
if (localStorage.getItem('cep_oturum')) { uygGoster(); guncelle(); } else girisGoster();
