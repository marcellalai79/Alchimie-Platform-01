# Administración de Alchimie

Abre [el panel privado](https://back.alchimiejourney.com/) y entra con tu cuenta de administración. Para el primer acceso, abre el correo de invitación y elige una contraseña. Si el enlace ya se usó o caducó, selecciona **Set or reset your password / Imposta o reimposta la password** en el panel para solicitar otro. Puedes cambiar entre inglés e italiano. Al recargar la misma pestaña, el panel recupera tu sesión, verifica tus permisos y abre la sección en la que estabas. Para salir, pulsa **Sign out / Esci** en la cabecera. La siguiente recarga te pedirá iniciar sesión. Tras un acceso correcto, el gestor de contraseñas de tu navegador puede ofrecerte **Guardar** o **Actualizar**. Si aceptas, podrás autocompletar el correo y la contraseña en el próximo acceso desde ese navegador.

## Contenido editorial

El menú lateral incluye **Editorial CMS / CMS editoriale** para el contenido de la web, los formularios de petición y el catálogo, **Marketing** para campañas, listas y suscriptores, y **Visitor enquiries / Richieste e risposte** para la bandeja de entrada, las respuestas de cortesía y las firmas.

En [Testi legali e cookie / Legal texts and cookies](https://back.alchimiejourney.com/#legal-content) se editan los tres avisos, las cuatro etiquetas del pie y los textos de la ventana de consentimiento. La vista previa permite probar los botones sin registrar una preferencia del visitante. **Salva bozza / Save draft** guarda el documento EN/IT. **Pubblica entrambe le lingue / Publish both languages** solicita una actualización del sitio.

En **CMS editoriale → Moduli di richiesta**, abre **Anteprima** desde el listado o mientras editas. La vista usa el borrador actual y permite simular la validación y la confirmación en EN e IT, tanto en móvil como en escritorio. La vista previa de la página muestra el mismo formulario dentro de la columna elegida. Las respuestas de prueba sólo viven en la vista previa.

En **Help / Aiuto**, abre **Panel guide / Guida al pannello** para seguir los pasos de una tarea, o **AI agent guide / Guida per agenti IA** para consultar las operaciones técnicas. El selector **EN / IT** de la cabecera cambia el idioma del panel y de la guía descargable. Dentro de un editor, **English / Italiano** elige la traducción del contenido. [Guía del panel en italiano](help/it/people.md) · [Panel guide in English](help/en/people.md) · [Guía para agentes en italiano](help/it/agents.md) · [AI agent guide in English](help/en/agents.md)

En **Content / Contenuti** encontrarás la portada, la introducción de Offers, el libro, las ofertas Earth to Heart y The Alchimie Immersion, y el artículo inicial del Journal con sus dos traducciones. Para cambiar el título o la introducción que preceden a las fichas, edita **Offers page / Pagina delle proposte** en EN e IT. Cada ficha tiene su propia foto, descripción y opciones de inscripción. Para añadir un retiro o viaje, selecciona **New offer / Nuova offerta**.

El árbol refleja la posición guardada de cada elemento. Despliega **Pagina delle proposte** o **Journal** para ver sus bloques y las ofertas o artículos que dependen de esa página. Si una oferta se ha movido a la portada, búscala bajo **Pagina iniziale**. **Modifica** abre el registro o el bloque de su misma fila. En **Posizione nel sito** puedes cambiar el **Elemento padre** de una página editorial, oferta o artículo y elegir su orden entre los hermanos. Se muestra primero el número más bajo. Mover un registro conserva sus direcciones en ambos idiomas. Las páginas editoriales tienen también la opción de aparecer en el menú público.

Dentro de una página, **Blocco padre** cambia el padre de un bloque y **Sposta su / Sposta giù** cambia su posición entre hermanos. **Aggiungi blocco figlio** inserta contenido en el nivel seleccionado. Al mover un bloque se mueven también sus descendientes y sus dos traducciones.

Para poner dos bloques en una fila, dales el mismo padre, colócalos consecutivamente y asigna **Larghezza (colonne su 12)** de **6** a cada uno. Tres bloques de **4** también caben en una fila. **Inizia una nuova riga** fuerza un salto antes de ese bloque. La vista previa muestra cómo se apilan en pantallas estrechas. La posición se guarda para los dos idiomas y se publica con el bloque o con la página completa.

Usa **Pubblica blocco** para publicar ambas traducciones, la posición y los campos compartidos del bloque seleccionado, incluida la foto si pertenece a esa sección. La página y el bloque padre deben estar publicados. Compara el borrador con la última publicación en **Versioni** para detectar otras ediciones pendientes en el mismo bloque. **Ritira blocco** retira el bloque y sus descendientes visibles. Los textos se conservan en el borrador y los hermanos conservan su edición pública. Para publicar toda la composición del borrador, incluidos los bloques retirados individualmente, usa **Pubblica pagina completa**.

**Ritira pagina completa** retira las dos traducciones de la página. También funciona en **Pagina iniziale**, **Pagina delle proposte**, **Journal** y **Pagina del libro**. Retirar la portada conserva el índice del Journal publicado y viceversa. Tras la sincronización de Firebase, el menú omite la rama retirada y la dirección de la página deja de servirse. Los artículos y páginas hijas con publicación propia conservan sus direcciones directas. Las ofertas se consultan dentro de la página de propuestas.

### Crear una oferta

1. En **Contenuti → Nuova offerta**, elige un identificador permanente, por ejemplo `spring-retreat`. Forma parte del enlace `/offers/?lang=it#spring-retreat` y de las peticiones que llegan a la bandeja. Puedes cambiar el título después.
2. En EN e IT, completa el título, subtítulo, introducción y descripción. Revisa también la tarjeta de portada, el orden, la foto y los detalles como duración o precio. Con **Save draft / Salva bozza** puedes guardar una oferta con su identificador y reabrirla desde el árbol. La edición ya publicada sigue disponible.
3. Activa **Accept place requests / Accetta richieste di posti**, **Waiting list / Lista d’attesa** o ambas según disponibilidad. Si hay convocatorias, añade una fila por edición con un identificador único, una etiqueta y las fechas conocidas. El visitante puede indicar la edición en su petición.
4. Revisa las dos traducciones y pulsa **Publish / Pubblica**. Supabase guarda la edición publicada. La portada y `/offers/` muestran el nuevo contenido tras el próximo despliegue correcto de Firebase. Comprueba el enlace de la tarjeta y los formularios en ambos idiomas.

Para publicar en el Journal, usa **New article / Nuovo articolo**. En cada idioma completa título, resumen para buscadores, introducción, al menos una sección con encabezado y párrafo, y un cierre con una acción disponible. Puedes enlazar otra página con `[The book](/book/?lang=en)` o `[Il libro](/book/?lang=it)`. Antes de publicar revisa las rutas `/journal/en/<slug>/` y `/journal/it/<slug>/`. Desde la primera publicación quedan reservadas para ese artículo, incluso si se retira y vuelve a publicarse.

**Withdraw / Ritira** retira una oferta o un artículo y conserva su borrador. En cuanto se desactiva un modo o se retira una oferta, Supabase deja de aceptar peticiones nuevas para esa opción. Las peticiones anteriores conservan la oferta y la edición seleccionada, y un reintento idéntico mantiene su referencia. Si otro administrador guardó cambios en el mismo elemento, copia los tuyos, actualiza la lista y vuelve a abrirlo.

Después de **Publish / Pubblica** o **Withdraw / Ritira**, abre **Content / Contenuti** para consultar el estado y la última verificación de Firebase. **Versions / Versioni** permite comparar lo que se ve en la web con el borrador o con otra edición. El historial empieza con el contenido publicado al activar esta función. Si el panel muestra **Waiting for the scheduled sync / In attesa della sincronizzazione programmata**, la comprobación de respaldo está programada para los minutos 11 y 41 de cada hora. GitHub puede retrasarla. [Estado del despliegue](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml)

### Versiones y cambios

Abre **Content → Versions / Contenuti → Versioni**. La lista muestra el título y el estado de cada elemento. Primero aparecen las páginas con una publicación o retirada pendiente y después los borradores con cambios. Selecciona un título para consultar su historial. Cada edición tiene su propio número y fecha. **Start of history / Inizio dello storico** indica cuándo se incorporó al historial la edición existente. Las publicaciones anteriores a ese momento no se pueden reconstruir.

Elige dos ediciones en **Before / Prima** y **After / Dopo**, o compara el borrador guardado con la última publicación. Cambia el idioma para leer los textos y destinos de los botones en EN o IT. Los cambios de imagen y posición compartidos aparecen en ambos idiomas. El historial conserva cada publicación y retirada con cambios.

Para revisar un borrador, pulsa **Preview / Anteprima** en su fila y comprueba el contenido guardado en ambos idiomas. Si la página está en la papelera, **Restore draft / Ripristina bozza** la recupera como borrador. Puedes revisarla y publicarla cuando esté lista. **Delete permanently / Elimina definitivamente** elimina la página y su historial después de confirmar la operación para la página indicada. La eliminación es irreversible. Las direcciones publicadas siguen reservadas y conservan sus redirecciones.

Para abandonar los cambios guardados, compara el borrador con la última publicación del CMS. Pulsa **Discard changes / Scarta modifiche** en esa fila y confirma. El borrador recupera los textos publicados en ambos idiomas y los ajustes compartidos. La portada y el índice del Journal se restablecen por separado. La edición pública y su historial conservan la misma versión.

Para retirar un elemento publicado y conservar su borrador activo, pulsa **Withdraw from website / Ritira dal sito** en su fila. Para archivar una página personalizada, usa **Move to trash / Sposta nel cestino**. Si la página está publicada, ambas acciones permiten revisar los enlaces afectados y elegir un destino para la dirección anterior antes de confirmar.

Si la página tiene elementos hijos fuera de la papelera, muévelos primero a otra posición del sitio. Las páginas hijas que ya están en la papelera se pueden recuperar después en el primer nivel del menú.

Si otra persona eliminó la página mientras estaba abierta en tu editor, **Keep my draft / Mantieni la mia bozza** crea una página nueva con tus cambios locales. Asígnale una dirección nueva antes de publicarla. **Use server draft / Usa la bozza sul server** descarta los cambios locales y te devuelve a la lista de contenidos.

Cuando ambas traducciones estén listas, pulsa **Publish now / Pubblica subito** junto al estado del elemento. El CMS publica el borrador guardado completo de esa entrada. La portada y el índice del Journal se publican por separado. Si una publicación o retirada espera la entrega, **Retry delivery / Riprova consegna** solicita de nuevo la actualización de la web. Los cambios posteriores del borrador siguen siendo privados. El estado **Visible on the website / Visibile sul sito** confirma que la edición ya está en la web.

En la cabecera, **Next automatic check / Prossima verifica automatica** muestra los minutos y segundos hasta la siguiente comprobación programada y la hora local prevista. Durante ese minuto aparece **Due now / Prevista ora**. El proceso comprueba si hay contenido ya publicado en el CMS o fotos pendientes de entrega. Una publicación puede empezar antes o terminar después de esa hora. Los borradores guardados siguen siendo privados hasta que los publiques.

La pantalla consulta el índice de ediciones que Firebase sirve en `/media-release.json`. Con la pantalla abierta lo comprueba cada 30 segundos. **Refresh / Aggiorna** consulta también los borradores y publicaciones de otras sesiones. Cuando Firebase sirve la nueva edición, el borrador posterior sigue disponible para compararlo. Si el índice aún no está disponible, el panel lo indica.

### Editor visual de textos

Para una página independiente, abre **New page / Nuova pagina** en **Content / Contenuti** y elige una plantilla. Completa el título y el resumen en EN e IT. Usa **Insert here / Inserisci qui** entre secciones para añadir texto, imagen, imagen con texto, cita o botón. Cada bloque se puede subir, bajar, duplicar o quitar. Puedes deshacer una eliminación durante la edición. Mover un bloque conserva sus dos traducciones.

Revisa el resultado en **Preview / Anteprima** y pulsa **Save draft / Salva bozza** para guardar el borrador o **Publish whole page / Pubblica pagina completa** para publicarlo completo. La página recibe dos direcciones, `/p/en/<slug>/` y `/p/it/<slug>/`. Desde la primera publicación quedan reservadas. Puedes retirar la página o moverla a **Trash / Cestino** y restaurarla después como borrador.

El estado de guardado indica cuándo se ha conservado el borrador. Para cambiar el orden, arrastra un bloque o usa sus botones de subir y bajar. Antes de retirar una página que recibe enlaces, revisa el menú y las referencias que muestra el panel. Puedes dirigir sus antiguas direcciones en inglés e italiano a otra página publicada.

En el libro, la portada, Offers y el Journal puedes mover las secciones existentes e insertar bloques entre ellas. El índice del Journal se edita desde su propia entrada en **Contenuti**. Las acciones principales, como comprar el libro o abrir las propuestas disponibles, tienen su propia sección. Revisa cada idioma y dispositivo antes de publicar.

En los textos largos de la portada, el libro, las ofertas, el Journal y el catálogo, usa el selector de estilo para convertir un párrafo en título, subtítulo o cita. Puedes combinar negrita, cursiva y subrayado, alinear párrafos, crear listas y deshacer o rehacer la última edición. En pantallas estrechas, el botón **···** (**More tools / Altri strumenti**) despliega las herramientas adicionales. Los mismos controles están disponibles al corregir el mensaje de una solicitud.

Para enlazar unas palabras, selecciónalas y pulsa **Link** o **Ctrl+K** (**⌘K** en Mac). Admite una ruta de la web como `/offers/?lang=it#earth-to-heart`, una dirección HTTPS o un enlace de correo. Para editar o quitar un enlace, coloca el cursor sobre él y vuelve a abrir **Link**. Guarda el borrador y revisa la vista previa de la traducción antes de publicar.

### Portada del libro

En **Contenuti → Pagina del libro → Copertina del libro**, sube una imagen, elige **Media** o **Grande** y revisa la descripción accesible en inglés e italiano. La portada aparece centrada bajo el título con su proporción original. Las ediciones anteriores usan **Grande** automáticamente.

La vista previa se actualiza al seleccionar el archivo. Puedes seguir editando durante la subida y comparar el resultado en móvil compacto, iPhone 16 Pro, Android y escritorio antes de guardar. Si falla la subida, reintenta o descarta el archivo seleccionado. **Salva bozza** conserva el trabajo en el panel. Tras **Pubblica pagina completa**, el panel comprueba la edición servida por Firebase y muestra **Visibile sul sito** y el enlace cuando coincide.

## Peticiones y catálogo

El menú lateral da acceso directo a cada sección del panel. En móvil, pulsa **Menu**. Puedes guardar el enlace de una sección y usar Atrás o Adelante del navegador.

En **Form submissions / Richieste dai moduli**, las solicitudes más recientes aparecen primero. Para atenderlas por orden de llegada, selecciona **Oldest first / Meno recenti prima**. Puedes buscar por nombre o correo, filtrar por tipo, idioma o solicitudes nuevas y recorrer las páginas de resultados. La etiqueta **New / Nuova** identifica las solicitudes recibidas desde que se habilitó el seguimiento. Abrir la solicitud la marca como leída para tu cuenta.

En una solicitud puedes corregir los datos de contacto y los detalles aplicables a ese formulario. El panel conserva la fecha de recepción y el consentimiento original. Las correcciones de un formulario Newsletter se aplican a la solicitud. Para gestionar su dirección de marketing, abre **Newsletter subscribers / Iscritti alla newsletter**. La eliminación de una solicitud requiere confirmación y elimina sus respuestas locales y los registros que dependan de ese envío. Si hay una entrega en curso o un envío pendiente de conciliación, resuélvelo antes de borrar.

Para contestar, abre la solicitud y elige **Reply and history / Rispondi e vedi la cronologia → Write a reply / Scrivi una risposta**. Comprueba el destinatario en la vista previa. La dirección confirmada se conserva para ese envío. El historial recoge las respuestas manuales y de cortesía. Si la persona contesta, su correo llega al buzón de `info@alchimiejourney.com` en Outlook.

En **Catalogue / Catalogo**, elige al crear la ficha si es un alojamiento real o un resort de ejemplo. El tipo queda fijado al guardar. Para un alojamiento real, completa la ubicación, la descripción y la nota de la fundadora en inglés e italiano, indica el enlace HTTPS de la propiedad y confirma su acuerdo. Un ejemplo requiere una foto de portada y una ubicación y descripción en los dos idiomas. Guardar una ficha publicada con el estado **Draft / Bozza** la retira del catálogo público al recargarlo. Si otra persona ha editado la ficha, vuelve a cargar la versión actual antes de aplicar tus cambios.

Las fichas publicadas aparecen en [el catálogo de la web](https://alchimiejourney.com/catalog/) sin un despliegue. La cabecera de las páginas públicas muestra el enlace al catálogo cuando hay al menos una ficha publicada.

Para cambiar el título y el párrafo que aparecen encima de los resorts de ejemplo, abre **Catalogo → Introduzione dei resort**. **Salva bozza** conserva el trabajo en el panel. Cuando estén completas las versiones en inglés e italiano, pulsa **Pubblica**. Al recargar el catálogo se verán los nuevos textos.

### Subir una foto

En la ficha, selecciona **Upload a public photo / Carica una foto pubblica**. Elige un JPG, PNG o WebP de hasta 5 MiB. El panel lo sube a Supabase Storage y rellena la URL que tendrá en la web. En una ficha nueva puedes guardar la foto en borrador mientras se sincroniza. Si la ficha ya está publicada y debe seguir visible, conserva el estado **Pubblicato** y espera a que la foto abra en Firebase antes de guardar el cambio.

Las tarjetas de la biblioteca y los selectores de los editores muestran las dimensiones de fotos y vídeos en píxeles, la duración de vídeos y audios y el peso del archivo cuando se conoce. En los archivos antiguos, el panel puede leer las medidas al mostrar la ficha o la miniatura. Un enlace a una página de reproducción externa puede carecer de duración.

El contenedor `web-media` contiene archivos editoriales públicos. En **CMS editoriale → Biblioteca multimediale** puedes subir imágenes de hasta 5 MiB, y vídeo MP4/WebM, audio MP3/M4A/Ogg o PDF de hasta 25 MiB. Desde la ficha del archivo puedes editar sus textos EN/IT, copiar la URL, archivarlo y restaurarlo. Al archivarlo se retira de los selectores y las referencias existentes siguen funcionando. Subir una foto la hace accesible por enlace, incluso si su ficha sigue como borrador. También puedes añadir fotos desde **Supabase → Storage → Files → web-media**. Cada ruta corresponde a `https://alchimiejourney.com/media/<ruta>`. Eliminar un archivo desde Supabase lo retirará de la web en la siguiente sincronización; cambia antes las fichas que lo utilicen.

GitHub comprueba si hay cambios dos veces por hora. Para adelantar la comprobación, abre el [workflow de sincronización de contenido y fotos](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/sync-web-media.yml) y pulsa **Run workflow** en `main`. Si hay cambios, sigue la publicación en [Validate and deploy Alchimie](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml).

## Campañas y listas de distribución

1. En **Newsletter subscribers / Iscritti alla newsletter**, puedes buscar por correo y ver el idioma de cada suscripción. También puedes registrar un alta manual, cambiar el idioma, corregir el correo y dar de baja. Confirma la autorización para recibir el boletín al registrar una dirección nueva o corregida. Los contactos que solo han enviado una consulta o una petición de plaza se atienden desde la bandeja de solicitudes.
2. Para preparar una lista manual, marca las personas en el directorio, elige una lista nueva o una lista manual existente y guarda la selección. También puedes abrir **Create a list / Crea una lista** o editar una lista y marcar allí sus destinatarios. Una lista automática incluye todas las suscripciones vigentes que coincidan con su filtro de idioma, incluidas las futuras.
3. El filtro **Italiano** limita la campaña a quienes se suscribieron en italiano. Elige **Todos los idiomas** para preparar una lista que reúna suscriptores de inglés e italiano. Redacta el mensaje en el idioma de tu público.
4. Selecciona **New campaign / Nuova campagna**, elige la lista y redacta el asunto y el cuerpo. Guarda el borrador o abre la vista previa. El contador refleja las suscripciones vigentes en la web. Resend también respeta las bajas registradas por el proveedor. Cada campaña lleva un enlace de baja.
5. Revisa el contenido y la audiencia y pulsa **Confirm and send campaign / Conferma e invia la campagna**. Si la lista ha cambiado desde la vista previa, vuelve a revisarla. Usa **Refresh / Aggiorna** para consultar el historial. Quien se incorpore a la lista después de confirmar podrá recibir campañas posteriores.

Al confirmar, el panel guarda el mensaje en la cola y Supabase inicia el envío en segundo plano. Puedes cerrar la página. Supabase comprueba cada tres minutos si quedan mensajes pendientes de procesar o reintentar. **Accepted by Resend** indica que el proveedor ha aceptado el envío. Para comprobar entregas o rebotes, consulta el registro del mensaje en Resend. Si el panel indica que el resultado necesita revisión, comprueba el envío original antes de redactar otro. [Configuración y operación del correo](correo.md)

**Campaign history / Cronologia delle campagne** permite buscar campañas, filtrar por estado o lista y ordenar por fecha o asunto. **Distribution lists / Liste di distribuzione** permite buscar listas, filtrar por idioma o selección y ordenar por nombre o número de destinatarios. Los dos listados tienen paginación independiente. Puedes eliminar una lista tras completar o reasignar las campañas abiertas. Los suscriptores y el historial de las campañas concluidas se conservan.

Para ver los ejemplos multimedia, filtra el historial por **Draft / Bozza** y elige **Email tests · Prove email**. Abre el borrador en inglés sobre el paseo al borde del agua o el italiano sobre una pausa en la arena. Ambos usan una fotografía del contenedor editorial de Supabase. La lista de prueba empieza vacía.

## Firmas, contenido multimedia y respuestas de cortesía

- En **Email signatures / Firme email**, crea, edita o elimina firmas. En una respuesta, campaña o plantilla de cortesía, elige la firma en el desplegable del editor. Aparece al pie del mensaje en cuanto la eliges. Puedes sustituirla, quitarla y comprobar su contenido en la vista previa. Un mensaje nuevo incorpora automáticamente la firma cuando hay una sola para su idioma. En un borrador anterior puedes elegirla antes de guardar o enviar. Cada mensaje guarda una copia de su firma.
- En campañas, respuestas, firmas y plantillas de cortesía puedes diseñar el mensaje visualmente o pegar una plantilla en la pestaña **HTML**. El editor visual permite añadir títulos, enlaces, botones, separadores y columnas. Para importar una plantilla, usa tablas para las columnas y estilos en línea para colores y espaciado. Revisa el resultado en **Preview / Anteprima** antes de guardar. Puedes comparar móvil compacto, iPhone 16 Pro, Android y escritorio. Para cambiar el destino de un enlace conservando su formato, coloca el cursor en el enlace, pulsa **Link**, edita la dirección y elige **Update link / Aggiorna link**. **Remove link / Rimuovi link** conserva el texto y las imágenes.
- En **Add media / Aggiungi contenuto multimediale**, elige una imagen de la biblioteca. Puedes buscar por nombre, filtrar por uso en el CMS o ubicación en Supabase y seleccionar una miniatura. Revisa la descripción en el idioma del mensaje antes de insertarla. Para usar una foto nueva, elige la opción de subir archivo y selecciona un JPG, PNG o WebP de hasta 5 MiB. La foto queda en el bucket editorial público de Supabase y se puede reutilizar en otros correos. También puedes insertar una imagen por su dirección HTTPS. Los vídeos y audios se abren mediante enlaces con un texto descriptivo. El envío incluye una versión de texto y, en campañas, el enlace de baja después de la firma.
- Las fotos del bucket se entregan desde `alchimiejourney.com/media/`, también cuando se usa una plantilla anterior con la dirección de Supabase. Si acabas de subir una foto, el mensaje espera en la cola hasta que la publicación de Firebase la haga accesible. Puedes adelantar la [sincronización de fotos](#subir-una-foto). Si utilizas una foto por URL de otro dominio, puedes subir el archivo a la biblioteca y sustituir la imagen para que Resend la vea bajo el dominio de Alchimie.

### Respuestas automáticas por formulario

En **Courtesy replies / Risposte di cortesia**, elige el tipo de formulario y el idioma del visitante. Cada modelo tiene un nombre interno, un asunto y un cuerpo que puedes editar y previsualizar. Puedes guardar varias versiones para un mismo tipo e idioma y activar una a la vez. El botón **?** junto a cada campo explica qué debes introducir. Se puede abrir con el ratón, con el teclado o tocándolo en el móvil.

| Tipo | Cuándo se usa | Configuración inicial en EN e IT |
| --- | --- | --- |
| Bienvenida al boletín | Una persona se inscribe desde el formulario público de Alchimie. Volver a enviar el formulario mientras la dirección sigue suscrita conserva una sola bienvenida. | Activa |
| Solicitud de plaza | Una persona pide información o una plaza desde una oferta. El mensaje acusa recibo y la fundadora confirma la disponibilidad por separado. | Activa |
| Lista de espera | Una persona solicita entrar en la lista de espera de una oferta. | Disponible para activar |
| The Conversation | Una persona solicita una consulta con la fundadora. | Disponible para activar |

La bienvenida y la solicitud de plaza incluyen una foto editorial y su descripción en cada idioma. Puedes cambiar la foto desde el editor. Para cambiar de versión, guarda el nuevo texto como inactivo, desactiva la versión anterior y activa la que quieres utilizar. El cambio se aplica a los próximos envíos. El historial de cada solicitud muestra la respuesta que se preparó y su estado de envío. Si falta una plantilla activa en la lengua del formulario, la fundadora puede responder desde la bandeja.

La inscripción pública disponible hoy es la del boletín. Las altas de suscriptores realizadas desde el panel y las invitaciones al equipo administrador tienen su propio flujo. La publicación inicial de las plantillas se aplica a las nuevas inscripciones.

### Módulos de petición en el CMS

1. En **Risposte di cortesia**, crea las plantillas EN e IT que quieras usar, con su asunto y cuerpo. Para una plantilla dedicada elige **Modulo di richiesta personalizzato**. También puedes reutilizar una plantilla existente del idioma correspondiente.
2. En **CMS editoriale → Moduli di richiesta → Crea modulo**, escribe el título y, si quieres, una introducción en ambos idiomas. Añade preguntas de texto corto, texto largo, selección o casilla. Define sus etiquetas y opciones EN/IT, su orden y cuáles son obligatorias. El formulario incluye el nombre opcional, el correo y el consentimiento de contacto.
3. En **Email di cortesia**, selecciona una plantilla para cada idioma que deba recibir respuesta y pulsa **Pubblica modulo**. Dejar un idioma sin plantilla permite recibir las peticiones de ese idioma sin enviar un acuse automático.
4. En **Contenuti**, abre una página, añade el bloque **Modulo di richiesta** y elige el módulo. Puedes mover, anidar y publicar el bloque como los demás. Cuando la página se sincroniza con Firebase, el formulario aparece en sus traducciones.
5. Abre **Richieste dai moduli**, filtra por **Modulo di richiesta** y abre la petición para ver sus respuestas. Las preguntas y las opciones conservan el texto que tenían en el momento del envío.

Puedes usar el mismo módulo en varias páginas. **Salva bozza** mantiene la edición que ve el visitante. **Pubblica modulo** actualiza todas sus ubicaciones y **Ritira modulo** lo oculta en ellas al cargar la página. Las peticiones anteriores y las cortesías ya encoladas se conservan. Para retirarlo de una sola página usa **Ritira blocco** en esa página.

## Conservación de formularios

Cada consulta, petición de plaza, inscripción en la lista de espera y suscripción al boletín tiene un plazo de seis meses naturales desde su propio envío. Una petición posterior del mismo correo tiene una fecha de caducidad independiente. Atiende las bajas y las solicitudes de supresión que lleguen a `info@alchimiejourney.com`.

La revisión y la eliminación son manuales. Las altas de boletín registradas desde el panel también caducan a los seis meses de su alta original. Para localizar las altas manuales vencidas, filtra `alchimie_private.newsletter_subscriptions` por `manual_since is not null and not alchimie_private.mail_within_retention(manual_since)`. En el SQL Editor del proyecto, una persona autorizada puede localizar los envíos de formularios vencidos con la siguiente consulta.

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
