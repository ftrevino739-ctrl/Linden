# Linden Web

Linden Pages es la interfaz web del buscador Linden. Presenta la marca, una barra de búsqueda y noticias; al buscar, muestra Web o Imágenes desde el índice propio de Linden.

Las consultas no se redirigen a Google, Bing, Brave, Mojeek, Qwant, SearXNG ni otro motor externo. El workflow ejecuta LindenBot sobre las semillas aprobadas, conserva el índice entre ejecuciones mediante cache y publica `search-index.json` junto a la web. El cliente clasifica los documentos indexados localmente y abre el sitio original cuando se selecciona un resultado.

La ruta de búsqueda en Pages es `/search?q=`; el gateway de escritorio también expone `/search?q=`. La búsqueda no promete resultados de toda la web: solo puede mostrar páginas incorporadas al índice de Linden.

GitHub Pages sirve archivos estáticos; no aloja el proceso Rust ni el motor Gecko. En el navegador nativo, Gecko renderiza esta interfaz; el servicio Rust de Linden ofrece además `/api/search` con ranking BM25 propio.

URL: https://ftrevino739-ctrl.github.io/Linden/
