# Linden Browser

La página de inicio muestra únicamente la marca Linden, el buscador y las noticias. Las noticias se cargan desde `news.json`; cada tarjeta abre la publicación original.

El buscador abre resultados generales de la web en Mojeek, con idioma español y región México. La ruta de resultados usa `/search?q=`; también se aceptan enlaces de inicio con `?q=`, que redirigen a esa búsqueda. Por ejemplo: `https://ftrevino739-ctrl.github.io/Linden/?q=hola`.

GitHub Pages sirve archivos estáticos y utiliza el motor del navegador que abre el sitio. No puede iniciar Gecko ni sustituir el motor del dispositivo. La aplicación nativa Linden abre esta página dentro de su runtime Gecko incluido en el paquete.

Publicación: **Settings → Pages → Source → GitHub Actions**.

URL: https://ftrevino739-ctrl.github.io/Linden/
