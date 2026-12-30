// «أكواد يُمن» on the seller's phone. The key and the clients stay in this
// phone's storage; nothing is ever sent anywhere.
"use strict";
(function () {
  const Core = globalThis.YomnCore;
  const app = document.getElementById("app");
  const KEY = "yomn.key";
  const CLIENTS = "yomn.clients";
  const UNSAVED = "yomn.unsaved";
  const SEALED = "yomn.sealed"; // the key locked with its password, for backups
  const PUBLIC = "yomn.public";
  const SENT = "yomn.publicSent";

  let signingKey = null;
  let clients = [];
  let search = "";
  let made = null; // the code just issued: { clientId, code, expires }
  let editing = null;

  // Every piece of text goes in as text, never as markup.
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) node.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child);
    return node;
  }

  const show = (day) => day.split("-").reverse().join("/");
  const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

  function load() {
    const raw = localStorage.getItem(CLIENTS);
    // A damaged list must not be silently replaced by an empty one.
    clients = raw ? JSON.parse(raw) : [];
  }
  function save() {
    localStorage.setItem(CLIENTS, JSON.stringify(clients));
    localStorage.setItem(UNSAVED, "1");
  }

  function run(action, box) {
    return async (event) => {
      event.preventDefault();
      try {
        await action(event);
      } catch (err) {
        if (box) box.textContent = err.message;
        else alert(err.message);
      }
    };
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = el("textarea", {});
      area.value = text;
      document.body.append(area);
      area.select();
      area.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      area.remove();
      if (!ok) return alert("ما اتنسخش، انسخه بإيدك");
    }
    alert("اتنسخ");
  }

  function whatsapp(client, code, expires) {
    const number = client.phone.startsWith("0") ? "2" + client.phone : client.phone;
    const text = `كود تجديد اشتراك يُمن ERP (${client.name})، ساري حتى ${show(expires)}.\nانسخ الكود كله في «الإعدادات ← الاشتراك»:\n\n${code}`;
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
  }

  function clientForm(client) {
    const error = el("div", { class: "error" });
    const name = el("input", { placeholder: "اسم العميل", value: client?.name });
    const installationId = el("input", { placeholder: "رقم النسخة (من صفحة الاشتراك عنده)", value: client?.installationId, dir: "ltr", autocapitalize: "characters" });
    const phone = el("input", { placeholder: "واتساب العميل (اختياري)", value: client?.phone, inputmode: "tel", dir: "ltr" });
    return el("form", {
      onsubmit: run(() => {
        const cleaned = Core.cleanClient({ name: name.value, installationId: installationId.value, phone: phone.value });
        if (client) Object.assign(client, cleaned);
        else clients.push({ id: crypto.randomUUID(), ...cleaned, history: [] });
        save();
        editing = null;
        render();
      }, error),
    }, name, installationId, phone, error,
      el("div", { class: "row" },
        el("button", { class: "main" }, client ? "حفظ" : "إضافة العميل"),
        client && el("button", { type: "button", onclick: () => { editing = null; render(); } }, "إلغاء")));
  }

  function clientCard(client) {
    if (editing === client.id) return el("div", { class: "card" }, clientForm(client));
    const paid = Core.paidUntil(client);
    const left = paid ? daysBetween(Core.today(), paid) : null;
    const badge = left === null ? el("span", { class: "badge over" }, "لسه ماخدش كود")
      : left < 0 ? el("span", { class: "badge over" }, `خلص من ${-left} يوم`)
      : el("span", { class: left <= 7 ? "badge soon" : "badge" }, `فاضل ${left} يوم`);

    const months = el("input", { type: "number", min: "1", max: "36", value: "1", inputmode: "numeric" });
    const issue = (period) => run(async () => {
      const entry = await Core.issue(signingKey, client, period());
      save();
      made = { clientId: client.id, ...entry };
      render();
    });
    const isNew = made?.clientId === client.id;

    return el("div", { class: "card" },
      el("div", { class: "head" }, el("strong", {}, client.name), badge),
      el("div", { class: "muted" }, "رقم النسخة: ", el("span", { class: "ltr" }, client.installationId),
        paid ? ` · مدفوع لحد ${show(paid)}` : ""),
      el("div", { class: "row", style: "margin-top:10px" }, months, el("span", {}, "شهر"),
        el("button", { class: "main", onclick: issue(() => ({ months: Number(months.value) })) }, "طلّع الكود"),
        el("button", { onclick: issue(() => ({ days: 14 })) }, "تجربة 14 يوم")),
      isNew && el("div", { style: "margin-top:10px" },
        el("div", {}, `الكود ساري لحد ${show(made.expires)}`),
        el("textarea", { class: "code", readonly: true }, made.code),
        el("div", { class: "row" },
          el("button", { onclick: () => copy(made.code) }, "نسخ"),
          el("a", { class: "button main", href: client.phone ? whatsapp(client, made.code, made.expires) : `https://wa.me/?text=${encodeURIComponent(made.code)}`, target: "_blank", rel: "noopener" }, "ابعت واتساب"))),
      el("details", {},
        el("summary", {}, `السجل (${client.history.length}) والتعديل`),
        [...client.history].reverse().map((h) => el("div", { class: "row", style: "margin-top:8px" },
          el("span", { class: "muted", style: "flex:1" }, `${show(h.date)}: ${h.months ? h.months + " شهر" : h.days + " يوم"}، لحد ${show(h.expires)}`),
          el("button", { onclick: () => copy(h.code) }, "نسخ"),
          el("button", { class: "danger", onclick: () => {
            if (!confirm("يتشال من السجل؟ لو الكود وصل للعميل هيفضل شغال عنده.")) return;
            client.history = client.history.filter((x) => x.id !== h.id);
            if (made?.id === h.id) made = null;
            save();
            render();
          } }, "حذف"))),
        el("div", { class: "row", style: "margin-top:12px" },
          el("button", { onclick: () => { editing = client.id; render(); } }, "تعديل بيانات العميل"),
          el("button", { class: "danger", onclick: () => {
            if (!confirm(`مسح ${client.name} وسجله؟`)) return;
            clients = clients.filter((c) => c.id !== client.id);
            save();
            render();
          } }, "مسح العميل"))));
  }

  // ── Backup ─────────────────────────────────────────────────────────────
  async function exportBackup() {
    // The key goes in only locked with its password.
    const text = JSON.stringify({ app: "yomn-codes", date: Core.today(), key: localStorage.getItem(SEALED), publicKey: localStorage.getItem(PUBLIC), clients }, null, 2);
    const file = new File([text], `yomn-backup-${Core.today()}.json`, { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (err) {
        if (err.name === "AbortError") return;
        throw err;
      }
    } else {
      const link = el("a", { href: URL.createObjectURL(file), download: file.name });
      document.body.append(link);
      link.click();
      link.remove();
    }
    localStorage.removeItem(UNSAVED);
    render();
  }

  async function readBackup(file) {
    const backup = JSON.parse(await file.text());
    if (backup.app !== "yomn-codes" || !Array.isArray(backup.clients)) throw new Error("ده مش ملف نسخة احتياطية");
    const list = backup.clients.map((c) => ({ id: String(c.id), ...Core.cleanClient(c), history: Array.isArray(c.history) ? c.history : [] }));
    return { ...backup, clients: list };
  }

  async function restoreClients(file) {
    const backup = await readBackup(file);
    if (!confirm(`هيتحط ${backup.clients.length} عميل بدل اللي موجود دلوقتي. تكمل؟`)) return;
    clients = backup.clients;
    save();
    render();
  }

  async function keepKey(pkcs8, sealed, publicKey) {
    signingKey = await Core.importKey(pkcs8);
    localStorage.setItem(KEY, Core.toBase64(pkcs8));
    localStorage.setItem(SEALED, sealed);
    localStorage.setItem(PUBLIC, publicKey);
    navigator.storage?.persist?.();
  }

  function backupCard() {
    const error = el("div", { class: "error" });
    return el("details", { class: "card" },
      el("summary", {}, "النسخة الاحتياطية"),
      el("p", { class: "muted" }, "فيها العملاء والسجل والمفتاح (مقفول بكلمة السر). احفظها في «الملفات» أو ابعتها لنفسك."),
      el("div", { class: "row" }, el("button", { class: "main", onclick: run(exportBackup, error) }, "خد نسخة دلوقتي")),
      el("p", { class: "muted" }, "استرجاع من ملف:"),
      el("input", { type: "file", accept: ".json,application/json", onchange: run((e) => restoreClients(e.target.files[0]), error) }),
      error,
      el("div", { class: "row", style: "margin-top:14px" },
        el("button", { class: "danger", onclick: () => {
          if (!confirm("يتمسح المفتاح من الموبايل ده؟ من غير ملف النسخة الاحتياطية وكلمة السر مش هيرجع.")) return;
          [KEY, SEALED, PUBLIC, SENT].forEach((name) => localStorage.removeItem(name));
          signingKey = null;
          render();
        } }, "امسح المفتاح من الموبايل")));
  }

  // ── Screens ────────────────────────────────────────────────────────────
  function installHint() {
    return el("div", { class: "card" },
      el("strong", {}, "الأول: ضيف البرنامج على الشاشة الرئيسية"),
      el("ol", {},
        el("li", {}, "دوس زرار المشاركة في سفاري (المربع اللي فيه سهم)."),
        el("li", {}, "اختار Add to Home Screen (إضافة إلى الشاشة الرئيسية)."),
        el("li", {}, "اقفل سفاري وافتح «أكواد يُمن» من الأيقونة.")),
      el("p", { class: "muted" }, "البرنامج على الآيفون بيشتغل من الأيقونة بس، عشان المفتاح يفضل في مكان واحد. لو إنت فاتحه من واتساب أو تطبيق تاني، افتح اللينك في سفاري."));
  }

  // Two ways in: a new key the first time, or the backup file on a new phone.
  function startScreen() {
    const password = () => el("input", { type: "password", placeholder: "كلمة السر", autocomplete: "new-password" });
    const busy = (button, action) => async (event) => {
      button.disabled = true;
      try {
        await action(event);
      } finally {
        button.disabled = false;
      }
    };

    const createError = el("div", { class: "error" });
    const one = password();
    const two = password();
    two.placeholder = "كلمة السر تاني";
    const createButton = el("button", { class: "main" }, "اعمل المفتاح");
    const create = el("form", {
      class: "card",
      onsubmit: run(busy(createButton, async () => {
        createError.textContent = "";
        if (one.value !== two.value) throw new Error("الكلمتين مش زي بعض");
        const made = await Core.generateKey();
        const sealed = await Core.sealKey(made.pkcs8, one.value);
        await keepKey(made.pkcs8, sealed, made.publicKey);
        localStorage.setItem(UNSAVED, "1");
        render();
      }), createError),
    }, el("strong", {}, "أول مرة: اعمل المفتاح بتاعك"),
      el("p", { class: "notice" }, "لو عملت مفتاح قبل كده (هنا أو على جهاز تاني) متعملش جديد. استرجع من النسخة الاحتياطية تحت."),
      el("p", { class: "muted" }, "اختار كلمة سر (8 على الأقل) واكتبها في مكان أمين. هتحتاجها لو غيرت الموبايل."),
      one, two, createError, createButton);

    const restoreError = el("div", { class: "error" });
    const file = el("input", { type: "file", accept: ".json,application/json" });
    const old = password();
    old.autocomplete = "current-password";
    const restoreButton = el("button", {}, "استرجاع");
    const restore = el("details", { class: "card" },
      el("summary", {}, "عندي نسخة احتياطية (موبايل جديد)"),
      el("form", {
        style: "margin-top:10px",
        onsubmit: run(busy(restoreButton, async () => {
          restoreError.textContent = "";
          if (!file.files[0]) throw new Error("اختار ملف النسخة");
          const backup = await readBackup(file.files[0]);
          const pkcs8 = await Core.openKey(backup.key, old.value);
          await keepKey(pkcs8, backup.key, backup.publicKey);
          clients = backup.clients;
          localStorage.setItem(CLIENTS, JSON.stringify(clients));
          localStorage.setItem(SENT, "1");
          render();
        }), restoreError),
      }, file, old, restoreError, restoreButton));

    return [create, restore];
  }

  function publicKeyCard() {
    const sent = localStorage.getItem(SENT);
    return el("details", { class: "card", open: !sent },
      el("summary", {}, "المفتاح العام (لقفل نسخ العملاء)"),
      el("p", { class: "muted" }, "ده مش سر. انسخه وابعته للي بيجهز نسخة العميل."),
      el("textarea", { class: "code", readonly: true, style: "height:60px" }, localStorage.getItem(PUBLIC) || ""),
      el("div", { class: "row" },
        el("button", { class: "main", onclick: () => copy(localStorage.getItem(PUBLIC)) }, "نسخ"),
        !sent && el("button", { onclick: () => { localStorage.setItem(SENT, "1"); render(); } }, "خلاص بعته")));
  }

  function mainScreen() {
    const list = el("div", {});
    const fill = () => list.replaceChildren(...clients.filter((c) => c.name.includes(search) || c.installationId.includes(search.toUpperCase())).map(clientCard));
    fill();
    return [
      localStorage.getItem(UNSAVED) && el("div", { class: "notice" }, "فيه تغييرات لسه ماخدتش منها نسخة احتياطية."),
      clients.length > 1 && el("input", { type: "search", placeholder: "دوّر على عميل", value: search, oninput: (e) => { search = e.target.value; fill(); } }),
      !localStorage.getItem(SENT) && publicKeyCard(),
      list,
      el("details", { class: "card", open: clients.length === 0 }, el("summary", {}, "+ عميل جديد"), el("div", { style: "margin-top:10px" }, clientForm(null))),
      backupCard(),
      localStorage.getItem(SENT) && publicKeyCard(),
    ].filter(Boolean);
  }

  function render() {
    const apple = /iPhone|iPad/.test(navigator.userAgent);
    const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
    // On an iPhone the icon keeps its own storage, apart from Safari's.
    if (apple && !installed && !signingKey) return app.replaceChildren(installHint());
    if (!signingKey) return app.replaceChildren(...startScreen());
    app.replaceChildren(...mainScreen());
  }

  (async () => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    load();
    const saved = localStorage.getItem(KEY);
    if (saved) signingKey = await Core.importKey(Core.fromBase64(saved));
    render();
  })().catch((err) => app.replaceChildren(el("div", { class: "card error" }, `البرنامج ما فتحش: ${err.message}`)));
})();
