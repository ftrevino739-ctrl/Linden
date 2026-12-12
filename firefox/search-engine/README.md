# Linden Search — índice propio

Linden Search no envía consultas a Google, Bing, Brave, Mojeek, Qwant, SearXNG ni a ningún motor de terceros. Las búsquedas Web e Imágenes se resuelven exclusivamente contra el índice creado por LindenBot y se ordenan con el ranking BM25 implementado en Rust.

## Funcionamiento

- `gateway/crawler.mjs` rastrea páginas HTTPS públicas, respeta robots.txt, limita frecuencia y tamaño, valida DNS/IP, rechaza destinos privados y conserva cola e índice.
- `desktop-rust/src/search.rs` calcula ranking BM25 de título, descripción y contenido.
- `linden-search` expone `/api/search?q=...` para Web e Imágenes. No hay fallback a motores externos: si el índice no contiene una coincidencia, Linden lo informa.
- `/api/index/stats` expone el número de páginas y dominios del índice.
- La página web estática consulta su propio archivo `search-index.json` generado por el rastreador; no deriva la consulta a otro sitio.

## Índice y rastreo

El primer conjunto de semillas está en `gateway/seeds.txt`. El crawler es deliberadamente acotado: HTTPS, políticas robots, límites de rastreo y dominios autorizados por semillas. No es todavía un índice de toda la web. El workflow de Pages ejecuta el crawler en un directorio cacheado y publica una copia del índice estático para que la versión web también pueda buscar sin un proveedor externo.

Para probar el servicio local:

```powershell
cd desktop-rust
cargo test --all-targets
cargo clippy --all-targets
```

Después inicia `linden-search` y consulta `http://127.0.0.1:8787/api/index/stats` y `http://127.0.0.1:8787/api/search?q=JavaScript&category=general`.

No ejecutar el rastreador contra volúmenes persistentes de producción sin una copia desechable y revisión del tamaño de cola.
