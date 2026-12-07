# Nombres

Un nombre debe ayudar a encontrar el código y entender qué hace sin abrir cinco archivos.

## Al elegirlo

- Usa el término del dominio que ya emplea el proyecto.
- Nombra funciones por la acción que realizan y módulos por la responsabilidad que contienen.
- No llames motor, gestor, coordinador o universal a algo que solo resuelve una tarea concreta.
- No añadas etiquetas de estado como `new`, `final`, `updated` o números de versión a nombres de módulos.
- Mantén la misma palabra para la misma operación en Rust, JavaScript, documentación e interfaz.
- Si una función solo existe en el futuro, no le des un nombre que parezca indicar que ya funciona.

## Al revisar

Lee el nombre en voz alta junto a su firma y sus llamadas. Si promete más de lo que hace, cámbialo por la responsabilidad real. Si el nombre describe varias tareas no relacionadas, divide el módulo antes de buscar un nombre más amplio.
