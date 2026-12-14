(() => {
  'use strict';

  const strategy = window.DRAFT_STRATEGY;
  const { lanes } = window.DRAFT_DATA;
  const laneNames = {
    Top: 'topo',
    Jungle: 'selva',
    Mid: 'meio',
    ADC: 'atirador',
    Support: 'suporte',
  };
  const list = new Intl.ListFormat('pt-BR');
  const scoreFormat = new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  });

  // A referência para um ban é a melhor formação que já estava disponível.
  // Mover um flex pode custar o confronto, o bônus de mono e o treino do titular.
  function openings(setup, side) {
    const opponent = setup[strategy.other(side)] || {};
    const options = [];
    let bestBefore = -Infinity;
    for (const formation of strategy.formations(setup, side)) {
      const open = lanes.filter((lane) => !formation.picks[lane]);
      if (!open.length) continue;
      const before = strategy.analyze(setup, side, formation.picks, opponent);
      const value = before.score * strategy.direction(side) + formation.training;
      bestBefore = Math.max(bestBefore, value);
      options.push({ ...formation, open });
    }
    return { options, bestBefore };
  }

  function opportunities(setup, side, formations, champion) {
    const opponent = setup[strategy.other(side)] || {};
    const routes = new Set();
    let strongest;
    let highestScore;
    let weighted = 0;
    let total = 0;
    for (const { picks, open, weight, training } of formations.options) {
      total += weight;
      let bestInFormation = -Infinity;
      for (const lane of champion.lanes) {
        if (!open.includes(lane)) continue;
        routes.add(lane);
        const pick = strategy.evaluate(setup, side, picks, opponent, champion, lane);
        const gain = pick.priority + training - formations.bestBefore;
        if (!highestScore || pick.score > highestScore.score) {
          highestScore = { score: pick.score, picks, lane };
        }
        if (
          !strongest ||
          gain > strongest.gain ||
          (gain === strongest.gain && weight > strongest.weight)
        ) {
          strongest = { ...pick, gain, picks, weight };
        }
        bestInFormation = Math.max(bestInFormation, gain);
      }
      // A mesma escalação não fica mais provável por ter várias rotas abertas.
      weighted += weight * Math.max(0, bestInFormation);
    }
    if (!strongest) return null;
    const priority = 0.65 * strongest.gain + 0.35 * (weighted / total) + 0.2 * (routes.size - 1);
    return { ...strongest, priority, openLanes: [...routes], highestScore };
  }

  function rank(setup, banningSide) {
    if (!setup || !['ally', 'enemy'].includes(banningSide)) return [];
    const pickingSide = strategy.other(banningSide);
    const theirs = openings(setup, pickingSide);
    if (!theirs.options.length) return [];
    const ours = openings(setup, banningSide);
    const proposals = [];
    for (const champion of strategy.available(setup)) {
      const threat = opportunities(setup, pickingSide, theirs, champion);
      if (!threat) continue;
      const own = opportunities(setup, banningSide, ours, champion);
      // Um ban também tira o campeão do nosso time. Preserve opções que
      // resolveriam um confronto, ativariam uma dupla ou aproveitariam treino.
      const cost = 0.7 * Math.max(0, own?.gain || 0);
      proposals.push({ ...threat, priority: threat.priority - cost, cost, own });
    }
    return proposals
      .sort(strategy.compare)
      .slice(0, 3)
      .map((proposal) => {
        const { highestScore } = proposal;
        const reasons = strategy.reasonsFor(proposal, pickingSide, true);
        const moves = strategy.moves(setup[pickingSide], proposal.picks);
        if (moves) reasons.push('Cenário com ' + moves + '.');
        if (highestScore.score > proposal.score) {
          const alternative = { ...highestScore.picks, [highestScore.lane]: proposal.champion.id };
          const changes = strategy.moves(proposal.proposed, alternative);
          reasons.push(
            'Com ' +
              changes +
              ', o saldo rival chega a ' +
              scoreFormat.format(highestScore.score) +
              '.',
          );
        } else if (proposal.openLanes.length > 1) {
          const routes = list.format(proposal.openLanes.map((lane) => laneNames[lane]));
          reasons.push('Rotas possíveis · ' + routes + '.');
        }
        if (proposal.cost > 0) {
          const { player, lane, training } = proposal.own;
          const title = player?.name ? player.name + ' (' + laneNames[lane] + ')' : 'Seu time';
          const detail = training >= 1 ? ' · maestria ' + Math.floor(training) : '';
          reasons.push(title + ' também perde essa opção' + detail + '.');
        }
        return { ...proposal, worstScore: highestScore.score, reasons };
      });
  }

  window.BAN_SUGGESTIONS = Object.freeze({ rank });
})();
