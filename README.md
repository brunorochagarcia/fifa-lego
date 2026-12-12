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

Abra `http://localhost:5173`. Para testar no iPad, na mesma rede Wi-Fi, abra `http://<ip-do-notebook>:5173`.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `src/character` | Dados do boneco (`spec.ts`) e montagem 3D por encaixes (`BlockFigure.ts`) |
| `src/animation` | Mola amortecida (`Spring.ts`) e animações emborrachadas (`RubberAnimator.ts`) |
| `src/scene` | Cena de vitrine: placa de blocos, luzes, sombra, câmera orbital |
| `src/ui` | Painel de montagem em HTML |
| `src/roster` | Elenco: lista de jogadores salvos (pasta do projeto ou navegador) |
| `server` | API do elenco no servidor de desenvolvimento |

## Onde o elenco fica salvo

Com `npm run dev` (ou `npm run preview`), cada jogador vira um arquivo `data/players/<id>.json` nesta pasta — inclusive os criados pelo iPad na rede local. Os arquivos são versionados no git: faça commit deles para guardar o elenco.

Sem o servidor (site estático publicado), o elenco cai para o armazenamento do navegador.
