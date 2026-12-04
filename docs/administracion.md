# Administración de Alchimie

Abre [el panel privado](https://back.alchimiejourney.com/) y entra con tu cuenta de administración. Para el primer acceso, abre el correo de invitación y elige una contraseña. Si el enlace ya se usó o caducó, selecciona **Set or reset your password / Imposta o reimposta la password** en el panel para solicitar otro. Puedes cambiar entre inglés e italiano. Al recargar el panel tendrás que volver a iniciar sesión. Tras un acceso correcto, el gestor de contraseñas de tu navegador puede ofrecerte **Guardar** o **Actualizar**. Si aceptas, podrás autocompletar el correo y la contraseña en el próximo acceso desde ese navegador.

## Contenido editorial

En **Content / Contenuti** encontrarás la portada, la introducción de Offers, el libro, las ofertas Earth to Heart y The Alchimie Immersion, y el artículo inicial del Journal con sus dos traducciones. Para cambiar el título o la introducción que preceden a las fichas, edita **Offers page / Pagina delle proposte** en EN e IT. Cada ficha tiene su propia foto, descripción y opciones de inscripción. Para añadir un retiro o viaje, selecciona **New offer / Nuova offerta**.

1. Elige un identificador permanente, por ejemplo `spring-retreat`. Forma parte del enlace `/offers/#spring-retreat` y de las peticiones que llegan a la bandeja. Puedes cambiar el título después.
2. En EN e IT, completa el título, subtítulo, introducción y descripción. Revisa también la tarjeta de portada, el orden, la foto y los detalles como duración o precio. Con **Save draft / Salva bozza** puedes interrumpir la edición en cualquier momento. La edición ya publicada sigue disponible.
3. Activa **Accept place requests / Accetta richieste di posti**, **Waiting list / Lista d’attesa** o ambas según disponibilidad. Si hay convocatorias, añade una fila por edición con un identificador único, una etiqueta y las fechas conocidas. El visitante puede indicar la edición en su petición.
4. Revisa las dos traducciones y pulsa **Publish / Pubblica**. Supabase guarda la edición publicada. La portada y `/offers/` muestran el nuevo contenido tras el próximo despliegue correcto de Firebase. Comprueba el enlace de la tarjeta y los formularios en ambos idiomas.

Para publicar en el Journal, usa **New article / Nuovo articolo**. En cada idioma completa título, resumen para buscadores, introducción, al menos una sección con encabezado y párrafo, y un cierre con una acción disponible. Puedes enlazar otra página con `[The book](/book/?lang=en)` o `[Il libro](/book/?lang=it)`. Antes de publicar revisa las rutas `/journal/en/<slug>/` y `/journal/it/<slug>/`. Desde la primera publicación quedan reservadas para ese artículo, incluso si se retira y vuelve a publicarse.

**Withdraw / Ritira** retira una oferta o un artículo y conserva su borrador. En cuanto se desactiva un modo o se retira una oferta, Supabase deja de aceptar peticiones nuevas para esa opción. Las peticiones anteriores conservan la oferta y la edición seleccionada, y un reintento idéntico mantiene su referencia. Si otro administrador guardó cambios en el mismo elemento, copia los tuyos, actualiza la lista y vuelve a abrirlo.

GitHub compara cada 30 minutos el contenido publicado y las fotos con la versión de Firebase. También puedes iniciar manualmente la comprobación en `main` y consultar el despliegue resultante. [Sincronización editorial](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/sync-web-media.yml) · [Estado del despliegue](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml)

## Peticiones y catálogo

En **Form submissions / Richieste dai moduli**, atiende las solicitudes por orden de llegada (FIFO). La primera página empieza con las más antiguas. Abre una petición para ver su contenido, oferta, edición seleccionada, idioma y consentimiento. La bandeja se alimenta directamente de los envíos guardados en Supabase.

Para contestar, abre la solicitud y elige **Reply and history / Rispondi e vedi la cronologia → Write a reply / Scrivi una risposta**. El destinatario es el del formulario. Escribe el asunto y el mensaje, guarda el borrador si quieres retomarlo después, o revisa la vista previa y confirma el envío. El historial de esa solicitud recoge cada respuesta y su estado. Si la persona contesta al correo, su respuesta llega al buzón de `info@alchimiejourney.com` en Outlook.

En **Catalogue / Catalogo**, crea una ficha como borrador y complétala con la ubicación, la descripción y la nota de la fundadora en inglés e italiano. Para publicarla, indica el enlace HTTPS de la propiedad y confirma su acuerdo. Puedes editarla después, volverla a borrador o eliminarla con confirmación. Si otra persona ha editado la ficha, vuelve a cargar la versión actual antes de aplicar tus cambios.

Las fichas publicadas aparecen en [el catálogo de la web](https://alchimiejourney.com/catalog/) sin un despliegue. La cabecera de las páginas públicas muestra el enlace al catálogo cuando hay al menos una ficha publicada.

### Subir una foto

En la ficha, selecciona **Upload a public photo / Carica una foto pubblica**. Elige un JPG, PNG o WebP de hasta 5 MiB. El panel lo sube a Supabase Storage y rellena la URL que tendrá en la web. Puedes guardar el borrador inmediatamente. Para publicarlo con esa foto, espera a que el panel compruebe que la imagen ya abre en Firebase.

El contenedor `web-media` está dedicado a fotos destinadas al público. Subir una foto la hace accesible por enlace, incluso si su ficha sigue como borrador. También puedes añadir fotos desde **Supabase → Storage → Files → web-media**. Cada ruta corresponde a `https://alchimiejourney.com/media/<ruta>`. Eliminar un archivo desde Supabase lo retirará de la web en la siguiente sincronización; cambia antes las fichas que lo utilicen.

GitHub comprueba si hay cambios dos veces por hora. Para adelantar la comprobación, abre el [workflow de sincronización de contenido y fotos](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/sync-web-media.yml) y pulsa **Run workflow** en `main`. Si hay cambios, sigue la publicación en [Validate and deploy Alchimie](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml).

## Campañas y listas de distribución

1. En **Email campaigns / Campagne email**, selecciona **Create a list / Crea una lista**, dale un nombre y elige el idioma de los destinatarios. Puedes incluir todas las suscripciones vigentes que cumplan ese filtro o indicar direcciones concretas que ya estén suscritas al boletín. Una petición de plaza o una consulta por sí sola no concede esa suscripción.
2. Selecciona **New campaign / Nuova campagna**, elige una lista y redacta el asunto y el cuerpo en el idioma de ese público. Guarda el borrador o abre la vista previa. El contador refleja las suscripciones vigentes en la web. Resend también respeta las bajas registradas por el proveedor. Cada campaña lleva un enlace de baja.
3. Revisa el contenido y la audiencia y pulsa **Confirm and send campaign / Conferma e invia la campagna**. Si la lista ha cambiado desde la vista previa, vuelve a revisarla. Usa **Refresh / Aggiorna** para consultar el historial. Quien se incorpore a la lista después de confirmar podrá recibir campañas posteriores.

Al confirmar, el panel guarda el mensaje en la cola y Supabase inicia el envío en segundo plano. Puedes cerrar la página. Supabase comprueba cada tres minutos si quedan mensajes pendientes de procesar o reintentar. **Accepted by Resend** indica que el proveedor ha aceptado el envío. Para comprobar entregas o rebotes, consulta el registro del mensaje en Resend. Si el panel indica que el resultado necesita revisión, comprueba el envío original antes de redactar otro. [Configuración y operación del correo](correo.md)

## Conservación de formularios

Cada consulta, petición de plaza, inscripción en la lista de espera y suscripción al boletín tiene un plazo de seis meses naturales desde su propio envío. Una petición posterior del mismo correo tiene una fecha de caducidad independiente. Atiende las bajas y las solicitudes de supresión que lleguen a `info@alchimiejourney.com`.

La revisión y la eliminación son manuales. En el SQL Editor del proyecto, una persona autorizada puede localizar los envíos vencidos sin exponer direcciones de correo ni mensajes:

```sql
select request_id, source, created_at
from alchimie_private.form_submissions
where (created_at at time zone 'UTC') + interval '6 months' <= (now() at time zone 'UTC')
order by created_at, request_id;
```

Al vencer el plazo, elimina la fila correspondiente en la tabla privada y revisa sus copias en el buzón y en Resend. Las claves externas eliminan los avisos, las respuestas individuales y las referencias a ese envío en listas manuales y audiencias confirmadas. Para una baja recibida por correo, marca el contacto como dado de baja en Resend y retira sus suscripciones Newsletter en Supabase antes del siguiente envío. Para una solicitud de supresión, revisa también los contactos y el historial en el proveedor. Retirar a alguien de un segmento conserva su contacto global y sus preferencias de baja.

## Acceso de administración

El panel usa Supabase Auth. Cada operación privada comprueba en el servidor si el UUID de la sesión pertenece a `alchimie_private.platform_admins`. Las claves publicables sirven para conectar los dos sitios y pueden distribuirse en el navegador.

Para dar acceso a una persona autorizada, invítala desde **Authentication → Users** en el proyecto de Alchimie. Comprueba el UUID de esa cuenta. En el SQL Editor del mismo proyecto ejecuta lo siguiente sustituyendo el marcador por ese UUID.

```sql
insert into alchimie_private.platform_admins (user_id)
values ('<uuid-de-la-cuenta>'::uuid)
on conflict (user_id) do nothing;
```

Para revocar el acceso ejecuta `delete from alchimie_private.platform_admins where user_id = '<uuid-de-la-cuenta>'::uuid;`. Surte efecto en la siguiente petición privada. La URL de destino de la invitación o recuperación debe ser la raíz del panel. Para invitar a personas ajenas al equipo de Supabase mediante correo, el proyecto necesita un proveedor de correo autorizado. [Configuración SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp)

## Desarrollo y publicación

La migración `20261203000006_cms_initial_content.sql` importa una sola vez la edición bilingüe del sitio. La compilación local ordinaria lee esa misma semilla para la vista previa. Para reproducir la edición publicada de un proyecto de pruebas, configura `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` y ejecuta el siguiente comando.

```sh
node scripts/build-hosting.mjs --public --require-config --sync-cms --sync-media
```

Ejecuta `node scripts/build-hosting.mjs` para generar la web y el panel. Para abrir solo el panel local, usa `python3 -m http.server 8081 --bind 127.0.0.1 --directory dist/admin`. Para probar el acceso y los datos proporciona al proceso de compilación la URL y la clave publicable de un proyecto de pruebas con las migraciones aplicadas.

GitHub Actions aplica primero las migraciones y después despliega ambos sitios de Firebase. El destino `public` usa `dist/hosting` y el destino `admin` usa `dist/admin`. El DNS de GoDaddy tiene un CNAME de `back` a `alchimie-platform-back.web.app`.
