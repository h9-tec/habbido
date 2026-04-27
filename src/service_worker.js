import { classifyPostText } from './local_classifier.js';

const CACHE_LIMIT = 500;
const classificationCache = new Map();
const BACKEND_URL = 'http://127.0.0.1:3000';
const STATS_KEY = 'antiHypeStats';

function cacheGet(key) {
  if (!classificationCache.has(key)) return undefined;
  const value = classificationCache.get(key);
  classificationCache.delete(key);
  classificationCache.set(key, value);
  return value;
}

function cacheSet(key, value) {
  if (classificationCache.has(key)) classificationCache.delete(key);
  classificationCache.set(key, value);
  while (classificationCache.size > CACHE_LIMIT) {
    const oldestKey = classificationCache.keys().next().value;
    classificationCache.delete(oldestKey);
  }
}

function makeCacheKey(postId, text) {
  return `${postId || ''}::${text.slice(0, 256)}`;
}

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(
      { hideHype: true, sensitivity: 'balanced' },
      (items) => resolve(items)
    );
  });
}

async function bumpStat(field) {
  try {
    const stored = await chrome.storage.session.get(STATS_KEY);
    const stats = stored[STATS_KEY] || { hype: 0, safe: 0, errors: 0, lastSource: null, since: Date.now() };
    stats[field] = (stats[field] || 0) + 1;
    await chrome.storage.session.set({ [STATS_KEY]: stats });
  } catch {
    // session storage may be unavailable in older Chrome — ignore silently
  }
}

async function setLastSource(source) {
  try {
    const stored = await chrome.storage.session.get(STATS_KEY);
    const stats = stored[STATS_KEY] || { hype: 0, safe: 0, errors: 0, lastSource: null, since: Date.now() };
    stats.lastSource = source;
    await chrome.storage.session.set({ [STATS_KEY]: stats });
  } catch {}
}

async function escalateToBackend(text, sensitivity) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);
    const response = await fetch(`${BACKEND_URL}/api/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, sensitivity }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!response.ok) {
      console.warn('Backend returned non-OK status', response.status);
      return null;
    }

    const payload = await response.json();
    if (!payload || !payload.label) return null;

    return {
      label: payload.label,
      confidence: payload.confidence ?? payload.score ?? 0.5,
      reason: payload.reason || 'Backend classification result.',
      primary_pattern: payload.primary_pattern || '',
      source: payload.source || 'backend'
    };
  } catch (error) {
    console.warn('Backend escalation failure', error.name, error.message);
    return null;
  }
}

async function handleClassification(request) {
  const { postId, text } = (request && request.payload) || {};
  if (!text || typeof text !== 'string') {
    return { label: 'SAFE', confidence: 0.5, reason: 'Empty post text.', provisional: false };
  }

  const settings = await getSettings();
  if (!settings.hideHype) {
    return {
      label: 'SAFE',
      confidence: 0.15,
      reason: 'Hiding is disabled in settings.',
      provisional: false
    };
  }

  const cacheKey = makeCacheKey(postId, text);
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const localResult = classifyPostText(text, settings.sensitivity || 'balanced');
  let result = {
    label: localResult.label,
    confidence: localResult.score,
    reason: localResult.reasons.join('; ') || 'Local classification result.',
    primary_pattern: '',
    source: 'local',
    provisional: false
  };

  if (localResult.label === 'UNCERTAIN') {
    const backendResult = await escalateToBackend(text, settings.sensitivity || 'balanced');
    if (backendResult) {
      result = { ...backendResult, provisional: false };
    } else {
      // Backend unreachable — return UNCERTAIN as PROVISIONAL so the
      // content script knows to retry rather than treating it as final.
      // Critically: we do NOT cache this; otherwise every UNCERTAIN post
      // that races a backend startup gets stuck forever.
      bumpStat('errors');
      return {
        label: 'UNCERTAIN',
        confidence: 0.5,
        reason: 'Backend unavailable. Will retry.',
        primary_pattern: '',
        source: 'fallback',
        provisional: true
      };
    }
  }

  cacheSet(cacheKey, result);
  if (result.label === 'HYPE') bumpStat('hype');
  else if (result.label === 'SAFE') bumpStat('safe');
  setLastSource(result.source);
  return result;
}

async function handleStatsRequest() {
  try {
    const stored = await chrome.storage.session.get(STATS_KEY);
    return stored[STATS_KEY] || { hype: 0, safe: 0, errors: 0, lastSource: null, since: Date.now() };
  } catch {
    return { hype: 0, safe: 0, errors: 0, lastSource: null, since: Date.now() };
  }
}

async function handleHealthCheck() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const response = await fetch(`${BACKEND_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return { ok: false, status: response.status };
    const data = await response.json();
    return { ok: true, ...data };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

async function handleClearCache() {
  classificationCache.clear();
  return { cleared: true };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return;

  if (message.type === 'classifyPost') {
    handleClassification(message).then((result) => sendResponse(result));
    return true;
  }
  if (message.type === 'getStats') {
    handleStatsRequest().then((stats) => sendResponse(stats));
    return true;
  }
  if (message.type === 'healthCheck') {
    handleHealthCheck().then((res) => sendResponse(res));
    return true;
  }
  if (message.type === 'clearCache') {
    handleClearCache().then((res) => sendResponse(res));
    return true;
  }
  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.set({ hideHype: true, sensitivity: 'balanced' });
});

// LinkedIn is a SPA — clicking Messages, Notifications, Home, etc. fires
// history.pushState rather than reloading. The content script's MutationObserver
// can miss this when LinkedIn lazy-renders the feed *after* navigation settles.
// webNavigation.onHistoryStateUpdated fires for every pushState/replaceState
// in the matched tab, giving us a reliable hook to ask the content script
// to scan for newly-rendered posts.
chrome.webNavigation.onHistoryStateUpdated.addListener(
  (details) => {
    if (details.frameId !== 0) return;
    if (!/^https:\/\/(www\.)?linkedin\.com/.test(details.url)) return;
    // Brief delay so LinkedIn has time to render the new feed/page content
    // before we scan — too eager and we'll find an empty container.
    setTimeout(() => {
      chrome.tabs.sendMessage(details.tabId, { type: 'scanFeed' }, () => {
        if (chrome.runtime.lastError) {
          // Content script may not be loaded on the new page yet — ignore.
        }
      });
    }, 400);
  },
  { url: [{ hostContains: 'linkedin.com' }] }
);
