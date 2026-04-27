const statusDot = document.getElementById('status-dot');
const statusLabel = document.getElementById('status-label');
const statHype = document.getElementById('stat-hype');
const statSafe = document.getElementById('stat-safe');
const statSource = document.getElementById('stat-source');
const hideHypeInput = document.getElementById('hideHype');
const segmented = document.getElementById('sensitivity-group');
const rescanButton = document.getElementById('rescan');
const optionsButton = document.getElementById('open-options');
const footerText = document.getElementById('footer-text');

function send(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(response || null);
      });
    } catch {
      resolve(null);
    }
  });
}

async function loadHealth() {
  const res = await send({ type: 'healthCheck' });
  if (res && res.ok) {
    statusDot.classList.add('online');
    statusDot.classList.remove('offline');
    statusLabel.textContent = res.azureConfigured ? 'azure ready' : 'azure off';
  } else {
    statusDot.classList.add('offline');
    statusDot.classList.remove('online');
    statusLabel.textContent = 'backend down';
  }
}

async function loadStats() {
  const stats = await send({ type: 'getStats' });
  if (!stats) return;
  statHype.textContent = stats.hype || 0;
  statSafe.textContent = stats.safe || 0;
  statSource.textContent = stats.lastSource || '—';
}

function loadSettings() {
  chrome.storage.sync.get({ hideHype: true, sensitivity: 'balanced' }, (items) => {
    hideHypeInput.checked = Boolean(items.hideHype);
    setSensitivityActive(items.sensitivity || 'balanced');
  });
}

function setSensitivityActive(value) {
  segmented.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === value);
  });
}

function saveHideHype() {
  chrome.storage.sync.set({ hideHype: hideHypeInput.checked });
}

function saveSensitivity(value) {
  chrome.storage.sync.set({ sensitivity: value });
  setSensitivityActive(value);
}

async function rescanActiveTab() {
  rescanButton.disabled = true;
  rescanButton.textContent = 'Re-scanning…';
  try {
    await send({ type: 'clearCache' });
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (tab && tab.id && tab.url && /linkedin\.com/.test(tab.url)) {
      try {
        await chrome.tabs.sendMessage(tab.id, { type: 'rescanFeed' });
      } catch {
        await chrome.tabs.reload(tab.id);
      }
    }
    rescanButton.textContent = 'Done';
  } catch {
    rescanButton.textContent = 'Failed';
  } finally {
    setTimeout(() => {
      rescanButton.disabled = false;
      rescanButton.textContent = 'Re-scan this tab';
      loadStats();
    }, 1200);
  }
}

function openOptions() {
  if (chrome.runtime.openOptionsPage) {
    chrome.runtime.openOptionsPage();
  } else {
    window.open(chrome.runtime.getURL('src/options.html'));
  }
}

hideHypeInput.addEventListener('change', saveHideHype);
segmented.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-value]');
  if (!btn) return;
  saveSensitivity(btn.dataset.value);
});
rescanButton.addEventListener('click', rescanActiveTab);
optionsButton.addEventListener('click', openOptions);

const manifest = chrome.runtime.getManifest();
footerText.textContent = `v${manifest.version}`;

loadSettings();
loadHealth();
loadStats();
