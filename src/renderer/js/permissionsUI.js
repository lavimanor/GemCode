import { closeAllPopovers } from './modelSelector.js';
import { updateStatusBar } from './statusBar.js';

export const permissionPresets = {
  auto: { label: 'Auto', rules: { readFiles: 'allow', editFiles: 'allow', executeCommands: 'allow', deleteFiles: 'allow' } },
  ask: { label: 'Ask', rules: { readFiles: 'allow', editFiles: 'ask', executeCommands: 'ask', deleteFiles: 'ask' } },
  strict: { label: 'Strict', rules: { readFiles: 'allow', editFiles: 'deny', executeCommands: 'deny', deleteFiles: 'deny' } }
};

export function updatePermissionBadgeUI(presetKey) {
  const permLabelEl = document.getElementById('badge-permission-label');
  const permPopover = document.getElementById('permission-popover-container');

  if (permLabelEl) permLabelEl.textContent = permissionPresets[presetKey]?.label || 'Auto';

  if (permPopover) {
    permPopover.querySelectorAll('.dropdown-item').forEach(item => {
      const isMatch = item.getAttribute('data-perm-preset') === presetKey;
      item.classList.toggle('checked', isMatch);
      let check = item.querySelector('.check-symbol');
      if (isMatch) {
        if (!check) {
          check = document.createElement('span');
          check.className = 'check-symbol';
          check.textContent = '✓';
          item.appendChild(check);
        }
      } else if (check) {
        check.remove();
      }
    });
  }
}

export async function setPermissionPreset(presetKey) {
  const preset = permissionPresets[presetKey];
  if (!preset) return;

  for (const [op, val] of Object.entries(preset.rules)) {
    await window.api.permissions.set(op, val);
  }
  updatePermissionBadgeUI(presetKey);
}

export async function syncPermissionPresetUI() {
  try {
    const rules = await window.api.permissions.get();
    let detectedPreset = 'ask';
    if (rules.editFiles === 'allow' && rules.executeCommands === 'allow') detectedPreset = 'auto';
    else if (rules.editFiles === 'deny' || rules.executeCommands === 'deny') detectedPreset = 'strict';
    updatePermissionBadgeUI(detectedPreset);
  } catch (err) {
    console.error('Failed to sync permission settings', err);
  }
}

export function setupPermissionsUI() {
  const permBadge = document.getElementById('permission-selector-badge');
  const permPopover = document.getElementById('permission-popover-container');

  if (permBadge && permPopover) {
    permBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = permPopover.classList.contains('hidden');
      closeAllPopovers();
      if (willOpen) permPopover.classList.remove('hidden');
    });

    permPopover.addEventListener('click', (e) => e.stopPropagation());

    permPopover.querySelectorAll('.dropdown-item[data-perm-preset]').forEach(item => {
      item.addEventListener('click', async () => {
        const presetKey = item.getAttribute('data-perm-preset');
        await setPermissionPreset(presetKey);
        permPopover.classList.add('hidden');
      });
    });
  }

  // Interactive main-process security prompt
  window.api.onPermissionRequest(({ requestId, operation, detail }) => {
    const outputArea = document.getElementById('output-area');
    const terminalInput = document.getElementById('terminal-input');
    if (!outputArea) return;

    const permBox = document.createElement('div');
    permBox.className = 'permission-box';

    const friendlyName = {
      'readFiles': 'Read Workspace Files',
      'editFiles': 'Modify Workspace Files',
      'executeCommands': 'Execute Shell Command',
      'deleteFiles': 'Delete Workspace Files'
    }[operation] || operation;

    permBox.innerHTML = `
      <div class="permission-title">⚠️ SECURITY AUTHORIZATION REQUIRED</div>
      <div class="permission-detail">GemCode is requesting permission to: <strong>${friendlyName}</strong> (${detail || 'matching workspace sandbox'})</div>
      <div class="permission-actions">
        <button class="permission-btn allow" data-choice="allow">Allow Once</button>
        <button class="permission-btn allow" data-choice="always-allow">Always Allow</button>
        <button class="permission-btn deny" data-choice="deny">Deny Once</button>
      </div>
    `;

    outputArea.appendChild(permBox);
    if (terminalInput) terminalInput.disabled = true;

    permBox.querySelectorAll('.permission-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const choice = btn.getAttribute('data-choice');
        window.api.respondToPermission(requestId, choice);
        permBox.innerHTML = `<div class="line system">Permission request resolved as: <strong>${choice}</strong></div>`;
        if (terminalInput) {
          terminalInput.disabled = false;
          terminalInput.focus();
        }
        await updateStatusBar();
      });
    });
  });
}