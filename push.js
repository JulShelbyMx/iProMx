// iProMx : abonnement Web Push via Cheezivo, sans demande automatique.
(() => {
  const server = '/.netlify/functions/push-proxy?route='
  const topics = ['ipromx'];
  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const needsInstall = () => (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && !window.matchMedia('(display-mode: standalone)').matches && !navigator.standalone;
  async function api(route, data) {
    const r = await fetch(server + encodeURIComponent(route.replace(/^\//, '')), data ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)} : {});
    if (!r.ok) throw new Error('Serveur de notifications indisponible (' + r.status + ').');
    const result = await r.json();
    if (result.ok === false) throw new Error(result.error || 'Erreur de notification.');
    return result;
  }
  async function registration() { return navigator.serviceWorker.register('/sw.js', {scope:'/'}); }
  function keyBytes(key) {
    const base64 = key.replace(/-/g,'+').replace(/_/g,'/');
    return Uint8Array.from(atob(base64 + '='.repeat((4-base64.length%4)%4)), c => c.charCodeAt(0));
  }
  async function current() {
    if (!supported()) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg ? reg.pushManager.getSubscription() : null;
  }
  function deviceInfo() {
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    const os = ios ? (/iPad/.test(ua) || navigator.platform === 'MacIntel' ? 'iPadOS' : 'iOS')
      : /Android/.test(ua) ? 'Android'
      : /Windows/.test(ua) ? 'Windows'
      : /Mac OS/.test(ua) ? 'macOS'
      : /Linux/.test(ua) ? 'Linux' : 'Inconnu';

    const browser = /Edg|EdgiOS|EdgA/.test(ua) ? 'Edge'
      : /OPR|Opera/.test(ua) ? 'Opera'
      : /Firefox|FxiOS/.test(ua) ? 'Firefox'
      : /Chrome|CriOS/.test(ua) ? 'Chrome'
      : /Safari/.test(ua) ? 'Safari' : 'Inconnu';

    return { os, browser };
  }
  async function subscribe() {
    if (!supported() || needsInstall()) throw new Error('Installez l’application pour activer les notifications.');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Autorisation de notification refusée.');
    const reg = await registration();
    // Attendre l’activation du worker avant de créer l’abonnement.
    await navigator.serviceWorker.ready;
    const vapid = await api('/vapid');
    const key = vapid.publicKey || vapid.public_key || vapid.key || vapid.vapidPublicKey;
    if (!key) throw new Error('Clé publique absente de la réponse du serveur.');
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:keyBytes(key)});
    await api('/subscribe', {subscription:sub.toJSON(), topics, device:deviceInfo()});
  }
  async function unsubscribe() {
    const sub = await current();
    if (!sub) return;
    await api('/unsubscribe', {endpoint:sub.endpoint});
    await sub.unsubscribe();
  }
  window.IPXPush = {subscribe, unsubscribe, current};
  function later() {
    try { localStorage.setItem('ipxPushRemindAt', String(Date.now() + 7 * 86400000)); } catch {}
  }
  async function promptOnHome() {
    if (location.pathname !== '/' && location.pathname !== '/index.html') return;
    if (!supported() || Notification.permission === 'denied') return;
    try {
      if (Number(localStorage.getItem('ipxPushRemindAt') || 0) > Date.now()) return;
      const existing = await current();
      if (existing) {
        await api('/subscribe', {
          subscription: existing.toJSON(),
          topics,
          device: deviceInfo()
        });
        return;
      }
    } catch { return; }
    const dialog = document.createElement('dialog');
    dialog.id = 'ipxPushPrompt';
    dialog.style.cssText = 'background:#181818;color:#fff;border:1px solid #444;border-radius:18px;padding:24px;width:min(380px,calc(100vw - 32px));box-sizing:border-box;font-family:Inter,Arial,sans-serif;box-shadow:0 12px 45px #0008;';
    dialog.innerHTML = `<style>#ipxPushPrompt::backdrop{background:#0009}#ipxPushPrompt button{font:inherit;cursor:pointer;border-radius:10px;padding:12px;border:1px solid #555;color:white;background:#292929}#ipxPushPrompt .ipxYes{background:#b91c1c;border-color:#b91c1c}#ipxPushPrompt button:disabled{opacity:.6;cursor:wait}</style>
      <h2 style="font-size:1.25rem;margin:0 0 10px"><i class="fas fa-bell" aria-hidden="true"></i> Activer les notifications ?</h2>
      <p style="color:#ccc;line-height:1.5;margin:0 0 18px">Recevez les nouveautés et les mises à jour d’iProMx sur cet appareil.</p>
      <p class="ipxMessage" role="status" style="font-size:.85rem;color:#ddd" hidden></p>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" class="ipxYes" style="flex:1">Oui, activer</button><button type="button" class="ipxLater" style="flex:1">Plus tard</button></div>`;
    document.body.appendChild(dialog);
    const yes = dialog.querySelector('.ipxYes'), no = dialog.querySelector('.ipxLater'), msg = dialog.querySelector('.ipxMessage');
    if (needsInstall()) {
      msg.hidden = false; msg.textContent = 'Sur iPhone ou iPad, ajoutez d’abord iProMx à l’écran d’accueil, puis ouvrez l’application.';
      yes.disabled = true;
    }
    const close = () => { dialog.close(); dialog.remove(); };
    no.onclick = () => { later(); close(); };
    dialog.addEventListener('cancel', e => { e.preventDefault(); later(); close(); });
    yes.onclick = async () => {
      yes.disabled = true; no.disabled = true;
      try {
        await subscribe();
        close();
        if (window.toast) window.toast('Notifications activées.', 'success');
      } catch (e) {
        msg.hidden = false; msg.textContent = e.message;
        yes.disabled = Notification.permission === 'denied'; no.disabled = false;
      }
    };
    dialog.showModal();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', promptOnHome, {once:true});
  else promptOnHome();
})();
