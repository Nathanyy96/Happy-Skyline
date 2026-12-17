import { MAX_CAMPAIGN_BYTES, readCampaignFile } from "./campaign-file.js";
import { gameStorage } from "./storage.js";
export function installCloud({ save, notify, replaceState, pause, confirmInGame }) {
  const wrap = document.createElement("div");
  wrap.className = "cloudtools";
  wrap.innerHTML =
    '<span id="cloudstatus">戰役存檔：本機</span><button id="cloudsave">上傳存檔</button><button id="cloudload">載入雲端</button><button id="exportcampaign">匯出備份</button><button id="importcampaign">還原備份</button>';
  document.querySelector(".logistics").append(wrap);
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.hidden = true;
  wrap.append(input);
  wrap.querySelector("#exportcampaign").onclick = () => {
    save();
    try {
      const campaign = JSON.parse(gameStorage.getItem("warclash-save"));
      const data = JSON.stringify({ format: "war-clash-campaign", version: 1, campaign });
      readCampaignFile(data);
      const dialog = document.createElement("dialog");
      dialog.setAttribute("aria-labelledby", "campaign-download-title");
      dialog.innerHTML = `<h2 id="campaign-download-title">戰役備份已準備好</h2>
        <p>將 JSON 檔保存在你能取用的位置。換機後可用「還原備份」載入。</p>
        <a class="primary" download="war-clash-campaign.json">下載目前戰役</a>
        <p id="previous-campaign" hidden><a download="war-clash-previous-campaign.json">下載上次還原前的戰役</a></p>
        <form method="dialog"><button>關閉</button></form>`;
      const objectUrls = [];
      function prepareLink(link, json) {
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        objectUrls.push(url);
        link.href = url;
      }
      prepareLink(dialog.querySelector("a"), data);
      const previous = dialog.querySelector("#previous-campaign");
      try {
        const campaign = JSON.parse(gameStorage.getItem("warclash-local-before-cloud"));
        const json = JSON.stringify({ format: "war-clash-campaign", version: 1, campaign });
        readCampaignFile(json);
        prepareLink(previous.querySelector("a"), json);
        previous.hidden = false;
      } catch {
        // A new campaign has no previous restore to offer.
      }
      document.body.append(dialog);
      const wasPaused = pause(true);
      dialog.addEventListener("close", () => {
        pause(wasPaused);
        dialog.remove();
        // Give the browser time to read the blob if the player closes immediately.
        setTimeout(() => objectUrls.forEach((url) => URL.revokeObjectURL(url)), 30000);
      }, { once: true });
      dialog.showModal();
    } catch {
      notify("目前的戰役無法匯出。");
    }
  };
  wrap.querySelector("#importcampaign").onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    try {
      if (file.size > MAX_CAMPAIGN_BYTES) throw Error("備份檔超過 2 MiB。");
      const state = readCampaignFile(await file.text());
      confirmInGame("還原戰役備份", "此備份會取代目前的本機戰役。遊戲會先保留原本的戰役副本。",
        "確認還原", () => replaceState(state, () => gameStorage.removeItem("warclash-cloud-sync")));
    } catch (error) {
      notify("無法還原備份。 " + error.message);
    }
  };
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
  const selfTest = ["localhost", "127.0.0.1"].includes(globalThis.location?.hostname) &&
    new URLSearchParams(globalThis.location.search).has("selftest");
  if (selfTest || new URL("./", import.meta.url).pathname === "/") {
    wrap.querySelector("#cloudsave").hidden = true;
    wrap.querySelector("#cloudload").hidden = true;
    return;
  }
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
  const incompatibleMessage = "此版本無法讀取雲端戰役。雲端原檔與本機進度都已保留，請使用相容版本載入。";
  let incompatible = false;
  function inspectRemote(data) {
    owner = data.owner;
    remote = data.save;
    revision = remote?.revision ?? 0;
    ready = true;
    incompatible = false;
    if (!remote) return null;
    try {
      readCampaignFile(JSON.stringify({
        format: "war-clash-campaign", version: 1, campaign: remote.state,
      }));
      // 僅驗證相容性；保留既有雲端還原的所有合法欄位。
      return remote.state;
    } catch {
      incompatible = true;
      enabled = false;
      status.textContent = "雲端戰役與此版本不相容 · 已保留原檔";
      return null;
    }
  }
  async function upload(manual = false) {
    if (busy || !ready) return;
    if (incompatible || (!manual && !enabled)) return;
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
        inspectRemote(d);
      } catch (e) {
        return notify(e.message);
      }
    }
    if (incompatible) return notify(incompatibleMessage);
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
      enabled = false;
      const state = inspectRemote(d);
      if (incompatible) return notify(incompatibleMessage);
      if (!state) return notify("此帳號尚未上傳 War Clash 戰役。");
      replaceState(state, () => gameStorage.setItem(
        "warclash-cloud-sync",
        JSON.stringify({ owner: d.owner, revision: d.save.revision }),
      ));
    } catch (e) {
      notify(e.message);
    } finally {
      busy = false;
    }
  };
  api()
    .then((d) => {
      inspectRemote(d);
      if (incompatible) return;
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
