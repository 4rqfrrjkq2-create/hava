'use strict';
(() => {
  const revealRain = () => {
    if (location.hash !== '#rain') return;
    const rain = document.getElementById('rain');
    rain.open = true;
    if (!document.getElementById('forecast').hidden) rain.scrollIntoView({block:'start'});
  };
  addEventListener('hashchange', revealRain);
  if (location.hash === '#rain') {
    new MutationObserver((_, observer) => {
      if (document.getElementById('forecast').hidden) return;
      revealRain(); observer.disconnect();
    }).observe(document.getElementById('forecast'), {attributes:true, attributeFilter:['hidden']});
    revealRain();
  }
  if (!(matchMedia('(display-mode: standalone)').matches || navigator.standalone === true)) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !crypto.subtle) return;
  const btn = document.getElementById('push-enable'), status = document.getElementById('push-status');
  const clear = () => { if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); };
  clear();
  addEventListener('pageshow', clear);
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')), c => c.charCodeAt(0));
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
  const encoded = value => new TextEncoder().encode(value);
  const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => setTimeout(reject, 10000))]);
  let registration;
  function prepare() {
    if (!registration) registration = navigator.serviceWorker.register('./sw.js').then(ready).catch(error => {registration = null; throw error;});
    return registration;
  }
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.type !== 'hava-rain') return;
    location.hash = 'rain'; revealRain(); clear();
  });
  let busy = false, lastPublished = 0;
  async function enroll(report) {
    if (busy) return;
    busy = true;
    btn.disabled = true;
    try {
      const r = await fetch('./push-public.json', {cache:'no-cache', signal:AbortSignal.timeout(9000)});
      if (!r.ok) throw Error('config');
      const cfg = await r.json();
      if (!/^https:\/\/ntfy\.adminforge\.de\/hava-[0-9a-f]{40}$/.test(cfg.relay)) throw Error('relay');
      const reg = await prepare();
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:bytes(cfg.vapidKey)});
      const pubKey = await crypto.subtle.importKey('spki', bytes(cfg.enrollmentKey), {name:'RSA-OAEP', hash:'SHA-256'}, false, ['encrypt']);
      const rawKey = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
      const aes = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
      const [key, body] = await Promise.all([
        crypto.subtle.encrypt({name:'RSA-OAEP'}, pubKey, rawKey),
        crypto.subtle.encrypt({name:'AES-GCM', iv}, aes, encoded(JSON.stringify(sub.toJSON())))
      ]);
      const response = await fetch(cfg.relay, {method:'POST', headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify({v:1,key:b64(key),iv:b64(iv),body:b64(body)}), credentials:'omit', referrerPolicy:'no-referrer',
        redirect:'error', signal:AbortSignal.timeout(9000)});
      if (!response.ok) throw Error('registration');
      lastPublished = Date.now();
      btn.hidden = true;
      if (report) {
        status.textContent = 'Uyarı açıldı. İlk bildirim 15 dakika içinde gelir.';
        status.hidden = false;
      } else {
        status.hidden = true;
      }
    } catch (_) {
      if (report || !lastPublished) {
        status.textContent = 'Uyarı kaydı tamamlanamadı. Tekrar deneyebilirsin.';
        status.hidden = false;
        btn.textContent = 'Uyarı kaydını tekrar dene';
        btn.hidden = false;
      }
    } finally {busy = false; btn.disabled = false;}
  }
  if (Notification.permission === 'denied') return;
  prepare().catch(() => {});
  if (Notification.permission === 'granted') enroll(false);
  else btn.hidden = false;
  btn.addEventListener('click', async () => {
    if (busy) return;
    let permission = Notification.permission;
    try {if (permission === 'default') permission = await Notification.requestPermission();} catch (_) {return;}
    if (permission === 'granted') await enroll(true);
    else if (permission === 'denied') btn.hidden = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    clear();
    if (Notification.permission === 'granted' && Date.now() - lastPublished > 300000) enroll(false);
  });
})();
