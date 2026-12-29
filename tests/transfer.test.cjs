const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { webcrypto } = require('node:crypto');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {}, crypto: webcrypto, TextEncoder });
for (const name of ['draft-data', 'meta', 'fearless', 'manual-meta', 'transfer']) {
  const filename = join(__dirname, '..', 'dist', name + '.js');
  vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
}
const {
  DRAFT_TRANSFER: api,
  DRAFT_DATA: data,
  FEARLESS: series,
  CAREER_META: meta,
} = context.window;
const careerKey = 'draftbook.career-meta.v1',
  draftKey = 'draftbook.simulator.v1';
const career = meta.parse(
  JSON.stringify({
    s: {
      carreira: { year: 2027, stage: 0, date: Date.UTC(2027, 0, 8), seed: 25, teamId: 'A' },
      elencos: {
        teams: [
          {
            id: 'A',
            players: [{ name: 'Lua', lane: 'Mid', mono: 'Ahri', mastery: { Ahri: 85.2 } }],
          },
        ],
      },
      metastats: { m: { y: 2027, n: 8, c: [['Ahri', 4, 1, 2]] } },
    },
  }),
);

function board(index) {
  let pos = index * 10;
  const picks = () =>
    Object.fromEntries(data.lanes.map((lane) => [lane, data.champions[pos++].id]));
  const bans = () => Array(5).fill(null);
  const result = {
    picks: { ally: picks(), enemy: picks() },
    bans: { ally: bans(), enemy: bans() },
  };
  result.bans.enemy[1] = data.champions[90].id;
  return result;
}
function draft(bestOf = 5, finished = false) {
  let history = series.empty(bestOf);
  const count = bestOf - 1 + Number(finished);
  for (let i = 0; i < count; i++)
    history = series.record(history, board(i), i % 2 ? 'enemy' : 'ally');
  const previous = board(bestOf - 1);
  previous.picks.enemy.Mid = null;
  return {
    ...board(bestOf - 1),
    series: history,
    metaMode: 'manual',
    manualMeta: context.window.MANUAL_META.read({ lanes: { Mid: { S: ['Ahri'] } } }),
    lineup: { career: '25/A', ally: 'A', enemy: '' },
    manualLineup: { career: '25/A', ally: '', enemy: 'A' },
    beforeAuto: finished ? null : previous,
  };
}
function store(entries = []) {
  const values = new Map(entries);
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}
for (const n of [3, 5])
  for (const finished of [false, true]) {
    test(
      'transferência completa de carreira e MD' + n + (finished ? ' encerrada' : ' em andamento'),
      async () => {
        const raw = [
          [careerKey, JSON.stringify(career)],
          [draftKey, JSON.stringify(draft(n, finished))],
        ];
        const origin = store([...raw, ['outro.site', 'privado']]);
        const text = await api.encode(origin);
        assert.equal(text.includes('privado'), false);
        const payload = await api.decode(text);
        const dest = store([['outro.site', 'local']]);
        assert.equal(api.restore(dest, payload.data), 2);
        for (const [k, v] of raw) {
          assert.equal(dest.getItem(k), v);
          assert.equal(origin.getItem(k), v);
        }
        assert.equal(dest.getItem('outro.site'), 'local');
        assert.equal(api.restore(dest, payload.data), 0);
        const saved = JSON.parse(dest.getItem(draftKey));
        assert.equal(series.finished(saved.series), finished);
        assert.equal(series.locks(saved.series).size, 10 * (n - 1));
        assert.equal(series.locks(saved.series).has(saved.bans.enemy[1]), false);
        assert.equal(series.undo(saved.series).history.length, saved.series.history.length - 1);
      },
    );
  }
test('destino alterado entre prévia e confirmação mantém todos os dados', () => {
  const target = store();
  const next = { career, draft: draft() };
  assert.equal(api.pending(target, next).length, 2);
  target.setItem(draftKey, 'rascunho existente');
  assert.throws(() => api.restore(target, next), /draft diferente/);
  assert.equal(target.getItem(careerKey), null);
  assert.equal(target.getItem(draftKey), 'rascunho existente');
  const existing = store([[careerKey, 'carreira anterior']]);
  assert.throws(() => api.restore(existing, next), /carreira diferente/);
  assert.equal(existing.getItem(careerKey), 'carreira anterior');
  assert.equal(existing.getItem(draftKey), null);
});
test('falta de espaço reverte apenas entradas criadas durante a transferência', () => {
  for (const exists of [false, true]) {
    const dest = store(exists ? [[careerKey, JSON.stringify(career)]] : []);
    const write = dest.setItem;
    dest.setItem = (key, value) => {
      if (key === draftKey) throw new Error('quota');
      write(key, value);
    };
    assert.throws(() => api.restore(dest, { career, draft: draft() }), /espaço/);
    assert.equal(dest.getItem(careerKey), exists ? JSON.stringify(career) : null);
    assert.equal(dest.getItem(draftKey), null);
  }
});
test('aceita carreira sem elenco, draft legado e armazenamento parcial', async () => {
  const old = { ...career };
  delete old.roster;
  delete old.source;
  const legacy = { ...board(1), useMeta: false };
  for (const [key, value] of [
    [careerKey, old],
    [draftKey, legacy],
  ]) {
    const dest = store();
    const file = await api.encode(store([[key, JSON.stringify(value)]]));
    const copy = await api.decode(file);
    assert.equal(api.restore(dest, copy.data), 1);
    assert.equal(dest.getItem(key), JSON.stringify(value));
    assert.equal(dest.values.size, 1);
  }
});
test('rejeita JSON truncado, saves do jogo, versões desconhecidas e cópia alterada', async () => {
  await assert.rejects(api.encode(store()), /Não há/);
  await assert.rejects(api.decode('{'), /JSON/);
  await assert.rejects(api.decode('{"s":{}}'), /BRASLOL/);
  const file = JSON.parse(await api.encode(store([[careerKey, JSON.stringify(career)]])));
  file.version++;
  await assert.rejects(api.decode(JSON.stringify(file)), /incompatível/);
  file.version--;
  file.data.career.games++;
  await assert.rejects(api.decode(JSON.stringify(file)), /mudou/);
});
test('recusa conflitos de campeões, séries inválidas e dados malformados sem gravar nada', () => {
  const dest = store();
  for (const mutate of [
    (d) => (d.draft.series.history[1].winner = 'x'),
    (d) => (d.draft.series.history[1].picks.ally.Mid = d.draft.series.history[0].picks.ally.Mid),
    (d) => (d.draft.picks.enemy.Mid = d.draft.series.history[0].picks.ally.Mid),
    (d) => (d.draft.bans.ally[2] = d.draft.picks.ally.Top),
    (d) => (d.draft.beforeAuto.bans.ally[0] = 'inexistente'),
    (d) => (d.draft.manualMeta.lanes.Mid.S = ['Ahri', 'Ahri']),
    (d) => (d.career.roster.teams[0].players.Mid.mastery.Ahri = 101),
    (d) => (d.career.stats.Ahri.wins = 100),
    (d) => (d.career.source.date = -1),
    (d) => (d.career.lanes.Top.S = null),
    (d) => (d.outro = 'chave'),
  ]) {
    const next = structuredClone({ career, draft: draft() });
    mutate(next);
    assert.throws(() => api.restore(dest, next));
    assert.equal(dest.values.size, 0);
  }
});
