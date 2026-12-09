/**
 * Site (Next.js) e servidor online (Socket.IO) no mesmo processo e na mesma porta.
 * Usado no deploy de um serviço só (ex.: Render). Rode a partir da raiz do projeto,
 * depois de `npm run build` com NEXT_PUBLIC_SERVER_URL=same-origin:
 *   npm run start:render
 */
import next from "next";
import { createChessServer } from "./server";

async function main() {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || "0.0.0.0";
  const app = next({ dev: false, dir: process.cwd() });
  await app.prepare();
  const handle = app.getRequestHandler();
  const server = createChessServer({
    // Mesma origem: o navegador não precisa de CORS. CORS_ORIGIN continua valendo se definido.
    corsOrigin: process.env.CORS_ORIGIN || "*",
    trustProxy: Number(process.env.TRUST_PROXY) || 0,
    clientIpHeader: process.env.CLIENT_IP_HEADER || "",
    abandonMs: Number(process.env.ABANDON_MS) || undefined,
    requestHandler: (req, res) => void handle(req, res),
  });
  const p = await server.listen(port, host);
  console.log(`[xadrez] site + servidor online em http://${host}:${p}`);
  const shutdown = () => server.close().then(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
