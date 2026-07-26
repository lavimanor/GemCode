import { updateStatusBar } from './statusBar.js';

export const effortMap = { 'Minimal': 3, 'Low': 6, 'Medium': 12, 'High': 25 };
export const reverseEffortMap = { 3: 'Minimal', 6: 'Low', 12: 'Medium', 25: 'High' };

export const modelLabels = {
  'gemini-3.5-flash-lite': '3.5 Flash Lite',
  'gemini-3.6-flash': '3.6 Flash',
  'gemini-3.1-pro-preview': '3.1 Pro',
  'gemini-3.1-flash-lite': '3.1 Flash Lite',
  'gemini-3.5-flash': '3.5 Flash',
  'gemini-2.5-flash-lite': '2.5 Flash Lite',
  'gemini-2.5-flash': '2.5 Flash',
  'gemini-2.5-pro': '2.5 Pro'
};

const popoverInstances = [];

export function closeAllPopovers() {
  popoverInstances.forEach(({ popover, effortCard, moreModelsCard, gen25Card }) => {
    popover.classList.add('hidden');
    if (effortCard) effortCard.classList.add('hidden');
    if (moreModelsCard) moreModelsCard.classList.add('hidden');
    if (gen25Card) gen25Card.classList.add('hidden');
  });
  const permPopover = document.getElementById('permission-popover-container');
  if (permPopover) permPopover.classList.add('hidden');
}

export function applyModelSelection(modelId, label) {
  const displayLabel = label || modelLabels[modelId] || modelId;
  const allModelNameEls = document.querySelectorAll('#badge-model, #home-badge-model');
  allModelNameEls.forEach(el => { el.textContent = displayLabel; });

  popoverInstances.forEach(({ popover }) => {
    popover.querySelectorAll('.dropdown-item[data-model]').forEach(el => {
      const isMatch = el.getAttribute('data-model') === modelId;
      el.classList.toggle('checked', isMatch);
      let check = el.querySelector('.check-symbol');
      if (isMatch) {
        if (!check) {
          check = document.createElement('span');
          check.className = 'check-symbol';
          check.textContent = '✓';
          el.appendChild(check);
        }
      } else if (check) {
        check.remove();
      }
    });
  });
}

export function applyEffortSelection(effort) {
  const allModelEffortEls = document.querySelectorAll('#badge-effort, #home-badge-effort');
  allModelEffortEls.forEach(el => { el.textContent = effort; });

  popoverInstances.forEach(({ effortCard }) => {
    if (!effortCard) return;
    effortCard.querySelectorAll('.dropdown-item[data-effort]').forEach(el => {
      const isMatch = el.getAttribute('data-effort') === effort;
      el.classList.toggle('checked', isMatch);
      let check = el.querySelector('.check-symbol');
      if (isMatch) {
        if (!check) {
          check = document.createElement('span');
          check.className = 'check-symbol';
          check.textContent = '✓';
          el.appendChild(check);
        }
      } else if (check) {
        check.remove();
      }
    });
  });
}

