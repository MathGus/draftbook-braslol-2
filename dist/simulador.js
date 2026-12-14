(() => {
  'use strict';
  const { champions, lanes } = window.DRAFT_DATA;
  const seriesRules = window.FEARLESS;
  const byId = new Map(champions.map((champion) => [champion.id, champion]));
  const byName = [...champions].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const laneNames = {
    Top: 'Topo',
    Jungle: 'Selva',
    Mid: 'Meio',
    ADC: 'Atirador',
    Support: 'Suporte',
  };
  const sides = ['ally', 'enemy'];
  const sideNames = { ally: 'Seu time', enemy: 'Adversário' };
  // No quadro do jogo, os dois topos ficam no centro e os suportes nas pontas.
  const pickOrder = { ally: [...lanes].reverse(), enemy: lanes };
  const groupNames = {
    lanes: 'Confrontos de rota',
    cross: 'Counters entre rotas',
    synergies: 'Sinergias',
    mono: 'Jogadores mono',
    meta: 'Meta',
    structure: 'Estrutura da composição',
    scenarios: 'Cenários de jogo',
  };
  const draftKey = 'draftbook.simulator.v1';
  const metaKey = 'draftbook.career-meta.v1';
  const query = new URLSearchParams(location.search);
  const forecastDate = query.get('date');
  const forecastStage = query.get('stage') || undefined;
  const metaQuery = new URLSearchParams();
  if (forecastDate !== null) {
    metaQuery.set('date', forecastDate);
    if (forecastStage) metaQuery.set('stage', forecastStage);
  }
  const metaAddress = forecastDate === null ? 'meta.html' : 'meta.html?' + metaQuery;
  const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });
  const numbers = new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  });
  const textKey = (value) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const searchKeys = new Map(champions.map((c) => [c.id, [c.name, c.id].map(textKey)]));
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const signedClass = (score) =>
    score > 0 ? 'sim-positive' : score < 0 ? 'sim-negative' : 'sim-neutral';
  const blankTeam = () => Object.fromEntries(lanes.map((lane) => [lane, null]));
  const blankBoard = () => ({
    picks: { ally: blankTeam(), enemy: blankTeam() },
    bans: { ally: Array(5).fill(null), enemy: Array(5).fill(null) },
  });
  function getJson(name) {
    try {
      return JSON.parse(localStorage.getItem(name));
    } catch {
      return null;
    }
  }
  function readBoard(saved, excluded) {
    const next = blankBoard();
    const used = new Set(excluded);
    for (const side of sides) {
      for (const lane of lanes) {
        const id = saved?.picks?.[side]?.[lane];
        if (!used.has(id) && byId.has(id)) {
          next.picks[side][lane] = id;
          used.add(id);
        }
      }
      for (let i = 0; i < 5; i++) {
        const id = saved?.bans?.[side]?.[i];
        if (!used.has(id) && byId.has(id)) {
          next.bans[side][i] = id;
          used.add(id);
        }
      }
    }
    return next;
  }
  function restoreDraft() {
    const saved = getJson(draftKey);
    const series = seriesRules.restore(saved?.series, readBoard);
    const board = seriesRules.finished(series) ? series.history.at(-1) : saved;
    return {
      ...readBoard(board, seriesRules.locks(series).keys()),
      metaMode: saved?.metaMode || (saved?.useMeta === false ? 'off' : 'career'),
      manualMeta: window.MANUAL_META.read(saved?.manualMeta),
      manualLineup: saved?.manualLineup ?? null,
      beforeAuto:
        saved?.beforeAuto && !seriesRules.finished(series)
          ? readBoard(saved.beforeAuto, seriesRules.locks(series).keys())
          : null,
      lineup: saved?.lineup ?? null,
      series,
    };
  }
  let state = restoreDraft(),
    meta = null,
    editing = null;
  let metaNotice = '';
  let teams = new Map();
  let careerKey = '';
  let homeTeam = '';
  let rosterDate = '';
  let forecastMode = query.get('meta') || 'career';
  function metaMode() {
    const mode = forecastDate === null ? state.metaMode : forecastMode;
    if (mode === 'manual' && state.manualMeta) return 'manual';
    return mode === 'career' && meta ? 'career' : 'off';
  }
  function activeMeta() {
    const mode = metaMode();
    if (mode === 'manual') return state.manualMeta;
    return mode === 'career' ? meta : null;
  }
  const picker = $('sim-picker');
  const input = $('sim-search');
  function readTeams(value) {
    const roster = value?.roster;
    const entries = Array.isArray(roster?.teams) ? roster.teams : [];
    teams = new Map(
      entries
        .filter((team) => typeof team?.id === 'string' && team.id && team.players)
        .map((team) => [team.id, team]),
    );
    homeTeam = teams.has(roster?.teamId) ? roster.teamId : '';
    careerKey = [value?.source?.seed, homeTeam].join('/');
    const savedDay = new Date(value?.source?.date);
    rosterDate = Number.isFinite(savedDay.getTime()) ? dateFormat.format(savedDay) : '';
    const options = [...teams.values()].sort((a, b) =>
      String(a.name || a.id).localeCompare(b.name || b.id, 'pt-BR'),
    );
    for (const side of sides) {
      const select = $('team-' + side);
      select.replaceChildren(new Option('Sem elenco', ''));
      for (const team of options) {
        const label = team.name && team.name !== team.id ? team.name + ' · ' + team.id : team.id;
        select.add(new Option(label + (team.id === homeTeam ? ' · Seu clube' : ''), team.id));
      }
    }
  }
  function selectedTeams() {
    const manual = metaMode() === 'manual';
    const lineup = manual ? state.manualLineup : state.lineup;
    const saved = lineup?.career === careerKey ? lineup : null;
    const fallback = manual ? '' : homeTeam;
    const ally = saved?.ally === '' || teams.has(saved?.ally) ? saved.ally : fallback;
    const enemy = teams.has(saved?.enemy) && saved.enemy !== ally ? saved.enemy : '';
    return { career: careerKey, ally, enemy };
  }
  function starters() {
    const selected = selectedTeams();
    return {
      ally: teams.get(selected.ally)?.players || {},
      enemy: teams.get(selected.enemy)?.players || {},
    };
  }
  function playerInfo(player, champion, lane) {
    if (!player || !champion?.lanes.includes(lane)) return '';
    const value = Math.floor(player.mastery?.[champion.id] || 0);
    return [player.mono === champion.id ? 'Mono' : '', value > 0 ? 'M ' + value : '']
      .filter(Boolean)
      .join(' · ');
  }
  function readMeta() {
    const value = getJson(metaKey);
    meta =
      value &&
      lanes.every((lane) => ['S', 'A', 'F'].every((t) => Array.isArray(value.lanes?.[lane]?.[t])))
        ? value
        : null;
    metaNotice = '';
    readTeams(meta);
    if (forecastDate === null) {
      const savedDay = new Date(meta?.source?.date);
      if (meta?.source && Number.isFinite(savedDay.getTime())) {
        metaNotice =
          'Meta do save · ' +
          dateFormat.format(savedDay) +
          ' · ' +
          meta.stageLabel +
          ' ' +
          meta.year;
      }
      return;
    }
    if (!meta?.source) {
      metaNotice = meta
        ? 'Reimporte o save para consultar outra data.'
        : 'Carregue o save da carreira para calcular este meta.';
      meta = null;
      return;
    }
    try {
      const date = window.CAREER_META.dateFromInput(forecastDate);
      meta = window.CAREER_META.project(meta, date, forecastStage);
      metaNotice =
        (meta.projection ? 'Meta-base' : 'Meta do save') +
        ' · ' +
        dateFormat.format(date) +
        ' · ' +
        meta.stageLabel +
        ' ' +
        meta.year;
    } catch {
      metaNotice = 'Confira a data e a etapa na consulta de meta.';
      meta = null;
    }
  }
  function saveDraft() {
    try {
      localStorage.setItem(draftKey, JSON.stringify(state));
      $('storage-warning').hidden = true;
    } catch {
      $('storage-warning').hidden = false;
    }
  }
  function allUsed() {
    const used = new Map();
    for (const [id, game] of seriesRules.locks(state.series)) {
      used.set(id, 'Fearless · Jogo ' + game);
    }
    for (const side of sides) {
      for (const lane of lanes)
        if (state.picks[side][lane])
          used.set(state.picks[side][lane], sideNames[side] + ' · ' + laneNames[lane]);
      for (const id of state.bans[side]) if (id) used.set(id, 'Ban · ' + sideNames[side]);
    }
    return used;
  }
  const current = (slot) =>
    slot.kind === 'pick' ? state.picks[slot.side][slot.slot] : state.bans[slot.side][slot.slot];
  function change(slot, id) {
    if (seriesRules.finished(state.series) || !slot || !sides.includes(slot.side)) return false;
    const isPick = slot.kind === 'pick';
    if (
      isPick
        ? !lanes.includes(slot.slot)
        : slot.kind !== 'ban' || !/^[0-4]$/.test(String(slot.slot))
    )
      return false;
    if (id !== null && !byId.has(id)) return false;
    if (current(slot) === id) return true;
    if (id && allUsed().has(id)) return false;
    (isPick ? state.picks : state.bans)[slot.side][slot.slot] = id;
    state.beforeAuto = null;
    saveDraft();
    render();
    return true;
  }
  function image(id) {
    const img = el('img');
    img.alt = '';
    img.decoding = 'async';
    img.src = 'assets/champions/' + encodeURIComponent(id) + '.webp';
    return img;
  }
  function movePick(side, from, to, expectedId) {
    if (seriesRules.finished(state.series)) return false;
    if (!sides.includes(side) || !lanes.includes(from) || !lanes.includes(to) || from === to)
      return false;
    const team = state.picks[side];
    const moving = team[from],
      displaced = team[to];
    if (!moving || moving !== expectedId) return false;
    [team[from], team[to]] = [displaced, moving];
    state.beforeAuto = null;
    saveDraft();
    render();
    const message = byId.get(moving).name + ' em ' + laneNames[to];
    $('sim-swap-status').textContent =
      sideNames[side] +
      ' · ' +
      message +
      (displaced ? ' e ' + byId.get(displaced).name + ' em ' + laneNames[from] : '') +
      '.';
    if (picker.open) {
      editing.slot = to;
      closePicker();
    } else {
      $('sim-picks-' + side)
        .querySelector('[data-slot="' + to + '"]')
        .focus({ preventScroll: true });
    }
    return true;
  }

  function showMoveControls() {
    const id = editing.kind === 'pick' && current(editing);
    $('sim-swap-controls').hidden = !id;
    if (!id) return;
    const select = $('sim-swap-lane');
    select.dataset.sourceId = id;
    select.replaceChildren(new Option('Escolha a rota', ''));
    for (const lane of lanes) {
      if (lane === editing.slot) continue;
      const occupant = byId.get(state.picks[editing.side][lane]);
      select.add(new Option(laneNames[lane] + ' · ' + (occupant?.name || 'Livre'), lane));
    }
    $('sim-swap-action').disabled = true;
    $('sim-swap-action').textContent = 'Mover';
  }
  function slotButton(side, kind, slot, player) {
    const item = { side, kind, slot },
      id = current(item),
      champ = byId.get(id);
    const label = kind === 'pick' ? laneNames[slot] : 'Ban ' + (Number(slot) + 1);
    const button = el('button', 'sim-slot');
    button.type = 'button';
    button.disabled = seriesRules.finished(state.series);
    Object.assign(button.dataset, { side, kind, slot, filled: String(Boolean(id)) });
    const accessibleName =
      sideNames[side] + ' · ' + label + ' · ' + (champ ? champ.name : 'Selecionar campeão');
    button.setAttribute('aria-label', accessibleName);
    button.title = accessibleName;
    button.setAttribute('aria-haspopup', 'dialog');
    if (kind === 'pick') button.append(el('span', 'slot-route', label));
    const frame = el('span', 'slot-portrait');
    frame.append(champ ? image(id) : el('span', 'slot-plus', '+'));
    button.append(frame);
    if (kind === 'pick') {
      button.append(el('span', 'slot-name', champ?.name || ''));
      if (player) {
        const info = playerInfo(player, champ, slot);
        const line = el('span', 'slot-player', player.name);
        line.title = player.name;
        button.append(line);
        if (info) button.append(el('span', 'slot-mastery', info));
        button.title += ' · ' + player.name + (info ? ' · ' + info.replace('M ', 'Maestria ') : '');
        button.setAttribute('aria-label', button.title);
      }
    }
    return champ
      ? window.MATCHUP_PREVIEW.wrapSlot(button, champ.id, kind === 'pick' ? slot : null)
      : button;
  }

  function renderTeams(players) {
    const selected = selectedTeams();
    const hint = $('roster-hint');
    hint.hidden = !teams.size && !meta;
    if (!teams.size) {
      hint.textContent =
        'Para incluir os titulares, importe um save com elencos em Meta da carreira.';
    } else if (!selected.ally && !selected.enemy) {
      hint.textContent =
        'Escolha um elenco do save de ' + rosterDate + ' para incluir maestrias e jogadores mono.';
    } else {
      hint.textContent =
        'Titulares do save de ' +
        rosterDate +
        ' · M indica maestria. Um mono em sua rota soma 2 pontos.';
    }
    for (const side of sides) {
      const select = $('team-' + side);
      select.hidden = !teams.size;
      select.value = selected[side];
      const other = selected[side === 'ally' ? 'enemy' : 'ally'];
      for (const option of select.options) option.disabled = !!other && option.value === other;
      $('sim-picks-' + side).replaceChildren(
        ...pickOrder[side].map((lane) => slotButton(side, 'pick', lane, players[side][lane])),
      );
      $('sim-bans-' + side).replaceChildren(
        ...state.bans[side].map((_, i) => slotButton(side, 'ban', i)),
      );
      $('sim-counter-' + side).textContent =
        Object.values(state.picks[side]).filter(Boolean).length + '/5 picks';
    }
  }
  function showPickerContext(slot) {
    const position = slot.kind === 'pick' ? laneNames[slot.slot] : 'Ban ' + (Number(slot.slot) + 1);
    const player = slot.kind === 'pick' && starters()[slot.side][slot.slot];
    $('sim-picker-context').textContent = [sideNames[slot.side], position, player?.name]
      .filter(Boolean)
      .join(' · ');
  }
  function showPicker(slot) {
    if (seriesRules.finished(state.series)) return;
    editing = slot;
    const ranked =
      slot.kind === 'pick'
        ? window.PICK_SUGGESTIONS.focusSlot(slot.side, slot.slot)
        : window.PICK_SUGGESTIONS.focusBan(slot.side, Number(slot.slot));
    showPickerContext(slot);
    $('sim-picker-title').textContent = slot.kind === 'pick' ? 'Escolher campeão' : 'Banir campeão';
    showMoveControls();
    $('sim-remove').hidden = !current(slot);
    $('sim-remove').textContent = slot.kind === 'pick' ? 'Remover escolha' : 'Remover banimento';
    $('sim-flex-control').hidden = slot.kind === 'ban';
    $('sim-allow-flex').checked =
      slot.kind === 'pick' &&
      Boolean(current(slot)) &&
      !byId.get(current(slot)).lanes.includes(slot.slot);
    input.value = '';
    renderPool(ranked);
    picker.showModal();
    picker.scrollTop = 0;
    input.focus({ preventScroll: true });
  }
  function renderPool(ranked) {
    if (!editing) return;
    window.MATCHUP_PREVIEW.close();
    const term = textKey(input.value);
    const used = allUsed(),
      selected = current(editing);
    const isBan = editing.kind === 'ban';
    let suggestions = [];
    if (Array.isArray(ranked)) suggestions = ranked;
    else if (!input.value.trim()) {
      const board = suggestionState();
      suggestions = isBan
        ? window.BAN_SUGGESTIONS?.rank(board, editing.side) || []
        : window.PICK_SUGGESTIONS?.rank(board, editing.side, editing.slot) || [];
    }
    $('picker-suggest').hidden = !suggestions.length;
    $('picker-suggest').dataset.kind = editing.kind;
    $('picker-suggest-title').textContent = isBan
      ? 'Banimentos sugeridos'
      : 'Sugeridos para este pick';
    $('picker-suggest-list').replaceChildren(
      ...suggestions.map(({ champion, lane, reasons, wins }) => {
        const button = el('button', isBan ? 'quick-pick quick-ban' : 'quick-pick');
        button.type = 'button';
        button.dataset.id = champion.id;
        button.dataset.matchupId = champion.id;
        button.dataset.matchupLane = isBan ? lane : editing.slot;
        const reason = (reasons || []).join(' ');
        const label = (isBan ? 'Banir ' : 'Escolher ') + champion.name;
        button.title = [label, laneNames[lane], reason].filter(Boolean).join(' · ');
        button.setAttribute('aria-label', button.title);
        button.append(image(champion.id), el('span', '', champion.name));
        if (reasons?.[0]) {
          const summary =
            wins.length > 1
              ? (isBan ? 'Protege ' : 'Vantagem contra ') +
                championList.format(wins.map(name)) +
                '.'
              : reasons[0];
          button.append(el('small', 'quick-reason', summary));
        }
        return button;
      }),
    );
    const flex = $('sim-allow-flex').checked;
    const pool = byName.filter(
      (c) =>
        (editing.kind === 'ban' || flex || c.lanes.includes(editing.slot)) &&
        searchKeys.get(c.id).some((key) => key.includes(term)),
    );
    const player = !isBan && starters()[editing.side][editing.slot];
    const poolMeta = activeMeta();
    const tiers = window.DRAFT_ANALYZER.globalTiers(poolMeta);
    $('pool-tier-note').hidden = !poolMeta;
    $('pool-tier-note').textContent = isBan
      ? 'Os bans mostram o tier usado no cálculo do draft.'
      : 'O primeiro tier é o da rota. Se o cálculo usar outro tier, ele aparece ao lado.';
    const output = document.createDocumentFragment();
    for (const champion of pool) {
      const button = el('button', 'sim-choice');
      button.type = 'button';
      button.dataset.id = champion.id;
      button.dataset.matchupId = champion.id;
      if (!isBan) button.dataset.matchupLane = editing.slot;
      const taken = used.get(champion.id);
      button.disabled = Boolean(taken && champion.id !== selected);
      button.title = champion.name + (taken ? ' · ' + taken : '');
      button.setAttribute('aria-label', button.title);
      const art = image(champion.id);
      art.loading = 'lazy';
      button.append(art, el('span', 'choice-name', champion.name));
      if (poolMeta && !taken) {
        const tier = tiers.get(champion.id) || 'B';
        const laneTier = !isBan && window.CAREER_META.tierFor(poolMeta, editing.slot, champion.id);
        const different = laneTier && laneTier !== tier;
        const badge = el(
          'span',
          'meta-badge choice-tier',
          different ? laneTier + ' → ' + tier : tier,
        );
        badge.dataset.tier = tier;
        const explanation = (laneTier ? 'Rota ' + laneTier + ' · ' : '') + 'Draft ' + tier;
        badge.title = explanation;
        button.title += ' · ' + explanation;
        button.setAttribute('aria-label', button.title);
        button.append(badge);
      }
      const info = playerInfo(player, champion, editing.slot);
      if (info) {
        button.append(el('span', 'choice-mastery', info.replace('M ', 'Maestria ')));
        button.title += ' · ' + player.name + ' · ' + info.replace('M ', 'Maestria ');
        button.setAttribute('aria-label', button.title);
      }
      if (taken)
        button.append(el('span', 'choice-state', champion.id === selected ? 'Atual' : taken));
      output.append(button);
    }
    $('sim-pool').replaceChildren(output);
    $('sim-pool').scrollTop = 0;
    $('sim-pool-count').textContent = pool.length + (pool.length === 1 ? ' campeão' : ' campeões');
    $('sim-pool-empty').hidden = Boolean(pool.length);
  }
  function closePicker() {
    if (!picker.open) return;
    picker.close();
  }
  const points = (score) => el('b', 'sim-points ' + signedClass(score), numbers.format(score));
  function breakdownLine(label, score, subtext, unit = '') {
    const li = el('li'),
      line = el('div', 'sim-line');
    const value = points(score);
    value.append(unit);
    line.append(el('span', '', label), value);
    li.append(line);
    if (subtext) li.append(el('span', 'minor', subtext));
    return li;
  }
  function panel(title, rows, empty) {
    const block = el('section', 'sim-panel');
    block.append(el('h3', '', title));
    if (!rows.length) block.append(el('p', 'empty-detail', empty));
    else {
      const list = el('ul');
      list.append(...rows);
      block.append(list);
    }
    return block;
  }
  const name = (id) => byId.get(id)?.name || '';
  const championList = new Intl.ListFormat('pt-BR');
  function showFlexRisk(setup, result) {
    const box = $('flex-risk');
    box.hidden = true;
    if (!result.picked.enemy || !result.picked.ally) return;
    let worst = result.score;
    let alternative;
    for (const enemy of window.DRAFT_STRATEGY.placements(setup.enemy)) {
      const { score } = window.DRAFT_ANALYZER.analyze({ ...setup, enemy });
      if (score < worst) {
        worst = score;
        alternative = enemy;
      }
    }
    if (!alternative) return;
    const changes = lanes
      .filter((lane) => alternative[lane] && alternative[lane] !== setup.enemy[lane])
      .map((lane) => name(alternative[lane]) + ' em ' + laneNames[lane]);
    box.replaceChildren(
      el('strong', '', 'Risco de troca de rota'),
      ' · Com ' +
        championList.format(changes) +
        ', seu saldo pode cair de ' +
        numbers.format(result.score) +
        ' para ' +
        numbers.format(worst) +
        '.',
    );
    box.hidden = false;
  }
  function renderVerdict(result, count) {
    $('sim-verdict').textContent = count ? result.verdict : 'Aguardando picks';
    $('draft-share').hidden = !count;
    if (!count) return;
    $('share-ally').textContent = 'Seu time ' + result.percentage + '%';
    $('share-enemy').textContent = 100 - result.percentage + '% Rival';
    $('share-stage').textContent = result.complete ? 'Draft' : 'Parcial';
    $('share-bar').style.width = result.percentage + '%';
  }
  function detailsBlock(result, expanded) {
    const fold = el('details', 'sim-panel analysis-fold');
    fold.id = 'analysis-details';
    fold.open = expanded;
    fold.append(el('summary', '', 'Detalhes da composição e do meta'));
    const sub = el('div', 'fold-body');
    if (result.monos.length) {
      sub.append(
        panel(
          'Jogadores mono',
          result.monos.map((row) =>
            breakdownLine(
              row.player + ' · ' + name(row.id),
              row.points,
              sideNames[row.side] + ' · ' + laneNames[row.lane],
            ),
          ),
        ),
      );
    }
    sub.append(
      panel(
        'Counters entre rotas',
        result.cross.map((row) => breakdownLine(row.reason, row.points)),
        'Nenhum counter entre rotas neste draft.',
      ),
    );
    sub.append(
      panel(
        'Influência do meta',
        result.metaPicks.map((row) =>
          breakdownLine(
            name(row.id) + ' · Draft ' + row.tier,
            row.points,
            sideNames[row.side] +
              ' · ' +
              laneNames[row.lane] +
              (row.laneTier ? ' · Rota ' + row.laneTier : ' · Fora de posição'),
          ),
        ),
        'Ative o meta e selecione campeões para ver seus tiers.',
      ),
    );
    sub.append(
      panel(
        'Estrutura',
        result.structure.map((row) => breakdownLine(row.reason, row.points, sideNames[row.side])),
        'As duas composições precisam estar completas para comparar a estrutura.',
      ),
    );
    sub.append(
      panel(
        'Cenários de jogo',
        result.scenarios.map((row) =>
          breakdownLine(
            row.label,
            row.points,
            Math.round(row.ally) + ' × ' + Math.round(row.enemy) + ' de força',
          ),
        ),
        'Os cenários são calculados quando os dois times completam seus picks.',
      ),
    );
    fold.append(sub);
    return fold;
  }
  function combatBlock(result, expanded) {
    const effects = window.DRAFT_ANALYZER.effects(result);
    const fold = el('details', 'sim-panel analysis-fold');
    fold.id = 'combat-details';
    fold.open = expanded;
    fold.append(el('summary', '', 'Efeitos do draft em combate'));
    const body = el('div', 'fold-body');
    for (const [index, side] of sides.entries()) {
      const rows = effects.champions
        .filter((champion) => champion.side === side)
        .map((champion) => {
          const factors = [laneNames[champion.lane]];
          if (result.metaUsed)
            factors.push(
              'Tier ' + champion.tier + ' ' + numbers.format(champion.tierPercent) + '%',
            );
          if (champion.offPercent) factors.push('Fora de posição −6%');
          return breakdownLine(name(champion.id), champion.totalPercent, factors.join(' · '), '%');
        });
      body.append(
        panel(sideNames[side] + ' · força', [
          breakdownLine(
            'Bônus coletivo',
            effects.team[index],
            'Já incluído nos valores abaixo.',
            '%',
          ),
          ...rows,
        ]),
      );
    }
    body.append(
      panel(
        'Dano nos confrontos',
        effects.pairs.map((pair) =>
          breakdownLine(
            name(pair.ally) + ' contra ' + name(pair.enemy),
            pair.percent,
            'No sentido inverso, ' + numbers.format(-pair.percent) + '%.',
            '%',
          ),
        ),
        'Nenhum modificador direto entre esses campeões.',
      ),
      panel(
        'Dano em lutas',
        sides.map((side, index) =>
          breakdownLine(
            sideNames[side],
            effects.fight[index],
            'Com seis ou mais participantes.',
            '%',
          ),
        ),
      ),
    );
    fold.append(
      el(
        'p',
        'sim-hint',
        'A força combina os fatores de equipe, tier e posição por multiplicação. Os efeitos de dano dependem de quem participa de cada luta.',
      ),
      body,
    );
    return fold;
  }
  function renderAnalysis(result) {
    const count = result.picked.ally + result.picked.enemy;
    const bans = sides.reduce((sum, side) => sum + state.bans[side].filter(Boolean).length, 0);
    $('sim-progress').textContent = count + ' de 10 picks · ' + bans + ' de 10 bans';
    $('sim-score').textContent = numbers.format(result.score);
    $('sim-score').className = signedClass(result.score);
    renderVerdict(result, count);
    $('sim-analysis-state').textContent = result.complete ? '5 × 5 completo' : 'Draft parcial';
    $('sim-analysis-hint').textContent =
      'Pontos positivos favorecem seu time. ' +
      (result.complete
        ? 'O percentual estima a vantagem do draft. O resultado da partida também depende do jogo em campo.'
        : 'Estrutura e cenários entram no cálculo quando os dez picks estão definidos.');
    $('sim-reset').disabled = count + bans === 0 || seriesRules.finished(state.series);
    $('auto-open').hidden = Boolean(state.beforeAuto) || seriesRules.finished(state.series);
    $('auto-open').disabled = count + bans === 20;
    $('auto-undo').hidden = !state.beforeAuto;
    const manual = metaMode() === 'manual';
    $('sim-meta-mode').value = metaMode();
    $('career-option').disabled = !meta;
    $('edit-manual').textContent = state.manualMeta ? 'Editar manual' : 'Definir manual';
    const context = $('sim-meta-context');
    const link = el(
      'a',
      '',
      meta
        ? 'Consultar por data'
        : forecastDate === null
          ? 'Carregar meu save'
          : 'Abrir meta da carreira',
    );
    link.href = metaAddress;
    context.replaceChildren();
    if (manual) context.append('Meta manual · Multiplayer', el('br'));
    else if (metaNotice) context.append(metaNotice, el('br'));
    if (meta || manual) {
      const alternative = result.metaUsed
        ? result.score - result.breakdown.meta
        : window.DRAFT_ANALYZER.analyze({ ...state.picks, players: starters(), meta }).score;
      context.append(
        (result.metaUsed ? 'Sem meta: ' : 'Com meta: ') +
          numbers.format(Math.round(alternative * 10) / 10) +
          ' · ',
        link,
      );
    } else context.append(metaNotice ? '' : 'Draft sem meta. ', link);
    const analysis = $('sim-analysis');
    const expanded = $('analysis-details')?.open;
    const combatExpanded = $('combat-details')?.open;
    const lanesRows = result.lanes
      .filter((row) => row.ally && row.enemy)
      .map((row) =>
        breakdownLine(
          name(row.ally) + ' × ' + name(row.enemy),
          row.points,
          laneNames[row.lane] + ' · ' + (row.reason || 'Confronto neutro.'),
        ),
      );
    const pairs = result.synergies.map((row) =>
      breakdownLine(
        name(row.a) + ' + ' + name(row.b),
        row.points,
        sideNames[row.side] + ' · ' + row.title,
      ),
    );
    analysis.replaceChildren(
      panel(
        'Confrontos de rota',
        lanesRows,
        'Escolha os campeões dos dois lados na mesma rota para comparar o confronto.',
      ),
      panel(
        'Sinergias ativas',
        pairs,
        'As duplas cadastradas aparecem quando seus dois campeões ocupam as posições certas.',
      ),
      panel(
        'O que mais pesa',
        result.reasons.slice(0, 4).map((row) => breakdownLine(row.text, row.points)),
        'Ainda não há fatores pontuando neste draft.',
      ),
      panel(
        'Composição do saldo',
        Object.entries(result.breakdown).map(([key, value]) =>
          breakdownLine(groupNames[key], value),
        ),
      ),
      detailsBlock(result, expanded),
    );
    if (result.complete) analysis.append(combatBlock(result, combatExpanded));
  }
  function suggestionState() {
    return {
      ...state.picks,
      bans: [...state.bans.ally, ...state.bans.enemy].filter(Boolean),
      seriesLocks: seriesRules.locks(state.series),
      banSlots: state.bans,
      players: starters(),
      meta: activeMeta(),
      onPick: (side, lane, id) => change({ side, kind: 'pick', slot: lane }, id),
      onBan: (side, slot, id) => change({ side, kind: 'ban', slot }, id),
    };
  }
  function render() {
    dragControls.cancel();
    window.MATCHUP_PREVIEW.close();
    const setup = suggestionState();
    seriesView.render(state);
    renderTeams(setup.players);
    const result = window.DRAFT_ANALYZER.analyze(setup);
    renderAnalysis(result);
    showFlexRisk(setup, result);
    const suggestions = $('pick-suggestions');
    suggestions.hidden = seriesRules.finished(state.series);
    if (!suggestions.hidden) window.PICK_SUGGESTIONS?.render(setup);
  }

  function updateSeries(series, board) {
    state = { ...state, picks: board.picks, bans: board.bans, series, beforeAuto: null };
    saveDraft();
    render();
  }
  const seriesView = window.FEARLESS_VIEW.bind({
    onFormat(bestOf) {
      if (bestOf === state.series.bestOf) return;
      const board = state.series.history.length ? blankBoard() : state;
      updateSeries(seriesRules.empty(bestOf), board);
    },
    onResult(winner) {
      const series = seriesRules.record(state.series, state, winner);
      if (series) updateSeries(series, seriesRules.finished(series) ? state : blankBoard());
    },
    onUndo() {
      const last = state.series.history.at(-1);
      const series = seriesRules.undo(state.series);
      if (series) updateSeries(series, readBoard(last, seriesRules.locks(series).keys()));
    },
    onRestart() {
      updateSeries(seriesRules.empty(state.series.bestOf), blankBoard());
    },
  });
  const dragControls = window.DRAFT_SWAP.bind($('sim-board'), movePick);
  for (const side of sides) {
    $('team-' + side).addEventListener('change', (event) => {
      const key = metaMode() === 'manual' ? 'manualLineup' : 'lineup';
      state[key] = { ...selectedTeams(), [side]: event.target.value };
      saveDraft();
      render();
    });
  }
  $('sim-swap-lane').addEventListener('change', (event) => {
    const lane = event.target.value;
    $('sim-swap-action').disabled = !lane;
    $('sim-swap-action').textContent = state.picks[editing.side][lane] ? 'Trocar' : 'Mover';
  });
  $('sim-swap-action').addEventListener('click', () => {
    if (editing?.kind !== 'pick') return;
    const select = $('sim-swap-lane');
    movePick(editing.side, editing.slot, select.value, select.dataset.sourceId);
  });
  $('sim-board').addEventListener('click', (event) => {
    const button = event.target.closest('.sim-slot');
    if (button) {
      const { side, kind, slot } = button.dataset;
      showPicker({ side, kind, slot });
    }
  });
  input.addEventListener('input', renderPool);
  $('sim-allow-flex').addEventListener('change', renderPool);
  $('picker-suggest-list').addEventListener('click', (event) => {
    const button = event.target.closest('.quick-pick');
    if (button && change(editing, button.dataset.id)) closePicker();
  });
  $('sim-pool').addEventListener('click', (event) => {
    const button = event.target.closest('.sim-choice');
    if (button && !button.disabled && change(editing, button.dataset.id)) closePicker();
  });
  $('sim-remove').addEventListener('click', () => {
    if (change(editing, null)) closePicker();
  });
  $('picker-close').addEventListener('click', closePicker);
  picker.addEventListener('close', () => {
    if (!editing) return;
    const { side, kind, slot } = editing;
    editing = null;
    document
      .querySelector(
        '.sim-slot[data-side="' + side + '"][data-kind="' + kind + '"][data-slot="' + slot + '"]',
      )
      ?.focus({ preventScroll: true });
  });
  for (const dlg of [picker, $('sim-reset-dialog'), $('auto-dialog')])
    dlg.addEventListener('click', (event) => {
      if (event.target !== dlg) return;
      const box = dlg.getBoundingClientRect();
      if (
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom
      )
        dlg.close();
    });
  function setMetaMode(mode) {
    state.metaMode = mode;
    saveDraft();
    if (forecastDate !== null) {
      forecastMode = mode;
      const url = new URL(location.href);
      if (mode === 'career') url.searchParams.delete('meta');
      else url.searchParams.set('meta', mode);
      history.replaceState(null, '', url);
    }
    render();
  }
  function editManual() {
    window.MANUAL_META.open(state.manualMeta, (value) => {
      state.manualMeta = value;
      if (value) setMetaMode('manual');
      else {
        state.manualLineup = null;
        setMetaMode(metaMode());
      }
    });
  }
  $('edit-manual').addEventListener('click', editManual);
  $('sim-meta-mode').addEventListener('change', (event) => {
    const mode = event.target.value;
    if (mode === 'manual' && !state.manualMeta) {
      event.target.value = metaMode();
      editManual();
    } else setMetaMode(mode);
  });
  $('auto-open').addEventListener('click', () => {
    $('auto-error').hidden = true;
    $('auto-dialog').showModal();
  });
  $('auto-cancel').addEventListener('click', () => $('auto-dialog').close());
  $('auto-confirm').addEventListener('click', () => {
    if (seriesRules.finished(state.series) || !$('auto-dialog').open) return;
    const board = window.AUTO_DRAFT.complete(suggestionState(), $('auto-first').value);
    if (!board) {
      $('auto-error').hidden = false;
      return;
    }
    $('auto-dialog').close();
    const beforeAuto = { picks: state.picks, bans: state.bans };
    state = { ...state, ...board, beforeAuto };
    saveDraft();
    render();
    $('auto-undo').focus({ preventScroll: true });
  });
  $('auto-undo').addEventListener('click', () => {
    if (!state.beforeAuto || seriesRules.finished(state.series)) return;
    updateSeries(state.series, state.beforeAuto);
    $('auto-open').focus({ preventScroll: true });
  });
  $('sim-reset').addEventListener('click', () => {
    $('sim-reset-dialog').showModal();
    $('reset-cancel').focus();
  });
  $('reset-cancel').addEventListener('click', () => $('sim-reset-dialog').close());
  $('reset-confirm').addEventListener('click', () => {
    $('sim-reset-dialog').close();
    if (seriesRules.finished(state.series)) return;
    updateSeries(state.series, blankBoard());
    $('sim-picks-ally').querySelector('.sim-slot').focus({ preventScroll: true });
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) state = restoreDraft();
    readMeta();
    render();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === metaKey || event.key === null) readMeta();
    if (event.key === draftKey || event.key === null) {
      closePicker();
      window.MANUAL_META.close();
      $('auto-dialog').close();
      if ($('sim-reset-dialog').open) $('sim-reset-dialog').close();
      state = restoreDraft();
    }
    render();
    if (picker.open) {
      showPickerContext(editing);
      showMoveControls();
      renderPool();
    }
  });
  readMeta();
  render();
})();
