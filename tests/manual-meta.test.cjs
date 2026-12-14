const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
for (const name of ['draft-data', 'meta', 'manual-meta']) {
  const filename = join(__dirname, '..', 'dist', name + '.js');
  vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
}

const { DRAFT_DATA, CAREER_META, MANUAL_META } = context.window;
const { read } = MANUAL_META;

test('o meta parcial aceita flex por rota, preenche as demais e não altera o original', () => {
  const input = { lanes: { Top: { S: ['Aatrox'] }, Jungle: { F: ['Aatrox'] } } };
  const meta = read(input);
  assert.equal(CAREER_META.tierFor(meta, 'Top', 'Aatrox'), 'S');
  assert.equal(CAREER_META.tierFor(meta, 'Jungle', 'Aatrox'), 'F');
  assert.equal(CAREER_META.tierFor(meta, 'Mid', 'Ahri'), 'B');
  assert.equal(CAREER_META.tierFor(meta, 'Mid', 'Aatrox'), null);
  meta.lanes.Top.S.pop();
  assert.deepEqual(input.lanes.Top.S, ['Aatrox']);
});

test('as cinco rotas aceitam duas vagas S, três A e três F', () => {
  const lanes = {};
  for (const lane of DRAFT_DATA.lanes) {
    const ids = DRAFT_DATA.champions.filter((c) => c.lanes.includes(lane)).map((c) => c.id);
    lanes[lane] = { S: ids.slice(0, 2), A: ids.slice(2, 5), F: ids.slice(5, 8) };
    for (const tier of ['S', 'A', 'F']) {
      const overLimit = [...lanes[lane][tier], ids[8]];
      assert.equal(read({ lanes: { [lane]: { [tier]: overLimit } } }), null);
    }
  }
  assert.equal(JSON.stringify(read({ lanes })), JSON.stringify({ lanes }));
});

test('descarta configurações vazias, repetidas e incompatíveis com as rotas', () => {
  for (const value of [
    null,
    {},
    { lanes: {} },
    { lanes: { Top: { S: [], A: [], F: [] } } },
    { lanes: { Top: { S: ['Ahri'] } } },
    { lanes: { Mid: { F: ['Ausente'] } } },
    { lanes: { Mid: { A: ['Ahri', 'Ahri'] } } },
    { lanes: { Mid: { S: ['Ahri'], F: ['Ahri'] } } },
    { lanes: { Mid: { S: 'Ahri' } } },
    { lanes: { Mid: { X: ['Ahri'] } } },
    { lanes: { X: { S: ['Ahri'] } } },
  ]) {
    assert.equal(read(value), null);
  }
});
