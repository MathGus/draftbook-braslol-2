# Draftbook · Guia de draft do BRASLOL 2

O Draftbook ajuda a consultar um campeão depois do pick e a decidir a próxima escolha no BRASLOL 2. O guia é gratuito e abre no navegador. [Abrir o Draftbook](https://mathgus.github.io/draftbook-braslol-2/)

## Durante o draft

| O que você quer fazer | Como usar |
| --- | --- |
| Consultar um campeão | Busque o nome e escolha a rota para ver os confrontos favoráveis e difíceis, as sinergias e a força no início, meio e fim da partida. [Guia de campeões](https://mathgus.github.io/draftbook-braslol-2/) |
| Planejar picks e bans | Preencha as duas escalações para comparar o saldo e ver até três sugestões de pick ou ban. Arraste um pick para outra rota do mesmo time para simular uma troca. No celular, abra o pick e toque em **Mover de rota**. [Simulador](https://mathgus.github.io/draftbook-braslol-2/simulador.html) |
| Consultar o meta de uma carreira | Importe o save JSON exportado pelo jogo. Escolha a data e a rota, depois clique em **Usar no simulador** para aplicar os tiers ao draft. [Meta da carreira](https://mathgus.github.io/draftbook-braslol-2/meta.html) |
| Considerar os jogadores | Selecione um elenco de cada lado. As sugestões consideram a maestria do titular da rota. Escolha **Sem elenco** para analisar só os campeões daquele time. |
| Usar o meta de uma sala multiplayer | Em **Definir manual**, marque até dois campeões S, três A e três F por rota. Os demais ficam em B. Você pode preencher só as rotas que conhece e voltar ao meta da carreira depois. |
| Simular os dois lados | Em **Draft automático**, escolha quem começa e clique em **Completar draft**. O simulador mantém os picks e bans que você já fez. **Desfazer automático** restaura essas escolhas antes da próxima edição ou do registro do resultado. |

## Como interpretar as sugestões

O saldo usa as rotas que estão no quadro. Um titular mono com seu campeão em uma rota válida soma 2 pontos para a equipe. Quando aparecem dois tiers, o primeiro vale para a rota e o segundo entra no cálculo do draft. O percentual mostra a vantagem estimada do draft. Com os dez picks definidos, abra **Efeitos do draft em combate** para conferir os modificadores de força e dano.

O Draftbook dá prioridade a quem consegue enfrentar vários adversários ao mesmo tempo. Com Gwen no topo, Ekko na selva e Ahri no meio, por exemplo, banir Akali protege os três. O guia também considera a maestria de quem pode jogar com o campeão, as sinergias e o custo de tirar uma opção do próprio time.

Para avaliar campeões flexíveis, o guia testa as distribuições possíveis do adversário, dando mais peso à rota principal, à escalação indicada e ao treino dos jogadores. A ordem dos picks combina 70% da avaliação média ponderada com 30% do pior cenário de saldo. O aviso **Risco de troca de rota** mostra como o rival poderia reduzir sua vantagem. Esses pesos e a variação entre boas opções no draft automático são critérios do Draftbook. Eles não alteram o saldo do jogo.

## Séries e dados da carreira

Para simular uma série Fearless, escolha **MD3** ou **MD5**. Depois dos dez picks, marque quem venceu a partida. Os campeões escolhidos pelos dois times ficam bloqueados até o fim da série e saem das sugestões de pick e ban. Logo abaixo dos banimentos, **Bloqueados pelo Fearless** mostra os retratos e nomes desses campeões por jogo. Os campeões que foram apenas banidos voltam a ficar disponíveis no jogo seguinte. O simulador guarda o placar e os drafts neste navegador. Você pode reabrir a última partida para corrigir o resultado.

A seed do save determina os tiers base por temporada, etapa e rota. A data sugere a etapa pelo calendário do jogo. Se a competição da sua carreira mudou em outro dia, escolha a etapa manualmente. A consulta do dia salvo também mostra os bônus do técnico e as estatísticas já registradas.

O guia lê o JSON no seu navegador e guarda localmente o meta, as equipes, os nomes dos titulares, seus campeões mono, as maestrias e as escolhas do simulador. Se você já tinha importado uma carreira antes da inclusão dos elencos, importe o save novamente para usá-los. As projeções para outras datas mantêm os titulares do save.

Em **Meta da carreira**, use **Limpar** para remover o meta e os elencos importados. No simulador, **Limpar picks e bans** zera as escalações e os banimentos da partida atual. Para apagar os tiers manuais, abra **Editar manual**, clique em **Limpar tudo** e depois em **Aplicar meta**. O arquivo de save original permanece no seu dispositivo.

## Transferir dados

No navegador em que você usa o Draftbook, abra **Dados** e escolha **Exportar cópia**. No destino, abra **Dados**, escolha **Selecionar cópia**, confira a carreira e o placar e confirme a importação. O JSON guarda os dados da carreira usados pelo guia, elencos, escolhas, banimentos, meta manual, histórico Fearless e o quadro anterior ao draft automático, quando disponível.

Cada endereço tem seu próprio armazenamento. Guarde os arquivos de cada origem separadamente. A importação preserva a origem e bloqueia a substituição de dados diferentes no destino. Para manter dois drafts distintos, use perfis de navegador diferentes. O save original do jogo continua sendo importado em **Meta da carreira**.

## Executar localmente

Os arquivos do site estão prontos em `dist/`. Para abrir uma cópia local com Python 3, execute o comando abaixo na raiz do repositório.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Abra [o guia local](http://127.0.0.1:8000/). O fluxo do GitHub Actions publica o conteúdo de `dist/` no GitHub Pages. [Configuração da publicação](.github/workflows/pages.yml)

## Publicações

A fonte comum é [MathGus/draftbook-braslol-2](https://github.com/MathGus/draftbook-braslol-2). O GitHub Pages do projeto e o Cloudflare Pages usam `dist/` do ramo `main`. Na [publicação da organização](https://github.com/draftbook-mathgus/draftbook-mathgus.github.io), o script `publicacao/preparar.mjs` inclui a página de privacidade e a verificação do AdSense em `_site/`.

Faça as alterações na `main` do repositório pessoal. A cada envio, o [fluxo de sincronização](https://github.com/MathGus/draftbook-braslol-2/actions/workflows/sincronizar.yml) executa `node --test tests/*.test.cjs` e confere a montagem do site da organização. Se tudo passar, atualiza `dist/`, `tests/`, `scripts/`, o README, a licença e os arquivos de formatação na cópia da organização.

Cada repositório mantém seus próprios fluxos do GitHub Actions. A organização também mantém `publicacao/` e `.gitignore`. Quando há mudanças em `dist/`, o GitHub Pages da organização publica o site atualizado. Para repetir a sincronização, abra o fluxo no repositório pessoal e escolha **Run workflow** na `main`.

## Formatação do código

Execute o comando abaixo na raiz do repositório para formatar o JavaScript, o HTML e o CSS.

```sh
npx prettier@3.6.2 --write "dist/**/*.{js,html,css}" "scripts/*.mjs"
```

Os scripts de atualização já gravam as tabelas de campeões com dois espaços de indentação.

## Publicidade

O guia, o meta e o simulador têm um espaço para um anúncio de display manual. Ele fica na margem direita em telas largas e antes do rodapé nas demais. Com os identificadores em branco, o guia mantém o espaço oculto e dispensa o carregamento do AdSense.

Para ativar, verifique o domínio no AdSense e aguarde o status **Pronto**. Configure a divulgação de privacidade e as mensagens de consentimento aplicáveis à veiculação. Mantenha **Anúncios automáticos** desativados e crie um bloco de **Display** responsivo. Copie os valores públicos de `data-ad-client` e `data-ad-slot` do bloco para `publisherId` e `slotId` em [publicidade.js](dist/publicidade.js). [Cadastro e verificação do site](https://support.google.com/adsense/answer/12169212?hl=pt-BR) · [Privacidade e mensagens](https://support.google.com/adsense/answer/13554116?hl=pt-BR)

## Dados e créditos

- As fichas de confronto, sinergias, perfis e regras de meta vêm do BRASLOL 2. [Jogo](https://braslol2.pages.dev/) · [Importação das tabelas](scripts/atualizar-dados.mjs)
- Os retratos, ilustrações e metadados de League of Legends vêm do Data Dragon da Riot Games. O Draftbook é um projeto independente de fãs. [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) · [Política da Riot para projetos de fãs](https://www.riotgames.com/pt-br/juridico)
- As fontes Barlow Condensed e DM Sans usam a SIL Open Font License 1.1. [Licença da Barlow Condensed](dist/assets/fonts/barlowcondensed-OFL.txt) · [Licença da DM Sans](dist/assets/fonts/dmsans-OFL.txt)

## Licença

Qualquer pessoa pode usar gratuitamente a versão original e compartilhar o link do guia. A edição das partes de autoria de MathGus exige sua autorização prévia e expressa por escrito. [Licença do Draftbook](LICENSE.md)
