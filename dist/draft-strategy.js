(() => {
  'use strict';

  const { lanes, champions } = window.DRAFT_DATA;
  const byId = new Map(champions.map((champion) => [champion.id, champion]));
  const names = { Top: 'topo', Jungle: 'selva', Mid: 'meio', ADC: 'atirador', Support: 'suporte' };
  const collator = new Intl.Collator('pt-BR');
  const list = new Intl.ListFormat('pt-BR');
  const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  const other = (side) => (side === 'ally' ? 'enemy' : 'ally');
  const direction = (side) => (side === 'ally' ? 1 : -1);
  const name = (id) => byId.get(id).name;
  const mastery = (player, id) => Math.max(0, Math.min(100, Number(player?.mastery?.[id]) || 0));

  function available(setup) {
    const taken = new Set([
      ...Object.values(setup.ally || {}),
      ...Object.values(setup.enemy || {}),
      ...(setup.bans || []),
      ...(setup.seriesLocks?.keys() || []),
    ]);
    return champions.filter((champion) => !taken.has(champion.id));
  }

  // Cada campeão ocupa uma única rota. Só mantenha uma escolha manual fora de
  // posição quando os campeões já escolhidos não couberem em suas rotas naturais.
  function placements(picks = {}) {
    const slots = lanes.filter((lane) => picks[lane]);
    const ids = slots.map((lane) => picks[lane]);
    if (new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) return [];
    const result = [];
    const board = {};
    let fewestOffRole = slots.length;

    function place(index, offRole) {
      if (offRole > fewestOffRole) return;
      if (index === slots.length) {
        if (offRole < fewestOffRole) result.length = 0;
        fewestOffRole = offRole;
        result.push({ ...board });
        return;
      }
      const current = slots[index];
      const champion = byId.get(picks[current]);
      for (const lane of lanes) {
        if (board[lane]) continue;
        const valid = champion.lanes.includes(lane);
        if (!valid && lane !== current) continue;
        board[lane] = champion.id;
        place(index + 1, offRole + Number(!valid));
        delete board[lane];
      }
    }

    place(0, 0);
    return result;
  }

  function sameBoard(a, b) {
    return lanes.every((lane) => (a?.[lane] || '') === (b?.[lane] || ''));
  }

  // Pesos de preferência do guia. O jogo usa 1, 0,45 e 0,22 ao inferir a rota
  // de um flex. A escalação indicada pelo usuário e o treino ajudam a desempatar.
  function formations(setup, side) {
    const current = setup[side] || {};
    return placements(current).map((picks) => {
      let weight = 1;
      let training = 0;
      for (const [lane, id] of Object.entries(picks)) {
        const player = setup.players?.[side]?.[lane];
        const position = byId.get(id).lanes.indexOf(lane);
        weight *= [1, 0.45, 0.22, 0.12][position] ?? 0.04;
        if (current[lane] === id) weight *= 2;
        const practice = mastery(player, id) / 50;
        training += practice;
        weight *= 1 + practice + (player?.mono === id ? 2 : 0);
      }
      return { picks, weight, training, current: sameBoard(current, picks) };
    });
  }

  function analyze(setup, side, own, opponent) {
    return window.DRAFT_ANALYZER.analyze({
      [side]: own,
      [other(side)]: opponent,
      meta: setup.meta,
      players: setup.players,
    });
  }

  // Some as duas direções de um counter entre rotas antes de contar alvos.
  // As relações recíprocas se anulam. Nunca junte alvos de escalações distintas.
  function matchups(result, side, lane, id) {
    const rival = other(side);
    const duel = result.lanes.find((row) => row.lane === lane);
    const net = new Map();
    if (duel?.[rival]) net.set(duel[rival], duel.points);
    for (const row of result.cross) {
      if (row[side] !== id) continue;
      net.set(row[rival], (net.get(row[rival]) || 0) + row.points);
    }
    const wins = [];
    const losses = [];
    for (const [target, points] of net) {
      if (points * direction(side) > 0) wins.push(target);
      if (points * direction(side) < 0) losses.push(target);
    }
    return { wins, losses };
  }

  function evaluate(setup, side, own, opponent, champion, lane) {
    const proposed = { ...own, [lane]: champion.id };
    const result = analyze(setup, side, proposed, opponent);
    const score = result.score * direction(side) || 0;
    const { wins, losses } = matchups(result, side, lane, champion.id);
    const player = setup.players?.[side]?.[lane];
    const training = mastery(player, champion.id);
    // O saldo já inclui mono, meta e sinergias. Maestria e cobertura de
    // múltiplos adversários só influenciam a ordem das recomendações.
    const priority = score + training / 50 + 1.5 * Math.max(0, wins.length - 1);
    return {
      champion,
      lane,
      score,
      priority,
      result,
      wins,
      losses,
      player,
      training,
      proposed,
      opponent,
    };
  }

  function moves(current, next) {
    return Object.entries(next)
      .filter(([lane, id]) => current?.[lane] !== id)
      .map(([lane, id]) => name(id) + ' (' + names[lane] + ')')
      .join(', ');
  }

  function reasonsFor(proposal, side, banning = false) {
    const { champion, result, player, training, wins, losses, opponent } = proposal;
    const reasons = [];
    const opponents = (ids) =>
      list.format(
        ids.map((id) => {
          const position = lanes.find((key) => opponent[key] === id);
          return name(id) + ' (' + names[position] + ')';
        }),
      );
    if (wins.length) {
      reasons.push((banning ? 'Protege ' : 'Vantagem contra ') + opponents(wins) + '.');
    }
    const partners = result.synergies
      .filter((pair) => pair.side === side && (pair.a === champion.id || pair.b === champion.id))
      .map((pair) => name(pair.a === champion.id ? pair.b : pair.a));
    if (partners.length) {
      reasons.push(
        (banning ? 'Impede a dupla com ' : 'Sinergia com ') + list.format(partners) + '.',
      );
    }
    const shownTraining = Math.floor(training);
    if (shownTraining || player?.mono === champion.id) {
      const facts = [];
      if (player.mono === champion.id) facts.push('mono ' + champion.name + ' (+2 no saldo)');
      if (shownTraining) facts.push(shownTraining + ' de maestria');
      reasons.push((player.name || 'Titular') + ' · ' + facts.join(' · ') + '.');
    }
    const meta = result.metaPicks.find((row) => row.side === side && row.id === champion.id);
    if (meta && (meta.tier !== 'B' || (meta.laneTier && meta.laneTier !== meta.tier))) {
      const local =
        meta.laneTier && meta.laneTier !== meta.tier ? ' · ' + meta.laneTier + ' na rota' : '';
      reasons.push('Tier ' + meta.tier + ' no saldo' + local + '.');
    }
    if (!banning && losses.length) reasons.push('Vulnerável a ' + opponents(losses) + '.');
    if (!reasons.length && result.complete) {
      const lead = result.scenarios
        .filter((row) => row.points * direction(side) > 0)
        .sort((a, b) => (b.points - a.points) * direction(side))[0];
      if (lead) reasons.push('A composição leva vantagem em ' + lead.label.toLowerCase() + '.');
    }
    if (!reasons.length) {
      const { early, mid, late } = champion.profile;
      const average = number.format((early + mid + late) / 3);
      reasons.push('Força média de ' + average + '/100 nas três fases do jogo.');
    }
    return reasons;
  }

  function compare(a, b) {
    const mean = ({ profile }) => (profile.early + profile.mid + profile.late) / 3;
    return (
      b.priority - a.priority ||
      b.score - a.score ||
      Number(b.champion.lanes[0] === b.lane) - Number(a.champion.lanes[0] === a.lane) ||
      mean(b.champion) - mean(a.champion) ||
      collator.compare(a.champion.name, b.champion.name)
    );
  }

  window.DRAFT_STRATEGY = Object.freeze({
    placements,
    formations,
    available,
    analyze,
    evaluate,
    other,
    direction,
    compare,
    reasonsFor,
    moves,
  });
})();
