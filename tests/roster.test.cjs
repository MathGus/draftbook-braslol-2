const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
for (const name of ['draft-data', 'meta']) {
  const filename = join(__dirname, '..', 'dist', name + '.js');
  vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
}

const { CAREER_META } = context.window;
const carreira = { seed: 42, year: 2027, date: Date.UTC(2027, 0, 8), stage: 0, teamId: 'A' };
const parse = (sections) => CAREER_META.parse(JSON.stringify({ s: { carreira, ...sections } }));

test('importa só os dados dos titulares usados no draft e mantém o elenco nas projeções', () => {
  const starter = {
    name: 'Meio',
    lane: 'Mid',
    isStarter: true,
    mono: 'Ahri',
    mastery: { Ahri: 62.3, Akali: 100, Zed: -1, Lux: 101, Ausente: 25 },
    contract: { wage: 1000 },
  };
  const reserve = { ...starter, name: 'Reserva', isStarter: false };
  const meta = parse({
    editor: { t: [['A', 'logo', 1000, 'Equipe personalizada']] },
    elencos: {
      teams: [
        { id: 'A', players: [reserve, starter, { ...starter, name: 'Duplicado' }] },
        { id: 'B', players: [{ name: 'Topo', lane: 'Top' }] },
      ],
    },
  });

  assert.deepEqual(JSON.parse(JSON.stringify(meta.roster)), {
    teamId: 'A',
    teams: [
      {
        id: 'A',
        name: 'Equipe personalizada',
        players: { Mid: { name: 'Meio', mono: 'Ahri', mastery: { Ahri: 62.3, Akali: 100 } } },
      },
      { id: 'B', name: 'B', players: { Top: { name: 'Topo', mono: '', mastery: {} } } },
    ],
  });
  const projection = CAREER_META.project(meta, Date.UTC(2028, 6, 1));
  assert.equal(projection.roster, meta.roster);
  assert.equal(projection.year, 2028);
});

test('a consulta do meta continua disponível em saves sem elencos válidos', () => {
  const previous = parse({});
  assert.equal(previous.roster, null);
  const invalid = parse({ elencos: { teams: [null, { id: 'A', players: [{ lane: 'X' }] }] } });
  assert.equal(invalid.roster, null);
  assert.deepEqual(invalid.lanes, previous.lanes);
  delete previous.roster;
  assert.equal(CAREER_META.project(previous, Date.UTC(2028, 0, 8)).roster, null);
});
