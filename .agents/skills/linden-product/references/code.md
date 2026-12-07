# Código y pruebas

El código de Linden debe ser legible para la siguiente persona que tenga que mantenerlo.

## Al escribir

- Divide una función cuando mezcle responsabilidades o haga difícil probar una regla. No crees capas por anticipado.
- Usa nombres que expliquen el dato o la operación. No escondas varias tareas bajo nombres como `utils`, `common` o `manager`.
- Prefiere tipos y estructuras que expresen el dominio antes que mapas de cadenas sin validar.
- Maneja errores en el límite donde se pueda explicar o recuperar el fallo. No silencies errores importantes.
- Añade comentarios para decisiones que no sean evidentes, no para traducir la línea siguiente.
- Evita dependencias nuevas cuando la biblioteca estándar o una dependencia existente resuelva el trabajo.
- Mantén Rust como base de la aplicación, el perfil, la configuración, el almacenamiento y los servicios propios. Usa JavaScript donde Gecko exija la API WebExtension.
- No cambies una prueba para hacerla pasar si la expectativa describe un comportamiento correcto.

## Al probar

Prueba el resultado observable, no solo que se llamó a un mock. Incluye entradas inválidas, estados vacíos, fallos de permisos y persistencia cuando sean parte del contrato.

En Rust ejecuta `cargo fmt -- --check`, `cargo test --all-targets` y `cargo clippy --all-targets -- -D warnings`. En el código Firefox ejecuta las pruebas Node y el test de interfaz en Firefox.
