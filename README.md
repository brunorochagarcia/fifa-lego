# FIFA Lego (nome provisório)

Jogo de futebol de hobby para navegador (notebook e iPad), com bonecos de blocos de brinquedo de movimento "emborrachado".

- 3D low-poly (Babylon.js), visão lateral, 7v7, contra a IA
- Controles com joystick virtual, teclado e gamepad

Fase atual: **M0 — Char Build** (montagem do boneco). Veja [docs/DESIGN.md](docs/DESIGN.md).

## Rodar

```bash
npm install
npm run dev
```

Abra `http://localhost:5173` para montar o time, `http://localhost:5173/campo.html` para **jogar no campo** (setas ou joystick na tela para correr; D/Espaço ou botão ⚽ segurado e solto para chutar; também funciona com controle de Xbox), `http://localhost:5173/campo.html?modo=partida` para a **partida 2 × 2** (a mão direita corre nas setas e a esquerda joga: S passe, W enfiada, A cruzamento, D chute, Q carrinho — D sem a bola também dá carrinho —, Shift/E sprint; no controle: A passe, B chute ou carrinho, Y enfiada, X cruzamento, LB carrinho, RB/RT sprint), `http://localhost:5173/campo.html?modo=disputa` para a **disputa de pênaltis** (setas mexem a mira, Espaço segurado dá a força; quando você é o goleiro, seta para o lado + Espaço pula; `?modo=penaltis` é o treino de 5 cobranças), ou `http://localhost:5173/lab.html` para o **laboratório da bola** (o boneco sozinho, para jogar bolas nele e ver como a bola bate e quica). Para testar no iPad, na mesma rede Wi-Fi, abra `http://<ip-do-notebook>:5173`.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `src/character` | Dados do boneco (`spec.ts`) e montagem 3D por encaixes (`BlockFigure.ts`) |
| `src/animation` | Mola amortecida (`Spring.ts`) e animações emborrachadas (`RubberAnimator.ts`) |
| `src/scene` | Cena de vitrine: placa de blocos, luzes, sombra, câmera orbital |
| `src/ui` | Painel de montagem em HTML |
| `src/game/sim` | Simulação do jogo (sem desenho): bola, jogador, goleiro, pênaltis (`Penalty.ts`), intenções, passo fixo |
| `src/game/modes` | Modos de jogo: partida 2 × 2, treino (gols × defesas) e pênaltis (simulação + câmera + placar) |
| `src/game/input` | Teclado, controle e toque viram intenções |
| `src/game/view` | Campo, gols, câmera de transmissão, boneco e bola na tela |
| `src/lab` | Laboratório da bola: física da bola (`BallWorld.ts`) e a tela de teste |
| `src/roster` | Times e elenco: regras das 7 vagas (`RosterService.ts`) e armazenamento (`collections.ts`) |
| `server` | API de dados no servidor de desenvolvimento (`/api/data/<colecao>`) |

## Onde times e jogadores ficam salvos

Com `npm run dev` (ou `npm run preview`), cada time vira `data/teams/<id>.json` e cada jogador vira `data/players/<id>.json` (com o time e a vaga dele) nesta pasta — inclusive os criados pelo iPad na rede local. Os arquivos são versionados no git: faça commit deles para guardar o elenco.

Cada time tem 7 vagas (a 1ª é o goleiro), e cada jogador é salvo individualmente na vaga selecionada.

Sem o servidor (site estático publicado), o elenco cai para o armazenamento do navegador.
