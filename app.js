"use strict";
/* Finanze: PWA. Data live in Google Drive (dati.json) through a personal Apps Script; a Google Sheet copy is rebuilt after each change.
   Investments follow the logic of the "Gestione finanziaria" workbook; income and expenses follow Money Manager.
   Copyright (C) 2026 comevuoitu. Free software under the GNU General Public License, version 3 or (at your option)
   any later version: see LICENSE. It comes with no warranty. */

// ---------------------------------------------------------------- config & state
const VERSION = "2.11";
// Browser storage is shared by every app on the same site (e.g. several apps on one github.io address):
// all keys of this app start with "finanze." and nothing else is ever read, written or removed.
const LS = { cfg: "finanze.cfg", cache: "finanze.cache", pref: "finanze.pref", gruppi: "finanze.gruppi", coda: "finanze.gcoda", inviti: "finanze.inviti", cambi: "finanze.cambi", linkInviti: "finanze.linkinv" };
(function migraChiavi() { // versions before 2.0 used "fin.": move only those six keys, once
  try { ["cfg", "cache", "pref", "gruppi", "gcoda", "inviti"].forEach(k => { const o = "fin." + k, n = "finanze." + k, v = localStorage.getItem(o); if (v != null) { if (localStorage.getItem(n) == null) localStorage.setItem(n, v); localStorage.removeItem(o); } }); } catch (e) {}
})();
const TEST = window.FIN_TEST || null;
const ART = !TEST && !!window.FIN_ART; // version opened inside claude.ai: data in the page's private store instead of Google Drive
const SV = { db: null, base: "", saved: {}, dl: null, busy: null };
const S = { cfg: load(LS.cfg) || { url: "", key: "" }, data: null, etag: null, pending: [], sync: "idle", sheetUrl: null, sheetTimer: null, flushTimer: null,
  pref: load(LS.pref) || { range: "tutto", cur: "EUR", conto: "" } };

function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function drop(k) { try { localStorage.removeItem(k); } catch (e) {} }
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NF2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const NF0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const ok = v => v != null && !isNaN(v);
const HIDE = () => !!(S && S.pref && S.pref.hide), MASK = "•••••";
const eur = v => HIDE() ? MASK + " €" : ok(v) ? (v < 0 ? "−" : "") + NF2.format(Math.abs(v)) + " €" : "–";
const eur0 = v => HIDE() ? MASK + " €" : ok(v) ? (v < 0 ? "−" : "") + NF0.format(Math.abs(v)) + " €" : "–";
const sgn = v => HIDE() ? MASK + " €" : ok(v) ? (v > 0.004 ? "+" : v < -0.004 ? "−" : "") + NF2.format(Math.abs(v)) + " €" : "–";
const pct = (v, d = 2) => ok(v) && isFinite(v) ? (v * 100).toFixed(d).replace(".", ",") + "%" : "–";
const spct = (v, d = 2) => ok(v) && isFinite(v) ? (v > 0.00005 ? "+" : v < -0.00005 ? "−" : "") + Math.abs(v * 100).toFixed(d).replace(".", ",") + "%" : "–";
const money = (v, cur) => !cur || cur === "EUR" ? eur(v) : HIDE() ? MASK + " " + cur : NF2.format(v) + " " + cur;
const r2 = v => Math.round(v * 100) / 100;
const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const dmy = iso => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "–";
const toDate = iso => new Date(iso.slice(0, 10) + "T12:00:00");
const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const MESI_L = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const GIORNI = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const ymOf = iso => iso.slice(0, 7);
const ymAdd = (ym, n) => { let y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + pad(m + 1); };
const ymLabel = ym => MESI_L[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4);
const ymShort = ym => MESI[+ym.slice(5, 7) - 1] + " " + ym.slice(2, 4);
// a date n months later, keeping the day when the month has it (31 January + 1 month = 28 or 29 February)
const addMesi = (iso, n) => { const [y, m, d] = iso.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)), ult = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return t.getUTCFullYear() + "-" + String(t.getUTCMonth() + 1).padStart(2, "0") + "-" + String(Math.min(d, ult)).padStart(2, "0"); };
const giorniTra = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
// Interest credited during the life of a deposit (2.6): every year or every three months, net of withholding tax and
// stamp duty, plus the last piece at maturity when it does not fall on a credit date. Only dates up to today.
function accreditiDeposito(d, c = CF(), oggi = todayISO()) {
  const passo = d.accredito === "anno" ? 12 : d.accredito === "trimestre" ? 3 : 0;
  if (!passo || !d.inizio || !d.scadenza || !(d.importo > 0)) return [];
  const annuo = d.importo * d.tasso * (1 - (c.ritenuta || 0)) - d.importo * (c.bollo || 0), out = [];
  let prima = d.inizio;
  for (let k = 1; k < 400; k++) {
    let data = addMesi(d.inizio, passo * k), f = passo / 12;
    if (data >= d.scadenza) { data = d.scadenza; f = giorniTra(prima, data) / 365; }
    if (data > oggi) break;
    if (f > 0) out.push({ data, e: r2(annuo * f) });
    if (data === d.scadenza) break;
    prima = data;
  }
  return out;
}
const accreditati = d => sum(accreditiDeposito(d), x => x.e);
// The credits become incomes in Movimenti, once each (also on the account of the deposit, when it has one).
function accreditaInteressi() {
  if (!S.data) return;
  D().depositi.forEach(d => {
    if (!d.intMov) return;
    const fatti = d.accreditati || [], nuovi = accreditiDeposito(d).filter(x => !fatti.includes(x.data) && x.e > 0);
    if (!nuovi.length) return;
    nuovi.forEach(x => { const m = { id: "int" + d.id.replace(/[^A-Za-z0-9]/g, "") + x.data.replace(/-/g, ""), d: x.data + "T09:00", t: "e", c: "Interessi", n: "Interessi " + d.nome, e: x.e }; if (d.conto) m.a = d.conto; commit({ op: "mov", item: m }); });
    commit({ op: "dep", item: Object.assign({}, d, { accreditati: fatti.concat(nuovi.map(x => x.data)) }) }, nuovi.length === 1 ? `Interessi accreditati: ${eur(nuovi[0].e)} da ${d.nome}` : `${nuovi.length} accrediti di interessi aggiunti ai Movimenti`);
  });
}
const monthsBetween = (a, b) => { const A = toDate(a), B = toDate(b); return (B.getFullYear() - A.getFullYear()) * 12 + B.getMonth() - A.getMonth() - (B.getDate() < A.getDate() ? 1 : 0); };
const uid = p => (p || "x") + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function parseNum(raw) {
  if (raw == null) return null; let s = String(raw).trim().replace(/[€\s%]/g, ""); if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s); return isNaN(n) ? null : n;
}
const inNum = (v, d) => v == null ? "" : (d != null ? String(+v.toFixed(d)) : String(v)).replace(".", ",");
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); }
const IC = {
  chev: '<svg class="chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  filtro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M7 12h10M10 17h4"/></svg>',
  dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  ref: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>',
  bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 9l9-5 9 5M5 9v9M10 9v9M14 9v9M19 9v9M3 20h18"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 3 8-8"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>',
  cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeoff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.6A10 10 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.9M6.4 6.5C3.9 8.2 2.5 12 2.5 12S6 18.5 12 18.5a9.5 9.5 0 0 0 4.5-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>',
  scale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M5 20h14M6 8l-3 6h6zM18 8l-3 6h6zM6 8h12"/></svg>',
};

// ---------------------------------------------------------------- data access
const D = () => S.data;
const CF = (data = S.data) => data.config;
const nomi = k => (CF().nomi || {})[k] || { depositi: "Depositi", titoli: "Titoli", fondo: "Fondo pensione" }[k];
const fx = (cur, data = S.data) => !cur || cur === "EUR" ? 1 : ((CF(data).cambi || {})[cur] || 1);
const catList = t => (S.data.categorie[t] || []);
const catOf = (t, nome) => catList(t).find(c => c.nome === nome);
const catColor = (t, nome) => (catOf(t, nome) || {}).colore || "#7f8ea3";
const COLORS = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c", "#9085e9", "#e66767", "#2bb3c0", "#b07a4f", "#8fbf3a", "#7f8ea3"];
const CLASS_COL = ["#4ea1ff", "#f0b13a", "#2fbf8f", "#b49cff", "#ff8fb1", "#5cc8ba"];

// ---------------------------------------------------------------- account balances (2.2)
// A liquidity account written by hand keeps its number. One that "follows the movements" starts from the balance
// written at a moment (base) and adds what happened after it: income, expenses (the amount that left the account, x,
// when it differs from the spending), transfers in and out, purchases and sales of titles, new deposits.
// Movements count for an account when they use its name or one of the payment methods linked to it.
// transfer sides outside the liquidity: money lent or given back in shared groups, money going to or coming from investments
const FUORI = "Spese comuni", INVEST = "Investimenti", ESTERNI = [FUORI, INVEST];
// items with a date and no time (purchases, deposits) count from the day of the written balance on; if the balance
// was written for the end of a past day ("T23:59"), from the next day
const dopoBase = (d, base) => base.endsWith("T23:59") ? d.slice(0, 10) > base.slice(0, 10) : d.length === 10 ? d >= base.slice(0, 10) : d >= base;
function usaConto(L, nome) { return !!nome && (nome === L.nome || (L.metodi || []).includes(nome)); }
function effetto(m, L) { // what one movement does to one account
  if (m.t === "e") return usaConto(L, m.a) ? m.e : 0;
  if (m.t === "u") return usaConto(L, m.a) ? -(m.x != null ? m.x : m.e) : 0;
  if (m.t === "g") return (usaConto(L, m.a2) ? m.e : 0) - (usaConto(L, m.a) ? m.e : 0);
  return 0;
}
// When a true balance is written, whatever is already dated from that moment to the end of that day is inside it: those ids
// are kept in "inclusi" so they are not added twice. Something dated on a later day is never inside it (2.9): it counts
// when its day comes, even if its id was put in "inclusi" by an older version.
const stessoGiorno = (d, base) => d.slice(0, 10) === base.slice(0, 10);
function inclusiAl(base, data = S.data) {
  const dentro = d => d && dopoBase(d, base) && stessoGiorno(d, base);
  return data.movimenti.filter(m => dentro(m.d)).map(m => m.id)
    .concat(data.acquisti.filter(a => dentro(a.data)).map(a => a.id), data.depositi.filter(d => dentro(d.inizio)).map(d => d.id));
}
const dopoSegno = (s, id, d) => dopoBase(d, s.d) && !(stessoGiorno(d, s.d) && (s.inclusi || []).includes(id)); // s: a written balance {d, v, inclusi}
const conta = (L, id, d) => !!L.base && d.slice(0, 10) <= todayISO() && dopoSegno({ d: L.base, inclusi: L.inclusi }, id, d);
// a new true balance for an account: the one before goes in "correzioni", so the account page can show what did not add up
function ribasa(x, v, base, inclusi) {
  // interest earned and not yet paid (monthly or yearly credits) goes on with the new balance
  const resto = x.base && x.tasso > 0 && stessoGiorno(base, todayISO()) ? Math.round(storiaConto(x).resto * 1000) / 1000 : 0;
  if (x.base) x.correzioni = (x.correzioni || []).concat([segnoDi(x)]).filter(c => c.d < base).slice(-60);
  x.valore = v; x.base = base; x.inclusi = inclusi; if (resto) x.resto = resto; else delete x.resto;
  return x;
}
const segnoDi = L => { const s = { d: L.base, v: L.valore || 0, inclusi: L.inclusi || [] }; if (L.tasso > 0) Object.assign(s, { tasso: L.tasso, ogni: L.ogni || "giorno" }, L.scadInt ? { scadInt: L.scadInt } : {}, L.resto ? { resto: L.resto } : {}); return s; };
// Accounts that pay interest (2.10): every day the balance of the evening earns rate / 365, minus the withholding tax, and it is
// credited every day, month or year, or on the last day. Fractions of a cent are carried on, so nothing is lost by rounding.
const giornoDopo = g => new Date(Date.parse(g + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
const OGNI = { giorno: "ogni giorno", mese: "ogni mese", anno: "ogni anno" };
function interessiConto(s, ev, fino, rit) { // s: written balance with tasso; ev: what counts after it; fino: the next written balance
  const lista = [], oggi = todayISO(), per = {}; let v = Math.round(s.v * 100), acc = s.resto || 0, g = s.d.slice(0, 10);
  if (!(s.tasso > 0)) return { lista, resto: 0 };
  ev.forEach(e => { const k = e.d.slice(0, 10) < g ? g : e.d.slice(0, 10); per[k] = (per[k] || 0) + e.k; });
  while (g < oggi) {
    const dom = giornoDopo(g), d = dom + "T00:00"; if (fino && d >= fino) break;
    v += per[g] || 0;
    if (!s.scadInt || g < s.scadInt) acc += Math.max(0, v) * s.tasso * (1 - rit) / 365;
    if (dom === s.scadInt || (s.ogni === "anno" ? dom.slice(5) === "01-01" : s.ogni === "mese" ? dom.slice(8) === "01" : true)) {
      const k = Math.round(acc); if (k >= 1) { acc -= k; v += k; lista.push({ id: "int" + dom, d, k, int: true }); }
    }
    g = dom;
  }
  return { lista, resto: acc };
}
// where the balance of an account counts: my liquidity (default), the deposits, or nowhere (a shared account)
const doveConta = L => L.conta === "depositi" ? "depositi" : L.conta === "no" ? "no" : "liquidita";
// The story of one account: everything that touches it, newest first, with the balance after each thing. From each written
// balance to the next one it adds the movements; before the first written balance it goes backwards from it.
function storiaConto(L, data = S.data) {
  const c100 = v => Math.round(v * 100), oggi = todayISO(), ev = [];
  data.movimenti.forEach(m => { if (usaConto(L, m.a) || (m.t === "g" && usaConto(L, m.a2))) ev.push({ id: m.id, d: m.d, k: c100(effetto(m, L)), m }); });
  data.acquisti.forEach(a => { if (a.conto === L.nome && a.data) { const t = data.titoli.find(x => x.id === a.titolo) || {}; ev.push({ id: a.id, d: a.data, k: -c100(a.quote * a.prezzo * fx(t.valuta, data)), acq: a, nome: t.nome || "Titolo" }); } });
  data.depositi.forEach(d => { if (d.conto === L.nome && d.inizio) ev.push({ id: d.id, d: d.inizio, k: -c100(d.importo), dep: d, nome: d.nome || "Deposito" }); });
  ev.reverse().sort((a, b) => a.d.localeCompare(b.d)); // oldest first
  const futuri = ev.filter(e => e.d.slice(0, 10) > oggi).reverse(), fatti = ev.filter(e => e.d.slice(0, 10) <= oggi);
  if (!L.base) return { righe: fatti.reverse(), futuri, segni: 0, oggi: c100(L.valore || 0), resto: 0 };
  const segni = (L.correzioni || []).filter(c => c.d < L.base).concat([segnoDi(L)]), rit = data.config.ritenuta || 0;
  const tratti = [[]].concat(segni.map(() => []));
  fatti.forEach(e => { let i = segni.length - 1; while (i >= 0 && !dopoSegno(segni[i], e.id, e.d)) i--; tratti[i + 1].push(e); });
  const righe = [];
  let v = c100(segni[0].v); // before the first written balance: backwards
  for (let i = tratti[0].length - 1; i >= 0; i--) { tratti[0][i].saldo = v; v -= tratti[0][i].k; }
  righe.push(...tratti[0]);
  let prima = null, resto = 0;
  segni.forEach((s, i) => {
    v = c100(s.v); righe.push({ segno: s, d: s.d, saldo: v, calcolato: prima, diff: prima == null ? null : v - prima });
    const int = interessiConto(s, tratti[i + 1], segni[i + 1] && segni[i + 1].d, rit); resto = int.resto;
    (int.lista.length ? tratti[i + 1].concat(int.lista).sort((a, b) => a.d.localeCompare(b.d)) : tratti[i + 1]).forEach(e => {
      v += e.k; e.saldo = v; const u = righe[righe.length - 1];
      if (e.int && u.int && u.d.slice(0, 7) === e.d.slice(0, 7)) { u.k += e.k; u.d = e.d; u.saldo = v; } // interest of days in a row: one line
      else { if (e.int) e.dal = e.d; righe.push(e); }
    });
    prima = v;
  });
  return { righe: righe.reverse(), futuri, segni: segni.length, oggi: v, resto };
}
function saldiConti(data = S.data) {
  const out = {};
  (data.config.liquidi || []).forEach(L => {
    if (!L.base) { out[L.id] = L.valore || 0; return; }
    if (L.tasso > 0) { out[L.id] = storiaConto(L, data).oggi / 100; return; }
    const c100 = v => Math.round(v * 100); let v = c100(L.valore || 0); // in cents, one item at a time, exactly like storiaConto
    data.movimenti.forEach(m => { if (conta(L, m.id, m.d)) v += c100(effetto(m, L)); });
    data.acquisti.forEach(a => { if (a.conto === L.nome && a.data && conta(L, a.id, a.data)) { const t = data.titoli.find(x => x.id === a.titolo) || {}; v -= c100(a.quote * a.prezzo * fx(t.valuta, data)); } });
    data.depositi.forEach(d => { if (d.conto === L.nome && d.inizio && conta(L, d.id, d.inizio)) v -= c100(d.importo); });
    out[L.id] = v / 100;
  });
  return out;
}
// names a movement can use: the payment methods of the movements and the liquidity accounts
const nomiConti = () => [...new Set(D().conti.concat((CF().liquidi || []).map(l => l.nome)))];
const contoReale = nome => (CF().liquidi || []).find(L => L.base && usaConto(L, nome));

// ---------------------------------------------------------------- the numbers (same formulas as the workbook)
function calc(data = S.data) {
  const c = data.config, today = todayISO();
  // titoli: quantity and book value come from the purchases
  const tit = data.titoli.map(t => {
    const rows = data.acquisti.filter(a => a.titolo === t.id);
    const quote = sum(rows, a => a.quote), caricoV = sum(rows, a => a.quote * a.prezzo), k = fx(t.valuta, data);
    const carico = caricoV * k, valore = quote * (t.prezzo || 0) * k;
    return Object.assign({}, t, { quote, carico, pmc: quote ? caricoV / quote : 0, valore, gain: valore - carico, gainPct: carico ? (valore - carico) / carico : 0 });
  });
  const titValore = sum(tit, t => t.valore), titCarico = sum(tit, t => t.carico);
  tit.forEach(t => { t.peso = titValore ? t.valore / titValore : 0; });
  // depositi
  const dep = data.depositi.map(d => {
    const lordo = d.importo * d.tasso, netto = d.importo * d.tasso * (1 - c.ritenuta) - d.importo * c.bollo;
    return Object.assign({}, d, { durata: monthsBetween(d.inizio, d.scadenza), lordo, netto, mesiAlla: d.scadenza <= today ? 0 : monthsBetween(today, d.scadenza), scaduto: d.scadenza <= today });
  });
  const saldi = saldiConti(data), attivo = l => l.base && l.tasso > 0 && (!l.scadInt || l.scadInt > today);
  const contiDep = (c.liquidi || []).filter(l => doveConta(l) === "depositi").map(l => { const v = saldi[l.id], lordo = attivo(l) ? v * l.tasso : 0; return { id: l.id, nome: l.nome, v, tasso: attivo(l) ? l.tasso : 0, scadInt: l.scadInt || "", base: l.base || "", lordo, netto: lordo * (1 - c.ritenuta) }; });
  const lineeTot = sum(dep, d => d.importo), depTot = lineeTot + sum(contiDep, x => x.v); // depTot: everything outside the liquidity that is not titles or pension
  const contiNo = (c.liquidi || []).filter(l => doveConta(l) === "no").map(l => ({ id: l.id, nome: l.nome, v: saldi[l.id] }));
  // fondo pensione: one row per year, last row is the current year by difference
  const f = data.fondo, righe = []; let prev = 0, prevQ = null;
  (f.anni || []).forEach(a => {
    const fine = prev + (a.versato || 0) + (a.risultato || 0);
    righe.push({ anno: a.anno, inizio: prev, versato: a.versato || 0, risultato: a.risultato || 0, fine, quota: a.quota, rend: a.quota && prevQ ? a.quota / prevQ - 1 : null });
    prev = fine; prevQ = a.quota || null;
  });
  const versTab = sum(f.anni || [], a => a.versato);
  const yNow = (f.posizioneAl || today).slice(0, 4);
  righe.push({ anno: `${yNow} (fino al ${dmy(f.posizioneAl).slice(0, 5)})`, inizio: prev, versato: f.versato - versTab, risultato: f.posizione - prev - (f.versato - versTab), fine: f.posizione, quota: null, rend: null, corrente: true });
  const qi = righe.map((r, i) => r.quota ? i : -1).filter(i => i >= 0);
  let medio = null, medioLab = "";
  if (qi.length >= 2) { const a = qi[0], b = qi[qi.length - 1], n = b - a; medio = Math.pow(righe[b].quota / righe[a].quota, 1 / n) - 1; medioLab = `${righe[a + 1].anno}–${righe[b].anno} (${n} anni)`; }
  const fondo = { posizione: f.posizione, versato: f.versato, risultato: f.posizione - f.versato, pct: f.versato ? (f.posizione - f.versato) / f.versato : 0, righe, medio, medioLab, costo: f.posizione * (f.ter || 0) };
  // riepilogo
  const liquidi = sum((c.liquidi || []).filter(l => doveConta(l) === "liquidita"), l => saldi[l.id]), daInv = c.daInvestire || 0;
  const investito = depTot + titValore + f.posizione, liquidita = liquidi + daInv, patrimonio = investito + liquidita;
  const R = { tit, titValore, titCarico, titGain: titValore - titCarico, titGainPct: titCarico ? (titValore - titCarico) / titCarico : 0,
    dep, contiDep, contiNo, lineeTot, depTot, depTasso: lineeTot ? sum(dep, d => d.importo * d.tasso) / lineeTot : 0, depLordo: sum(dep, d => d.lordo), depNetto: sum(dep, d => d.netto),
    fondo, liquidi, daInv, investito, liquidita, patrimonio, saldi };
  R.gainTot = R.titGain + fondo.risultato; R.baseTot = titCarico + f.versato; R.gainTotPct = R.baseTot ? R.gainTot / R.baseTot : 0;
  R.ribil = ribilancia(data, R);
  R.emerg = emergenza(data, R);
  return R;
}
// Rebalancing: targets apply to the whole titles portfolio plus the new cash. A title marked "mantieni" keeps its value;
// the rest of its class target goes to the other titles of the class, in proportion to their current value.
function ribilancia(data, R) {
  const c = data.config, T = R.titValore + (c.daInvestire || 0);
  const rows = R.tit.map(t => ({ id: t.id, nome: t.breve || t.nome, classe: t.classe, attuale: t.valore, mantieni: !!t.mantieni, obiettivo: t.valore }));
  (c.classi || []).forEach(k => {
    const inK = rows.filter(r => r.classe === k.nome); if (!inK.length) return;
    const fixed = inK.filter(r => r.mantieni), free = inK.filter(r => !r.mantieni);
    const rest = k.obiettivo * T - sum(fixed, r => r.attuale);
    const base = sum(free, r => r.attuale);
    free.forEach(r => { r.obiettivo = base ? rest * r.attuale / base : rest / free.length; });
  });
  const soglia = (c.soglia || 0.01) * T;
  rows.forEach(r => {
    r.diff = r.obiettivo - r.attuale; r.dopo = r.attuale + r.diff;
    r.nota = !(c.classi || []).some(k => k.nome === r.classe) ? "Classe senza obiettivo" : Math.abs(r.diff) < soglia ? "Entro l'obiettivo" : r.diff < 0 ? "Servirebbe vendere" : "Compra";
  });
  const totDopo = sum(rows, r => r.dopo), totPrima = sum(rows, r => r.attuale);
  rows.forEach(r => { r.pesoDopo = totDopo ? r.dopo / totDopo : 0; });
  const classi = (c.classi || []).map(k => ({ nome: k.nome, obiettivo: k.obiettivo,
    prima: totPrima ? sum(rows.filter(r => r.classe === k.nome), r => r.attuale) / totPrima : 0, dopo: totDopo ? sum(rows.filter(r => r.classe === k.nome), r => r.dopo) / totDopo : 0 }));
  const sommaOb = sum(c.classi || [], k => k.obiettivo);
  return { rows, classi, T, daInv: c.daInvestire || 0, totDiff: sum(rows, r => r.diff), sommaOk: Math.abs(sommaOb - 1) < 0.0001, sommaOb };
}
// Emergency fund: only the accounts and deposits chosen by the user count (config.fondoEm = { conti: [id], depositi: [id] }).
// Until they are chosen nothing is assumed: "scelto" is false and the pages ask.
function emergenza(data, R) {
  const c = data.config, f = c.fondoEm, scelto = !!f, inC = l => scelto && (f.conti || []).includes(l.id), inD = d => scelto && (f.depositi || []).includes(d.id);
  const conti = (c.liquidi || []).map(l => ({ id: l.id, nome: l.nome, v: R.saldi[l.id] || 0, si: inC(l), t: { depositi: "fuori dalla liquidità", no: "non contato nel tuo patrimonio" }[doveConta(l)] || "" }));
  const depositi = R.dep.map(d => ({ id: d.id, nome: d.nome || "Deposito", v: d.importo, si: inD(d), libero: !!d.svincolabile || d.scaduto, scadenza: d.scadenza }));
  const necessario = (c.spesaMensile || 0) * (c.mesiCopertura || 0);
  const liqContati = sum(conti.filter(x => x.si), x => x.v), depContati = sum(depositi.filter(x => x.si), x => x.v);
  const disponibile = liqContati + depContati, mancano = scelto ? Math.max(0, necessario - disponibile) : 0;
  const prima = R.dep.length ? Math.min(...R.dep.map(d => d.mesiAlla)) : null;
  return { scelto, conti, depositi, necessario, liqContati, depContati, disponibile, mancano, dopo: Math.max(0, R.daInv - mancano), prima, copertura: necessario ? Math.min(1, disponibile / necessario) : 0 };
}
// one point a day of the value of everything: the chart on the first page
function snapshot(data, day) {
  const R = calc(data), d = day || todayISO();
  const p = { d, dep: r2(R.depTot), tit: r2(R.titValore), car: r2(R.titCarico), fon: r2(R.fondo.posizione), ver: r2(R.fondo.versato), liq: r2(R.liquidita) };
  data.storico = (data.storico || []).filter(x => x.d !== d); data.storico.push(p); data.storico.sort((a, b) => a.d.localeCompare(b.d));
}
const pTot = p => p.dep + p.tit + p.fon + p.liq;

// movements
const MV = () => S.data.movimenti;
const mvMonth = ym => MV().filter(m => m.d.startsWith(ym));
function totals(list) { const e = sum(list.filter(m => m.t === "e"), m => m.e), u = sum(list.filter(m => m.t === "u"), m => m.e); return { e, u, s: e - u }; }
function avgSpesa(n = 12) { // average monthly expenses over the last n complete months
  const cur = ymOf(todayISO()); let t = 0; for (let i = 1; i <= n; i++) t += sum(mvMonth(ymAdd(cur, -i)).filter(m => m.t === "u"), m => m.e); return t / n;
}

// ---------------------------------------------------------------- data ops (applied locally and replayed on conflicts)
const INV_OPS = ["titolo", "deltitolo", "acq", "delacq", "dep", "deldep", "fondo", "config", "prezzi"];
function upsert(arr, item) { const i = arr.findIndex(x => x.id === item.id); if (i >= 0) arr[i] = item; else arr.push(item); }
function addCat(data, t, nome, sub) {
  const L = data.categorie[t]; let c = L.find(x => x.nome === nome);
  if (!c) { c = { nome, colore: COLORS[L.length % COLORS.length], sub: [] }; L.push(c); }
  if (sub && !c.sub.includes(sub)) c.sub.push(sub);
}
function rinomina(data, da, a) { // one account or payment method changes name everywhere
  data.movimenti.forEach(m => { if (m.a === da) m.a = a; if (m.a2 === da) m.a2 = a; });
  data.acquisti.forEach(x => { if (x.conto === da) x.conto = a; });
  data.depositi.forEach(x => { if (x.conto === da) x.conto = a; });
  (data.config.liquidi || []).forEach(L => { if (L.metodi) L.metodi = [...new Set(L.metodi.map(n => n === da ? a : n))]; });
  if (data.conti.includes(da)) data.conti = [...new Set(data.conti.map(x => x === da ? a : x))];
}
function apply(data, op) {
  const o = op.op;
  if (o === "mov") { upsert(data.movimenti, op.item); if (op.item.t !== "g") addCat(data, op.item.t, op.item.c, op.item.s); [op.item.a, op.item.a2].forEach(n => { if (n && !ESTERNI.includes(n) && !data.conti.includes(n)) data.conti.push(n); }); data.movimenti.sort((a, b) => b.d.localeCompare(a.d)); }
  if (o === "delmov") data.movimenti = data.movimenti.filter(x => x.id !== op.id);
  if (o === "import") { const ci = new Set(data.movimenti.map(m => m.id)); op.items.filter(m => !m.id || !ci.has(m.id)).forEach(m => { data.movimenti.push(m); addCat(data, m.t, m.c, m.s); if (m.a && !data.conti.includes(m.a)) data.conti.push(m.a); }); data.movimenti.sort((a, b) => b.d.localeCompare(a.d)); }
  if (o === "catadd") addCat(data, op.t, op.nome, op.sub);
  if (o === "cat") { // rename, recolor and edit subcategories of one category
    const L = data.categorie[op.t], i = L.findIndex(x => x.nome === op.old);
    if (i >= 0) L[i] = op.item; else L.push(op.item);
    data.movimenti.forEach(m => { if (m.t !== op.t || m.c !== op.old) return; m.c = op.item.nome; if (m.s && op.subren && op.subren[m.s] !== undefined) { if (op.subren[m.s]) m.s = op.subren[m.s]; else delete m.s; } });
  }
  if (o === "catmerge") {
    const L = data.categorie[op.t], from = L.find(x => x.nome === op.from); data.categorie[op.t] = L.filter(x => x.nome !== op.from);
    data.movimenti.forEach(m => { if (m.t === op.t && m.c === op.from) m.c = op.to; });
    if (from) from.sub.forEach(s => addCat(data, op.t, op.to, s));
  }
  if (o === "catdel") data.categorie[op.t] = data.categorie[op.t].filter(x => x.nome !== op.nome);
  if (o === "catorder") { const L = data.categorie[op.t]; data.categorie[op.t] = op.names.map(n => L.find(x => x.nome === n)).filter(Boolean).concat(L.filter(x => !op.names.includes(x.nome))); }
  if (o === "conto") { if (op.old) { data.conti = data.conti.map(x => x === op.old ? op.name : x); rinomina(data, op.old, op.name); } else if (!data.conti.includes(op.name)) data.conti.push(op.name); data.conti = [...new Set(data.conti)]; }
  if (o === "rinliq") rinomina(data, op.old, op.name);
  if (o === "delconto") data.conti = data.conti.filter(x => x !== op.name);
  if (o === "titolo") upsert(data.titoli, op.item);
  if (o === "deltitolo") { data.titoli = data.titoli.filter(x => x.id !== op.id); data.acquisti = data.acquisti.filter(a => a.titolo !== op.id); }
  if (o === "acq") upsert(data.acquisti, op.item);
  if (o === "delacq") data.acquisti = data.acquisti.filter(x => x.id !== op.id);
  if (o === "dep") upsert(data.depositi, op.item);
  if (o === "ric") { data.ricorrenti = data.ricorrenti || []; upsert(data.ricorrenti, op.item); }
  if (o === "delric") data.ricorrenti = (data.ricorrenti || []).filter(x => x.id !== op.id);
  if (o === "invito") { data.inviti = (data.inviti || []).filter(x => !(x.gid === op.item.gid && x.codice === op.item.codice)).concat([op.item]); }
  if (o === "delinvito") data.inviti = (data.inviti || []).filter(x => !(x.gid === op.gid && x.codice === op.codice));
  if (o === "deldep") data.depositi = data.depositi.filter(x => x.id !== op.id);
  if (o === "fondo") data.fondo = Object.assign({}, data.fondo, op.patch);
  if (o === "config") data.config = Object.assign({}, data.config, op.patch);
  if (o === "prezzi") { data.titoli.forEach(t => { if (op.prezzi[t.id] != null) { t.prezzo = op.prezzi[t.id]; t.prezzoAl = op.al; } }); data.config.datiAl = op.al; }
  if (o === "seed") snapshot(data, data.config.datiAl);
  if (o === "mig20" && !data.persone) data.persone = [{ pid: "io", nome: "Io", io: true }]; // 2.0: people for the shared expenses; added once, nothing else touched
  if (o === "persona") { data.persone = data.persone || [{ pid: "io", nome: "Io", io: true }]; const i = data.persone.findIndex(x => x.pid === op.item.pid); if (i >= 0) data.persone[i] = Object.assign({}, data.persone[i], op.item); else data.persone.push(op.item); }
  if (INV_OPS.includes(o)) snapshot(data);
  data.aggiornato = new Date().toISOString();
}
function commit(op, msg) {
  apply(S.data, op);
  S.pending.push(op);
  persistCache();
  render();
  if (msg) toast(msg);
  clearTimeout(S.flushTimer);
  S.flushTimer = setTimeout(flush, 600);
}
function persistCache() { save(LS.cache, { data: S.data, etag: S.etag, pending: S.pending, url: S.cfg.url, sheetUrl: S.sheetUrl }); }

// ---------------------------------------------------------------- backend: Google Apps Script "ponte" in your Google Drive
async function api(action, payload = {}) {
  if (!S.cfg.url) throw Object.assign(new Error("App non collegata"), { setup: true });
  let r;
  try { r = await fetch(S.cfg.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ key: S.cfg.key, action }, payload)), redirect: "follow" }); }
  catch (e) { throw Object.assign(new Error("Google Drive non raggiungibile"), { net: true }); }
  if (!r.ok) throw new Error("Google risponde con errore " + r.status);
  let j; try { j = await r.json(); } catch (e) { throw Object.assign(new Error("Risposta non valida: controlla l'indirizzo dello script e che sia pubblicato per \"Chiunque\""), { setup: true }); }
  if (j.error === "chiave") throw Object.assign(new Error("Chiave sbagliata"), { setup: true });
  if (j.error) throw new Error(j.error);
  return j;
}
// One save at a time. What is added while a save is on its way stays in the list and goes with the next one: only the changes
// that were really sent are taken off it. (Before 2.9.1 the whole list was emptied, and a movement added meanwhile could be lost.)
async function flush() {
  if (ART) return flushArt();
  if (TEST) { S.pending = []; setSync("ok"); return; }
  if (S.inVolo || !S.pending.length) return;
  if (!navigator.onLine) { setSync("offline"); return; }
  S.inVolo = true; setSync("saving");
  try {
    let conflitti = 0;
    while (S.pending.length) {
      const lista = S.pending, n = lista.length, j = await api("save", { baseRev: S.etag, data: S.data });
      if (j.conflict) { // another device saved first: take its data and put my changes back on top
        if (++conflitti > 3) throw new Error("Troppi salvataggi insieme, riprovo");
        S.data = j.data; S.etag = j.rev; S.pending.forEach(op => apply(S.data, op)); persistCache(); continue;
      }
      if (!j.ok) throw new Error("Salvataggio non riuscito");
      if (S.pending === lista) { S.etag = j.rev; S.pending = lista.slice(n); } // otherwise a backup was restored meanwhile
      conflitti = 0; persistCache();
    }
    setSync("ok"); render(); scheduleSheet();
  } catch (e) { setSync(e.setup ? "setup" : "err"); if (!e.setup) setTimeout(() => flush(), 20000); }
  finally { S.inVolo = false; }
}
function scheduleSheet() { clearTimeout(S.sheetTimer); S.sheetTimer = setTimeout(() => updateSheet(false), 5000); }
async function updateSheet(manual) {
  if (ART) return;
  if (TEST) { if (manual) toast("Foglio aggiornato (prova)"); return; }
  try { const j = await api("sheet", { tabelle: sheetTables().map(t => ({ nome: t.nome, titolo: t.titolo, h: t.h, rows: t.rows, f: t.f, over: overrides(t) })) }); if (j.sheetUrl) S.sheetUrl = j.sheetUrl; persistCache(); if (manual) { toast("Foglio Google aggiornato"); render(); } }
  catch (e) { if (manual) toast("Non sono riuscito ad aggiornare il foglio: " + e.message); }
}
function setSync(s) { S.sync = s; const el = $("#sync"); if (!el) return;
  const map = { ok: ["Salvato", "ok"], saving: ["Salvo…", ""], offline: ["Offline, salvo dopo", "warn"], err: ["Non salvato, riprovo", "crit"], setup: ["Controlla il collegamento", "crit"], idle: ["", ""] };
  const [t, c] = map[s] || ["", ""]; el.textContent = t; el.className = "sync " + c; el.hidden = !t; }

// ---------------------------------------------------------------- charts
const SVGNS = 'xmlns="http://www.w3.org/2000/svg"';
let HERO = null; // series behind the scrubbable chart
function heroSeries() {
  const R = calc(), st = (D().storico || []).slice(), today = todayISO();
  const now = { d: today, v: R.patrimonio };
  let pts = st.map(p => ({ d: p.d, v: pTot(p) }));
  if (!pts.length || pts[pts.length - 1].d !== today) pts.push(now); else pts[pts.length - 1] = now;
  const rg = S.pref.range, days = { "1m": 31, "3m": 92, "6m": 183, "1a": 366 }[rg];
  if (days) {
    const from = isoOf(new Date(Date.now() - days * 86400000));
    const before = pts.filter(p => p.d < from).pop();
    pts = pts.filter(p => p.d >= from);
    if (before) pts.unshift({ d: from, v: before.v });
  }
  return { pts, real: st.length };
}
// Charts are drawn as wide as they are shown, so on a computer the text keeps its normal size instead of growing.
const LARGO = () => innerWidth >= 1000;
const CW = () => LARGO() ? Math.max(360, Math.min(900, Math.round((($("#app") || {}).clientWidth || 424) - 88))) : 360;
const CH = h => LARGO() ? Math.round(h * 1.45) : h;
function lineSVG(pts, o = {}) {
  const W = CW(), H = CH(o.h || 168), T = 14, B = 26;
  const xs = pts.map(p => toDate(p.d).getTime()), ys = pts.map(p => p.v);
  let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x1 === x0) { x0 -= 86400000; x1 += 86400000; }
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const padY = (y1 - y0) * 0.12 || Math.max(1, Math.abs(y1) * 0.02); y0 -= padY; y1 += padY;
  const X = x => ((x - x0) / (x1 - x0)) * W, Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const P = pts.map((p, i) => [X(xs[i]), Y(p.v)]);
  const line = P.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
  const area = line + `L${P[P.length - 1][0].toFixed(1)},${H - B}L${P[0][0].toFixed(1)},${H - B}Z`;
  const col = o.color || "var(--up)";
  const gid = "g" + Math.random().toString(36).slice(2, 7);
  const base = o.baseline != null ? `<line x1="0" x2="${W}" y1="${Y(o.baseline).toFixed(1)}" y2="${Y(o.baseline).toFixed(1)}" stroke="var(--faint)" stroke-width="1" stroke-dasharray="2 4"/>` : "";
  const lab = `<text x="0" y="${H - 6}" font-size="11" fill="var(--muted)" font-weight="650">${dmy(pts[0].d)}</text><text x="${W}" y="${H - 6}" font-size="11" fill="var(--muted)" font-weight="650" text-anchor="end">${o.endLabel || dmy(pts[pts.length - 1].d)}</text>`;
  const last = P[P.length - 1];
  return { geom: { X, Y, xs, P, W }, svg: `<svg ${SVGNS} viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || "Andamento")}">
    <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    ${base}<path d="${area}" fill="url(#${gid})"/><path d="${line}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4" fill="${col}" stroke="var(--bg)" stroke-width="2"/>
    <g class="cur" visibility="hidden"><line y1="${T - 6}" y2="${H - B}" stroke="var(--muted)" stroke-width="1"/><circle r="5" fill="${col}" stroke="var(--bg)" stroke-width="2.5"/></g>
    ${lab}</svg>` };
}
function bindScrub(el, pts, geom, onMove, onEnd) {
  const cur = el.querySelector(".cur"), ln = cur.querySelector("line"), ci = cur.querySelector("circle"), tip = el.querySelector(".tip");
  const pick = ev => {
    const r = el.getBoundingClientRect(), x = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * (geom.W || 360);
    let bi = 0, bd = 1e9; geom.P.forEach((p, i) => { const d = Math.abs(p[0] - x); if (d < bd) { bd = d; bi = i; } });
    const p = geom.P[bi]; cur.setAttribute("visibility", "visible"); ln.setAttribute("x1", p[0]); ln.setAttribute("x2", p[0]); ci.setAttribute("cx", p[0]); ci.setAttribute("cy", p[1]);
    if (tip) { tip.textContent = dmy(pts[bi].d); tip.style.left = Math.max(8, Math.min(92, p[0] / 3.6)) + "%"; tip.hidden = false; }
    onMove && onMove(bi);
  };
  const end = () => { cur.setAttribute("visibility", "hidden"); if (tip) tip.hidden = true; onEnd && onEnd(); };
  el.addEventListener("pointerdown", e => { el.setPointerCapture(e.pointerId); pick(e); });
  el.addEventListener("pointermove", e => { if (e.pointerType === "mouse" || el.hasPointerCapture(e.pointerId)) pick(e); });
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end); el.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") end(); });
}
// grouped bars: groups [{label, vals:[...], key}], series [{name, color}]
function barsSVG(groups, series, o = {}) {
  const W = CW(), PW = W - 38, H = CH(o.h || 160), T = 10, B = 22, n = groups.length, gw = PW / n, bw = Math.max(3, Math.min(W > 360 ? 26 : 14, (gw - 6) / series.length - 2));
  const all = groups.flatMap(g => g.vals.map(v => v || 0)); const max = Math.max(1, ...all), min = Math.min(0, ...all);
  const Y = v => T + (1 - (v - min) / (max - min)) * (H - T - B), y0 = Y(0);
  const step = n > 14 ? Math.ceil(n / 7) : 1;
  const bars = groups.map((g, i) => {
    const cx = gw * i + gw / 2, tw = series.length * bw + (series.length - 1) * 2;
    const rects = g.vals.map((v, j) => { v = v || 0; const x = cx - tw / 2 + j * (bw + 2), y = Math.min(Y(v), y0), h = Math.max(1, Math.abs(Y(v) - y0));
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(3, bw / 2)}" fill="${series[j].color}"${g.dim ? ' opacity=".35"' : ""}/>`; }).join("");
    const tipTxt = esc(g.title || g.label) + ": " + g.vals.map((v, j) => esc(series[j].name) + " " + eur(v || 0)).join(", ");
    return `<g class="bg" data-tip="${tipTxt}"${g.key ? ` data-go="${esc(g.key)}"` : ""}><rect x="${(gw * i).toFixed(1)}" y="0" width="${gw.toFixed(1)}" height="${H}" fill="transparent"/>${rects}
      ${i % step === 0 ? `<text x="${cx.toFixed(1)}" y="${H - 6}" font-size="10.5" fill="var(--muted)" font-weight="650" text-anchor="middle">${esc(g.label)}</text>` : ""}</g>`;
  }).join("");
  const grid = [max, max / 2].map(v => `<line x1="0" x2="${PW}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--grid)" stroke-width="1"/><text x="${W}" y="${(Y(v) + 3.5).toFixed(1)}" font-size="10" fill="var(--muted)" text-anchor="end">${HIDE() ? "" : v >= 1000 ? (v / 1000).toFixed(1).replace(".", ",") + "k" : NF0.format(v)}</text>`).join("");
  return `<div class="chart bars"><svg ${SVGNS} viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || "Grafico a barre")}">${grid}<line x1="0" x2="${PW}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" stroke="var(--line)"/>${bars}</svg></div>
    <div class="small bartip" aria-live="polite">${o.hint ?? "Tocca una barra per i valori"}</div>`;
}
function legend(series) { return `<div class="small" style="display:flex;gap:14px;flex-wrap:wrap">${series.map(s => `<span><span class="dot" style="background:${s.color}"></span> ${esc(s.name)}</span>`).join("")}</div>`; }
function donutSVG(parts, total, label) {
  const R = 60, C = 2 * Math.PI * R, gap = parts.length > 1 ? 2.5 : 0; let off = 0;
  const segs = parts.map(p => { const len = Math.max(0, (p.v / total) * C - gap); const s = `<circle r="${R}" cx="75" cy="75" fill="none" stroke="${p.color}" stroke-width="20" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 75 75)"><title>${esc(p.name)} ${eur(p.v)}</title></circle>`; off += (p.v / total) * C; return s; }).join("");
  return `<div class="donut"><svg ${SVGNS} viewBox="0 0 150 150" role="img" aria-label="${esc(label)}"><circle r="${R}" cx="75" cy="75" fill="none" stroke="var(--raise)" stroke-width="20"/>${segs}</svg><div class="mid"><b class="num">${eur0(total)}</b><span>${esc(label)}</span></div></div>`;
}
const chip = (v, txt) => `<span class="chip ${v > 0.00005 ? "up" : v < -0.00005 ? "down" : "flat"}">${v > 0.00005 ? "▲" : v < -0.00005 ? "▼" : ""} ${txt}</span>`;
function bigNum(v) { if (HIDE()) return `<span class="masked">${MASK}</span>`; const s = eur(v); const i = s.lastIndexOf(","); return i < 0 ? s : `${s.slice(0, i)}<span class="c">${s.slice(i)}</span>`; }

// ---------------------------------------------------------------- router
const ROUTES = {};
function route() { const h = (location.hash || "#home").slice(1).split("/"); return { name: h[0] || "home", args: h.slice(1).map(decodeURIComponent) }; }
const OSPITE_OK = ["comuni", "gruppo", "impostazioni"];
function render() {
  if (!S.data && !S.guest) return;
  if (S.data && !(S.data.storico || []).length && !S.seeding) { S.seeding = true; setTimeout(() => { commit({ op: "seed" }); S.seeding = false; }, 0); }
  const r = route(); if (S.guest && !OSPITE_OK.includes(r.name)) r.name = "comuni";
  const v = (S.guest && r.name === "impostazioni" ? ROUTES.ospiteImpostazioni : ROUTES[r.name]) || ROUTES.home;
  const out = v(...r.args);
  $("#title").textContent = out.title;
  $("#back").hidden = !out.back; $("#back").dataset.to = out.back || "";
  $("#gear").hidden = !!out.back || r.name === "impostazioni";
  const eye = $("#eye"); if (eye) { eye.setAttribute("aria-pressed", HIDE()); eye.setAttribute("aria-label", HIDE() ? "Mostra gli importi" : "Nascondi gli importi"); eye.innerHTML = HIDE() ? IC.eyeoff : IC.eye; }
  $("#app").innerHTML = out.html;
  $$(".tabs a").forEach(a => { if (a.dataset.tab === (out.tab || r.name)) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  const fab = $(".fab"); fab.dataset.act = out.fab || "add"; fab.dataset.key = out.fab ? r.args[0] : ""; fab.setAttribute("aria-label", out.fab ? "Nuova spesa del gruppo" : "Nuovo movimento"); $(".fab-l").textContent = out.fab ? "Nuova spesa" : "Nuovo movimento";
  document.body.classList.toggle("guest", !!S.guest); $(".tabs").hidden = !!S.guest && !out.fab;
  if (out.after) out.after();
  setSync(S.sync);
}

// ---------------------------------------------------------------- Patrimonio (home)
ROUTES.patrimonio = () => {
  const R = calc(), c = CF(), hs = heroSeries(), pts = hs.pts;
  const first = pts[0].v, lastV = pts[pts.length - 1].v, ch = lastV - first, chp = first ? ch / first : 0;
  const hasHist = pts.length >= 2 && pts.some(p => Math.abs(p.v - first) > 0.005);
  const col = ch < -0.005 ? "var(--down)" : "var(--up)";
  const L = lineSVG(pts, { color: col, label: "Andamento del patrimonio", endLabel: "oggi" });
  HERO = { pts, geom: L.geom };
  const rl = { "1m": "1M", "3m": "3M", "6m": "6M", "1a": "1A", tutto: "Tutto" };
  const deltaDefault = hasHist ? `${chip(ch, sgn(ch) + " (" + spct(chp) + ")")}<span class="when">${S.pref.range === "tutto" ? "da " + dmy(pts[0].d) : "nel periodo"}</span>`
    : `${chip(R.gainTot, sgn(R.gainTot) + " (" + spct(R.gainTotPct) + ")")}<span class="when">guadagno sugli investimenti</span>`;
  const parts = [[nomi("depositi"), R.lineeTot, CLASS_COL[0], "#depositi"]].concat(R.contiDep.map((x, i) => [x.nome, x.v, CLASS_COL[4 + i % 2], "#conto/" + x.id, x]), [[nomi("titoli"), R.titValore, CLASS_COL[1], "#patrimonio"], [nomi("fondo"), R.fondo.posizione, CLASS_COL[2], "#fondo"], ["Liquidità", R.liquidita, CLASS_COL[3], "#liquidita"]]);
  const em = R.emerg, rb = R.ribil, buy = rb.rows.filter(r => r.nota === "Compra").sort((a, b) => b.diff - a.diff)[0], sell = rb.rows.filter(r => r.nota === "Servirebbe vendere")[0];
  return { title: "Patrimonio", tab: "patrimonio", html: `
    <section class="hero" aria-label="Patrimonio complessivo">
      <div class="lab"><span>Patrimonio complessivo</span><span>prezzi al ${dmy(c.datiAl)}</span></div>
      <div class="big num" id="hv">${bigNum(R.patrimonio)}</div>
      <div class="delta num" id="hd">${deltaDefault}</div>
      <div class="chart" id="hc">${L.svg}<div class="tip" hidden></div></div>${hs.real < 3 ? '<div class="small">Il grafico si allunga da solo: ogni volta che aggiorni prezzi o saldi, l\'app segna il valore del giorno.</div>' : ""}
      <div class="rng" role="group" aria-label="Periodo">${Object.keys(rl).map(k => `<button data-range="${k}" aria-pressed="${S.pref.range === k}">${rl[k]}</button>`).join("")}</div>
    </section>
    <div class="alloc" aria-hidden="true">${parts.map(p => `<span style="flex:${Math.max(p[1], 0)};background:${p[2]}"></span>`).join("")}</div>
    <div class="group">${parts.map(p => `<a class="row" ${p[3] === "#patrimonio" ? 'href="#patrimonio" data-act="scrolltit"' : `href="${p[3]}"`}><span class="dot" style="background:${p[2]}"></span><div><div class="t1">${esc(p[0])}</div><div class="t2">${pct(R.patrimonio ? p[1] / R.patrimonio : 0, 1)} del patrimonio</div></div><div class="r"><div class="v num">${eur(p[1])}</div>${
      p[3] === "#patrimonio" ? `<div>${chip(R.titGain, spct(R.titGainPct))}</div>` : p[3] === "#fondo" ? `<div>${chip(R.fondo.risultato, spct(R.fondo.pct))}</div>` : p[3] === "#depositi" ? `<div class="t2">${pct(R.depTasso)} lordo</div>` : p[4] ? `<div class="t2">${p[4].tasso ? pct(p[4].tasso) + " lordo" : "conto"}</div>` : `<div class="t2">${(n => n === 1 ? "1 conto" : n + " conti")(c.liquidi.filter(l => doveConta(l) === "liquidita").length)}</div>`}</div></a>`).join("")}</div>
    ${R.contiNo.length ? `<div><div class="titolino"><b>Non contati nel patrimonio</b></div><div class="group">${R.contiNo.map(x => `<a class="row" href="#conto/${esc(x.id)}" style="grid-template-columns:minmax(0,1fr) auto auto"><div class="t1">${esc(x.nome)}</div><div class="v num">${eur(x.v)}</div>${IC.chev}</a>`).join("")}</div></div>` : ""}
    <div class="actions"><button class="btn" data-act="contoliq">${IC.plus} Aggiungi conto</button></div>
    <div class="sec-h" id="sec-titoli"><h2>${esc(nomi("titoli"))}</h2><span class="small num">${R.tit.length ? chip(R.titGain, sgn(R.titGain) + " (" + spct(R.titGainPct) + ")") : ""}</span></div>
    <div class="actions"><button class="btn primary" data-act="prezzi">${IC.ref} Aggiorna prezzi</button><button class="btn" data-act="newacq">${IC.plus} Nuovo acquisto</button><button class="btn" data-act="newtit">${IC.plus} Nuovo titolo</button></div>
    <div class="group">${R.tit.map(titRow).join("") || `<div class="empty">Nessun titolo. Aggiungi gli ETF o le azioni che hai, poi i loro acquisti.<br><br><button class="btn primary" data-act="newtit">${IC.plus} Aggiungi un titolo</button></div>`}
      ${R.tit.length ? `<div class="row" style="cursor:default"><span></span><div><div class="t1">Totale</div><div class="t2 num">carico ${eur(R.titCarico)}</div></div><div class="r"><div class="v num">${eur(R.titValore)}</div><div>${chip(R.titGain, sgn(R.titGain))}</div></div></div>` : ""}</div>
    <div class="note">I guadagni sui titoli sono lordi: sulle plusvalenze realizzate paghi il ${pct(c.tassaPlus || 0.26, 0)} quando vendi. Commissioni non incluse. In tutto, tra titoli e fondo pensione, ${R.baseTot ? `il guadagno è ${sgn(R.gainTot)} (${spct(R.gainTotPct)}) su ${eur0(R.baseTot)} versati` : "non ci sono ancora versamenti"}.</div>
    <div class="sec-h"><h2>Strumenti</h2></div>
    <div class="group">
      <a class="row" href="#ribilancia"><span class="ico" style="background:var(--accent);color:var(--accent-ink)">${IC.scale}</span><div><div class="t1">Ribilanciamento</div><div class="t2">${!R.tit.length ? "aggiungi prima i titoli" : buy ? `compra ${eur0(buy.diff)} di ${esc(buy.nome)}` : sell ? `${esc(sell.nome)} sopra l'obiettivo` : "in equilibrio"}</div></div>${IC.chev}</a>
      <a class="row" href="#emergenza"><span class="ico" style="background:var(--accent);color:var(--accent-ink)">${IC.shield}</span><div><div class="t1">Fondo di emergenza</div><div class="t2">${!c.spesaMensile ? "da impostare" : !em.scelto ? "scegli quali conti contare" : em.mancano ? `${pct(em.copertura, 0)} coperto, mancano ${eur0(em.mancano)}` : `coperti ${c.mesiCopertura} mesi di spese`}</div></div>${IC.chev}</a>
      <a class="row" href="#pac"><span class="ico" style="background:var(--accent);color:var(--accent-ink)">${IC.chart}</span><div><div class="t1">Piano di accumulo</div><div class="t2">quanto può diventare un versamento al mese</div></div>${IC.chev}</a>
      <a class="row" href="#risparmio"><span class="ico" style="background:var(--accent);color:var(--accent-ink)">${IC.cash}</span><div><div class="t1">Dove risparmiare</div><div class="t2">quanto puoi accantonare al mese</div></div>${IC.chev}</a></div>`,
    after: () => {
      const el = $("#hc"); if (!el) return;
      bindScrub(el, HERO.pts, HERO.geom, i => {
        const p = HERO.pts[i], d0 = HERO.pts[0].v, dv = p.v - d0;
        $("#hv").innerHTML = bigNum(p.v);
        $("#hd").innerHTML = `${chip(dv, sgn(dv) + " (" + spct(d0 ? dv / d0 : 0) + ")")}<span class="when">al ${dmy(p.d)}</span>`;
      }, () => { $("#hv").innerHTML = bigNum(R.patrimonio); $("#hd").innerHTML = deltaDefault; });
    } };
};

// ---------------------------------------------------------------- Investimenti
function titRow(t, i) {
  return `<a class="row" href="#titolo/${esc(t.id)}"><span class="ico" style="background:${clsColor(t.classe)}">${esc((t.breve || t.nome).split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase())}</span>
    <div><div class="t1">${esc(t.breve || t.nome)}</div><div class="t2 num">${NF2.format(t.quote).replace(/,00$/, "")} × ${money(t.prezzo, t.valuta)}</div></div>
    <div class="r"><div class="v num">${eur(t.valore)}</div><div>${chip(t.gain, spct(t.gainPct))}</div></div></a>`;
}
const clsColor = k => { const i = (CF().classi || []).findIndex(x => x.nome === k); return i >= 0 ? CLASS_COL[i % CLASS_COL.length] : "#7f8ea3"; };
ROUTES.investimenti = (...a) => ROUTES.patrimonio(...a);
ROUTES.titolo = id => {
  const R = calc(), t = R.tit.find(x => x.id === id); if (!t) return ROUTES.investimenti();
  const acq = D().acquisti.filter(a => a.titolo === id).sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  return { title: t.breve || t.nome, back: "investimenti", tab: "patrimonio", html: `
    <section class="hero"><div class="lab"><span>${esc(t.nome)}</span></div><div class="big num">${bigNum(t.valore)}</div>
      <div class="delta num">${chip(t.gain, sgn(t.gain) + " (" + spct(t.gainPct) + ")")}<span class="when">rispetto al carico</span></div></section>
    <div class="stats">
      <div class="stat"><span>Quote</span><b class="num">${NF2.format(t.quote).replace(/,00$/, "")}</b></div><div class="stat"><span>Prezzo di mercato</span><b class="num">${money(t.prezzo, t.valuta)}</b></div>
      <div class="stat"><span>Prezzo medio di carico</span><b class="num">${money(t.pmc, t.valuta)}</b></div><div class="stat"><span>Valore di carico</span><b class="num">${eur(t.carico)}</b></div>
      <div class="stat"><span>Peso sui titoli</span><b class="num">${pct(t.peso, 1)}</b></div><div class="stat"><span>Classe</span><b>${esc(t.classe)}</b></div>
      <div class="stat"><span>ISIN</span><b style="font-size:14px">${esc(t.isin || "–")}</b></div><div class="stat"><span>Prezzo al</span><b class="num">${dmy(t.prezzoAl)}</b></div></div>
    ${t.valuta && t.valuta !== "EUR" ? `<div class="note">Prezzi in ${esc(t.valuta)}, convertiti al cambio di oggi (${inNum(fx(t.valuta), 4)}), anche il carico.</div>` : ""}
    <div class="sec-h"><h2>Acquisti</h2><button data-act="newacq" data-t="${esc(id)}">Aggiungi</button></div>
    <div class="group">${acq.map(a => `<button class="row" data-acq="${esc(a.id)}"><span class="tag">${a.quote < 0 ? "vendita" : "acquisto"}</span><div><div class="t1 num">${NF2.format(a.quote).replace(/,00$/, "")} quote a ${money(a.prezzo, t.valuta)}</div><div class="t2">${a.data ? dmy(a.data) : esc(a.quando || "data non indicata")}${a.nota ? ", " + esc(a.nota) : ""}</div></div><div class="r"><div class="v num">${money(a.quote * a.prezzo, t.valuta)}</div></div></button>`).join("") || '<div class="empty">Nessun acquisto</div>'}</div>
    <div class="actions"><button class="btn" data-act="edittit" data-id="${esc(id)}">Modifica titolo</button><button class="btn primary" data-act="prezzi">${IC.ref} Aggiorna prezzi</button></div>` };
};
ROUTES.depositi = () => {
  const R = calc(), c = CF();
  return { title: nomi("depositi"), back: "investimenti", tab: "patrimonio", html: `
    <section class="hero"><div class="lab"><span>Totale depositi</span></div><div class="big num">${bigNum(R.lineeTot)}</div>
      <div class="delta num"><span class="chip up">+${eur(R.depNetto)} l'anno</span><span class="when">interesse netto stimato</span></div>
      ${R.dep.some(d => d.accredito && d.accredito !== "scadenza") ? `<div class="small">Interessi già accreditati: ${eur(sum(R.dep, d => accreditati(d)))}</div>` : ""}</section>
    <div class="stats"><div class="stat"><span>Tasso medio lordo</span><b class="num">${pct(R.depTasso)}</b></div><div class="stat"><span>Interesse lordo annuo</span><b class="num">${eur(R.depLordo)}</b></div>
      <div class="stat"><span>Ritenuta</span><b class="num">${pct(c.ritenuta, 0)}</b></div><div class="stat"><span>Bollo annuo</span><b class="num">${pct(c.bollo, 1)}</b></div></div>
    <div class="sec-h"><h2>Linee</h2><button data-act="newdep">Aggiungi</button></div>
    <div class="group">${R.dep.sort((a, b) => a.scadenza.localeCompare(b.scadenza)).map(d => {
      const done = d.durata ? Math.min(1, Math.max(0, 1 - d.mesiAlla / d.durata)) : 1;
      return `<button class="row" data-dep="${esc(d.id)}" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(d.nome)}</div><div class="t2">${pct(d.tasso)} lordo, scade il ${dmy(d.scadenza)}${d.svincolabile ? ", svincolabile" : ""}${d.accredito === "anno" ? ", interessi ogni anno" : d.accredito === "trimestre" ? ", interessi ogni tre mesi" : ""}</div>
        <div class="bar" style="margin-top:8px"><i style="width:${(done * 100).toFixed(1)}%"></i></div><div class="t2" style="margin-top:4px">${d.scaduto ? "Scaduto" : `mancano ${d.mesiAlla} mesi su ${d.durata}`}</div></div>
        <div class="r"><div class="v num">${eur(d.importo)}</div><div class="t2 num">+${eur(d.netto)} netti l'anno</div>${d.accredito && d.accredito !== "scadenza" && accreditati(d) ? `<div class="t2 num">${eur(accreditati(d))} già accreditati</div>` : ""}</div></button>`; }).join("") || '<div class="empty">Nessun deposito</div>'}</div>
    <div class="note"><p>Interesse netto stimato = interesse lordo meno ritenuta e bollo, su base annua. È una stima semplice, senza capitalizzazione.</p><p>Ogni linea può avere gli interessi alla scadenza oppure accreditati ogni anno o ogni tre mesi (lo scegli aprendo la linea): in quel caso l'app li calcola, netti di ritenuta e bollo, e li può registrare come entrate nei Movimenti, anche sul conto della linea. I depositi non entrano nei guadagni dei titoli.</p></div>
    <div class="note"><p>Un conto deposito senza scadenza, da cui prendi i soldi quando vuoi, è un conto a parte: ha la sua riga in Patrimonio e calcola gli interessi da solo.</p></div>
    <div class="actions"><button class="btn" data-act="contoliq" data-tipo="deposito">${IC.plus} Conto deposito senza scadenza</button><button class="btn" data-act="depcfg">Ritenuta e bollo</button></div>` };
};
ROUTES.fondo = () => {
  const R = calc(), F = R.fondo, f = D().fondo;
  const rr = F.righe;
  const groups = rr.map(r => ({ label: "'" + ((r.anno.match(/\d{4}/g) || ["??"]).pop()).slice(2), title: r.anno, vals: [r.fine] }));
  let cum = 0; const vers = rr.map(r => (cum += r.versato));
  // bars for the position, a line for the money paid in (same unit, same axis)
  const W = CW(), H = CH(170), T = 12, B = 22, n = rr.length, gw = W / n, max = Math.max(1, ...rr.map(r => r.fine), ...vers);
  const Y = v => T + (1 - v / max) * (H - T - B);
  const bars = rr.map((r, i) => `<g class="bg" data-tip="${esc(r.anno)}: posizione ${eur(r.fine)}, versato in totale ${eur(vers[i])}, risultato nell'anno ${sgn(r.risultato)}"><rect x="${gw * i}" y="0" width="${gw}" height="${H}" fill="transparent"/>
    <rect x="${(gw * i + gw * 0.2).toFixed(1)}" y="${Y(r.fine).toFixed(1)}" width="${(gw * 0.6).toFixed(1)}" height="${(H - B - Y(r.fine)).toFixed(1)}" rx="4" fill="${CLASS_COL[2]}"/>
    <text x="${(gw * i + gw / 2).toFixed(1)}" y="${H - 6}" font-size="10.5" fill="var(--muted)" font-weight="650" text-anchor="middle">${esc(groups[i].label)}</text></g>`).join("");
  const line = vers.map((v, i) => (i ? "L" : "M") + (gw * i + gw / 2).toFixed(1) + "," + Y(v).toFixed(1)).join("");
  return { title: nomi("fondo"), back: "investimenti", tab: "patrimonio", html: `
    <section class="hero"><div class="lab"><span>${esc(f.nome)}${f.comparto ? ", " + esc(f.comparto) : ""}</span></div><div class="big num">${bigNum(F.posizione)}</div>
      <div class="delta num">${chip(F.risultato, sgn(F.risultato) + " (" + spct(F.pct) + ")")}<span class="when">sul versato, al ${dmy(f.posizioneAl)}</span></div></section>
    <div class="stats"><div class="stat"><span>Versato dall'inizio</span><b class="num">${eur(F.versato)}</b></div><div class="stat"><span>Rendimento medio annuo</span><b class="num">${pct(F.medio)}</b><span>${esc(F.medioLab)}</span></div>
      <div class="stat"><span>Costi annui (TER)</span><b class="num">${pct(f.ter)}</b></div><div class="stat"><span>Costo stimato all'anno</span><b class="num">${eur(F.costo)}</b></div></div>
    <div class="sec-h"><h2>Anno per anno</h2></div>
    <div><div class="chart bars"><svg ${SVGNS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Posizione a fine anno e versato"><line x1="0" x2="${W}" y1="${H - B}" y2="${H - B}" stroke="var(--line)"/>${bars}
      <path d="${line}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="5 4"/>${vers.map((v, i) => `<circle cx="${(gw * i + gw / 2).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.5" fill="var(--ink)"/>`).join("")}</svg></div>
      <div class="small bartip">Tocca un anno per i valori</div>${legend([{ name: "Posizione a fine anno", color: CLASS_COL[2] }, { name: "Versato in totale (linea)", color: "var(--ink)" }])}</div>
    <div class="tblwrap"><table><thead><tr><th>Anno</th><th class="n">Inizio</th><th class="n">Versato</th><th class="n">Risultato</th><th class="n">Fine</th><th class="n">Quota</th><th class="n">Rend.</th></tr></thead><tbody>
      ${rr.map(r => `<tr><td>${esc(r.anno)}</td><td class="n">${eur(r.inizio)}</td><td class="n">${eur(r.versato)}</td><td class="n ${r.risultato < 0 ? "down" : ""}">${sgn(r.risultato)}</td><td class="n">${eur(r.fine)}</td><td class="n">${r.quota ? inNum(r.quota) : "n.d."}</td><td class="n">${r.rend != null ? spct(r.rend) : "n.d."}</td></tr>`).join("")}</tbody></table></div>
    ${(f.rendimenti || []).length ? `<div class="sec-h"><h2>Confronto con il benchmark</h2></div><div class="tblwrap"><table><thead><tr><th>Periodo</th><th class="n">Comparto</th><th class="n">Benchmark</th><th class="n">Differenza</th></tr></thead><tbody>
      ${f.rendimenti.map(x => `<tr><td>${esc(x.periodo)}</td><td class="n">${pct(x.comparto)}</td><td class="n">${pct(x.benchmark)}</td><td class="n ${x.comparto - x.benchmark < 0 ? "down" : "up"}">${spct(x.comparto - x.benchmark)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <div class="note"><p>Valori al netto di costi e tasse. Il rendimento dell'anno si calcola dal valore quota, quindi non dipende da quando versi.</p><p>La riga dell'anno in corso è ricavata per differenza tra la posizione di oggi e quella di fine anno scorso.</p><p>Il benchmark è calcolato senza costi, per questo il comparto resta un po' sotto.</p></div>
    <div class="actions"><button class="btn primary" data-act="fondopos">Aggiorna posizione</button><button class="btn" data-act="fondoanni">Modifica anni</button><button class="btn" data-act="fondoinfo">Rendimenti e costi</button></div>` };
};
ROUTES.liquidita = () => {
  const R = calc(), c = CF();
  const rigaL = l => `<a class="row" href="#conto/${esc(l.id)}" style="grid-template-columns:minmax(0,1fr) auto auto"><div><div class="t1">${esc(l.nome)}</div>
        <div class="t2">${l.base ? `segue i movimenti dal ${dmy(l.base.slice(0, 10))}${(l.metodi || []).length ? ", con " + esc(l.metodi.join(", ")) : ""}` : "fermo: non segue i movimenti"}${l.base && l.tasso > 0 ? `, interessi ${pct(l.tasso)}` : ""}</div></div><div class="v num">${eur(R.saldi[l.id])}</div>${IC.chev}</a>`;
  return { title: "Liquidità", back: "patrimonio", tab: "patrimonio", html: `
    <section class="hero"><div class="lab"><span>Liquidità totale</span></div><div class="big num">${bigNum(R.liquidita)}</div></section>
    <div class="group">${c.liquidi.filter(l => doveConta(l) === "liquidita").map(l => rigaL(l)).join("")}
      <div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">Da investire</div><div class="t2">entra nel ribilanciamento</div></div><div class="v num">${eur(c.daInvestire)}</div></div></div>
    ${[["depositi", "Fuori dalla liquidità, nel patrimonio"], ["no", "Non contati"]].map(([k, t]) => { const x = c.liquidi.filter(l => doveConta(l) === k); return x.length ? `<div><div class="titolino"><b>${t}</b><span class="small num">${eur(sum(x, l => R.saldi[l.id]))}</span></div><div class="group">${x.map(l => rigaL(l)).join("")}</div></div>` : ""; }).join("")}
    <div class="actions"><button class="btn primary" data-act="liquidi">Aggiorna saldi</button><button class="btn" data-act="contoliq">${IC.plus} Nuovo conto</button></div>
    <div class="note"><p>Tocca un conto per vedere il saldo movimento per movimento. Con <b>Correggi o collega</b> gli fai seguire i movimenti: scrivi una volta il saldo vero e scegli quali modi di pagamento passano da lì (per esempio la carta di debito e i bonifici). Da quel momento entrate, uscite, giroconti e acquisti di titoli pagati da quel conto aggiornano il saldo da soli.</p>
      <p>Quando controlli la banca e il numero non torna, scrivi il saldo vero: diventa il nuovo punto di partenza. Assumo che i soldi sui conti e quelli da investire siano diversi dai depositi vincolati.</p></div>` };
};
ROUTES.ribilancia = () => {
  const R = calc(), rb = R.ribil, c = CF();
  const nc = n => n === "Compra" ? "acc" : n === "Servirebbe vendere" ? "warn" : "flat";
  return { title: "Ribilanciamento", back: "investimenti", tab: "patrimonio", html: `
    <div class="stats"><div class="stat"><span>Nuova liquidità da investire</span><b class="num">${eur(rb.daInv)}</b></div><div class="stat"><span>Portafoglio dopo l'investimento</span><b class="num">${eur(rb.T)}</b></div></div>
    ${rb.sommaOk ? "" : `<div class="callout"><b>Gli obiettivi non fanno 100%</b>Ora sommano a ${pct(rb.sommaOb, 1)}: correggili prima di seguire i numeri qui sotto.</div>`}
    <div class="actions"><button class="btn primary" data-act="dainv">Liquidità da investire</button><button class="btn" data-act="obiettivi">Obiettivi</button></div>
    <div class="sec-h"><h2>Quanto comprare</h2></div>
    <div class="group">${rb.rows.map(r => `<a class="row" href="#titolo/${esc(r.id)}"><span class="dot" style="background:${clsColor(r.classe)}"></span><div><div class="t1">${esc(r.nome)}</div><div class="t2 num">${eur0(r.attuale)} → ${eur0(r.obiettivo)}${r.mantieni ? ", resta com'è" : ""}</div></div>
      <div class="r"><div class="v num">${sgn(r.diff)}</div><div><span class="chip ${nc(r.nota)}">${esc(r.nota)}</span></div></div></a>`).join("")}
      <div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">Totale</div><div class="t2">${Math.abs(rb.totDiff - rb.daInv) < 0.5 ? "quadra con la liquidità" : "controlla i dati"}</div></div><div class="v num">${sgn(rb.totDiff)}</div></div></div>
    <div class="sec-h"><h2>Per classe</h2></div>
    <div class="group">${rb.classi.map((k, i) => `<div class="row" style="grid-template-columns:minmax(0,1fr)"><div><div style="display:flex;justify-content:space-between"><span class="t1">${esc(k.nome)}</span><span class="small num">obiettivo ${pct(k.obiettivo, 0)}</span></div>
      <div style="position:relative;height:22px;margin-top:6px"><div class="bar" style="position:absolute;inset:7px 0"><i style="width:${(k.prima * 100).toFixed(1)}%;background:${CLASS_COL[i % CLASS_COL.length]}"></i></div><span style="position:absolute;left:${(k.obiettivo * 100).toFixed(1)}%;top:0;bottom:0;width:2px;background:var(--ink)"></span></div>
      <div class="t2 num">adesso ${pct(k.prima, 1)}, dopo ${pct(k.dopo, 1)}</div></div></div>`).join("")}</div>
    <div class="note"><p>Gli obiettivi valgono su tutto il portafoglio titoli (già investito più nuova liquidità), non solo sui soldi nuovi. Con nuova liquidità a zero vedi quanto sei lontano dagli obiettivi.</p>
      <p>"Entro l'obiettivo" significa che la differenza è sotto l'${pct(c.soglia || 0.01, 0)} del portafoglio; "Servirebbe vendere" che il peso è sopra l'obiettivo. La linea nera nelle barre è l'obiettivo.</p>
      <p>Il calcolo non tiene conto di commissioni, cambi e arrotondamento alle quote intere.</p></div>` };
};
ROUTES.emergenza = () => {
  const R = calc(), e = R.emerg, c = CF(), avg = avgSpesa(12), tutti = e.conti.concat(e.depositi.map(d => Object.assign({ dep: true }, d))), contati = tutti.filter(x => x.si), fuori = tutti.filter(x => !x.si), bloccati = contati.filter(x => x.dep && !x.libero);
  const rigaF = x => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(x.nome)}</div><div class="t2">${x.dep ? (x.libero ? "deposito, disponibile" : "deposito vincolato fino al " + dmy(x.scadenza)) : x.t || "conto"}</div></div><div class="v num">${eur(x.v)}</div></div>`;
  const ring = `<svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Copertura ${pct(e.copertura, 0)}"><circle cx="60" cy="60" r="50" fill="none" stroke="var(--raise)" stroke-width="12"/>
    <circle cx="60" cy="60" r="50" fill="none" stroke="${e.mancano || !e.scelto ? "var(--warn)" : "var(--up)"}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(e.copertura * 314.16).toFixed(1)} 400" transform="rotate(-90 60 60)"/>
    <text x="60" y="66" text-anchor="middle" font-size="22" font-weight="800" fill="var(--ink)">${pct(e.copertura, 0)}</text></svg>`;
  return { title: "Fondo di emergenza", back: "investimenti", tab: "patrimonio", html: `
    <div style="display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center">${ring}<div><div class="small">Fondo necessario</div><div class="big num" style="font-size:32px">${bigNum(e.necessario)}</div>
      <div class="small">${eur0(c.spesaMensile)} al mese per ${c.mesiCopertura} mesi</div></div></div>
    ${e.scelto ? "" : `<div class="callout"><b>Quali soldi fanno parte del fondo?</b><span>Scegli uno o più conti e depositi: finché non lo fai, non ne conto nessuno.</span><button class="btn" data-act="emerg">Scegli conti e depositi</button></div>`}
    ${e.scelto ? `<div><div class="titolino"><b>Fanno parte del fondo</b></div><div class="group">${contati.map(rigaF).join("") || '<div class="empty">Nessun conto e nessun deposito.</div>'}</div></div>` : ""}
    ${e.scelto && fuori.length ? `<div class="small">Non contati: ${fuori.map(x => `${esc(x.nome)} (${eur(x.v)})`).join(", ")}.</div>` : ""}
    <div class="group">
      <div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="t1">Fondo già disponibile</div><div class="v num">${eur(e.disponibile)}</div></div>
      <div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="t1">Quanto manca</div><div class="v num ${e.mancano ? "down" : "up"}">${e.scelto ? eur(e.mancano) : "–"}</div></div>
      <div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="t1">Liquidità da investire</div><div class="v num">${eur(R.daInv)}</div></div>
      <div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">Da investire, dopo il fondo</div><div class="t2">se vuoi usarlo, scrivilo in Ribilanciamento</div></div><div class="v num">${eur(e.dopo)}</div></div>
      <div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="t1">Prima scadenza dei depositi</div><div class="v num">${e.prima == null ? "–" : "tra " + e.prima + " mesi"}</div></div></div>
    ${avg > 0 ? `<div class="callout"><span>Dai tuoi movimenti, negli ultimi 12 mesi hai speso in media <b class="num">${eur0(avg)}</b> al mese. Nel calcolo usi ${eur0(c.spesaMensile)}.</span></div>` : ""}
    <button class="btn primary" data-act="emerg">Modifica spese, mesi, conti e depositi</button>
    ${bloccati.length ? `<div class="note">${bloccati.map(x => esc(x.nome)).join(", ")}: ${bloccati.length === 1 ? "è un deposito vincolato" : "sono depositi vincolati"}. In un'emergenza potresti non avere subito questi soldi.</div>` : ""}` };
};

// ---------------------------------------------------------------- Movimenti
const MS = { ym: ymOf(todayISO()), t: "", q: "", a: "", c: "", s: "", da: "", al: "" };
function movRow(m, L, extra = "", attr = "") {
  if (m.t === "g") {
    const k = L ? effetto(m, L) : 0;
    return `<button class="row" data-mov="${esc(m.id)}"${attr}><span class="ico" style="background:var(--muted)">⇄</span><div><div class="t1">${esc(m.n || "Giroconto")}</div><div class="t2">${esc((m.a || "?") + " → " + (m.a2 || "?"))}</div></div>
      <div class="r"><div class="amt num ${k > 0 ? "in" : ""}">${k > 0 ? "+" : k < 0 ? "−" : ""}${eur(m.e)}</div>${m.cur ? `<div class="t2 num">${money(m.v, m.cur)}</div>` : ""}${extra}</div></button>`;
  }
  const col = catColor(m.t, m.c), init = m.c.replace(/[^A-Za-zÀ-ú]/g, "").slice(0, 2);
  const t1 = m.n || m.s || m.c, t2 = [m.c + (m.s ? " › " + m.s : ""), m.a].filter(Boolean).join(", ");
  const uscito = m.t === "u" && m.x != null && Math.abs(m.x - m.e) > 0.004;
  return `<button class="row" data-mov="${esc(m.id)}"${attr}><span class="ico" style="background:${col}">${esc(init)}</span><div><div class="t1">${esc(t1)}</div><div class="t2">${esc(t2)}</div></div>
    <div class="r"><div class="amt num ${m.t === "e" ? "in" : ""}">${m.t === "e" ? "+" : "−"}${eur(L && uscito ? m.x : m.e)}</div>${uscito ? `<div class="t2 num">${L ? "tua parte " + eur(m.e) : "dal conto " + eur(m.x)}</div>` : m.cur ? `<div class="t2 num">${money(m.v, m.cur)}</div>` : ""}${extra}</div></button>`;
}
function dayGroups(list, limit = 400, L) {
  let out = "", last = "", shown = list.slice(0, limit);
  const dayTot = {}; shown.forEach(m => { const d = m.d.slice(0, 10); dayTot[d] = (dayTot[d] || 0) + (L ? effetto(m, L) : m.t === "e" ? m.e : m.t === "u" ? -m.e : 0); });
  shown.forEach(m => { const d = m.d.slice(0, 10); if (d !== last) { last = d; const dt = toDate(d); out += `<div class="day"><span>${GIORNI[dt.getDay()]} ${dt.getDate()} ${MESI[dt.getMonth()]}${d.slice(0, 4) !== todayISO().slice(0, 4) ? " " + d.slice(0, 4) : ""}</span><span class="num">${sgn(dayTot[d])}</span></div>`; } out += movRow(m, L); });
  if (list.length > limit) out += `<div class="empty">Altri ${list.length - limit} movimenti: restringi la ricerca</div>`;
  return out;
}
// filters: keyword, type, category and subcategory ("-" = without one), dates; any of keyword, category or dates searches all the months
const filtriAttivi = () => (MS.c ? 1 : 0) + (MS.da || MS.al ? 1 : 0);
const conFiltri = () => !!(MS.q.trim() || MS.c || MS.da || MS.al);
function filtra(list, f) {
  const q = (f.q || "").trim().toLowerCase();
  if (q) list = list.filter(m => [m.c, m.s, m.n, m.a, m.a2, m.cur].some(x => x && x.toLowerCase().includes(q)) || String(m.e).includes(q.replace(",", ".")));
  if (f.t) list = list.filter(m => m.t === f.t);
  if (f.c) { const [ct, cn] = f.c.split("|"); list = list.filter(m => m.t === ct && m.c === cn && (!f.s || (f.s === "-" ? !m.s : m.s === f.s))); }
  if (f.da) list = list.filter(m => m.d.slice(0, 10) >= f.da);
  if (f.al) list = list.filter(m => m.d.slice(0, 10) <= f.al);
  if (f.a) list = list.filter(m => m.a === f.a || m.a2 === f.a);
  return list;
}
const fineMese = ym => ym + "-" + String(new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate()).padStart(2, "0");
const PERIODI = [["mese", "Questo mese"], ["m1", "Mese scorso"], ["m3", "Ultimi 3 mesi"], ["anno", "Quest'anno"], ["a1", "Anno scorso"]];
function periodo(k) {
  const ym = ymOf(todayISO()), y = +ym.slice(0, 4);
  return { mese: [ym + "-01", fineMese(ym)], m1: [ymAdd(ym, -1) + "-01", fineMese(ymAdd(ym, -1))], m3: [ymAdd(ym, -2) + "-01", fineMese(ym)], anno: [y + "-01-01", y + "-12-31"], a1: [(y - 1) + "-01-01", (y - 1) + "-12-31"] }[k];
}
const periodoDi = (da, al) => PERIODI.find(([k]) => { const [a, z] = periodo(k); return da === a && al === z; });
const dIt = d => { const x = toDate(d); return x.getDate() + " " + MESI[x.getMonth()] + " " + x.getFullYear(); };
function etichettaDate(da, al) {
  const p = periodoDi(da, al); if (p) return p[1];
  if (da && al && da.slice(8) === "01" && al === fineMese(da.slice(0, 7))) return MESI_L[+da.slice(5, 7) - 1] + " " + da.slice(0, 4);
  return da && al ? (da === al ? dIt(da) : dIt(da) + " – " + dIt(al)) : da ? "dal " + dIt(da) : "fino al " + dIt(al);
}
let FD = null;
function filtriForm() { FD = { q: MS.q, t: MS.t, c: MS.c, s: MS.s, da: MS.da, al: MS.al }; drawFF(); }
function leggiFF() { if (!$("#ff")) return; FD.q = $("#k-q").value; FD.da = val("k-da"); FD.al = val("k-al"); }
function bottoneFF() {
  const n = filtra(MV(), FD).length, b = $("#k-ok"); if (b) b.textContent = n ? `Mostra ${n} ${n === 1 ? "movimento" : "movimenti"}` : "Nessun movimento";
  const p = periodoDi(FD.da, FD.al); document.querySelectorAll("#ff [data-kp]").forEach(x => x.setAttribute("aria-pressed", String(!!p && p[0] === x.dataset.kp)));
}
function drawFF(versoSub) {
  const tipi = FD.t === "g" ? [] : FD.t ? [FD.t] : ["u", "e"], [ct, cn] = FD.c ? FD.c.split("|") : [], cat = FD.c ? catOf(ct, cn) : null;
  const usate = new Set(MV().map(m => m.t + "|" + m.c));
  const catChips = t => catList(t).filter(c => !c.nascosta || usate.has(t + "|" + c.nome)).map(c => `<button type="button" data-kc="${esc(t + "|" + c.nome)}" aria-pressed="${FD.c === t + "|" + c.nome}"><span class="dot" style="background:${c.colore}"></span>${esc(c.nome)}</button>`).join("");
  const tipo = (k, l) => `<button type="button" data-kt="${k}" aria-pressed="${FD.t === k}">${l}</button>`;
  openSheet(`<form id="ff" autocomplete="off"><h2>Filtra i movimenti</h2>
    <div class="form" style="margin-top:8px"><label class="full">Parola chiave<input id="k-q" type="search" value="${esc(FD.q)}" placeholder="Nota, categoria, conto o importo" enterkeyhint="search"></label></div>
    <div class="fl">Tipo</div><div class="chips">${tipo("", "Tutti")}${tipo("u", "Uscite")}${tipo("e", "Entrate")}${tipo("g", "Giroconti")}</div>
    <div class="fl">Periodo</div><div class="chips">${PERIODI.map(([k, l]) => `<button type="button" data-kp="${k}" aria-pressed="false">${l}</button>`).join("")}</div>
    <div class="form"><label>Dal<input id="k-da" type="date" value="${esc(FD.da)}"></label><label>Al<input id="k-al" type="date" value="${esc(FD.al)}"></label></div>
    ${tipi.length ? `<div class="fl">Categoria</div>` + tipi.map(t => `${tipi.length > 1 ? `<div class="small" style="margin:8px 0 6px">${t === "u" ? "Uscite" : "Entrate"}</div>` : ""}<div class="chips">${catChips(t) || '<span class="small">Nessuna categoria</span>'}</div>
      ${cat && ct === t && cat.sub.length ? `<div class="subf"><div class="small">Sottocategorie di ${esc(cn)}</div><div class="chips"><button type="button" data-ks="" aria-pressed="${!FD.s}">Tutte</button>${cat.sub.map(x => `<button type="button" data-ks="${esc(x)}" aria-pressed="${FD.s === x}">${esc(x)}</button>`).join("")}<button type="button" data-ks="-" aria-pressed="${FD.s === "-"}">Senza sottocategoria</button></div></div>` : ""}`).join("") : ""}
    <div class="actions fbar"><button type="button" class="btn" data-kz>Azzera</button><button class="btn primary" id="k-ok">Mostra</button></div></form>`);
  bottoneFF();
  if (versoSub) { const sb = $("#ff .subf"); if (sb) sb.scrollIntoView({ block: "nearest" }); }
  const f = $("#ff");
  f.oninput = () => { leggiFF(); bottoneFF(); };
  f.onsubmit = e => { e.preventDefault(); leggiFF(); if (FD.da && FD.al && FD.da > FD.al) [FD.da, FD.al] = [FD.al, FD.da]; Object.assign(MS, FD); closeSheet(); render(); };
  f.onclick = e => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.kt !== undefined) { leggiFF(); FD.t = d.kt; if (FD.c && (FD.t === "g" || (FD.t && !FD.c.startsWith(FD.t + "|")))) FD.c = FD.s = ""; return drawFF(); }
    if (d.kc !== undefined) { leggiFF(); FD.c = FD.c === d.kc ? "" : d.kc; FD.s = ""; return drawFF(true); }
    if (d.ks !== undefined) { leggiFF(); FD.s = d.ks; return drawFF(); }
    if (d.kp) { leggiFF(); const [a, z] = periodo(d.kp); if (FD.da === a && FD.al === z) FD.da = FD.al = ""; else { FD.da = a; FD.al = z; } $("#k-da").value = FD.da; $("#k-al").value = FD.al; return bottoneFF(); }
    if (d.kz !== undefined) { FD = { q: "", t: "", c: "", s: "", da: "", al: "" }; return drawFF(); }
  };
}
ROUTES.movimenti = () => {
  const q = MS.q.trim().toLowerCase(), fil = conFiltri(), nf = filtriAttivi();
  let list = fil ? filtra(MV(), MS) : filtra(mvMonth(MS.ym), { t: MS.t, a: MS.a });
  const attivi = [MS.c ? `<button data-kx="c" aria-pressed="true" aria-label="Togli il filtro della categoria">${esc(MS.c.split("|")[1] + (MS.s ? " › " + (MS.s === "-" ? "senza sottocategoria" : MS.s) : ""))} ✕</button>` : "",
    MS.da || MS.al ? `<button data-kx="p" aria-pressed="true" aria-label="Togli il filtro delle date">${esc(etichettaDate(MS.da, MS.al))} ✕</button>` : "",
    fil ? `<button data-kx="tutto">Azzera tutto</button>` : ""].join("");
  const T = totals(list);
  const months = Array.from({ length: 6 }, (_, i) => ymAdd(MS.ym, i - 5));
  const trio = `<div class="trio"><div><span>Entrate</span><b class="num up">${eur(T.e)}</b></div><div><span>Uscite</span><b class="num">${eur(T.u)}</b></div><div><span>Saldo</span><b class="num ${T.s < 0 ? "down" : ""}">${sgn(T.s)}</b></div></div>`;
  return { title: "Movimenti", tab: "home", html: `
    <section class="month banner" aria-label="Entrate e uscite del mese">
      ${fil ? `<div class="head"><b>${nf ? "Filtri" : "Ricerca"}</b><span class="small">${list.length} ${list.length === 1 ? "movimento" : "movimenti"}${MS.da || MS.al ? "" : " in tutti i mesi"}</span></div>${trio}`
        : `<div class="mswitch"><button data-ym="-1" aria-label="Mese prima">${IC.left}</button><b>${ymLabel(MS.ym)}</b><button data-ym="1" aria-label="Mese dopo">${IC.right}</button></div>${trio}
      ${barsSVG(months.map(m => { const t = totals(mvMonth(m)); return { label: MESI[+m.slice(5) - 1], title: ymLabel(m), vals: [t.e, t.u], dim: m !== MS.ym, key: "#mmese/" + m }; }), [{ name: "Entrate", color: "var(--up)" }, { name: "Uscite", color: "var(--bar2)" }], { h: 104, label: "Entrate e uscite degli ultimi 6 mesi", hint: "" })}`}
    </section>
    <div class="search"><input id="q" type="search" placeholder="Cerca nei movimenti" value="${esc(MS.q)}" autocomplete="off" enterkeyhint="search"><button class="btn fbtn" data-act="filtra" aria-label="Filtra${nf ? ", " + nf + (nf === 1 ? " filtro attivo" : " filtri attivi") : ""}">${IC.filtro}Filtra${nf ? `<span class="badge">${nf}</span>` : ""}</button></div>
    ${fil ? `<div class="filters attivi">${attivi}</div>` : ""}
    <div class="filters"><button data-mt="" aria-pressed="${!MS.t}">Tutti</button><button data-mt="u" aria-pressed="${MS.t === "u"}">Uscite</button><button data-mt="e" aria-pressed="${MS.t === "e"}">Entrate</button>${MV().some(m => m.t === "g") ? `<button data-mt="g" aria-pressed="${MS.t === "g"}">Giroconti</button>` : ""}
      ${D().conti.map(a => `<button data-ma="${esc(a)}" aria-pressed="${MS.a === a}">${esc(a)}</button>`).join("")}</div>
    ${MS.a && contoReale(MS.a) ? `<a class="btn" href="#conto/${esc(contoReale(MS.a).id)}">Saldo di ${esc(contoReale(MS.a).nome)}, movimento per movimento</a>` : ""}
    <div class="group">${list.length ? dayGroups(list) : `<div class="empty">Nessun movimento ${fil ? "trovato" : "in " + ymLabel(MS.ym)}.<br><br><button class="btn primary" data-act="add">${IC.plus} Aggiungi movimento</button></div>`}</div>` };
};

ROUTES.home = (...a) => ROUTES.movimenti(...a);
// shortcuts of the installed app (long press on the icon): open straight on a new movement
const quickAdd = t => { setTimeout(() => { history.replaceState(null, "", "#home"); movForm(null, { t }); }, 60); return ROUTES.movimenti(); };
ROUTES.nuovo = () => quickAdd("u");
ROUTES["nuova-entrata"] = () => quickAdd("e");
ROUTES.mmese = ym => { MS.ym = ym; history.replaceState(null, "", "#home"); return ROUTES.movimenti(); };

// ---------------------------------------------------------------- Statistiche
const ST = { per: "mese", t: "u", ym: ymOf(todayISO()), y: todayISO().slice(0, 4) };
function stPeriod() {
  if (ST.per === "mese") return { label: ymLabel(ST.ym), f: m => m.d.startsWith(ST.ym), months: 1 };
  if (ST.per === "anno") { const cy = todayISO().slice(0, 4), n = ST.y === cy ? +todayISO().slice(5, 7) : 12; return { label: "anno " + ST.y, f: m => m.d.startsWith(ST.y), months: n }; }
  const first = MV().length ? MV()[MV().length - 1].d : todayISO(); return { label: "dal " + dmy(first), f: () => true, months: Math.max(1, monthsBetween(first, todayISO()) + 1) };
}
function catTotals(list, t) {
  const by = {}; list.filter(m => m.t === t).forEach(m => { by[m.c] = (by[m.c] || 0) + m.e; });
  return Object.entries(by).map(([nome, v]) => ({ nome, v, color: catColor(t, nome) })).sort((a, b) => b.v - a.v);
}
ROUTES.statistiche = () => {
  const P = stPeriod(), list = MV().filter(P.f), T = totals(list), cats = catTotals(list, ST.t), tot = sum(cats, x => x.v);
  const top = cats.slice(0, 7), rest = cats.slice(7), parts = top.concat(rest.length ? [{ nome: "Altre " + rest.length, v: sum(rest, x => x.v), color: "#7f8ea3" }] : []);
  let groups;
  if (ST.per === "tutto") { const ys = [...new Set(MV().map(m => m.d.slice(0, 4)))].sort(); groups = ys.map(y => { const t = totals(MV().filter(m => m.d.startsWith(y))); return { label: "'" + y.slice(2), title: y, vals: [t.e, t.u], key: "#stat-anno/" + y }; }); }
  else { const end = ST.per === "anno" ? ST.y + "-12" : ST.ym; groups = Array.from({ length: 12 }, (_, i) => { const m = ymAdd(end, i - 11); const t = totals(mvMonth(m)); return { label: MESI[+m.slice(5) - 1].slice(0, 3), title: ymLabel(m), vals: [t.e, t.u], dim: ST.per === "mese" && m !== ST.ym, key: "#stat-mese/" + m }; }); }
  const nav = ST.per === "mese" ? `<div class="mswitch"><button data-sym="-1" aria-label="Mese prima">${IC.left}</button><b>${ymLabel(ST.ym)}</b><button data-sym="1" aria-label="Mese dopo">${IC.right}</button></div>`
    : ST.per === "anno" ? `<div class="mswitch"><button data-sy="-1" aria-label="Anno prima">${IC.left}</button><b>${ST.y}</b><button data-sy="1" aria-label="Anno dopo">${IC.right}</button></div>` : `<div class="small">${esc(P.label)}</div>`;
  const rate = T.e ? T.s / T.e : null;
  const years = ST.per === "tutto" ? [...new Set(MV().map(m => m.d.slice(0, 4)))].sort().reverse() : [];
  return { title: "Statistiche", tab: "statistiche", html: `
    <div class="seg" role="group" aria-label="Periodo"><button data-per="mese" aria-pressed="${ST.per === "mese"}">Mese</button><button data-per="anno" aria-pressed="${ST.per === "anno"}">Anno</button><button data-per="tutto" aria-pressed="${ST.per === "tutto"}">Tutto</button></div>
    ${nav}
    <div class="stats"><div class="stat"><span>Entrate</span><b class="num up">${eur(T.e)}</b></div><div class="stat"><span>Uscite</span><b class="num">${eur(T.u)}</b></div>
      <div class="stat"><span>Saldo</span><b class="num ${T.s < 0 ? "down" : ""}">${sgn(T.s)}</b></div><div class="stat"><span>${P.months > 1 ? "Uscite medie al mese" : "Quota risparmiata"}</span><b class="num">${P.months > 1 ? eur(T.u / P.months) : rate == null ? "–" : pct(rate, 0)}</b></div></div>
    <a class="row" href="#risparmio" style="background:var(--surface);border:1px solid var(--line);border-radius:var(--r)"><span class="ico" style="background:var(--accent);color:var(--accent-ink)">${IC.cash}</span><div><div class="t1">Dove risparmiare</div><div class="t2">quanto puoi accantonare al mese, e il piano di accumulo</div></div>${IC.chev}</a>
    <div class="sec-h"><h2>${ST.per === "tutto" ? "Anno per anno" : "Ultimi 12 mesi"}</h2></div>
    <div>${barsSVG(groups, [{ name: "Entrate", color: "var(--up)" }, { name: "Uscite", color: "var(--bar2)" }], { label: "Entrate e uscite" })}${legend([{ name: "Entrate", color: "var(--up)" }, { name: "Uscite", color: "var(--bar2)" }])}</div>
    <div class="seg e" role="group" aria-label="Tipo"><button data-stt="u" aria-pressed="${ST.t === "u"}">Uscite</button><button data-stt="e" class="in" aria-pressed="${ST.t === "e"}">Entrate</button></div>
    ${cats.length ? `<div class="donutbox">${donutSVG(parts, tot, ST.t === "u" ? "uscite" : "entrate")}<div class="small" style="display:grid;gap:5px">${parts.map(p => `<span><span class="dot" style="background:${p.color}"></span> ${esc(p.nome)} <b class="num" style="color:var(--ink)">${pct(p.v / tot, 0)}</b></span>`).join("")}</div></div>
    <div class="group">${cats.map(x => `<a class="row catrow" href="#categoria/${ST.t}/${encodeURIComponent(x.nome)}"><span class="ico" style="background:${x.color}">${esc(x.nome.replace(/[^A-Za-zÀ-ú]/g, "").slice(0, 2))}</span>
      <div><div class="t1">${esc(x.nome)}</div><div class="barx"><i style="width:${(x.v / cats[0].v * 100).toFixed(1)}%;background:${x.color}"></i></div></div><div class="r"><div class="v num">${eur(x.v)}</div><div class="t2 num">${pct(x.v / tot, 1)}</div></div></a>`).join("")}</div>`
    : `<div class="empty">Nessuna ${ST.t === "u" ? "uscita" : "entrata"} in questo periodo.</div>`}
    ${years.length ? `<div class="sec-h"><h2>Riepilogo per anno</h2></div><div class="tblwrap"><table><thead><tr><th>Anno</th><th class="n">Entrate</th><th class="n">Uscite</th><th class="n">Saldo</th></tr></thead><tbody>
      ${years.map(y => { const t = totals(MV().filter(m => m.d.startsWith(y))); return `<tr><td>${y}</td><td class="n">${eur0(t.e)}</td><td class="n">${eur0(t.u)}</td><td class="n ${t.s < 0 ? "down" : ""}">${sgn(t.s).replace(/,\d\d €/, " €")}</td></tr>`; }).join("")}</tbody></table></div>` : ""}` };
};
ROUTES["stat-mese"] = ym => { ST.per = "mese"; ST.ym = ym; history.replaceState(null, "", "#statistiche"); return ROUTES.statistiche(); };
ROUTES["stat-anno"] = y => { ST.per = "anno"; ST.y = y; history.replaceState(null, "", "#statistiche"); return ROUTES.statistiche(); };
ROUTES.categoria = (t, nome) => {
  const P = stPeriod(), all = MV().filter(m => m.t === t && m.c === nome), list = all.filter(P.f), tot = sum(list, m => m.e), col = catColor(t, nome);
  const subs = {}; list.forEach(m => { const k = m.s || "Senza sottocategoria"; subs[k] = (subs[k] || 0) + m.e; });
  const sl = Object.entries(subs).sort((a, b) => b[1] - a[1]);
  const end = ST.per === "anno" ? ST.y + "-12" : ST.per === "mese" ? ST.ym : ymOf(todayISO());
  const groups = Array.from({ length: 12 }, (_, i) => { const m = ymAdd(end, i - 11); return { label: MESI[+m.slice(5) - 1].slice(0, 3), title: ymLabel(m), vals: [sum(all.filter(x => x.d.startsWith(m)), x => x.e)] }; });
  return { title: nome, back: "statistiche", tab: "statistiche", html: `
    <section class="hero"><div class="lab"><span>${t === "u" ? "Uscite" : "Entrate"}, ${esc(P.label)}</span></div><div class="big num">${bigNum(tot)}</div>
      <div class="delta"><span class="when">${list.length} movimenti, in tutto ${eur0(sum(all, m => m.e))} dal primo</span></div></section>
    <div>${barsSVG(groups, [{ name: nome, color: col }], { label: "Ultimi 12 mesi di " + nome })}</div>
    ${sl.length > 1 || (sl[0] && sl[0][0] !== "Senza sottocategoria") ? `<div class="sec-h"><h2>Sottocategorie</h2></div><div class="group">${sl.map(([k, v]) => `<a class="row catrow" href="#sottocategoria/${t}/${encodeURIComponent(nome)}/${encodeURIComponent(k === "Senza sottocategoria" ? "-" : k)}" style="grid-template-columns:minmax(0,1fr) 92px auto"><div><div class="t1">${esc(k)}</div><div class="barx"><i style="width:${(v / sl[0][1] * 100).toFixed(1)}%;background:${col}"></i></div></div><div class="r"><div class="v num">${eur(v)}</div><div class="t2">${pct(v / tot, 0)}</div></div>${IC.chev}</a>`).join("")}</div><div class="note">Tocca una sottocategoria per vederla mese per mese.</div>` : ""}
    <div class="sec-h"><h2>Movimenti</h2></div><div class="group">${dayGroups(list, 200) || '<div class="empty">Nessun movimento</div>'}</div>` };
};

// one subcategory month by month: e.g. how much coffee each month
ROUTES.sottocategoria = (t, nome, sub, ym) => {
  if (ym) { ST.per = "mese"; ST.ym = ym; history.replaceState(null, "", "#sottocategoria/" + t + "/" + encodeURIComponent(nome) + "/" + encodeURIComponent(sub)); }
  const none = sub === "-", label = none ? "Senza sottocategoria" : sub, col = catColor(t, nome);
  const all = MV().filter(m => m.t === t && m.c === nome && (none ? !m.s : m.s === sub)), P = stPeriod(), list = all.filter(P.f), tot = sum(list, m => m.e);
  const end = ST.per === "anno" ? ST.y + "-12" : ST.per === "mese" ? ST.ym : ymOf(todayISO());
  const byM = {}; all.forEach(m => { const k = m.d.slice(0, 7); byM[k] = byM[k] || { v: 0, n: 0 }; byM[k].v += m.e; byM[k].n++; });
  const groups = Array.from({ length: 12 }, (_, i) => { const m = ymAdd(end, i - 11), x = byM[m] || { v: 0, n: 0 }; return { label: MESI[+m.slice(5) - 1].slice(0, 3), title: ymLabel(m) + " (" + x.n + " volte)", vals: [x.v], key: "#sottocategoria/" + t + "/" + encodeURIComponent(nome) + "/" + encodeURIComponent(sub) + "/" + m }; });
  const last12 = groups.map(g => g.vals[0]), avg12 = sum(last12, v => v) / 12;
  const first = all.length ? all[all.length - 1].d.slice(0, 7) : ymOf(todayISO()), nMonths = Math.max(1, monthsBetween(first + "-01", todayISO()) + 1);
  const years = [...new Set(all.map(m => m.d.slice(0, 4)))].sort().reverse();
  const yRows = years.map(y => { const L = all.filter(m => m.d.startsWith(y)), cy = todayISO().slice(0, 4), fm = y === first.slice(0, 4) ? +first.slice(5, 7) : 1, lm = y === cy ? +todayISO().slice(5, 7) : 12, mesi = Math.max(1, lm - fm + 1);
    return `<tr><td>${y}</td><td class="n">${eur(sum(L, m => m.e))}</td><td class="n">${eur(sum(L, m => m.e) / mesi)}</td><td class="n">${L.length}</td></tr>`; }).join("");
  return { title: label, back: "categoria/" + t + "/" + encodeURIComponent(nome), tab: "statistiche", html: `
    <section class="hero"><div class="lab"><span>${esc(nome)} › ${esc(label)}, ${esc(P.label)}</span></div><div class="big num">${bigNum(tot)}</div>
      <div class="delta"><span class="when">${list.length} movimenti nel periodo</span></div></section>
    <div class="stats three"><div class="stat"><span>Media al mese, ultimi 12</span><b class="num">${eur(avg12)}</b></div><div class="stat"><span>Media al mese da sempre</span><b class="num">${eur(sum(all, m => m.e) / nMonths)}</b></div><div class="stat"><span>Totale da sempre</span><b class="num">${eur(sum(all, m => m.e))}</b></div></div>
    <div class="sec-h"><h2>Mese per mese</h2></div>
    <div>${barsSVG(groups, [{ name: label, color: col }], { label: "Ultimi 12 mesi di " + label, hint: "Tocca un mese per vederne i movimenti" })}</div>
    <div class="sec-h"><h2>Anno per anno</h2></div>
    <div class="tblwrap"><table><thead><tr><th>Anno</th><th class="n">Totale</th><th class="n">Al mese</th><th class="n">Volte</th></tr></thead><tbody>${yRows || '<tr><td colspan="4">Nessun movimento</td></tr>'}</tbody></table></div>
    <div class="sec-h"><h2>Movimenti</h2></div><div class="group">${dayGroups(list, 200) || '<div class="empty">Nessun movimento nel periodo</div>'}</div>
    <div class="note">Il periodo è quello scelto in Statistiche (mese, anno o tutto). La media "da sempre" conta tutti i mesi dal primo movimento di questa sottocategoria, anche quelli a zero.</div>` };
};

// ---------------------------------------------------------------- Dove risparmiare (from the last 12 complete months)
const FISSE_RE = /casa|affitt|mutuo|bollet|salute|medic|farmac|istruz|scuol|assicur|tass|sviluppo/i;
const fisse = () => CF().fisse || catList("u").map(c => c.nome).filter(n => FISSE_RE.test(n));
function analisi() {
  const cur = ymOf(todayISO()), M = Array.from({ length: 12 }, (_, i) => ymAdd(cur, i - 12)), P = Array.from({ length: 12 }, (_, i) => ymAdd(cur, i - 24));
  const last = MV().filter(m => M.includes(m.d.slice(0, 7))), prev = MV().filter(m => P.includes(m.d.slice(0, 7)));
  const T = totals(last), F = fisse(), tagli = CF().tagli || {};
  const cats = catList("u").map(c => {
    const L = last.filter(m => m.t === "u" && m.c === c.nome);
    return { nome: c.nome, colore: c.colore, avg: sum(L, m => m.e) / 12, prev: sum(prev.filter(m => m.t === "u" && m.c === c.nome), m => m.e) / 12, fissa: F.includes(c.nome), taglio: tagli[c.nome] || 0 };
  }).filter(x => x.avg >= 1).sort((a, b) => b.avg - a.avg);
  const by = {}; last.filter(m => m.t === "u" && !F.includes(m.c)).forEach(m => { const k = m.c + "|" + (m.s || ""); by[k] = by[k] || { c: m.c, s: m.s || "", tot: 0, n: 0 }; by[k].tot += m.e; by[k].n++; });
  const subs = Object.values(by).map(x => Object.assign(x, { avg: x.tot / 12, volte: x.n / 12, medio: x.tot / x.n })).sort((a, b) => b.avg - a.avg);
  const fixed = sum(cats.filter(c => c.fissa), c => c.avg), variab = sum(cats.filter(c => !c.fissa), c => c.avg);
  const tagliTot = sum(cats.filter(c => !c.fissa), c => c.avg * c.taglio);
  const entrate = CF().entrateReali || T.e / 12, base = entrate - T.u / 12;
  return { M, eAvg: T.e / 12, uAvg: T.u / 12, sAvg: T.s / 12, cats, subs, fixed, variab, tagliTot, entrate, manuale: !!CF().entrateReali, base, capacita: Math.max(0, base) + tagliTot, nLast: last.length };
}
ROUTES.risparmio = () => {
  const A = analisi(), em = calc().emerg, c = CF();
  if (A.nLast < 10) return { title: "Dove risparmiare", back: "statistiche", tab: "statistiche", html: `<div class="empty">Servono almeno qualche mese di movimenti per capire dove si può risparmiare. Torna qui quando ne avrai registrati di più.</div>` };
  const per = `${ymShort(A.M[0])} – ${ymShort(A.M[11])}`.replace(" – ", " a ");
  const catRow = x => `<div class="row" style="grid-template-columns:auto minmax(0,1fr) auto">
      <span class="ico" style="background:${x.colore}">${esc(x.nome.replace(/[^A-Za-zÀ-ú]/g, "").slice(0, 2))}</span>
      <div><div class="t1">${esc(x.nome)}</div><div class="t2 num" style="white-space:normal">${eur0(x.avg)} al mese${x.prev >= 1 ? `, l'anno prima ${eur0(x.prev)}` : ""}</div>
        ${x.fissa ? "" : `<label class="cut"><input type="range" min="0" max="50" step="5" value="${Math.round(x.taglio * 100)}" data-tg="${esc(x.nome)}" data-avg="${x.avg}" aria-label="Quanto ridurre ${esc(x.nome)}"><span class="num" data-tgl="${esc(x.nome)}">${x.taglio ? "−" + Math.round(x.taglio * 100) + "% = " + eur0(x.avg * x.taglio) + " al mese" : "nessun taglio"}</span></label>`}</div>
      <button class="chip ${x.fissa ? "flat" : "acc"}" data-fissa="${esc(x.nome)}" style="border:0">${x.fissa ? "fissa" : "variabile"}</button></div>`;
  return { title: "Dove risparmiare", back: "statistiche", tab: "statistiche", html: `
    <section class="hero"><div class="lab"><span>Potresti accantonare</span><span>media ${per}</span></div>
      <div class="big num" id="cap">${bigNum(A.capacita)}</div><div class="delta"><span class="when">al mese, con i tagli che scegli qui sotto</span></div></section>
    <div class="stats three"><div class="stat"><span>Entrate al mese${A.manuale ? " (scritte da te)" : ""}</span><b class="num up">${eur0(A.entrate)}</b></div><div class="stat"><span>Uscite al mese</span><b class="num">${eur0(A.uAvg)}</b></div><div class="stat"><span>Resta al mese</span><b class="num ${A.base < 0 ? "down" : ""}">${sgn(A.base).replace(/,\d\d €/, " €")}</b></div></div>
    ${A.base < 0 && !A.manuale ? `<div class="callout"><b>Le entrate registrate sono meno delle uscite</b><span>Negli ultimi 12 mesi hai registrato ${eur0(A.eAvg)} di entrate al mese e ${eur0(A.uAvg)} di uscite. Se non tutte le entrate passano dall'app, scrivi quanto ti entra davvero al mese: il calcolo diventa giusto.</span><button class="btn" data-act="entrate">Scrivi le entrate reali</button></div>`
      : `<button class="btn" data-act="entrate">${A.manuale ? "Cambia le entrate al mese" : "Le entrate non sono tutte qui? Scrivile tu"}</button>`}
    ${em.mancano > 0 ? `<div class="callout"><b>Prima il fondo di emergenza</b><span>Mancano ${eur0(em.mancano)}. ${A.capacita > 0 ? `Con ${eur0(A.capacita)} al mese ci vogliono circa ${Math.ceil(em.mancano / A.capacita)} mesi; dopo puoi passare al piano di accumulo.` : ""}</span></div>` : ""}
    <div class="sec-h"><h2>Spese fisse e variabili</h2><span class="small num">fisse ${eur0(A.fixed)}, variabili ${eur0(A.variab)}</span></div>
    <div class="note">Sposta il cursore sulle spese variabili per vedere quanto risparmieresti riducendole. Tocca "fissa" o "variabile" per cambiare il tipo di una categoria.</div>
    <div class="group">${A.cats.map(catRow).join("")}</div>
    <div class="callout"><span>Con questi tagli risparmi <b class="num" id="tgtot">${eur0(A.tagliTot)}</b> al mese, cioè <b class="num" id="tgyear">${eur0(A.tagliTot * 12)}</b> all'anno.</span></div>
    <div class="sec-h"><h2>Le piccole spese che pesano</h2></div>
    <div class="group">${A.subs.slice(0, 8).map(x => `<a class="row" href="#sottocategoria/u/${encodeURIComponent(x.c)}/${encodeURIComponent(x.s || "-")}" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(x.s || x.c)}</div><div class="t2 num" style="white-space:normal">${esc(x.c)}, ${NF2.format(x.volte).replace(/,0+$/, "")} volte al mese, ${eur(x.medio)} in media</div></div><div class="r"><div class="v num">${eur0(x.avg)}</div><div class="t2">al mese</div></div></a>`).join("")}</div>
    <div class="note">Sono le sottocategorie delle spese variabili che costano di più in un anno. Spesso sono cose piccole e frequenti: tagliarne una parte pesa più di quanto sembra.</div>
    <button class="btn primary block" data-act="usapac" ${A.capacita < 10 ? "disabled" : ""}>Usa ${eur0(Math.floor(A.capacita / 10) * 10)} al mese nel piano di accumulo</button>
    <div class="note">Le medie usano gli ultimi 12 mesi interi (${per}); "l'anno prima" sono i 12 mesi precedenti. È una stima: spese rare e grandi (vacanze, lavori) alzano la media.</div>` };
};

// ---------------------------------------------------------------- Piano di accumulo (simulation, not a forecast)
const REND_CLASSE = c => /obblig|bond/i.test(c) ? 0.03 : /liquid|monet/i.test(c) ? 0.02 : 0.06;
function pacCfg() {
  const k = CF().classi || [], rend = k.length ? sum(k, x => x.obiettivo * REND_CLASSE(x.nome)) : 0.05;
  return Object.assign({ mensile: 200, anni: 20, rend: Math.round(rend * 1000) / 1000, ter: 0.002, daTitoli: true, iniziale: 0, infl: 0.02, obiettivo: 0 }, CF().pac || {});
}
function simula(V0, pmt, anni, rendAnno) {
  const r = Math.pow(1 + rendAnno, 1 / 12) - 1, out = [{ anno: 0, v: V0, vers: V0 }]; let v = V0, vers = V0;
  for (let m = 1; m <= anni * 12; m++) { v = v * (1 + r) + pmt; vers += pmt; if (m % 12 === 0) out.push({ anno: m / 12, v, vers }); }
  return out;
}
function pacSVG(med, lo, hi) {
  const W = CW(), H = CH(190), T = 12, B = 24, L = 0, n = med.length - 1, max = Math.max(...hi.map(p => p.v), 1);
  const X = i => L + (i / n) * (W - 40), Y = v => T + (1 - v / max) * (H - T - B);
  const path = A => A.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(p.v).toFixed(1)).join("");
  const band = path(hi) + lo.slice().reverse().map((p, j) => "L" + X(n - j).toFixed(1) + "," + Y(p.v).toFixed(1)).join("") + "Z";
  const vers = med.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(p.vers).toFixed(1)).join("");
  const step = n > 12 ? Math.ceil(n / 6) : n > 6 ? 2 : 1;
  const ticks = med.map((p, i) => i % step === 0 || i === n ? `<text x="${X(i).toFixed(1)}" y="${H - 6}" font-size="10.5" fill="var(--muted)" font-weight="650" text-anchor="middle">${i}</text>` : "").join("");
  const grid = [max, max / 2].map(v => `<line x1="0" x2="${W - 40}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--grid)"/><text x="${W}" y="${(Y(v) + 3.5).toFixed(1)}" font-size="10" fill="var(--muted)" text-anchor="end">${HIDE() ? "" : v >= 1e6 ? (v / 1e6).toFixed(1).replace(".", ",") + "M" : Math.round(v / 1000) + "k"}</text>`).join("");
  return `<div style="display:grid;gap:8px"><div class="chart"><svg ${SVGNS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Crescita del piano di accumulo anno per anno">${grid}
    <path d="${band}" fill="var(--accent)" opacity=".16"/><path d="${path(med)}" fill="none" stroke="var(--accent-tx)" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="${vers}" fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="5 4"/><line x1="0" x2="${W - 40}" y1="${H - B}" y2="${H - B}" stroke="var(--line)"/>${ticks}</svg></div>
    <div class="small">Anni da oggi</div>${legend([{ name: "Valore con il rendimento ipotizzato", color: "var(--accent-tx)" }, { name: "Tra scenario prudente e favorevole", color: "color-mix(in srgb, var(--accent-tx) 45%, transparent)" }, { name: "Soldi versati (tratteggio)", color: "var(--ink)" }])}</div>`;
}
ROUTES.pac = () => {
  const P = pacCfg(), R = calc(), V0 = P.daTitoli ? R.titValore : (P.iniziale || 0), netR = x => x - P.ter;
  const med = simula(V0, P.mensile, P.anni, netR(P.rend)), lo = simula(V0, P.mensile, P.anni, netR(P.rend - 0.02)), hi = simula(V0, P.mensile, P.anni, netR(P.rend + 0.02));
  const end = med[med.length - 1], gain = end.v - end.vers, tax = Math.max(0, gain) * (CF().tassaPlus || 0.26), reale = end.v / Math.pow(1 + P.infl, P.anni);
  const rN = Math.pow(1 + netR(P.rend), 1 / 12) - 1, nM = P.anni * 12, g = Math.pow(1 + rN, nM);
  const serve = P.obiettivo ? Math.max(0, (P.obiettivo - V0 * g) * rN / (g - 1)) : 0;
  const step = P.anni > 15 ? 5 : P.anni > 8 ? 2 : 1;
  const rows = med.filter(p => p.anno % step === 0 || p.anno === P.anni).filter(p => p.anno > 0);
  const free = (CF().classi || []).map((k, i) => { const t = R.tit.filter(x => x.classe === k.nome && !x.mantieni); return { k, i, nomi: t.map(x => x.breve || x.nome).join(", ") }; });
  return { title: "Piano di accumulo", back: "investimenti", tab: "patrimonio", html: `
    <section class="hero"><div class="lab"><span>Tra ${P.anni} anni, con ${eur0(P.mensile)} al mese</span><span>ipotesi ${pct(P.rend, 1)} l'anno</span></div>
      <div class="big num">${bigNum(end.v)}</div>
      <div class="delta num">${chip(gain, sgn(gain).replace(/,\d\d €/, " €") + " (" + spct(end.vers ? gain / end.vers : 0, 0) + ")")}<span class="when">su ${eur0(end.vers)} versati</span></div></section>
    ${pacSVG(med, lo, hi)}
    <div class="stats"><div class="stat"><span>Scenario prudente (${pct(P.rend - 0.02, 1)})</span><b class="num">${eur0(lo[lo.length - 1].v)}</b></div><div class="stat"><span>Scenario favorevole (${pct(P.rend + 0.02, 1)})</span><b class="num">${eur0(hi[hi.length - 1].v)}</b></div>
      <div class="stat"><span>Dopo le tasse se vendi tutto</span><b class="num">${eur0(end.v - tax)}</b></div><div class="stat"><span>In soldi di oggi (inflazione ${pct(P.infl, 0)})</span><b class="num">${eur0(reale)}</b></div></div>
    ${P.obiettivo ? `<div class="callout"><span>Per arrivare a <b class="num">${eur0(P.obiettivo)}</b> in ${P.anni} anni servono circa <b class="num">${eur0(serve)}</b> al mese con l'ipotesi di ${pct(P.rend, 1)}${V0 ? `, partendo da ${eur0(V0)}` : ""}.</span></div>` : ""}
    <div class="actions"><button class="btn primary" data-act="pacform">Cambia il piano</button><a class="btn" href="#risparmio">Quanto posso accantonare?</a></div>
    ${free.length && P.mensile ? `<div class="sec-h"><h2>Come dividere ${eur0(P.mensile)} al mese</h2></div><div class="group">${free.map(x => `<div class="row" style="grid-template-columns:auto minmax(0,1fr) auto"><span class="dot" style="background:${CLASS_COL[x.i % CLASS_COL.length]}"></span><div><div class="t1">${esc(x.k.nome)} ${pct(x.k.obiettivo, 0)}</div><div class="t2">${x.nomi ? esc(x.nomi) : "nessun titolo in questa classe"}</div></div><div class="v num">${eur0(P.mensile * x.k.obiettivo)}</div></div>`).join("")}</div>
      <div class="note">Segue gli obiettivi del Ribilanciamento. Se oggi il portafoglio è sbilanciato, per qualche mese conviene mettere di più nella classe che è sotto l'obiettivo.</div>` : ""}
    <div class="sec-h"><h2>Anno per anno</h2></div>
    <div class="tblwrap"><table><thead><tr><th>Anno</th><th class="n">Versato</th><th class="n">Valore</th><th class="n">Guadagno</th><th class="n">Prudente</th><th class="n">Favorevole</th></tr></thead><tbody>
      ${rows.map(p => `<tr><td>${p.anno}</td><td class="n">${eur0(p.vers)}</td><td class="n">${eur0(p.v)}</td><td class="n">${sgn(p.v - p.vers).replace(/,\d\d €/, " €")}</td><td class="n">${eur0(lo[p.anno].v)}</td><td class="n">${eur0(hi[p.anno].v)}</td></tr>`).join("")}</tbody></table></div>
    <div class="note"><p>È una simulazione, non una previsione: i rendimenti veri cambiano ogni anno e possono essere negativi per periodi lunghi. Gli scenari prudente e favorevole sono l'ipotesi meno e più 2 punti all'anno.</p>
      <p>Il rendimento ipotizzato di partenza viene dagli obiettivi per classe (6% azioni, 3% obbligazioni all'anno, nel lungo periodo) e si può cambiare. Ai rendimenti tolgo i costi annui dei fondi (${pct(P.ter, 2)}); non conto commissioni di acquisto. Le tasse (${pct(CF().tassaPlus || 0.26, 0)} sul guadagno) si pagano solo quando vendi.</p>
      ${V0 ? `<p>Il capitale di partenza (${eur0(V0)}) ${P.daTitoli ? "è il valore di oggi dei tuoi titoli" : "è quello che hai scritto"}; il versato lo conta come soldi messi all'inizio.</p>` : ""}</div>` };
};
function pacForm() {
  const P = pacCfg(), R = calc();
  openSheet(`<h2>Piano di accumulo</h2><form class="form" id="pcf">
    <label>Versamento al mese<input id="p-m" inputmode="decimal" value="${inNum(P.mensile)}"></label><label>Per quanti anni<input id="p-a" inputmode="numeric" value="${inNum(P.anni)}"></label>
    <label>Rendimento annuo ipotizzato %<input id="p-r" inputmode="decimal" value="${inNum(r2(P.rend * 10000) / 100)}"></label><label>Costi annui dei fondi %<input id="p-t" inputmode="decimal" value="${inNum(r2(P.ter * 10000) / 100)}"></label>
    <label class="check full"><input type="checkbox" id="p-dt" ${P.daTitoli ? "checked" : ""}> Parti dai titoli che hai già (${eur0(R.titValore)})</label>
    <label>Altrimenti, capitale iniziale<input id="p-i" inputmode="decimal" value="${inNum(P.iniziale)}"></label><label>Inflazione annua %<input id="p-f" inputmode="decimal" value="${inNum(r2(P.infl * 10000) / 100)}"></label>
    <label class="full">Obiettivo da raggiungere (facoltativo)<input id="p-o" inputmode="decimal" value="${P.obiettivo ? inNum(P.obiettivo) : ""}" placeholder="es. 100000"></label>${formActions()}</form>`);
  onForm("pcf", () => {
    const anni = Math.round(num("p-a") || 0); if (!anni || anni > 60) { toast("Scrivi gli anni, da 1 a 60"); return false; }
    commit({ op: "config", patch: { pac: { mensile: num("p-m") || 0, anni, rend: (num("p-r") ?? 5) / 100, ter: (num("p-t") || 0) / 100, daTitoli: $("#p-dt").checked, iniziale: num("p-i") || 0, infl: (num("p-f") || 0) / 100, obiettivo: num("p-o") || 0 } } }, "Piano aggiornato");
  });
}
function entrateForm() {
  const A = analisi();
  openSheet(`<h2>Entrate reali al mese</h2><div class="small">Quanto ti entra davvero in un mese tipico, netto. Negli ultimi 12 mesi l'app ha registrato in media ${eur0(A.eAvg)} al mese. Lascia vuoto per usare quelle registrate.</div>
    <form class="form" id="enf"><label class="full">Entrate nette al mese<input id="en-v" inputmode="decimal" value="${CF().entrateReali ? inNum(CF().entrateReali) : ""}"></label>${formActions()}</form>`);
  onForm("enf", () => commit({ op: "config", patch: { entrateReali: num("en-v") || 0 } }, "Salvato"));
}

ROUTES.ospiteImpostazioni = () => ({ title: "Impostazioni", tab: "", html: `
  <div class="sec-h"><h2>Gruppi su questo dispositivo</h2></div>
  <div class="group">${GS.inviti.map(i => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(i.gruppo ? i.gruppo.nome : "Gruppo")}</div><div class="t2">${i.perm === "modifica" ? "puoi aggiungere spese" : "solo guardare"}${i.revocato ? ", invito revocato" : ""}</div></div><button class="btn" data-act="togliinvito" data-k="${esc(i.k)}">Togli</button></div>`).join("") || '<div class="empty">Nessun gruppo</div>'}</div>
  <div class="note">Togliere un gruppo da qui non lo cancella: sparisce solo da questo dispositivo, e con il link lo puoi riaprire.</div>
  <div class="group"><button class="row" data-act="incolla"><span></span><div class="t1">Aggiungi un altro link di invito</div>${IC.chev}</button>
    <button class="row" data-act="setupora"><span></span><div><div class="t1">Usa Finanze anche per i tuoi soldi</div><div class="t2">collega il tuo Google Drive: i gruppi restano</div></div>${IC.chev}</button>
    <button class="row" data-act="guida"><span></span><div class="t1">Guida</div>${IC.chev}</button>
    <button class="row" data-act="versioni"><span></span><div class="t1">Novità e versioni</div><span class="small">${VERSION}</span></button></div>` });

// ---------------------------------------------------------------- Impostazioni
ROUTES.impostazioni = () => {
  const c = CF();
  return { title: "Impostazioni", tab: "", html: `
    ${ART ? `<div class="sec-h"><h2>Dove sono i dati</h2></div><div class="group"><div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">Nello spazio privato di questa pagina</div><div class="t2">Legati al tuo account Claude: li vedi solo tu, anche se condividi la pagina</div></div><span class="chip ${S.sync === "ok" ? "up" : "flat"}">${S.sync === "ok" ? "salvato" : esc(S.sync)}</span></div></div>` : `<div class="sec-h"><h2>Google Drive</h2></div>
    <div class="group"><div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${TEST ? "Modalità prova" : "Collegato"}</div><div class="t2">I dati stanno in "Finanze/dati.json" sul tuo Drive</div></div><span class="chip ${S.sync === "ok" ? "up" : "flat"}">${S.sync === "ok" ? "salvato" : esc(S.sync)}</span></div>
      ${S.sheetUrl ? `<a class="row" href="${esc(S.sheetUrl)}" target="_blank" rel="noopener"><span></span><div class="t1">Apri il foglio Google di riepilogo</div>${IC.chev}</a>` : ""}
      <button class="row" data-act="sheet"><span></span><div class="t1">Aggiorna il foglio Google adesso</div>${IC.chev}</button></div>`}
    <div class="sec-h"><h2>Movimenti</h2></div>
    <div class="group"><a class="row" href="#categorie"><span></span><div><div class="t1">Categorie e sottocategorie</div><div class="t2">${catList("u").length} di uscita, ${catList("e").length} di entrata</div></div>${IC.chev}</a>
      <a class="row" href="#ricorrenti"><span></span><div><div class="t1">Movimenti ricorrenti</div><div class="t2">${(D().ricorrenti || []).filter(r => prossimaRic(r)).length ? (D().ricorrenti || []).filter(r => prossimaRic(r)).length + " attivi" : "affitto, abbonamenti, stipendio…"}</div></div>${IC.chev}</a>
      <button class="row" data-act="conti"><span></span><div><div class="t1">Conti</div><div class="t2">${esc(D().conti.join(", "))}</div></div>${IC.chev}</button>
      <button class="row" data-act="valute"><span></span><div><div class="t1">Valute e cambi</div><div class="t2">${esc((c.valute || ["EUR"]).join(", "))}</div></div>${IC.chev}</button>
      <button class="row" data-act="mmimport"><span></span><div><div class="t1">Importa da Money Manager</div><div class="t2">aggiunge solo i movimenti nuovi</div></div>${IC.chev}</button></div>
    <div class="sec-h"><h2>Spese comuni</h2></div>
    <div class="group"><button class="row" data-act="nomeio"><span></span><div><div class="t1">Il tuo nome nei gruppi</div><div class="t2">${esc(((D().persone || []).find(p => p.io) || {}).nome || "da scegliere")}</div></div>${IC.chev}</button>
      <button class="row" data-act="xlscomuni"><span></span><div class="t1">Scarica Excel di tutti i gruppi</div>${IC.chev}</button></div>
    <div class="sec-h"><h2>Investimenti</h2></div>
    <div class="group"><button class="row" data-act="nomi"><span></span><div><div class="t1">Nomi delle sezioni</div><div class="t2">${esc(nomi("depositi"))}, ${esc(nomi("titoli"))}, ${esc(nomi("fondo"))}</div></div>${IC.chev}</button>
      <button class="row" data-act="newtit"><span></span><div class="t1">Aggiungi un titolo</div>${IC.chev}</button>
      ${ART ? "" : `<button class="row" data-act="serale"><span></span><div><div class="t1">Prezzi aggiornati ogni sera</div><div class="t2">dai codici Google Finance dei titoli, anche ad app chiusa</div></div><span class="chip ${S.serale ? "up" : "flat"}">${S.serale ? "attivo" : S.serale === false ? "spento" : "–"}</span></button>`}</div>
    <div class="sec-h"><h2>Copie dei dati</h2></div>
    <div class="group"><button class="row" data-act="xls"><span></span><div><div class="t1">Scarica Excel</div><div class="t2">investimenti, movimenti e riepiloghi</div></div>${IC.chev}</button>
      <button class="row" data-act="backup"><span></span><div class="t1">Scarica dati.json</div>${IC.chev}</button>
      ${ART ? "" : `<button class="row" data-act="listbk"><span></span><div><div class="t1">Backup automatici</div><div class="t2">uno a settimana su Drive, per un anno</div></div>${IC.chev}</button>`}
      <button class="row" data-act="restorefile"><span></span><div class="t1">Ripristina da un file dati.json</div>${IC.chev}</button></div>
    <input type="file" id="restorefile" accept=".json,application/json" hidden><input type="file" id="mmfile" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
    ${ART ? "" : installBox()}
    <div class="group"><button class="row" data-act="guida"><span></span><div class="t1">Guida</div>${IC.chev}</button>
      <button class="row" data-act="versioni"><span></span><div class="t1">Novità e versioni</div><span class="small">${VERSION}</span></button>
      ${ART ? "" : `<button class="row" data-act="setup"><span></span><div class="t1">Cambia collegamento</div>${IC.chev}</button>
      <button class="row" data-act="logout"><span></span><div class="t1 down">Scollega questo dispositivo</div><span></span></button>`}</div>` };
};
ROUTES.categorie = () => {
  const block = t => `<div class="sec-h"><h2>${t === "u" ? "Uscite" : "Entrate"}</h2><button data-act="newcat" data-t="${t}">Aggiungi</button></div>
    <div class="group">${catList(t).map((c, i) => { const n = MV().filter(m => m.t === t && m.c === c.nome).length; return `<button class="row" data-cat="${t}/${esc(c.nome)}"><span class="ico" style="background:${c.colore}">${esc(c.nome.replace(/[^A-Za-zÀ-ú]/g, "").slice(0, 2))}</span>
      <div><div class="t1">${esc(c.nome)}</div><div class="t2">${c.sub.length ? esc(c.sub.join(", ")) : "nessuna sottocategoria"}</div></div><span class="small num">${n}</span></button>`; }).join("")}</div>`;
  return { title: "Categorie", back: "impostazioni", tab: "", html: block("u") + block("e") + '<div class="note">Il numero a destra è quanti movimenti ha la categoria. L\'ordine è quello in cui compaiono quando aggiungi un movimento.</div>' };
};
function installBox() {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone) return "";
  if (S.installEvt) return `<button class="btn primary block" data-act="install">Installa l'app su questo dispositivo</button>`;
  return `<div class="note">Per averla come app: su iPhone, Condividi e poi "Aggiungi alla schermata Home"; su Android, dal menu ⋮ "Installa app".</div>`;
}

// ---------------------------------------------------------------- sheets (bottom panels) and forms
// With a mouse and keyboard the panel takes the focus (the first field), and gives it back when it closes.
const TASTIERA = matchMedia("(pointer: fine)");
let primaDelPannello = null;
// The on-screen keyboard. Where the browser does not shrink the page for it, the height it covers (--kb) is added at the foot of
// the page and of the panels, so that what lies under it can still be scrolled into view; a field hidden by it is brought into view.
const VV = window.visualViewport;
if (VV) {
  let kb = -1;
  const tastiera = () => { const k = Math.max(0, Math.round(innerHeight - VV.height - VV.offsetTop)), v = k > 80 ? k : 0; if (v !== kb) { kb = v; document.documentElement.style.setProperty("--kb", v + "px"); } };
  VV.addEventListener("resize", tastiera); VV.addEventListener("scroll", tastiera); tastiera();
  document.addEventListener("focusin", e => {
    const el = e.target; if (TASTIERA.matches || !el.matches || !el.matches("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea, select")) return;
    setTimeout(() => { if (document.activeElement !== el) return; const r = el.getBoundingClientRect(); if (r.bottom > VV.offsetTop + VV.height - 12 || r.top < VV.offsetTop) el.scrollIntoView({ block: "center", behavior: "smooth" }); }, 350);
  });
}
function openSheet(html) {
  const sh = $("#sheet"), gia = sh.classList.contains("open");
  if (!gia) primaDelPannello = document.activeElement;
  sh.innerHTML = '<div class="grab"></div>' + html; sh.classList.add("open"); $("#scrim").classList.add("open");
  const h = sh.querySelector("h2"); if (h) { h.id = "sheet-t"; sh.setAttribute("aria-labelledby", "sheet-t"); } else sh.removeAttribute("aria-labelledby");
  if (TASTIERA.matches) setTimeout(() => { if (!sh.classList.contains("open") || sh.contains(document.activeElement)) return; const f = sh.querySelector("input:not([type=hidden]):not([hidden]), select, textarea, button:not([data-close])"); if (f) f.focus({ preventScroll: true }); }, 60);
}
function closeSheet() {
  if (!$("#sheet").classList.contains("open")) return;
  $("#sheet").classList.remove("open"); $("#scrim").classList.remove("open");
  const p = primaDelPannello; primaDelPannello = null;
  if ($("#sheet").contains(document.activeElement)) document.activeElement.blur();
  if (p && p !== document.body && document.contains(p) && p.focus) p.focus({ preventScroll: true });
}
const val = id => { const e = $("#" + id); return e ? e.value.trim() : ""; };
const num = id => parseNum(val(id));
const opt = (vals, sel) => vals.map(v => { const [k, l] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(k)}"${String(k) === String(sel ?? "") ? " selected" : ""}>${esc(l)}</option>`; }).join("");
const formActions = (del) => `<div class="actions full">${del ? `<button type="button" class="btn danger" data-del="1">Elimina</button>` : `<button type="button" class="btn" data-close>Annulla</button>`}<button class="btn primary">Salva</button></div>`;
function onForm(id, fn, del) {
  const f = $("#" + id); f.onsubmit = e => { e.preventDefault(); const r = fn(); if (r !== false) closeSheet(); };
  const d = f.querySelector("[data-del]"); if (d && del) d.onclick = () => { if (d.dataset.armed !== "1") { d.dataset.armed = "1"; d.textContent = "Tocca ancora per eliminare"; return; } del(); closeSheet(); };
}

// --- movement form: the screen used most, built like Money Manager
let F = null;
function movForm(id, preset) {
  const m = id ? MV().find(x => x.id === id) : null;
  const now = todayISO();
  F = m ? { id: m.id, t: m.t, c: m.t === "g" ? "" : m.c, s: m.s || "", a: m.a || "", a2: m.a2 || "", x: m.x != null ? m.x : null, cur: m.cur || "EUR", v: m.cur ? m.v : m.e, date: m.d.slice(0, 10), time: m.d.slice(11, 16), n: m.n || "", rate: m.cur ? (m.v ? m.e / m.v : fx(m.cur)) : 1 }
    : Object.assign({ t: "u", c: "", s: "", a: S.pref.conto || D().conti[0] || "", a2: "", x: null, cur: "EUR", v: null, date: now, time: nowHM(), n: "", rate: 1, rip: "", fino: "" }, preset || {});
  if (m && m.ric) F.ric = m.ric;
  F.edit = !!m; drawMF();
}
function readMF() { if (!$("#mf")) return; if ($("#f-rip")) { F.rip = val("f-rip"); F.fino = val("f-fino"); } if ($("#f-x")) F.x = num("f-x"); F.v = num("f-v"); F.n = val("f-n"); F.date = val("f-date") || F.date; F.time = val("f-time") || F.time; if ($("#f-rate")) F.rate = num("f-rate") || F.rate; }
function drawMF(focus) {
  const cats = F.t === "g" ? [] : catList(F.t), cat = F.t === "g" ? null : catOf(F.t, F.c), vals = CF().valute || ["EUR"];
  const notes = F.c ? [...new Set(MV().filter(m => m.t === F.t && m.c === F.c && m.n).slice(0, 300).map(m => m.n))].slice(0, 30) : [];
  const eurV = F.v != null ? F.v * (F.cur === "EUR" ? 1 : F.rate) : null;
  openSheet(`<form id="mf" autocomplete="off">
    <div class="seg e" role="group" aria-label="Tipo"><button type="button" data-ft="u" aria-pressed="${F.t === "u"}">Uscita</button><button type="button" class="in" data-ft="e" aria-pressed="${F.t === "e"}">Entrata</button><button type="button" data-ft="g" aria-pressed="${F.t === "g"}">Giroconto</button></div>
    <div class="amountbox ${F.t}" style="margin-top:12px"><input id="f-v" inputmode="decimal" placeholder="0,00" value="${F.v != null ? inNum(F.v) : ""}" aria-label="Importo"><select id="f-cur" aria-label="Valuta">${opt(vals, F.cur)}</select></div>
    ${F.cur !== "EUR" ? `<div class="conv" id="f-conv">= <b class="num">${eurV != null ? eur(eurV) : "–"}</b> al cambio <input id="f-rate" inputmode="decimal" value="${inNum(F.rate, 5)}" style="width:90px;padding:4px 6px;border-radius:8px;border:1px solid var(--line);background:var(--bg)"> € per 1 ${esc(F.cur)}</div>` : ""}
    ${F.t === "g" ? `<div class="fl">Da</div><div class="chips">${nomiConti().concat(ESTERNI).map(a => `<button type="button" data-fa="${esc(a)}" aria-pressed="${F.a === a}">${esc(a)}</button>`).join("")}</div>
      <div class="fl">A</div><div class="chips">${nomiConti().concat(ESTERNI).map(a => `<button type="button" data-fa2="${esc(a)}" aria-pressed="${F.a2 === a}">${esc(a)}</button>`).join("")}<button type="button" class="add" data-fnew="conto">+ Nuovo</button></div>
      ${F.newconto ? `<div class="search" style="margin-top:8px"><input id="f-newconto" placeholder="Nome del conto"><button type="button" class="btn" data-fadd="conto">Aggiungi</button></div>` : ""}
      <div class="note">Un giroconto sposta soldi tra due conti (per esempio un prelievo dal conto ai contanti): cambia i saldi ma non è né un'entrata né un'uscita, e non entra nelle statistiche. "${FUORI}" serve per i soldi anticipati o restituiti nei gruppi, "${INVEST}" per quelli che vanno o tornano da titoli e depositi quando non li registri da lì.</div>` : `
    <div class="fl">Categoria</div>
    <div class="chips">${cats.filter(c => !c.nascosta).map(c => `<button type="button" data-fc="${esc(c.nome)}" aria-pressed="${F.c === c.nome}"><span class="dot" style="background:${c.colore}"></span>${esc(c.nome)}</button>`).join("")}<button type="button" class="add" data-fnew="cat">+ Nuova</button></div>
    ${F.newcat ? `<div class="search" style="margin-top:8px"><input id="f-newcat" placeholder="Nome della nuova categoria"><button type="button" class="btn" data-fadd="cat">Aggiungi</button></div>` : ""}
    ${F.c ? `<div class="fl">Sottocategoria</div><div class="chips"><button type="button" data-fs="" aria-pressed="${!F.s}">Nessuna</button>${(cat ? cat.sub : []).map(s => `<button type="button" data-fs="${esc(s)}" aria-pressed="${F.s === s}">${esc(s)}</button>`).join("")}<button type="button" class="add" data-fnew="sub">+ Nuova</button></div>
      ${F.newsub ? `<div class="search" style="margin-top:8px"><input id="f-newsub" placeholder="Nome della sottocategoria"><button type="button" class="btn" data-fadd="sub">Aggiungi</button></div>` : ""}` : ""}
    <div class="fl">Conto</div>
    <div class="chips">${nomiConti().map(a => `<button type="button" data-fa="${esc(a)}" aria-pressed="${F.a === a}">${esc(a)}</button>`).join("")}<button type="button" class="add" data-fnew="conto">+ Nuovo</button></div>
    ${F.newconto ? `<div class="search" style="margin-top:8px"><input id="f-newconto" placeholder="Nome del conto"><button type="button" class="btn" data-fadd="conto">Aggiungi</button></div>` : ""}
    ${contoReale(F.a) ? `<div class="small" style="margin-top:6px">Aggiorna il saldo di ${esc(contoReale(F.a).nome)}</div>` : ""}
    ${F.t === "u" && F.x != null ? `<div class="form" style="margin-top:8px"><label class="full">Uscito dal conto (quello che hai pagato tu)<input id="f-x" inputmode="decimal" value="${inNum(F.x)}"></label></div>` : ""}`}
    <div class="form"><label>Data<input id="f-date" type="date" value="${esc(F.date)}"></label><label>Ora<input id="f-time" type="time" value="${esc(F.time)}"></label>
      <label class="full">Nota<input id="f-n" value="${esc(F.n)}" list="f-notes" placeholder="Facoltativa"></label><datalist id="f-notes">${notes.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      ${!F.edit ? `<label${F.rip ? "" : ' class="full"'}>Si ripete<select id="f-rip"><option value="">No</option>${opt(Object.keys(FREQ).map(k => [k, FREQ[k][0]]), F.rip)}</select></label>${F.rip ? `<label>Fino al (facoltativo)<input id="f-fino" type="date" value="${esc(F.fino)}"></label>` : `<input id="f-fino" type="hidden" value="">`}`
        : F.ric && (D().ricorrenti || []).some(r => r.id === F.ric) ? `<div class="note full">Fa parte di un movimento ricorrente (${esc((FREQ[(D().ricorrenti.find(r => r.id === F.ric) || {}).freq] || [""])[0].toLowerCase())}). Modificando questo cambi solo questo. <button type="button" class="btn" data-act="ric" data-id="${esc(F.ric)}" style="margin-top:6px">Modifica la ricorrenza</button></div>` : ""}
      <div class="actions full">${F.edit ? `<button type="button" class="btn danger" data-fdel>Elimina</button><button type="button" class="btn" data-fdup>Duplica</button>` : `<button type="button" class="btn" data-close>Annulla</button>`}<button class="btn primary">Salva</button></div></div></form>`);
  const f = $("#mf");
  if ($("#f-rip")) $("#f-rip").onchange = () => { readMF(); drawMF(); };
  f.onsubmit = e => { e.preventDefault(); saveMF(); };
  $("#f-cur").onchange = () => { readMF(); F.cur = val("f-cur"); F.rate = fx(F.cur); drawMF("f-v"); };
  $("#f-v").oninput = $("#f-rate") ? updConv : null; if ($("#f-rate")) $("#f-rate").oninput = updConv;
  const fi = focus && $("#" + focus); if (fi) fi.focus(); else if (!F.edit && F.v == null) setTimeout(() => { const x = $("#f-v"); if (x) x.focus(); }, 280);
}
function updConv() { readMF(); const c = $("#f-conv b"); if (c) c.textContent = F.v != null ? eur(F.v * F.rate) : "–"; }
// ---------------------------------------------------------------- recurring movements (2.7)
// A rule keeps a copy of the movement and how often it comes back. On each date, from the first one up to today
// (and up to the end, if there is one), the app adds the movement once: "ultimo" is the last date already added, so
// a movement deleted by hand does not come back. Movements already made stay as they are when the rule changes.
const FREQ = { settimana: ["Ogni settimana", 7, "g", 52 / 12], "2settimane": ["Ogni due settimane", 14, "g", 26 / 12], mese: ["Ogni mese", 1, "m", 1], "2mesi": ["Ogni due mesi", 2, "m", 1 / 2], "3mesi": ["Ogni tre mesi", 3, "m", 1 / 3], "6mesi": ["Ogni sei mesi", 6, "m", 1 / 6], anno: ["Ogni anno", 12, "m", 1 / 12] };
const addGiorni = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dataN = (r, k) => { const f = FREQ[r.freq]; return f[2] === "g" ? addGiorni(r.inizio, f[1] * k) : addMesi(r.inizio, f[1] * k); };
function dateRic(r, fino) {
  const out = []; if (!FREQ[r.freq]) return out;
  for (let k = 0; k < 2000; k++) { const d = dataN(r, k); if (d > fino || (r.fine && d > r.fine)) break; if (!r.ultimo || d > r.ultimo) out.push(d); }
  return out;
}
const prossimaRic = r => { for (let k = 0; k < 2000; k++) { const d = dataN(r, k); if (r.fine && d > r.fine) return null; if (!r.ultimo || d > r.ultimo) return d; } return null; };
const nomeRic = r => r.n || r.s || (r.t === "g" ? "Giroconto" : r.c);
function generaRicorrenti() {
  if (!S.data) return;
  const oggi = todayISO(); let n = 0;
  (D().ricorrenti || []).forEach(r => {
    const date = dateRic(r, oggi); if (!date.length) return;
    date.forEach(d => {
      const m = { id: "r" + r.id.replace(/[^A-Za-z0-9]/g, "") + d.replace(/-/g, ""), d: d + "T" + (r.ora || "12:00"), t: r.t, c: r.c, e: r.e, ric: r.id };
      ["s", "n", "a", "a2", "cur", "v"].forEach(k => { if (r[k] != null && r[k] !== "") m[k] = r[k]; });
      commit({ op: "mov", item: m }); n++;
    });
    commit({ op: "ric", item: Object.assign({}, r, { ultimo: date[date.length - 1] }) });
  });
  if (n) toast(n === 1 ? "Aggiunto 1 movimento ricorrente" : `Aggiunti ${n} movimenti ricorrenti`);
}
function ricForm(id) {
  const r = (D().ricorrenti || []).find(x => x.id === id); if (!r) return;
  const pros = prossimaRic(r);
  openSheet(`<h2>${esc(nomeRic(r))}</h2><div class="small">${r.t === "e" ? "Entrata" : r.t === "g" ? "Giroconto" : "Uscita"} ricorrente${r.t === "g" ? `, da ${esc(r.a || "?")} a ${esc(r.a2 || "?")}` : `, ${esc(r.c)}${r.s ? " › " + esc(r.s) : ""}`}. ${pros ? "Prossima: " + dmy(pros) : "Finita"}</div>
    <form class="form" id="rf"><label>Importo${r.cur ? " in " + esc(r.cur) : ""}<input id="r-v" inputmode="decimal" value="${inNum(r.cur ? r.v : r.e)}"></label>
      <label>Quando<select id="r-f">${opt(Object.keys(FREQ).map(k => [k, FREQ[k][0]]), r.freq)}</select></label>
      <label>Dal<input id="r-i" type="date" value="${esc(r.inizio)}"></label><label>Fino al (facoltativo)<input id="r-fine" type="date" value="${esc(r.fine || "")}"></label>
      ${r.t !== "g" ? `<label>Categoria<select id="r-c">${opt(catList(r.t).map(c => c.nome), r.c)}</select></label><label>Conto<select id="r-a"><option value="">Nessuno</option>${opt(nomiConti(), r.a || "")}</select></label>` : ""}
      <label class="full">Nota<input id="r-n" value="${esc(r.n || "")}"></label>
      <div class="note full">Le modifiche valgono per i prossimi movimenti; quelli già aggiunti restano come sono. Se sposti "Dal" nel passato non vengono aggiunti movimenti prima dell'ultimo già fatto.</div>
      <div class="actions full"><button type="button" class="btn danger" data-ricstop>Interrompi</button><button class="btn primary">Salva</button></div></form>`);
  $("#rf [data-ricstop]").onclick = ev => { const b = ev.currentTarget; if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tocca ancora: i movimenti fatti restano"; return; } closeSheet(); commit({ op: "delric", id: r.id }, "Ricorrenza interrotta"); };
  $("#rf").onsubmit = ev => {
    ev.preventDefault();
    const v = num("r-v"); if (!(v > 0)) return toast("Scrivi l'importo");
    const x = Object.assign({}, r, { freq: val("r-f"), inizio: val("r-i") || r.inizio, n: val("r-n") });
    const fine = val("r-fine"); if (fine) x.fine = fine; else delete x.fine;
    if (x.fine && x.fine < x.inizio) return toast("La data di fine è prima dell'inizio");
    if (r.cur) { x.v = r2(v); x.e = r2(v * (r.e / r.v || fx(r.cur))); } else x.e = r2(v);
    if ($("#r-c")) { x.c = val("r-c"); if (x.c !== r.c) delete x.s; const a = val("r-a"); if (a) x.a = a; else delete x.a; }
    if (!x.n) delete x.n;
    closeSheet(); commit({ op: "ric", item: x }, "Ricorrenza salvata"); generaRicorrenti();
  };
}
ROUTES.ricorrenti = () => {
  const L = (D().ricorrenti || []).map(r => ({ r, p: prossimaRic(r) })).sort((a, b) => (a.p ? 0 : 1) - (b.p ? 0 : 1) || (a.p || "").localeCompare(b.p || "") || nomeRic(a.r).localeCompare(nomeRic(b.r)));
  const att = L.filter(x => x.p), mese = t => sum(att.filter(x => x.r.t === t), x => x.r.e * FREQ[x.r.freq][3]);
  return { title: "Movimenti ricorrenti", back: "impostazioni", tab: "home", html: `
    <section class="hero"><div class="lab"><span>Al mese, in media</span></div>
      <div class="tot" style="color:var(--down)"><span>uscite fisse</span><b class="num">${eur(mese("u"))}</b></div>
      <div class="tot" style="color:var(--up)"><span>entrate fisse</span><b class="num">${eur(mese("e"))}</b></div></section>
    <div class="group">${L.map(({ r, p }) => `<button class="row" data-act="ric" data-id="${esc(r.id)}"><span class="ico" style="background:${r.t === "g" ? "var(--muted)" : catColor(r.t, r.c)}">${r.t === "g" ? "⇄" : esc(r.c.replace(/[^A-Za-zÀ-ú]/g, "").slice(0, 2))}</span>
      <div><div class="t1">${esc(nomeRic(r))}</div><div class="t2">${esc(FREQ[r.freq] ? FREQ[r.freq][0] : r.freq)}${p ? ", prossima " + dmy(p) : ", finita"}${r.a ? ", " + esc(r.a) : ""}</div></div>
      <div class="r"><div class="amt num ${r.t === "e" ? "in" : ""}">${r.t === "e" ? "+" : r.t === "u" ? "−" : ""}${eur(r.e)}</div></div></button>`).join("") || `<div class="empty">Nessun movimento ricorrente. Per crearne uno, nel nuovo movimento scegli "Si ripete".</div>`}</div>
    <div class="note">I movimenti ricorrenti si aggiungono da soli nel giorno giusto, quando apri l'app. Per crearne uno: <b>+</b>, scrivi il movimento e scegli <b>Si ripete</b>.</div>` };
};
function saveMF(asCopy) {
  readMF();
  if (!F.v || F.v <= 0) return toast("Scrivi l'importo");
  if (F.t === "g" && (!F.a || !F.a2)) return toast("Scegli da quale conto a quale conto");
  if (F.t === "g" && F.a === F.a2) return toast("Scegli due conti diversi");
  if (F.t !== "g" && !F.c) return toast("Scegli una categoria");
  const item = { id: (F.edit && !asCopy) ? F.id : uid("m"), d: (asCopy ? todayISO() + "T" + nowHM() : F.date + "T" + (F.time || "12:00")), t: F.t, c: F.t === "g" ? "Giroconto" : F.c, e: r2(F.cur === "EUR" ? F.v : F.v * F.rate) };
  if (F.s && F.t !== "g") item.s = F.s; if (F.n) item.n = F.n; if (F.a) item.a = F.a; if (F.t === "g") item.a2 = F.a2;
  if (F.t === "u" && F.x != null && F.x >= 0) item.x = r2(F.x);
  if (F.cur !== "EUR") { item.cur = F.cur; item.v = r2(F.v); }
  S.pref.cur = F.cur; if (F.t !== "g" && F.a) S.pref.conto = F.a; save(LS.pref, S.pref);
  if (F.cur !== "EUR" && Math.abs(F.rate - fx(F.cur)) > 1e-6) commit({ op: "config", patch: { cambi: Object.assign({}, CF().cambi, { [F.cur]: r2(F.rate * 100000) / 100000 }) } });
  if (!F.edit && !asCopy && F.rip && FREQ[F.rip]) {
    if (F.fino && F.fino < F.date) return toast("La data di fine è prima del movimento");
    const r = { id: uid("r"), freq: F.rip, inizio: F.date, ora: F.time || "12:00", ultimo: F.date, t: item.t, c: item.c, e: item.e };
    ["s", "n", "a", "a2", "cur", "v"].forEach(k => { if (item[k] != null) r[k] = item[k]; });
    if (F.fino) r.fine = F.fino;
    item.ric = r.id; commit({ op: "ric", item: r });
    closeSheet(); commit({ op: "mov", item }, `Salvato: si ripete ${FREQ[F.rip][0].toLowerCase()}`); return generaRicorrenti();
  }
  if (F.ric && F.edit && !asCopy) item.ric = F.ric;
  closeSheet(); commit({ op: "mov", item }, asCopy ? "Duplicato con la data di oggi" : "Salvato");
}

// a deposit that ends: the money goes back to its account. If the deposit is older than the account's written
// balance, removing it is not enough, so a transfer from "Investimenti" brings the money back.
function chiudiDeposito(id) {
  const d = D().depositi.find(x => x.id === id); if (!d) return;
  const L = (CF().liquidi || []).find(x => x.nome === d.conto);
  if (L && L.base && !conta(L, d.id, d.inizio)) commit({ op: "mov", item: { id: uid("m"), d: todayISO() + "T" + nowHM(), t: "g", c: "Giroconto", a: INVEST, a2: d.conto, e: d.importo, n: "Fine deposito " + d.nome } });
  closeSheet(); commit({ op: "deldep", id }, `Deposito chiuso: ${eur(d.importo)} di nuovo su ${d.conto}`);
}
// --- investments forms
// which liquidity account pays (or receives) a purchase or a deposit; only accounts that follow the movements change
const sceltaConto = (id, scelto, etichetta) => (CF().liquidi || []).length ? `<label class="full">${etichetta}<select id="${id}"><option value="">Nessuno (non cambia i saldi)</option>${opt((CF().liquidi || []).map(l => [l.nome, l.nome + (l.base ? "" : " (saldo a mano)")]), scelto || "")}</select></label>` : "";
function prezziForm() {
  const R = calc(), tits = D().titoli, any = !ART && tits.some(t => t.ticker);
  openSheet(`<h2>Aggiorna prezzi</h2><div class="small">Scrivi i prezzi di mercato di oggi, come li vedi dalla tua banca. Se a un titolo hai dato il codice di Google Finance, li prendo da lì.</div>
    <form class="form" id="pf">${tits.map(t => `<label class="full">${esc(t.breve || t.nome)} <span id="pf-st-${esc(t.id)}" class="small"></span><input id="pf-${esc(t.id)}" inputmode="decimal" value="${inNum(t.prezzo)}"></label>`).join("")}
      <label class="full">Prezzi al<input id="pf-al" type="date" value="${todayISO()}"></label>
      ${any ? `<div class="note full">Con i codici Google Finance i prezzi si aggiornano da soli quando apri l'app, una volta al giorno${S.serale ? ", e ogni sera" : ""}.</div><button type="button" class="btn full" data-act="gfin">${IC.ref} Prendi da Google Finance adesso</button>` : ART ? "" : `<div class="note full">Per avere i prezzi in automatico, apri un titolo e scrivi il suo codice Google Finance (per esempio BIT:SWDA).</div>`}
      ${formActions()}</form>`);
  onForm("pf", () => {
    const prezzi = {}; for (const t of tits) { const v = num("pf-" + t.id); if (v == null || v <= 0) { toast("Prezzo mancante per " + (t.breve || t.nome)); return false; } prezzi[t.id] = v; }
    commit({ op: "prezzi", prezzi, al: val("pf-al") || todayISO() }, "Prezzi aggiornati");
  });
}
// automatic prices: once a day when the app opens, from the Google Finance codes of the titles
const valuteNeeded = () => [...new Set((CF().valute || []).concat(D().titoli.map(t => t.valuta)).filter(v => v && v !== "EUR"))];
async function autoPrezzi() {
  if (TEST || ART || !S.data) return;
  const tits = D().titoli.filter(t => t.ticker), today = todayISO();
  if (!tits.length || S.pref.autoDay === today) return;
  S.pref.autoDay = today; save(LS.pref, S.pref);
  try {
    const j = await api("prezzi", { tickers: Object.fromEntries(tits.map(t => [t.id, t.ticker])), valute: valuteNeeded() });
    const prezzi = {}; let n = 0;
    tits.forEach(t => { const r = (j.prezzi || {})[t.id]; if (r && r.v > 0 && (!t.prezzo || Math.abs(r.v / t.prezzo - 1) < 0.3)) { prezzi[t.id] = r.v; if (Math.abs(r.v - (t.prezzo || 0)) > 1e-9) n++; } });
    if (j.cambi && Object.keys(j.cambi).length) commit({ op: "config", patch: { cambi: Object.assign({}, CF().cambi, j.cambi), cambiAl: "Google Finance, " + dmy(today) } });
    if (n) commit({ op: "prezzi", prezzi, al: today }, "Prezzi aggiornati da Google Finance");
  } catch (e) { S.pref.autoDay = ""; save(LS.pref, S.pref); }
}
async function toggleSerale() {
  if (S.serale === undefined) return toast("Per questa funzione aggiorna lo script Google alla versione 1.1");
  toast(S.serale ? "Spengo l'aggiornamento serale…" : "Attivo l'aggiornamento serale…");
  try { const j = await api("serale", { on: !S.serale }); S.serale = !!j.serale; render(); toast(S.serale ? "Ogni sera verso le 19 aggiorno i prezzi" : "Aggiornamento serale spento"); }
  catch (e) { toast(e.message); }
}
async function fetchPrezzi() {
  const tits = D().titoli.filter(t => t.ticker); toast("Chiedo i prezzi a Google…");
  try {
    const j = TEST ? { prezzi: {} } : await api("prezzi", { tickers: Object.fromEntries(tits.map(t => [t.id, t.ticker])), valute: valuteNeeded() });
    let n = 0;
    tits.forEach(t => { const r = (j.prezzi || {})[t.id], st = $("#pf-st-" + t.id), inp = $("#pf-" + t.id); if (!st) return;
      if (r && r.v > 0) { const jump = t.prezzo ? Math.abs(r.v / t.prezzo - 1) : 0; inp.value = inNum(r.v); n++; st.textContent = jump > 0.3 ? "da Google, controlla: è molto diverso" : "da Google"; st.style.color = jump > 0.3 ? "var(--warn)" : "var(--up)"; }
      else { st.textContent = "non trovato su Google: " + (r && r.err || "codice da controllare"); st.style.color = "var(--down)"; } });
    if (j.cambi && Object.keys(j.cambi).length) commit({ op: "config", patch: { cambi: Object.assign({}, CF().cambi, j.cambi), cambiAl: todayISO() } });
    toast(n ? `Presi ${n} prezzi: controllali e salva` : "Nessun prezzo trovato");
  } catch (e) { toast(e.message); }
}
function titForm(id) {
  const t = id ? D().titoli.find(x => x.id === id) : { valuta: "EUR", classe: (CF().classi[0] || {}).nome || "" };
  const classi = (CF().classi || []).map(k => k.nome); if (t.classe && !classi.includes(t.classe)) classi.push(t.classe);
  openSheet(`<h2>${id ? "Modifica titolo" : "Nuovo titolo"}</h2><form class="form" id="tf">
    <label class="full">Nome completo<input id="t-nome" value="${esc(t.nome)}" required></label>
    <label>Nome breve<input id="t-breve" value="${esc(t.breve)}"></label><label>ISIN<input id="t-isin" value="${esc(t.isin)}" autocapitalize="characters"></label>
    <label>Classe<select id="t-classe">${opt(classi, t.classe)}</select></label><label>Valuta del prezzo<select id="t-val">${opt(CF().valute || ["EUR"], t.valuta)}</select></label>
    <label>Prezzo di mercato<input id="t-prezzo" inputmode="decimal" value="${inNum(t.prezzo)}"></label><label>Codice Google Finance<input id="t-tick" value="${esc(t.ticker)}" placeholder="es. BIT:SWDA" autocapitalize="characters"></label>
    <div class="note full">Puoi scrivere più codici separati da uno spazio (per esempio <b>BIT:SWDA ETR:EUNL</b>): uso il primo che risponde. Il prezzo deve essere nella valuta scelta sopra.</div>
    <label class="check full"><input type="checkbox" id="t-mant" ${t.mantieni ? "checked" : ""}> Nel ribilanciamento resta com'è (non comprare né vendere)</label>
    ${formActions(!!id)}</form>`);
  onForm("tf", () => {
    const nome = val("t-nome"); if (!nome) { toast("Scrivi il nome"); return false; }
    const item = Object.assign({}, t, { id: id || uid("t"), nome, breve: val("t-breve") || nome.slice(0, 24), isin: val("t-isin"), classe: val("t-classe"), valuta: val("t-val"), prezzo: num("t-prezzo") || 0, ticker: val("t-tick").toUpperCase().replace(/[,;]+/g, " ").replace(/\s+/g, " ").trim(), mantieni: $("#t-mant").checked });
    if (!id) item.prezzoAl = todayISO();
    commit({ op: "titolo", item }, "Titolo salvato");
  }, () => { commit({ op: "deltitolo", id }, "Titolo eliminato"); location.hash = "#investimenti"; });
}
function acqForm(id, tid) {
  const a = id ? D().acquisti.find(x => x.id === id) : { titolo: tid || (D().titoli[0] || {}).id, data: todayISO(), quote: null, prezzo: null, nota: "", conto: S.pref.contoAcq || "" };
  const t = () => D().titoli.find(x => x.id === val("a-tit")) || {};
  openSheet(`<h2>${id ? "Modifica acquisto" : "Nuovo acquisto"}</h2><div class="small">Per una vendita scrivi le quote con il meno davanti.</div><form class="form" id="af">
    <label class="full">Titolo<select id="a-tit">${opt(D().titoli.map(x => [x.id, x.breve || x.nome]), a.titolo)}</select></label>
    <label>Data<input id="a-data" type="date" value="${esc(a.data || "")}"></label><label>Quote<input id="a-q" inputmode="decimal" value="${inNum(a.quote)}" required></label>
    <label>Prezzo medio<input id="a-p" inputmode="decimal" value="${inNum(a.prezzo)}" required></label><label>Importo<input id="a-imp" disabled value="${a.quote && a.prezzo ? NF2.format(a.quote * a.prezzo) : ""}"></label>
    <label class="full">Nota<input id="a-nota" value="${esc(a.nota)}" placeholder="es. ordine delle 12:31"></label>
    ${sceltaConto("a-conto", a.conto, "Pagato dal conto (per una vendita: il conto che riceve)")}
    ${a.quando ? `<div class="note full">Data originale: ${esc(a.quando)}</div>` : ""}
    ${formActions(!!id)}</form>`);
  const upd = () => { const q = num("a-q"), p = num("a-p"); $("#a-imp").value = q && p ? NF2.format(q * p) + " " + (t().valuta || "EUR") : ""; };
  $("#a-q").oninput = upd; $("#a-p").oninput = upd;
  onForm("af", () => {
    const q = num("a-q"), p = num("a-p"); if (!q || !p) { toast("Scrivi quote e prezzo"); return false; }
    const item = Object.assign({}, a, { id: id || uid("a"), titolo: val("a-tit"), data: val("a-data") || null, quote: q, prezzo: p, nota: val("a-nota") });
    const ct = $("#a-conto") ? val("a-conto") : ""; if (ct) item.conto = ct; else delete item.conto;
    if (!id) { S.pref.contoAcq = ct; save(LS.pref, S.pref); }
    commit({ op: "acq", item }, "Acquisto salvato");
  }, () => commit({ op: "delacq", id }, "Acquisto eliminato"));
}
function depForm(id) {
  const d = id ? D().depositi.find(x => x.id === id) : { inizio: todayISO(), svincolabile: false };
  openSheet(`<h2>${id ? "Modifica linea" : "Nuova linea di deposito"}</h2><form class="form" id="df">
    <label class="full">Nome<input id="d-nome" value="${esc(d.nome || "Linea del " + dmy(d.inizio))}"></label>
    <label>Data inizio<input id="d-ini" type="date" value="${esc(d.inizio)}"></label><label>Scadenza vincolo<input id="d-sca" type="date" value="${esc(d.scadenza || "")}" required></label>
    <label>Importo<input id="d-imp" inputmode="decimal" value="${inNum(d.importo)}" required></label><label>Tasso annuo lordo %<input id="d-tas" inputmode="decimal" value="${d.tasso != null ? inNum(r2(d.tasso * 10000) / 100) : ""}" required></label>
    <label class="check full"><input type="checkbox" id="d-svi" ${d.svincolabile ? "checked" : ""}> Svincolabile prima della scadenza</label>
    <label class="full">Accredito degli interessi<select id="d-acc">${opt([["scadenza", "Alla scadenza"], ["anno", "Ogni anno"], ["trimestre", "Ogni tre mesi"]], d.accredito || "scadenza")}</select></label>
    <label class="check full" id="d-imw" ${(d.accredito || "scadenza") === "scadenza" ? "hidden" : ""}><input type="checkbox" id="d-im" ${d.intMov !== false ? "checked" : ""}> Registra ogni accredito come entrata nei Movimenti${d.conto ? "" : " (scegli anche il conto qui sotto, se segue i movimenti)"}</label>
    ${!d.intMov ? `<label class="check full" id="d-passw" ${(d.accredito || "scadenza") === "scadenza" ? "hidden" : ""}><input type="checkbox" id="d-pass" checked> Anche gli accrediti già passati, dalla data di inizio a oggi</label>` : ""}
    ${sceltaConto("d-conto", d.conto, "Soldi presi dal conto")}
    ${id && d.conto ? `<button type="button" class="btn full" data-act="depchiudi" data-id="${esc(id)}">Scaduto: rimetti ${eur(d.importo)} su ${esc(d.conto)}</button><div class="note full">Toglie la linea e riporta i soldi sul conto. ${d.intMov && d.accredito && d.accredito !== "scadenza" ? "Gli interessi li ha già registrati l'app." : "Gli interessi registrali come entrata."}</div>` : ""}
    ${formActions(!!id)}</form>`);
  $("#d-acc").onchange = () => { const no = val("d-acc") === "scadenza"; $("#d-imw").hidden = no; if ($("#d-passw")) $("#d-passw").hidden = no; };
  onForm("df", () => {
    const imp = num("d-imp"), tas = num("d-tas"); if (!imp || tas == null || !val("d-sca")) { toast("Scrivi importo, tasso e scadenza"); return false; }
    const item = Object.assign({}, d, { id: id || uid("d"), nome: val("d-nome"), inizio: val("d-ini"), scadenza: val("d-sca"), importo: imp, tasso: tas / 100, svincolabile: $("#d-svi").checked });
    const ct = $("#d-conto") ? val("d-conto") : ""; if (ct) item.conto = ct; else delete item.conto;
    item.accredito = val("d-acc"); item.intMov = item.accredito !== "scadenza" && $("#d-im").checked;
    if (item.intMov && !d.intMov && $("#d-pass") && !$("#d-pass").checked) item.accreditati = [...new Set((d.accreditati || []).concat(accreditiDeposito(item).map(x => x.data)))];
    commit({ op: "dep", item }, "Deposito salvato"); setTimeout(accreditaInteressi, 0);
  }, () => commit({ op: "deldep", id }, "Deposito eliminato"));
}
function depCfgForm() {
  const c = CF();
  openSheet(`<h2>Ritenuta e bollo</h2><form class="form" id="rf"><label>Ritenuta sugli interessi %<input id="r-rit" inputmode="decimal" value="${inNum(c.ritenuta * 100)}"></label>
    <label>Bollo annuo %<input id="r-bol" inputmode="decimal" value="${inNum(r2(c.bollo * 10000) / 100)}"></label><label class="full">Tassa sulle plusvalenze dei titoli %<input id="r-plus" inputmode="decimal" value="${inNum((c.tassaPlus || 0.26) * 100)}"></label>${formActions()}</form>`);
  onForm("rf", () => commit({ op: "config", patch: { ritenuta: (num("r-rit") || 0) / 100, bollo: (num("r-bol") || 0) / 100, tassaPlus: (num("r-plus") || 0) / 100 } }, "Salvato"));
}
function fondoPosForm() {
  const f = D().fondo;
  openSheet(`<h2>Aggiorna posizione</h2><div class="small">I due numeri dell'area riservata del fondo.</div><form class="form" id="ff">
    <label>Posizione individuale<input id="f-pos" inputmode="decimal" value="${inNum(f.posizione)}"></label><label>Dati al<input id="f-al" type="date" value="${esc(f.posizioneAl)}"></label>
    <label class="full">Contributi versati dall'inizio<input id="f-ver" inputmode="decimal" value="${inNum(f.versato)}"></label>${formActions()}</form>`);
  onForm("ff", () => { const p = num("f-pos"), v = num("f-ver"); if (p == null || v == null) { toast("Scrivi posizione e versato"); return false; } commit({ op: "fondo", patch: { posizione: p, versato: v, posizioneAl: val("f-al") } }, "Fondo aggiornato"); });
}
function fondoAnniForm() {
  const f = D().fondo, rows = (f.anni || []).concat([{ anno: "", versato: null, risultato: null, quota: null }]);
  openSheet(`<h2>Anni del fondo</h2><div class="small">Dagli estratti annuali. Lascia vuoto l'anno per togliere una riga; l'ultima riga vuota serve per aggiungere un anno.</div><form class="form" id="fa" style="grid-template-columns:1.2fr 1fr 1fr 1fr">
    <div class="small">Anno</div><div class="small">Versato</div><div class="small">Risultato</div><div class="small">Valore quota</div>
    ${rows.map((a, i) => `<input id="fa-a${i}" value="${esc(a.anno)}" aria-label="Anno"><input id="fa-v${i}" inputmode="decimal" value="${inNum(a.versato)}" aria-label="Versato"><input id="fa-r${i}" inputmode="decimal" value="${inNum(a.risultato)}" aria-label="Risultato"><input id="fa-q${i}" inputmode="decimal" value="${inNum(a.quota)}" aria-label="Valore quota">`).join("")}
    ${formActions()}</form>`);
  onForm("fa", () => { const anni = rows.map((_, i) => ({ anno: val("fa-a" + i), versato: num("fa-v" + i) || 0, risultato: num("fa-r" + i) || 0, quota: num("fa-q" + i) })).filter(a => a.anno); commit({ op: "fondo", patch: { anni } }, "Anni salvati"); });
}
function fondoInfoForm() {
  const f = D().fondo, rows = (f.rendimenti || []).concat([{ periodo: "", comparto: null, benchmark: null }]);
  openSheet(`<h2>Rendimenti e costi</h2><form class="form" id="fi" style="grid-template-columns:1.4fr 1fr 1fr">
    <label class="full">Nome del fondo<input id="fi-nome" value="${esc(f.nome)}"></label><label class="full">Comparto<input id="fi-comp" value="${esc(f.comparto)}"></label>
    <label class="full">Costi annui, TER %<input id="fi-ter" inputmode="decimal" value="${inNum(r2((f.ter || 0) * 10000) / 100)}"></label>
    <div class="small">Periodo</div><div class="small">Comparto %</div><div class="small">Benchmark %</div>
    ${rows.map((x, i) => `<input id="fi-p${i}" value="${esc(x.periodo)}" aria-label="Periodo"><input id="fi-c${i}" inputmode="decimal" value="${x.comparto != null ? inNum(r2(x.comparto * 10000) / 100) : ""}" aria-label="Comparto"><input id="fi-b${i}" inputmode="decimal" value="${x.benchmark != null ? inNum(r2(x.benchmark * 10000) / 100) : ""}" aria-label="Benchmark">`).join("")}
    ${formActions()}</form>`);
  onForm("fi", () => { const rendimenti = rows.map((_, i) => ({ periodo: val("fi-p" + i), comparto: (num("fi-c" + i) || 0) / 100, benchmark: (num("fi-b" + i) || 0) / 100 })).filter(x => x.periodo);
    commit({ op: "fondo", patch: { nome: val("fi-nome"), comparto: val("fi-comp"), ter: (num("fi-ter") || 0) / 100, rendimenti } }, "Salvato"); });
}
function liquidiForm() {
  const sal = saldiConti(), L = (CF().liquidi || []).concat([{ id: "", nome: "", valore: null }]);
  openSheet(`<h2>Saldi dei conti</h2><div class="small">Scrivi i saldi veri, come li vedi in banca. Lascia vuoto il nome per togliere un conto.</div><form class="form" id="lf">
    ${L.map((l, i) => `<label>Conto<input id="l-n${i}" value="${esc(l.nome)}" placeholder="Nuovo conto"></label><label>Saldo${l.base ? " (calcolato)" : ""}<input id="l-v${i}" inputmode="decimal" value="${inNum(l.id ? sal[l.id] : null)}"></label>`).join("")}
    <label class="full">Liquidità da investire<input id="l-inv" inputmode="decimal" value="${inNum(CF().daInvestire)}"></label>${formActions()}</form>`);
  onForm("lf", () => {
    const ora = todayISO() + "T" + nowHM(), diffs = [];
    const liquidi = L.map((l, i) => {
      const nome = val("l-n" + i), v = num("l-v" + i) || 0; if (!nome) return null;
      const x = Object.assign({}, l, { id: l.id || uid("l"), nome });
      if (l.base) { if (Math.abs(v - sal[l.id]) > 0.004) { diffs.push(nome + " " + sgn(v - sal[l.id])); ribasa(x, v, ora, inclusiAl(ora)); } }
      else x.valore = v;
      if (l.id && l.nome && nome !== l.nome) commit({ op: "rinliq", old: l.nome, name: nome });
      return x;
    }).filter(Boolean);
    commit({ op: "config", patch: { liquidi, daInvestire: num("l-inv") || 0 } }, diffs.length ? "Saldi corretti: " + diffs.join(", ") : "Saldi aggiornati");
  });
}
function daInvForm() {
  openSheet(`<h2>Liquidità da investire</h2><div class="small">I soldi nuovi che vuoi mettere nei titoli. Con zero vedi solo quanto sei lontano dagli obiettivi.</div><form class="form" id="vf">
    <label class="full">Importo<input id="v-imp" inputmode="decimal" value="${inNum(CF().daInvestire)}"></label>
    ${calc().emerg.dopo !== calc().daInv ? `<div class="note full">Dopo aver chiuso il fondo di emergenza resterebbero ${eur(calc().emerg.dopo)}.</div>` : ""}${formActions()}</form>`);
  onForm("vf", () => commit({ op: "config", patch: { daInvestire: num("v-imp") || 0 } }, "Salvato"));
}
function obiettiviForm() {
  const K = (CF().classi || []).concat([{ nome: "", obiettivo: null }]);
  openSheet(`<h2>Obiettivi per classe</h2><div class="small">La somma deve fare 100%. Lascia vuoto il nome per togliere una classe.</div><form class="form" id="of">
    ${K.map((k, i) => `<label>Classe<input id="o-n${i}" value="${esc(k.nome)}" placeholder="Nuova classe"></label><label>Obiettivo %<input id="o-v${i}" inputmode="decimal" value="${k.obiettivo != null ? inNum(r2(k.obiettivo * 10000) / 100) : ""}"></label>`).join("")}
    <label class="full">Soglia per dire "entro l'obiettivo" %<input id="o-s" inputmode="decimal" value="${inNum((CF().soglia || 0.01) * 100)}"></label>${formActions()}</form>`);
  onForm("of", () => { const classi = K.map((_, i) => ({ nome: val("o-n" + i), obiettivo: (num("o-v" + i) || 0) / 100 })).filter(k => k.nome);
    const s = sum(classi, k => k.obiettivo); if (Math.abs(s - 1) > 0.0001) toast("Attenzione: la somma fa " + pct(s, 1));
    commit({ op: "config", patch: { classi, soglia: (num("o-s") || 1) / 100 } }, "Obiettivi salvati"); });
}
function emergForm() {
  const c = CF(), avg = avgSpesa(12), e = calc().emerg;
  // first time: no account is chosen for you; the deposits that counted until now stay ticked
  const sel = new Set(e.conti.concat(e.depositi).filter(x => x.si).map(x => x.id)); if (!e.scelto) e.depositi.filter(d => c.contaVincolati || d.libero).forEach(d => sel.add(d.id));
  const voce = (x, t2) => `<button type="button" class="row" data-em="${esc(x.id)}" role="checkbox" aria-checked="${sel.has(x.id)}"><span class="spunta" aria-hidden="true"></span><div><div class="t1">${esc(x.nome)}</div>${t2 ? `<div class="t2">${t2}</div>` : ""}</div><div class="v num">${eur(x.v)}</div></button>`;
  openSheet(`<h2>Fondo di emergenza</h2><form class="form" id="ef">
    <label>Spese mensili<input id="e-sp" inputmode="decimal" value="${inNum(c.spesaMensile)}"></label><label>Mesi di copertura<input id="e-m" inputmode="numeric" value="${inNum(c.mesiCopertura)}"></label>
    ${avg > 0 ? `<button type="button" class="btn full" id="e-avg">Usa la media dei movimenti: ${eur0(avg)}</button>` : ""}
    <div class="full"><div class="fl" style="margin-top:0">Conti da contare</div>${e.conti.length ? `<div class="group scelte">${e.conti.map(x => voce(x, x.t)).join("")}</div>` : '<div class="small">Non hai ancora conti: aggiungili in Liquidità.</div>'}</div>
    ${e.depositi.length ? `<div class="full"><div class="fl" style="margin-top:0">Depositi da contare</div><div class="group scelte">${e.depositi.map(x => voce(x, x.libero ? "disponibile" : "vincolato fino al " + dmy(x.scadenza))).join("")}</div></div>` : ""}
    <div class="note full" id="e-tot" aria-live="polite"></div>${formActions()}</form>`);
  const conto = () => { const v = sum(e.conti.concat(e.depositi).filter(x => sel.has(x.id)), x => x.v), n = (num("e-sp") || 0) * (num("e-m") || 0); $("#e-tot").textContent = `Contati ${eur(v)}` + (n ? ` su ${eur(n)} necessari${v >= n ? ": il fondo è coperto" : ", ne mancano " + eur(n - v)}.` : "."); };
  $$("#ef [data-em]").forEach(b => b.onclick = () => { const i = b.dataset.em; sel.has(i) ? sel.delete(i) : sel.add(i); b.setAttribute("aria-checked", sel.has(i)); conto(); });
  $("#ef").addEventListener("input", conto); conto();
  if ($("#e-avg")) $("#e-avg").onclick = () => { $("#e-sp").value = inNum(Math.round(avg)); conto(); };
  onForm("ef", () => commit({ op: "config", patch: { spesaMensile: num("e-sp") || 0, mesiCopertura: num("e-m") || 0, fondoEm: { conti: e.conti.filter(x => sel.has(x.id)).map(x => x.id), depositi: e.depositi.filter(x => sel.has(x.id)).map(x => x.id) } } }, "Salvato"));
}
function nomiForm() {
  openSheet(`<h2>Nomi delle sezioni</h2><form class="form" id="nf"><label class="full">Depositi<input id="n-d" value="${esc(nomi("depositi"))}"></label><label class="full">Titoli<input id="n-t" value="${esc(nomi("titoli"))}"></label><label class="full">Fondo pensione<input id="n-f" value="${esc(nomi("fondo"))}"></label>${formActions()}</form>`);
  onForm("nf", () => commit({ op: "config", patch: { nomi: { depositi: val("n-d") || "Depositi", titoli: val("n-t") || "Titoli", fondo: val("n-f") || "Fondo pensione" } } }, "Salvato"));
}

// --- categories, accounts, currencies
function catForm(t, nome) {
  const c = nome ? catOf(t, nome) : { nome: "", colore: COLORS[catList(t).length % COLORS.length], sub: [] };
  const used = nome ? MV().filter(m => m.t === t && m.c === nome).length : 0;
  const subs = c.sub.concat([""]);
  openSheet(`<h2>${nome ? esc(nome) : "Nuova categoria"}</h2><div class="small">${t === "u" ? "Uscite" : "Entrate"}${nome ? `, ${used} movimenti` : ""}</div><form class="form" id="cf">
    <label class="full">Nome<input id="c-nome" value="${esc(c.nome)}" required></label>
    <div class="full"><div class="fl" style="margin-top:0">Colore</div><div class="chips">${COLORS.map(k => `<button type="button" data-col="${k}" aria-pressed="${c.colore === k}" aria-label="Colore ${k}"><span class="dot" style="background:${k};width:18px;height:18px;border-radius:6px"></span></button>`).join("")}</div></div>
    <div class="full fl">Sottocategorie (svuota un nome per toglierla: i suoi movimenti restano nella categoria)</div>
    ${subs.map((s, i) => `<input class="full" id="c-s${i}" value="${esc(s)}" placeholder="${s ? "" : "Nuova sottocategoria"}" aria-label="Sottocategoria">`).join("")}
    ${nome && catList(t).length > 1 ? `<label class="full">Sposta tutti i movimenti in un'altra categoria e togli questa<select id="c-merge"><option value="">No</option>${opt(catList(t).filter(x => x.nome !== nome).map(x => x.nome))}</select></label>` : ""}
    <div class="actions full">${nome && !used ? `<button type="button" class="btn danger" data-del="1">Elimina</button>` : `<button type="button" class="btn" data-close>Annulla</button>`}<button class="btn primary">Salva</button></div></form>`);
  let colore = c.colore;
  $$("#cf [data-col]").forEach(b => b.onclick = () => { colore = b.dataset.col; $$("#cf [data-col]").forEach(x => x.setAttribute("aria-pressed", x === b)); });
  onForm("cf", () => {
    const merge = $("#c-merge") && $("#c-merge").value; if (merge) { commit({ op: "catmerge", t, from: nome, to: merge }, "Movimenti spostati in " + merge); return; }
    const nn = val("c-nome"); if (!nn) { toast("Scrivi il nome"); return false; }
    if (nn !== nome && catOf(t, nn)) { toast("Esiste già una categoria con questo nome"); return false; }
    const subren = {}, newSubs = [];
    subs.forEach((s, i) => { const v = val("c-s" + i); if (s) { if (v !== s) subren[s] = v; } if (v && !newSubs.includes(v)) newSubs.push(v); });
    commit({ op: "cat", t, old: nome || nn, item: Object.assign({}, c, { nome: nn, colore, sub: newSubs }), subren }, "Categoria salvata");
  }, () => { commit({ op: "catdel", t, nome }, "Categoria eliminata"); });
}
function contiForm() {
  const L = D().conti.concat([""]);
  openSheet(`<h2>Conti</h2><div class="small">Come in Money Manager: carta, contanti, Satispay… Cambiando un nome si aggiornano anche i movimenti.</div><form class="form" id="kf">
    ${L.map((a, i) => `<input class="full" id="k-${i}" value="${esc(a)}" placeholder="${a ? "" : "Nuovo conto"}" aria-label="Conto">`).join("")}${formActions()}</form>`);
  onForm("kf", () => { L.forEach((a, i) => { const v = val("k-" + i); if (a && v && v !== a) commit({ op: "conto", old: a, name: v }); if (a && !v && !MV().some(m => m.a === a || m.a2 === a)) commit({ op: "delconto", name: a }); if (!a && v) commit({ op: "conto", name: v }); }); toast("Conti salvati"); });
}
function valuteForm() {
  const c = CF(), V = (c.valute || ["EUR"]).filter(v => v !== "EUR").concat([""]);
  openSheet(`<h2>Valute e cambi</h2><div class="small">Quanti euro vale 1 unità di ogni valuta. Servono per i movimenti nuovi in valuta estera; quelli importati hanno già il loro controvalore. Cambi: ${esc(c.cambiAl || "–")}.</div><form class="form" id="xf">
    ${V.map((v, i) => `<label>Valuta<input id="x-v${i}" value="${esc(v)}" placeholder="es. CHF" autocapitalize="characters" maxlength="3"></label><label>€ per 1<input id="x-r${i}" inputmode="decimal" value="${v ? inNum((c.cambi || {})[v]) : ""}"></label>`).join("")}
    ${TEST || ART ? "" : `<button type="button" class="btn full" data-act="gfx">${IC.ref} Aggiorna i cambi da Google Finance</button>`}${formActions()}</form>`);
  onForm("xf", () => { const valute = ["EUR"], cambi = {}; V.forEach((_, i) => { const v = val("x-v" + i).toUpperCase(), r = num("x-r" + i); if (v && v !== "EUR") { valute.push(v); if (r) cambi[v] = r; } });
    commit({ op: "config", patch: { valute, cambi, cambiAl: c.cambiAl } }, "Valute salvate"); });
}
async function fetchCambi() {
  toast("Chiedo i cambi a Google…");
  try { const j = await api("prezzi", { tickers: {}, valute: (CF().valute || []).filter(v => v !== "EUR") }); const n = Object.keys(j.cambi || {}).length;
    if (n) { commit({ op: "config", patch: { cambi: Object.assign({}, CF().cambi, j.cambi), cambiAl: "Google Finance, " + dmy(todayISO()) } }, n + " cambi aggiornati"); closeSheet(); } else toast("Nessun cambio trovato"); }
  catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------- Money Manager import (the .xlsx export of the app)
// one liquidity account: name, true balance and which payment methods pass through it
function contoLiqForm(id, collega, tipo) {
  const L = id ? CF().liquidi.find(x => x.id === id) : { id: "", nome: "", valore: null, metodi: [], base: "", conta: tipo === "deposito" ? "depositi" : "" }, sal = id ? saldiConti()[id] : null;
  const scelti = new Set(L.metodi || []), metodi = D().conti.filter(n => n !== L.nome), segueOra = !!L.base || !id || !!collega, conInt = L.tasso > 0 || tipo === "deposito", rit = CF().ritenuta || 0;
  let dove = doveConta(L);
  openSheet(`<h2>${id ? esc(L.nome) : tipo === "deposito" ? "Nuovo conto deposito" : "Nuovo conto"}</h2><form class="form" id="lq">
    <label class="full">Nome<input id="lq-n" value="${esc(L.nome)}" placeholder="es. Conto corrente"></label>
    <label>Saldo vero<input id="lq-v" inputmode="decimal" value="${inNum(sal)}"></label><label>Alla data<input id="lq-d" type="date" max="${todayISO()}" value="${todayISO()}"></label>
    <div class="note full" id="lq-info" aria-live="polite"></div>
    <div class="full"><div class="fl" style="margin-top:0">Dove conta</div><div class="chips">${[["liquidita", "Dentro la liquidità"], ["depositi", "Fuori dalla liquidità"], ["no", "Non contarlo"]].map(([k, t]) => `<button type="button" data-dove="${k}" aria-pressed="${dove === k}">${t}</button>`).join("")}</div>
      <div class="small" id="lq-dovet" style="margin-top:8px"></div></div>
    <label class="check full"><input type="checkbox" id="lq-segui" ${segueOra ? "checked" : ""}> Aggiorna il saldo con i movimenti</label>
    <div class="full" id="lq-box" ${segueOra ? "" : "hidden"}><div class="fl" style="margin-top:0">Modi di pagamento che passano da qui</div>
      <div class="chips"><button type="button" id="lq-suo" class="fisso" aria-pressed="true" aria-disabled="true" ${L.nome ? "" : "hidden"}><span>${esc(L.nome)}</span> ✓</button>${metodi.map(n => `<button type="button" data-lqm="${esc(n)}" aria-pressed="${scelti.has(n)}">${esc(n)}</button>`).join("")}</div>
      <div class="small" id="lq-suot" style="margin-top:8px" ${L.nome ? "" : "hidden"}><b>${esc(L.nome)}</b> è sempre collegato, perché è il conto stesso. Aggiungi gli altri solo se i soldi escono da qui.</div>
      <div class="note">Contano i movimenti con questo conto o con uno di questi modi di pagamento, fatti dopo il saldo che scrivi. Contanti, buoni pasto e simili lasciali fuori, oppure fanne un conto a sé.</div></div>
    <label class="check full" id="lq-intl"><input type="checkbox" id="lq-int" ${conInt ? "checked" : ""}> Dà interessi</label>
    <div class="form full" id="lq-intb" style="margin:0;padding:0"><label>Interesse annuo lordo %<input id="lq-t" inputmode="decimal" value="${L.tasso > 0 ? inNum(r2(L.tasso * 10000) / 100) : ""}" placeholder="es. 2"></label>
      <label>Accreditati<select id="lq-o">${opt(Object.keys(OGNI).map(k => [k, OGNI[k]]), L.ogni || "giorno")}</select></label>
      <label class="full">Scadenza (facoltativa)<input id="lq-s" type="date" value="${esc(L.scadInt || "")}"></label>
      <div class="small full" id="lq-intt"></div></div>
    ${id ? `<div class="actions full"><button type="button" class="btn" data-act="movconto" data-id="${esc(L.id)}">Vedi i movimenti</button></div>` : ""}
    ${formActions(!!id)}</form>`);
  // what will be saved. The balance written is always the new start; only if nothing changes the old start stays.
  const leggi = () => {
    const segui = $("#lq-segui").checked, v = num("lq-v"), dt = [val("lq-d") || todayISO(), todayISO()].sort()[0], oggi = dt === todayISO();
    const x = Object.assign({}, L, { id: L.id || uid("l"), nome: val("lq-n"), metodi: segui ? [...scelti] : [] });
    const stessi = (L.metodi || []).length === scelti.size && (L.metodi || []).every(n => scelti.has(n));
    const tasso = segui && $("#lq-int").checked ? (num("lq-t") || 0) / 100 : 0, ogni = $("#lq-o").value, scadInt = val("lq-s");
    const intDiversi = Math.abs(tasso - (L.tasso || 0)) > 1e-9 || (tasso > 0 && (ogni !== (L.ogni || "giorno") || scadInt !== (L.scadInt || "")));
    const cambiato = !id || !L.base || !oggi || !stessi || intDiversi || v == null || Math.abs(v - sal) > 0.004;
    if (segui && cambiato && v != null) ribasa(x, v, oggi ? dt + "T" + nowHM() : dt + "T23:59", oggi ? inclusiAl(dt + "T" + nowHM()) : []);
    if (!segui) { if (L.base) ribasa(x, v || 0, todayISO() + "T" + nowHM(), []); x.valore = v; delete x.base; delete x.inclusi; delete x.resto; }
    // a new rate holds from now on: what was earned until today stays in the balance
    if (tasso > 0) { x.tasso = tasso; x.ogni = ogni; if (scadInt) x.scadInt = scadInt; else delete x.scadInt; } else { delete x.tasso; delete x.ogni; delete x.scadInt; delete x.resto; }
    if (dove === "liquidita") delete x.conta; else x.conta = dove;
    return { x, v, segui, cambiato, oggi, dt };
  };
  const spiega = () => {
    const { x, v, segui, cambiato, oggi, dt } = leggi(), el = $("#lq-info"); if (!el) return;
    $("#lq-dovet").textContent = { liquidita: "Fa parte della liquidità e del patrimonio.", depositi: "Ha una riga sua nel patrimonio, ma non fa parte della liquidità. Va bene per un conto deposito.", no: "Vedi saldo e movimenti, ma non entra né nella liquidità né nel patrimonio. Va bene per un conto comune." }[dove];
    $("#lq-intl").hidden = !segui; $("#lq-intb").hidden = !segui || !$("#lq-int").checked;
    $("#lq-intt").textContent = (x.tasso > 0 && v > 0 ? `Circa ${eur(v * x.tasso * (1 - rit) / 12)} netti al mese. ` : "") + `Si calcolano ogni giorno sul saldo, tolta la ritenuta del ${pct(rit, 0)}, e si aggiungono da soli. Il bollo non è compreso.`;
    if (v == null) { el.textContent = "Scrivi il saldo che vedi in banca."; return; }
    if (!segui) { el.textContent = "Il saldo resta fermo a questo numero finché non lo cambi tu."; return; }
    if (!cambiato) { el.textContent = `Ultimo saldo scritto: ${eur(L.valore)}, il ${dmy(L.base.slice(0, 10))}${L.base.endsWith("T23:59") ? "" : " alle " + L.base.slice(11, 16)}. Se scrivi un numero diverso, si riparte da quello.`; return; }
    if (oggi) { el.textContent = `Si riparte da ${eur(v)} adesso: contano solo i movimenti fatti da ora in poi.`; return; }
    const st = storiaConto(x), n = st.righe.slice(0, st.righe.findIndex(r => r.segno)).filter(r => !r.int).length, oggiV = st.oggi / 100;
    el.textContent = `${eur(v)} è il saldo alla fine del ${dmy(dt)}. Con ${n === 1 ? "il movimento venuto" : `i ${n} movimenti venuti`} dopo, oggi fa ${eur(oggiV)}${x.tasso > 0 ? ", interessi compresi" : ""}.`;
  };
  $$("#lq [data-dove]").forEach(b => b.onclick = () => { dove = b.dataset.dove; $$("#lq [data-dove]").forEach(k => k.setAttribute("aria-pressed", k === b)); spiega(); });
  $("#lq-segui").onchange = e => { $("#lq-box").hidden = !e.target.checked; };
  $$("#lq [data-lqm]").forEach(b => b.onclick = () => { const n = b.dataset.lqm; scelti.has(n) ? scelti.delete(n) : scelti.add(n); b.setAttribute("aria-pressed", scelti.has(n)); spiega(); });
  // the account's own name always counts: its chip follows the name while it is being written
  $("#lq-n").addEventListener("input", () => {
    const n = val("lq-n"), c = $("#lq-suo"), t = $("#lq-suot"); c.hidden = t.hidden = !n; c.querySelector("span").textContent = n; t.querySelector("b").textContent = n;
    $$("#lq [data-lqm]").forEach(b => { b.hidden = b.dataset.lqm.toLowerCase() === n.toLowerCase(); });
  });
  $("#lq-suo").onclick = () => toast("È il conto stesso: i suoi movimenti contano sempre");
  $("#lq").addEventListener("input", spiega); $("#lq").addEventListener("change", spiega); spiega();
  onForm("lq", () => {
    const nome = val("lq-n"), { x, v, segui, cambiato } = leggi();
    if (!nome) { toast("Scrivi il nome del conto"); return false; }
    if (v == null) { toast("Scrivi il saldo"); return false; }
    if (segui && $("#lq-int").checked && !(x.tasso > 0)) { toast("Scrivi l'interesse annuo, oppure togli la spunta"); return false; }
    if ((CF().liquidi || []).some(x => x.id !== L.id && x.nome.toLowerCase() === nome.toLowerCase())) { toast("C'è già un conto con questo nome"); return false; }
    const msg = segui && cambiato && id && L.base && Math.abs(v - sal) > 0.004 ? `Saldo corretto (${sgn(v - sal)} rispetto al calcolato)` : "Conto salvato";
    if (id && nome !== L.nome) commit({ op: "rinliq", old: L.nome, name: nome });
    const liquidi = (CF().liquidi || []).filter(y => y.id !== x.id); const pos = (CF().liquidi || []).findIndex(y => y.id === x.id);
    liquidi.splice(pos < 0 ? liquidi.length : pos, 0, x);
    commit({ op: "config", patch: { liquidi } }, msg);
  }, () => commit({ op: "config", patch: { liquidi: CF().liquidi.filter(y => y.id !== L.id) } }, "Conto tolto"));
}
// one account: every movement with the balance after it, and a bar that stays on top with the balance at the point you scrolled to
const CP = { id: "", n: 300, voci: [] };
const oraDa = d => d.length > 10 && !d.endsWith("T23:59") ? ", " + d.slice(11, 16) : "";
const quando = d => { const x = toDate(d.slice(0, 10)); return x.getDate() + " " + MESI[x.getMonth()] + (d.slice(0, 4) !== todayISO().slice(0, 4) ? " " + d.slice(0, 4) : "") + oraDa(d); };
const natoIl = id => { const m = /^m([a-z0-9]{8})[a-z0-9]{2,3}$/.exec(id), t = m ? parseInt(m[1], 36) : 0; if (!(t > 1.6e12 && t < 4e12)) return ""; const d = new Date(t); return isoOf(d) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
function rigaConto(r, L, i) {
  const attr = ` data-sr="${i}"`, sal = r.saldo == null ? "" : `<div class="t2 num sdopo">saldo ${eur(r.saldo / 100)}</div>`;
  if (r.segno) {
    const d = r.diff, t = d == null ? "Punto di partenza" : d ? `I movimenti facevano ${eur(r.calcolato / 100)}: differenza ${sgn(d / 100)}` : "Torna con i movimenti";
    return `<div class="row segno${d ? " no" : ""}"${attr}><span class="ico">=</span><div><div class="t1">Saldo scritto da te</div><div class="t2">${quando(r.d)}</div><div class="t2">${t}</div></div><div class="r"><div class="amt num">${eur(r.saldo / 100)}</div></div></div>`;
  }
  if (r.int) return `<div class="row"${attr}><span class="ico" style="background:var(--up)">%</span><div><div class="t1">Interessi</div><div class="t2">${r.dal.slice(0, 10) === r.d.slice(0, 10) ? "netti" : `netti, dal ${+r.dal.slice(8, 10)} al ${+r.d.slice(8, 10)} ${MESI[+r.d.slice(5, 7) - 1]}`}</div></div><div class="r"><div class="amt num in">${sgn(r.k / 100)}</div>${sal}</div></div>`;
  if (r.m) {
    // entered after a balance was written, but dated before it: it does not change that balance. Worth knowing when numbers do not add up
    const nato = L.base ? natoIl(r.id) : "", tardi = nato && nato > L.base && !conta(L, r.id, r.d) && r.d.slice(0, 10) <= todayISO();
    return movRow(r.m, L, sal + (tardi ? `<div class="t2 tardi">già nel saldo scritto</div>` : ""), attr);
  }
  return `<button class="row" ${r.acq ? `data-acq="${esc(r.id)}"` : `data-dep="${esc(r.id)}"`}${attr}><span class="ico" style="background:var(--muted)">${r.acq ? "↗" : "▣"}</span><div><div class="t1">${esc(r.nome)}</div><div class="t2">${r.acq ? (r.acq.quote < 0 ? "Vendita di titoli" : "Acquisto di titoli") : "Nuovo deposito"}</div></div>
    <div class="r"><div class="amt num ${r.k > 0 ? "in" : ""}">${sgn(r.k / 100)}</div>${sal}</div></button>`;
}
function giorniConto(righe, L, da = 0) {
  let out = "", last = ""; const tot = {};
  righe.forEach(r => { if (!r.segno) { const d = r.d.slice(0, 10); tot[d] = (tot[d] || 0) + r.k; } });
  righe.forEach((r, i) => {
    const d = r.d.slice(0, 10);
    if (!r.segno && d !== last) { last = d; const dt = toDate(d); out += `<div class="day"><span>${GIORNI[dt.getDay()]} ${dt.getDate()} ${MESI[dt.getMonth()]}${d.slice(0, 4) !== todayISO().slice(0, 4) ? " " + d.slice(0, 4) : ""}</span><span class="num">${sgn(tot[d] / 100)}</span></div>`; }
    out += rigaConto(r, L, i + da);
  });
  return out;
}
const nomeVoce = r => r.int ? "interessi" : r.segno ? "saldo scritto da te" : r.m ? r.m.n || r.m.s || r.m.c || "Giroconto" : r.nome;
// the bar: the balance after the first movement visible under it
function barraSaldo() {
  const b = $("#saldob"); if (!b || !CP.voci.length) return;
  const el = $$("#app [data-sr]"), y = b.getBoundingClientRect().bottom + 30; let lo = 0, hi = el.length - 1;
  while (lo < hi) { const k = (lo + hi) >> 1; if (el[k].getBoundingClientRect().bottom > y) hi = k; else lo = k + 1; }
  if (barraSaldo.i === lo && barraSaldo.b === b) return; barraSaldo.i = lo; barraSaldo.b = b;
  const r = CP.voci[lo]; el.forEach((x, k) => x.classList.toggle("qui", k === lo && lo > 0));
  b.querySelector(".sb1").textContent = lo ? "Saldo dopo questo movimento" : "Saldo di oggi";
  if (r.segno && lo) b.querySelector(".sb1").textContent = "Saldo scritto da te";
  b.querySelector(".sb2").textContent = r.segno ? quando(r.d) : (lo ? "" : "ultimo: ") + nomeVoce(r) + ", " + quando(r.int ? r.d.slice(0, 10) : r.d);
  b.querySelector(".sbv").textContent = eur(r.saldo / 100); b.querySelector(".sbv").classList.toggle("down", r.saldo < 0);
}
let barraAttesa = 0;
const barraDopo = () => { if ($("#saldob") && !barraAttesa) barraAttesa = requestAnimationFrame(() => { barraAttesa = 0; barraSaldo(); }); };
window.addEventListener("scroll", barraDopo, { passive: true }); window.addEventListener("resize", barraDopo);
ROUTES.conto = id => {
  const L = (CF().liquidi || []).find(x => x.id === id); if (!L) return ROUTES.liquidita();
  if (CP.id !== id) { CP.id = id; CP.n = 300; }
  const st = storiaConto(L), righe = st.righe.slice(0, CP.n), sal = saldiConti()[id], nMov = st.righe.filter(r => !r.segno && !r.int).length, dopo = L.base ? st.righe.slice(0, st.righe.findIndex(r => r.segno)).filter(r => !r.int).length : 0, intTot = sum(st.righe.filter(r => r.int), r => r.k), resto = st.righe.length - righe.length;
  CP.voci = L.base ? righe : [];
  const ult = st.righe.find(r => r.segno);
  return { title: L.nome, back: doveConta(L) === "liquidita" ? "liquidita" : "patrimonio", tab: "patrimonio", html: `
    <section class="hero"><div class="lab"><span>Saldo di oggi</span></div><div class="big num">${bigNum(sal)}</div>
      <div class="small">${L.base ? `${eur(L.valore)} scritti il ${quando(L.base)}${dopo ? `, poi ${dopo === 1 ? "1 movimento" : dopo + " movimenti"}` : ", nessun movimento dopo"}.` : "Saldo scritto a mano."}</div>
      ${L.base && L.tasso > 0 ? `<div class="small">Interessi al ${pct(L.tasso)} lordo, ${OGNI[L.ogni || "giorno"]}${L.scadInt ? (L.scadInt <= todayISO() ? ", scaduto il " : ", fino al ") + dmy(L.scadInt) : ", sempre svincolabile"}. Già aggiunti: ${eur(intTot / 100)} netti.</div>` : ""}
      ${doveConta(L) === "no" ? '<div class="small">Non entra nella tua liquidità né nel patrimonio.</div>' : doveConta(L) === "depositi" ? '<div class="small">È fuori dalla liquidità, ma conta nel patrimonio.</div>' : ""}</section>
    ${L.base ? "" : `<div class="callout"><b>Questo conto è fermo</b><span>Non segue i movimenti: ${nMov ? `ne hai ${nMov} con questo conto, ma non cambiano il saldo` : "il saldo cambia solo quando lo scrivi tu"}.</span><button class="btn" data-act="contoliq" data-id="${esc(id)}" data-collega="1">Collegalo ai movimenti</button></div>`}
    ${ult && ult.diff ? `<div class="callout"><b>All'ultimo controllo mancava qualcosa</b><span>Il ${quando(ult.d)} hai scritto ${eur(ult.saldo / 100)}, ma i movimenti facevano ${eur(ult.calcolato / 100)}: ${ult.diff > 0 ? "manca un'entrata o un giroconto in arrivo, oppure un'uscita è sul conto sbagliato" : "manca un'uscita o un giroconto in partenza, oppure un'entrata è sul conto sbagliato"}. Scorri i movimenti prima di quel giorno e confronta il saldo con la banca.</span></div>` : ""}
    <div class="actions"><button class="btn primary" data-act="contoliq" data-id="${esc(id)}">Correggi o collega</button></div>
    ${st.futuri.length ? `<div><div class="titolino"><b>In arrivo</b><span class="small">contano dal loro giorno</span></div><div class="group">${giorniConto(st.futuri, L).replace(/ data-sr="\d+"/g, "")}</div></div>` : ""}
    <div class="contobox">${L.base ? `<div class="saldob" id="saldob"><div><div class="sb1"></div><div class="sb2"></div></div><div class="sbv num"></div></div>` : ""}
      <div class="group">${righe.length ? giorniConto(righe, L) : `<div class="empty">Nessun movimento con questo conto.</div>`}</div></div>
    ${resto > 0 ? `<button class="btn" data-act="contoaltri">Mostra altri ${Math.min(300, resto)}</button>` : ""}`,
    after: () => { const t = $(".top"); if (t) document.documentElement.style.setProperty("--toph", t.offsetHeight + "px"); barraSaldo.i = -1; barraSaldo(); } };
};

// Money Manager import: a panel shows each step (loading the Excel reader, reading the file, the result), because
// on a phone a file with thousands of rows takes a few seconds and a short message alone looks like nothing happened.
const fase = (t, sub) => `<h2>Importa da Money Manager</h2><div class="prog" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span><div><b>${esc(t)}</b>${sub ? `<div class="small">${esc(sub)}</div>` : ""}</div></div>`;
const aspetta = ms => new Promise(r => setTimeout(r, ms));
async function importMM(file) {
  openSheet(fase("Preparo il lettore Excel…", file.name));
  for (let k = 0; !window.ExcelJS && k < 60; k++) await aspetta(250);
  const errore = msg => openSheet(`<h2>Importa da Money Manager</h2><div class="callout" style="margin-top:10px"><b>Non sono riuscito a leggere il file</b><span>${esc(msg)}</span></div>
    <div class="actions" style="margin-top:12px"><button class="btn primary" data-close>Ok</button></div>`);
  if (!window.ExcelJS) return errore("Il lettore Excel non si è caricato. Controlla la connessione e riprova.");
  if (/\.xls$/i.test(file.name)) return errore("Il file è nel vecchio formato .xls. In Money Manager scegli l'esportazione in Excel .xlsx, oppure apri il file e salvalo come .xlsx.");
  try {
    openSheet(fase("Leggo il file…", `${file.name}, ${(file.size / 1024).toFixed(0)} KB. Con migliaia di righe può volerci qualche secondo.`)); await aspetta(30);
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(await file.arrayBuffer()); } catch (e) { return errore("Non è un file Excel .xlsx leggibile. Esporta di nuovo da Money Manager in formato Excel e riprova."); }
    const ws = wb.worksheets[0]; if (!ws) return errore("Il file è vuoto.");
    openSheet(fase(`Leggo ${ws.rowCount} righe…`)); await aspetta(30);
    const righe = []; ws.eachRow({ includeEmpty: false }, (row, i) => { const v = row.values; v.shift(); righe[i - 1] = v.map(c => c && typeof c === "object" && !(c instanceof Date) ? (c.result != null ? c.result : c.text != null ? c.text : c.richText ? c.richText.map(r => r.text).join("") : null) : c); });
    const L = Conti.leggiMoneyManager(righe.filter(Boolean));
    const items = L.items.map(m => Object.assign({ id: uid("m") }, m));
    // only what is not already here: same minute, type, category and euro amount
    const key = m => m.d.slice(0, 16) + "|" + m.t + "|" + m.c + "|" + m.e.toFixed(2), have = {};
    MV().forEach(m => { const k = key(m); have[k] = (have[k] || 0) + 1; });
    const nuovi = items.filter(m => { const k = key(m); if (have[k]) { have[k]--; return false; } return true; });
    const ord = nuovi.map(m => m.d).sort(), span = nuovi.length ? `dal ${dmy(ord[0])} al ${dmy(ord[ord.length - 1])}` : "";
    const sl = L.salta, perche = [sl.trasferimenti && `${sl.trasferimenti} trasferimenti tra conti (non sono spese né entrate)`, sl.data && `${sl.data} righe con una data che non riesco a leggere`, sl.tipo && `${sl.tipo} righe che non sono né spese né entrate${L.esempi.length ? " (per esempio «" + L.esempi.map(esc).join("», «") + "»)" : ""}`, sl.importo && `${sl.importo} righe senza importo in euro`].filter(Boolean);
    openSheet(`<h2>Importa da Money Manager</h2><div class="stats" style="margin-top:12px"><div class="stat"><span>Movimenti nel file</span><b class="num">${items.length}</b></div><div class="stat"><span>Nuovi da aggiungere</span><b class="num">${nuovi.length}</b></div></div>
      <div class="note" style="margin-top:10px">${nuovi.length ? `I nuovi vanno ${span}. Quelli già presenti (stesso minuto, categoria e importo) li salto.` : items.length ? "Sono già tutti nell'app." : "Nel file non ho trovato movimenti da importare."}${perche.length ? ` Ho saltato: ${perche.join("; ")}.` : ""}</div>
      ${!items.length ? `<div class="note">Se nel file ci sono movimenti, usa "Segnala un problema" o manda il file a chi gestisce l'app: così si può correggere la lettura.</div>` : ""}
      <div class="actions" style="margin-top:14px"><button class="btn" data-close>${nuovi.length ? "Annulla" : "Ok"}</button>${nuovi.length ? `<button class="btn primary" id="mm-go">Aggiungi ${nuovi.length} movimenti</button>` : ""}</div>`);
    if ($("#mm-go")) $("#mm-go").onclick = async () => {
      openSheet(fase(`Aggiungo ${nuovi.length} movimenti…`, "Poi li salvo sul tuo Google Drive.")); await aspetta(30);
      commit({ op: "import", items: nuovi }, nuovi.length + " movimenti aggiunti");
      closeSheet(); location.hash = "#home";
    };
  } catch (e) { errore(e.message); }
}

// ---------------------------------------------------------------- tables for the Google Sheet and the Excel file (same content)
function sheetTables() {
  const R = calc(), c = CF(), f = D().fondo;
  const T = [];
  T.push({ nome: "Riepilogo", titolo: "Patrimonio al " + dmy(todayISO()) + ", prezzi al " + dmy(c.datiAl), h: ["Voce", "Valore", "Peso sul totale investito", "Versato o di carico", "Guadagno €", "Guadagno %"], f: ["", "eur", "pct", "eur", "eur", "pct"], rows: [
    [nomi("depositi"), R.lineeTot, R.lineeTot / R.investito, "", "", ""], ...R.contiDep.map(x => [x.nome, x.v, x.v / R.investito, "", "", ""]), [nomi("titoli"), R.titValore, R.titValore / R.investito, R.titCarico, R.titGain, R.titGainPct], [nomi("fondo"), R.fondo.posizione, R.fondo.posizione / R.investito, R.fondo.versato, R.fondo.risultato, R.fondo.pct],
    ["Totale investito", R.investito, 1, "", "", ""], ["Liquidi su conto", R.liquidi, "", "", "", ""], ["Liquidità da investire", R.daInv, "", "", "", ""], ["Patrimonio complessivo", R.patrimonio, "", "", "", ""]] });
  T.push({ nome: "Titoli", titolo: nomi("titoli") + ", prezzi al " + dmy(c.datiAl), h: ["Titolo", "ISIN", "Classe", "Quantità", "Prezzo medio di carico", "Valore di carico", "Prezzo di mercato", "Valore di mercato", "Guadagno €", "Guadagno %", "Peso", "Valuta"],
    f: ["", "", "", "n", "eur", "eur", "eur", "eur", "eur", "pct", "pct", ""], rows: R.tit.map(t => [t.nome, t.isin || "", t.classe, t.quote, t.pmc, t.carico, t.prezzo, t.valore, t.gain, t.gainPct, t.peso, t.valuta || "EUR"]).concat([["Totale", "", "", "", "", R.titCarico, "", R.titValore, R.titGain, R.titGainPct, 1, ""]]) });
  T.push({ nome: "Acquisti", titolo: "Registro acquisti", h: ["Data", "Strumento", "Quote", "Prezzo medio", "Importo", "Nota"], f: ["data", "", "n", "eur", "eur", ""],
    rows: D().acquisti.map(a => { const t = D().titoli.find(x => x.id === a.titolo) || {}; return [a.data || a.quando || "", t.nome || "", a.quote, a.prezzo, a.quote * a.prezzo, a.nota || ""]; }) });
  T.push({ nome: "Depositi", titolo: nomi("depositi") + ` (ritenuta ${pct(c.ritenuta, 0)}, bollo ${pct(c.bollo, 1)})`, h: ["Linea", "Data inizio", "Importo", "Tasso annuo lordo", "Scadenza vincolo", "Durata (mesi)", "Svincolabile", "Interesse annuo lordo", "Interesse annuo netto stimato", "Mesi alla scadenza"],
    f: ["", "data", "eur", "pct", "data", "n", "", "eur", "eur", "n"], rows: R.dep.map(d => [d.nome, d.inizio, d.importo, d.tasso, d.scadenza, d.durata, d.svincolabile ? "Sì" : "No", d.lordo, d.netto, d.mesiAlla]).concat([["Totale", "", R.lineeTot, R.depTasso, "", "", "", R.depLordo, R.depNetto, ""]]) });
  T.push({ nome: "Fondo pensione", titolo: `${f.nome}, ${f.comparto}: posizione ${eur(f.posizione)} al ${dmy(f.posizioneAl)}, versato ${eur(f.versato)}, risultato ${sgn(R.fondo.risultato)} (${spct(R.fondo.pct)})`, h: ["Anno", "Posizione a inizio anno", "Versato nell'anno", "Risultato netto nell'anno", "Posizione a fine anno", "Valore quota a fine anno", "Rendimento del comparto"],
    f: ["", "eur", "eur", "eur", "eur", "n", "pct"], rows: R.fondo.righe.map(r => [r.anno, r.inizio, r.versato, r.risultato, r.fine, r.quota == null ? "n.d." : r.quota, r.rend == null ? "n.d." : r.rend])
      .concat([["", "", "", "", "", "", ""], ["Rendimento medio annuo " + R.fondo.medioLab, R.fondo.medio == null ? "" : R.fondo.medio, "", "", "", "", ""], ["Costi annui (TER)", f.ter || 0, "", "", "", "", ""], ["Costo annuo stimato", R.fondo.costo, "", "", "", "", ""]]),
    cell: { "-3,1": "pct", "-2,1": "pct", "-1,1": "eur" } });
  T.push({ nome: "Ribilanciamento", titolo: `Ribilanciamento: nuova liquidità ${eur(R.ribil.daInv)}, portafoglio dopo ${eur(R.ribil.T)}`, h: ["Strumento", "Classe", "Valore attuale", "Valore obiettivo", "Da aggiungere", "Valore dopo", "Peso dopo", "Nota"],
    f: ["", "", "eur", "eur", "eur", "eur", "pct", ""], rows: R.ribil.rows.map(r => [r.nome, r.classe, r.attuale, r.obiettivo, r.diff, r.dopo, r.pesoDopo, r.nota])
      .concat([["Totale", "", sum(R.ribil.rows, r => r.attuale), sum(R.ribil.rows, r => r.obiettivo), R.ribil.totDiff, sum(R.ribil.rows, r => r.dopo), 1, ""], ["", "", "", "", "", "", "", ""], ["Classe", "Obiettivo", "Peso prima", "Peso dopo", "", "", "", ""]])
      .concat(R.ribil.classi.map(k => [k.nome, k.obiettivo, k.prima, k.dopo, "", "", "", ""])), cellFrom: R.ribil.rows.length + 3 });
  const e = R.emerg;
  T.push({ nome: "Fondo emergenza", titolo: "Fondo di emergenza", h: ["Voce", "Valore"], f: ["", "eur"], rows: [["Spese mensili", c.spesaMensile], ["Mesi di copertura", c.mesiCopertura], ["Fondo necessario", e.necessario], ["Conti contati", e.liqContati], ["Conti e depositi scelti", e.scelto ? e.conti.concat(e.depositi).filter(x => x.si).map(x => x.nome).join(", ") || "nessuno" : "da scegliere"],
    ["Depositi contati", e.depContati], ["Fondo già disponibile", e.disponibile], ["Mancano per arrivare al fondo", e.mancano], ["Liquidità da investire", R.daInv], ["Da investire dopo aver chiuso il fondo", e.dopo], ["Prima scadenza dei depositi tra (mesi)", e.prima == null ? "" : e.prima]], cell: { "1,1": "n", "10,1": "n" } });
  T.push({ nome: "Storico", titolo: "Valore giorno per giorno (un punto per ogni giorno in cui cambia qualcosa)", h: ["Data", "Depositi", "Titoli (mercato)", "Titoli (carico)", "Fondo pensione", "Versato nel fondo", "Liquidità", "Patrimonio"],
    f: ["data", "eur", "eur", "eur", "eur", "eur", "eur", "eur"], rows: (D().storico || []).map(p => [p.d, p.dep, p.tit, p.car, p.fon, p.ver, p.liq, pTot(p)]) });
  return T;
}
// formats of single cells that differ from their column (percentages in the lower part of some tables)
function overrides(t) {
  const o = {};
  Object.entries(t.cell || {}).forEach(([k, f]) => { let [r, c] = k.split(",").map(Number); if (r < 0) r = t.rows.length + r; o[r + "," + c] = f; });
  if (t.cellFrom != null) for (let r = t.cellFrom; r < t.rows.length; r++) for (let c = 1; c <= 3; c++) o[r + "," + c] = "pct";
  return o;
}
function mesiRows() {
  const by = {}; MV().forEach(m => { const k = m.d.slice(0, 7); by[k] = by[k] || { e: 0, u: 0 }; by[k][m.t] += m.e; });
  return Object.keys(by).sort().reverse().map(k => [k, by[k].e, by[k].u, by[k].e - by[k].u]);
}
async function buildWorkbook() {
  const X = window.ExcelJS; const wb = new X.Workbook(); wb.creator = "Finanze";
  const FM = { eur: '#,##0.00 "€";-#,##0.00 "€";"-"', pct: "0.00%", n: "#,##0.###", data: "dd/mm/yyyy" };
  const tab = (name, title, h, rows, f, cells) => {
    const ws = wb.addWorksheet(name); ws.getCell(1, 1).value = title; ws.getCell(1, 1).font = { bold: true, size: 13 };
    const hr = ws.getRow(3); h.forEach((x, i) => { const c = hr.getCell(i + 1); c.value = x; c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF163A44" } }; c.alignment = { wrapText: true, vertical: "middle" }; });
    rows.forEach((r, ri) => { const row = ws.getRow(4 + ri); r.forEach((v, ci) => { const c = row.getCell(ci + 1); const fmt = (cells && cells(ri, ci)) || f[ci];
      if (fmt === "data" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) { c.value = toDate(v); c.numFmt = FM.data; } else { c.value = v === "" ? null : v; if (typeof v === "number" && FM[fmt]) c.numFmt = FM[fmt]; } }); });
    ws.columns.forEach((col, i) => { col.width = i === 0 ? 34 : 16; }); ws.views = [{ state: "frozen", ySplit: 3 }];
  };
  sheetTables().forEach(t => { const o = overrides(t); tab(t.nome, t.titolo, t.h, t.rows, t.f, (ri, ci) => o[ri + "," + ci]); });
  tab("Movimenti", "Entrate, uscite e giroconti", ["Data", "Ora", "Tipo", "Categoria", "Sottocategoria", "Nota", "Conto", "Verso il conto", "Importo €", "Uscito dal conto €", "Importo in valuta", "Valuta"], MV().map(m => [m.d.slice(0, 10), m.d.slice(11, 16), m.t === "e" ? "Entrata" : m.t === "g" ? "Giroconto" : "Uscita", m.t === "g" ? "" : m.c, m.s || "", m.n || "", m.a || "", m.a2 || "", m.e, m.x != null ? m.x : "", m.cur ? m.v : "", m.cur || ""]), ["data", "", "", "", "", "", "", "", "eur", "eur", "n", ""]);
  tab("Mesi", "Entrate e uscite mese per mese", ["Mese", "Entrate", "Uscite", "Saldo"], mesiRows(), ["", "eur", "eur", "eur"]);
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
async function downloadBlob(blob, name) {
  if (ART) {
    if (!SV.dl) return toast("Qui non posso scaricare file: apri la pagina da claude.ai");
    try { await SV.dl.save({ filename: name, data: blob }); toast("Scaricato " + name); } catch (e) { if (e && e.code !== "declined") toast("Download non riuscito: " + (e.message || e.code)); }
    return;
  } const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }

// ---------------------------------------------------------------- backups
const bkLabel = n => { const m = n.match(/dati-(\d{4})-(\d{2})-(\d{2})(?:_(\d{2})-(\d{2}))?/); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? " " + m[4] + ":" + m[5] + " (prima di un ripristino)" : ""}` : n; };
async function listBackups() {
  openSheet(`<h2>Backup automatici</h2><div class="small">Carico l'elenco…</div>`);
  try { const j = TEST ? { backups: [] } : await api("backups");
    openSheet(`<h2>Backup automatici</h2><div class="small">Prima della prima modifica di ogni settimana salvo una copia in "Finanze/backup". Ripristinando, quella di adesso viene salvata prima.</div>
      <div class="group" style="margin-top:12px">${j.backups.map(b => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(bkLabel(b.name))}</div><div class="t2">${Math.round(b.size / 1024)} kB</div></div><button class="btn" data-act="restore" data-name="${esc(b.name)}">Ripristina</button></div>`).join("") || '<div class="empty">Ancora nessun backup</div>'}</div>`);
  } catch (e) { openSheet(`<h2>Backup automatici</h2><div class="small">${esc(e.message)}</div>`); }
}
async function doRestore(payload, label) {
  closeSheet(); toast("Ripristino…");
  if (ART) { S.data = payload.data; S.pending = []; await flushArt(); render(); toast("Dati ripristinati dal file"); return; }
  try { const j = await api("restore", payload); S.data = j.data; S.etag = j.rev; S.pending = []; persistCache(); render(); scheduleSheet(); toast("Ripristinato " + bkLabel(label)); }
  catch (e) { toast(e.message); }
}
async function showVersions() {
  let txt = ""; try { txt = await (await fetch("Versioni.txt", { cache: "no-store" })).text(); } catch (e) { txt = "Non riesco a leggere lo storico."; }
  openSheet(`<h2>Novità e versioni</h2><pre style="white-space:pre-wrap;font:inherit;font-size:14px;line-height:1.5">${esc(txt)}</pre>`);
}

// ---------------------------------------------------------------- Spese comuni (like Splitwise)
// Groups live in their own files on the owner's Drive (Finanze/spese-comuni). The owner reaches them with the main key;
// an invited person reaches one group with that group's invite code, stored only on their device.
// Every change is an operation with a unique id, applied at once on screen, queued, and applied again by the script,
// which checks it; the script's copy then replaces the local one.
const GS = { gruppi: load(LS.gruppi) || {}, coda: load(LS.coda) || [], inviti: load(LS.inviti) || [], stato: null, vista: "spese", q: "", caricato: 0, attesa: false };
const OWED = "var(--owed)", OWE = "var(--owe)";
const persistG = () => { syncInviti(); save(LS.gruppi, GS.gruppi); save(LS.coda, GS.coda); save(LS.inviti, GS.inviti.map(x => Object.assign({}, x))); };
// Groups shared with me follow me on every device: the invite (link code, who I am, archive, trash) is also kept in
// my own data on my Drive, like everything else of mine. Only for people who use the app with their own data.
const invChiave = i => i.gid + "." + i.codice;
const invDati = i => ({ k: i.k, url: i.url, gid: i.gid, codice: i.codice, io: i.io || "", arch: i.arch == null ? null : !!i.arch, cestino: i.cestino || "", aggiunto: i.aggiunto || "" });
function syncInviti() {
  if (!S.data || S.guest) return;
  const lista = D().inviti || [], mappa = new Map(lista.map(x => [invChiave(x), x]));
  lista.forEach(x => { if (!GS.inviti.some(i => invChiave(i) === invChiave(x))) GS.inviti.push(Object.assign({}, x, { sync: true })); });
  GS.inviti = GS.inviti.filter(i => !i.sync || mappa.has(invChiave(i)));
  GS.inviti.forEach(i => {
    const x = mappa.get(invChiave(i)), d = invDati(i);
    if (!x) { commit({ op: "invito", item: d }); i.sync = true; return; }
    if (!i.sync) i.sync = true;
    if (x.io !== d.io && d.io) { commit({ op: "invito", item: Object.assign({}, x, { io: d.io }) }); return; }
    if (!d.io && x.io) i.io = x.io;
    if ((x.arch ?? null) !== d.arch || (x.cestino || "") !== d.cestino) commit({ op: "invito", item: Object.assign({}, x, { arch: d.arch, cestino: d.cestino }) });
  });
}
function togliInvitoPerSempre(k) {
  const inv = GS.inviti.find(i => i.k === k); if (!inv) return;
  GS.inviti = GS.inviti.filter(i => i !== inv); GS.coda = GS.coda.filter(x => x.src !== k);
  if (S.data && !S.guest && (D().inviti || []).some(x => invChiave(x) === invChiave(inv))) commit({ op: "delinvito", gid: inv.gid, codice: inv.codice });
  persistG();
}
const fc = (c, cur) => HIDE() ? MASK + " " + (cur === "EUR" ? "€" : cur) : Conti.fmtCents(c, cur);
const ioPid = () => (S.data && (D().persone || []).find(p => p.io) || { pid: "io" }).pid;
const persona = pid => S.data ? (D().persone || []).find(p => p.pid === pid) : null;
const aChi = (g, pid, io) => pid === io ? "te" : nomeIn(g, pid, io); // "a te", not "a Tu"
function nomeIn(g, pid, io) { if (pid === io) return "Tu"; const m = g.membri.find(x => x.pid === pid); return m ? m.nome : "?"; }
function etichetta(pid) { const p = persona(pid); if (!p) return ""; const dup = (D().persone || []).filter(x => x.nome.toLowerCase() === p.nome.toLowerCase()).length > 1; return p.nome + (p.nota && dup ? " (" + p.nota + ")" : ""); }
// Groups in the trash (cest = date) are left out unless asked; for an invited group, archive and trash only touch this device.
const CESTINO_GG = 30;
function gruppiTutti(conCestino) {
  const mine = S.data ? Object.values(GS.gruppi).map(g => ({ key: "m-" + g.id, g, mio: true, perm: "titolare", io: ioPid(), cest: g.cestino || "", arch: !!g.archiviato })) : [];
  const ospite = GS.inviti.filter(x => x.gruppo).map(x => ({ key: "o-" + x.k, g: x.gruppo, mio: false, perm: x.perm, io: x.io, inv: x, cest: x.cestino || "", arch: x.arch != null ? !!x.arch : !!x.gruppo.archiviato }));
  const all = mine.concat(ospite);
  return conCestino ? all : all.filter(G => !G.cest);
}
const gruppoDa = key => gruppiTutti(true).find(x => x.key === key);
const giorniRestano = iso => Math.max(0, CESTINO_GG - Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
const inPari = G => Object.values(Conti.saldi(G.g)).every(o => Object.values(o).every(x => !x));
const ultimaSpesa = G => G.g.voci.reduce((m, v) => v.data > m ? v.data : m, "") || String(G.g.creato || (G.inv && G.inv.aggiunto) || "").slice(0, 10);
function ordina(list) {
  const alfa = (a, b) => a.g.nome.localeCompare(b.g.nome, "it", { sensitivity: "base" });
  return list.slice().sort(S.pref.gord === "alfa" ? alfa : (a, b) => ultimaSpesa(b).localeCompare(ultimaSpesa(a)) || alfa(a, b));
}
// The person filter: "p:<pid>" for someone in my own data, "n:<name>" for someone only met in groups shared with me.
function chiOpzioni(all) {
  const m = new Map(), mie = S.data ? (D().persone || []).filter(p => !p.io) : [];
  all.forEach(G => G.g.membri.forEach(x => {
    if (x.pid === G.io) return;
    let k, label;
    if (G.mio) { k = "p:" + x.pid; label = etichetta(x.pid) || x.nome; }
    else { const p = mie.find(q => q.nome.toLowerCase().trim() === x.nome.toLowerCase().trim()); k = p ? "p:" + p.pid : "n:" + x.nome.toLowerCase().trim(); label = p ? etichetta(p.pid) || p.nome : x.nome; }
    if (!m.has(k)) m.set(k, label);
  }));
  return Array.from(m, ([k, label]) => ({ k, label })).sort((a, b) => a.label.localeCompare(b.label, "it", { sensitivity: "base" }));
}
function membroCon(G, k) { // which member of this group the filter means, or null
  if (!k) return null;
  let nome = k.slice(2);
  if (k[0] === "p") { if (G.mio) return G.g.membri.some(x => x.pid === nome) ? nome : null; const p = persona(nome); if (!p) return null; nome = p.nome.toLowerCase().trim(); }
  const x = G.g.membri.find(y => y.pid !== G.io && y.nome.toLowerCase().trim() === nome);
  return x ? x.pid : null;
}
const partiteCon = (G, pid) => miePartite(G, VCOM).filter(p => p.chi === pid);
const puoScrivere = G => G && (G.mio || G.perm === "modifica");
// ---- exchange rates for shared groups (2.5): the European Central Bank's daily rates through the free Frankfurter
// service (only currency codes leave the phone), kept on the device; the owner's own rates fill the gaps.
let CAMBIW = load(LS.cambi) || { r: {}, data: "", at: 0, ko: 0 };
const CAMBI = () => Object.assign({}, S.data ? (CF().cambi || {}) : {}, CAMBIW.r);
const cambiDel = () => CAMBIW.data ? dmy(CAMBIW.data) : (S.data && CF().cambiAl) || "oggi";
async function aggiornaCambi(curs) {
  const serve = curs.filter(c => c !== "EUR"); if (!serve.length || aggiornaCambi.va) return;
  const manca = serve.some(c => !CAMBI()[c]);
  if (!manca && Date.now() - (CAMBIW.at || 0) < 6 * 3600e3) return;
  if (Date.now() - (CAMBIW.ko || 0) < 10 * 60e3) return;
  aggiornaCambi.va = true;
  try {
    const r = await fetch("https://api.frankfurter.dev/v1/latest", { cache: "no-store" }), j = await r.json();
    if (!j || !j.rates) throw new Error("cambi");
    const n = {}; Object.keys(j.rates).forEach(c => { if (j.rates[c] > 0) n[c] = Math.round(1e6 / j.rates[c]) / 1e6; });
    CAMBIW = { r: Object.assign({}, CAMBIW.r, n), data: j.date || todayISO(), at: Date.now(), ko: 0 }; save(LS.cambi, CAMBIW); render();
  } catch (e) { CAMBIW.ko = Date.now(); save(LS.cambi, CAMBIW); }
  finally { aggiornaCambi.va = false; }
}
const valuteDi = g => [...new Set(g.voci.map(v => v.valuta))].sort((a, b) => (b === g.valuta) - (a === g.valuta) || a.localeCompare(b));
// the currency a group is shown in: what the person chose for it, otherwise the group's own currency; "" = each currency apart
function vistaValuta(G) {
  const vs = valuteDi(G.g); if (vs.length < 2) return "";
  const p = (S.pref.gv || {})[G.key];
  return p === "" ? "" : vs.includes(p) ? p : vs.includes(G.g.valuta) ? G.g.valuta : vs[0];
}
let VCOM = ""; // the currency of the overview in Comuni, while it is drawn
function mioSaldo(G, T) {
  const B = T ? Conti.saldiIn(G.g, T, CAMBI()) : null;
  if (B) return B[G.io] ? { [T]: B[G.io] } : {};
  const S0 = Conti.saldi(G.g), out = {}; Object.keys(S0).forEach(cur => { const v = S0[cur][G.io] || 0; if (v) out[cur] = v; }); return out;
}
function miePartite(G, T) { // simplified transfers that involve me
  if (T) { const TT = Conti.chiDeveIn(G.g, T, CAMBI()); if (TT) return TT.filter(t => t.da === G.io || t.a === G.io).map(t => t.da === G.io ? { chi: t.a, c: -t.c, cur: T } : { chi: t.da, c: t.c, cur: T }); }
  const T0 = Conti.chiDeve(G.g), out = [];
  Object.keys(T0).forEach(cur => T0[cur].forEach(t => { if (t.da === G.io) out.push({ chi: t.a, c: -t.c, cur }); else if (t.a === G.io) out.push({ chi: t.da, c: t.c, cur }); }));
  return out;
}
const scriptId = url => (String(url).match(/\/macros\/s\/([A-Za-z0-9_-]+)\/exec/) || [])[1];

// ---- talking to the scripts
async function post(url, body) {
  let r;
  try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow" }); }
  catch (e) { throw Object.assign(new Error("Google Drive non raggiungibile"), { net: true }); }
  if (!r.ok) throw Object.assign(new Error("Google risponde con errore " + r.status), { net: true });
  let j; try { j = await r.json(); } catch (e) { throw new Error("Risposta non valida dallo script"); }
  if (j.error) throw new Error(j.error === "chiave" ? "Chiave sbagliata" : j.error);
  return j;
}
async function caricaGruppi(forza) {
  if (TEST || ART) return;
  if (!forza && Date.now() - GS.caricato < 30000) return;
  GS.caricato = Date.now();
  const vecchi = GS.inviti.filter(i => i.cestino && !giorniRestano(i.cestino)).map(i => i.k);
  if (vecchi.length) vecchi.forEach(togliInvitoPerSempre);
  syncInviti();
  if (S.data && S.cfg.url) {
    try { const j = await api("g_lista"); const m = {}; j.gruppi.forEach(g => { m[g.id] = g; }); GS.gruppi = m; GS.stato = "ok"; GS.coda.filter(x => x.src === "m").forEach(x => { if (GS.gruppi[x.gid]) applicaOpG(GS.gruppi[x.gid], x.op); }); }
    catch (e) { GS.stato = /sconosciuta/i.test(e.message) ? "vecchio" : "rete"; }
  }
  await Promise.all(GS.inviti.map(async inv => {
    try { const j = await post(inv.url, { action: "o_leggi", gid: inv.gid, codice: inv.codice }); inv.gruppo = j.gruppo; inv.perm = j.perm; inv.revocato = false; GS.coda.filter(x => x.src === inv.k).forEach(x => applicaOpG(inv.gruppo, x.op)); }
    catch (e) { if (!e.net) inv.revocato = true; }
  }));
  persistG(); render(); svuotaCoda();
}
// the same rules the script applies, so the screen changes at once
function applicaOpG(g, op) {
  if (op.tipo === "voce") { const v = Conti.pulisciVoce(op.voce), i = g.voci.findIndex(x => x.id === v.id); if (i >= 0) g.voci[i] = v; else g.voci.push(v); }
  if (op.tipo === "elimina") g.voci = g.voci.filter(x => x.id !== op.vid);
  if (op.tipo === "gruppo") Object.keys(op.patch).forEach(k => { g[k] = op.patch[k]; });
  if (op.tipo === "membro") { const m = g.membri.find(x => x.pid === op.pid); if (m) m.nome = op.nome; else g.membri.push({ pid: op.pid, nome: op.nome }); }
  if (op.tipo === "togli") g.membri = g.membri.filter(x => x.pid !== op.pid);
}
function opG(G, op, msg) {
  op.id = uid("op");
  applicaOpG(G.g, op);
  GS.coda.push({ src: G.mio ? "m" : G.inv.k, gid: G.g.id, op });
  persistG(); render(); if (msg) toast(msg);
  svuotaCoda();
}
async function svuotaCoda() {
  if (GS.attesa || !GS.coda.length || TEST) { if (TEST) { GS.coda = []; persistG(); } return; }
  GS.attesa = true;
  try {
    while (GS.coda.length) {
      const x = GS.coda[0];
      try {
        let j;
        if (x.src === "m") { j = await api("g_op", { gid: x.gid, op: x.op }); GS.gruppi[x.gid] = j.gruppo; }
        else { const inv = GS.inviti.find(i => i.k === x.src); if (!inv) { GS.coda.shift(); continue; } j = await post(inv.url, { action: "o_op", gid: x.gid, codice: inv.codice, op: x.op }); inv.gruppo = j.gruppo; inv.perm = j.perm; }
        GS.coda.shift(); persistG();
      } catch (e) {
        if (e.net) { setTimeout(() => { GS.attesa = false; svuotaCoda(); }, 20000); return; }
        GS.coda.shift(); persistG(); toast("Modifica non salvata: " + e.message); GS.caricato = 0; GS.attesa = false; return caricaGruppi(true);
      }
    }
    render();
  } finally { GS.attesa = false; }
}

// ---- invite links: #invito=<script>.<group>.<code>, after the # so it never reaches a server log
function leggiInvito(txt) {
  const m = String(txt || "").match(/invito=([A-Za-z0-9_-]{20,120})\.([a-z0-9]{8,40})\.([a-f0-9]{40,80})/);
  if (!m) return null;
  return { url: "https://script.google.com/macros/s/" + m[1] + "/exec", gid: m[2], codice: m[3] };
}
async function aggiungiInvito(x) {
  if (!S.data && !S.guest) S.guest = true;
  let inv = GS.inviti.find(i => i.gid === x.gid && i.codice === x.codice);
  if (!inv) { inv = Object.assign({ k: uid("i").replace(/[^a-z0-9]/g, ""), io: "", aggiunto: todayISO() }, x); GS.inviti.push(inv); }
  toast("Apro il gruppo…");
  try { const j = await post(inv.url, { action: "o_leggi", gid: inv.gid, codice: inv.codice }); inv.gruppo = j.gruppo; inv.perm = j.perm; inv.revocato = false; persistG(); }
  catch (e) { GS.inviti = GS.inviti.filter(i => i !== inv); persistG(); toast(e.net ? "Non riesco a raggiungere il gruppo: controlla la connessione" : e.message); return false; }
  location.hash = "#gruppo/o-" + inv.k;
  if (!inv.io) setTimeout(() => chiSonoForm(inv), 300);
  return true;
}
function chiSonoForm(inv) {
  openSheet(`<h2>Chi sei in questo gruppo?</h2><div class="small">Così vedi in evidenza il tuo saldo. Puoi cambiarlo quando vuoi.</div>
    <div class="chips" style="margin-top:14px">${inv.gruppo.membri.map(m => `<button type="button" data-sono="${esc(m.pid)}" aria-pressed="${inv.io === m.pid}">Sono ${esc(m.nome)}</button>`).join("")}</div>`);
  $$("#sheet [data-sono]").forEach(b => b.onclick = () => { inv.io = b.dataset.sono; persistG(); closeSheet(); render(); });
}
function incollaInvitoForm() {
  openSheet(`<h2>Ho un link di invito</h2><div class="small">Incolla qui il link che ti hanno mandato. Su iPhone serve questo passaggio se il link si è aperto in Safari invece che nell'app.</div>
    <form class="form" id="pif"><label class="full">Link di invito<input id="pi-l" placeholder="https://…#invito=…" autocomplete="off" autocapitalize="off"></label>${formActions()}</form>`);
  onForm("pif", () => { const x = leggiInvito(val("pi-l")); if (!x) { toast("Questo non sembra un link di invito di Finanze"); return false; } aggiungiInvito(x); });
}

// ---- list of groups
const iniz = n => esc(String(n || "?").trim().split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase());
const icoG = (g, size) => g.img ? `<span class="gico" style="width:${size}px;height:${size}px;background-image:url('${esc(g.img)}')"></span>` : `<span class="gico" style="width:${size}px;height:${size}px;background:${esc(g.colore || "#01796F")};font-size:${Math.round(size * 0.4)}px">${iniz(g.nome)}</span>`;
function sommario(G) {
  const S0 = mioSaldo(G, VCOM), cur = Object.keys(S0);
  if (!cur.length) return `<div class="t2">in pari</div>`;
  return cur.map(c => S0[c] > 0 ? `<div class="gsal" style="color:${OWED}"><span>ti devono</span><b class="num">${fc(S0[c], c)}</b></div>` : `<div class="gsal" style="color:${OWE}"><span>devi dare</span><b class="num">${fc(-S0[c], c)}</b></div>`).join("");
}
function sceltaValuta(scope, valute, scelta) {
  return `<div class="chips gval" role="group" aria-label="Valuta dei saldi"><span class="small" style="align-self:center;margin-right:2px">Mostra in</span>${valute.map(c => `<button type="button" data-gval="${esc(c)}" data-scope="${esc(scope)}" aria-pressed="${scelta === c}">${esc(c)}</button>`).join("")}<button type="button" data-gval="" data-scope="${esc(scope)}" aria-pressed="${!scelta}">Valute separate</button></div>`;
}
function rigaGruppo(G, con) {
  if (con) {
    const P = partiteCon(G, con), som = {}; P.forEach(p => { som[p.cur] = (som[p.cur] || 0) + p.c; });
    const nm = esc(nomeIn(G.g, con, G.io));
    return `<a class="row grow" href="#gruppo/${esc(G.key)}">${icoG(G.g, 46)}<div><div class="t1">${esc(G.g.nome)}</div>
      ${P.length ? P.map(p => `<div class="t2" style="color:${p.c > 0 ? OWED : OWE}">${p.c > 0 ? `${nm} ti deve ${fc(p.c, p.cur)}` : `Devi ${fc(-p.c, p.cur)} a ${nm}`}</div>`).join("") : `<div class="t2">In pari con ${nm}</div>`}</div>
      <div class="r">${Object.keys(som).length ? Object.keys(som).map(c => som[c] > 0 ? `<div class="gsal" style="color:${OWED}"><span>ti deve</span><b class="num">${fc(som[c], c)}</b></div>` : `<div class="gsal" style="color:${OWE}"><span>devi dare</span><b class="num">${fc(-som[c], c)}</b></div>`).join("") : `<div class="t2">in pari</div>`}</div></a>`;
  }
  const P = miePartite(G, VCOM).slice(0, 3);
  return `<a class="row grow" href="#gruppo/${esc(G.key)}">${icoG(G.g, 46)}<div><div class="t1">${esc(G.g.nome)}</div>
    ${P.map(p => `<div class="t2" style="color:${p.c > 0 ? OWED : OWE}">${p.c > 0 ? `${esc(nomeIn(G.g, p.chi, G.io))} ti deve ${fc(p.c, p.cur)}` : `Devi ${fc(-p.c, p.cur)} a ${esc(aChi(G.g, p.chi, G.io))}`}</div>`).join("")}
    ${!G.mio ? `<div class="t2">${G.inv.revocato ? "invito revocato" : G.perm === "modifica" ? "invito: puoi aggiungere spese" : "invito: solo guardare"}</div>` : ""}</div>
    <div class="r">${sommario(G)}</div></a>`;
}
ROUTES.comuni = () => {
  if (S.data && !D().persone) setTimeout(() => commit({ op: "mig20" }), 0);
  caricaGruppi();
  const all = gruppiTutti(), cest = gruppiTutti(true).filter(G => G.cest).sort((a, b) => b.cest.localeCompare(a.cest));
  const opz = chiOpzioni(all), chi = opz.some(o => o.k === GS.chi) ? GS.chi : "", chiNome = chi ? opz.find(o => o.k === chi).label : "";
  const vis = chi ? all.filter(G => membroCon(G, chi)) : all;
  // currency of the overview: chosen by the person, otherwise the euro when there is more than one currency
  const valAll = [...new Set(all.flatMap(G => G.g.voci.map(v => v.valuta)))].sort((a, b) => (b === "EUR") - (a === "EUR") || a.localeCompare(b));
  if (valAll.length > 1) aggiornaCambi(valAll);
  const pc = S.pref.gvCom, voluta = valAll.length < 2 ? "" : pc === "" ? "" : valAll.includes(pc) ? pc : valAll.includes("EUR") ? "EUR" : valAll[0];
  VCOM = voluta && all.every(G => valuteDi(G.g).every(c => c === voluta || CAMBI()[c] || c === "EUR") && (voluta === "EUR" || CAMBI()[voluta])) ? voluta : "";
  const attivi = ordina(vis.filter(G => !G.arch)), arch = ordina(vis.filter(G => G.arch));
  const tot = {};
  attivi.forEach(G => { if (chi) partiteCon(G, membroCon(G, chi)).forEach(p => { tot[p.cur] = (tot[p.cur] || 0) + p.c; }); else { const s0 = mioSaldo(G, VCOM); Object.keys(s0).forEach(c => { tot[c] = (tot[c] || 0) + s0[c]; }); } });
  const ric = Object.keys(tot).filter(c => tot[c] > 0), dar = Object.keys(tot).filter(c => tot[c] < 0);
  const riga = G => rigaGruppo(G, chi ? membroCon(G, chi) : null);
  const mine = attivi.filter(G => G.mio), loro = attivi.filter(G => !G.mio), pari = chi ? [] : attivi.filter(inPari);
  const vuoto = !all.length && !cest.length;
  return { title: "Spese comuni", tab: "comuni", html: `
    ${GS.stato === "vecchio" ? `<div class="callout"><b>Lo script Google è di una versione precedente</b><span>Per le spese comuni aggiorna lo script alla versione 2.1 (guida, "Aggiornare lo script").</span></div>` : ""}
    <section class="hero"><div class="lab"><span>${chi ? "Con " + esc(chiNome) : "Nel complesso"}</span>${GS.coda.length ? `<span>${GS.coda.length} modifiche da salvare</span>` : ""}</div>
      ${!ric.length && !dar.length ? `<div class="big" style="font-size:32px">${chi ? "Siete in pari" : "Sei in pari"}</div>` : ""}
      ${ric.length ? `<div class="tot" style="color:${OWED}"><span>${chi ? "ti deve" : "devi ricevere"}</span><b class="num">${ric.map(c => fc(tot[c], c)).join(" + ")}</b></div>` : ""}
      ${dar.length ? `<div class="tot" style="color:${OWE}"><span>devi dare</span><b class="num">${dar.map(c => fc(-tot[c], c)).join(" + ")}</b></div>` : ""}
      <div class="small">${chi ? "Secondo «chi deve a chi» di ogni gruppo. " : ""}${VCOM ? `Tutto in ${esc(VCOM)}, al cambio BCE del ${esc(cambiDel())}.` : valAll.length > 1 ? (voluta ? "Per convertire le valute servono i cambi: connettiti a internet." : "Valute separate, senza conversione.") : ""}</div></section>
    ${valAll.length > 1 ? sceltaValuta("com", valAll, VCOM || (voluta ? voluta : "")) : ""}
    <div class="actions">${S.data ? `<button class="btn primary" data-act="nuovogruppo">${IC.plus} Nuovo gruppo</button><button class="btn" data-act="splitwise">Importa da Splitwise</button>` : ""}<button class="btn" data-act="incolla">Ho un link di invito</button>${all.length ? `<button class="btn" data-act="xlscomuni">${IC.dl} Excel</button>` : ""}</div>
    <input type="file" id="swfile" accept=".csv,text/csv" multiple hidden>
    ${vuoto ? `<div class="empty">Ancora nessun gruppo. ${S.data ? "Crea un gruppo per dividere le spese con altre persone, oppure importa i tuoi gruppi da Splitwise." : "Apri il link di invito che ti hanno mandato."}</div>` : ""}
    ${all.length > 1 ? `<div class="gfilt"><select id="gchi" aria-label="Filtra per persona"><option value="">Tutte le persone</option>${opz.map(o => `<option value="${esc(o.k)}" ${o.k === chi ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>
      <div class="seg" role="group" aria-label="Ordine"><button data-gord="data" aria-pressed="${S.pref.gord !== "alfa"}">Ultima spesa</button><button data-gord="alfa" aria-pressed="${S.pref.gord === "alfa"}">A-Z</button></div></div>` : ""}
    ${chi && !vis.length ? `<div class="empty">Nessun gruppo con ${esc(chiNome)}.</div>` : ""}
    ${mine.length ? `<div class="sec-h"><h2>I tuoi gruppi</h2></div><div class="group">${mine.map(riga).join("")}</div>` : ""}
    ${loro.length ? `<div class="sec-h"><h2>Condivisi con te</h2></div><div class="group">${loro.map(riga).join("")}</div>` : ""}
    ${pari.length ? `<div class="actions"><button class="btn" data-act="archiviapari">Metti in archivio i gruppi in pari (${pari.length})</button></div>` : ""}
    ${arch.length ? `<details class="arch"><summary>Gruppi archiviati (${arch.length})</summary><div class="group">${arch.map(riga).join("")}</div></details>` : ""}
    ${cest.length && !chi ? `<details class="arch" id="cestino"><summary>Cestino (${cest.length})</summary><div class="note" style="margin:0 0 8px">I gruppi eliminati restano qui ${CESTINO_GG} giorni: puoi recuperarli. Poi spariscono${S.data ? " (su Drive ne resta una copia nei backup)" : ""}.</div>
      <div class="group">${cest.map(G => { const n = giorniRestano(G.cest); return `<div class="row" style="grid-template-columns:auto minmax(0,1fr)">${icoG(G.g, 40)}<div><div class="t1">${esc(G.g.nome)}</div>
        <div class="t2">${G.mio ? "" : "Tolto da questa app. "}${n > 1 ? `Si svuota tra ${n} giorni` : n === 1 ? "Si svuota domani" : "Si svuota oggi"}</div>
        <div class="chips" style="margin-top:8px"><button type="button" data-act="recupera" data-key="${esc(G.key)}">Recupera</button><button type="button" data-act="svuota" data-key="${esc(G.key)}">Elimina per sempre</button></div></div></div>`; }).join("")}</div></details>` : ""}` };
};

// ---- one group
function rigaVoce(G, v) {
  const io = G.io, net = Conti.netto(v, io), dt = toDate(v.data);
  const payers = Object.keys(v.pag).filter(k => v.pag[k]);
  let t2;
  if (v.tipo === "pagamento") t2 = `${esc(nomeIn(G.g, payers[0], io))} ${payers[0] === io ? "hai" : "ha"} dato ${fc(v.tot, v.valuta)} a ${esc(aChi(G.g, Object.keys(v.quo)[0], io))}`;
  else if (v.imp && !payers.length) t2 = `${fc(v.tot, v.valuta)}`;
  else t2 = payers.length === 1 ? `${esc(nomeIn(G.g, payers[0], io))} ${payers[0] === io ? "hai" : "ha"} pagato ${fc(v.tot, v.valuta)}` : `${payers.length} persone hanno pagato ${fc(v.tot, v.valuta)}`;
  const right = !net ? `<div class="t2">${v.quo[io] || v.pag[io] ? "in pari" : "non coinvolto"}</div>`
    : v.tipo === "pagamento" ? `<div class="t2">${net > 0 ? "hai dato" : "hai ricevuto"}</div><div class="v num" style="color:${net > 0 ? OWED : OWE}">${fc(Math.abs(net), v.valuta)}</div>`
    : net > 0 ? `<div class="t2" style="color:${OWED}">ti devono</div><div class="v num" style="color:${OWED}">${fc(net, v.valuta)}</div>` : `<div class="t2" style="color:${OWE}">devi</div><div class="v num" style="color:${OWE}">${fc(-net, v.valuta)}</div>`;
  return `<button class="row vrow" data-voce="${esc(G.key)}|${esc(v.id)}"><span class="vdate"><span>${MESI[dt.getMonth()]}</span><b>${dt.getDate()}</b></span>
    <div><div class="t1">${v.tipo === "pagamento" ? "Pagamento" : esc(v.desc)}</div><div class="t2">${t2}${v.imp ? ", da Splitwise" : ""}</div></div><div class="r">${right}</div></button>`;
}
ROUTES.gruppo = key => {
  const G = gruppoDa(key);
  if (!G) { caricaGruppi(); return { title: "Gruppo", back: "comuni", tab: "comuni", html: `<div class="empty">Gruppo non trovato. Se è nuovo, aspetta qualche secondo.</div>` }; }
  caricaGruppi();
  const g = G.g, io = G.io, S0 = Conti.saldi(g), T = Conti.chiDeve(g), w = puoScrivere(G) && !(G.inv && G.inv.revocato) && !G.cest;
  const vs = valuteDi(g), voluta = vistaValuta(G); if (vs.length > 1) aggiornaCambi(vs);
  const B = voluta ? Conti.saldiIn(g, voluta, CAMBI()) : null, vg = B ? voluta : "", my = mioSaldo(G, vg);
  const TT = vg ? Conti.chiDeveIn(g, vg, CAMBI()) : null, piuValute = Object.keys(S0).filter(c => Object.values(S0[c]).some(v => v)).length > 1;
  const q = GS.q.trim().toLowerCase();
  const voci = g.voci.slice().sort((a, b) => b.data.localeCompare(a.data) || (b.t || "").localeCompare(a.t || "")).filter(v => !q || [v.desc, v.cat, v.note].some(x => x && x.toLowerCase().includes(q)) || Conti.fmtCents(v.tot, v.valuta).includes(q));
  let lista = "", mese = "";
  voci.forEach(v => { const m = v.data.slice(0, 7); if (m !== mese) { mese = m; lista += `<div class="day"><span style="text-transform:capitalize">${ymLabel(m)}</span></div>`; } lista += rigaVoce(G, v); });
  const curs = Object.keys(S0);
  const vista = GS.vista;
  const myLines = Object.keys(my).length ? Object.keys(my).map(c => my[c] > 0 ? `<div class="tot" style="color:${OWED}"><span>ti devono</span><b class="num">${fc(my[c], c)}</b></div>` : `<div class="tot" style="color:${OWE}"><span>devi dare</span><b class="num">${fc(-my[c], c)}</b></div>`).join("") : `<div class="big" style="font-size:28px">${io ? "Sei in pari" : "Tutti in pari"}</div>`;
  return { title: g.nome, back: "comuni", tab: "comuni", fab: w ? "spesa" : null, html: `
    <section class="hero ghero">${icoG(g, 56)}<div>${!io && !G.mio ? `<button class="btn" data-act="chisono" data-key="${esc(key)}">Scegli chi sei</button>` : myLines}
      <div class="small">${g.membri.length} persone, valuta ${esc(g.valuta)}${G.arch ? ", archiviato" : ""}${vg && piuValute ? `. Saldi in ${esc(vg)} al cambio BCE del ${esc(cambiDel())}` : ""}</div></div></section>
    ${G.cest ? `<div class="callout"><b>Questo gruppo è nel cestino</b><span>${giorniRestano(G.cest) > 0 ? `Si svuota tra ${giorniRestano(G.cest)} giorni.` : "Si svuota oggi."} Recuperalo per modificarlo${G.mio ? " e per far tornare a funzionare gli inviti" : ""}.</span><div class="chips"><button type="button" data-act="recupera" data-key="${esc(key)}">Recupera</button></div></div>` : ""}
    ${!G.mio ? `<div class="callout"><span>${G.inv.revocato ? "<b>Questo invito è stato revocato.</b> Vedi l'ultima copia salvata sul telefono." : `Sei invitato in questo gruppo: ${G.perm === "modifica" ? "puoi aggiungere e modificare le spese" : "puoi solo guardare"}.`} ${io ? `Sei ${esc(g.membri.find(m => m.pid === io)?.nome || "?")}, <a href="#gruppo/${esc(key)}" data-act="chisono" data-key="${esc(key)}">cambia</a>.` : ""}</span></div>` : ""}
    <div class="actions">${w ? `<button class="btn primary" data-act="spesa" data-key="${esc(key)}">${IC.plus} Spesa</button><button class="btn" data-act="pagamento" data-key="${esc(key)}">Registra un pagamento</button>` : ""}
      <button class="btn" data-act="xlsgruppo" data-key="${esc(key)}">${IC.dl} Excel</button>${G.mio ? `${!G.cest ? `<button class="btn" data-act="inviti" data-key="${esc(key)}">Invita</button><button class="btn" data-act="gruppoform" data-key="${esc(key)}">Gruppo</button>` : ""}` : ""}</div>
    ${vs.length > 1 && vista !== "spese" ? sceltaValuta(key, vs, vg) + (voluta && !B ? `<div class="note">Per convertire le valute servono i cambi: connettiti a internet.</div>` : "") : ""}
    <div class="seg" role="group" aria-label="Vista"><button data-gv="spese" aria-pressed="${vista === "spese"}">Spese</button><button data-gv="saldi" aria-pressed="${vista === "saldi"}">Saldi</button><button data-gv="chi" aria-pressed="${vista === "chi"}">Chi deve a chi</button></div>
    ${vista === "spese" ? `<div class="search"><input id="gq" type="search" placeholder="Cerca nelle spese del gruppo" value="${esc(GS.q)}" autocomplete="off"></div>
      <div class="group">${lista || `<div class="empty">${q ? "Nessuna spesa trovata" : "Ancora nessuna spesa. Tocca + per aggiungerne una."}</div>`}</div>` : ""}
    ${vista === "saldi" ? `<div class="group">${g.membri.map(m => `<div class="row" style="grid-template-columns:auto minmax(0,1fr) auto"><span class="gico" style="width:38px;height:38px;background:var(--raise);color:var(--ink)">${iniz(m.nome)}</span><div class="t1">${esc(m.pid === io ? m.nome + " (tu)" : m.nome)}</div>
      <div class="r">${B ? (() => { const v = B[m.pid] || 0; return !v ? `<div class="t2">in pari</div>` : `<div class="num" style="color:${v > 0 ? OWED : OWE};font-weight:800">${v > 0 ? "riceve " : "deve "}${fc(Math.abs(v), vg)}</div>`; })()
        : curs.map(c => { const v = S0[c][m.pid] || 0; return !v ? `<div class="t2">in pari${curs.length > 1 ? " in " + c : ""}</div>` : `<div class="num" style="color:${v > 0 ? OWED : OWE};font-weight:800">${v > 0 ? "riceve " : "deve "}${fc(Math.abs(v), c)}</div>`; }).join("")}</div></div>`).join("")}</div>` : ""}
    ${vista === "chi" && TT ? (TT.length ? `<div class="sec-h"><h2>In ${esc(vg)}</h2></div><div class="group">${TT.map(t => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(nomeIn(g, t.da, io))} ${t.da === io ? "dai" : "dà"} ${fc(t.c, vg)}</div><div class="t2">a ${esc(aChi(g, t.a, io))}</div></div>
      ${w ? `<button class="btn" data-act="registra" data-key="${esc(key)}" data-da="${esc(t.da)}" data-a="${esc(t.a)}" data-c="${t.c}" data-cur="${esc(vg)}" data-conv="${piuValute ? 1 : ""}">Registra</button>` : ""}</div>`).join("")}</div>
      <div class="note">È il numero minimo di passaggi di soldi per mettere tutti in pari${piuValute ? `, con le altre valute convertite in ${esc(vg)} al cambio BCE del ${esc(cambiDel())}. Registrando un pagamento, prima converto i saldi in ${esc(vg)}: così i conti tornano anche se il cambio poi si muove` : ""}.</div>
      ${w && piuValute ? `<div class="actions"><button class="btn" data-act="convertiG" data-key="${esc(key)}" data-cur="${esc(vg)}">Converti tutti i saldi in ${esc(vg)}</button></div>` : ""}` : `<div class="empty">Tutti in pari.</div>`) : ""}
    ${vista === "chi" && !TT ? (curs.some(c => T[c].length) ? curs.filter(c => T[c].length).map(c => `<div class="sec-h"><h2>In ${esc(c)}</h2></div><div class="group">${T[c].map(t => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(nomeIn(g, t.da, io))} ${t.da === io ? "dai" : "dà"} ${fc(t.c, c)}</div><div class="t2">a ${esc(aChi(g, t.a, io))}</div></div>
      ${w ? `<button class="btn" data-act="registra" data-key="${esc(key)}" data-da="${esc(t.da)}" data-a="${esc(t.a)}" data-c="${t.c}" data-cur="${esc(c)}">Registra</button>` : ""}</div>`).join("")}</div>`).join("") + `<div class="note">È il numero minimo di passaggi di soldi per mettere tutti in pari, valuta per valuta.</div>` : `<div class="empty">Tutti in pari.</div>`) : ""}
    ${!G.cest ? `<div class="actions" style="margin-top:22px"><button class="btn" data-act="archivia" data-key="${esc(key)}">${G.arch ? "Togli dall'archivio" : "Metti in archivio"}</button><button class="btn danger" data-act="cestina" data-key="${esc(key)}">${G.mio ? "Elimina il gruppo" : "Togli da questa app"}</button></div>` : ""}` };
};

// ---- converting the balances of a group into one currency: two "Cambio valuta" entries per other currency
function convertiForm(key, a, poi) {
  const G = gruppoDa(key); if (!G) return;
  const S0 = Conti.saldi(G.g), altre = Object.keys(S0).filter(c => c !== a && Object.values(S0[c]).some(v => v)), k = CAMBI();
  const r = c => c === "EUR" ? 1 : k[c], manca = altre.filter(c => !r(c)).concat(r(a) ? [] : [a]);
  if (manca.length) return toast("Mancano i cambi per " + manca.join(", ") + ": connettiti a internet e riprova");
  openSheet(`<h2>Converti i saldi in ${esc(a)}</h2>
    <div class="callout" style="margin-top:10px"><span>${poi ? "Prima di registrare il pagamento, " : ""}aggiungo al gruppo ${altre.length * 2} voci «Cambio valuta»: i saldi in ${esc(altre.join(", "))} vanno a zero e diventano saldi in ${esc(a)}, al cambio BCE del ${esc(cambiDel())}. Le spese restano come sono. Se cambi idea, elimina quelle voci.</span></div>
    <div class="group" style="margin-top:10px">${altre.map(c => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="t1">1 ${esc(c)}</div><div class="v num">${(r(c) / r(a)).toFixed(4).replace(".", ",")} ${esc(a)}</div></div>`).join("")}</div>
    <div class="actions" style="margin-top:12px"><button class="btn" data-close>Annulla</button><button class="btn primary" id="cv-ok">${poi ? "Converti e registra" : "Converti"}</button></div>`);
  $("#cv-ok").onclick = () => {
    let n = 0; const base = uid("c").replace(/[^A-Za-z0-9]/g, "");
    const V = Conti.vociCambio(G.g, a, k, () => base + "k" + (n++), todayISO());
    closeSheet(); V.forEach((voce, i) => opG(G, { tipo: "voce", voce }, i === V.length - 1 && !poi ? `Saldi convertiti in ${a}` : undefined));
    if (poi) { const G2 = gruppoDa(key), TT = Conti.chiDeveIn(G2.g, a, k) || [], t = TT.find(x => x.da === poi.da && x.a === poi.a);
      setTimeout(() => pagamentoForm(key, { da: poi.da, a: poi.a, c: t ? t.c : poi.c, cur: a }), 50); }
  };
}

// ---- archive and trash
function archivia(G, si) {
  if (G.mio) opG(G, { tipo: "gruppo", patch: { archiviato: si } });
  else { G.inv.arch = si; persistG(); render(); }
}
function cestinaForm(key) {
  const G = gruppoDa(key); if (!G) return;
  openSheet(`<h2>${G.mio ? "Eliminare" : "Togliere da questa app"} «${esc(G.g.nome)}»?</h2>
    <div class="callout" style="margin-top:10px"><span>${G.mio ? `Il gruppo va nel cestino: per ${CESTINO_GG} giorni puoi recuperarlo con tutte le spese, poi sparisce. Intanto nessuno lo può modificare e gli inviti non funzionano.` : `Il gruppo va nel cestino di questa app per ${CESTINO_GG} giorni. Per chi te l'ha condiviso non cambia niente.`}</span></div>
    <div class="actions" style="margin-top:12px"><button class="btn" data-close>Annulla</button><button class="btn danger" data-act="cestinaok" data-key="${esc(key)}">${G.mio ? "Elimina" : "Togli"}</button></div>`);
}
async function cestina(key, dentro) {
  const G = gruppoDa(key); if (!G) return;
  if (!G.mio) {
    if (dentro) G.inv.cestino = new Date().toISOString(); else { delete G.inv.cestino; GS.caricato = 0; }
    persistG(); closeSheet(); if (dentro) location.hash = "#comuni"; else caricaGruppi(true);
    return render(), toast(dentro ? `Gruppo nel cestino per ${CESTINO_GG} giorni` : "Gruppo recuperato");
  }
  if (GS.coda.some(x => x.src === "m" && x.gid === G.g.id)) return toast("Aspetta che le ultime modifiche siano salvate, poi riprova");
  try {
    const j = await api(dentro ? "g_cestina" : "g_ripristina", { gid: G.g.id });
    GS.gruppi[G.g.id] = j.gruppo; persistG(); closeSheet();
    if (dentro) location.hash = "#comuni";
    render(); toast(dentro ? `Gruppo nel cestino: puoi recuperarlo per ${CESTINO_GG} giorni` : "Gruppo recuperato");
  } catch (e) { toast(e.net ? "Serve la connessione" : /sconosciuta/i.test(e.message) ? "Per il cestino aggiorna lo script Google alla versione 2.1" : e.message); }
}
async function svuota(key, b) {
  if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tocca ancora: non si potrà recuperare"; return; }
  const G = gruppoDa(key); if (!G) return;
  if (!G.mio) { togliInvitoPerSempre(G.inv.k); render(); return toast("Gruppo tolto per sempre da questa app"); }
  try { await api("g_svuota", { gid: G.g.id }); delete GS.gruppi[G.g.id]; persistG(); render(); toast("Gruppo eliminato (su Drive resta una copia nei backup)"); }
  catch (e) { toast(e.net ? "Serve la connessione" : e.message); }
}

// ---- expense form: who paid, how it is split
let SF = null;
const METODI = [["uguale", "In parti uguali"], ["esatti", "Importi"], ["percentuali", "%"], ["quote", "Quote"]];
function spesaForm(key, vid) {
  const G = gruppoDa(key); if (!G) return;
  const g = G.g, v = vid ? g.voci.find(x => x.id === vid) : null, ord = g.membri.map(m => m.pid);
  if (v && v.tipo === "pagamento") return pagamentoForm(key, null, v);
  if (v && !puoScrivere(G)) return dettaglioVoce(G, v);
  SF = v ? { key, id: v.id, desc: v.desc, tot: v.tot, valuta: v.valuta, data: v.data, cat: v.cat || "", note: v.note || "", imp: !!v.imp,
      pag: Object.assign({}, v.pag), multi: Object.keys(v.pag).length > 1, metodo: v.div && v.div.m || "esatti", val: v.div ? Object.assign({}, v.div.val) : Object.assign({}, v.quo), mov: false }
    : { key, desc: "", tot: null, valuta: g.valuta, data: todayISO(), cat: "", note: "", pag: { [G.io || ord[0]]: 0 }, multi: false, metodo: "uguale", val: Object.fromEntries(ord.map(p => [p, 1])), mov: false };
  if (v && v.imp) { SF.metodo = "esatti"; SF.val = Object.assign({}, v.quo); }
  drawSF();
}
function readSF() {
  if (!$("#sf")) return;
  SF.desc = val("sf-d"); SF.tot = Conti.parseCents(val("sf-t")); SF.valuta = val("sf-v") || SF.valuta; SF.data = val("sf-data") || SF.data; SF.cat = val("sf-cat"); SF.note = val("sf-n");
  if (SF.multi) $$("[data-sfp]").forEach(i => { SF.pag[i.dataset.sfp] = Conti.parseCents(i.value) || 0; });
  $$("[data-sfu]").forEach(i => { SF.val[i.dataset.sfu] = i.checked ? 1 : 0; });
  $$("[data-sfv]").forEach(i => { const p = i.dataset.sfv; SF.val[p] = SF.metodo === "esatti" ? (Conti.parseCents(i.value) || 0) : SF.metodo === "percentuali" ? Math.round((parseNum(i.value) || 0) * 100) : SF.metodo === "quote" ? Math.max(0, Math.round(parseNum(i.value) || 0)) : SF.val[p]; });
  if ($("#sf-mov")) SF.mov = $("#sf-mov").checked;
  if ($("#sfm-c")) { SF.mcat = val("sfm-c"); SF.msub = val("sfm-s"); SF.mconto = val("sfm-a"); }
}
// the labels of the movement that goes into my own Movimenti, shared by expenses and payments of a group
const contiMov = () => nomiConti();
const oraDi = data => data + "T" + (data === todayISO() ? nowHM() : "12:00"); // a movement made from a group: today means now
function campiMov(pre, cat, sub, conto, conCategoria, t = "u") {
  const C = catOf(t, cat), nomi = catList(t).map(c => c.nome);
  return `${conCategoria ? `<label>Categoria<select id="${pre}-c">${opt(nomi.includes(cat) || !cat ? nomi : nomi.concat([cat]), cat)}</select></label>
    <label>Sottocategoria<select id="${pre}-s"><option value="">Nessuna</option>${opt(C ? C.sub : [], sub)}</select></label>` : ""}
    <label class="full">Conto<select id="${pre}-a"><option value="">Nessuno</option>${opt(contiMov(), conto)}</select></label>`;
}
function calcolaSF() { // returns {pag, quo, err}
  const G = gruppoDa(SF.key), ord = G.g.membri.map(m => m.pid), tot = SF.tot;
  if (!tot || tot <= 0) return { err: "Scrivi l'importo" };
  let pag = {};
  if (SF.multi) { pag = Object.assign({}, SF.pag); const s = Object.values(pag).reduce((t, x) => t + x, 0); if (s !== tot) return { err: `Chi ha pagato fa ${fc(s, SF.valuta)} su ${fc(tot, SF.valuta)}` }; }
  else { const p = Object.keys(SF.pag)[0]; pag = { [p]: tot }; }
  try { const quo = Conti.dividi(tot, SF.metodo, SF.val, ord); return { pag, quo }; } catch (e) { return { err: e.message, pag }; }
}
function drawSF(focus) {
  const G = gruppoDa(SF.key), g = G.g, ord = g.membri.map(m => m.pid), io = G.io, R0 = calcolaSF();
  const valute = [...new Set([g.valuta, "EUR"].concat(S.data ? CF().valute || [] : []).concat(["GBP", "USD", "CHF"]))];
  const cats = S.data ? catList("u").map(c => c.nome) : ["Cibo", "Casa", "Trasporti", "Viaggi", "Svago", "Bollette", "Altro"];
  const one = Object.keys(SF.pag)[0], m = SF.metodo;
  const input = p => m === "uguale" ? "" : `<input data-sfv="${esc(p)}" inputmode="decimal" value="${m === "esatti" ? (SF.val[p] ? inNum(SF.val[p] / 100) : "") : m === "percentuali" ? (SF.val[p] ? inNum(SF.val[p] / 100) : "") : (SF.val[p] != null ? SF.val[p] : "")}" aria-label="${m} di ${esc(nomeIn(g, p, io))}" style="width:90px">`;
  openSheet(`<h2>${SF.id ? "Modifica spesa" : "Nuova spesa"}</h2><div class="small">${esc(g.nome)}${SF.imp ? ", importata da Splitwise: la divisione è per importi" : ""}</div>
    <form id="sf" autocomplete="off">
    <div class="form"><label class="full">Descrizione<input id="sf-d" value="${esc(SF.desc)}" placeholder="es. Spesa al supermercato"></label></div>
    <div class="amountbox u" style="margin-top:10px"><input id="sf-t" inputmode="decimal" placeholder="0,00" value="${SF.tot ? inNum(SF.tot / 100) : ""}" aria-label="Importo"><select id="sf-v" aria-label="Valuta">${opt(valute, SF.valuta)}</select></div>
    <div class="fl">Pagato da</div>
    <div class="chips">${ord.map(p => `<button type="button" data-sfpay="${esc(p)}" aria-pressed="${!SF.multi && one === p}">${esc(nomeIn(g, p, io))}</button>`).join("")}<button type="button" data-sfpay="*" aria-pressed="${SF.multi}">Più persone</button></div>
    ${SF.multi ? `<div class="splitrows">${ord.map(p => `<label class="srow"><span>${esc(nomeIn(g, p, io))}</span><input data-sfp="${esc(p)}" inputmode="decimal" value="${SF.pag[p] ? inNum(SF.pag[p] / 100) : ""}" placeholder="0,00" style="width:90px"></label>`).join("")}</div>` : ""}
    <div class="fl">Diviso</div>
    <div class="seg">${METODI.map(([k, l]) => `<button type="button" data-sfm="${k}" aria-pressed="${m === k}">${l}</button>`).join("")}</div>
    <div class="splitrows">${ord.map(p => `<div class="srow">${m === "uguale" ? `<label class="check"><input type="checkbox" data-sfu="${esc(p)}" ${SF.val[p] ? "checked" : ""}> ${esc(nomeIn(g, p, io))}</label>` : `<span>${esc(nomeIn(g, p, io))}</span><span class="inp">${input(p)}${m === "percentuali" ? " %" : ""}</span>`}<b class="num" data-sfq="${esc(p)}">${R0.quo ? fc(R0.quo[p] || 0, SF.valuta) : ""}</b></div>`).join("")}</div>
    <div class="conv" id="sf-st" style="color:${R0.err ? "var(--down)" : "var(--up)"}">${R0.err ? esc(R0.err) : "Il totale torna al centesimo"}</div>
    <div class="form"><label>Data<input id="sf-data" type="date" value="${esc(SF.data)}"></label><label>Categoria<select id="sf-cat"><option value="">Nessuna</option>${opt(cats, SF.cat)}</select></label>
      <label class="full">Note<input id="sf-n" value="${esc(SF.note)}" placeholder="Facoltative"></label>
      ${SF.id && G.g.voci.some(x => x.id === SF.id) ? `<div class="full">${bottoneMov(G, G.g.voci.find(x => x.id === SF.id))}</div>` : ""}
      ${haMovimenti() && !SF.id ? `<label class="check full"><input type="checkbox" id="sf-mov" ${SF.mov ? "checked" : ""}> Aggiungi ai miei Movimenti</label>
        ${SF.mov ? `${campiMov("sfm", SF.mcat, SF.msub, SF.mconto, true)}<div class="note full" id="sfm-info"></div>` : ""}` : ""}
      <div class="actions full">${SF.id ? `<button type="button" class="btn danger" data-sfdel>Elimina</button>` : `<button type="button" class="btn" data-close>Annulla</button>`}<button class="btn primary">Salva</button></div></div></form>`);
  $("#sf").onsubmit = ev => { ev.preventDefault(); salvaSF(); };
  const upd = () => { readSF(); const r = calcolaSF(); $$("[data-sfq]").forEach(b => { b.textContent = r.quo ? fc(r.quo[b.dataset.sfq] || 0, SF.valuta) : ""; }); const st = $("#sf-st"); st.textContent = r.err || "Il totale torna al centesimo"; st.style.color = r.err ? "var(--down)" : "var(--up)"; infoMovSF(r); };
  if ($("#sf-mov")) $("#sf-mov").onchange = () => { readSF(); if (SF.mov && SF.mcat == null) { SF.mcat = catOf("u", SF.cat) ? SF.cat : (catOf("u", S.pref.gcat) ? S.pref.gcat : catOf("u", "Altro") ? "Altro" : (catList("u")[0] || {}).nome); SF.msub = ""; SF.mconto = S.pref.conto || ""; } drawSF(); };
  if ($("#sfm-c")) $("#sfm-c").onchange = () => { readSF(); SF.msub = ""; drawSF(); };
  infoMovSF(calcolaSF());
  $$("#sf input").forEach(i => { i.oninput = upd; });
  $("#sf-v").onchange = () => { readSF(); drawSF(); };
  const f = focus && $("#" + focus); if (f) f.focus(); else if (!SF.id) setTimeout(() => { const d = $("#sf-d"); if (d) d.focus(); }, 280);
}
function salvaSF() {
  readSF();
  const G = gruppoDa(SF.key), r = calcolaSF();
  if (!SF.desc) return toast("Scrivi una descrizione");
  if (r.err) return toast(r.err);
  const v = { id: SF.id || uid("v"), tipo: "spesa", desc: SF.desc, data: SF.data, valuta: SF.valuta, tot: SF.tot, pag: r.pag, quo: r.quo, div: { m: SF.metodo, val: SF.val } };
  if (SF.cat) v.cat = SF.cat; if (SF.note) v.note = SF.note;
  if (SF.imp) v.imp = false; // edited by hand: from now on it is a normal expense
  const err = Conti.validaVoce(v, G.g.membri.map(m => m.pid)); if (err) return toast(err);
  closeSheet();
  opG(G, { tipo: "voce", voce: v }, SF.id ? "Spesa modificata" : "Spesa aggiunta");
  const pagato = r.pag[G.io] || 0;
  // In my Movimenti goes what left my pocket: the whole amount I paid. What comes back later is an income.
  if (SF.mov && S.data && pagato > 0) {
    const k = fx(SF.valuta), cat = catOf("u", SF.mcat) ? SF.mcat : (catOf("u", "Altro") ? "Altro" : catList("u")[0].nome);
    const item = { id: uid("m"), d: oraDi(SF.data), t: "u", c: cat, n: SF.desc + " (" + G.g.nome + ")", e: r2(pagato / 100 * k) };
    if (SF.msub) item.s = SF.msub;
    if (SF.valuta !== "EUR") { item.cur = SF.valuta; item.v = pagato / 100; }
    if (SF.mconto) item.a = SF.mconto;
    item.rif = G.g.id + ":" + v.id;
    S.pref.gcat = cat; if (SF.mconto) S.pref.conto = SF.mconto; save(LS.pref, S.pref);
    commit({ op: "mov", item }, "Spesa aggiunta, anche nei tuoi Movimenti");
  }
}
function infoMovSF(r) {
  const el = $("#sfm-info"); if (!el) return;
  const G = gruppoDa(SF.key), mia = (r.quo || {})[G.io] || 0, pagato = (r.pag || {})[G.io] || 0;
  el.textContent = !r.quo ? "" : pagato > 0
    ? `Nei Movimenti va un'uscita di ${fc(pagato, SF.valuta)}, tutto quello che hai pagato tu.${pagato > mia ? ` Quando ti restituiscono la differenza, registra il pagamento con la spunta: diventa un'entrata.` : ""}`
    : `Non hai pagato tu: adesso nei Movimenti non va niente. Quando restituirai la tua parte (${fc(mia, SF.valuta)}), registra il pagamento con la spunta: diventa un'uscita.`;
}
// Adding a group entry to my own Movimenti works in every group, mine or shared with me, as long as I use the app
// with my own data: the movement goes to my Drive, the group does not change. "rif" remembers which entry it came
// from, so the same entry is not added twice.
const haMovimenti = () => !!S.data && !S.guest;
const rifVoce = (G, v) => G.g.id + ":" + v.id;
const movDiVoce = (G, v) => haMovimenti() ? MV().find(m => m.rif === rifVoce(G, v)) : null;
function bottoneMov(G, v) {
  if (!haMovimenti() || !G.io) return "";
  const m = movDiVoce(G, v);
  if (m) return `<div class="note">Nei tuoi Movimenti: ${m.t === "e" ? "entrata" : "uscita"} di ${eur(m.e)} del ${dmy(m.d.slice(0, 10))}.</div>`;
  const mia = v.tipo === "pagamento" ? (v.pag[G.io] || v.quo[G.io] || 0) : (v.pag[G.io] || 0);
  return mia ? `<button type="button" class="btn full" data-act="voceamov" data-key="${esc(G.key)}" data-vid="${esc(v.id)}">Aggiungi ai miei Movimenti</button>` : "";
}
function voceAMovForm(key, vid) {
  const G = gruppoDa(key); if (!G) return; const v = G.g.voci.find(x => x.id === vid); if (!v) return;
  const t = v.tipo === "pagamento" ? (v.pag[G.io] ? "u" : "e") : "u", c = v.tipo === "pagamento" ? (v.pag[G.io] || v.quo[G.io]) : v.pag[G.io];
  const cat = t === "e" ? (S.pref.rcat || "Rimborsi") : catOf("u", v.cat) ? v.cat : (S.pref.gcat || (catOf("u", "Altro") ? "Altro" : (catList("u")[0] || {}).nome));
  openSheet(`<h2>Aggiungi ai miei Movimenti</h2><div class="small">${esc(v.tipo === "pagamento" ? "Pagamento" : v.desc)} (${esc(G.g.nome)}), ${dmy(v.data)}</div>
    <div class="note" style="margin-top:8px">${t === "e" ? `Un'entrata di ${fc(c, v.valuta)}: sono soldi che ti hanno restituito.` : v.tipo === "pagamento" ? `Un'uscita di ${fc(c, v.valuta)}: sono soldi che hai dato.` : `Un'uscita di ${fc(c, v.valuta)}, tutto quello che hai pagato tu. Quando ti restituiscono la differenza, aggiungi anche quel pagamento.`} Il gruppo non cambia.</div>
    <form class="form" id="vmf">${campiMov("vmm", cat, "", S.pref.conto || "", true, t)}${formActions()}</form>`);
  $("#vmm-c").onchange = () => { const C = catOf(t, val("vmm-c")); $("#vmm-s").innerHTML = `<option value="">Nessuna</option>${opt(C ? C.sub : [], "")}`; };
  onForm("vmf", () => {
    const k = fx(v.valuta), item = { id: uid("m"), d: oraDi(v.data), t, c: val("vmm-c") || (t === "e" ? "Rimborsi" : "Altro"), e: r2(c / 100 * k), rif: rifVoce(G, v),
      n: v.tipo === "pagamento" ? "Rimborso " + (t === "u" ? "a " + nomeIn(G.g, Object.keys(v.quo)[0], G.io) : "da " + nomeIn(G.g, Object.keys(v.pag)[0], G.io)) + " (" + G.g.nome + ")" : v.desc + " (" + G.g.nome + ")" };
    if (val("vmm-s")) item.s = val("vmm-s"); if (val("vmm-a")) item.a = val("vmm-a");
    if (v.valuta !== "EUR") { item.cur = v.valuta; item.v = c / 100; }
    if (item.a) S.pref.conto = item.a; if (t === "e") S.pref.rcat = item.c; else S.pref.gcat = item.c; save(LS.pref, S.pref);
    commit({ op: "mov", item }, "Aggiunto ai tuoi Movimenti");
  });
}
function dettaglioVoce(G, v) {
  const g = G.g;
  openSheet(`<h2>${esc(v.tipo === "pagamento" ? "Pagamento" : v.desc)}</h2><div class="small">${dmy(v.data)}${v.cat ? ", " + esc(v.cat) : ""}${v.imp ? ", importata da Splitwise" : ""}</div>
    <div class="big num" style="font-size:30px;margin:8px 0">${fc(v.tot, v.valuta)}</div>
    <div class="group">${g.membri.filter(m => v.pag[m.pid] || v.quo[m.pid]).map(m => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="t1">${esc(nomeIn(g, m.pid, G.io))}</div><div class="t2">${v.pag[m.pid] ? "ha pagato " + fc(v.pag[m.pid], v.valuta) : ""}${v.pag[m.pid] && v.quo[m.pid] ? ", " : ""}${v.quo[m.pid] ? "quota " + fc(v.quo[m.pid], v.valuta) : ""}</div></div>
      <div class="num" style="font-weight:800;color:${Conti.netto(v, m.pid) >= 0 ? OWED : OWE}">${fc(Conti.netto(v, m.pid), v.valuta)}</div></div>`).join("")}</div>
    ${v.note ? `<div class="note" style="margin-top:10px">${esc(v.note)}</div>` : ""}<div style="margin-top:12px">${bottoneMov(G, v)}</div><div class="actions" style="margin-top:12px"><button class="btn" data-close>Chiudi</button></div>`);
}
function pagamentoForm(key, preset, v) {
  const G = gruppoDa(key); if (!G) return;
  const g = G.g; if (v && !puoScrivere(G)) return dettaglioVoce(G, v);
  const p = v ? { da: Object.keys(v.pag)[0], a: Object.keys(v.quo)[0], c: v.tot, cur: v.valuta, data: v.data, note: v.note || "" } : Object.assign({ da: g.membri.find(m => m.pid !== G.io)?.pid || g.membri[0].pid, a: G.io || g.membri[0].pid, c: null, cur: g.valuta, data: todayISO(), note: "" }, preset || {});
  const valute = [...new Set([g.valuta, p.cur, "EUR", "GBP", "USD", "CHF"])], mem = g.membri.map(m => [m.pid, nomeIn(g, m.pid, G.io)]);
  openSheet(`<h2>${v ? "Modifica pagamento" : "Registra un pagamento"}</h2><div class="small">Un rimborso tra due persone del gruppo, per esempio "Anna mi ha dato 50 €".</div><form class="form" id="pgf">
    <label>Chi ha dato i soldi<select id="pg-da">${opt(mem, p.da)}</select></label><label>A chi<select id="pg-a">${opt(mem, p.a)}</select></label>
    <label>Importo<input id="pg-c" inputmode="decimal" value="${p.c ? inNum(p.c / 100) : ""}"></label><label>Valuta<select id="pg-v">${opt(valute, p.cur)}</select></label>
    <label>Data<input id="pg-d" type="date" value="${esc(p.data)}"></label><label>Note<input id="pg-n" value="${esc(p.note)}"></label>
    ${haMovimenti() && !v ? `<label class="check full"><input type="checkbox" id="pg-mov"> Registra anche nei miei Movimenti</label><div class="full" id="pg-box" hidden></div>` : ""}
    ${v ? `<div class="full">${bottoneMov(G, v)}</div>` : ""}
    ${formActions(!!v)}</form>`);
  // what goes into my Movimenti depends on the direction: money I give is an expense, money I get back is an income
  const boxPag = () => {
    const box = $("#pg-box"); if (!box) return;
    box.hidden = !$("#pg-mov").checked; if (box.hidden) return;
    const da = val("pg-da"), a = val("pg-a"), t = da === G.io ? "u" : a === G.io ? "e" : "";
    if (!t) { box.innerHTML = `<div class="note">Il pagamento non è tuo: nei Movimenti non va niente.</div>`; return; }
    const prima = box.dataset.t === t ? { c: val("pgm-c"), s: val("pgm-s"), a: val("pgm-a") } : null;
    const cat = prima ? prima.c : t === "e" ? (S.pref.rcat || "Rimborsi") : (S.pref.gcat || (catOf("u", "Altro") ? "Altro" : (catList("u")[0] || {}).nome));
    box.dataset.t = t;
    box.innerHTML = `<div class="form">${campiMov("pgm", cat, prima ? prima.s : "", prima ? prima.a : S.pref.conto || "", true, t)}</div>
      <div class="note">${t === "e" ? "Diventa un'entrata sul conto: sono soldi che tornano." : "Diventa un'uscita dal conto: sono soldi che dai."}</div>`;
    $("#pgm-c").onchange = () => { const C = catOf(t, val("pgm-c")); $("#pgm-s").innerHTML = `<option value="">Nessuna</option>${opt(C ? C.sub : [], "")}`; };
  };
  ["pg-mov", "pg-da", "pg-a"].forEach(id => { if ($("#" + id)) $("#" + id).addEventListener("change", boxPag); });
  onForm("pgf", () => {
    const da = val("pg-da"), a = val("pg-a"), c = Conti.parseCents(val("pg-c"));
    if (da === a) { toast("Chi dà e chi riceve devono essere diversi"); return false; }
    if (!c || c <= 0) { toast("Scrivi l'importo"); return false; }
    const voce = { id: v ? v.id : uid("v"), tipo: "pagamento", desc: "Pagamento", data: val("pg-d") || todayISO(), valuta: val("pg-v"), tot: c, pag: { [da]: c }, quo: { [a]: c } };
    if (val("pg-n")) voce.note = val("pg-n");
    const err = Conti.validaVoce(voce, g.membri.map(m => m.pid)); if (err) { toast(err); return false; }
    opG(G, { tipo: "voce", voce }, v ? "Pagamento modificato" : "Pagamento registrato");
    if ($("#pg-mov") && $("#pg-mov").checked && (da === G.io || a === G.io)) {
      const t = da === G.io ? "u" : "e", conto = val("pgm-a"), cat = val("pgm-c") || (t === "e" ? "Rimborsi" : "Altro"), k = fx(voce.valuta);
      const item = { id: uid("m"), d: oraDi(voce.data), t, c: cat, e: r2(c / 100 * k), n: "Rimborso " + (da === G.io ? "a " + nomeIn(g, a, G.io) : "da " + nomeIn(g, da, G.io)) + " (" + g.nome + ")" };
      if (val("pgm-s")) item.s = val("pgm-s"); if (conto) item.a = conto;
      if (voce.valuta !== "EUR") { item.cur = voce.valuta; item.v = c / 100; }
      if (conto) S.pref.conto = conto; if (t === "e") S.pref.rcat = cat; else S.pref.gcat = cat; save(LS.pref, S.pref);
      item.rif = g.id + ":" + voce.id;
      commit({ op: "mov", item }, "Pagamento registrato, anche nei tuoi Movimenti");
    }
  }, v ? () => opG(G, { tipo: "elimina", vid: v.id }, "Pagamento eliminato") : null);
}

// ---- group settings, members, invites (owner only)
function gruppoForm(key) {
  const G = key ? gruppoDa(key) : null, g = G ? G.g : { nome: "", valuta: "EUR", colore: COLORS[Object.keys(GS.gruppi).length % COLORS.length], img: "", membri: [{ pid: ioPid(), nome: (persona(ioPid()) || {}).nome || "Io" }], archiviato: false };
  if (!D().persone) commit({ op: "mig20" });
  const io = persona(ioPid());
  if (!io || io.nome === "Io") return nomeIoForm(() => gruppoForm(key));
  let colore = g.colore, img = g.img;
  const nuovi = G ? [] : g.membri.slice();
  const draw = () => {
    const membri = G ? g.membri : nuovi;
    openSheet(`<h2>${G ? "Impostazioni del gruppo" : "Nuovo gruppo"}</h2><form class="form" id="gf">
      <label class="full">Nome<input id="g-n" value="${esc(g.nome)}" placeholder="es. Casa, Vacanza in Grecia"></label>
      <label>Valuta principale<select id="g-v">${opt([...new Set([g.valuta, "EUR", "GBP", "USD", "CHF"].concat(CF().valute || []))], g.valuta)}</select></label>
      <label>Immagine<input id="g-img" type="file" accept="image/*"></label>
      <div class="full"><div class="fl" style="margin-top:0">Colore</div><div class="chips">${COLORS.map(k => `<button type="button" data-gcol="${k}" aria-pressed="${colore === k}" aria-label="Colore ${k}"><span class="dot" style="background:${k};width:18px;height:18px;border-radius:6px"></span></button>`).join("")}${img ? `<button type="button" data-gimgx>Togli l'immagine</button>` : ""}</div></div>
      <div class="full fl">Persone</div>
      <div class="full group">${membri.map(m => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div class="t1">${esc(m.pid === ioPid() ? m.nome + " (tu)" : (etichetta(m.pid) || m.nome))}</div>${m.pid !== ioPid() ? `<button type="button" class="btn" data-gtogli="${esc(m.pid)}">Togli</button>` : "<span></span>"}</div>`).join("")}</div>
      <div class="full search"><input id="g-p" list="g-pl" placeholder="Aggiungi una persona"><datalist id="g-pl">${(D().persone || []).filter(p => !p.io && !membri.some(m => m.pid === p.pid)).map(p => `<option value="${esc(etichetta(p.pid))}">`).join("")}</datalist><button type="button" class="btn" data-gadd>Aggiungi</button></div>
      <div class="full" id="g-dup"></div>
      ${G ? `<label class="check full"><input type="checkbox" id="g-arch" ${g.archiviato ? "checked" : ""}> Archiviato: nascosto dall'elenco ma consultabile</label>` : ""}
      <div class="actions full">${G ? `<button type="button" class="btn danger" data-gdel>Elimina il gruppo</button>` : `<button type="button" class="btn" data-close>Annulla</button>`}<button class="btn primary">${G ? "Salva" : "Crea il gruppo"}</button></div></form>`);
    $$("#gf [data-gcol]").forEach(b => b.onclick = () => { colore = b.dataset.gcol; $$("#gf [data-gcol]").forEach(x => x.setAttribute("aria-pressed", x === b)); });
    if ($("#gf [data-gimgx]")) $("#gf [data-gimgx]").onclick = () => { img = ""; keep(); draw(); };
    $("#g-img").onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { img = await rimpicciolisci(f); keep(); draw(); toast("Immagine pronta"); } catch (e) { toast("Non riesco a leggere l'immagine"); } };
    $$("#gf [data-gtogli]").forEach(b => b.onclick = () => {
      const pid = b.dataset.gtogli;
      if (G) { if (g.voci.some(v => v.pag[pid] || v.quo[pid])) return toast("Ha già delle spese nel gruppo: non si può togliere"); opG(G, { tipo: "togli", pid }); keep(); draw(); }
      else { nuovi.splice(nuovi.findIndex(m => m.pid === pid), 1); keep(); draw(); }
    });
    const aggiungi = (pid, nome) => { if (membri.some(m => m.nome.toLowerCase() === nome.toLowerCase())) return toast("Nel gruppo c'è già qualcuno con questo nome"); if (G) opG(G, { tipo: "membro", pid, nome }); else nuovi.push({ pid, nome }); keep(); draw(); };
    $("#gf [data-gadd]").onclick = () => {
      const t = val("g-p"); if (!t) return;
      const esiste = (D().persone || []).find(p => !p.io && etichetta(p.pid).toLowerCase() === t.toLowerCase());
      if (esiste) return aggiungi(esiste.pid, esiste.nome);
      const omonimi = (D().persone || []).filter(p => !p.io && p.nome.toLowerCase() === t.toLowerCase());
      if (omonimi.length) {
        $("#g-dup").innerHTML = `<div class="callout"><b>Hai già ${omonimi.length > 1 ? "delle persone" : "una persona"} con questo nome</b><span>È la stessa persona?</span><div class="chips">${omonimi.map(p => `<button type="button" data-gsame="${esc(p.pid)}">Sì, ${esc(etichetta(p.pid) || p.nome)}</button>`).join("")}<button type="button" data-gdiff>No, è un'altra</button></div><input id="g-nota" placeholder="Come la distingui? es. lavoro, cugina" hidden></div>`;
        $$("#g-dup [data-gsame]").forEach(b => b.onclick = () => { const p = persona(b.dataset.gsame); aggiungi(p.pid, p.nome); });
        $("#g-dup [data-gdiff]").onclick = () => { const n = $("#g-nota"); if (n.hidden) { n.hidden = false; n.focus(); toast("Scrivi come la distingui, poi tocca di nuovo"); return; } if (!n.value.trim()) return toast("Scrivi come la distingui"); const pid = uid("p"); commit({ op: "persona", item: { pid, nome: t, nota: n.value.trim() } }); aggiungi(pid, t); };
        return;
      }
      const pid = uid("p"); commit({ op: "persona", item: { pid, nome: t } }); aggiungi(pid, t);
    };
    if ($("#gf [data-gdel]")) $("#gf [data-gdel]").onclick = () => cestinaForm(G.key);
    $("#gf").onsubmit = async ev => {
      ev.preventDefault(); keep();
      if (!g.nome) return toast("Scrivi il nome del gruppo");
      if (G) { const patch = { nome: g.nome, valuta: g.valuta, colore, img: img || "", archiviato: $("#g-arch").checked }; closeSheet(); opG(G, { tipo: "gruppo", patch }, "Gruppo salvato"); return; }
      if (nuovi.length < 2) return toast("Aggiungi almeno un'altra persona");
      try { const gid = uid("g").toLowerCase(); toast("Creo il gruppo…");
        const j = await api("g_crea", { gruppo: { id: gid, nome: g.nome, valuta: g.valuta, colore, img: img || "", membri: nuovi, voci: [] } });
        GS.gruppi[gid] = j.gruppo; persistG(); closeSheet(); location.hash = "#gruppo/m-" + gid; toast("Gruppo creato"); }
      catch (e) { toast(e.net ? "Per creare un gruppo serve la connessione" : e.message); }
    };
  };
  const keep = () => { if (!$("#gf")) return; g.nome = val("g-n"); g.valuta = val("g-v"); if ($("#g-arch")) g.archiviato = $("#g-arch").checked; };
  draw();
}
function nomeIoForm(then) {
  const io = persona(ioPid());
  openSheet(`<h2>Come ti chiami nei gruppi?</h2><div class="small">È il nome che vedranno le persone che inviti, per esempio "Marco".</div><form class="form" id="nif"><label class="full">Il tuo nome<input id="ni-n" value="${esc(io && io.nome !== "Io" ? io.nome : "")}"></label>${formActions()}</form>`);
  onForm("nif", () => { const n = val("ni-n"); if (!n) { toast("Scrivi il nome"); return false; } commit({ op: "persona", item: Object.assign({}, io || { pid: "io", io: true }, { nome: n }) }); if (then) setTimeout(then, 250); });
}
function rimpicciolisci(file) { // square 96px JPEG, small enough to live inside the group file
  return new Promise((res, rej) => {
    const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => { const c = document.createElement("canvas"), s = 96; c.width = s; c.height = s; const k = Math.min(im.width, im.height), x = c.getContext("2d");
      x.drawImage(im, (im.width - k) / 2, (im.height - k) / 2, k, k, 0, 0, s, s); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", 0.82)); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("img")); }; im.src = u;
  });
}
// The script keeps only a fingerprint of each invite code, so a link cannot be read back from Drive. The device that
// creates a link keeps a copy of it (like the main key, it stays on this device) to show and share it again later.
// Where there is no copy, the invite can be made again: new link, same name and permission, the old one stops working.
const linkSalvati = () => load(LS.linkInviti) || {};
function salvaLink(iid, link) { const L = linkSalvati(); if (link) L[iid] = link; else delete L[iid]; save(LS.linkInviti, L); }
function mostraLink(key, link, nome, nuovo) {
  const G = gruppoDa(key); if (!G) return;
  openSheet(`<h2>${nuovo ? "Link pronto" : "Link di " + esc(nome || "invito")}</h2><div class="small">${nuovo ? `Mandalo a ${esc(nome || "chi vuoi")}. ` : ""}Lo ritrovi in <b>Invita</b>, su questo dispositivo.</div>
    <textarea id="iv-l" readonly style="width:100%;height:110px;margin-top:12px;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:13px">${esc(link)}</textarea>
    <div class="actions" style="margin-top:12px"><button class="btn" data-ishare>Condividi</button><button class="btn primary" data-icopy>Copia il link</button></div>
    <div class="note" style="margin-top:10px">Chi lo riceve apre il link, oppure apre Finanze e in Comuni tocca "Ho un link di invito" e lo incolla.</div>
    <div class="actions" style="margin-top:8px"><button class="btn" data-act="inviti" data-key="${esc(key)}">Torna agli inviti</button></div>`);
  $("#sheet [data-icopy]").onclick = async () => { try { await navigator.clipboard.writeText(link); toast("Link copiato"); } catch (e) { $("#iv-l").select(); toast("Seleziona e copia il testo"); } };
  $("#sheet [data-ishare]").onclick = async () => { if (navigator.share) { try { await navigator.share({ title: "Spese comuni: " + G.g.nome, text: "Ecco il link per il gruppo " + G.g.nome, url: link }); } catch (e) {} } else { try { await navigator.clipboard.writeText(link); toast("Link copiato: incollalo dove vuoi"); } catch (e) { toast("Su questo dispositivo usa Copia"); } } };
}
async function creaInvito(key, perm, nome) {
  const G = gruppoDa(key), g = G.g;
  const j = await api("g_invito", { gid: g.id, perm, nome }); GS.gruppi[g.id] = j.gruppo; persistG();
  const link = location.href.split("#")[0] + "#invito=" + scriptId(S.cfg.url) + "." + g.id + "." + j.codice;
  if (j.invito && j.invito.id) salvaLink(j.invito.id, link);
  return link;
}
function invitiForm(key) {
  const G = gruppoDa(key); if (!G || !G.mio) return;
  const g = G.g, inv = g.inviti || [], L = linkSalvati();
  openSheet(`<h2>Invita in "${esc(g.nome)}"</h2><div class="small">Chi apre il link vede solo questo gruppo: spese, saldi e chi deve a chi. Nient'altro della tua app.</div>
    <div class="group" style="margin-top:12px">${inv.map(i => `<div class="row" style="grid-template-columns:minmax(0,1fr)"><div><div class="t1">${esc(i.nome || "Invito")}</div><div class="t2">${i.perm === "modifica" ? "può aggiungere e modificare spese" : "solo guardare"}, dal ${dmy((i.creato || "").slice(0, 10))}${L[i.id] ? "" : ". Il link non è salvato su questo dispositivo"}</div>
      <div class="chips" style="margin-top:8px">${L[i.id] ? `<button type="button" data-ivedi="${esc(i.id)}">Vedi e condividi</button>` : `<button type="button" data-irifai="${esc(i.id)}">Rifai il link</button>`}<button type="button" class="danger" data-irev="${esc(i.id)}">Revoca</button></div></div></div>`).join("") || '<div class="empty">Nessun invito attivo</div>'}</div>
    ${inv.some(i => !L[i.id]) ? `<div class="note">"Rifai il link" crea un link nuovo per la stessa persona, con lo stesso permesso; quello vecchio smette di funzionare. Per sicurezza i link si possono rivedere solo sul dispositivo dove li hai creati.</div>` : ""}
    <form class="form" id="ivf"><div class="full fl">Nuovo link</div><label class="full">Per chi è<input id="iv-n" placeholder="es. Anna"></label>
      <div class="full seg"><button type="button" data-iperm="vedi" aria-pressed="true">Solo guardare</button><button type="button" data-iperm="modifica" aria-pressed="false">Può aggiungere e modificare</button></div>
      <div class="actions full"><button type="button" class="btn" data-close>Chiudi</button><button class="btn primary">Crea il link</button></div></form>`);
  let perm = "vedi";
  $$("#ivf [data-iperm]").forEach(b => b.onclick = () => { perm = b.dataset.iperm; $$("#ivf [data-iperm]").forEach(x => x.setAttribute("aria-pressed", x === b)); });
  $$("#sheet [data-ivedi]").forEach(b => b.onclick = () => { const i = inv.find(x => x.id === b.dataset.ivedi); mostraLink(key, linkSalvati()[i.id], i.nome, false); });
  $$("#sheet [data-irev]").forEach(b => b.onclick = async () => {
    if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tocca ancora"; return; }
    try { const j = await api("g_revoca", { gid: g.id, iid: b.dataset.irev }); GS.gruppi[g.id] = j.gruppo; persistG(); salvaLink(b.dataset.irev, null); toast("Invito revocato: il link non funziona più"); invitiForm(key); } catch (e) { toast(e.message); }
  });
  $$("#sheet [data-irifai]").forEach(b => b.onclick = async () => {
    if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tocca ancora: il vecchio link smette di funzionare"; return; }
    const i = inv.find(x => x.id === b.dataset.irifai);
    try {
      b.disabled = true; b.textContent = "Creo il link…";
      const link = await creaInvito(key, i.perm, i.nome);
      const j = await api("g_revoca", { gid: g.id, iid: i.id }); GS.gruppi[g.id] = j.gruppo; persistG(); salvaLink(i.id, null);
      mostraLink(key, link, i.nome, true);
    } catch (e) { toast(e.net ? "Serve la connessione" : e.message); invitiForm(key); }
  });
  $("#ivf").onsubmit = async ev => {
    ev.preventDefault();
    try { toast("Creo il link…"); const nome = val("iv-n"); const link = await creaInvito(key, perm, nome); mostraLink(key, link, nome, true); }
    catch (e) { toast(e.net ? "Serve la connessione" : e.message); }
  };
}

// ---- import from Splitwise
// Which column of a Splitwise file is me: same full name first, then same first name (only if just one matches).
function colonnaMia(persone, nomeIo) {
  const norm = x => String(x).toLowerCase().trim(), io = norm(nomeIo), primo = io.split(" ")[0];
  const i = persone.findIndex(n => norm(n) === io); if (i >= 0) return i;
  const c = persone.map((n, j) => norm(n).split(" ")[0] === primo ? j : -1).filter(j => j >= 0);
  return c.length === 1 ? c[0] : -1;
}
const nomeDaFile = f => f.name.replace(/\.csv$/i, "").replace(/_\d{4}-\d{2}-\d{2}_export$/i, "").replace(/[_-]+/g, " ").trim().replace(/^./, c => c.toUpperCase());
const valutaPrincipale = P => { const n = {}; P.righe.forEach(r => { n[r.cur] = (n[r.cur] || 0) + 1; }); return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || "EUR"; };

// Several Splitwise files at once: same name means same person in every group; groups already settled can go straight to the archive.
async function importaTanti(files) {
  if (!S.data) return;
  const io = persona(ioPid());
  if (!io || io.nome === "Io") return nomeIoForm(() => importaTanti(files));
  const lista = [];
  for (const f of files) {
    let P = null, err = "";
    try { P = Conti.leggiSplitwise(await f.text()); } catch (e) { err = e.message; }
    const me = P ? colonnaMia(P.persone, io.nome) : -1;
    if (P && me < 0) err = "non trovo la colonna con il tuo nome (" + io.nome + ")";
    const mio = P && me >= 0 ? Object.keys(P.totali).map(c => [c, P.totali[c][me]]).filter(x => x[1]) : [];
    const inPari = P ? Object.keys(P.totali).length > 0 && Object.values(P.totali).every(a => a.every(c => !c)) : false;
    lista.push({ f, P, me, err, mio, inPari, nome: nomeDaFile(f), ok: !err });
  }
  lista.sort((a, b) => a.nome.localeCompare(b.nome));
  const buoni = lista.filter(x => x.ok);
  openSheet(`<h2>Importa ${lista.length} gruppi da Splitwise</h2>
    <div class="note" style="margin-top:6px">Le persone con lo stesso nome diventano la stessa persona in tutti i gruppi. Tu sei la colonna «${esc(io.nome)}».</div>
    <form class="form" id="swm">
      <div class="full">${lista.map((x, i) => `<label class="check" style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--line)">
        <input type="checkbox" data-swi="${i}" ${x.ok ? "checked" : "disabled"}><span style="flex:1"><b>${esc(x.nome)}</b><br><span class="small">${x.ok
          ? `${x.P.persone.length} persone, ${x.P.righe.length} voci, ${esc([...new Set(x.P.righe.map(r => r.cur))].join(", "))}; ${x.inPari ? "in pari" : x.mio.length ? x.mio.map(([c, v]) => (v > 0 ? "ti devono " : "devi ") + fc(Math.abs(v), c)).join(", ") : "il tuo saldo è zero"}`
          : "Non lo importo: " + esc(x.err)}</span></span></label>`).join("")}</div>
      <label class="check full"><input type="checkbox" id="sw-arch" checked> Metti in archivio i gruppi già in pari</label>
      <div class="actions full"><button type="button" class="btn" data-close>Annulla</button><button class="btn primary" ${buoni.length ? "" : "disabled"}>Importa</button></div></form>`);
  $("#swm").onsubmit = async ev => {
    ev.preventDefault();
    const scelti = lista.filter((x, i) => x.ok && $(`#swm [data-swi="${i}"]`).checked), arch = $("#sw-arch").checked;
    if (!scelti.length) return toast("Scegli almeno un gruppo");
    closeSheet();
    const norm = x => String(x).toLowerCase().trim(), perNome = {};
    (D().persone || []).filter(p => !p.io).forEach(p => { if (!perNome[norm(p.nome)]) perNome[norm(p.nome)] = p.pid; });
    const esiti = []; let n = 0;
    for (const x of scelti) {
      n++; toast(`Importo ${n} di ${scelti.length}: ${x.nome}…`);
      const map = x.P.persone.map((nm, j) => {
        if (j === x.me) return ioPid();
        const k = norm(nm).replace(/\s*\((rimosso|rimossa|removed)\)$/, "");
        if (!perNome[k]) { const pid = uid("p") + n + j; commit({ op: "persona", item: { pid, nome: nm.replace(/\s*\((rimosso|rimossa|removed)\)$/i, "") } }); perNome[k] = pid; }
        return perNome[k];
      });
      const membri = map.map((pid, j) => ({ pid, nome: j === x.me ? io.nome : (persona(pid) || {}).nome || x.P.persone[j] }));
      let k = 0; const base = (uid("w") + n).replace(/[^A-Za-z0-9]/g, "");
      const voci = Conti.vociDaSplitwise(x.P, map, () => base + "x" + (k++).toString(36));
      const buone = voci.filter(v => { delete v.squilibrio; return !Conti.validaVoce(v, map); });
      try {
        const gid = (uid("g") + n).toLowerCase();
        const j = await api("g_crea", { gruppo: { id: gid, nome: x.nome, valuta: valutaPrincipale(x.P), colore: COLORS[Object.keys(GS.gruppi).length % COLORS.length], membri, voci: buone, archiviato: arch && x.inPari, origine: "Splitwise " + x.f.name } });
        GS.gruppi[gid] = j.gruppo; persistG();
        const ver = Conti.verificaSplitwise(x.P, map, j.gruppo);
        esiti.push({ nome: x.nome, ok: ver.ok, voci: buone.length, scarto: voci.length - buone.length, nota: ver.ok ? "" : !ver.controllato ? "manca la riga del saldo totale" : "saldi diversi dal file" });
      } catch (e) { esiti.push({ nome: x.nome, ok: false, voci: 0, nota: e.net ? "senza connessione" : e.message, fallito: true }); if (e.net) break; }
    }
    render(); toast(`Importati ${esiti.filter(e => !e.fallito).length} gruppi`);
    const tutti = esiti.every(e => e.ok);
    openSheet(`<h2>${tutti ? "Import riuscito" : "Import fatto, con qualche avviso"}</h2>
      <div class="callout" style="margin-top:10px"><span>${tutti ? `Ho importato ${esiti.length} gruppi. <b>In ognuno i saldi coincidono al centesimo con il saldo totale del file.</b>` : "Guarda le righe segnate qui sotto."}</span></div>
      <div class="tblwrap" style="margin-top:10px"><table><thead><tr><th>Gruppo</th><th class="n">Voci</th><th>Saldi</th></tr></thead><tbody>${esiti.map(e => `<tr><td>${esc(e.nome)}</td><td class="n">${e.voci}</td><td>${e.ok ? "coincidono" : esc(e.nota)}${e.scarto ? `, ${e.scarto} righe saltate` : ""}</td></tr>`).join("")}</tbody></table></div>
      ${esiti.length < scelti.length ? `<div class="note" style="margin-top:8px">Senza connessione mi sono fermato. Riprova con i gruppi mancanti.</div>` : ""}
      <div class="actions" style="margin-top:12px"><button class="btn primary" data-close>Ok</button></div>`);
  };
}

async function importaSplitwise(file) {
  if (!S.data) return;
  let P;
  try { P = Conti.leggiSplitwise(await file.text()); } catch (e) { return toast(e.message); }
  const io = persona(ioPid());
  if (!io || io.nome === "Io") return nomeIoForm(() => importaSplitwise(file));
  const nome0 = file.name.replace(/\.csv$/i, "").replace(/_\d{4}-\d{2}-\d{2}_export$/i, "").replace(/[_-]+/g, " ").trim();
  const curCount = {}; P.righe.forEach(r => { curCount[r.cur] = (curCount[r.cur] || 0) + 1; });
  const valuta = Object.keys(curCount).sort((a, b) => curCount[b] - curCount[a])[0] || "EUR";
  const date = P.righe.map(r => r.data).sort();
  const norm = s => s.toLowerCase().trim();
  let me = colonnaMia(P.persone, io.nome);
  const scelta = P.persone.map(n => { const p = (D().persone || []).find(x => !x.io && norm(x.nome) === norm(n)); return p ? p.pid : ""; });
  const draw = () => {
    openSheet(`<h2>Importa da Splitwise</h2>
      <div class="stats" style="margin-top:12px"><div class="stat"><span>Spese</span><b class="num">${P.righe.filter(r => !r.pagamento).length}</b></div><div class="stat"><span>Pagamenti</span><b class="num">${P.righe.filter(r => r.pagamento).length}</b></div>
        <div class="stat"><span>Periodo</span><b style="font-size:14px">${date.length ? dmy(date[0]) + " – " + dmy(date[date.length - 1]) : "–"}</b></div><div class="stat"><span>Valute</span><b style="font-size:14px">${esc(Object.keys(curCount).join(", "))}</b></div></div>
      ${P.scartate.length ? `<div class="note" style="margin-top:8px">${P.scartate.length} righe senza data, importo o valuta: le salto.</div>` : ""}
      <form class="form" id="swf"><label class="full">Nome del gruppo<input id="sw-n" value="${esc(nome0)}"></label>
      <div class="full fl">Quale colonna sei tu?</div><div class="full chips">${P.persone.map((n, j) => `<button type="button" data-swme="${j}" aria-pressed="${me === j}">${esc(n)}</button>`).join("")}</div>
      <div class="full fl">Le altre persone</div>
      ${P.persone.map((n, j) => j === me ? "" : `<label class="full">${esc(n)}<select data-swp="${j}"><option value="">Nuova persona</option>${opt((D().persone || []).filter(p => !p.io).map(p => [p.pid, "È " + etichetta(p.pid)]), scelta[j])}</select></label>`).join("")}
      <div class="actions full"><button type="button" class="btn" data-close>Annulla</button><button class="btn primary" ${me < 0 ? "disabled" : ""}>Importa</button></div></form>`);
    $$("#swf [data-swme]").forEach(b => b.onclick = () => { leggi(); me = +b.dataset.swme; draw(); });
    $("#swf").onsubmit = ev => { ev.preventDefault(); leggi(); esegui(); };
  };
  const leggi = () => { $$("#swf [data-swp]").forEach(s => { scelta[+s.dataset.swp] = s.value; }); nome = val("sw-n") || nome; };
  let nome = nome0 || "Gruppo da Splitwise";
  const esegui = async () => {
    if (me < 0) return toast("Scegli quale colonna sei tu");
    const map = P.persone.map((n, j) => j === me ? ioPid() : scelta[j] || null), membri = [];
    P.persone.forEach((n, j) => {
      if (!map[j]) { const pid = uid("p"); commit({ op: "persona", item: { pid, nome: n } }); map[j] = pid; }
      const pp = persona(map[j]); membri.push({ pid: map[j], nome: j === me ? io.nome : (pp ? pp.nome : n) });
    });
    let k = 0; const base = uid("w").replace(/[^A-Za-z0-9]/g, "");
    const voci = Conti.vociDaSplitwise(P, map, () => base + "x" + (k++).toString(36));
    const buone = voci.filter(v => { delete v.squilibrio; return !Conti.validaVoce(v, map); }), cattive = voci.length - buone.length;
    try {
      toast("Importo…"); const gid = uid("g").toLowerCase();
      const j = await api("g_crea", { gruppo: { id: gid, nome, valuta, colore: COLORS[Object.keys(GS.gruppi).length % COLORS.length], membri, voci: buone, origine: "Splitwise " + file.name } });
      GS.gruppi[gid] = j.gruppo; persistG();
      const ver = Conti.verificaSplitwise(P, map, j.gruppo);
      location.hash = "#gruppo/m-" + gid;
      setTimeout(() => openSheet(`<h2>${ver.ok ? "Import riuscito" : "Import fatto, ma i saldi non coincidono"}</h2>
        <div class="callout" style="margin-top:10px"><span>${ver.ok ? `Ho importato ${buone.length} voci. <b>I saldi calcolati coincidono al centesimo con il saldo totale del file.</b>` : !ver.controllato ? `Ho importato ${buone.length} voci, ma nel file non c'è la riga del saldo totale: non posso confrontare i saldi.` : `Ho importato ${buone.length} voci, ma <b>questi saldi sono diversi da quelli del file</b>:`}</span></div>
        ${ver.diff.length ? `<div class="tblwrap" style="margin-top:10px"><table><thead><tr><th>Persona</th><th class="n">Nel file</th><th class="n">Calcolato</th></tr></thead><tbody>${ver.diff.map(d => `<tr><td>${esc(d.persona)} (${esc(d.valuta)})</td><td class="n">${Conti.fmtCents(d.atteso, d.valuta)}</td><td class="n">${Conti.fmtCents(d.calcolato, d.valuta)}</td></tr>`).join("")}</tbody></table></div>` : ""}
        ${cattive ? `<div class="note" style="margin-top:8px">${cattive} righe del file non tornavano da sole (la somma degli effetti non è zero) e non le ho importate.</div>` : ""}
        <div class="actions" style="margin-top:12px"><button class="btn primary" data-close>Ok</button></div>`), 400);
    } catch (e) { toast(e.net ? "Per importare serve la connessione" : e.message); }
  };
  draw();
}

// ---- Excel: one group, or all together
async function excelGruppi(list, nomeFile) {
  if (!window.ExcelJS) return toast("Un momento: sto caricando il lettore Excel");
  const X = window.ExcelJS, wb = new X.Workbook(), E = '#,##0.00;-#,##0.00;"-"';
  const head = (ws, title, h) => { ws.getCell(1, 1).value = title; ws.getCell(1, 1).font = { bold: true, size: 13 }; const r = ws.getRow(3); h.forEach((x, i) => { const c = r.getCell(i + 1); c.value = x; c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF003153" } }; c.alignment = { wrapText: true }; }); ws.views = [{ state: "frozen", ySplit: 3 }]; ws.columns.forEach((c, i) => { c.width = i === 1 ? 32 : 14; }); };
  const put = (ws, rows, money) => rows.forEach((r, i) => { const row = ws.getRow(4 + i); r.forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; if (money.includes(j) && typeof v === "number") c.numFmt = E; }); });
  const eur = c => c / 100;
  if (list.length === 1) {
    const g = list[0].g, mem = g.membri, ws = wb.addWorksheet("Spese");
    head(ws, "Spese del gruppo " + g.nome + " (importi nella valuta di ogni spesa)", ["Data", "Descrizione", "Categoria", "Tipo", "Valuta", "Totale", "Pagato da"].concat(mem.map(m => "Quota " + m.nome)).concat(mem.map(m => "Effetto " + m.nome)));
    put(ws, g.voci.slice().sort((a, b) => a.data.localeCompare(b.data)).map(v => [toDate(v.data), v.desc, v.cat || "", v.tipo === "pagamento" ? "Pagamento" : v.imp ? "Spesa (Splitwise)" : "Spesa", v.valuta, eur(v.tot),
      Object.keys(v.pag).map(p => (mem.find(m => m.pid === p) || {}).nome + " " + Conti.fmtCents(v.pag[p], v.valuta)).join(", ")].concat(mem.map(m => eur(v.quo[m.pid] || 0))).concat(mem.map(m => eur(Conti.netto(v, m.pid))))),
      [5].concat(mem.map((_, i) => 7 + i)).concat(mem.map((_, i) => 7 + mem.length + i)));
    ws.getColumn(1).numFmt = "dd/mm/yyyy";
    const S0 = Conti.saldi(g), curs = Object.keys(S0), w2 = wb.addWorksheet("Saldi");
    head(w2, "Saldi: positivo deve ricevere, negativo deve dare", ["Persona"].concat(curs)); put(w2, mem.map(m => [m.nome].concat(curs.map(c => eur(S0[c][m.pid] || 0)))), curs.map((_, i) => i + 1));
    const T = Conti.chiDeve(g), w3 = wb.addWorksheet("Chi deve a chi");
    head(w3, "Chi deve a chi, con il numero minimo di passaggi", ["Da", "A", "Importo", "Valuta"]);
    put(w3, curs.flatMap(c => T[c].map(t => [(mem.find(m => m.pid === t.da) || {}).nome, (mem.find(m => m.pid === t.a) || {}).nome, eur(t.c), c])), [2]);
  } else {
    const ws = wb.addWorksheet("Spese"), w2 = wb.addWorksheet("Saldi"), w3 = wb.addWorksheet("Chi deve a chi"), rows = [], r2 = [], r3 = [];
    head(ws, "Tutte le spese comuni, una riga per persona coinvolta", ["Gruppo", "Data", "Descrizione", "Categoria", "Tipo", "Valuta", "Totale", "Persona", "Pagato", "Quota", "Effetto"]);
    head(w2, "Saldi di tutti i gruppi: positivo deve ricevere, negativo deve dare", ["Gruppo", "Persona", "Valuta", "Saldo"]);
    head(w3, "Chi deve a chi in tutti i gruppi", ["Gruppo", "Da", "A", "Importo", "Valuta"]);
    list.forEach(G => { const g = G.g, nm = p => (g.membri.find(m => m.pid === p) || {}).nome;
      g.voci.slice().sort((a, b) => a.data.localeCompare(b.data)).forEach(v => g.membri.filter(m => v.pag[m.pid] || v.quo[m.pid]).forEach(m => rows.push([g.nome, toDate(v.data), v.desc, v.cat || "", v.tipo === "pagamento" ? "Pagamento" : "Spesa", v.valuta, eur(v.tot), m.nome, eur(v.pag[m.pid] || 0), eur(v.quo[m.pid] || 0), eur(Conti.netto(v, m.pid))])));
      const S0 = Conti.saldi(g); Object.keys(S0).forEach(c => g.membri.forEach(m => r2.push([g.nome, m.nome, c, eur(S0[c][m.pid] || 0)])));
      const T = Conti.chiDeve(g); Object.keys(T).forEach(c => T[c].forEach(t => r3.push([g.nome, nm(t.da), nm(t.a), eur(t.c), c]))); });
    put(ws, rows, [6, 8, 9, 10]); ws.getColumn(2).numFmt = "dd/mm/yyyy"; put(w2, r2, [3]); put(w3, r3, [3]);
  }
  downloadBlob(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeFile);
}

// ---------------------------------------------------------------- events
document.addEventListener("click", async e => {
  const t = e.target;
  if (t.closest("[data-close]") || t.id === "scrim") return closeSheet();
  if (t.closest("#back")) { location.hash = "#" + ($("#back").dataset.to || "home"); return; }
  // movement form controls
  if (F && t.closest("#mf")) {
    const b = t.closest("button"); if (!b) return;
    if (b.dataset.ft) { readMF(); const prima = F.t; F.t = b.dataset.ft; F.c = ""; F.s = ""; if (F.t !== "u") F.x = null; if (F.t === "g" && prima !== "g") { F.a2 = ""; } return drawMF(); }
    if (b.dataset.fc != null) { readMF(); F.c = b.dataset.fc; F.s = ""; F.newcat = false; return drawMF(); }
    if (b.dataset.fs != null) { readMF(); F.s = b.dataset.fs; F.newsub = false; return drawMF(); }
    if (b.dataset.fa != null) { readMF(); F.a = F.a === b.dataset.fa ? "" : b.dataset.fa; F.newconto = false; return drawMF(); }
    if (b.dataset.fa2 != null) { readMF(); F.a2 = F.a2 === b.dataset.fa2 ? "" : b.dataset.fa2; F.newconto = false; return drawMF(); }
    if (b.dataset.fnew) { readMF(); F["new" + b.dataset.fnew] = true; return drawMF("f-new" + b.dataset.fnew); }
    if (b.dataset.fadd) { const k = b.dataset.fadd, v = val("f-new" + k); readMF(); if (!v) return toast("Scrivi il nome");
      if (k === "cat") { commit({ op: "catadd", t: F.t, nome: v }); F.c = v; F.s = ""; } if (k === "sub") { commit({ op: "catadd", t: F.t, nome: F.c, sub: v }); F.s = v; } if (k === "conto") { commit({ op: "conto", name: v }); if (F.t === "g") F.a2 = v; else F.a = v; }
      F["new" + k] = false; return drawMF(); }
    if (b.hasAttribute("data-fdel")) { if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tocca ancora"; return; } closeSheet(); return commit({ op: "delmov", id: F.id }, "Movimento eliminato"); }
    if (b.hasAttribute("data-fdup")) return saveMF(true);
    if (!b.dataset.act) return;
  }
  if (SF && t.closest("#sf")) {
    const b = t.closest("button"); if (!b) return;
    if (b.dataset.sfpay) { readSF(); const G = gruppoDa(SF.key); if (b.dataset.sfpay === "*") { const one = Object.keys(SF.pag)[0]; SF.multi = true; SF.pag = Object.fromEntries(G.g.membri.map(m => [m.pid, m.pid === one ? (SF.tot || 0) : 0])); } else { SF.multi = false; SF.pag = { [b.dataset.sfpay]: 0 }; } return drawSF(); }
    if (b.dataset.sfm) { readSF(); const G = gruppoDa(SF.key), ord = G.g.membri.map(m => m.pid), m = b.dataset.sfm, prev = calcolaSF();
      SF.metodo = m;
      if (m === "uguale") SF.val = Object.fromEntries(ord.map(p => [p, 1]));
      if (m === "quote") SF.val = Object.fromEntries(ord.map(p => [p, 1]));
      if (m === "esatti") SF.val = prev.quo ? Object.assign({}, prev.quo) : {};
      if (m === "percentuali") { const bp = SF.tot ? Conti.dividiPesi(10000, ord.map(pid => ({ pid, w: 1 }))) : {}; SF.val = bp; }
      return drawSF(); }
    if (b.hasAttribute("data-sfdel")) { if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tocca ancora per eliminare"; return; } const G = gruppoDa(SF.key); closeSheet(); return opG(G, { tipo: "elimina", vid: SF.id }, "Spesa eliminata"); }
    if (!b.dataset.act) return;
  }
  const vo = t.closest("[data-voce]"); if (vo) { const [k, id] = vo.dataset.voce.split("|"); return spesaForm(k, id); }
  const gv = t.closest("[data-gv]"); if (gv) { GS.vista = gv.dataset.gv; return render(); }
  const gval = t.closest("[data-gval]"); if (gval) { const sc = gval.dataset.scope; if (sc === "com") S.pref.gvCom = gval.dataset.gval; else S.pref.gv = Object.assign({}, S.pref.gv, { [sc]: gval.dataset.gval }); save(LS.pref, S.pref); return render(); }
  const go2 = t.closest("[data-gord]"); if (go2) { S.pref.gord = go2.dataset.gord; save(LS.pref, S.pref); return render(); }
  const mv = t.closest("[data-mov]"); if (mv) return movForm(mv.dataset.mov);
  const go = t.closest("[data-go]"); if (go) { location.hash = go.dataset.go; return; }
  const bg = t.closest(".bg[data-tip]"); if (bg) { const tip = bg.closest(".chart").parentElement.querySelector(".bartip"); if (tip) tip.textContent = bg.dataset.tip; return; }
  const rg = t.closest("[data-range]"); if (rg) { S.pref.range = rg.dataset.range; save(LS.pref, S.pref); return render(); }
  const ym = t.closest("[data-ym]"); if (ym) { MS.ym = ymAdd(MS.ym, +ym.dataset.ym); return render(); }
  const mt = t.closest("[data-mt]"); if (mt) { MS.t = mt.dataset.mt; if (MS.c && (MS.t === "g" || (MS.t && !MS.c.startsWith(MS.t + "|")))) MS.c = MS.s = ""; return render(); }
  const kx = t.closest("[data-kx]"); if (kx) { const k = kx.dataset.kx; if (k === "c" || k === "tutto") MS.c = MS.s = ""; if (k === "p" || k === "tutto") MS.da = MS.al = ""; if (k === "tutto") MS.q = ""; return render(); }
  const ma = t.closest("[data-ma]"); if (ma) { MS.a = MS.a === ma.dataset.ma ? "" : ma.dataset.ma; return render(); }
  const per = t.closest("[data-per]"); if (per) { ST.per = per.dataset.per; return render(); }
  const sym = t.closest("[data-sym]"); if (sym) { ST.ym = ymAdd(ST.ym, +sym.dataset.sym); return render(); }
  const sy = t.closest("[data-sy]"); if (sy) { ST.y = String(+ST.y + +sy.dataset.sy); return render(); }
  const stt = t.closest("[data-stt]"); if (stt) { ST.t = stt.dataset.stt; return render(); }
  const fs = t.closest("[data-fissa]"); if (fs) { const n = fs.dataset.fissa, F = fisse(); commit({ op: "config", patch: { fisse: F.includes(n) ? F.filter(x => x !== n) : F.concat([n]) } }); return; }
  const aq = t.closest("[data-acq]"); if (aq) return acqForm(aq.dataset.acq);
  const dp = t.closest("[data-dep]"); if (dp) return depForm(dp.dataset.dep);
  const ct = t.closest("[data-cat]"); if (ct) { const [tt, ...n] = ct.dataset.cat.split("/"); return catForm(tt, n.join("/")); }
  const act = t.closest("[data-act]"); if (!act) return;
  const a = act.dataset.act;
  const A = {
    add: () => movForm(null), filtra: filtriForm, prezzi: prezziForm, gfin: fetchPrezzi, gfx: fetchCambi, newacq: () => acqForm(null, act.dataset.t), edittit: () => titForm(act.dataset.id), newtit: () => titForm(null),
    newdep: () => depForm(null), depcfg: depCfgForm, fondopos: fondoPosForm, fondoanni: fondoAnniForm, fondoinfo: fondoInfoForm, liquidi: liquidiForm, dainv: daInvForm, obiettivi: obiettiviForm, emerg: emergForm,
    nomi: nomiForm, newcat: () => catForm(act.dataset.t, null), conti: contiForm, valute: valuteForm, mmimport: () => $("#mmfile").click(),
    sheet: () => { toast("Aggiorno il foglio…"); updateSheet(true); },
    xls: async () => { if (!window.ExcelJS) return toast("Un momento: sto caricando il lettore Excel"); toast("Preparo l'Excel…"); downloadBlob(await buildWorkbook(), "Finanze.xlsx"); },
    backup: () => downloadBlob(new Blob([JSON.stringify(S.data)], { type: "application/json" }), "dati.json"),
    listbk: listBackups, restorefile: () => $("#restorefile").click(), versioni: showVersions, setup: () => showSetup(), import: () => $("#importfile").click(),
    logout: () => { if (act.dataset.armed !== "1") { act.dataset.armed = "1"; act.querySelector(".t1").textContent = "Tocca ancora per scollegare"; return; } drop(LS.cfg); drop(LS.cache); drop(LS.gruppi); drop(LS.coda); location.reload(); },
    install: () => { const ev = S.installEvt; if (!ev) return; S.installEvt = null; ev.prompt(); ev.userChoice.then(c => { if (c.outcome !== "accepted") toast("Installazione annullata"); render(); }); },
    reload: () => location.reload(),
    eye: () => { S.pref.hide = !S.pref.hide; save(LS.pref, S.pref); render(); toast(S.pref.hide ? "Importi nascosti" : "Importi visibili"); },
    nuovogruppo: () => gruppoForm(null), splitwise: () => $("#swfile").click(), incolla: incollaInvitoForm, nomeio: () => nomeIoForm(),
    chisono: () => { e.preventDefault(); const G = gruppoDa(act.dataset.key); if (G && G.inv) chiSonoForm(G.inv); },
    spesa: () => spesaForm(act.dataset.key), pagamento: () => pagamentoForm(act.dataset.key),
    registra: () => { const pr = { da: act.dataset.da, a: act.dataset.a, c: +act.dataset.c, cur: act.dataset.cur }; act.dataset.conv ? convertiForm(act.dataset.key, pr.cur, pr) : pagamentoForm(act.dataset.key, pr); },
    convertiG: () => convertiForm(act.dataset.key, act.dataset.cur),
    voceamov: () => voceAMovForm(act.dataset.key, act.dataset.vid),
    ric: () => ricForm(act.dataset.id),
    xlsgruppo: () => { const G = gruppoDa(act.dataset.key); if (G) excelGruppi([G], "Spese comuni - " + G.g.nome.replace(/[\\/:*?"<>|]/g, "") + ".xlsx"); },
    xlscomuni: () => { const L = gruppiTutti(); if (!L.length) return toast("Nessun gruppo"); excelGruppi(L, "Spese comuni - tutti i gruppi.xlsx"); },
    inviti: () => invitiForm(act.dataset.key), gruppoform: () => gruppoForm(act.dataset.key),
    archivia: () => { const G = gruppoDa(act.dataset.key); if (!G) return; archivia(G, !G.arch); toast(G.arch ? "Gruppo tolto dall'archivio" : "Gruppo in archivio"); },
    archiviapari: () => { const L = gruppiTutti().filter(G => !G.arch && inPari(G)); L.forEach(G => archivia(G, true)); toast(`${L.length} gruppi in archivio`); },
    contoliq: () => contoLiqForm(act.dataset.id, !!act.dataset.collega, act.dataset.tipo), contoaltri: () => { CP.n += 300; render(); }, movconto: () => { closeSheet(); location.hash = "#conto/" + act.dataset.id; }, depchiudi: () => chiudiDeposito(act.dataset.id),
    cestina: () => cestinaForm(act.dataset.key), cestinaok: () => cestina(act.dataset.key, true), recupera: () => cestina(act.dataset.key, false), svuota: () => svuota(act.dataset.key, act),
    togliinvito: () => { const k = act.dataset.k; togliInvitoPerSempre(k); render(); toast("Gruppo tolto da questo dispositivo"); },
    setupora: () => { S.guest = false; showSetup(); },
    scrolltit: () => { e.preventDefault(); const x = $("#sec-titoli"); if (x) x.scrollIntoView({ behavior: "smooth", block: "start" }); },
    serale: toggleSerale, guida: showGuide, zero: startZero, pacform: pacForm, entrate: entrateForm,
    usapac: () => { const A = analisi(); commit({ op: "config", patch: { pac: Object.assign({}, CF().pac || {}, pacCfg(), { mensile: Math.floor(A.capacita / 10) * 10 }) } }); location.hash = "#pac"; },
    restore: () => { if (act.dataset.armed !== "1") { act.dataset.armed = "1"; act.textContent = "Tocca ancora"; return; } doRestore({ name: act.dataset.name }, act.dataset.name); },
  };
  if (A[a]) return A[a]();
});
let largoPrima = LARGO(), resT;
addEventListener("resize", () => { clearTimeout(resT); resT = setTimeout(() => { if (LARGO() !== largoPrima || LARGO()) { largoPrima = LARGO(); if (!$("#sheet").classList.contains("open")) render(); } }, 200); });
// keyboard shortcuts for the computer: N new, / search, 1-4 sections, Esc closes the panel
document.addEventListener("keydown", e => {
  if (e.key === "Escape") return closeSheet();
  const t = e.target, scrive = t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName));
  if (scrive || e.ctrlKey || e.metaKey || e.altKey || $("#sheet").classList.contains("open")) return;
  const fab = $(".fab");
  if ((e.key === "n" || e.key === "N" || e.key === "+") && fab && fab.offsetParent) { e.preventDefault(); return fab.click(); }
  if (e.key === "/") { const q = $("#q") || $("#gq"); if (q) { e.preventDefault(); q.focus(); } return; }
  const sez = { "1": "#home", "2": "#statistiche", "3": "#comuni", "4": "#patrimonio" }[e.key];
  if (sez && !S.guest) { e.preventDefault(); location.hash = sez; }
});
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.id === "mmfile" && t.files[0]) { importMM(t.files[0]); t.value = ""; }
  if (t.id === "gchi") { GS.chi = t.value; return render(); }
  if (t.id === "swfile" && t.files[0]) { const fs = Array.from(t.files); t.value = ""; fs.length > 1 ? importaTanti(fs) : importaSplitwise(fs[0]); }
  if (t.id === "restorefile" && t.files[0]) { try { const data = JSON.parse(await t.files[0].text()); if (!Array.isArray(data.movimenti) || !data.config) throw new Error("Il file non contiene dati validi"); doRestore({ data }, "dal file"); } catch (err) { toast(err.message); } t.value = ""; }
});
document.addEventListener("input", e => {
  const tg = e.target.dataset && e.target.dataset.tg; if (!tg) return;
  const pc = +e.target.value / 100, avg = +e.target.dataset.avg, lab = $$("[data-tgl]").find(x => x.dataset.tgl === tg);
  if (lab) lab.textContent = pc ? "−" + Math.round(pc * 100) + "% = " + eur0(avg * pc) + " al mese" : "nessun taglio";
  const tot = $$("[data-tg]").reduce((t, x) => t + (+x.value / 100) * (+x.dataset.avg), 0), A = analisi();
  if ($("#tgtot")) $("#tgtot").textContent = eur0(tot); if ($("#tgyear")) $("#tgyear").textContent = eur0(tot * 12);
  if ($("#cap")) $("#cap").innerHTML = bigNum(Math.max(0, A.base) + tot);
});
document.addEventListener("change", e => { const tg = e.target.dataset && e.target.dataset.tg; if (!tg) return; commit({ op: "config", patch: { tagli: Object.assign({}, CF().tagli || {}, { [tg]: +e.target.value / 100 }) } }); });
let gqT; document.addEventListener("input", e => { if (e.target.id === "gq") { GS.q = e.target.value; clearTimeout(gqT); gqT = setTimeout(() => { const p = e.target.selectionStart; render(); const q = $("#gq"); if (q) { q.focus(); q.setSelectionRange(p, p); } }, 250); } });
let qT; document.addEventListener("input", e => { if (e.target.id === "q") { MS.q = e.target.value; clearTimeout(qT); qT = setTimeout(() => { const p = e.target.selectionStart; render(); const q = $("#q"); if (q) { q.focus(); q.setSelectionRange(p, p); } }, 250); } });
window.addEventListener("hashchange", () => { closeSheet(); render(); window.scrollTo(0, 0); });
window.addEventListener("online", () => flush());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { if (S.pending.length) { clearTimeout(S.flushTimer); flush(); } return; } if (document.visibilityState === "visible" && S.data && !TEST && !ART && !S.pending.length) refresh(); });

// ---------------------------------------------------------------- start
const logoSvg = () => `<svg class="logo" viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" rx="24" fill="#003153"/><path d="M18 64l18-18 12 9 26-27" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="74" cy="28" r="7" fill="#2fbfae"/></svg>`;
// ---- store inside claude.ai: one document for settings and investments, one per month of movements (each document must stay small)
const clone = o => JSON.parse(JSON.stringify(o));
function splitDocs(data) {
  const main = clone(data); delete main.movimenti; const out = { main };
  data.movimenti.forEach(m => { const k = "mov-" + m.d.slice(0, 7); (out[k] = out[k] || { mese: m.d.slice(0, 7), items: [] }).items.push(m); });
  return out;
}
function joinDocs(docs) {
  const data = clone(docs.main); data.movimenti = [];
  Object.keys(docs).filter(k => k.startsWith("mov-")).forEach(k => { data.movimenti.push(...clone(docs[k].items || [])); });
  data.movimenti.sort((a, b) => b.d.localeCompare(a.d)); return data;
}
async function flushArt() {
  if (SV.busy) { SV.again = true; return SV.busy; }
  SV.busy = (async () => {
    setSync("saving");
    try {
      do {
        SV.again = false; S.pending = [];
        const parts = splitDocs(S.data);
        for (const k of Object.keys(parts)) { const s = JSON.stringify(parts[k]); if (SV.saved[k] !== s) { await SV.db.doc(SV.base + k).set(parts[k]); SV.saved[k] = s; } }
        for (const k of Object.keys(SV.saved)) if (!parts[k]) { await SV.db.doc(SV.base + k).delete(); delete SV.saved[k]; }
      } while (SV.again);
      setSync("ok");
    } catch (e) {
      setSync("err"); toast(e && e.code === "quota_exceeded" ? "Spazio della pagina esaurito: scarica dati.json" : "Non salvato: " + (e && (e.message || e.code)));
      setTimeout(() => flushArt(), 20000);
    } finally { SV.busy = null; }
  })();
  return SV.busy;
}
async function startArt() {
  screen(`${logoSvg()}<div class="muted">Carico i tuoi dati…</div>`);
  const fail = msg => screen(`${logoSvg()}<h2>Non riesco ad aprire i dati</h2><div class="muted">${esc(msg)}</div><button class="btn primary" data-act="reload">Riprova</button>`);
  const timer = setTimeout(() => { if (!S.data) fail("Lo spazio dati della pagina non risponde. Controlla la connessione e riprova."); }, 12000);
  try {
    // the page's runtime can arrive a moment after this script: wait for it instead of failing
    for (let i = 0; i < 100 && !(window.claude && window.claude.use); i++) await new Promise(r => setTimeout(r, 100));
    if (!(window.claude && window.claude.use)) { clearTimeout(timer); return fail("La pagina non riceve lo spazio dati da Claude. Aprila dal riquadro della chat o da claude.ai."); }
    window.claude.use("downloads").then(d => { SV.dl = d; }, () => {});
    const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
    const uid = user ? await user.id() : null;
    if (!db || !uid) { clearTimeout(timer); return fail("Apri la pagina da claude.ai con il tuo account: i dati sono legati a te."); }
    SV.db = db; SV.base = "data/users/" + uid + "/";
    const snap = await db.collection("data/users/" + uid).get();
    clearTimeout(timer);
    const docs = {}; snap.docs.forEach(d => { if (d.exists) docs[d.id] = d.data(); });
    if (!docs.main) return showImport();
    S.data = joinDocs(docs); S.etag = 1;
    Object.entries(splitDocs(S.data)).forEach(([k, v]) => { SV.saved[k] = JSON.stringify(v); });
    Object.keys(docs).forEach(k => { if (!SV.saved[k]) SV.saved[k] = "?"; });
    render(); setSync("ok");
  } catch (e) { clearTimeout(timer); fail("Errore: " + ((e && (e.code ? e.code + " " : "") + (e.message || "")) || String(e))); }
}
function screen(html) { $("#title").textContent = "Finanze"; $("#back").hidden = true; $("#app").innerHTML = `<div class="center"><div class="box">${html}</div></div>`; }
function showSetup(msg) {
  screen(`${logoSvg()}<h2>Collega Google Drive</h2>${msg ? `<span class="chip down">${esc(msg)}</span>` : ""}
    <div class="muted">Incolla l'indirizzo dell'app web che ti ha dato Google Apps Script (finisce con <b>/exec</b>) e la chiave segreta che hai scritto nello script.</div>
    <form class="form" id="setup" style="width:100%"><label class="full">Indirizzo dello script<input id="s-url" value="${esc(S.cfg.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" autocapitalize="off"></label>
      <label class="full">Chiave segreta<input id="s-key" type="password" value="${esc(S.cfg.key)}" autocomplete="off" autocapitalize="off"></label><button class="btn primary full">Collega</button></form>
    <button class="btn" data-act="guida">Prima volta? Leggi la guida</button><button class="btn" data-act="incolla">Ho solo un link di invito a un gruppo</button>`);
  $("#setup").onsubmit = e => { e.preventDefault(); const url = val("s-url"), key = val("s-key");
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url)) return toast("L'indirizzo deve iniziare con https://script.google.com/macros/s/ e finire con /exec");
    if (key.length < 8) return toast("La chiave deve avere almeno 8 caratteri");
    S.cfg = { url, key }; save(LS.cfg, S.cfg); drop(LS.cache); S.data = null; start(); };
}
// a new user starts with empty investments and Money Manager-like categories
function emptyData() {
  const cat = (nome, sub, i) => ({ nome, colore: COLORS[i % COLORS.length], sub });
  const U = [["Cibo", ["Spesa", "Ristorante", "Bar", "Pranzo fuori"]], ["Casa", ["Affitto o mutuo", "Bollette", "Manutenzione", "Arredamento"]], ["Trasporti", ["Carburante", "Ricarica", "Mezzi pubblici", "Treno", "Parcheggio", "Manutenzione"]],
    ["Salute", ["Medici", "Farmacia", "Sport"]], ["Abbigliamento", []], ["Svago", ["Cinema", "Concerti", "Abbonamenti"]], ["Viaggi", ["Trasporto", "Alloggio", "Attività"]], ["Regali", []], ["Istruzione", ["Corsi", "Libri", "Iscrizioni"]], ["Bellezza", []], ["Tecnologia", []], ["Altro", []]];
  const E = [["Stipendio", []], ["Fatture", []], ["Rimborsi", []], ["Regali", []], ["Interessi e dividendi", []], ["Altro", []]];
  return { app: "finanze", versione: 1, aggiornato: new Date().toISOString(),
    config: { datiAl: todayISO(), nomi: { depositi: "Depositi", titoli: "Titoli", fondo: "Fondo pensione" }, ritenuta: 0.26, bollo: 0.002, tassaPlus: 0.26, spesaMensile: 0, mesiCopertura: 6, contaVincolati: false,
      liquidi: [{ id: "l1", nome: "Conto corrente", valore: 0 }], daInvestire: 0, classi: [{ nome: "Azioni", obiettivo: 0.8 }, { nome: "Obbligazioni", obiettivo: 0.2 }], soglia: 0.01, valute: ["EUR"], cambi: {}, cambiAl: "" },
    titoli: [], acquisti: [], depositi: [], fondo: { nome: "", comparto: "", posizione: 0, posizioneAl: "", versato: 0, ter: 0, anni: [], rendimenti: [] }, storico: [], movimenti: [],
    categorie: { u: U.map((x, i) => cat(x[0], x[1], i)), e: E.map((x, i) => cat(x[0], x[1], i)) }, conti: ["Carta", "Contanti", "Conto corrente"] };
}
async function startZero() {
  toast("Preparo i dati…");
  try { const data = emptyData(); const j = await api("save", { baseRev: 0, data, create: true }); if (!j.ok) throw new Error("Non sono riuscito a creare i dati");
    S.data = data; S.etag = j.rev; persistCache(); history.replaceState(null, "", "#home"); render(); updateSheet(false); toast("Pronto: aggiungi il primo movimento con +"); }
  catch (e) { toast(e.message); }
}
// in-app guide: GUIDA.md ships with the app and is rendered with a small markdown subset
function mdLite(md) {
  const inl = t => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = []; let list = null, code = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  md.split("\n").forEach(l => {
    if (code !== null) { if (/^```/.test(l)) { out.push(`<pre style="white-space:pre-wrap">${esc(code.join("\n"))}</pre>`); code = null; } else code.push(l); return; }
    if (/^```/.test(l)) { close(); code = []; return; }
    let m;
    if ((m = /^(#{1,4})\s+(.*)/.exec(l))) { close(); const n = Math.min(4, m[1].length + 1); out.push(`<h${n}>${inl(m[2])}</h${n}>`); return; }
    if ((m = /^\s*[-*]\s+(.*)/.exec(l))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inl(m[1])}</li>`); return; }
    if ((m = /^\s*\d+[.)]\s+(.*)/.exec(l))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inl(m[1])}</li>`); return; }
    if (/^\s*\|/.test(l)) { close(); if (!/^\s*\|[\s:|-]+\|\s*$/.test(l)) out.push(`<div class="mdrow">${l.split("|").slice(1, -1).map(c => `<span>${inl(c.trim())}</span>`).join("")}</div>`); return; }
    if (!l.trim()) { close(); return; }
    close(); out.push(`<p>${inl(l)}</p>`);
  });
  close(); return out.join("");
}
async function showGuide() {
  let txt = ""; try { const r = await fetch("GUIDA.md", { cache: "no-cache" }); if (!r.ok) throw 0; txt = await r.text(); } catch (e) { return toast("Non riesco a leggere la guida"); }
  openSheet(`<div class="guide">${mdLite(txt)}</div><div class="actions"><button class="btn" data-close>Chiudi</button></div>`);
}
function showImport() {
  if (!ART) {
    screen(`${logoSvg()}<h2>Collegato! Ora i dati</h2><div class="muted">Nella cartella <b>Finanze</b> del tuo Google Drive non ci sono ancora dati. Se parti da zero scegli <b>Inizia da zero</b>; se hai già un file dati.json, caricalo.</div>
      <input type="file" id="importfile" accept=".json,application/json" hidden><button class="btn primary" data-act="zero">Inizia da zero</button><button class="btn" data-act="import">Carica un dati.json</button><button class="btn" data-act="guida">Leggi la guida</button>`);
  } else screen(`${logoSvg()}<h2>${ART ? "Manca solo dati.json" : "Collegato. Manca solo dati.json"}</h2><div class="muted">${ART ? "La prima volta carica il tuo file dati.json: da lì in poi i dati restano salvati in questa pagina." : "Nella cartella <b>Finanze</b> del tuo Google Drive non c'è ancora dati.json. Caricalo da qui: scegli il file dati.json che ti ho mandato."}</div>
    <input type="file" id="importfile" accept=".json,application/json" hidden><button class="btn primary" data-act="import">Carica dati.json</button>`);
  $("#importfile").onchange = async ev => {
    const f = ev.target.files[0]; if (!f) return;
    try { const data = JSON.parse(await f.text()); if (!Array.isArray(data.movimenti) || !data.config) throw new Error("File non valido");
      toast("Carico…");
      if (ART) { S.data = data; S.etag = 1; await flushArt(); render(); toast("Dati caricati"); return; }
      const j = await api("save", { baseRev: 0, data, create: true }); if (!j.ok) throw new Error("Caricamento non riuscito");
      S.data = data; S.etag = j.rev; persistCache(); render(); updateSheet(false); toast("Dati caricati");
    } catch (e) { toast(e.message); }
  };
}
// Right after a sudden close the browser can show for a moment an old copy of its memory: look again once, a little later,
// for changes that were waiting to be saved, so they are not left behind.
let recuperati = false;
function recuperaPendenti(c) {
  if (recuperati || !S.data) return; recuperati = true;
  if (!c || c.url !== S.cfg.url || !(c.pending || []).length) return;
  const gia = new Set(S.pending.map(o => JSON.stringify(o))), persi = c.pending.filter(o => !gia.has(JSON.stringify(o)));
  if (persi.length) { persi.forEach(o => apply(S.data, o)); S.pending = S.pending.concat(persi); persistCache(); render(); }
}
async function refresh() {
  try {
    const prima = S.etag, j = await api("load"); if (j.notFound) return showImport();
    if (j.sheetUrl) S.sheetUrl = j.sheetUrl;
    const memoria = recuperati ? null : load(LS.cache);
    // same version on Drive, but this device has something newer: a change that a version before 2.10 took off the list without
    // sending it. Send everything again, once, at the start.
    if (S.data && !recuperati && j.rev === S.etag && !S.pending.length && !S.inVolo && (S.data.aggiornato || "") > (j.data.aggiornato || "")) { S.pending.push({ op: "salva" }); persistCache(); }
    // if a save went through while this was loading, the answer is older than what I have: a higher number is newer,
    // a lower one is taken only if nothing was saved meanwhile (the script was installed again and counts from the start)
    if (!S.data || j.rev > S.etag || (j.rev !== S.etag && !S.inVolo && S.etag === prima)) { S.data = j.data; S.etag = j.rev; S.pending.forEach(op => apply(S.data, op)); persistCache(); render(); }
    recuperaPendenti(memoria);
    if (S.pending.length) flush(); else setSync("ok");
    if (j.sheetStale) updateSheet(false); // prices were updated by the daily job on Google: rebuild the sheet
    S.serale = j.serale; // undefined with a 1.0 script
    autoPrezzi();
    accreditaInteressi();
    generaRicorrenti();
    caricaGruppi(true);
    if (S.invitoDopo) { const x = S.invitoDopo; S.invitoDopo = null; aggiungiInvito(x); }
  } catch (e) {
    if (e.setup) { if (!S.data) return showSetup(e.message); setSync("setup"); return; }
    setSync(navigator.onLine ? "err" : "offline");
    if (!S.data) screen(`<h2>Google Drive non risponde</h2><div class="muted">${esc(e.message)}</div><button class="btn primary" data-act="reload">Riprova</button><button class="btn" data-act="setup">Controlla il collegamento</button>`);
  }
}
async function start() {
  if (ART) return startArt();
  const pend = leggiInvito(location.hash); if (pend) history.replaceState(null, "", "#comuni");
  if (!TEST && (!S.cfg.url || !S.cfg.key) && (pend || GS.inviti.length)) { // someone who only has invites: show the shared groups and nothing else
    S.guest = true; render(); if (pend) aggiungiInvito(pend); else caricaGruppi(true); return;
  }
  if (pend) S.invitoDopo = pend;
  if (TEST) { S.data = TEST.data; S.etag = 1; render(); setSync("ok"); return; }
  if (!S.cfg.url || !S.cfg.key) return showSetup();
  const cache = load(LS.cache);
  if (cache && cache.data && cache.url === S.cfg.url) { S.data = cache.data; S.etag = cache.etag; S.pending = cache.pending || []; S.sheetUrl = cache.sheetUrl || null; render(); }
  else screen(`${logoSvg()}<div class="muted">Carico i dati da Google Drive…</div>`);
  await refresh();
}
if ("serviceWorker" in navigator && !TEST && !ART) navigator.serviceWorker.register("sw.js").catch(() => {});
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); S.installEvt = e; if (route().name === "impostazioni") render(); });
window.addEventListener("appinstalled", () => { S.installEvt = null; toast("App installata"); });
start();
