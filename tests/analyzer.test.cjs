const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
for (const name of ['draft-data', 'draft-analyzer']) {
  const filename = join(__dirname, '..', 'dist', name + '.js');
  vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
}

const { analyze, effects, globalTiers } = context.window.DRAFT_ANALYZER;
const ally = { Top: 'Aatrox', Jungle: 'Vi', Mid: 'Ahri', ADC: 'Lucian', Support: 'Nami' };
const enemy = { Top: 'Galio', Jungle: 'Sejuani', Mid: 'Fizz', ADC: 'Xayah', Support: 'Rakan' };
const top = { name: 'Mika', mono: 'Aatrox' };

test('mono vira o saldo de −1 para +1 sem alterar o duelo ou duplicar a maestria', () => {
  const base = analyze({ ally, enemy });
  assert.equal(base.score, -1);
  assert.equal(base.percentage, 47);
  assert.equal(base.verdict, 'Draft equilibrado');
  const mastery = { Aatrox: 100 };
  const trained = analyze({ ally, enemy, players: { ally: { Top: { mastery } } } });
  assert.equal(trained.score, -1);
  const result = analyze({ ally, enemy, players: { ally: { Top: { ...top, mastery } } } });
  assert.equal(result.score, 1);
  assert.equal(result.percentage, 53);
  assert.equal(result.breakdown.mono, 2);
  assert.equal(result.lanes[0].points, 3);
  assert.deepEqual(
    { ...result.monos[0] },
    {
      side: 'ally',
      id: 'Aatrox',
      lane: 'Top',
      player: 'Mika',
      points: 2,
    },
  );
  assert.equal(result.reasons.filter((row) => row.type === 'mono').length, 1);
  const combat = effects(result);
  assert.equal(combat.team[0], 1.8);
  assert.ok(Math.abs(combat.fight[0] + 4.5808) < 1e-9);
  assert.equal(combat.pairs.find((row) => row.ally === 'Aatrox').percent, 13.5);
  assert.deepEqual(combat.pairs, effects(base).pairs);
  const reversed = analyze({ ally: enemy, enemy: ally, players: { enemy: { Top: top } } });
  assert.equal(reversed.breakdown.mono, -2);
  assert.equal(reversed.score, -result.score);
  assert.equal(reversed.percentage, 100 - result.percentage);
  assert.equal(effects(reversed).fight[0], combat.fight[1]);
});

test('projeção parcial respeita o jogador escalado e as rotas válidas do campeão', () => {
  const players = { ally: { Top: top, Mid: top } };
  const off = analyze({ ally: { Mid: 'Aatrox' }, players });
  assert.equal(off.breakdown.mono, 0);
  assert.equal(off.percentage, 50);
  assert.equal(effects(off), null);
  assert.equal(analyze({ ally: { Jungle: 'Aatrox' }, players }).monos.length, 0);
  const partial = analyze({ ally: { Top: 'Aatrox' }, enemy: { Top: 'Galio' }, players });
  assert.equal(partial.score, 5);
  assert.equal(partial.percentage, 64);
  assert.equal(partial.verdict, 'Vantagem leve para você');
  const reverse = analyze({
    ally: { Top: 'Galio' },
    enemy: { Top: 'Aatrox' },
    players: { enemy: players.ally },
  });
  assert.equal(reverse.percentage, 36);
  assert.equal(reverse.verdict, 'Leve desvantagem');
});

test('tier por rota e tier global têm usos distintos e o motor compõe os fatores', () => {
  const meta = {
    lanes: { Top: { S: ['Aatrox'] }, Jungle: { F: ['Aatrox'], A: ['Vi'] }, Mid: { S: ['Ahri'] } },
  };
  assert.equal(globalTiers(null).size, 0);
  assert.equal(globalTiers(meta).get('Aatrox'), 'F');
  const result = analyze({ ally, enemy, meta });
  const aatrox = result.metaPicks.find((row) => row.id === 'Aatrox');
  assert.equal(aatrox.tier, 'F');
  assert.equal(aatrox.laneTier, 'S');
  assert.equal(aatrox.points, -1.2);
  const combat = effects(result);
  assert.equal(combat.champions.length, 10);
  assert.equal(combat.champions.find((row) => row.id === 'Vi').tierPercent, 2);
  assert.equal(combat.champions.find((row) => row.id === 'Aatrox').tierPercent, -4);
  const swapped = analyze({ ally: { ...ally, Top: 'Ahri', Mid: 'Aatrox' }, enemy, meta });
  assert.equal(swapped.metaPicks.find((row) => row.id === 'Ahri').laneTier, null);
  const off = effects(swapped);
  const ahri = off.champions.find((row) => row.id === 'Ahri');
  assert.equal(ahri.tierPercent, 4);
  assert.equal(ahri.offPercent, -6);
  const expected = ((1 + off.team[0] / 100) * 1.04 * 0.94 - 1) * 100;
  assert.ok(Math.abs(ahri.totalPercent - expected) < 1e-9);
});

test('vantagem extrema respeita os limites de 8–92% e ±25% nos dois sentidos', () => {
  const strong = {
    Top: 'Malphite',
    Jungle: 'Qiyana',
    Mid: 'Zoe',
    ADC: 'Draven',
    Support: 'Blitzcrank',
  };
  const weak = { Top: 'Quinn', Jungle: 'Zed', Mid: 'Talon', ADC: 'Kaisa', Support: 'Pyke' };
  const ahead = analyze({ ally: strong, enemy: weak });
  const behind = analyze({ ally: weak, enemy: strong });
  assert.equal(ahead.percentage, 92);
  assert.equal(ahead.verdict, 'Vantagem clara para você');
  assert.equal(behind.percentage, 8);
  assert.equal(behind.verdict, 'Desvantagem clara');
  assert.deepEqual([...effects(ahead).team], [25, -25]);
  assert.deepEqual([...effects(behind).team], [-25, 25]);
  const pair = effects(ahead).pairs.find((row) => row.ally === 'Qiyana' && row.enemy === 'Talon');
  assert.equal(pair.percent, 4.5);
});

test('counters entre rotas em sentidos opostos se anulam no combate', () => {
  const result = analyze({
    ally: { ...ally, Support: 'Elise' },
    enemy: { ...enemy, Jungle: 'RekSai' },
  });
  const between = (row) => row.ally === 'Elise' && row.enemy === 'RekSai';
  assert.equal(result.cross.filter(between).length, 2);
  assert.equal(effects(result).pairs.some(between), false);
});
