# Guía para trabajar en Alchimie

## Producto y prioridades

- Alchimie expresa el criterio personal de su fundadora, curadora de bienestar y profesora de yoga y movimiento somático. Conserva «a soulful journey» en el hero y explica cómo aplica su método Earth to Heart a los retiros. Cada lugar publicado lleva una nota personal de la fundadora. La selección editorial es independiente de las comisiones de afiliación.
- En la primera fase, da prioridad a Alchimie Offers (retiro y viaje, lista de espera y reserva), la página del libro, The Conversation con la tarifa publicada en el CMS y el Journal. Cada página editorial debe conducir a una acción disponible. Activa la compra del libro cuando esté disponible su enlace oficial de Amazon.
- Publica el catálogo y Soul Profile tras los acuerdos con los alojamientos. La comunidad privada corresponde a la tercera fase. Mantén ocultos los planes de pago y retira los testimonios y encuentros de muestra de todas las entradas públicas.
- Heart Circle empieza con un grupo privado de 20 a 30 miembros, un lugar y una temporada. Cerdeña es la preferencia de la fundadora. Usa las presentaciones, los encuentros y los relatos del piloto para priorizar la fase 3. [Piloto y recorrido del miembro](docs/heart-circle.md)
- Usa el [listado de tareas por fase](docs/tareas-plataforma.md) para consultar el orden de trabajo, las dependencias y los criterios de aceptación.

## Estructura de la solución

La web y el panel se editan por separado y comparten el backend de Supabase. Los directorios de `apps/` contienen las fuentes. El compilador prepara `dist/hosting/` y `dist/admin/` con los nombres y rutas que sirve Firebase.

| Componente | Dónde trabajar | Responsabilidad |
| --- | --- | --- |
| Portada, ofertas y libro | `apps/web/home/index.html`, `apps/web/offers/index.html`, `apps/web/book/index.html` | Plantillas DC de `/`, `/offers/` y `/book/`. La portada también da forma a `/journal/`. Cambia la lógica de estado y eventos en `script[data-dc-script]` y el contenido editorial en el CMS. Conserva el identificador de cada oferta al modificar el título. |
| Journal, catálogo y navegación | `apps/web/journal/render.mjs`, `apps/web/catalog/`, `apps/web/navigation/` | El Journal genera las traducciones HTML de los artículos. El catálogo consulta los alojamientos publicados. La navegación genera la cabecera y los documentos que redirigen los marcadores antiguos. |
| Formularios y PWA | `apps/web/forms/`, `apps/web/pwa/` | Cliente de envíos, manifiesto de instalación y service worker. Mantén el identificador de la PWA y sus rutas públicas al actualizar estas fuentes. |
| Avisos legales | `apps/web/legal/` | El panel **Testi legali e cookie** edita los avisos, las etiquetas del pie y el texto de consentimiento en EN/IT. Los archivos `en.html` e `it.html` aportan la edición inicial. La compilación genera `/legal/` y `/legal/it/`. Conserva las anclas `#terms`, `#privacy` y `#cookies` que usan los pies de página, los formularios y el panel. |
| Recursos web | `apps/web/assets/`, `apps/web/runtime/` | Fotos de la edición inicial, runtime DC generado y React con su licencia. |
| Identidad visual | `shared/styles/brand.css`, `shared/assets/` | Paleta, tipografía, controles, logotipo y fuentes locales para la web y el panel. Sigue la [guía de estilos](docs/guia-de-estilos.md) al crear o cambiar una pantalla. |
| Administración y atención al visitante | `apps/admin/app.js`, `apps/admin/auth/`, `apps/admin/inbox/` | La interfaz coordina sesión, idioma y rutas. La bandeja gestiona las peticiones y sus respuestas individuales. |
| CMS editorial | `apps/admin/cms/` | Edición y publicación del contenido bilingüe y de los alojamientos. `catalogue.js` usa las RPC del catálogo. |
| Marketing | `apps/admin/marketing/` | Pantallas de campañas, listas de distribución y directorio de suscriptores. Las audiencias y el historial de campañas se cargan desde este módulo. |
| Base de datos | `supabase/` | `migrations/` conserva el historial SQL y la semilla editorial. `tests/` verifica las RPC y los permisos. `deploy.sh` aplica las migraciones y usa `baseline-signature.sql` al adoptar una base existente. |
| Correo del panel | `apps/admin/mail/`, `supabase/functions/outbound-mail/` | Editor compartido, firmas y plantillas de cortesía. La Edge Function privada entrega los mensajes guardados en Supabase. Supabase Cron revisa la cola cada tres minutos. [Operación del correo](docs/correo.md) |
| Avisos a la fundadora | `services/notifications/` | El proceso opcional `notify-founder.cjs` lee la cola de formularios y entrega los avisos al proveedor de correo. |
| Compilación, CI y pruebas | `scripts/build-hosting.mjs`, `scripts/hosting/`, `scripts/ci/`, `tests/` | El compilador carga el contenido publicado o la semilla local, incorpora las fotos y prepara ambos destinos. Las pruebas de Node y las comprobaciones de CI se ejecutan desde la raíz. |

