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
  const strategy = window.DRAFT_STRATEGY;
  const scoreFormat = new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  });
  let state;
  let side = 'ally';
  let lane = 'Jungle';
  let mode = 'pick';
  let banSlot = 0;

  function rank(setup, forSide, forLane) {
    if (!setup || !['ally', 'enemy'].includes(forSide) || !lanes.includes(forLane)) return [];
    const rival = strategy.other(forSide);
    const formations = strategy.formations(setup, rival);
    if (!formations.length) return [];
    const own = setup[forSide] || {};
    const opponent = setup[rival] || {};
    const pool = strategy.available(setup).filter((champion) => champion.lanes.includes(forLane));
    return pool
      .map((champion) => {
        const project = (picks) => strategy.evaluate(setup, forSide, own, picks, champion, forLane);
        let current;
        let worst;
        let best;
        let totalWeight = 0;
        let weighted = 0;
        for (const { picks, weight, current: unchanged } of formations) {
          const option = project(picks);
          if (unchanged) current = option;
          if (
            !worst ||
            option.score < worst.score ||
            (option.score === worst.score && option.priority < worst.priority)
          )
            worst = option;
          if (
            !best ||
            option.score > best.score ||
            (option.score === best.score && weight > best.weight)
          )
            best = { ...option, weight };
          weighted += weight * option.priority;
          totalWeight += weight;
        }
        // Uma escalação manual fora de posição continua valendo no saldo exibido.
        current ??= project(opponent);
        const priority = worst.priority + 0.7 * (weighted / totalWeight - worst.priority);
        return { ...current, priority, worstScore: worst.score, worst, best };
      })
      .sort(strategy.compare)
      .slice(0, 3)
      .map((proposal) => {
        const { worst, best } = proposal;
        const reasons = strategy.reasonsFor(proposal, forSide);
        if (best.score > proposal.score) {
          const moves = strategy.moves(opponent, best.opponent);
          const upside =
            'Se o rival usar ' +
            moves +
            ', o saldo sobe para ' +
            scoreFormat.format(best.score) +
            '.';
          if (!proposal.wins.length && best.wins.length) reasons.unshift(upside);
          else reasons.push(upside);
        }
        if (worst.score < proposal.score) {
          const moves = strategy.moves(opponent, worst.opponent);
          reasons.push(
            'Risco com ' + moves + ' · saldo de ' + scoreFormat.format(worst.score) + '.',
          );
        }
        return { ...proposal, reasons };
      });
  }

  function make(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function addSelect(parent, labelText, name, choices, selected, change) {
    const label = make('label', 'suggest-select');
    label.append(make('span', '', labelText));
    const select = make('select');
    select.id = 'suggest-' + name;
    for (const [id, text] of choices) select.add(new Option(text, id, false, id === selected));
    select.addEventListener('change', () => {
      change(select.value);
      render(state);
      document.getElementById(select.id)?.focus({ preventScroll: true });
    });
    label.append(select);
    parent.append(label);
  }

  function focusSlot(forSide, forLane) {
    if (!['ally', 'enemy'].includes(forSide) || !lanes.includes(forLane)) return;
    mode = 'pick';
    side = forSide;
    lane = forLane;
    return render(state);
  }

  function firstFreeBan(forSide, fallback = 0) {
    const index = state.banSlots[forSide].findIndex((id) => !id);
    return index < 0 ? fallback : index;
  }

  function focusBan(forSide, slot) {
    if (!['ally', 'enemy'].includes(forSide) || !/^[0-4]$/.test(String(slot))) return;
    mode = 'ban';
    side = forSide;
    banSlot = Number(slot);
    return render(state);
  }

  function modeSwitch() {
    const group = make('div', 'suggest-switch');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Tipo de sugestão');
    for (const [key, label] of [
      ['pick', 'Picks'],
      ['ban', 'Bans'],
    ]) {
      const button = make('button', '', label);
      button.type = 'button';
      button.id = 'suggest-mode-' + key;
      button.setAttribute('aria-pressed', String(mode === key));
      button.addEventListener('click', () => {
        if (key === mode) return;
        mode = key;
        if (mode === 'ban') banSlot = firstFreeBan(side);
        render(state);
        document.getElementById(button.id)?.focus({ preventScroll: true });
      });
      group.append(button);
    }
    return group;
  }

  function render(setup) {
    if (!setup) return;
    state = setup;
    const target = document.getElementById('pick-suggestions');
    if (!target) return;
    const header = make('div', 'suggest-head'),
      title = make('div', 'suggest-title');
    const banning = mode === 'ban';
    target.dataset.mode = mode;
    title.append(make('h2', '', banning ? 'Bans sugeridos' : 'Picks sugeridos'));
    const selected = byId.get(banning ? setup.banSlots[side][banSlot] : setup[side][lane]);
    const note = banning
      ? selected
        ? 'Alternativas para substituir o ban de ' + selected.name + '.'
        : 'Ameaças que o outro time pode escolher, inclusive com trocas de rota.'
      : selected
        ? 'Alternativas para substituir ' + selected.name + ' na rota.'
        : 'Opções disponíveis para a próxima escolha.';
    title.append(make('p', '', note));
    const controls = make('div', 'suggest-controls');
    controls.append(modeSwitch());
    addSelect(
      controls,
      'Lado',
      'side',
      [
        ['ally', 'Seu time'],
        ['enemy', 'Adversário'],
      ],
      side,
      (value) => {
        side = value;
        if (banning) banSlot = firstFreeBan(value);
      },
    );
    if (banning) {
      const slots = setup.banSlots[side].map((id, i) => [
        String(i),
        String(i + 1) + (id ? ' · ' + byId.get(id).name : ''),
      ]);
      addSelect(controls, 'Ban', 'ban-slot', slots, String(banSlot), (value) => {
        banSlot = Number(value);
      });
    } else {
      addSelect(
        controls,
        'Rota',
        'lane',
        lanes.map((r) => [r, laneNames[r]]),
        lane,
        (value) => {
          lane = value;
        },
      );
    }
    header.append(title, controls);
    const grid = make('div', 'suggest-grid');
    const best = banning ? window.BAN_SUGGESTIONS.rank(setup, side) : rank(setup, side, lane);
    for (const [index, proposal] of best.entries()) {
      const champ = proposal.champion,
        card = make('article', 'suggest-card'),
        identity = make('div', 'suggest-champ');
      const img = make('img');
      img.src = 'assets/champions/' + encodeURIComponent(champ.id) + '.webp';
      img.alt = '';
      img.width = 42;
      img.height = 42;
      identity.append(
        img,
        make('h3', '', champ.name),
        make('span', 'suggest-rank', String(index + 1) + 'º'),
      );
      const list = make('ul', 'suggest-reasons');
      for (const reason of proposal.reasons) list.append(make('li', '', reason));
      const use = make(
        'button',
        'suggest-use',
        selected ? 'Trocar por ' + champ.name : (banning ? 'Banir ' : 'Escolher ') + champ.name,
      );
      use.type = 'button';
      use.dataset[mode] = champ.id;
      const matchupLane = banning ? proposal.lane : lane;
      for (const trigger of [identity, use]) {
        trigger.dataset.matchupId = champ.id;
        trigger.dataset.matchupLane = matchupLane;
      }
      use.addEventListener('click', () => {
        if (banning) {
          const slot = banSlot;
          const next = setup.banSlots[side].findIndex((id, i) => !id && i !== slot);
          if (next >= 0) banSlot = next;
          setup.onBan(side, slot, champ.id);
          return;
        }
        const chosenSide = side,
          chosenLane = lane;
        const next = lanes.find((r) => r !== chosenLane && !state[chosenSide][r]);
        if (next) lane = next;
        setup.onPick(chosenSide, chosenLane, champ.id);
      });
      card.append(identity, list);
      if (banning) {
        const position = make('p', 'suggest-projection', 'Rota avaliada');
        position.append(make('strong', '', laneNames[proposal.lane]));
        card.append(position);
      }
      const projection = make(
        'p',
        'suggest-projection',
        banning ? 'Saldo do rival se escolher' : 'Saldo com este pick',
      );
      projection.append(make('strong', '', scoreFormat.format(proposal.score) + ' pts'));
      card.append(projection);
      card.append(use);
      grid.append(card);
    }
    if (!best.length) {
      const opponent = side === 'ally' ? 'enemy' : 'ally';
      const message = banning
        ? lanes.every((r) => setup[opponent][r])
          ? 'O outro time já preencheu as cinco rotas.'
          : 'As rotas abertas do outro time ficaram sem candidatos disponíveis.'
        : 'Todos os campeões disponíveis para esta rota já foram escolhidos ou banidos.';
      grid.append(make('p', 'suggest-none', message));
    }
    const help = make('details', 'suggest-help');
    const method = banning
      ? 'O guia simula as escolhas do rival, inclusive trocas de rota. Considera a ameaça ' +
        'mais forte, as escalações prováveis e o custo de perder uma boa opção para seu time. ' +
        'Ganham prioridade ameaças a vários aliados ao mesmo tempo e campeões que o rival domina. ' +
        'O saldo mostrado é o que o rival teria com o pick na rota avaliada.'
      : 'O saldo mostra a escolha nas posições atuais. Para ordenar as sugestões, o guia ' +
        'combina o saldo das escalações prováveis do rival com o pior cenário de troca. ' +
        'Ganham prioridade os counters de vários adversários ao mesmo tempo e a maestria ' +
        'do titular. O bônus de mono e as sinergias já entram no saldo.';
    help.append(make('summary', '', 'Como as sugestões são ordenadas'), make('p', '', method));
    target.replaceChildren(header, grid, help);
    return best;
  }

  window.PICK_SUGGESTIONS = Object.freeze({ rank, render, focusSlot, focusBan });
})();
