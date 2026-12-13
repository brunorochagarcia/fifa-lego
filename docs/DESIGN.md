# Documento de Design — Jogo de futebol com bonecos de blocos

> Status: **M0 concluído** (montagem de bonecos e times, laboratório da bola); próximo: **M1**. Este documento registra as decisões tomadas, o roteiro e o que está em aberto. Última revisão: 12/12/2026.

## 1. Visão

Jogo de futebol para navegador, jogável em notebook e tablet (iPad), para crianças que **já jogam jogos de futebol de console/tablet** e conhecem as convenções do gênero. Os jogadores são **bonecos de blocos de brinquedo**, com movimento "emborrachado" (squash & stretch), baseados em jogadores e **personalizáveis**.

## 2. Decisões tomadas

| Tema | Decisão |
|---|---|
| Plataforma | Navegador (PWA), notebook + iPad |
| Público | Crianças familiarizadas com jogos de futebol de console/tablet |
| Estilo de jogo | Time controlado com joystick virtual (não "arrastar e chutar") |
| Câmera | Lateral, estilo transmissão de TV |
| Tamanho do time | 7v7 (goleiro + 6) |
| Modo de jogo | Apenas contra IA, por enquanto (sem online) |
| Personagens | Bonecos de blocos com membros "de borracha", personalizáveis |
| Renderização | **3D low-poly** com **Babylon.js** + TypeScript + Vite |
| Escala | **1 unidade = 1 metro** no jogo: boneco com ~1,7 m, campo de 50 × 30 m |
| Times | Cada time tem **7 vagas** (vaga 1 = goleiro); jogadores são salvos **um a um**, na vaga |
| Armazenamento | Arquivos JSON em `data/teams` e `data/players`, gravados pelo servidor de desenvolvimento e **versionados no git**; sem servidor, cai para o navegador |

## 3. Controles

**Toque (iPad)**
- Joystick **flutuante** à esquerda (surge onde o dedo toca; zona morta pequena; distância = velocidade).
- Botões à direita, **contextuais**:
  - Com a bola: Passe · Chute (segurar = força) · Passe em profundidade · Sprint
  - Sem a bola: Trocar jogador · Pressionar/Roubar · Carrinho · Sprint
- Gestos opcionais: tocar num colega = passe direto; arrastar do botão de chute = direção.

**Notebook**: teclado (WASD/setas + teclas de ação) e **gamepad** (Gamepad API) com layout padrão de console.

**Assistências** configuráveis (assistido / semi / manual): troca automática de jogador, passe assistido, mira assistida.

## 4. Arquitetura

Princípio central: **a simulação não sabe como é desenhada.**

```
┌─────────────────────────────────────────────────────┐
│  APRESENTAÇÃO                                        │
│  câmera de transmissão · bonecos · animação          │
│  HUD · minimapa · controles na tela                  │
├─────────────────────────────────────────────────────┤
│  CONTROLADORES → todos produzem INTENÇÕES            │
│  Humano (toque/teclado/gamepad) · IA                 │
├─────────────────────────────────────────────────────┤
│  ASSISTÊNCIAS (parâmetros por dificuldade)           │
├─────────────────────────────────────────────────────┤
│  SIMULAÇÃO (TypeScript puro, sem engine)             │
│  física da bola (x,y,z) · movimento dos jogadores    │
│  posse · árbitro/regras · relógio · estado           │
└─────────────────────────────────────────────────────┘
```

### 4.1 Simulação
- Campo como plano 2D (x = comprimento, y = largura) + **altura z** da bola.
- Física de bola própria: atrito, gravidade, quique, efeito leve.
- Jogadores com *steering*: aceleração, velocidade máx., curva, sprint com fadiga.
- Árbitro como máquina de estados: saída, em jogo, lateral, escanteio, tiro de meta, gol, intervalo, fim. Faltas simples; **sem impedimento** no início.
- Passo fixo (60 Hz), renderização interpolada.

### 4.2 Controladores e intenções
- Fontes de input → **intenções** ("passar", "chutar com força 0.7", "sprint") → estado do jogador (com bola / sem bola / goleiro) → ação.
- A **IA produz as mesmas intenções** que o humano: justiça, reaproveitamento e partidas IA×IA para testes/balanceamento.

