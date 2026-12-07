# Interfaz y presentación

El punto de partida de Linden es el diseño que ya existe: grafito oscuro, el símbolo de gota y acentos de latón discretos. Mantén esa identidad en lugar de añadir una plantilla visual ajena al navegador.

## Composición

- Diseña desde las tareas del navegador. La búsqueda, las pestañas, los marcadores, el historial y los permisos importan más que una portada promocional.
- Da jerarquía con alineación, tipo y espacio. No encierres cada grupo dentro de otra tarjeta.
- Usa paneles translúcidos cuando haya contenido real detrás y el desenfoque ayude a separarlo. En superficies planas, prefiere un fondo sólido.
- El dorado marca selección, foco o una acción importante. No lo uses como color de relleno en todos los controles.
- Conserva la marca existente. Los iconos deben venir de los recursos del proyecto o de un sistema consistente; no sustituyas iconos por emoji.
- Usa imágenes reales disponibles. Si no hay imagen, deja un espacio limpio en lugar de inventar una ilustración.
- Evita números decorativos, insignias de estado sin significado, gradientes sin función y animaciones repetidas en todos los elementos.

## Lectura y accesibilidad

- Mantén el texto normal legible y con contraste suficiente.
- El foco del teclado debe ser visible. Los controles han de poder operarse sin ratón.
- Respeta `prefers-reduced-motion`, el zoom del navegador y el escalado del sistema.
- Evita recortes y desplazamiento horizontal en ventanas estrechas.
- No dependas solo del color para comunicar errores, selección o estado.

## Revisión visual

Prueba la página de inicio en Firefox a 1440 × 1000 y 390 × 844. Revisa también el estado de resultados, el historial, los estados vacíos y la interfaz cuando el servicio de búsqueda no responde. Guarda capturas de ambas anchuras en CI y compara el resultado después de cada cambio importante.

No des por revisada una interfaz por mirar el CSS. La captura debe proceder de la página renderizada.
