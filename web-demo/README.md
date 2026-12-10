# Linden Browser · Web

La versión web de Linden está publicada desde GitHub Pages. Incluye una interfaz adaptable, búsqueda pública mediante la API de Wikipedia, historial local y navegación atrás/adelante entre búsquedas. Se puede instalar como aplicación web en navegadores compatibles y conserva la interfaz básica para abrirla sin conexión.

## Publicación

Activa GitHub Pages en **Settings → Pages → Source → GitHub Actions**. La URL del sitio es:

https://ftrevino739-ctrl.github.io/Linden/

## Límites de esta versión

GitHub Pages sirve archivos estáticos: no ejecuta el servicio Rust, Gecko, GeckoView ni WKWebView. Por las políticas de seguridad web, un sitio estático tampoco puede convertirse en un motor de navegador independiente ni mostrar cualquier página externa dentro de un marco; muchos sitios bloquean la incrustación.

Por eso, esta edición es la interfaz web pública de Linden y una búsqueda funcional basada en Wikipedia, no un reemplazo del navegador del sistema. Las aplicaciones de escritorio deben incluir el runtime Gecko compilado con la marca Linden. La aplicación iOS usa WKWebView, conforme a las restricciones de plataforma de Apple.

Las búsquedas se conservan en la URL como `?q=` para que se puedan compartir y restaurar al recargar.

## Instalar y usar sin conexión

En Chrome, Edge u otro navegador compatible, usa **Instalar Linden** cuando aparezca el control de instalación o el menú del navegador. En iPhone y iPad, abre el menú **Compartir** de Safari y selecciona **Añadir a pantalla de inicio**.

El service worker guarda la interfaz y sus recursos locales. Sin conexión se puede abrir la carcasa de Linden, pero las búsquedas siguen necesitando Internet porque consultan la API pública de Wikipedia. No se almacena en caché la respuesta de búsqueda ni el contenido de páginas externas.
