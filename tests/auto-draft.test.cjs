const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
for (const name of [
  'draft-data',
  'fearless',
  'draft-analyzer',
  'draft-strategy',
  'pick-suggestions',
  'ban-suggestions',
  'auto-draft',
]) {
  const filename = join(__dirname, '..', 'dist', name + '.js');
  vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
}

const { AUTO_DRAFT, FEARLESS, DRAFT_DATA } = context.window;
const { lanes, champions } = DRAFT_DATA;
const byId = new Map(champions.map((champion) => [champion.id, champion]));
const sides = ['ally', 'enemy'];

function emptySetup(seriesLocks = new Map()) {
  const team = () => Object.fromEntries(lanes.map((lane) => [lane, null]));
  return {
    ally: team(),
    enemy: team(),
    banSlots: { ally: Array(5).fill(null), enemy: Array(5).fill(null) },
    seriesLocks,
  };
}

function checkBoard(board, locks) {
  assert.ok(board);
  const used = new Set(locks.keys());
  for (const side of sides) {
    assert.equal(board.bans[side].length, 5);
    for (const lane of lanes) {
      const id = board.picks[side][lane];
      assert.ok(byId.get(id)?.lanes.includes(lane), id + ' em ' + lane);
    }
    for (const id of [...Object.values(board.picks[side]), ...board.bans[side]]) {
      assert.ok(byId.has(id));
      assert.ok(!used.has(id), id + ' repetido ou bloqueado pelo Fearless');
      used.add(id);
    }
  }
  assert.equal(used.size, locks.size + 20);
}

test('MD5 automática chega ao quinto jogo com 40 bloqueios e libera os bans anteriores', () => {
  let series = FEARLESS.empty(5);
  for (const [index, winner] of ['ally', 'enemy', 'ally', 'enemy', 'ally'].entries()) {
    const locks = FEARLESS.locks(series);
    assert.equal(locks.size, index * 10);
    const setup = emptySetup(locks);
    if (index > 0) {
      // Repete de propósito um ban da partida anterior em uma vaga ainda livre.
      setup.banSlots.ally[4] = series.history.at(-1).bans.enemy[0];
    }
    const board = AUTO_DRAFT.complete(setup, winner, () => 0.27);
    checkBoard(board, locks);
    if (index > 0) assert.equal(board.bans.ally[4], setup.banSlots.ally[4]);
    series = FEARLESS.record(series, board, winner);
    assert.ok(series);
  }
  assert.ok(FEARLESS.finished(series));
  assert.deepEqual({ ...FEARLESS.wins(series) }, { ally: 3, enemy: 2 });
  assert.equal(FEARLESS.locks(series).size, 40);
});

test('inverter a primeira escolha espelha picks e bans com as mesmas condições e sorteios', () => {
  const setup = emptySetup();
  const first = AUTO_DRAFT.complete(setup, 'ally', () => 0.27);
  const second = AUTO_DRAFT.complete(setup, 'enemy', () => 0.27);
  for (const section of ['picks', 'bans']) {
    assert.deepEqual(first[section].ally, second[section].enemy);
    assert.deepEqual(first[section].enemy, second[section].ally);
    assert.notDeepEqual(first[section].ally, second[section].ally);
  }
});

test('respeita as 20 ações do BRASLOL 2 quando o adversário abre o draft', (t) => {
  const turns = [];
  for (const [module, kind] of [
    ['BAN_SUGGESTIONS', 'b'],
    ['PICK_SUGGESTIONS', 'p'],
  ]) {
    const original = context.window[module];
    t.after(() => {
      context.window[module] = original;
    });
    context.window[module] = {
      rank(setup, side, lane) {
        // Uma escolha consulta várias rotas, todas no mesmo estado do tabuleiro.
        const placed = [...Object.values(setup.ally), ...Object.values(setup.enemy)].filter(
          Boolean,
        );
        turns[placed.length + setup.bans.length] = kind + (side === 'enemy' ? 'a' : 'b');
        return original.rank(setup, side, lane);
      },
    };
  }
  AUTO_DRAFT.complete(emptySetup(), 'enemy', () => 0.5);
  assert.equal(turns.join(' '), 'ba bb ba bb ba bb pa pb pb pa pa pb bb ba bb ba pb pa pa pb');
});

test('mantém os picks e bans manuais nas vagas originais sem modificar a entrada', () => {
  const setup = emptySetup();
  setup.ally.Support = 'Nami';
  setup.enemy.Top = 'Aatrox';
  setup.enemy.Mid = 'Yone';
  setup.banSlots.ally[1] = 'Vi';
  setup.banSlots.enemy[4] = 'Ahri';
  const original = structuredClone(setup);
  const board = AUTO_DRAFT.complete(setup, 'enemy', () => 0);
  checkBoard(board, setup.seriesLocks);
  assert.deepEqual(setup, original);
  assert.equal(board.picks.ally.Support, 'Nami');
  assert.equal(board.picks.enemy.Top, 'Aatrox');
  assert.equal(board.picks.enemy.Mid, 'Yone');
  assert.equal(board.bans.ally[1], 'Vi');
  assert.equal(board.bans.enemy[4], 'Ahri');
});

test('preenche os bans restantes mesmo quando todos os picks já foram definidos', () => {
  const setup = emptySetup();
  setup.ally = { Top: 'Aatrox', Jungle: 'Vi', Mid: 'Ahri', ADC: 'Lucian', Support: 'Nami' };
  setup.enemy = { Top: 'Galio', Jungle: 'Sejuani', Mid: 'Fizz', ADC: 'Xayah', Support: 'Rakan' };
  const board = AUTO_DRAFT.complete(setup, 'ally', () => 0.8);
  checkBoard(board, setup.seriesLocks);
  for (const side of sides) assert.deepEqual({ ...board.picks[side] }, setup[side]);
});

test('uma rota sem candidatos interrompe a projeção sem aplicar ações parciais', () => {
  const setup = emptySetup();
  for (const champion of champions) {
    if (champion.lanes.includes('ADC')) setup.seriesLocks.set(champion.id, 1);
  }
  const original = structuredClone(setup);
  assert.equal(
    AUTO_DRAFT.complete(setup, 'ally', () => 0.5),
    null,
  );
  assert.deepEqual(setup, original);
});
