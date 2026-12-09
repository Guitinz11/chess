# Xadrez

Xadrez para dois jogadores, de dois jeitos:

- **Local (hotseat):** os dois jogam no mesmo computador. Roda 100% no navegador e funciona offline.
- **Online:** cada um no seu computador. Quem cria a sala manda um link ou código para o amigo. Um servidor Node.js + Socket.IO é a autoridade da partida.

Não há login, contas nem rastreamento de usuários.

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 e Zustand no frontend; Node.js + Socket.IO no servidor. O motor de xadrez é próprio, sem biblioteca externa, e o mesmo código roda no cliente e no servidor. A revisão usa o Stockfish (WASM, GPLv3).

## Instalação e execução

Requer Node.js 20 ou mais novo.

```bash
npm install
npm run dev
```

O `npm run dev` sobe os dois processos juntos (com `concurrently`):

- frontend em http://localhost:3000
- servidor online em http://localhost:4000

A tela inicial tem três opções: **Jogar local**, **Criar sala online** e **Entrar em uma sala**. O modo local continua funcionando mesmo sem o servidor.

Outros comandos:

| Comando | O que faz |
|---|---|
| `npm test` | Roda todos os testes com Vitest: motor (perft + regras), revisão e servidor online (com dois clientes Socket.IO simulados) |
| `npm run typecheck` | Checagem de tipos do TypeScript |
| `npm run dev:web` / `npm run dev:server` | Sobe só o frontend ou só o servidor |
| `npm run build` e `npm start` | Build de produção e servidor do frontend |
| `npm run start:server` | Servidor online sem recarga automática (produção) |
| `npm run start:render` | Site + servidor online num processo só (deploy no Render) |

O GitHub Actions (`.github/workflows/ci.yml`) roda tipos, testes e build a cada push na `main` e em pull requests.

### Variáveis de ambiente

Copie `.env.example` para `.env.local` (frontend) e/ou defina as variáveis no ambiente do servidor.

| Variável | Onde | Padrão | Para quê |
|---|---|---|---|
| `NEXT_PUBLIC_SERVER_URL` | frontend | `http://<host da página>:4000` | URL do servidor Socket.IO. Lida no build: rode `npm run build` de novo ao mudar. |
| `PORT` | servidor | `4000` | Porta do servidor |
| `CORS_ORIGIN` | servidor | `*` | Origens permitidas, separadas por vírgula (ex.: `https://meu-xadrez.vercel.app`) |
| `TRUST_PROXY` | servidor | `0` | Atrás de túnel ou proxy: quantos proxies confiáveis acrescentam IPs no fim do `X-Forwarded-For`. O IP do cliente é lido a partir da direita, porque os da esquerda podem ser forjados. |
| `ABANDON_MS` | servidor | `60000` | Tempo de desconexão até o adversário poder reivindicar (útil para testes) |
| `CLIENT_IP_HEADER` | servidor | — | Cabeçalho com o IP real que o proxy sobrescreve (ex.: `cf-connecting-ip` no Render). Tem prioridade sobre o `X-Forwarded-For`. |

## Estrutura

```
app/              página inicial (/), jogo local (/local), sala online (/sala/[code]),
                  histórico (/partidas), livro de aberturas (/aberturas, /aberturas/[id])
components/       Board, Piece, Arrows, MovePanel, PlayerBar, Clock, Chat, Home,
                  ChessApp (local), OnlineApp (online), modais e painel de revisão;
                  openings/ (lista e página de estudo do Livro de Aberturas)
hooks/            useSound, useGameSounds, useKeyboardNav, useReviewOverlay
store/            game.ts (partida), online.ts (conexão Socket.IO), settings.ts, review.ts
shared/chess/     motor de xadrez puro (cliente e servidor), com testes em __tests__/
shared/protocol.ts  tipos dos eventos Socket.IO e constantes do modo online
lib/chess/        reexporta shared/chess (compatibilidade)
lib/openingBook.ts  tipos, leitura (SAN) e validação do Livro de Aberturas
data/             livro-de-aberturas.json (dados do Livro de Aberturas)
lib/analysis/     revisão: wrapper UCI do Stockfish, classificação, precisão e aberturas
server/           servidor online (workspace npm): src/room.ts (regras da sala e relógio),
                  src/server.ts (Socket.IO, validação, limites), test/ e Dockerfile
.claude/skills/   especificação das regras usada pelo projeto (regras-xadrez)
```

## Recursos implementados