export function initModelSelectors() {
  const popoverTemplate = document.getElementById('model-popover-template');
  const modelSelectorBadge = document.getElementById('model-selector-badge');
  const splitPopoverContainer = document.getElementById('split-popover-container');
  const homeModelTrigger = document.getElementById('home-model-trigger');
  const homeSplitPopover = document.getElementById('home-split-popover');

  const setupSelector = (triggerEl, containerEl) => {
    if (!triggerEl || !containerEl || !popoverTemplate) return;

    const frag = popoverTemplate.content.cloneNode(true);
    containerEl.appendChild(frag);

    const modelListCard = containerEl.querySelector('.model-list-card');
    const effortCard = containerEl.querySelector('.effort-card');
    const moreModelsCard = containerEl.querySelector('.more-models-card');
    const gen25Card = containerEl.querySelector('.gen25-card');

    const effortTrigger = containerEl.querySelector('.trigger-effort-menu');
    const moreModelsTrigger = containerEl.querySelector('.trigger-more-models');
    const gen25Trigger = containerEl.querySelector('.trigger-gen25-menu');

    popoverInstances.push({ popover: containerEl, effortCard, moreModelsCard, gen25Card });

    containerEl.addEventListener('click', (e) => e.stopPropagation());

    triggerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = containerEl.classList.contains('hidden');
      closeAllPopovers();
      if (willOpen) containerEl.classList.remove('hidden');
    });

    // Submenu Hover Manager with hover timeout
    let masterHideTimeout = null;

    const cancelMasterHide = () => {
      if (masterHideTimeout) {
        clearTimeout(masterHideTimeout);
        masterHideTimeout = null;
      }
    };

    const scheduleMasterHide = () => {
      cancelMasterHide();
      masterHideTimeout = setTimeout(() => {
        if (effortCard) effortCard.classList.add('hidden');
        if (moreModelsCard) moreModelsCard.classList.add('hidden');
        if (gen25Card) gen25Card.classList.add('hidden');
      }, 200);
    };

    if (modelListCard) {
      modelListCard.addEventListener('mouseenter', cancelMasterHide);
      modelListCard.addEventListener('mouseleave', scheduleMasterHide);
    }

    if (effortTrigger && effortCard) {
      effortTrigger.addEventListener('mouseenter', () => {
        cancelMasterHide();
        if (moreModelsCard) moreModelsCard.classList.add('hidden');
        if (gen25Card) gen25Card.classList.add('hidden');
        effortCard.classList.remove('hidden');
      });
    }

    if (moreModelsTrigger && moreModelsCard) {
      moreModelsTrigger.addEventListener('mouseenter', () => {
        cancelMasterHide();
        if (effortCard) effortCard.classList.add('hidden');
        if (gen25Card) gen25Card.classList.add('hidden');
        moreModelsCard.classList.remove('hidden');
      });
    }

    const mainOtherItems = containerEl.querySelectorAll('.model-list-card .dropdown-item:not(.trigger-effort-menu):not(.trigger-more-models)');
    mainOtherItems.forEach(item => {
      item.addEventListener('mouseenter', () => {
        cancelMasterHide();
        if (effortCard) effortCard.classList.add('hidden');
        if (moreModelsCard) moreModelsCard.classList.add('hidden');
        if (gen25Card) gen25Card.classList.add('hidden');
      });
    });

    if (effortCard) {
      effortCard.addEventListener('mouseenter', cancelMasterHide);
      effortCard.addEventListener('mouseleave', scheduleMasterHide);
    }

    if (moreModelsCard) {
      moreModelsCard.addEventListener('mouseenter', cancelMasterHide);
      moreModelsCard.addEventListener('mouseleave', scheduleMasterHide);
    }

    if (gen25Trigger && gen25Card) {
      gen25Trigger.addEventListener('mouseenter', () => {
        cancelMasterHide();
        if (moreModelsCard) moreModelsCard.classList.remove('hidden');
        gen25Card.classList.remove('hidden');
      });
    }

    const moreModelsOtherItems = containerEl.querySelectorAll('.more-models-card .dropdown-item:not(.trigger-gen25-menu)');
    moreModelsOtherItems.forEach(item => {
      item.addEventListener('mouseenter', () => {
        cancelMasterHide();
        if (gen25Card) gen25Card.classList.add('hidden');
      });
    });

    if (gen25Card) {
      gen25Card.addEventListener('mouseenter', () => {
        cancelMasterHide();
        if (moreModelsCard) moreModelsCard.classList.remove('hidden');
        gen25Card.classList.remove('hidden');
      });
      gen25Card.addEventListener('mouseleave', scheduleMasterHide);
    }

    containerEl.querySelectorAll('.dropdown-item[data-model]').forEach(item => {
      item.addEventListener('click', async () => {
        const modelId = item.getAttribute('data-model');
        const label = item.querySelector('.item-primary').textContent;
        applyModelSelection(modelId, label);
        await window.api.config.set('model', modelId);
        await updateStatusBar();
        closeAllPopovers();
      });
    });

    containerEl.querySelectorAll('.effort-card .dropdown-item[data-effort]').forEach(item => {
      item.addEventListener('click', async () => {
        const effort = item.getAttribute('data-effort');
        applyEffortSelection(effort);
        await window.api.config.set('maxSteps', effortMap[effort] || 6);
        closeAllPopovers();
      });
    });
  };

  setupSelector(modelSelectorBadge, splitPopoverContainer);
  setupSelector(homeModelTrigger, homeSplitPopover);
}