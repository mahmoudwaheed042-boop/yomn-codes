// «أكواد يُمن» on the seller's phone. The key and the clients stay in this
// phone's storage; nothing is ever sent anywhere.
"use strict";
(function () {
  const Core = globalThis.YomnCore;
  const app = document.getElementById("app");
  const KEY = "yomn.key";
  const CLIENTS = "yomn.clients";
  const UNSAVED = "yomn.unsaved";

  let signingKey = null;
  let clients = [];
  let search = "";
  let made = null; // the code just issued: { clientId, code, expires }
  let editing = null;
  let inBrowser = false;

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
    const text = JSON.stringify({ app: "yomn-codes", date: Core.today(), clients }, null, 2);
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

  async function restoreBackup(file) {
    const backup = JSON.parse(await file.text());
    if (backup.app !== "yomn-codes" || !Array.isArray(backup.clients)) throw new Error("ده مش ملف نسخة احتياطية");
    const restored = backup.clients.map((c) => ({ id: String(c.id), ...Core.cleanClient(c), history: Array.isArray(c.history) ? c.history : [] }));
    if (!confirm(`هيتحط ${restored.length} عميل بدل اللي موجود دلوقتي. تكمل؟`)) return;
    clients = restored;
    save();
    render();
  }

  function backupCard() {
    const error = el("div", { class: "error" });
    return el("details", { class: "card" },
      el("summary", {}, "النسخة الاحتياطية"),
      el("p", { class: "muted" }, "فيها العملاء والسجل بس. احفظها في «الملفات» أو ابعتها لنفسك."),
      el("div", { class: "row" }, el("button", { class: "main", onclick: run(exportBackup, error) }, "خد نسخة دلوقتي")),
      el("p", { class: "muted" }, "استرجاع من ملف:"),
      el("input", { type: "file", accept: ".json,application/json", onchange: run((e) => restoreBackup(e.target.files[0]), error) }),
      error,
      el("div", { class: "row", style: "margin-top:14px" },
        el("button", { class: "danger", onclick: () => {
          if (!confirm("يتمسح المفتاح من الموبايل ده؟ هتحتاج تنقله من اللاب تاني عشان تطلع أكواد.")) return;
          localStorage.removeItem(KEY);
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
      el("button", { onclick: () => { inBrowser = true; render(); } }, "كمّل من هنا"));
  }

  function keyForm() {
    const error = el("div", { class: "error" });
    const sealed = el("textarea", { class: "code", placeholder: "الصق نص المفتاح هنا" });
    const password = el("input", { type: "password", placeholder: "كلمة السر اللي كتبتها على اللاب", autocomplete: "off" });
    const button = el("button", { class: "main" }, "تفعيل البرنامج");
    return el("form", {
      class: "card",
      onsubmit: run(async () => {
        error.textContent = "";
        button.disabled = true;
        try {
          const pkcs8 = await Core.openKey(sealed.value, password.value);
          signingKey = await Core.importKey(pkcs8);
          localStorage.setItem(KEY, Core.toBase64(pkcs8));
          navigator.storage?.persist?.();
          render();
        } finally {
          button.disabled = false;
        }
      }, error),
    }, el("p", {}, "المفتاح بتطلعه من اللاب: افتح «مفتاح يُمن للموبايل» من سطح المكتب، وابعت النص لنفسك على واتساب، وانسخه هنا."), sealed, password, error, button);
  }

  function mainScreen() {
    const list = el("div", {});
    const fill = () => list.replaceChildren(...clients.filter((c) => c.name.includes(search) || c.installationId.includes(search.toUpperCase())).map(clientCard));
    fill();
    return [
      clients.length > 0 && localStorage.getItem(UNSAVED) && el("div", { class: "notice" }, "فيه تغييرات لسه ماخدتش منها نسخة احتياطية."),
      clients.length > 1 && el("input", { type: "search", placeholder: "دوّر على عميل", value: search, oninput: (e) => { search = e.target.value; fill(); } }),
      list,
      el("details", { class: "card", open: clients.length === 0 }, el("summary", {}, "+ عميل جديد"), el("div", { style: "margin-top:10px" }, clientForm(null))),
      backupCard(),
    ].filter(Boolean);
  }

  function render() {
    const apple = /iPhone|iPad/.test(navigator.userAgent);
    const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
    // On an iPhone the icon keeps its own storage, apart from Safari's.
    if (apple && !installed && !inBrowser && !signingKey) return app.replaceChildren(installHint());
    if (!signingKey) return app.replaceChildren(keyForm());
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
