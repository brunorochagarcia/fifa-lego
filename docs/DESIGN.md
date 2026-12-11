# Documento de Design — Jogo de futebol com bonecos de blocos

> Status: concepção. Nenhum código ainda. Este documento registra as decisões tomadas e as que estão em aberto.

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

### 4.4 Apresentação
- Câmera de transmissão que segue a bola com antecipação; zoom leve perto do gol.
- **Minimapa obrigatório** (visão lateral não mostra o campo inteiro).
- Bonecos de blocos com animação procedural "emborrachada" (ver §6).

### 4.5 Fluxo de telas
Carregamento → Menu → Escolha/personalização de times → Partida → Intervalo → Resultado → Torneio. Progresso salvo localmente (sem contas online).

### 4.6 Dados
Times, formações, atributos, dificuldades e mapeamento de controles em arquivos de configuração.

## 5. Roteiro

| Marco | Entrega |
|---|---|
| M1 Sandbox | Campo lateral, bola com altura e sombra, 1 boneco no joystick, câmera. Testado no iPad. |
| M2 Futebol mínimo | 2v2, passe, chute com força, gol, placar. |
| M3 Regras | Linhas, lateral, escanteio, tiro de meta, saída, relógio. |
| M4 7v7 + IA | Formação, comportamentos, goleiro, troca de jogador. |
| M5 Controles completos | Botões contextuais, gamepad, teclado, assistências, minimapa. |
| M6 Jogo | Menus, personalização, torneio, salvamento, áudio. |

## 6. Em aberto

- **2D (Phaser, 2.5D) × 3D low-poly (Babylon.js/Three.js)** para renderizar os bonecos. Ver discussão: bonecos de blocos personalizáveis com membros emborrachados favorecem 3D.
- Formação padrão do 7v7.
- Nome definitivo do projeto (ver §7).

## 7. Cuidados (se um dia for publicado)

Projeto de hobby. Se for publicado:
- Nomes e marcas de terceiros (de franquias de futebol e de brinquedos de blocos) não devem aparecer no nome, logo ou textos; o visual dos bonecos deve ser um estilo próprio de "boneco de blocos", não uma cópia exata de um produto.
- Nomes e rostos de jogadores reais exigem licença; o caminho seguro é vir com jogadores fictícios e deixar a **personalização** com o jogador.
