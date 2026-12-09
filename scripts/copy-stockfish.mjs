// Copia o Stockfish WASM (lite, single-thread) do pacote npm para /public/stockfish.
// Roda automaticamente no postinstall. Licença do Stockfish: GPLv3 (ver public/stockfish/Copying.txt).
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let pkgDir;
try {
  pkgDir = dirname(require.resolve("stockfish/package.json"));
} catch {
  console.warn("[copy-stockfish] pacote stockfish não encontrado; mantendo arquivos de public/stockfish.");
  process.exit(0);
}
const out = join(process.cwd(), "public", "stockfish");
mkdirSync(out, { recursive: true });
const files = [
  ["bin/stockfish-19-lite-single.js", "stockfish-19-lite-single.js"],
  ["bin/stockfish-19-lite-single.wasm", "stockfish-19-lite-single.wasm"],
  ["Copying.txt", "Copying.txt"],
];
for (const [src, dst] of files) {
  const from = join(pkgDir, src);
  if (!existsSync(from)) {
    console.warn(`[copy-stockfish] arquivo ausente: ${src}`);
    continue;
  }
  copyFileSync(from, join(out, dst));
}
console.log("[copy-stockfish] Stockfish copiado para public/stockfish");
