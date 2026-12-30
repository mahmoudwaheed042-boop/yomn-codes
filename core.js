// The logic of «أكواد يُمن»: signing codes, the clients' dates and the locked
// copy of the key. Used by the phone app (app.js) and the program's tests. There is no key or client data in these files.
(function () {
  "use strict";
  const PREFIX = "YOMN1";
  const KEY_PREFIX = "YOMNKEY1";
  const ROUNDS = 600000;
  const encoder = new TextEncoder();

  const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const toBase64Url = (bytes) => toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const fromBase64 = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

  // The private key, in PKCS#8 form.
  const importKey = (pkcs8) => crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);

  // Made once, on the seller's phone. The public half is what a client's copy
  // checks codes with; it is not a secret.
  async function generateKey() {
    const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    return {
      pkcs8: new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)),
      publicKey: toBase64(await crypto.subtle.exportKey("spki", pair.publicKey)),
    };
  }

  async function signCode(key, payload) {
    const body = `${PREFIX}.${toBase64Url(encoder.encode(JSON.stringify(payload)))}`;
    const signature = await crypto.subtle.sign({ name: "Ed25519" }, key, encoder.encode(body));
    return `${body}.${toBase64Url(signature)}`;
  }

  async function passwordKey(password, salt, use) {
    const base = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ROUNDS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, [use]);
  }

  // The key locked with a password, safe to send to oneself in a chat.
  async function sealKey(pkcs8, password) {
    if (String(password).length < 8) throw new Error("كلمة السر 8 حروف أو أرقام على الأقل");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await passwordKey(password, salt, "encrypt"), pkcs8);
    return [KEY_PREFIX, toBase64Url(salt), toBase64Url(iv), toBase64Url(data)].join(".");
  }

  async function openKey(sealed, password) {
    const [prefix, salt, iv, data] = String(sealed).replace(/\s+/g, "").split(".");
    if (prefix !== KEY_PREFIX || !data) throw new Error("النسخة دي مافيهاش المفتاح");
    try {
      const key = await passwordKey(password, fromBase64(salt), "decrypt");
      return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, key, fromBase64(data)));
    } catch {
      throw new Error("كلمة السر غلط أو النص ناقص");
    }
  }

  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

  // Months keep the day of the month (31 January + 1 = the last day of February).
  function addPeriod(from, { months = 0, days = 0 }) {
    const [y, m, d] = from.split("-").map(Number);
    const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last) + days)).toISOString().slice(0, 10);
  }

  const INSTALLATION = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

  function cleanClient({ name, installationId, phone }) {
    const client = {
      name: String(name ?? "").trim(),
      installationId: String(installationId ?? "").trim().toUpperCase(),
      phone: String(phone ?? "").replace(/[^\d]/g, ""),
    };
    if (!client.name) throw new Error("اكتب اسم العميل");
    if (!INSTALLATION.test(client.installationId)) throw new Error("رقم النسخة شكله كده: ABCD-2345");
    return client;
  }

  // Paid until: the latest of the codes still in the history.
  const paidUntil = (client) => client.history.map((h) => h.expires).sort().pop() ?? null;

  // A renewal is added after the days already paid; a lapsed one starts today.
  async function issue(key, client, { months = 0, days = 0 }, on = today()) {
    months = Number(months) || 0;
    days = Number(days) || 0;
    if (!Number.isInteger(months) || !Number.isInteger(days) || months < 0 || days < 0 || months + days === 0 || months > 36 || days > 90) {
      throw new Error("المدة: من 1 لـ36 شهر، أو من 1 لـ90 يوم");
    }
    const current = paidUntil(client);
    const expires = addPeriod(current && current > on ? current : on, { months, days });
    const code = await signCode(key, { i: client.installationId, e: expires, d: on });
    const entry = { id: crypto.randomUUID(), date: on, months, days, expires, code };
    client.history.push(entry);
    return entry;
  }

  const Core = { fromBase64, toBase64, generateKey, importKey, signCode, sealKey, openKey, today, addPeriod, cleanClient, paidUntil, issue };
  if (typeof module === "object" && module.exports) module.exports = Core;
  else globalThis.YomnCore = Core;
})();
