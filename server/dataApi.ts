import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Connect, Plugin } from "vite";
import { COLLECTION_PARSERS, RECORD_ID_PATTERN, isCollectionName, type CollectionName } from "../src/roster/types";

const ROUTE = "/api/data";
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
 * Armazenamento em arquivos para o servidor de desenvolvimento (e `vite preview`).
 * Cada registro vira `<dir>/<coleção>/<id>.json`. As regras do jogo (vagas,
 * times) ficam no cliente; aqui só se valida o formato de cada registro.
 *
 *   GET    /api/data/:colecao       lista
 *   PUT    /api/data/:colecao/:id   cria ou substitui (corpo = registro)
 *   DELETE /api/data/:colecao/:id   exclui
 */
export function dataApi(dir: string): Plugin {
  const handler = createHandler(path.resolve(dir));
  return {
    name: "data-api",
    configureServer(server) {
      server.middlewares.use(ROUTE, handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(ROUTE, handler);
    },
  };
}

function createHandler(root: string): Connect.NextHandleFunction {
  const route = async (req: IncomingMessage): Promise<{ status: number; body: unknown }> => {
    // Montado em ROUTE: req.url chega como "/<colecao>" ou "/<colecao>/<id>".
    const segments = (req.url ?? "/").split("?")[0].split("/").filter(Boolean);
    const [collection, id] = segments;
    if (segments.length < 1 || segments.length > 2 || !isCollectionName(collection)) {
      throw new HttpError(404, "Rota inexistente.");
    }
    if (id !== undefined && !RECORD_ID_PATTERN.test(id)) throw new HttpError(400, "Id inválido.");

    // Caminhos montados só a partir de nomes da lista fixa e ids validados.
    const dir = path.join(root, collection);
    const file = id === undefined ? "" : path.join(dir, `${id}.json`);

    if (id === undefined && req.method === "GET") {
      return { status: 200, body: await listRecords(dir, collection) };
    }
    if (id !== undefined && req.method === "PUT") {
      const record = COLLECTION_PARSERS[collection](await readJson(req));
      if (!record) throw new HttpError(400, "Registro inválido.");
      if (record.id !== id) throw new HttpError(400, "Id do corpo diferente da URL.");
      await writeRecord(dir, file, record);
      return { status: 200, body: record };
    }
    if (id !== undefined && req.method === "DELETE") {
      try {
        await unlink(file);
      } catch {
        throw new HttpError(404, "Registro não encontrado.");
      }
      return { status: 204, body: null };
    }
    throw new HttpError(405, "Método não permitido.");
  };

  return (req, res) => {
    route(req)
      .then(({ status, body }) => send(res, status, body))
      .catch((error: unknown) => {
        const status = error instanceof HttpError ? error.status : 500;
        const message = error instanceof HttpError ? error.message : "Erro ao acessar a pasta de dados.";
        if (status === 500) console.error("[data-api]", error);
        send(res, status, { error: message });
      });
  };
}

async function listRecords(dir: string, collection: CollectionName): Promise<unknown[]> {
  await mkdir(dir, { recursive: true });
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  const records = await Promise.all(
    files.map(async (file) => {
      try {
        return COLLECTION_PARSERS[collection](JSON.parse(await readFile(path.join(dir, file), "utf8")));
      } catch {
        return null; // arquivo corrompido ou editado à mão: ignorado
      }
    }),
  );
  return records.filter((r) => r !== null);
}

async function writeRecord(dir: string, file: string, record: unknown): Promise<void> {
  await mkdir(dir, { recursive: true });
  const temp = `${file}.tmp`;
  // Escreve num temporário e renomeia: o arquivo nunca fica pela metade.
  await writeFile(temp, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  await rename(temp, file);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const raw = await new Promise<string>((resolve, reject) => {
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
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "JSON inválido.");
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
