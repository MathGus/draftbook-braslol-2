(() => {
  'use strict';

  const api = window.DRAFT_TRANSFER;
  const $ = (id) => document.getElementById(id);
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const help = $('help').textContent;
  let preview = null;
  let request = 0;

  function message(text, error = false) {
    $('result').classList.toggle('error', error);
    $('result').textContent = text;
  }

  function failed(error) {
    message(
      error.name === 'Error'
        ? error.message
        : 'Não foi possível acessar o arquivo ou os dados locais. Verifique as permissões do navegador.',
      true,
    );
  }

  function summary(list, data) {
    list.replaceChildren();
    const add = (text) => {
      const li = document.createElement('li');
      li.textContent = text;
      list.append(li);
    };
    if (data?.career) {
      const { year, stageLabel, roster, games } = data.career;
      add(
        'Carreira · ' +
          stageLabel +
          ' ' +
          year +
          ' · ' +
          (games === 1 ? '1 partida' : games + ' partidas'),
      );
      if (roster)
        add(
          'Elencos · ' +
            (roster.teams.length === 1 ? '1 equipe' : roster.teams.length + ' equipes') +
            (roster.teamId ? ' · ' + roster.teamId : ''),
        );
    }
    const draft = data?.draft;
    if (!draft) return;
    const count = (group) =>
      Object.values(group)
        .flatMap((side) => Object.values(side))
        .flat()
        .filter(Boolean).length;
    add('Draft · ' + count(draft.picks) + '/10 picks · ' + count(draft.bans) + '/10 bans');
    if (draft.manualMeta) {
      const total = count(draft.manualMeta.lanes);
      add('Meta manual · ' + (total === 1 ? '1 tier definido' : total + ' tiers definidos'));
    }
    if (draft.series?.bestOf > 1) {
      const score = window.FEARLESS.wins(draft.series);
      const locks = window.FEARLESS.locks(draft.series).size;
      add(
        'Fearless MD' +
          draft.series.bestOf +
          ' · ' +
          score.ally +
          ' × ' +
          score.enemy +
          ' · ' +
          locks +
          ' bloqueados',
      );
    }
    if (draft.beforeAuto) add('Restauração do draft anterior ao automático');
  }

  function refresh() {
    $('export').disabled = true;
    try {
      const data = api.read(localStorage);
      summary($('saved-data'), data);
      $('empty').hidden = Boolean(data);
      $('export').disabled = !data;
    } catch (error) {
      failed(error);
    }
  }

  function reset() {
    request++;
    preview = null;
    $('help').textContent = help;
    $('select').hidden = false;
    $('apply').hidden = $('cancel').hidden = $('incoming').hidden = true;
    $('incoming').replaceChildren();
    message('');
  }

  $('export').addEventListener('click', async () => {
    try {
      const text = await api.encode(localStorage);
      const file = new Blob([text], { type: 'application/json' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(file);
      link.href = url;
      link.download = 'draftbook-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      message('Cópia preparada. Confira o download antes de importar no destino.');
    } catch (error) {
      failed(error);
    }
  });
  $('select').addEventListener('click', () => $('backup').click());
  $('cancel').addEventListener('click', () => {
    reset();
    $('select').focus();
  });
  $('backup').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    reset();
    const ticket = request;
    try {
      if (file.size > api.limit)
        throw new Error('Arquivo muito grande. Escolha uma cópia do Draftbook de até 16 MB.');
      const payload = await api.decode(await file.text());
      if (ticket !== request) return;
      if (!api.pending(localStorage, payload.data).length) {
        message('Esta cópia já está salva aqui. Nada foi alterado.');
        return;
      }
      preview = payload.data;
      $('help').textContent =
        'Cópia de ' + date.format(new Date(payload.created)) + ' para ' + location.host;
      summary($('incoming'), preview);
      $('select').hidden = true;
      $('apply').hidden = $('cancel').hidden = $('incoming').hidden = false;
      $('cancel').focus({ preventScroll: true });
    } catch (error) {
      if (ticket === request) failed(error);
    }
  });

  $('apply').addEventListener('click', async () => {
    if (!preview) return;
    const data = preview;
    const ticket = request;
    const apply = () => (ticket === request ? api.restore(localStorage, data) : 0);
    $('apply').disabled = true;
    try {
      const added = navigator.locks
        ? await navigator.locks.request('draftbook.transfer', apply)
        : apply();
      if (ticket !== request) return;
      reset();
      refresh();
      message(
        added
          ? 'Cópia importada. Seus dados já estão disponíveis neste endereço.'
          : 'Esta cópia já está salva aqui. Nada foi alterado.',
      );
      $('select').focus({ preventScroll: true });
    } catch (error) {
      reset();
      refresh();
      failed(error);
    } finally {
      $('apply').disabled = false;
    }
  });

  $('address').textContent = location.host + location.pathname.replace(/[^/]*$/, '');
  $('origins').hidden = location.hostname !== 'draftbook.mathgus.com';
  window.addEventListener('storage', (event) => {
    if (event.key && !event.key.startsWith('draftbook.')) return;
    reset();
    refresh();
    message('Os dados mudaram em outra aba. Confira o resumo antes de continuar.');
  });
  window.addEventListener('pageshow', () => {
    reset();
    refresh();
  });
})();
