(() => {
  'use strict';

  const { champions, lanes } = window.DRAFT_DATA;
  const byId = new Map(champions.map((champion) => [champion.id, champion]));
  const laneNames = {
    Top: 'Topo',
    Jungle: 'Selva',
    Mid: 'Meio',
    ADC: 'Atirador',
    Support: 'Suporte',
  };
  const limits = { S: 2, A: 3, F: 3 };
  const tiers = Object.keys(limits);
  const empty = () => ({
    lanes: Object.fromEntries(lanes.map((lane) => [lane, { S: [], A: [], F: [] }])),
  });
  let activeDialog = null;

  // Aceita tabelas parciais. Um flex pode ocupar tiers diferentes em duas rotas.
  function read(value) {
    if (!value?.lanes || typeof value.lanes !== 'object' || Array.isArray(value.lanes)) return null;
    const result = empty();
    let count = 0;
    for (const [lane, entries] of Object.entries(value.lanes)) {
      if (
        !lanes.includes(lane) ||
        !entries ||
        typeof entries !== 'object' ||
        Array.isArray(entries)
      )
        return null;
      const used = new Set();
      for (const [tier, ids] of Object.entries(entries)) {
        if (!tiers.includes(tier) || !Array.isArray(ids) || ids.length > limits[tier]) return null;
        for (const id of ids) {
          if (used.has(id) || !byId.get(id)?.lanes.includes(lane)) return null;
          used.add(id);
          result.lanes[lane][tier].push(id);
        }
      }
      count += used.size;
    }
    return count ? result : null;
  }

  function close() {
    activeDialog?.close();
  }

  function open(currentValue, onApply) {
    close();
    const current = read(currentValue);
    let draft = current || empty();
    let lane = lanes[0];
    const dialog = document.createElement('dialog');
    activeDialog = dialog;
    dialog.className = 'manual-meta';
    dialog.setAttribute('aria-labelledby', 'manual-meta-title');
    dialog.innerHTML = `
      <div class="picker-header">
        <h2 id="manual-meta-title">Meta manual</h2>
        <button class="icon-only" type="button" aria-label="Fechar sem aplicar">×</button>
      </div>
      <p>Escolha até dois campeões S, três A e três F por rota. Os demais ficam no tier B.</p>
      <div class="manual-lanes" role="group" aria-label="Rota"></div>
      <div class="manual-tiers"></div>
      <div class="manual-actions">
        <button type="button" class="sim-text">Limpar tudo</button>
        <button type="button" class="sim-secondary">Cancelar</button>
        <button type="button" class="sim-confirm">Aplicar meta</button>
      </div>`;
    const laneBar = dialog.querySelector('.manual-lanes');
    const panel = dialog.querySelector('.manual-tiers');
    const clear = dialog.querySelector('.sim-text');
    const apply = dialog.querySelector('.sim-confirm');
    const selected = (route) => Object.values(draft.lanes[route]).flat().filter(Boolean);

    function update() {
      let total = 0;
      for (const button of laneBar.children) {
        const route = button.dataset.lane;
        const count = selected(route).length;
        total += count;
        button.setAttribute('aria-pressed', String(route === lane));
        button.setAttribute('aria-label', laneNames[route] + ' · ' + count + ' de 8');
        button.lastElementChild.textContent = count + '/8';
      }
      clear.disabled = total === 0;
      apply.disabled = total === 0 && !current;
      const used = new Set(selected(lane));
      for (const select of panel.querySelectorAll('select')) {
        const portrait = select.previousElementSibling;
        portrait.hidden = !select.value;
        if (select.value) portrait.src = 'assets/champions/' + select.value + '.webp';
        for (const option of select.options) {
          option.disabled = option.value !== select.value && used.has(option.value);
        }
      }
    }

    function renderLane() {
      const choices = champions
        .filter((champion) => champion.lanes.includes(lane))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      panel.replaceChildren();
      for (const tier of tiers) {
        const row = document.createElement('div');
        row.className = 'manual-tier';
        row.dataset.tier = tier;
        const letter = document.createElement('b');
        letter.textContent = tier;
        row.append(letter);
        for (let i = 0; i < limits[tier]; i++) {
          const slot = document.createElement('label');
          const portrait = document.createElement('img');
          portrait.alt = '';
          const select = document.createElement('select');
          select.setAttribute('aria-label', laneNames[lane] + ' · Tier ' + tier + ' · ' + (i + 1));
          select.add(new Option('Vazio', ''));
          for (const champion of choices) select.add(new Option(champion.name, champion.id));
          select.value = draft.lanes[lane][tier][i] || '';
          select.addEventListener('change', () => {
            const ids = draft.lanes[lane][tier];
            if (selected(lane).includes(select.value)) {
              select.value = ids[i] || '';
              return;
            }
            ids[i] = select.value;
            update();
          });
          slot.append(portrait, select);
          row.append(slot);
        }
        panel.append(row);
      }
      update();
    }

    for (const route of lanes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.lane = route;
      button.append(laneNames[route], document.createElement('span'));
      button.addEventListener('click', () => {
        lane = route;
        renderLane();
      });
      laneBar.append(button);
    }
    clear.addEventListener('click', () => {
      draft = empty();
      renderLane();
    });
    apply.addEventListener('click', () => {
      for (const route of lanes) {
        const entries = draft.lanes[route];
        for (const tier of tiers) entries[tier] = entries[tier].filter(Boolean);
      }
      dialog.close();
      onApply(read(draft));
    });
    dialog.querySelector('.icon-only').addEventListener('click', close);
    dialog.querySelector('.sim-secondary').addEventListener('click', close);
    dialog.addEventListener('close', () => {
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    });
    renderLane();
    document.body.append(dialog);
    dialog.showModal();
    laneBar.firstElementChild.focus({ preventScroll: true });
  }

  window.MANUAL_META = Object.freeze({ read, open, close });
})();
