(() => {
  'use strict';

  const { lanes } = window.DRAFT_DATA;
  const strategy = window.DRAFT_STRATEGY;
  // A e B representam a equipe que abre o draft e a que responde.
  const order = [
    'ba',
    'bb',
    'ba',
    'bb',
    'ba',
    'bb',
    'pa',
    'pb',
    'pb',
    'pa',
    'pa',
    'pb',
    'bb',
    'ba',
    'bb',
    'ba',
    'pb',
    'pa',
    'pa',
    'pb',
  ];

  function choose(candidates, random) {
    const options = candidates.sort(strategy.compare).slice(0, 8);
    if (!options.length) return null;
    // Dê variedade a opções próximas, reduzindo a chance de um sacrifício grande.
    const weights = options.map((item) => Math.exp((item.priority - options[0].priority) / 0.65));
    let draw = random() * weights.reduce((sum, weight) => sum + weight, 0);
    return options.find((_, index) => (draw -= weights[index]) <= 0) || options[0];
  }

  function pickOptions(setup, side) {
    const open = lanes.filter((lane) => !setup[side][lane]);
    return open.flatMap((lane) =>
      window.PICK_SUGGESTIONS.rank(setup, side, lane).map((option) => {
        const { profile, lanes: positions } = option.champion;
        const average = (profile.early + profile.mid + profile.late) / 3;
        const flex = positions.some((other) => other !== lane && open.includes(other));
        const preference = (average - 55) / 22 + (positions[0] === lane ? 0.25 : -0.25);
        return {
          ...option,
          priority: option.priority + preference + (flex ? 0.4 : 0),
        };
      }),
    );
  }

  function banOptions(setup, side) {
    const opponent = strategy.other(side);
    if (lanes.some((lane) => !setup[opponent][lane])) {
      return window.BAN_SUGGESTIONS.rank(setup, side);
    }
    // Num draft preenchido à mão, os picks podem vir antes dos bans. Nesse caso
    // reserve os cinco picks e avalie as alternativas que o adversário teria.
    return window.BAN_SUGGESTIONS.rank(
      {
        ...setup,
        [opponent]: {},
        bans: [...setup.bans, ...Object.values(setup[opponent])],
      },
      side,
    );
  }

  function complete(setup, first = 'ally', random = Math.random) {
    const picks = { ally: { ...setup.ally }, enemy: { ...setup.enemy } };
    const bans = { ally: [...setup.banSlots.ally], enemy: [...setup.banSlots.enemy] };
    const remaining = {
      ally: Object.values(picks.ally).filter(Boolean).length,
      enemy: Object.values(picks.enemy).filter(Boolean).length,
    };
    const banIndex = { ally: 0, enemy: 0 };
    const tiers = window.DRAFT_ANALYZER.globalTiers(setup.meta);
    for (const turn of order) {
      const side = turn[1] === 'a' ? first : strategy.other(first);
      const ban = turn[0] === 'b';
      const slot = ban ? banIndex[side]++ : null;
      if (ban && bans[side][slot]) continue;
      if (!ban && remaining[side] > 0) {
        remaining[side]--;
        continue;
      }
      const current = {
        ...setup,
        ...picks,
        bans: [...bans.ally, ...bans.enemy].filter(Boolean),
        banSlots: bans,
      };
      const options = ban ? banOptions(current, side) : pickOptions(current, side);
      const preferred = options.filter(({ champion }) => tiers.get(champion.id) !== 'F');
      const choice = choose(preferred.length ? preferred : options, random);
      if (!choice) return null;
      if (ban) bans[side][slot] = choice.champion.id;
      else picks[side][choice.lane] = choice.champion.id;
    }
    return { picks, bans };
  }

  window.AUTO_DRAFT = Object.freeze({ complete });
})();
