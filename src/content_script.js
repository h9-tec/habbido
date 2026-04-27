const HYPE_DATA_ATTR = 'data-anti-hype-processed';
const HYPE_TEXT_LEN_ATTR = 'data-anti-hype-textlen';
const HYPE_RETRY_ATTR = 'data-anti-hype-retries';
const HYPE_MARKER_CLASS = 'anti-hype-collapsed';
const SCAN_DEBOUNCE_MS = 200;
const MESSAGE_TIMEOUT_MS = 30000;
const PROVISIONAL_RETRY_MS = 8000;
const MAX_RETRIES = 4;
const TEXT_GROWTH_THRESHOLD = 1.4;

const postSelectors = [
  'div.feed-shared-update-v2',
  'div.occludable-update',
  'div[data-id^="urn:li:activity"]',
  'div[data-urn^="urn:li:activity"]',
  'article[data-urn]'
];

const postTextSelectors = [
  '.update-components-text',
  '.feed-shared-update-v2__description',
  '.feed-shared-text',
  '.feed-shared-inline-show-more-text',
  '.update-components-update-v2__commentary',
  '.feed-shared-text-view'
];

const skipSelectors = [
  '.update-components-promo',
  '.feed-shared-actor__sub-description',
  '[aria-label*="Promoted" i]',
  '[aria-label*="Sponsored" i]'
];

function isSponsoredOrPromoted(root) {
  for (const sel of skipSelectors) {
    if (root.querySelector(sel)) {
      const sub = root.querySelector('.update-components-actor__sub-description, .feed-shared-actor__sub-description');
      if (sub && /promoted|sponsored/i.test(sub.textContent || '')) return true;
    }
  }
  const subDesc = root.querySelector('.update-components-actor__sub-description, .feed-shared-actor__sub-description');
  if (subDesc && /promoted|sponsored/i.test(subDesc.textContent || '')) return true;
  return false;
}

function queryFeedPosts() {
  const posts = new Set();
  postSelectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((element) => {
      if (element.closest('.anti-hype-collapsed')) return;
      posts.add(element);
    });
  });
  return Array.from(posts);
}

function getPostId(root) {
  const urn = root.getAttribute('data-urn') || root.getAttribute('data-id');
  if (urn) return urn;
  const anchor = root.querySelector('a[href*="/posts/"], a[href*="/activity/"], a[href*="/feed/update/"]');
  if (anchor && anchor.href) return anchor.href;
  return root.textContent ? root.textContent.slice(0, 200) : null;
}

function getPostText(root) {
  for (const sel of postTextSelectors) {
    const el = root.querySelector(sel);
    if (el && el.textContent.trim().length > 0) return el.textContent.trim();
  }
  const ltr = root.querySelector('[dir="ltr"]');
  if (ltr) return ltr.textContent.trim();
  return root.textContent ? root.textContent.trim() : '';
}

function restorePost(root, overlay) {
  if (!root) return;
  root.classList.remove(HYPE_MARKER_CLASS);
  root.style.position = '';
  if (overlay && overlay.parentNode) overlay.remove();
}

function createRevealOverlay(reason, primaryPattern) {
  const overlay = document.createElement('div');
  overlay.className = 'anti-hype-overlay';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-label', 'AI hype detected — post collapsed');

  const seal = document.createElement('img');
  seal.className = 'anti-hype-seal';
  seal.src = chrome.runtime.getURL('images/khatm-elhabad.jpg');
  seal.alt = 'ختم الهبد — AI hype detected';
  seal.draggable = false;
  overlay.appendChild(seal);

  const banner = document.createElement('div');
  banner.className = 'anti-hype-banner';

  if (primaryPattern) {
    const pattern = document.createElement('span');
    pattern.className = 'anti-hype-pattern';
    pattern.textContent = primaryPattern;
    banner.appendChild(pattern);
  }

  const reasonSpan = document.createElement('span');
  reasonSpan.className = 'anti-hype-reason';
  reasonSpan.textContent = reason;
  banner.appendChild(reasonSpan);

  overlay.appendChild(banner);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'anti-hype-reveal-button';
  button.textContent = 'Show anyway';
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const root = button.closest('.' + HYPE_MARKER_CLASS);
    restorePost(root, overlay);
  });
  overlay.appendChild(button);

  return overlay;
}

