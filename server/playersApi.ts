import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { parseCharacterSpec } from "../src/character/spec";
import { PLAYER_ID_PATTERN, parsePlayerRecord, sortByRecent, type PlayerRecord } from "../src/roster/types";

const ROUTE = "/api/players";
const MAX_BODY_BYTES = 16 * 1024;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * API de elenco para o servidor de desenvolvimento (e `vite preview`).
 * Cada jogador vira um arquivo `<id>.json` em `dir`.
 *
 *   GET    /api/players       lista
 *   POST   /api/players       cria   { spec }
 *   PUT    /api/players/:id   salva  { spec }
 *   DELETE /api/players/:id   exclui
 */
export function playersApi(dir: string): Plugin {
  const handler = createHandler(path.resolve(dir));
  return {
    name: "players-api",
    configureServer(server) {
      server.middlewares.use(ROUTE, handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(ROUTE, handler);
    },
  };
}

function createHandler(dir: string): Connect.NextHandleFunction {
  const fileOf = (id: string): string => path.join(dir, `${id}.json`);

  const route = async (req: IncomingMessage): Promise<{ status: number; body: unknown }> => {
    // Montado em ROUTE: req.url chega como "/" ou "/<id>".
    const segments = (req.url ?? "/").split("?")[0].split("/").filter(Boolean);
    if (segments.length > 1) throw new HttpError(404, "Rota inexistente.");
    const id = segments[0];
    if (id !== undefined && !PLAYER_ID_PATTERN.test(id)) throw new HttpError(400, "Id inválido.");

    if (id === undefined && req.method === "GET") {
      return { status: 200, body: await listPlayers(dir) };
    }
    if (id === undefined && req.method === "POST") {
      const record = await writePlayer(dir, randomUUID(), await readSpec(req));
      return { status: 201, body: record };
    }
    if (id !== undefined && req.method === "PUT") {
      await assertExists(fileOf(id));
      return { status: 200, body: await writePlayer(dir, id, await readSpec(req)) };
    }
    if (id !== undefined && req.method === "DELETE") {
      await assertExists(fileOf(id));
      await unlink(fileOf(id));
      return { status: 204, body: null };
    }
    throw new HttpError(405, "Método não permitido.");
  };

  return (req, res) => {
    route(req)
      .then(({ status, body }) => send(res, status, body))
      .catch((error: unknown) => {
        const status = error instanceof HttpError ? error.status : 500;
        const message = error instanceof HttpError ? error.message : "Erro ao acessar a pasta de jogadores.";
        if (status === 500) console.error("[players-api]", error);
        send(res, status, { error: message });
      });
  };
}

async function listPlayers(dir: string): Promise<PlayerRecord[]> {
  await mkdir(dir, { recursive: true });
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  const records = await Promise.all(
    files.map(async (file) => {
      try {
        return parsePlayerRecord(JSON.parse(await readFile(path.join(dir, file), "utf8")));
      } catch {
        return null; // arquivo corrompido ou editado à mão: ignorado
      }
    }),
  );
  return sortByRecent(records.filter((r): r is PlayerRecord => r !== null));
}

async function writePlayer(dir: string, id: string, spec: PlayerRecord["spec"]): Promise<PlayerRecord> {
  await mkdir(dir, { recursive: true });
  const record: PlayerRecord = { id, spec, updatedAt: new Date().toISOString() };
  const target = path.join(dir, `${id}.json`);
  const temp = `${target}.tmp`;
  // Escreve num temporário e renomeia: o arquivo nunca fica pela metade.
  await writeFile(temp, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  await rename(temp, target);
  return record;
}

async function readSpec(req: IncomingMessage): Promise<PlayerRecord["spec"]> {
  const raw = await readBody(req);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "JSON inválido.");
  }
  const spec = parseCharacterSpec((body as { spec?: unknown } | null)?.spec);
  if (!spec) throw new HttpError(400, "Boneco inválido.");
  return spec;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        // Para de guardar (o resto é descartado) e responde 413.
        reject(new HttpError(413, "Corpo grande demais."));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function assertExists(file: string): Promise<void> {
  try {
    await readFile(file);
  } catch {
    throw new HttpError(404, "Jogador não encontrado.");
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Cache-Control", "no-store");
  if (status === 204) {
    res.end();
    return;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}
