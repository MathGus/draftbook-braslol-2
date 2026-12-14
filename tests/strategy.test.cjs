const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
for (const name of [
  'draft-data',
  'draft-analyzer',
  'draft-strategy',
  'pick-suggestions',
  'ban-suggestions',
]) {
  const filename = join(__dirname, '..', 'dist', name + '.js');
  vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
}

const {
  DRAFT_DATA: data,
  DRAFT_ANALYZER: analyzer,
  DRAFT_STRATEGY: strategy,
  PICK_SUGGESTIONS: picks,
  BAN_SUGGESTIONS: bans,
} = context.window;

function restrictTo(...allowed) {
  return data.champions.map((champion) => champion.id).filter((id) => !allowed.includes(id));
}

test('as realocações dos flex respeitam vagas, campeões únicos e escolhas fora de posição', () => {
  const boards = strategy.placements({ Top: 'Gragas', Mid: 'Yone' });
  assert.equal(boards.length, 3);
  assert.ok(boards.some((board) => board.Top === 'Yone' && board.Jungle === 'Gragas'));
  for (const board of boards) {
    assert.deepEqual(Object.values(board).sort(), ['Gragas', 'Yone']);
  }
  assert.equal(strategy.placements({ Top: 'Yone', Mid: 'Yone' }).length, 0);
  const [manual] = strategy.placements({ Top: 'Ornn', Jungle: 'Darius' });
  assert.deepEqual({ ...manual }, { Top: 'Ornn', Jungle: 'Darius' });
  assert.equal(strategy.placements({}).length, 1);
});

test('um counter simultâneo de dois campeões pesa mais sem inflar o saldo da partida', () => {
  const setup = { ally: {}, enemy: { Top: 'Gwen', Mid: 'Ahri' } };
  const [first] = picks.rank(setup, 'ally', 'Mid');
  assert.equal(first.champion.id, 'Akali');
  assert.equal(first.score, 4);
  assert.equal(first.wins.length, 2);
  assert.ok(first.priority > first.score + 1);
  assert.match(first.reasons[0], /Ahri.*Gwen/);
  const [ban] = bans.rank(setup, 'enemy');
  assert.equal(ban.champion.id, 'Akali');
  assert.equal(ban.score, 4);
  assert.match(ban.reasons[0], /Ahri.*Gwen/);
});

test('uma ameaça simultânea a três rotas lidera as sugestões de pick e de ban', () => {
  const setup = { ally: { Top: 'Gwen', Mid: 'Ahri', Jungle: 'Ekko' }, enemy: {} };
  const [pick] = picks.rank(setup, 'enemy', 'Mid');
  const [ban] = bans.rank(setup, 'ally');
  for (const proposal of [pick, ban]) {
    assert.equal(proposal.champion.id, 'Akali');
    assert.equal(proposal.score, 5);
    assert.equal(proposal.wins.length, 3);
    assert.match(proposal.reasons[0], /Ahri.*Gwen.*Ekko/);
  }
});

test('a primeira razão explica um ganho possível mesmo quando a troca é pouco provável', () => {
  const setup = { ally: {}, enemy: { Top: 'Aatrox' } };
  const [pick] = picks.rank(setup, 'ally', 'Jungle');
  assert.equal(pick.champion.id, 'Qiyana');
  assert.equal(pick.score, 0);
  assert.equal(pick.best.score, 3);
  assert.match(pick.reasons[0], /^Se .*Aatrox \(selva\).*\+3/);
});

test('o saldo usa as rotas atuais e o risco considera a troca adversária mais desfavorável', () => {
  const setup = { ally: {}, enemy: { Mid: 'Yone' }, bans: restrictTo('Akali') };
  const [pick] = picks.rank(setup, 'ally', 'Mid');
  assert.equal(pick.score, 3);
  assert.equal(pick.worstScore, 1);
  assert.ok(pick.priority > 1 && pick.priority < 3);
  assert.match(pick.reasons.join(' '), /Yone \(topo\)/);
  assert.equal(pick.wins.length, 1);
  setup.players = { enemy: { Top: { mastery: { Yone: 100 } } } };
  const [trained] = picks.rank(setup, 'ally', 'Mid');
  assert.ok(trained.priority < pick.priority);
  assert.equal(trained.score, pick.score);
});

test('um ban pode cobrir uma rota ocupada se o flex tiver para onde ir', () => {
  const setup = { ally: { Mid: 'Ahri' }, enemy: { Mid: 'Yone' }, bans: restrictTo('Viktor') };
  const [ban] = bans.rank(setup, 'ally');
  assert.equal(ban.champion.id, 'Viktor');
  assert.equal(ban.lane, 'Mid');
  assert.equal(ban.score, 3);
  assert.ok(ban.priority > 0 && ban.priority < 3);
  assert.match(ban.reasons.join(' '), /Yone \(topo\)/);
  setup.enemy.Top = 'Ornn';
  assert.equal(bans.rank(setup, 'ally').length, 0);
});

