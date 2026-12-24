/**
 * FLUX — Accessible custom dropdown enhancement for native <select> elements.
 * Portals the open listbox to document.body with position:fixed so ancestor
 * transforms, animations, or overflow containers can NEVER clip or hide it.
 */

const THEME_IDS = new Set(['builder', 'blueprint', 'ember', 'mono']);

const instances = [];
let openInstance = null;

function positionMenu(inst) {
  const rect = inst.trigger.getBoundingClientRect();
  const margin = 8;
  const maxW = Math.min(280, window.innerWidth - margin * 2);
  const width = Math.min(maxW, Math.max(rect.width, 185));
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  const estHeight = Math.min(260, inst.menu.scrollHeight || 220);
  const openUp = spaceBelow < Math.min(estHeight, 190) && spaceAbove > spaceBelow;
  const maxH = Math.max(120, Math.min(260, (openUp ? spaceAbove : spaceBelow) - 8));

  let left = rect.left;
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - width - margin);
  }
  if (left < margin) left = margin;

  inst.menu.style.width = `${Math.round(width)}px`;
  inst.menu.style.left = `${Math.round(left)}px`;
  inst.menu.style.maxHeight = `${Math.round(maxH)}px`;
  if (openUp) {
    inst.menu.style.top = 'auto';
    inst.menu.style.bottom = `${Math.round(window.innerHeight - rect.top + 4)}px`;
    inst.menu.classList.add('open-up');
  } else {
    inst.menu.style.bottom = 'auto';
    inst.menu.style.top = `${Math.round(rect.bottom + 4)}px`;
    inst.menu.classList.remove('open-up');
  }
}

function closeOpen(restoreFocus = false) {
  if (!openInstance) return;
  const inst = openInstance;
  openInstance = null;
  inst.wrap.classList.remove('open');
  inst.menu.classList.remove('open', 'open-up');
  inst.trigger.setAttribute('aria-expanded', 'false');
  inst.menu.hidden = true;
  if (inst.menu.parentNode === document.body) {
    inst.wrap.append(inst.menu);
  }
  if (restoreFocus) inst.trigger.focus();
}

function makeSwatches(value) {
  if (!THEME_IDS.has(value)) return null;
  const box = document.createElement('span');
  box.className = 'cselect-swatches';
  box.dataset.swatch = value;
  box.setAttribute('aria-hidden', 'true');
  box.append(document.createElement('i'), document.createElement('i'));
  return box;
}

function enhanceSelect(select) {
  if (select.dataset.enhanced === 'true') return;
  select.dataset.enhanced = 'true';

  const wrap = document.createElement('div');
  wrap.className = 'cselect';
  select.parentNode.insertBefore(wrap, select);
  wrap.append(select);
  select.classList.add('cselect-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'cselect-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const valueWrap = document.createElement('span');
  valueWrap.className = 'cselect-value';

  const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  chevron.setAttribute('viewBox', '0 0 24 24');
  chevron.setAttribute('aria-hidden', 'true');
  chevron.classList.add('cselect-chevron');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M6 9l6 6 6-6');
  chevron.append(path);

  trigger.append(valueWrap, chevron);

  const menu = document.createElement('ul');
  menu.className = 'cselect-menu cselect-portal';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;

  const isThemeSelect = select.id.endsWith('-theme');
  const optionEls = [];
  let activeIdx = Math.max(0, select.selectedIndex);

  const updateTrigger = () => {
    const opt = select.options[select.selectedIndex] || select.options[0];
    valueWrap.innerHTML = '';
    if (isThemeSelect && opt) {
      const sw = makeSwatches(opt.value);
      if (sw) valueWrap.append(sw);
    }
    const label = document.createElement('span');
    label.textContent = opt ? opt.textContent : '';
    valueWrap.append(label);

    optionEls.forEach((el, idx) => {
      const selected = idx === select.selectedIndex;
      el.setAttribute('aria-selected', String(selected));
      el.classList.toggle('selected', selected);
    });
  };

  const setActive = (idx) => {
    if (optionEls.length === 0) return;
    activeIdx = (idx + optionEls.length) % optionEls.length;
    optionEls.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
    optionEls[activeIdx]?.scrollIntoView({ block: 'nearest' });
  };

  const choose = (idx) => {
    if (select.selectedIndex !== idx) {
      select.selectedIndex = idx;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    updateTrigger();
    closeOpen(true);
  };

  Array.from(select.options).forEach((opt, idx) => {
    const li = document.createElement('li');
    li.className = 'cselect-option';
    li.setAttribute('role', 'option');
    li.dataset.value = opt.value;

    const inner = document.createElement('span');
    inner.className = 'cselect-opt-label';
    if (isThemeSelect) {
      const sw = makeSwatches(opt.value);
      if (sw) inner.append(sw);
    }
    const txt = document.createElement('span');
    txt.textContent = opt.textContent;
    inner.append(txt);

    const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    check.setAttribute('viewBox', '0 0 24 24');
    check.setAttribute('aria-hidden', 'true');
    check.classList.add('cselect-check');
    const cp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    cp.setAttribute('d', 'M5 13l4 4L19 7');
    check.append(cp);

    li.append(inner, check);
    li.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') setActive(idx);
    });
    li.addEventListener('click', (e) => {
      e.stopPropagation();
      choose(idx);
    });
    menu.append(li);
    optionEls.push(li);
  });

  const openMenu = () => {
    if (openInstance && openInstance !== inst) closeOpen(false);
    openInstance = inst;
    menu.hidden = false;
    // Portal to body so zero ancestor transform/overflow/z-index traps apply
    document.body.append(menu);
    positionMenu(inst);
    requestAnimationFrame(() => {
      if (openInstance !== inst) return;
      wrap.classList.add('open');
      menu.classList.add('open');
    });
    trigger.setAttribute('aria-expanded', 'true');
    setActive(Math.max(0, select.selectedIndex));
  };

  const inst = { select, wrap, trigger, menu, updateTrigger };
  instances.push(inst);

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (openInstance === inst) {
      closeOpen(false);
    } else {
      openMenu();
    }
  });

  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (openInstance !== inst) {
        openMenu();
      } else {
        setActive(activeIdx + (e.key === 'ArrowDown' ? 1 : -1));
      }
    } else if (e.key === 'Home' && openInstance === inst) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && openInstance === inst) {
      e.preventDefault();
      setActive(optionEls.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (openInstance === inst) {
        choose(activeIdx);
      } else {
        openMenu();
      }
    } else if (e.key === 'Escape' && openInstance === inst) {
      e.preventDefault();
      e.stopPropagation();
      closeOpen(true);
    }
  });

  select.addEventListener('change', updateTrigger);
  wrap.append(trigger, menu);
  updateTrigger();
}

export function initCustomSelects(root = document) {
  root.querySelectorAll('select').forEach(enhanceSelect);
}

export function syncCustomSelects() {
  instances.forEach((inst) => inst.updateTrigger());
}

export function closeCustomSelects() {
  closeOpen(false);
}

document.addEventListener('click', (e) => {
  if (!openInstance) return;
  if (!openInstance.wrap.contains(e.target) && !openInstance.menu.contains(e.target)) {
    closeOpen(false);
  }
});

window.addEventListener('resize', () => {
  if (openInstance) positionMenu(openInstance);
}, { passive: true });

window.addEventListener('scroll', (e) => {
  if (openInstance && e.target !== openInstance.menu) {
    positionMenu(openInstance);
  }
}, { passive: true, capture: true });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openInstance) {
    e.stopImmediatePropagation();
    closeOpen(true);
  }
});
