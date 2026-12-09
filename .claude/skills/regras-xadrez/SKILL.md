---
name: regras-xadrez
description: Regras oficiais do xadrez (FIDE) e especificação do motor do jogo. Use SEMPRE que for implementar, alterar, corrigir ou testar qualquer lógica de xadrez neste projeto - geração de lances, roque, en passant, promoção, xeque, xeque-mate, afogamento, empates, notação SAN, PGN, FEN ou testes perft - mesmo que o usuário não mencione "regras" explicitamente.
---

# Regras do Xadrez - Especificação do Motor

Este documento é a fonte da verdade para o motor de xadrez. O motor deve ser escrito em TypeScript, sem bibliotecas externas de xadrez, em módulo separado (`/lib/chess`), puro (sem dependência de React/DOM) e testável.

## 1. Representação

- Tabuleiro 8x8. Colunas a-h (esquerda para direita do ponto de vista das brancas), linhas 1-8 (das brancas para as pretas).
- Peças: K rei, Q dama, R torre, B bispo, N cavalo, P peão. Cores: w e b.
- Estado da posição (tudo que é necessário para gerar lances e detectar repetição):
  - Posição das peças.
  - Lado a jogar.
  - Direitos de roque: K, Q (brancas), k, q (pretas).
  - Casa de captura en passant (ou nenhuma).
  - Contador de meio-lances (regra dos 50 lances).
  - Número do lance completo.
- Deve ser possível importar e exportar FEN. FEN da posição inicial: `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`

## 2. Movimento das peças

- Rei: 1 casa em qualquer direção (8 direções). Nunca pode ir para casa atacada.
- Dama: qualquer número de casas em linha reta (horizontal, vertical ou diagonal), sem pular peças.
- Torre: qualquer número de casas na horizontal ou vertical, sem pular peças.
- Bispo: qualquer número de casas na diagonal, sem pular peças.
- Cavalo: em "L" (2 casas numa direção + 1 perpendicular). É a única peça que pula outras.
- Peão:
  - Anda 1 casa para frente, se a casa estiver vazia. Brancas sobem (linha aumenta), pretas descem.
  - Do lugar inicial (linha 2 para brancas, linha 7 para pretas) pode andar 2 casas, se as DUAS casas à frente estiverem vazias.
  - Captura apenas 1 casa na diagonal à frente, e só se houver peça adversária lá. Nunca captura para frente.
  - Pode capturar en passant (seção 4).
  - Ao chegar na última linha, promove (seção 5).
- Peças capturam substituindo a peça adversária na casa de destino. Nunca se captura peça da mesma cor.

## 3. Lances legais

Um lance é legal se segue o movimento da peça E não deixa o próprio rei em xeque depois de executado.

Algoritmo recomendado:

1. Gerar lances pseudo-legais.
2. Para cada um, executar, verificar se o rei do lado que moveu está atacado e desfazer.
3. Descartar os que deixam o rei atacado.

Consequências que DEVEM ser tratadas corretamente:

- Peça cravada: uma peça entre o próprio rei e uma peça adversária que atacaria o rei só pode mover-se ao longo da linha da cravada.
- Em xeque, os únicos lances legais são: mover o rei para casa não atacada, capturar a peça que dá xeque, ou interpor uma peça (não vale contra xeque de cavalo ou de peão, nem em xeque duplo).
- Xeque duplo: só o rei pode se mover.
- Rei não pode capturar peça protegida.
- Os dois reis nunca podem ficar em casas adjacentes.
- Atenção: casas atacadas por um peão são as diagonais à frente dele (não a casa à frente).

## 4. Lances especiais

### 4.1 Roque

Rei move 2 casas em direção à torre; a torre salta para o outro lado do rei.

| Roque | Lado | Rei | Torre |
|---|---|---|---|
| Curto (O-O) | brancas | e1 para g1 | h1 para f1 |
| Longo (O-O-O) | brancas | e1 para c1 | a1 para d1 |
| Curto (O-O) | pretas | e8 para g8 | h8 para f8 |
| Longo (O-O-O) | pretas | e8 para c8 | a8 para d8 |

Condições (TODAS obrigatórias):

- O rei nunca se moveu na partida (direito de roque existente).
- A torre envolvida nunca se moveu e não foi capturada.
- Todas as casas entre rei e torre estão vazias. (Roque curto: f e g livres. Roque longo: b, c e d livres.)
- O rei NÃO está em xeque.
- O rei NÃO passa por casa atacada (curto: f1/f8; longo: d1/d8).
- O rei NÃO termina em casa atacada (g1/g8 ou c1/c8).

Observações importantes:

- No roque longo, a casa b (b1/b8) precisa estar vazia, mas PODE estar atacada. Só o caminho do rei (d e c) é verificado.
- O direito de roque é perdido: quando o rei se move (ambos os lados); quando uma torre se move (aquele lado); quando uma torre é capturada na sua casa original (aquele lado).
- Na interface, o roque deve poder ser feito arrastando o rei 2 casas, ou clicando na casa de destino do rei.