test('rotação que ativa sinergia é considerada mesmo quando a rota do novo pick já está livre', () => {
  const setup = { ally: {}, enemy: { Top: 'Yone' }, bans: restrictTo('Ivern') };
  const [ban] = bans.rank(setup, 'ally');
  assert.equal(ban.score, 2);
  assert.equal(ban.lane, 'Jungle');
  assert.match(ban.reasons.join(' '), /dupla com Yone.*Yone \(meio\)/);
});

test('o ban preserva a melhor formação anterior ao avaliar um flex', () => {
  const setup = {
    ally: { Top: 'Aatrox' },
    enemy: { Top: 'Yone' },
    players: { enemy: { Top: { mono: 'Yone', mastery: { Yone: 100 } } } },
  };
  const top = bans.rank(setup, 'ally');
  assert.equal(
    top.some(({ champion }) => champion.id === 'Fiora'),
    false,
  );
  assert.equal(top.find(({ champion }) => champion.id === 'Irelia').lane, 'Mid');
  assert.equal(analyzer.analyze(setup).score, -5);
  setup.bans = restrictTo('Fiora');
  const [fiora] = bans.rank(setup, 'ally');
  assert.equal(fiora.score, 4);
  assert.equal(fiora.gain, -3);
  setup.players.enemy.Top.mastery.Yone = 0;
  assert.equal(bans.rank(setup, 'ally')[0].gain, -1);
});

test('a prioridade com maestria e o maior saldo do rival podem ocorrer em rotas diferentes', () => {
  const setup = {
    ally: { Mid: 'Ahri' },
    enemy: { Mid: 'Taliyah' },
    bans: restrictTo('Akali'),
    players: { enemy: { Mid: { mastery: { Akali: 100 } } } },
  };
  const [ban] = bans.rank(setup, 'ally');
  assert.equal(ban.lane, 'Mid');
  assert.equal(ban.score, 3);
  assert.equal(ban.worstScore, 4);
  assert.match(ban.reasons.join(' '), /Taliyah \(meio\), Akali \(topo\).*\+4/);
});

test('maestria orienta a escolha do titular, e o mono soma uma única vez no saldo', () => {
  const players = { enemy: { Mid: { name: 'Lua', mono: 'Ahri', mastery: { Ahri: 50 } } } };
  const setup = { ally: {}, enemy: { Jungle: 'Vi' }, players };
  const [pick] = picks.rank(setup, 'enemy', 'Mid');
  assert.equal(pick.champion.id, 'Ahri');
  assert.equal(pick.score, 4);
  assert.equal(pick.priority, 5);
  assert.match(pick.reasons.join(' '), /Vi.*Lua.*50 de maestria/);
  assert.equal(analyzer.analyze({ ...setup, enemy: pick.proposed }).score, -pick.score);
  players.enemy.Mid.mastery.Ahri = 50.87;
  const [fractional] = picks.rank(setup, 'enemy', 'Mid');
  assert.match(fractional.reasons.join(' '), /50 de maestria/);
  assert.ok(fractional.priority > 5);
  players.enemy.Mid.mastery.Ahri = 100;
  assert.equal(picks.rank(setup, 'enemy', 'Mid')[0].priority, 6);
});

test('o custo de bloquear um campeão treinado pelo próprio time reduz a prioridade do ban', () => {
  const players = { enemy: { Jungle: { name: 'Lua', mastery: { Vi: 100 } } } };
  const setup = { ally: {}, enemy: {}, players, bans: restrictTo('Vi') };
  const [initial] = bans.rank(setup, 'ally');
  players.ally = { Jungle: { name: 'Sol', mastery: { Vi: 100 } } };
  const [protectedPick] = bans.rank(setup, 'ally');
  assert.ok(protectedPick.priority < initial.priority);
  assert.equal(protectedPick.score, initial.score);
  assert.match(protectedPick.reasons.join(' '), /Lua.*Sol/);
});

test('a justificativa distingue tier global e da rota, e a seleção respeita o Fearless', () => {
  const setup = {
    ally: {},
    enemy: {},
    bans: restrictTo('Yone', 'Akali'),
    meta: { lanes: { Top: { S: ['Yone'] }, Mid: { F: ['Akali'] } } },
  };
  const [pick] = picks.rank(setup, 'ally', 'Mid');
  assert.equal(pick.champion.id, 'Yone');
  assert.equal(pick.score, 1.2);
  assert.match(pick.reasons.join(' '), /Tier S.*B na rota/);
  setup.seriesLocks = new Map([['Yone', 1]]);
  assert.equal(picks.rank(setup, 'ally', 'Mid')[0].champion.id, 'Akali');
  assert.equal(bans.rank(setup, 'ally')[0].champion.id, 'Akali');
});