### Regras (motor em `shared/chess`)
- Movimento de todas as peças. Lances legais calculados por geração pseudo-legal + verificação do rei (peças cravadas, xeque duplo, reis adjacentes).
- Roque curto e longo com todas as condições. A casa b pode estar atacada no roque longo. O direito é perdido quando a torre é capturada.
- En passant, incluindo o caso ilegal em que a captura expõe o rei na linha.
- Promoção para Dama, Torre, Bispo ou Cavalo, com ou sem captura.
- Xeque, xeque-mate e afogamento.
- Empates automáticos: material insuficiente, regra dos 50 lances e tripla repetição. O xeque-mate prevalece sobre os empates.
- SAN com desambiguação por coluna, linha ou ambas, considerando só lances legais.
- FEN: importação e exportação. PGN: exportação no formato padrão (tags Event, Site, Date, Round, White, Black e Result, quebra em 80 colunas, SetUp/FEN quando a partida não começa da posição inicial) e importação (aceita comentários, variações e NAGs).
- Testes: perft até profundidade 4 na posição inicial, Kiwipete, posição 3 e posição 4, mais testes unitários de cada regra (73 testes).

Decisão de projeto: a FEN registra a casa de en passant sempre após um avanço de 2 casas. Para a tripla repetição, ela só conta quando existe uma captura en passant legal (regra FIDE).