### 4.3 IA
- **Time (tática):** formação 7v7 (ex.: 2-3-1 / 3-2-1), bloco que sobe/desce com a bola, fases de ataque/defesa/transição.
- **Jogador:** IA por utilidade — apoiar, desmarcar, marcar, pressionar, cobrir, conduzir, passar, chutar.
- **Goleiro** com comportamento próprio.
- Dificuldade = parâmetros (tempo de reação, precisão, agressividade).

### 4.4 Apresentação (3D, Babylon.js)
- **Por que 3D:** personalização vira troca de peças/materiais (em 2D seria explosão de sprites × 8 direções); animação "emborrachada" é procedural; bonecos de blocos são geometria simples, leve para o iPad.
- **Por que Babylon.js:** engine completa — input (toque, teclado, gamepad), GUI para HUD e controles na tela, áudio, carregamento de assets e Inspector para depuração. A física de jogo é nossa (§4.1); a física do Babylon fica só para efeitos cosméticos, se necessário.
- Câmera de transmissão: câmera 3D posicionada na lateral, seguindo a bola com antecipação; zoom leve perto do gol.
- **Minimapa obrigatório** (visão lateral não mostra o campo inteiro).
- Sombra real da bola no gramado para leitura de altura.
- A simulação roda em coordenadas próprias (metros); a apresentação só lê o estado e interpola.

### 4.5 Bonecos de blocos

**Montagem por encaixes (slots)** — cada boneco é um esqueleto com encaixes:

| Encaixe | Exemplos de peça |
|---|---|
| Cabeça | rosto (textura), cor da pele |
| Cabelo / acessório | careca, curto, cacheado, moicano, médio, comprido, cachos longos, boné |
| Tronco | camisa do time (material com cor + número + nome) |
| Braços / mãos | manga curta ou longa, cor da manga, luvas (goleiro) |
| Quadril / pernas | calção (com joelho à mostra) ou calça (goleiro), meião |
| Pés | chuteira |

- Uniformes são **materiais parametrizados** (cores primária/secundária, número), não modelos novos.
- Personalização = escolher uma peça por encaixe + cores. O boneco é descrito por um pequeno objeto de dados (`CharacterSpec`).
- Variantes de uma parte (manga, pernas, cabelo) são criadas uma vez e apenas ligadas/desligadas.
- Campos novos recebem valor padrão ao carregar bonecos antigos (nenhum boneco salvo é descartado).
- Primeiras peças podem ser **primitivas** (caixas, cilindros) e trocadas por modelos (glTF) depois sem mudar o resto.

**Animação "emborrachada" (procedural)**
- **Squash & stretch:** achatar ao pousar/frear, esticar ao saltar/chutar.
- **Atraso de acompanhamento (follow-through):** braços e cabeça seguem o corpo com mola amortecida.
- **Exagero de pose:** chute, carrinho e comemoração com amplitude maior que o realista.
- **Ciclos de corrida** gerados por código (balanço de pernas/braços em função da velocidade), não por keyframes.
- Tudo controlado por parâmetros (rigidez da mola, amortecimento, intensidade), ajustáveis sem arte nova.

### 4.6 Fluxo de telas
Carregamento → Menu → Escolha/personalização de times → Partida → Intervalo → Resultado → Torneio. Progresso salvo localmente (sem contas online).

### 4.7 Dados
- **Times:** `data/teams/<id>.json` (id, nome).
- **Jogadores:** `data/players/<id>.json` (boneco + time + vaga). Um arquivo por jogador: salvar um não mexe nos outros, e o `git diff` mostra só o que mudou.
- As regras do elenco (7 vagas, uma por jogador, excluir time apaga os jogadores) ficam no `RosterService`, no cliente; o servidor só valida o formato de cada arquivo.
- Formações, atributos, dificuldades e mapeamento de controles: arquivos de configuração (a partir do M4/M5).

## 5. Roteiro

