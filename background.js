/* Toolbar badge and the keyboard shortcut. */
'use strict';

function showState(enabled) {
  browser.browserAction.setBadgeText({ text: enabled ? '' : 'OFF' });
  browser.browserAction.setBadgeBackgroundColor({ color: '#666' });
}

const refresh = () => browser.storage.local.get({ enabled: true }).then((s) => showState(s.enabled));

browser.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled) showState(changes.enabled.newValue);
});

// a page reports whether conversion is running on it (it may be off for that site only)
browser.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'state' || !sender.tab) return;
  browser.browserAction.setBadgeText({ tabId: sender.tab.id, text: msg.active ? '' : 'OFF' });
});

browser.commands.onCommand.addListener((name) => {
  if (name !== 'toggle-conversion') return;
  browser.storage.local.get({ enabled: true }).then((s) => browser.storage.local.set({ enabled: !s.enabled }));
});

refresh();
