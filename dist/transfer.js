(() => {
  'use strict';

  // Só estas duas chaves pertencem ao Draftbook, mesmo quando há outros sites na origem.
  const keys = { career: 'draftbook.career-meta.v1', draft: 'draftbook.simulator.v1' };
  const { lanes, champions } = window.DRAFT_DATA;
  const ids = new Set(champions.map((c) => c.id));
  const fearless = window.FEARLESS;
  const sides = ['ally', 'enemy'];
  const limit = 16 * 1024 * 1024;
  const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const integer = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  const label = (value) => typeof value === 'string' && value.length <= 100;

  function check(ok, message = 'A cópia contém dados inválidos ou incompletos.') {
    if (!ok) throw new Error(message);
  }
  function fields(obj, allowed) {
    check(record(obj) && Object.keys(obj).every((k) => allowed.includes(k)));
  }
  function parse(text) {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('Não foi possível ler o JSON. Confira o arquivo da cópia.');
    }
  }

  function validateRoster(roster) {
    fields(roster, ['teamId', 'teams']);
    check(label(roster.teamId) && Array.isArray(roster.teams));
    const seen = new Set();
    for (const team of roster.teams) {
      fields(team, ['id', 'name', 'players']);
      check(label(team.id) && team.id && !seen.has(team.id) && label(team.name));
      seen.add(team.id);
      fields(team.players, lanes);
      for (const p of Object.values(team.players)) {
        fields(p, ['name', 'mono', 'mastery']);
        check(label(p.name) && (p.mono === '' || ids.has(p.mono)) && record(p.mastery));
        for (const [id, n] of Object.entries(p.mastery)) {
          check(ids.has(id) && Number.isFinite(n) && n >= 0 && n <= 100);
        }
      }
    }
    check(!roster.teamId || seen.has(roster.teamId));
  }

  function validateMeta(meta, manual) {
    fields(
      meta,
      manual
        ? ['lanes']
        : ['lanes', 'year', 'stage', 'stageLabel', 'patch', 'source', 'roster', 'games', 'stats'],
    );
    check(window.MANUAL_META.read(meta));
    for (const lane of lanes) {
      for (const tier of ['S', 'A', 'F']) check(Array.isArray(meta.lanes[lane]?.[tier]));
    }
    if (manual) return;
    check(
      integer(meta.year, 2087) && meta.year >= 2027 && label(meta.stageLabel) && label(meta.patch),
    );
    if (meta.source != null) {
      fields(meta.source, ['seed', 'date']);
      window.CAREER_META.project(meta, meta.source.date);
    }
    check(integer(meta.games, 1000000) && record(meta.stats));
    for (const [id, stats] of Object.entries(meta.stats)) {
      fields(stats, ['picks', 'bans', 'wins']);
      check(
        ids.has(id) &&
          integer(stats.picks, meta.games) &&
          integer(stats.bans, meta.games) &&
          integer(stats.wins, stats.picks),
      );
    }
    if (meta.roster != null) validateRoster(meta.roster);
  }

  function validateBoard(board, series) {
    fields(board.picks, sides);
    fields(board.bans, sides);
    const used = new Set(fearless.locks(series).keys());
    for (const side of sides) {
      const picks = board.picks[side],
        bans = board.bans[side];
      fields(picks, lanes);
      check(Object.keys(picks).length === lanes.length && Array.isArray(bans) && bans.length === 5);
      for (const id of [...Object.values(picks), ...bans]) {
        if (id === null) continue;
        check(
          ids.has(id) && !used.has(id),
          'Há um campeão inválido, repetido ou bloqueado pelo Fearless.',
        );
        used.add(id);
      }
    }
  }

  function validateDraft(draft) {
    fields(draft, [
      'picks',
      'bans',
      'metaMode',
      'useMeta',
      'manualMeta',
      'lineup',
      'manualLineup',
      'beforeAuto',
      'series',
    ]);
    check(draft.metaMode === undefined || ['career', 'manual', 'off'].includes(draft.metaMode));
    check(draft.useMeta === undefined || typeof draft.useMeta === 'boolean');
    if (draft.manualMeta != null) validateMeta(draft.manualMeta, true);
    check(draft.metaMode !== 'manual' || draft.manualMeta);
    for (const lineup of [draft.lineup, draft.manualLineup]) {
      if (lineup == null) continue;
      fields(lineup, ['career', 'ally', 'enemy']);
      check(label(lineup.career) && label(lineup.ally) && label(lineup.enemy));
    }
    // Versões anteriores ao Fearless guardavam apenas o quadro e a opção de meta.
    const saved = draft.series === undefined ? fearless.empty() : draft.series;
    fields(saved, ['bestOf', 'history']);
    check(
      [1, 3, 5].includes(saved.bestOf) &&
        Array.isArray(saved.history) &&
        saved.history.length <= saved.bestOf,
    );
    let series = fearless.empty(saved.bestOf);
    for (const game of saved.history) {
      fields(game, ['picks', 'bans', 'winner']);
      validateBoard(game, series);
      series = fearless.record(series, game, game.winner);
      check(series, 'O histórico da série Fearless é inválido.');
    }
    validateBoard(draft, series);
    if (fearless.finished(series)) {
      const last = series.history.at(-1);
      for (const side of sides) {
        check(lanes.every((lane) => draft.picks[side][lane] === last.picks[side][lane]));
        check(draft.bans[side].every((ban, i) => ban === last.bans[side][i]));
      }
    }
    if (draft.beforeAuto != null) {
      check(!fearless.finished(series));
      fields(draft.beforeAuto, ['picks', 'bans']);
      validateBoard(draft.beforeAuto, series);
    }
  }

  function validate(data) {
    fields(data, Object.keys(keys));
    check(data.career || data.draft, 'Não há dados salvos do Draftbook para transferir.');
    if (Object.hasOwn(data, 'career')) validateMeta(data.career, false);
    if (Object.hasOwn(data, 'draft')) validateDraft(data.draft);
    return data;
  }

  function read(storage) {
    const data = {};
    for (const [field, key] of Object.entries(keys)) {
      const raw = storage.getItem(key);
      if (raw !== null) data[field] = parse(raw);
    }
    return Object.keys(data).length ? validate(data) : null;
  }

  async function digest(payload) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function encode(storage) {
    const data = read(storage);
    check(data, 'Não há dados salvos do Draftbook para transferir.');
    const payload = { format: 'draftbook', version: 1, created: new Date().toISOString(), data };
    return JSON.stringify({ ...payload, checksum: await digest(payload) });
  }
  async function decode(text) {
    const file = parse(text.replace(/^\uFEFF/, ''));
    check(
      file?.format === 'draftbook',
      'Escolha uma cópia do Draftbook. Saves do BRASLOL 2 abrem em Meta da carreira.',
    );
    check(file.version === 1, 'Versão de cópia incompatível com este Draftbook.');
    const { checksum, ...payload } = file;
    fields(payload, ['version', 'format', 'created', 'data']);
    check(label(file.created) && Number.isFinite(Date.parse(file.created)));
    check(
      checksum === (await digest(payload)),
      'O conteúdo da cópia mudou. Exporte o arquivo novamente na origem.',
    );
    validate(file.data);
    return payload;
  }

  function pending(storage, data) {
    validate(data);
    const entries = [];
    for (const [field, key] of Object.entries(keys)) {
      if (!Object.hasOwn(data, field)) continue;
      const existing = storage.getItem(key);
      const value = JSON.stringify(data[field]);
      if (existing === value) continue;
      check(
        existing === null,
        'Já existe ' +
          (field === 'draft' ? 'um draft diferente' : 'uma carreira diferente') +
          ' neste endereço. Nada foi alterado. Use outro perfil do navegador para manter as duas cópias.',
      );
      entries.push([key, value]);
    }
    return entries;
  }

  function restore(storage, data) {
    // Confira de novo na confirmação, pois outra aba pode ter salvo um draft.
    const writes = pending(storage, data);
    const added = [];
    try {
      for (const [key, value] of writes) {
        check(storage.getItem(key) === null);
        storage.setItem(key, value);
        added.push([key, value]);
      }
      check(added.every(([key, value]) => storage.getItem(key) === value));
      return added.length;
    } catch {
      // Somente o que esta tentativa criou pode ser revertido.
      for (const [key, value] of added) {
        if (storage.getItem(key) === value) storage.removeItem(key);
      }
      throw new Error(
        'Não foi possível concluir a importação. Confira o espaço disponível e feche outras abas do Draftbook.',
      );
    }
  }
  window.DRAFT_TRANSFER = Object.freeze({ read, encode, decode, pending, restore, limit });
})();