| Marco | Entrega | Situação |
|---|---|---|
| **M0 Char Build** | Visualizador 3D do boneco de blocos: montagem por encaixes, peças e cores, uniforme com nome/número, câmera orbital, prévia das animações "emborrachadas". **Times com 7 vagas**, jogadores salvos um a um em `data/`, aviso de alterações não salvas. Laboratório da bola. | Concluído (ver §5.1) |
| **M1 Sandbox** | Cena 3D com campo, bola com altura e sombra, câmera lateral de transmissão. **Um jogador do time salvo** correndo "emborrachado" no joystick e no teclado, **conduzindo e chutando a bola** (sem placar nem regras; o gol com placar fica no M2). **Goleiro simples controlado pela IA** num dos gols (posiciona, agarra, espalma, faz ponte e repõe), antecipado do M4. Início da camada de **intenções** (input → "mover", "chutar"). **Primeiro teste no iPad real**, incluindo as telas do M0. | Em andamento: campo jogável (`campo.html`); falta o iPad |
| **M2 Futebol mínimo** | 2v2 com jogadores de **dois times salvos**: passe, chute com força, gol, placar. Decidido em 13/12/2026: **você × computador**, **2 na linha + goleiro da IA** por time, o segundo time é montado no montador (sem ele, entra um "Rival" padrão vermelho). Controles: passe rasteiro, **bola enfiada**, **cruzamento/lançamento**, chute com força e **sprint**; no teclado, setas na mão direita e as ações agrupadas na esquerda (S/W/A/D, Q carrinho, E sprint) e os mesmos botões na tela (cada um mostra a tecla e acende quando ela é apertada); dificuldade Muito fácil / Fácil / Normal / Difícil (só muda o time da IA). Defesa: dividida (pé perto da bola), **carrinho** e **trombadas** com física de impacto (quem conduz perde a bola; batida forte ou carrinho derruba); troca de jogador no passe e indo atrás da bola. Vence quem fizer 5. | Primeira versão jogável (`campo.html?modo=partida`); falta ajustar com o teste |
| **M3 Regras** | Linhas, lateral, escanteio, tiro de meta, saída, relógio. | — |
| **Extra: Pênaltis** | Fora do roteiro, pedido em 12/12/2026: câmera atrás do batedor, mira com força e erro, goleiro da IA que escolhe o canto (e aprende o seu lado preferido). **Treino** (5 cobranças) e **disputa** (5 para cada lado, alternando, você no gol contra o batedor da IA, morte súbita). | Concluído (`campo.html?modo=disputa`) |
| **M4 7v7 + IA** | As **vagas viram posições** da formação do time; comportamentos, goleiro, troca de jogador. | — |
| **M5 Controles completos** | Botões contextuais, gamepad, teclado, assistências, minimapa. | — |
| **M6 Jogo** | Menus, escolha dos dois times da partida, **uniforme do time** (linha e goleiro), torneio, áudio. (Personalização e salvamento já entregues no M0.) | — |

### 5.1 Fechamento do M0

- [x] **Mola amortecida** (`src/animation/Spring.ts`): o efeito de borracha que o M1 reutiliza na corrida.
- [x] **Integrar na `main` e enviar ao GitHub** a branch `feat/m0-char-build`.
- [x] **Laboratório da bola** (`lab.html`): boneco sozinho para testar como a bola quica, bate nas partes do corpo e é chutada. Base para a física da bola do M1.

Adiados (decisão de 12/12/2026):
- **Teste no iPad real** → M1 (iPad indisponível agora): girar/zoom por toque, painel em retrato, salvar pela rede local, desempenho.
- **Uniforme do time** → M6: cores de linha e de goleiro definidas no time e aplicadas aos 7 jogadores.

## 6. Em aberto

- **Formação padrão do 7v7** (proposta: 2-3-1) e se cada time pode escolher a sua. O formato de dados deve permitir formação por time desde já, para não refazer os dados no M4.
- **Tempo de partida:** proposta de 3 a 5 minutos, configurável.
- **Uniforme do time** × cores por jogador: qual prevalece numa partida.
- Nome definitivo do projeto e uso de nomes de jogadores reais no elenco (só relevante se publicado; ver §7).

## 7. Cuidados (se um dia for publicado)

Projeto de hobby. Se for publicado:
- Nomes e marcas de terceiros (de franquias de futebol e de brinquedos de blocos) não devem aparecer no nome, logo ou textos; o visual dos bonecos deve ser um estilo próprio de "boneco de blocos", não uma cópia exata de um produto.
- Nomes e rostos de jogadores reais exigem licença; o caminho seguro é vir com jogadores fictícios e deixar a **personalização** com o jogador.
