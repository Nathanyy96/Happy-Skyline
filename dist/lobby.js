'use strict';
(()=>{
  const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const games = [
    { id: "bayfront", title: "灣岸市", subtitle: "城市經營", description: "在港灣規劃交通、住宅與產業。兩種模式共用城市進度。",
      actions: [["城市模式", "/game.html?mode=city"], ["戰爭模式", "/game.html?mode=war"]] },
    { id: "animal", title: "Whole Different Animal", subtitle: "生態探索", description: "探索棲地、觀察野生動物，體驗不同物種在世界中的生活。",
      actions: [["開始遊戲", "/animals/"]] },
    { id: "mistvale", title: "霧嶺遠征", subtitle: "村莊經營", description: "在霧谷建造村莊、採集資源，為聚落準備防禦。",
      actions: [["開始遊戲", "/village/"]] },
    { id: "war-clash", title: "War Clash", subtitle: "即時策略", description: "指揮陸海空軍，在 60 城戰役中偵查、整補與攻城。",
      actions: [["開始遊戲", "/war-clash/"]] },
  ];
  const grid = $("#game-grid");
  $("#game-count").textContent = `${games.length} 款遊戲`;
  grid.innerHTML = games.map((game, index) => `
    <article class="game-card game-card--${game.id}">
      <div class="game-art">
        <img src="/assets/library/${game.id}-512.webp"
          srcset="/assets/library/${game.id}-256.webp 256w, /assets/library/${game.id}-512.webp 512w"
          sizes="(max-width: 520px) 128px, (max-width: 900px) 45vw, 23vw"
          alt="" width="512" height="512" loading="${index < 2 || matchMedia("(min-width: 901px)").matches ? "eager" : "lazy"}" decoding="async">
      </div>
      <div class="game-content">
        <p class="game-kicker">${esc(game.subtitle)}</p>
        <h3 class="game-title">${esc(game.title)}</h3>
        <p class="game-description">${esc(game.description)}</p>
        <div class="game-actions">${game.actions.map(([label, href], position) => `
          <a class="button${position ? " button-quiet" : ""}" href="${href}"
            aria-label="${esc(game.title)} · ${esc(label)}">${esc(label)}</a>`).join("")}</div>
      </div>
    </article>`).join("");
  grid.querySelectorAll("img").forEach((img) => img.addEventListener("error", () => { img.hidden = true; }, { once: true }));
  let user=null,busy=false,accountRevision=0;
  async function api(path,method='GET',body){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json','X-City-Client':'bayfront'},body:body===undefined?undefined:JSON.stringify(body)}),t=await r.text();let v;try{v=JSON.parse(t)}catch{throw Error('連線失敗，請確認遊戲伺服器仍在執行')}if(!r.ok)throw Error(v.message||'連線失敗');return v}
  function message(v){$('#message').textContent=v||''}
  async function action(fn){if(busy)return;busy=true;try{await fn()}catch(e){message(e.message)}finally{busy=false}}
  function auth(u){user=u;accountRevision++;$('#login').hidden=!!u;$('#choices').hidden=false;$('#logout').hidden=!u;$('#saves-refresh').hidden=!u;$('#multiplayer-panel').hidden=!u;$('#account').textContent=u?'已登入：'+u.name:'尚未登入';showLocalBackup();loadSaves()}
  function fmtBytes(n){n=+n||0;return n>1048576?(n/1048576).toFixed(2)+' MiB':(n/1024).toFixed(1)+' KiB'}
  function fmtTime(t){try{return new Date(t).toLocaleString('zh-TW')}catch{return ''}}
  async function loadSaves(){const revision=accountRevision;const box=$('#saves');if(!box)return;if(!user){box.setAttribute('aria-busy','false');box.innerHTML='<p>登入後可在此看到帳號存檔，並直接繼續遊玩。</p>';return}box.setAttribute('aria-busy','true');box.innerHTML='<p>正在讀取存檔…</p>';try{const saves=await api('/me/saves');if(revision!==accountRevision)return;box.innerHTML=saves.length?saves.map(s=>'<div><span>'+esc(s.title||'未命名城市')+'<small>'+esc(fmtTime(s.updated))+' · '+esc(fmtBytes(s.bytes))+(s.kind==='auto'?' · 自動備份':'')+'</small></span><a class="button" href="/game.html?save='+encodeURIComponent(s.id)+'">繼續遊玩</a></div>').join(''):'<p>帳號還沒有存檔。進入灣岸市後按「儲存」建立第一份帳號存檔。</p>'}catch(e){if(revision!==accountRevision)return;box.innerHTML='<p>存檔讀取失敗：'+esc(e.message)+'</p>'}finally{if(revision===accountRevision)box.setAttribute('aria-busy','false')}}
  async function showLocalBackup(){const box=$('#local-backup');if(!box)return;try{const raw=await BayfrontSaves.getWorkingBackup().catch(()=>null)||localStorage.getItem('bayfront-city');box.innerHTML=raw?'<p>這台裝置保留著灣岸市工作存檔（'+esc(fmtBytes(raw.length))+'）。</p>':'<p>此瀏覽器沒有灣岸市工作存檔。新遊戲仍可直接開始。</p>'}catch{box.innerHTML='<p>目前無法讀取本機備份狀態。</p>'}}
  async function refresh(){if(!user||document.hidden)return;const revision=accountRevision;try{const data=await api('/lobby/heartbeat','POST',{});if(revision!==accountRevision)return;$('#players').innerHTML=data.online.length?data.online.map(p=>'<div><span>'+esc(p.name)+(p.inMatch?' · 對局中':' · 在線')+'</span><button data-invite="'+esc(p.id)+'" '+(p.inMatch||data.match?'disabled':'')+'>邀請</button></div>').join(''):'<p>目前沒有其他線上玩家</p>';$('#invitations').innerHTML=data.invites.map(i=>'<div><span>'+esc(i.senderName)+' 邀請你配對</span><span><button data-accept="'+esc(i.id)+'">接受</button> <button data-decline="'+esc(i.id)+'" class="button-quiet">拒絕</button></span></div>').join('');$('#match').innerHTML=data.match?'<div><span>已與 '+esc(data.match.opponent?.name)+' 配對 · '+(data.match.side==='left'?'左側':'右側')+(data.match.paused?' · 等待雙方進入':' · 雙方在線')+'</span><span><a class="button" href="/game.html?match='+encodeURIComponent(data.match.id)+'">進入城市測試</a> <button data-close="'+esc(data.match.id)+'" class="button-quiet">結束配對</button></span></div>':''}catch(e){if(revision===accountRevision)message('大廳連線中斷：'+e.message)}}
  $('#login-form').onsubmit=e=>{e.preventDefault();action(async()=>{const r=await api('/session/login','POST',{name:$('#name').value,password:$('#password').value});auth(r.user);$('#password').value='';message('登入完成');await refresh()})};
  $('#logout').onclick=()=>action(async()=>{await api('/session/logout','POST',{});auth(null);message('已登出')});
  $('#choices').onclick=e=>{const b=e.target.closest('button');if(!b)return;action(async()=>{if(b.dataset.invite){await api('/lobby/invites','POST',{recipientId:b.dataset.invite});message('已送出邀請')}else if(b.dataset.accept){await api('/lobby/invites/'+b.dataset.accept+'/accept','POST',{});message('已配對；可以進入雙人戰役測試')}else if(b.dataset.decline){await api('/lobby/invites/'+b.dataset.decline+'/decline','POST',{});message('已拒絕邀請')}else if(b.dataset.close){await api('/matches/'+b.dataset.close+'/close','POST',{});message('已結束配對')}await refresh()})};
  $('#saves-refresh').onclick=e=>{e.stopPropagation();action(loadSaves)};
  api('/session').then(r=>{auth(r.user);return refresh()}).catch(e=>{auth(null);$('#choices').hidden=false;message('無法連接伺服器，已切換為本機模式。灣岸市與其他遊戲入口仍可使用。 '+e.message)});
  setInterval(refresh,5000);
})();