function applyHypeCollapse(root, reason, primaryPattern) {
  if (!root || root.classList.contains(HYPE_MARKER_CLASS)) return;
  root.classList.add(HYPE_MARKER_CLASS);
  root.setAttribute(HYPE_DATA_ATTR, 'true');
  root.style.position = 'relative';

  const overlay = createRevealOverlay(reason, primaryPattern);
  Object.assign(overlay.style, {
    position: 'absolute',
    inset: '0',
    background: '#fffbf5',
    color: '#111827',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    padding: '28px 28px 32px',
    textAlign: 'center',
    zIndex: '9999',
    borderRadius: '8px',
    border: '1px solid rgba(249, 115, 22, 0.4)',
    boxShadow:
      '0 14px 44px rgba(15, 23, 42, 0.18), inset 0 0 0 1px rgba(249, 115, 22, 0.08)',
    minHeight: '320px',
    gap: '16px',
    boxSizing: 'border-box',
    fontFamily: "'Bricolage Grotesque', system-ui, sans-serif"
  });

  const seal = overlay.querySelector('.anti-hype-seal');
  if (seal) {
    Object.assign(seal.style, {
      width: '170px',
      height: '170px',
      objectFit: 'contain',
      flexShrink: '0',
      filter: 'drop-shadow(0 8px 22px rgba(124, 58, 237, 0.22))',
      userSelect: 'none',
      pointerEvents: 'none'
    });
  }

  const banner = overlay.querySelector('.anti-hype-banner');
  if (banner) {
    Object.assign(banner.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
      alignItems: 'center',
      maxWidth: '560px'
    });
    const pattern = banner.querySelector('.anti-hype-pattern');
    if (pattern) {
      Object.assign(pattern.style, {
        display: 'inline-block',
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: '11px',
        letterSpacing: '0.16em',
        textTransform: 'uppercase',
        fontWeight: '600',
        color: '#9a3412',
        background: 'rgba(249, 115, 22, 0.14)',
        border: '1px solid rgba(249, 115, 22, 0.4)',
        padding: '5px 12px',
        borderRadius: '999px'
      });
    }
    const reasonEl = banner.querySelector('.anti-hype-reason');
    if (reasonEl) {
      Object.assign(reasonEl.style, {
        fontSize: '15px',
        lineHeight: '1.55',
        color: '#1f2937',
        marginTop: '2px'
      });
    }
  }

  const button = overlay.querySelector('.anti-hype-reveal-button');
  if (button) {
    Object.assign(button.style, {
      background: '#ea580c',
      color: '#ffffff',
      border: 'none',
      borderRadius: '10px',
      padding: '11px 24px',
      cursor: 'pointer',
      fontSize: '14px',
      fontFamily: "'Bricolage Grotesque', system-ui, sans-serif",
      fontWeight: '600',
      letterSpacing: '-0.005em',
      transition:
        'background 160ms ease, transform 160ms ease, box-shadow 160ms ease',
      boxShadow: '0 6px 16px rgba(249, 115, 22, 0.32)'
    });
    button.addEventListener('mouseenter', () => {
      button.style.background = '#c2410c';
      button.style.transform = 'translateY(-1px)';
      button.style.boxShadow = '0 8px 20px rgba(249, 115, 22, 0.4)';
    });
    button.addEventListener('mouseleave', () => {
      button.style.background = '#ea580c';
      button.style.transform = 'translateY(0)';
      button.style.boxShadow = '0 6px 16px rgba(249, 115, 22, 0.32)';
    });
  }

  root.appendChild(overlay);
}

function classifyViaServiceWorker(payload) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), MESSAGE_TIMEOUT_MS);

    try {
      chrome.runtime.sendMessage({ type: 'classifyPost', payload }, (response) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError) {
          finish(null);
          return;
        }
        finish(response || null);
      });
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

function getRetries(root) {
  const value = root.getAttribute(HYPE_RETRY_ATTR);
  return value ? parseInt(value, 10) || 0 : 0;
}

function setRetries(root, n) {
  root.setAttribute(HYPE_RETRY_ATTR, String(n));
}

async function processPost(root) {
  if (!root || !root.isConnected) return;
  if (root.classList.contains(HYPE_MARKER_CLASS)) return;
  if (isSponsoredOrPromoted(root)) {
    root.setAttribute(HYPE_DATA_ATTR, 'true');
    return;
  }

  const text = getPostText(root);
  if (!text || text.length < 20) {
    root.setAttribute(HYPE_DATA_ATTR, 'true');
    return;
  }

  const previousLen = parseInt(root.getAttribute(HYPE_TEXT_LEN_ATTR) || '0', 10);
  const isAlreadyProcessed = root.hasAttribute(HYPE_DATA_ATTR);

  if (isAlreadyProcessed) {
    if (text.length < previousLen * TEXT_GROWTH_THRESHOLD) return;
    root.removeAttribute(HYPE_DATA_ATTR);
  }

  root.setAttribute(HYPE_TEXT_LEN_ATTR, String(text.length));

  const postId = getPostId(root);
  const response = await classifyViaServiceWorker({ postId, text });

  if (!response) {
    const retries = getRetries(root);
    if (retries < MAX_RETRIES) {
      setRetries(root, retries + 1);
      setTimeout(() => {
        if (root.isConnected) processPost(root);
      }, PROVISIONAL_RETRY_MS);
    } else {
      root.setAttribute(HYPE_DATA_ATTR, 'true');
    }
    return;
  }

  if (response.provisional) {
    const retries = getRetries(root);
    if (retries < MAX_RETRIES) {
      setRetries(root, retries + 1);
      setTimeout(() => {
        if (root.isConnected) processPost(root);
      }, PROVISIONAL_RETRY_MS);
    } else {
      root.setAttribute(HYPE_DATA_ATTR, 'true');
    }
    return;
  }

  setRetries(root, 0);

  if (response.label === 'HYPE') {
    applyHypeCollapse(root, response.reason || 'Detected AI hype language.', response.primary_pattern || '');
  } else {
    root.setAttribute(HYPE_DATA_ATTR, 'true');
  }
}

function scanFeed() {
  const posts = queryFeedPosts();
  posts.forEach((post) => processPost(post));
}

function observeFeed() {
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      scanFeed();
    }, SCAN_DEBOUNCE_MS);
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

chrome.runtime.onMessage.addListener((message) => {
  if (!message) return;
  if (message.type === 'rescanFeed') {
    document.querySelectorAll('[' + HYPE_DATA_ATTR + ']').forEach((el) => {
      el.removeAttribute(HYPE_DATA_ATTR);
      el.removeAttribute(HYPE_TEXT_LEN_ATTR);
      el.removeAttribute(HYPE_RETRY_ATTR);
    });
    document.querySelectorAll('.' + HYPE_MARKER_CLASS).forEach((el) => {
      const overlay = el.querySelector('.anti-hype-overlay');
      restorePost(el, overlay);
    });
    scanFeed();
  } else if (message.type === 'scanFeed') {
    scanFeed();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    setTimeout(scanFeed, 300);
  }
});

window.addEventListener('popstate', () => {
  setTimeout(scanFeed, 500);
});

function initialize() {
  scanFeed();
  observeFeed();
}

initialize();
