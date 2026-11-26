import { gameStorage } from "./storage.js";
export function installCloud({ save, notify, replaceState, pause }) {
  const wrap = document.createElement("div");
  wrap.className = "cloudtools";
  wrap.innerHTML =
    '<span id="cloudstatus">戰役存檔：本機</span><button id="cloudsave">上傳存檔</button><button id="cloudload">載入雲端</button>';
  document.querySelector(".logistics").append(wrap);
  const status = wrap.querySelector("span");
  let revision = 0,
    ready = false,
    enabled = false,
    busy = false;
  let remote = null,
    owner = null;
  const style = document.createElement("style");
  style.textContent =
    ".cloudtools{position:absolute;bottom:6px;left:50%;transform:translateX(-50%);display:flex;gap:10px;align-items:center;font-size:11px;z-index:2}.cloudtools button{font-size:11px;border:0;padding:5px;color:#d1ddc4}.cloudtools span{color:#b6c6b4}@media(max-width:900px){.cloudtools{bottom:86px;left:auto;right:22px;transform:none;background:#142326e8;padding:4px}.cloudtools span{display:none}}@media(max-width:560px){.cloudtools{bottom:40px;right:15px;z-index:3}.cloudtools button{font-size:11px}}.gallerymode .cloudtools{display:none}";
  document.head.append(style);
  async function api(method = "GET", body) {
    const r = await fetch("/api/war-clash/save", {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-City-Client": "bayfront",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data;
    try {
      data = await r.json();
    } catch {
      throw Error("目前為本機預覽，雲端功能於正式大廳提供。");
    }
    if (!r.ok)
      throw Object.assign(Error(data.message || "同步失敗"), {
        status: r.status,
      });
    return data;
  }
  async function upload(manual = false) {
    if (busy || !ready) return;
    if (!manual && !enabled) return;
    busy = true;
    try {
      save();
      const state = JSON.parse(gameStorage.getItem("warclash-save"));
      const data = await api("PUT", { revision, state });
      revision = data.revision;
      enabled = true;
      gameStorage.setItem(
        "warclash-cloud-sync",
        JSON.stringify({ owner, revision }),
      );
      status.textContent = "雲端同步完成";
      if (manual) notify("戰役存檔已上傳，可於其他裝置登入大廳後載入。");
    } catch (e) {
      enabled = false;
      status.textContent = "本機已存 · 雲端未同步";
      if (manual) notify(e.message);
    } finally {
      busy = false;
    }
  }
  wrap.querySelector("#cloudsave").onclick = async () => {
    if (!ready) {
      try {
        const d = await api();
        remote = d.save;
        owner = d.owner;
        revision = remote?.revision ?? 0;
        ready = true;
      } catch (e) {
        return notify(e.message);
      }
    }
    if (remote && !enabled) {
      const old = pause(true),
        dialog = document.createElement("dialog");
      dialog.innerHTML =
        "<h2>取代雲端戰役？</h2><p>雲端已有一份戰役。上傳會以這台裝置的進度取代它；你也可以取消後選擇「載入雲端」。</p><div><button data-cancel>取消</button><button data-confirm>確認上傳本機進度</button></div>";
      dialog.style.cssText =
        "background:#193035;color:#e5ecd3;border:1px solid #bfd69380;padding:28px;max-width:min(90vw,440px);font:14px sans-serif";
      dialog.querySelector("p").style.cssText = "line-height:1.8;color:#c7d6cd";
      dialog
        .querySelectorAll("button")
        .forEach((b) => (b.style.cssText = "padding:10px;margin:5px"));
      document.body.append(dialog);
      dialog.addEventListener(
        "close",
        () => {
          pause(old);
          dialog.remove();
        },
        { once: true },
      );
      dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
      dialog.querySelector("[data-confirm]").onclick = async () => {
        dialog.close();
        await upload(true);
      };
      dialog.showModal();
      return;
    }
    upload(true);
  };
  wrap.querySelector("#cloudload").onclick = async () => {
    if (busy) return;
    busy = true;
    try {
      const d = await api();
      if (!d.save) return notify("此帳號尚未上傳 War Clash 戰役。");
      gameStorage.setItem(
        "warclash-cloud-sync",
        JSON.stringify({ owner: d.owner, revision: d.save.revision }),
      );
      replaceState(d.save.state);
    } catch (e) {
      notify(e.message);
    } finally {
      busy = false;
    }
  };
  api()
    .then((d) => {
      owner = d.owner;
      remote = d.save;
      revision = remote?.revision ?? 0;
      ready = true;
      let tag;
      try {
        tag = JSON.parse(gameStorage.getItem("warclash-cloud-sync"));
      } catch {}
      enabled = !remote || (tag?.owner === owner && tag?.revision === revision);
      status.textContent =
        remote && !enabled ? "雲端戰役可載入" : "已登入 · 自動同步開啟";
    })
    .catch(() => {
      status.textContent = "本機存檔 · 登入可上傳";
    });
  setInterval(() => upload(false), 30000);
}