Al añadir un recurso estático, declara su fuente y su ruta de salida en `scripts/build-hosting.mjs`. Los nombres de las fotos en `/assets/` y `/media/` pueden aparecer en fichas del CMS o en enlaces ya compartidos. Las variantes WebP forman parte de los `srcset` de las páginas. Los originales de 6300 × 6300 de `founder.jpg` y `retreat.jpg` se conservan en el commit `130bc65`, dentro de `assets/`.

Usa `/`, `/offers/`, `/book/`, `/journal/` y `/catalog/` en los enlaces públicos. La cabecera común incluye enlaces reales y el selector EN/IT. Las páginas de sección usan `?lang=it` o `?lang=en`. Cada traducción de un artículo tiene su propia ruta. Conserva los marcadores de oferta como `/offers/?lang=it#earth-to-heart`. Los documentos históricos `*.dc.html` y los enlaces de portada con `?section=journal` conducen a su sección actual y conservan los demás parámetros y el fragmento.

Mantén en paralelo los textos en inglés e italiano, incluidos los errores, las confirmaciones y los nombres accesibles. Comprueba que `document.documentElement.lang` coincide con el idioma visible tras cambiarlo y al recargar la página.

La web y el CMS usan `shared/styles/book.css` para la portada centrada del libro. Con `--sync-media`, las portadas editoriales locales obtienen variantes WebP en `/book/covers/`. Instala Pillow con soporte WebP en el Python de la compilación, o selecciona ese intérprete con `BOOK_COVER_PYTHON`. La compilación de la semilla funciona sin Pillow.

## Edición y publicación del contenido

En el menú **Help / Aiuto**, `#help` abre la guía del panel y `#help-agents` abre la guía de operación para agentes IA. Las fuentes descargables en Markdown viven en [docs/help/it](docs/help/it) y [docs/help/en](docs/help/en). Actualiza ambas traducciones cuando cambie un procedimiento del panel.

**Website settings / Impostazioni del sito** (`#site-settings`) edita los textos compartidos, los logotipos, el contacto y el enlace oficial del libro. Los campos y sus valores iniciales se definen en `supabase/functions/_shared/site-settings*.mjs`. La compilación aplica la edición publicada `site_settings/global` a los documentos HTML y a `/site-settings.js`. Los ajustes se prueban con `tests/site-settings.browser.cjs` y `supabase/tests/site_settings.sql`.

