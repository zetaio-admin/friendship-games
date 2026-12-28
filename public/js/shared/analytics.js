// Lightweight, cookie-free, first-party Whisoo visitor & journey tracker.
// Also lazily loads any optional external analytics provider configured in .env
// (GA4, Cloudflare Web Analytics, Plausible, Umami, PostHog — auto-disabled on staging).

(function () {
  if (typeof window === 'undefined' || !document) return;
  const pathname = String(location.pathname || '/');
  // Never track admin console visits
  if (pathname.startsWith('/admin') || document.getElementById('dash-app')?.dataset?.admin) return;

  const SID_KEY = 'whisoo_sid';
  const UTM_KEY = 'whisoo_utm';

  function getSessionId() {
    try {
      let sid = sessionStorage.getItem(SID_KEY);
      if (!sid) {
        const rand = (crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 18);
        sid = 's_' + rand;
        sessionStorage.setItem(SID_KEY, sid);
      }
      return sid;
    } catch {
      return 's_' + Math.random().toString(36).slice(2, 12);
    }
  }

  function getUtms() {
    try {
      const sp = new URLSearchParams(location.search);
      const fresh = {
        utmSource: (sp.get('utm_source') || sp.get('ref') || '').trim().slice(0, 60),
        utmMedium: (sp.get('utm_medium') || '').trim().slice(0, 60),
        utmCampaign: (sp.get('utm_campaign') || '').trim().slice(0, 80),
      };
      if (fresh.utmSource || fresh.utmMedium || fresh.utmCampaign) {
        sessionStorage.setItem(UTM_KEY, JSON.stringify(fresh));
        return fresh;
      }
      const saved = sessionStorage.getItem(UTM_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return { utmSource: '', utmMedium: '', utmCampaign: '' };
  }

  function currentTheme() {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  }

  function send(event, target = '', meta = '') {
    try {
      const utm = getUtms();
      const payload = JSON.stringify({
        event,
        path: location.pathname || '/',
        target: String(target || '').slice(0, 100),
        referrer: document.referrer || '',
        utmSource: utm.utmSource || '',
        utmMedium: utm.utmMedium || '',
        utmCampaign: utm.utmCampaign || '',
        sessionId: getSessionId(),
        theme: currentTheme(),
        meta: meta || '',
      });
      if (navigator.sendBeacon) {
        const blob = new Blob([payload], { type: 'application/json' });
        if (navigator.sendBeacon('/api/analytics/event', blob)) return;
      }
      fetch('/api/analytics/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }

  window.__whisooSid = getSessionId;
  window.__whisooTrack = send;

  // 1. Page view on load
  send('page_view');

  // 2. 50% scroll engagement (once per page load)
  let scrolled50 = false;
  window.addEventListener(
    'scroll',
    () => {
      if (scrolled50) return;
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      if (docH > 260 && window.scrollY / docH >= 0.5) {
        scrolled50 = true;
        send('scroll_50');
      }
    },
    { passive: true },
  );

  // 3. Delegated high-signal journey click tracking
  let simTracked = false;
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target?.closest?.(
        '[data-open-trial],[data-buy-plan],[data-open-demo],[data-game-id],[data-sim-channel],[data-sim-action],#btn-auction-hold,[data-app-href],[data-theme-toggle]',
      );
      if (!el) return;
      if (el.hasAttribute('data-open-trial')) send('trial_open', el.id || 'cta');
      else if (el.hasAttribute('data-buy-plan')) send('buy_click', el.getAttribute('data-buy-plan') || 'pass');
      else if (el.hasAttribute('data-open-demo')) send('demo_open', el.getAttribute('data-open-demo') || '0');
      else if (el.hasAttribute('data-game-id')) send('game_select', el.getAttribute('data-game-id') || '');
      else if (el.hasAttribute('data-sim-channel')) send('sim_interact', el.getAttribute('data-sim-channel') || 'channel');
      else if (el.hasAttribute('data-sim-action')) send('sim_interact', el.getAttribute('data-sim-action') || 'play');
      else if (el.id === 'btn-auction-hold' && !simTracked) {
        simTracked = true;
        send('sim_interact', 'auction-bid');
      } else if (el.hasAttribute('data-app-href')) {
        const href = el.getAttribute('data-app-href') || '';
        if (href.startsWith('/host')) send('cta_host', href);
        else if (href.startsWith('/play')) send('cta_join', href);
      } else if (el.hasAttribute('data-theme-toggle')) {
        // Record the theme switched TO (wait a microtask after theme.js flips it)
        setTimeout(() => send('theme_toggle', currentTheme()), 30);
      }
    },
    { passive: true },
  );

  // 4. Optional external analytics auto-loader (driven by server .env; disabled on staging)
  function injectScript(src, attrs = {}) {
    const s = document.createElement('script');
    s.async = true;
    s.src = src;
    for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
    document.head.appendChild(s);
  }

  fetch('/api/analytics/config')
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      const p = cfg?.providers;
      if (!p) return;
      if (p.cloudflare) {
        injectScript('https://static.cloudflareinsights.com/beacon.min.js', {
          'data-cf-beacon': JSON.stringify({ token: p.cloudflare }),
        });
      }
      if (p.plausible) {
        injectScript('https://plausible.io/js/script.js', { 'data-domain': p.plausible });
      }
      if (p.umami?.scriptUrl && p.umami?.websiteId) {
        injectScript(p.umami.scriptUrl, { 'data-website-id': p.umami.websiteId });
      }
      if (p.ga4) {
        injectScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(p.ga4)}`);
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () {
          window.dataLayer.push(arguments);
        };
        window.gtag('js', new Date());
        window.gtag('config', p.ga4, { anonymize_ip: true });
      }
      if (p.posthog?.key) {
        !(function (t, e) {
          var o, n, p2, r;
          e.__SV ||
            ((window.posthog = e),
            (e._i = []),
            (e.init = function (i, s, a) {
              function g(t2, e2) {
                var o2 = e2.split('.');
                2 == o2.length && ((t2 = t2[o2[0]]), (e2 = o2[1])),
                  (t2[e2] = function () {
                    t2.push([e2].concat(Array.prototype.slice.call(arguments, 0)));
                  });
              }
              ((p2 = t.createElement('script')).type = 'text/javascript'),
                (p2.async = !0),
                (p2.src = s.api_host.replace('.i.posthog.com', '-assets.i.posthog.com') + '/static/array.js'),
                (r = t.getElementsByTagName('script')[0]).parentNode.insertBefore(p2, r);
              var u = e;
              for (void 0 !== a ? (u = e[a] = []) : (a = 'posthog'), u.people = u.people || [], o = 'capture identify alias people.set opt_in_capturing opt_out_capturing reset'.split(' '), n = 0; n < o.length; n++) g(u, o[n]);
              e._i.push([i, s, a]);
            }),
            (e.__SV = 1));
        })(document, window.posthog || []);
        window.posthog.init(p.posthog.key, { api_host: p.posthog.host, person_profiles: 'identified_only' });
      }
    })
    .catch(() => {});
})();