### 4.2 En passant

- Ocorre quando um peão avança 2 casas a partir da posição inicial e para ao lado de um peão adversário.
- O peão adversário pode capturá-lo "em passagem", movendo-se para a casa que o peão pulou, como se ele tivesse avançado apenas 1 casa.
- O direito existe SOMENTE no lance imediatamente seguinte. Se não for usado na hora, é perdido.
- A casa de en passant fica registrada no estado (campo do FEN) logo após o avanço de 2 casas.
- O peão capturado é removido da casa onde está (NÃO da casa de destino do peão que captura).
- Armadilha clássica: o en passant só é legal se, depois dele, o rei de quem capturou não ficar em xeque. Caso especial: dois peões lado a lado na mesma linha do rei e de uma torre/dama adversária - capturar remove os dois peões da linha e expõe o rei; nesse caso o lance é ILEGAL. Deve haver teste para isso.
- Exemplo: brancas peão em e5, pretas jogam d7-d5. Brancas podem jogar exd6 e o peão preto em d5 é removido.

## 5. Promoção

- Peão que chega à última linha (linha 8 para brancas, linha 1 para pretas) é obrigatoriamente promovido para Dama, Torre, Bispo ou Cavalo da mesma cor.
- A promoção vale também em captura (ex.: exd8=Q).
- Na interface: mostrar popup de escolha. O lance só é concluído depois da escolha. Cancelar o popup devolve a peça à origem.
- Subpromoções (torre, bispo, cavalo) são válidas e podem dar xeque ou evitar afogamento. O motor deve gerar os 4 lances de promoção separadamente.
- Não há limite de damas: uma partida pode ter várias.

## 6. Fim de jogo

### 6.1 Xeque

O rei do lado a jogar está atacado. Notação: `+`.

### 6.2 Xeque-mate

Lado a jogar está em xeque E não tem nenhum lance legal. Quem deu o xeque-mate vence. Notação: `#`. Resultado: 1-0 (brancas vencem) ou 0-1 (pretas vencem).

### 6.3 Afogamento (stalemate)

Lado a jogar NÃO está em xeque mas NÃO tem nenhum lance legal. A partida empata. Resultado: 1/2-1/2.

### 6.4 Empates automáticos (o motor deve detectar)

- Material insuficiente - ninguém consegue dar mate. Casos:
  - Rei vs Rei.
  - Rei + Bispo vs Rei.
  - Rei + Cavalo vs Rei.
  - Rei + Bispo vs Rei + Bispo, com os bispos em casas da MESMA cor.
- Regra dos 50 lances - 50 lances completos (100 meio-lances) sem captura e sem movimento de peão. Contador zera em qualquer captura ou movimento de peão. (Implementar como empate automático ao atingir 100 meio-lances, ou como opção de reivindicar. Para o jogo local, aplicar automaticamente.)
- Tripla repetição - a mesma posição ocorre 3 vezes. Posição idêntica significa: mesmas peças nas mesmas casas, mesmo lado a jogar, mesmos direitos de roque, mesma possibilidade de en passant. Usar uma chave (por exemplo, os 4 primeiros campos do FEN) e um mapa de contagem. Ao desfazer lance, decrementar.

### 6.5 Outros finais (controlados pela interface, não pelo motor)

- Desistência: o outro lado vence.
- Empate por acordo: um jogador oferece, o outro aceita ou recusa.

### 6.6 Prioridade

Se o último lance dá xeque-mate, o mate prevalece sobre qualquer empate (inclusive 50 lances).

## 7. Notação

### 7.1 SAN (notação algébrica padrão, usada na tabela de lances e no PGN)

- Peça: letra maiúscula (K Q R B N); peão não tem letra.
- Captura: `x`. Captura de peão inclui a coluna de origem: `exd5`.
- Destino: casa em minúsculo, ex.: `Nf3`, `Qxd5`.
- Desambiguação: se duas peças iguais podem ir para a mesma casa, incluir a coluna (`Nbd2`), senão a linha (`R1e2`), senão ambas (`Qh4e1`). Considerar apenas lances LEGAIS (peça cravada não gera ambiguidade).
- Promoção: `e8=Q`, `exd8=N`.
- Roque: `O-O` (curto) e `O-O-O` (longo), com letra O maiúscula, NÃO zero.
- Sufixos: `+` xeque, `#` xeque-mate. Nunca usar ambos.
- En passant: escreve-se como captura normal de peão (`exd6`), sem sufixo "e.p.".

### 7.2 PGN (exportação)

Formato exato desejado:

```
[Event "Casual Game"]
[Site "Local"]
[Date "2026.12.09"]
[Round "-"]
[White "Player1"]
[Black "Player2"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0
```

Regras do PGN:

- Tags obrigatórias na ordem: Event, Site, Date, Round, White, Black, Result.
- Linha em branco entre as tags e os lances.
- Lances numerados: `1. e4 e5 2. Nf3 Nc6`. Número seguido de ponto e espaço; só as brancas levam número.
- O resultado também aparece ao final dos lances: 1-0, 0-1, 1/2-1/2 ou * (partida em andamento).
- Quebrar linhas em no máximo 80 colunas (sem quebrar no meio de um lance).
- Data no formato AAAA.MM.DD.
- Se a partida começar de FEN diferente, incluir as tags `[SetUp "1"]` e `[FEN "..."]`.

## 8. API sugerida para o motor

```ts
type Color = 'w' | 'b';
type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

interface Move {
  from: string;        // "e2"
  to: string;          // "e4"
  piece: PieceType;
  captured?: PieceType;
  promotion?: 'q' | 'r' | 'b' | 'n';
  flags: { castleK?: boolean; castleQ?: boolean; enPassant?: boolean; doublePush?: boolean };
  san: string;
}

class Game {
  constructor(fen?: string);
  turn(): Color;
  board(): (Piece | null)[][];
  legalMoves(square?: string): Move[];
  move(input: { from: string; to: string; promotion?: string }): Move | null; // null se ilegal
  undo(): Move | null;
  inCheck(): boolean;
  isCheckmate(): boolean;
  isStalemate(): boolean;
  isDraw(): boolean;
  drawReason(): 'insufficient' | 'fifty' | 'repetition' | 'stalemate' | null;
  isGameOver(): boolean;
  result(): '1-0' | '0-1' | '1/2-1/2' | '*';
  fen(): string;
  pgn(headers?: Record<string, string>): string;
  history(): Move[];
}
```

## 9. Testes obrigatórios

### 9.1 Perft (conta de nós)

Posição inicial (`rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`):

| Profundidade | Nós |
|---|---|
| 1 | 20 |
| 2 | 400 |
| 3 | 8.902 |
| 4 | 197.281 |

Kiwipete (`r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1`):

| Profundidade | Nós |
|---|---|
| 1 | 48 |
| 2 | 2.039 |
| 3 | 97.862 |
| 4 | 4.085.603 |

Posição 3 (`8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1`):

| Profundidade | Nós |
|---|---|
| 1 | 14 |
| 2 | 191 |
| 3 | 2.812 |
| 4 | 43.238 |

Posição 4 (`r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1`):

| Profundidade | Nós |
|---|---|
| 1 | 6 |
| 2 | 264 |
| 3 | 9.467 |
| 4 | 422.333 |

Se qualquer valor divergir, há bug no gerador de lances. Para achar onde, usar "divide" (perft por lance raiz) e comparar com um motor de referência.

### 9.2 Testes unitários específicos

- Roque curto e longo permitido na posição limpa.
- Roque negado: rei em xeque; casa de passagem atacada; casa de destino atacada; peça entre rei e torre; rei ou torre já movidos; torre capturada.
- Roque longo permitido com a casa b atacada.
- En passant válido; expirado se não usado no lance seguinte; ilegal quando expõe o rei na linha (caso das duas peões).
- Promoção com 4 opções, com e sem captura.
- Mate do pastor, mate do louco (1. f3 e5 2. g4 Qh4#), mate de corredor.
- Afogamento clássico (ex.: `7k/5Q2/6K1/8/8/8/8/8 b - - 0 1`).
- Material insuficiente (todos os casos da seção 6.4).
- Tripla repetição por movimento de cavalos para frente e para trás.
- Regra dos 50 lances: contador zera em captura e em lance de peão.
- Desfazer lance restaura exatamente a posição (comparar FEN antes e depois) para todos os tipos de lance, incluindo roque, en passant e promoção.
- SAN: desambiguação por coluna, por linha, por ambas, e com peça cravada.
- Round-trip: pgn() seguido de importação gera a mesma posição final.

## 10. Armadilhas comuns (conferir antes de entregar)

- Esquecer de remover o direito de roque quando uma torre é CAPTURADA.
- Permitir roque através de casa atacada, ou com rei em xeque.
- Marcar en passant disponível depois de qualquer avanço de peão, em vez de só depois do avanço de 2 casas.
- Remover o peão capturado em en passant da casa errada.
- Não considerar a promoção em lances de captura.
- Tripla repetição ignorando direitos de roque ou en passant.
- Contar casas atacadas por peão como se fossem as casas de avanço dele.
- Esquecer sufixo +/# no SAN, ou colocar # e + juntos.
- Desambiguação de SAN considerando lances pseudo-legais em vez de legais.
- Rodar a verificação de xeque duplo e permitir interposição.

## Decisões deste projeto

- A FEN exportada registra a casa de en passant sempre após um avanço de 2 casas (padrão FEN). Para a tripla repetição, a casa de en passant só entra na chave quando existe captura en passant LEGAL (regra FIDE 9.2.3).
- A regra dos 50 lances é aplicada automaticamente ao atingir 100 meio-lances, exceto se o último lance deu xeque-mate.
