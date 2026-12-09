/**
 * Servidor do modo online.
 * Variáveis de ambiente:
 *   PORT          porta (padrão 4000)
 *   HOST          interface (padrão 0.0.0.0, aceita conexões da rede local)
 *   CORS_ORIGIN   origens permitidas, separadas por vírgula (padrão "*")
 *   TRUST_PROXY   nº de proxies confiáveis no X-Forwarded-For (atrás de túnel/proxy); 0 = ignora
 *   CLIENT_IP_HEADER  cabeçalho com o IP real que o proxy sobrescreve (ex.: cf-connecting-ip)
 */
import { createChessServer } from "./server";

const port = Number(process.env.PORT) || 4000;
const host = process.env.HOST || "0.0.0.0";
const server = createChessServer({
  corsOrigin: process.env.CORS_ORIGIN || "*",
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  clientIpHeader: process.env.CLIENT_IP_HEADER || "",
  abandonMs: Number(process.env.ABANDON_MS) || undefined,
});

server.listen(port, host).then((p) => {
  console.log(`[xadrez-server] ouvindo em http://${host}:${p} (CORS: ${process.env.CORS_ORIGIN || "*"})`);
});

const shutdown = () => {
  server.close().then(() => process.exit(0));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
