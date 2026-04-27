const statusEl = document.getElementById('status');
const settingsForm = document.getElementById('settings-form');
const hideHypeInput = document.getElementById('hideHype');

function restoreOptions() {
  chrome.storage.sync.get(
    {
      hideHype: true,
      sensitivity: 'balanced'
    },
    (items) => {
      hideHypeInput.checked = items.hideHype;
      settingsForm.elements['sensitivity'].value = items.sensitivity;
    }
  );
}

function saveOptions(event) {
  event.preventDefault();
  const sensitivity = settingsForm.elements['sensitivity'].value;

  chrome.storage.sync.set(
    {
      hideHype: hideHypeInput.checked,
      sensitivity
    },
    () => {
      statusEl.textContent = 'Settings saved.';
      setTimeout(() => {
        statusEl.textContent = '';
      }, 2000);
    }
  );
}

settingsForm.addEventListener('submit', saveOptions);
restoreOptions();