- La migración `20261203000005_cms.sql` crea `alchimie_private.cms_items`. Cada elemento tiene un identificador permanente, un borrador, una versión publicada y una revisión para detectar escrituras concurrentes. `20261203000006_cms_initial_content.sql` importa la portada, la introducción de Offers, el libro, dos ofertas y un artículo bilingüe. La semilla es inmutable. La fundadora edita las versiones posteriores en **Content / Contenuti**.
- Las RPC de edición y publicación exigen la cuenta autorizada y la revisión vigente. Guardar el borrador conserva la edición publicada. Se puede publicar o retirar una página completa, una oferta, un artículo o un bloque. Inicio, Offers, Libro y el índice del Journal pueden retirarse por separado. Inicio y Journal comparten registro y tienen acciones de publicación independientes. Las rutas de cada artículo quedan reservadas desde su primera publicación. [Guía de edición](docs/administracion.md#contenido-editorial)
- En producción, `--sync-cms` lee una única instantánea de `public_cms_content()` con la clave publicable. Firebase sirve el HTML generado. En la vista previa sin conexión y en CI se usa la semilla. Cada 30 minutos, `sync-web-media.yml` compara la revisión del contenido publicado y el inventario de fotos con `/media-release.json`. Un cambio en cualquiera de ellos solicita una publicación. Un borrador por sí solo conserva la revisión del contenido público.
- Las páginas nuevas de tipo `page` guardan una lista de bloques con identificadores comunes a EN e IT. El panel (`apps/admin/cms/pages.js`) y el compilador (`apps/web/pages/render.mjs`) comparten `supabase/functions/_shared/page-blocks.mjs` y `shared/styles/page-blocks.css`. La primera publicación reserva `/p/en/<slug>/` y `/p/it/<slug>/`. Archivar retira ambas traducciones y restaurar recupera el borrador. [Tareas y criterios del CMS](docs/tareas-cms-ligero.md)
- El panel y la navegación resuelven la jerarquía de registros con `cms-tree.mjs`. Los documentos anteriores sitúan las ofertas bajo Offers y los artículos bajo Journal. `treeParent` usa identificadores permanentes y `order` ordena los hermanos. Dentro de cada documento, `parentId` vincula un bloque con otro del mismo diseño y la posición en la lista ordena a sus hermanos. La publicación individual preserva los borradores del resto de la página. Las rutas públicas retiradas se omiten de la compilación, el menú y la caché sin conexión.
- Las composiciones de portada, libro, Offers y Journal usan `supabase/functions/_shared/template-sections.mjs`. Un documento anterior sin composición conserva el orden original. `blocks` guarda la página y `journalBlocks` el índice del Journal dentro de la portada.
- El historial empieza con la edición disponible en la migración `20261207000004`. Cada publicación o retirada posterior queda registrada. `media-release.json` identifica las revisiones servidas. El servidor agrupa solicitudes de publicación y Hosting confirma la entrega tras verificar sus archivos. La credencial de Actions y los pasos de activación están en [la guía de publicación](docs/github-actions.md#publicación-desde-el-cms).

## Recorrido de las peticiones y del catálogo

**Formularios.** Centraliza los envíos en `apps/web/forms/alchimie-submissions.js`. El cliente invoca `public.submit_enquiry` y esta función valida y guarda la petición en `alchimie_private.form_submissions`. Cada acción nueva tiene su propio identificador, aunque se repita el correo. Un reintento de la misma acción conserva ese identificador para registrar una sola fila.

- **Módulos de petición.** En **Editorial CMS → Request forms** (`#request-modules`) se editan los campos EN/IT y se elige una plantilla de cortesía por idioma. El bloque CMS `request-form` guarda solo `moduleKey`. La web lee `public_request_module` y envía los valores con `submit_module_request`, incluida la revisión del formulario que vio el visitante. Las respuestas y las etiquetas originales quedan en la bandeja. Retirar el módulo cierra sus formularios en todas las páginas.

- Para una petición de plaza o lista de espera, pasa el identificador estable de la oferta y, si el visitante la seleccionó, la edición (`editionId`). La RPC verifica en el momento del alta que la oferta, el modo y la edición estén disponibles. Conserva las peticiones anteriores y reconoce sus reintentos aunque se retire la oferta.
- Exige consentimiento expreso para contactar sobre el viaje. Envía las preferencias que ve el visitante, incluidos sus valores iniciales, y únicamente los campos del modo seleccionado. La suscripción al boletín requiere una acción propia.
- Muestra la confirmación después de la aceptación del envío. Ante un error de red, de configuración o de servidor, conserva el borrador y permite reintentar o escribir por correo. Evita un segundo envío mientras el primero sigue en curso.
- La bandeja usa `admin_search_submissions` para paginar las peticiones con los filtros y el orden elegidos. La lectura se guarda por cuenta. Las correcciones conservan los datos originales para reconocer reintentos. Cada petición nueva se incorpora a `alchimie_private.form_notifications`; cuando están habilitados los avisos, `.github/workflows/form-notifications.yml` ejecuta `services/notifications/notify-founder.cjs`. Para validar una reserva, comprueba también la confirmación de plaza o cita. [Avisos por correo opcionales](docs/notificaciones.md)

**Acceso al panel.** Supabase Auth identifica a la persona. Las RPC administrativas comprueban en el servidor que el UUID de esa cuenta figure en `alchimie_private.platform_admins`. El panel conserva los tokens en el almacenamiento de sesión de la pestaña y los elimina al cerrar sesión. Tras una recarga, comprueba los permisos administrativos antes de mostrar la sección solicitada. Para invitar usuarios, conceder o revocar acceso y gestionar las fichas, sigue la [guía de administración](docs/administracion.md).

**Respuestas y campañas.** Una respuesta manual conserva la dirección que confirma la administradora. Las respuestas de cortesía usan la plantilla activa para el tipo y el idioma del nuevo formulario. Las campañas se dirigen a suscripciones vigentes, con deduplicación, filtro de idioma y selección manual opcional. Las altas manuales registran el consentimiento de boletín. Un cambio de correo conserva las listas futuras y requiere una nueva confirmación de audiencia para enviar a esa dirección. El proceso comprueba las bajas del proveedor. El job `alchimie-outbound-mail` recupera pendientes cada tres minutos. `scripts/ci/deploy-mail.sh` verifica la autenticación y el cron en producción.

**Panel y edición visual.** El CMS y la edición de las solicitudes usan `apps/admin/rich-editor.js`. En el correo, `apps/admin/mail/email-editor.js` permite edición visual y de HTML en campañas, respuestas, plantillas y firmas. El panel y la Edge Function usan `supabase/functions/_shared/email-html.mjs` para generar las vistas HTML y de texto a partir del mismo contenido. Conserva los mensajes anteriores, incluidos los que puedan estar reintentándose. Actualiza el compilador y las comprobaciones de Hosting al añadir módulos. [Guía del panel](docs/administracion.md)

**Firmas y fotos de correo.** Al guardar un mensaje o plantilla, la firma seleccionada queda en su cuerpo. El marcador de edición permite cambiar la firma al volver a abrir el borrador y se omite en la entrega. Los selectores de imágenes usan `admin_list_media_assets` con `type_filter=image` y `archive_filter=active` para recuperar las sugerencias EN/IT de la biblioteca. El panel y el emisor comparten `supabase/functions/_shared/mail-images.mjs`: las fotos del bucket editorial se envían con su dirección de Firebase en `https://alchimiejourney.com/media/`. Si una foto aún espera publicación, la cola reintenta automáticamente. Los enlaces a fotos externas elegidas expresamente conservan su dominio.

**Vista previa de formularios.** El panel carga el componente público de `apps/web/forms/request-modules.js` con `data-preview-only`. El editor de módulos le pasa el borrador actual y la vista de página obtiene el borrador guardado por `admin_list_request_modules`. La validación y el marcado son comunes. La simulación se resuelve en memoria y conserva el aislamiento de cada instancia.

**Cortesía por formulario.** `#courtesy` administra las plantillas de bienvenida al boletín (`Newsletter`), solicitud de plaza (`Enquiry`), lista de espera (`Waiting list`) y consulta (`Consultation`). El alta pública en el boletín usa el idioma del formulario. Comprueba en las pruebas que dos solicitudes simultáneas de la misma dirección generan una sola bienvenida, y que modificar la plantilla conserva el contenido del envío ya encolado. [Configuración inicial y gestión de plantillas](docs/administracion.md#respuestas-automáticas-por-formulario)

**Publicación de fichas.** Las operaciones de alta, consulta, edición y eliminación pasan por las RPC `admin_*` y la tabla `alchimie_private.catalogue_items`. La revisión de cada ficha evita sobrescribir una edición concurrente. Para publicar hacen falta ubicación, descripción y nota de la fundadora en ambos idiomas, un enlace HTTPS al alojamiento y su acuerdo confirmado. Las fichas ficticias de tipo `example` aparecen en su propia sección del catálogo, con foto, ubicación y descripción EN/IT. El tipo se elige al crear la ficha. Las notas de la fundadora y los campos de colaboración corresponden a las fichas reales de tipo `place`. La web consume `list_published_catalogue` en cada consulta, de modo que publicar una ficha o devolverla a borrador surte efecto sin desplegar la web.

**Biblioteca multimedia.** En `#media` se gestionan los archivos de `web-media`, los recursos del sitio y los archivos referenciados por los contenidos editoriales. La subida usa la sesión de la administradora. `apps/admin/media-formats.mjs` define formatos y tamaños para la subida y la compilación. `admin_save_media_asset` comprueba la revisión al editar, archivar o restaurar. Archivar conserva el archivo y sus enlaces. Los módulos de solicitud pueden guardar hasta 12 adjuntos ordenados en `media`, con su tipo, URL y etiqueta en ambos idiomas. El workflow `sync-web-media.yml` compara su inventario con la revisión de Firebase y solicita un despliegue si cambia. El paso previo de Hosting ejecuta `scripts/hosting/media.mjs` durante la compilación pública y distribuye los archivos en `/media/`. Para reproducirlo, proporciona la configuración pública de un proyecto con el bucket migrado y ejecuta `node scripts/build-hosting.mjs --public --require-config --sync-cms --sync-media`.

## Compilación y despliegue

- Desde la raíz, `node scripts/build-hosting.mjs` genera las dos salidas. En `firebase.json`, el destino `public` sirve `dist/hosting/` para `alchimiejourney.com` y `admin` sirve `dist/admin/` para `back.alchimiejourney.com`. `.firebaserc` asocia ambos destinos con sus sitios en el proyecto Firebase. Firebase Hosting usa el plan Spark y Supabase el plan Free.
- Con `maintenance: true` en `site-visibility.json`, Hosting sirve un aviso bilingüe para la portada y los enlaces directos. El panel sigue disponible y las publicaciones se guardan en el CMS. Para reabrir, cambia `maintenance` a `false` y despliega ambos destinos con el workflow de producción.
- Para conectar una compilación, proporciona `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` (o `SUPABASE_ANON_KEY`). El proceso genera un `alchimie-config.js` público por sitio. `BOOK_AMAZON_URL` activa la compra en la web pública cuando existe el enlace oficial. Mantén fuera de Git las credenciales, los archivos de entorno con secretos, las exportaciones y los datos personales. Guarda `SUPABASE_DB_URL` y cualquier clave `service_role` únicamente en entornos de confianza.
- `.github/workflows/deploy.yml` valida las PR a `main`. En producción, tras la validación, `supabase/deploy.sh` aplica las migraciones y `.github/workflows/firebase-hosting.yml` despliega ambos sitios y verifica sus archivos publicados. Para un despliegue manual de Hosting, comprueba el proyecto de destino y usa `firebase deploy --only hosting --project <project-id>` con las variables de compilación. [Configuración de GitHub Actions y reintentos](docs/github-actions.md)

## Verificación local

Desde la raíz, ejecuta las pruebas del cliente y compila la vista previa editorial con la semilla local. La opción `--editorial-preview` permite probar la navegación mientras el sitio está en mantenimiento.

```sh
node --test tests/*.test.cjs
node scripts/build-hosting.mjs --editorial-preview
node --test tests/navigation.integration.cjs tests/hosting-layout.integration.cjs
```

Sirve las carpetas en dos terminales. Para probar formularios, autenticación y CRUD, configura la compilación con un proyecto Supabase de pruebas que tenga las migraciones aplicadas.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/hosting
```

```sh
python3 -m http.server 8081 --bind 127.0.0.1 --directory dist/admin
```

Al terminar la vista previa, ejecuta `node scripts/build-hosting.mjs` para regenerar ambos destinos con la visibilidad configurada.

- **Web pública** (`http://127.0.0.1:8080/`). Abre las cinco secciones por su URL y navega desde ambas traducciones de un artículo. Cambia de idioma con una oferta seleccionada y comprueba el ancla al recargar un enlace antiguo. Sigue los enlaces de ambas tarjetas, comprueba el regreso desde el logotipo y prueba el formulario en inglés e italiano. Usa datos ficticios y un receptor local para comprobar tanto la aceptación como el fallo. Con el teclado, verifica que el foco se ve, queda dentro del diálogo y vuelve al botón que lo abrió al pulsar Escape. Comprueba en móvil las fotos responsivas, la cabecera fija y el hero con movimiento reducido.
- **Panel y catálogo** (`http://127.0.0.1:8081/`). Comprueba el acceso como visitante, usuario autenticado sin permisos y administrador. Con la cuenta autorizada, abre una petición, crea un borrador, publícalo, edítalo y retíralo. Recarga la portada y `/catalog/` después de retirar la última ficha.
- **CMS.** En el panel local guarda un borrador EN/IT y publica una oferta con una edición. Compila el proyecto de pruebas con `--sync-cms --sync-media` y abre ambas traducciones. Edita el borrador, comprueba que la web sigue mostrando la edición publicada y, tras retirar, verifica que una petición nueva ya no es aceptada.
- **Base de datos y avisos.** Con `TEST_DB_URL` apuntando a una base de pruebas aislada, migrada y sin datos, ejecuta los siguientes comandos. El test de notificaciones crea envíos ficticios y usa un receptor simulado. En CI, `supabase/tests/fixtures/auth.sql` simula Supabase Auth para PostgreSQL 17.

```sh
psql "$TEST_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/tests/form_submissions.sql -f supabase/tests/admin_catalogue.sql -f supabase/tests/cms.sql -f supabase/tests/web_media.sql -f supabase/tests/mail.sql
NOTIFICATION_TEST_DATABASE="$TEST_DB_URL" node --test tests/notifications.integration.cjs
MAIL_TEST_DATABASE="$TEST_DB_URL" node --test tests/mail-worker.integration.cjs
```