### Tabuleiro
- Tema verde e creme padrão (#EEEED2 / #769656), com coordenadas dentro das casas da borda.
- 7 conjuntos de peças em SVG: Neo (padrão: flat, com contorno escuro), Clássico, Mogno, Prata e Ouro, Pastel, Neon e Letras.
- Movimento por clique ou por arrastar e soltar. Cursor grab/grabbing.
- Lances possíveis: pontinho nas casas vazias e anel nas capturas.
- Destaque do último lance e do rei em xeque (vermelho).
- Roque clicando ou arrastando o rei 2 casas.
- Popup de promoção sobre a coluna de destino. Cancelar devolve a peça à origem.
- Rotação automática a cada vez de jogar e botão "Inverter". Por padrão o tabuleiro vira na hora; o giro animado é opcional. Coordenadas, barras de jogador e setas acompanham a rotação.
- Animações das peças:
  - deslize ao mover, inclusive a torre no roque;
  - a peça capturada some aos poucos;
  - ao desfazer ou voltar no histórico, a peça volta deslizando e a capturada reaparece;
  - soltar em casa ilegal faz a peça voltar deslizando;
  - a peça arrastada fica levemente erguida;
  - velocidade rápida, normal ou lenta. Respeita `prefers-reduced-motion`.
- Setas e marcações com o botão direito:
  - Arrastar desenha uma seta. A cor padrão é verde; com Shift fica vermelha, com Ctrl azul e com Alt amarela.
  - Clicar sem arrastar marca a casa.
  - Repetir a mesma seta ou marcação remove ela.
  - Um clique com o botão esquerdo limpa tudo.
  - O menu de contexto fica desativado sobre o tabuleiro.
  - Lances de cavalo usam seta em "L".

### Relógio no modo local
- Em **+ Nova**, escolha o controle de tempo: sem relógio, 3+0, 5+0, 10+0, 15+10 ou personalizado. A escolha fica salva para as próximas partidas.
- O relógio começa depois do 1º lance das brancas e soma o incremento a cada lance. Quem estoura o tempo perde, exceto se o adversário não tiver material para dar mate: aí é empate.
- **Desfazer** não devolve o tempo gasto. O relógio fica pausado enquanto a página está fechada.

### Painel lateral
- Status da partida.
- Tabela de lances (nº | brancas | pretas) com rolagem automática e destaque do lance atual.
- Navegação com ⏮ ◀ ▶ ⏭ ou com as setas do teclado (← →, ↑ início, ↓ fim). No modo revisão não é possível jogar.
- Peças capturadas e vantagem de material (+N), no painel e nas barras de jogador.
- Botões: Desfazer, Oferecer empate (o adversário aceita ou recusa), Desistir, Nova partida, Inverter e Ajustes.
- Modal de fim de jogo com o resultado e o motivo.
- Botões Exportar PGN (baixa um `.pgn`), Copiar PGN, Copiar FEN (da posição mostrada) e Importar PGN/FEN.
- Nomes dos jogadores editáveis nas barras. Os nomes vão para o PGN.

### Configurações
- 14 temas prontos: Verde, Madeira, Azul, Roxo, Mármore, Vermelho, Areia, Nogueira, Oceano, Gelo, Esmeralda, Cereja, Laranja e Noite.
- Tema personalizado: casa clara, casa escura, último lance, lances possíveis e setas.
- Troca do conjunto de peças.
- Liga/desliga: rotação automática, giro animado do tabuleiro, coordenadas, destaques, animações das peças (com velocidade) e sons (mover, capturar, xeque e fim de jogo, gerados com Web Audio).
- Preferências e partida em andamento salvas no `localStorage`. A partida não se perde ao recarregar a página.

## Modo online

### Como jogar

1. Na tela inicial, clique em **Criar sala online**. Informe seu nome, a cor (Brancas, Pretas ou Aleatória; o padrão é Brancas) e o controle de tempo: sem relógio, 3+0, 5+0, 10+0, 15+10 ou personalizado.
2. Envie o link (`/sala/ABC234`, botão **Copiar link**) ou só o código para o seu amigo. Enquanto isso, a tela mostra "Aguardando adversário...".
3. O amigo abre o link, ou usa **Entrar em uma sala**, e informa o nome. Ele recebe a cor oposta e a partida começa sozinha.
4. Quem chegar depois, com a sala cheia, entra como **espectador**: vê a partida e o chat, mas não joga.

Os códigos têm 6 caracteres (letras maiúsculas e números) e não usam O, 0, I nem 1, para evitar confusão.

### Como funciona

- **O servidor é a autoridade.** Ele guarda a partida usando o mesmo motor de `shared/chess` e valida cada lance: se é a vez de quem jogou, se a peça é dela e se o lance é legal. Lances recusados voltam como `game:illegal`, e o cliente desfaz o lance otimista.
- Mate, afogamento, empates automáticos, tempo esgotado, desistência e acordos são todos decididos no servidor.
- Online, o tabuleiro fica fixo na sua cor (sem giro automático). **Inverter** continua disponível. Setas e marcações com o botão direito são só locais.
- **Relógio:** o servidor é a referência e manda o tempo restante; o navegador só faz a contagem regressiva visual. O relógio começa depois do 1º lance das brancas. O incremento é somado a cada lance. Quem estoura o tempo perde, exceto se o adversário não tiver material para dar mate: aí é empate. Abaixo de 10 s o relógio fica vermelho. **Compensação de atraso:** o servidor mede a latência de cada jogador e não desconta do relógio até 0,5 s de atraso de rede por lance.
- **Ações:** abortar a partida antes de cada lado fazer o 1º lance (sem resultado; com relógio, a partida também é abortada sozinha se o 1º lance não vier em 30 s); desistir (com confirmação); **+15 s**, que dá 15 segundos ao relógio do adversário; **voltar lance**, que pede ao adversário para desfazer o seu último lance (se ele aceitar, volta até ser a sua vez de novo; o tempo gasto não volta; um pedido por posição); oferecer empate, no máximo uma oferta a cada 5 lances por jogador; revanche ao fim da partida, com as cores trocadas; chat com texto puro (até 300 caracteres e com limite de frequência).
- **Reconexão:** ao entrar, o navegador recebe um token anônimo, guardado no `localStorage` junto com o código da sala. Ao recarregar a página ou cair a conexão, ele volta com a mesma cor e posição. Durante a queda aparece "Reconectando...".
- **Pré-lances (premove):** na vez do adversário, arraste ou clique peças suas para enfileirar até 10 lances (casas em vermelho; as peças aparecem já no destino). A cada vez sua, o próximo da fila é jogado se for legal; se não for, a fila inteira é descartada. Clicar numa casa vazia ou do adversário, ou usar o botão direito, cancela a fila. Promoção em pré-lance vira dama.
- **Tempo baixo:** quando o seu relógio cai abaixo de 10 s, toca um alerta (também no modo local).
- **Minhas partidas online:** as partidas terminadas ficam salvas neste navegador (até 50) em `/partidas`, com resultado, PGN para baixar e o botão **Revisar**, que abre a partida no modo local com a Revisão da Partida.
- **Aviso de vez:** com a aba em segundo plano, o título vira "♟ Sua vez!" e toca um aviso.
- **Abandono:** se o adversário ficar desconectado por mais de 60 s, aparecem os botões **Reivindicar vitória** e **Declarar empate**. Nada é decidido automaticamente.
- Painel de lances, navegação pelo histórico (só leitura durante a partida), temas, peças e sons funcionam igual ao modo local. O PGN usa os nomes da sala, `Site "Online"`, o resultado real e `[TimeControl "300+0"]` quando há relógio. A **Revisão da Partida** fica liberada quando a partida acaba.
- **Segurança:** toda entrada é validada no servidor: nomes com até 20 caracteres, sem caracteres de controle; códigos de sala; formato dos lances; controle de tempo. O servidor também limita salas abertas por IP e eventos por segundo por conexão. As salas ficam só em memória e são apagadas após 30 min sem atividade, então reiniciar o servidor encerra as salas abertas.

Eventos Socket.IO (tipos em `shared/protocol.ts`): `room:create`, `room:join`, `room:state`, `game:move`, `game:moved`, `game:illegal`, `game:resign`, `game:draw-offer`, `game:draw-response`, `game:rematch-offer`, `game:rematch-response`, `game:claim`, `player:connection`, `clock:update`, `game:over`, `chat:send`, `chat:message`.

### Jogar na rede local (mesmo Wi-Fi)

1. Rode `npm run dev` no computador que vai hospedar.
2. Descubra o IP local dele: no Windows, `ipconfig` (campo "Endereço IPv4"); no macOS/Linux, `ip addr` ou `ifconfig`. Exemplo: `192.168.0.15`.
3. No outro computador, abra `http://192.168.0.15:3000`. O frontend procura o servidor no mesmo host, na porta 4000, então não é preciso configurar nada.
4. Se não conectar, libere as portas 3000 e 4000 no firewall do computador que hospeda.

### Jogar pela internet (opções gratuitas)

**Opção A: túnel (mais rápido, o seu computador continua hospedando).** Com o [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/), sem conta:

```bash
cloudflared tunnel --url http://localhost:4000   # gera https://xxxx.trycloudflare.com para o servidor
cloudflared tunnel --url http://localhost:3000   # gera https://yyyy.trycloudflare.com para o site
```

Coloque a URL do servidor em `.env.local` (`NEXT_PUBLIC_SERVER_URL=https://xxxx.trycloudflare.com`). Rode `npm run build && npm start` para o frontend e `TRUST_PROXY=1 npm run start:server` (o `cloudflared` também envia `CF-Connecting-IP`: use `CLIENT_IP_HEADER=cf-connecting-ip`) para o servidor. Depois mande o link do site para o amigo. Com o [ngrok](https://ngrok.com/) o processo é o mesmo (`ngrok http 4000` e `ngrok http 3000`).

**Opção recomendada: Render, um serviço só (gratuito).** O site e o servidor online rodam no mesmo processo e na mesma URL, então não há CORS nem duas URLs para configurar. O arquivo `render.yaml` na raiz já descreve tudo:

1. Suba o projeto para um repositório no GitHub (ou GitLab).
2. No [Render](https://dashboard.render.com/), clique em **New > Blueprint**, conecte o repositório e confirme.
3. O Render roda `npm ci && npm run build` com `NEXT_PUBLIC_SERVER_URL=same-origin` e inicia `npm run start:render` (que executa `server/src/web.ts`: Next.js + Socket.IO na porta `PORT`).
4. Quando terminar, o site fica em `https://xadrez-xxxx.onrender.com`. Crie a sala ali e mande o link.

No plano gratuito o serviço "dorme" após uns 15 min sem acesso. O primeiro acesso depois disso demora ~1 min, e as salas abertas se perdem quando ele reinicia.

**Opção B: hospedar de vez, com site e servidor separados.**
- **Servidor** no [Render](https://render.com/), [Railway](https://railway.app/) ou [Fly.io](https://fly.io/). Use o Dockerfile em `server/Dockerfile`, com a raiz do projeto como contexto do build:
  ```bash
  docker build -f server/Dockerfile -t xadrez-server .
  docker run -p 4000:4000 -e CORS_ORIGIN=https://meu-xadrez.vercel.app xadrez-server
  ```
  Defina `CORS_ORIGIN` com a URL do frontend. O servidor responde `GET /health` para a checagem de saúde da plataforma. Ele precisa ficar em uma única instância, porque as salas ficam em memória.
- **Frontend** na [Vercel](https://vercel.com/): importe o repositório e defina `NEXT_PUBLIC_SERVER_URL` com a URL pública do servidor (https). O frontend é estático/SSR comum e não precisa de outro serviço.

Planos gratuitos podem "dormir" quando ficam sem uso. A primeira conexão então demora alguns segundos, e as salas abertas se perdem quando o servidor reinicia.

## Revisão da Partida

Análise local com o **Stockfish 19** (WebAssembly, build "lite" single-thread, ~1,8 MB), rodando num Web Worker. Não faz nenhuma chamada de rede e a interface não trava durante a análise.

- Abra pelo botão **★ Revisão da Partida** no painel de lances ou no modal de fim de jogo.
- Profundidade configurável em Ajustes: Rápida (12), Normal (16) ou Profunda (20). Há barra de progresso e botão para cancelar.
- **Classificação dos lances**: Brilhante (!!), Ótimo (!), Melhor, Excelente, Bom, Livro, Imprecisão (?!), Erro (?), Perdeu e Erro grave (??).
  - A avaliação vira chance de vitória: `win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`, com mate tratado como ±1000 cp.
  - A perda de win% de quem moveu define a classificação. Os limites ficam em `lib/analysis/constants.ts`.
  - As regras de Brilhante, Ótimo e Perdeu estão documentadas em `lib/analysis/classify.ts`.
- **Precisão** por jogador: `103.1668 * exp(-0.04354 * perdaMedia) - 3.1669`, limitada entre 0 e 100.
- **Rating da partida** por jogador: estimativa do nível de jogo naquela partida, interpolada a partir da precisão pela tabela `RATING_BY_ACCURACY` (`lib/analysis/constants.ts`), arredondada de 50 em 50. Precisa de pelo menos 5 lances fora da teoria; com menos, mostra "—". Não é um rating oficial.
- **Livro de aberturas**: `public/openings.json`, gerado a partir do dataset [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0) com `npm run build:openings`. Mostra o nome da abertura e marca os lances de teoria.
- A tela mostra:
  - resumo com precisão e contagem por tipo de lance;
  - gráfico de avaliação clicável, com os erros marcados;
  - barra de avaliação vertical ao lado do tabuleiro;
  - ícone da classificação sobre a casa de destino;
  - explicação do lance ("Cxf7 foi um erro grave. Melhor era Bxf7+.");
  - seta verde com o melhor lance;
  - botão **Tentar de novo**, que volta à posição e avalia outro lance;
  - lista de lances colorida pela classificação.
- A análise fica salva no `localStorage` junto com a partida e não é refeita ao recarregar.
- Em Ajustes há a opção "Notação em português" (R, D, T, B, C), ligada por padrão. O PGN exportado continua em inglês, que é o padrão.

## Livro de Aberturas

Seção de estudo 100% local, lida de `data/livro-de-aberturas.json` (40 aberturas em 6 categorias, com linha principal e variantes em SAN). Não faz chamadas de rede; as páginas são geradas no build.

- **/aberturas**: lista agrupada pelas categorias do JSON, com busca por nome (pt ou en), variante ou ECO, e filtros por dificuldade e estilo.
- **/aberturas/[id]**: nome, ECO, resumo, ideias principais e um tabuleiro interativo.
  - Navegação com ⏮ ◀ ▶ ⏭, setas do teclado (← → para um lance, ↑ ↓ para início e fim) e autoplay.
  - Lista de variantes: um clique carrega a linha no tabuleiro e mostra a nota.
  - Destaque do último lance e botão para inverter o tabuleiro.
  - **Jogar esta abertura**: começa uma partida local a partir da posição mostrada (FEN), com o tempo escolhido em Ajustes.
  - **Praticar ♔ / ♚**: você joga os lances de um lado e o app joga os do outro. No primeiro erro mostra qual peça mover; no segundo, mostra o lance com uma seta.
- Cada linha é lida pelo motor do projeto ao carregar. Um lance ilegal gera um `console.error` com a abertura, a linha e o lance, e a linha é mostrada até o lance anterior.
- `lib/__tests__/openingBook.test.ts` valida todas as linhas do JSON, os ids e as categorias.

### Licença do Stockfish

O Stockfish é software livre sob a **GNU General Public License v3 (GPLv3)**. Os arquivos ficam em `public/stockfish/`, copiados do pacote npm `stockfish` (stockfish.js, de Nathan Rugg) pelo script `postinstall`. O texto da licença está em `public/stockfish/Copying.txt`. Se você distribuir este app com o Stockfish, a GPLv3 se aplica ao engine: disponibilize o código-fonte dele e preserve a licença.

## Layout

Duas colunas: o tabuleiro à esquerda, com as barras dos jogadores acima e abaixo, e o painel escuro à direita (#262421, cards em #21201d). Em telas estreitas o painel desce para baixo do tabuleiro. As peças e os ícones são desenhos originais deste projeto.
