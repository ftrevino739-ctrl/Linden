# Linden Pages

Linden Pages es la interfaz web pública de Linden. Incluye búsqueda sobre el índice propio publicado en `search-index.json`, una barra para direcciones y un visor incrustado que mantiene la interfaz de Linden mientras intenta cargar el sitio de destino.

Al abrir un resultado o escribir una dirección HTTP(S), Pages la carga dentro de un `iframe` aislado. Los enlaces de los resultados abren ese visor y la navegación normal de los sitios permanece dentro del marco cuando el sitio lo permite. La barra incluye atrás, adelante, recargar, inicio y una acción para abrir la dirección fuera de Linden.

**Límite importante:** GitHub Pages solo sirve archivos estáticos. No puede actuar como proxy web, eliminar las restricciones `X-Frame-Options` / `Content-Security-Policy` ni ejecutar Gecko dentro de la página. Los sitios que prohíben la inserción pueden mostrarse en blanco o bloquear su contenido. Cuando la URL está en el índice de LindenBot, Pages ofrece una vista de texto del contenido rastreado; esa vista no es una copia completa ni una página en vivo. Para esos destinos también existe la opción de abrir el sitio fuera de Linden.

Las búsquedas usan únicamente el índice propio de LindenBot; no se envían consultas a Google, Bing ni a otros motores externos. La cobertura está limitada a las páginas que el rastreador haya incorporado, por lo que un término nuevo puede no tener resultados hasta que el índice crezca. El motor Gecko y la experiencia completa del navegador siguen perteneciendo a las aplicaciones nativas de Linden.

Ruta de búsqueda: `/search/?q=`

URL: https://ftrevino739-ctrl.github.io/Linden/
