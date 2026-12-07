# Tareas del CMS por bloques

Marcella debe poder crear una página bilingüe, cambiar el orden de su contenido desde el teléfono, comprobar el resultado y publicarla desde el panel. El editor reutiliza la identidad visual de Alchimie, su WYSIWYG y los dos idiomas del sitio.

## Primera entrega · Páginas editoriales nuevas

| Tarea | Depende de | Se acepta cuando | Estado |
| --- | --- | --- | --- |
| 1. Guardar páginas versionadas en el CMS | — | Cada página tiene identidad estable, borrador, publicación y control de revisiones. Solo una cuenta administradora puede modificarla. La primera publicación reserva la dirección. | Implementada y verificada |
| 2. Generar el HTML de las páginas | 1 | La web genera una dirección por idioma desde una sola instantánea publicada. Los enlaces de idioma conservan la página y el borrador queda privado. | Implementada y verificada |
| 3. Crear y editar bloques | 1 | Desde Contenuti se puede crear una página y añadir texto, imagen, imagen con texto, cita o botón. Se pueden insertar, duplicar, mover y quitar bloques en ambos idiomas conservando las traducciones. | Implementada y verificada |
| 4. Comprobar el resultado antes de publicar | 2, 3 | El editor ofrece las cuatro vistas del panel y usa el mismo contenido y estilos que la página pública. La imagen completa conserva sus proporciones. | Implementada y verificada |
| 5. Publicar, retirar y recuperar | 1–4 | Guardar el borrador mantiene la edición pública. Publicar comprueba EN/IT y los campos necesarios. Una página retirada deja de servirse tras la sincronización. Una página en la papelera puede restaurarse como borrador. | Implementada y verificada |
| 6. Verificar el recorrido de Marcella | 1–5 | Probar revisiones concurrentes, aspectos móviles, selección de idioma, acciones de los bloques y publicación/retirada con datos aislados. Registrar qué se probó. | Implementada y verificada |

Las páginas nuevas tienen un identificador permanente y una dirección bajo `/p/en/` y `/p/it/`. El título puede cambiar. Un bloque comparte posición, imagen y presentación entre traducciones y guarda el contenido editorial por idioma.

La primera entrega se probó en PostgreSQL 17 y con Chromium y WebKit. En el recorrido de navegador, el inicio de sesión se simuló y los borradores, publicaciones, retiradas y restauraciones pasaron por las RPC reales de una base aislada. El compilador generó las dos traducciones desde la versión publicada. El despliegue registra la revisión servida por Firebase en `/media-release.json`.

## Edición, versiones y publicación

El historial permite distinguir la edición visible, las publicaciones pendientes y el borrador.

| Tarea | Depende de | Se acepta cuando | Estado |
| --- | --- | --- | --- |
| 7. Acelerar la edición cotidiana | 3, 5 | Hay plantillas de inicio, autoguardado del borrador con recuperación ante fallos y reordenación por arrastre, además de los botones accesibles. | Implementada y verificada |
| 8. Gestionar descubrimiento y enlaces | 2, 5 | Marcella elige qué páginas aparecen en el menú, conoce los enlaces afectados al retirar una página y puede elegir un destino alternativo. El panel confirma qué edición sirve Hosting. | Implementada y verificada |
| 9. Adaptar el libro | 4–6 | La portada, el texto, la compra y el enlace al retiro se pueden recolocar. La conversión conserva por separado el borrador y la edición pública, ambas traducciones, la ruta y el enlace oficial de Amazon. | Implementada y verificada |
| 10. Extender el sistema a portada, Offers y Journal | 9 | Cada plantilla conserva sus rutas, enlaces históricos y comportamiento editorial. Las reservas siguen usando la oferta y edición correctas; los artículos conservan sus direcciones en ambos idiomas. | Implementada y verificada |
| 11. Crear la pantalla de versiones y cambios | 1, 2, 5 | Desde **Contenuti → Versioni** se puede elegir una página, ver la edición visible en la web, las versiones publicadas anteriormente, los borradores con cambios y las publicaciones o retiradas que esperan llegar a Firebase. Cada versión se puede comparar con la que está visible o con la anterior. | Implementada y verificada |
| 12. Publicar al pulsar el botón del CMS | 5 | Una publicación o retirada encola la sincronización desde el servidor y agrupa cambios pendientes. Marcella ve cuándo Firebase sirve la edición y puede reintentar un fallo. La tarea programada sigue como respaldo. | Cola, seguimiento, reintento y respaldo verificados. El inicio inmediato requiere activar el secreto dedicado en producción. |
| 13. Gestionar el árbol editorial | 3, 8, 10 | Contenuti muestra las entradas del menú, sus registros y sus bloques internos. Marcella cambia el padre y ordena hermanos conservando identificadores, enlaces y traducciones. | Verificada en local |
| 14. Publicar y retirar por nivel | 5, 11, 13 | La publicación de un bloque conserva los cambios pendientes de sus hermanos. Retirar un bloque oculta sus descendientes. Las páginas principales se pueden retirar y volver a publicar por separado. | Verificada en local |

### Criterios de la pantalla de versiones

- Mostrar primero los cambios pendientes. Identificar página, versión, fecha y estado, distinguiendo un borrador de una edición enviada a publicación y de la que Firebase ya sirve.
- Al seleccionar dos versiones, mostrar el antes y el después por idioma para título, descripción, texto, imagen y destino de los botones. Para cada bloque, indicar si se añadió, se quitó, se modificó o se movió, y en este último caso mostrar ambas posiciones.
- Guardar una instantánea editorial al publicar y asociarla con la versión que se verifica en Hosting. Etiquetar el punto de partida del historial con la edición disponible en el momento de activar la función. La revisión de concurrencia actual permite detectar conflictos, pero no contiene las ediciones anteriores.
- Verificar este ejemplo con datos de prueba: hay una versión A visible, una B enviada a publicar y un borrador C con cambios italianos. Marcella debe poder comparar B con A y C con B. Al llegar B a Firebase, la pantalla debe mostrarla como visible y seguir marcando C como borrador.
