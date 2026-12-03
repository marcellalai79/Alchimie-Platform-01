# Tareas de Alchimie

Las casillas marcadas indican implementación verificada en la compilación local. La publicación y las comprobaciones en producción se siguen en la tarea 12.

## Ahora · Alchimie Offers, buzón y libro

La prioridad es que alguien pueda descubrir **Earth to Heart** o **The Alchimie Immersion**, elegir entre apuntarse y reservar, y recibir una respuesta coherente con lo que ha ocurrido. La página del libro puede avanzar en paralelo desde el primer día.

- [x] **01 · Dar acceso directo a Alchimie Offers desde la portada.** La acción principal de «a soulful journey» lleva a Offers en el HTML inicial y después de cargar la página. La portada presenta a la fundadora, su práctica de yoga y movimiento somático y el método Earth to Heart. **Se acepta cuando** desde móvil y escritorio se llega a ambas ofertas, funcionan los enlaces históricos `#earth-to-heart` y `#immersion` y el logotipo devuelve a portada.

- [ ] **02 · Completar la lista de espera de cada oferta.** La portada y la ficha abren la lista de la oferta seleccionada. El formulario informa de cómo se comunicarán las próximas fechas. Falta acordar con la fundadora qué ediciones admiten inscripciones y qué respuesta recibirá la persona. **Se acepta cuando** la inscripción conserva oferta, idioma, preferencias y consentimiento, llega al buzón mediante la tarea 03 y explica el siguiente paso sin prometer una plaza.

- [ ] **03 · Entregar cada envío en el buzón de la fundadora.** La cola de Supabase y el envío con Resend están implementados. El buzón indicado es `info@alchimiejourney.com`. Los formularios de fase 1 usan el mismo circuito. Falta configurar el remitente, activar el workflow y verificar la recepción real. [Guía de activación](notificaciones.md). **Se acepta cuando** la fundadora verifica mensajes de prueba identificables de cada formulario activo, incluidas las dos ubicaciones del boletín. Reintentar una misma petición debe producir un único aviso; dos acciones distintas con el mismo correo deben producir dos. Probar también el fallo del servicio de correo y la recuperación del aviso pendiente.

- [ ] **04 · Habilitar la reserva de plazas del retiro y del viaje.** La página recoge la solicitud de plaza y la lista de espera por separado. La respuesta deja la plaza pendiente de confirmación por la fundadora. Acordar fechas, cupos, condiciones y quién confirma cada plaza, incluido el pago o depósito si corresponde. Mantener la lista disponible para las ediciones que la necesiten. **Se acepta cuando** se completa una reserva de prueba de cada oferta, visitante y fundadora reciben su confirmación y dos personas no pueden obtener la última plaza a la vez. Si la confirmación es manual, mostrar «solicitud recibida» hasta que se asigne la plaza.

- [ ] **05 · Publicar la página del libro Alchimie Earth to Heart.** La página bilingüe ya se genera en Hosting y está enlazada desde Offers. Incluye una presentación basada en el brief y acceso al retiro. Queda validar los materiales editoriales con la fundadora y configurar `BOOK_AMAZON_URL` cuando esté disponible la edición oficial. **Se acepta cuando** la página abre por enlace directo y por navegación. Hasta disponer de la URL oficial, indica la próxima disponibilidad y enlaza al retiro relacionado. Cuando esté lista, activar el botón de compra y comprobar que lleva a la edición correcta en Amazon.

## Fase 1 · Completar Offers y Journal

- [ ] **06 · Permitir reservar y pagar The Conversation por 90 €.** La portada recoge la consulta con consentimiento, conserva el borrador si falla y confirma su recepción después de que Supabase la acepte. Acordar agenda y medio de cobro con la fundadora e integrar la consulta en Offers. **Se acepta cuando** un pago de prueba aceptado asegura la cita y se confirma a ambas partes. Un pago cancelado o fallido permite volver a intentarlo sin duplicar la cita ni el cargo.

- [ ] **07 · Publicar artículos del Journal que se puedan encontrar y leer.** La primera pieza cuenta con versiones estáticas EN/IT sobre lugar, práctica y ritmo, con enlaces desde la portada y el Journal. Quedan la revisión editorial de la fundadora y la publicación en el dominio definitivo. **Se acepta cuando** cada tarjeta abre un artículo completo en una URL indexable, con título, descripción y versión EN/IT. Cada pieza enlaza en contexto a un retiro, al libro o a The Conversation, y permite volver al Journal.

- [x] **08 · Retirar el contenido de muestra y ajustar la navegación a la fase abierta.** La portada, el pie de página y el Journal muestran los destinos de la fase 1. La compilación dirige los enlaces antiguos de Account y Journey a Offers. La app instalada abre la portada. El catálogo, Soul Profile y comunidad quedan para sus fases. **Se acepta cuando** las URL antiguas y las rutas recordadas llevan a contenido disponible, y desde cada página pública hay un camino a una oferta activa.

## Requisitos para abrir la fase 1

- [ ] **09 · Publicar privacidad y preferencias de cookies en EN/IT.** Los [avisos en inglés](https://alchimiejourney.com/legal/) y las [notas en italiano](https://alchimiejourney.com/legal/it/) describen formularios, proveedores, derechos, el plazo de seis meses y el almacenamiento del navegador. Se accede desde los formularios, cada sección pública y el panel. Los datos identificativos del titular figuran como TBD hasta su confirmación. Antes de activar la analítica en la tarea 10, ofrecer la posibilidad de aceptar, rechazar y cambiar esa decisión con independencia de los formularios y el boletín.

- [ ] **10 · Configurar Google Analytics.** Acordar la propiedad de GA4 y medir las acciones principales de Offers, el Journal y el libro. Depende de la gestión del consentimiento de la tarea 09. **Se acepta cuando** se verifica que al rechazar no se activa la medición, que al aceptar se registra una sola vez cada acción y que los eventos excluyen correos, nombres, respuestas personales y texto libre. Distinguir clic de reserva confirmada.

- [ ] **11 · Verificar el dominio de publicación.** El README enlaza a `alchimiejourney.com`. Comprobar DNS, asociación con Firebase Hosting, HTTPS y redirecciones al dominio elegido. **Se acepta cuando** la portada, Offers, libro y artículos abren directamente en el dominio final, los enlaces históricos siguen funcionando y los artículos declaran su URL canónica.

- [ ] **12 · Validar el lanzamiento bilingüe de extremo a extremo.** Ejecutar las comprobaciones locales de `AGENTS.md` sobre la carpeta que publica Firebase. Recorrer portada → ficha → lista o reserva y Journal → oferta en ambos idiomas. Comprobar idioma al recargar, accesibilidad por teclado, móvil, errores con borrador recuperable y consentimiento independiente del boletín. **Se acepta cuando** quedan verificadas las rutas publicadas y se dispone de evidencia de recepción en el buzón y de confirmación de las reservas de prueba.

## Fase 2 · Tras los acuerdos con alojamientos

- [ ] **13 · Publicar el catálogo y preparar las estancias para Soul Profile.** Ya existe el [editor de fichas](administracion.md). La fundadora confirma el acuerdo, incorpora su nota personal en EN/IT y elige qué etiquetas describen cada lugar. **Se acepta cuando** cada ficha publicada presenta el enlace pactado con la casa y el aviso de posible comisión. La selección y el orden reflejan el criterio editorial de la fundadora.

- [ ] **14 · Entregar el Soul Profile y tres estancias.** Depende de la 13. La fundadora define las seis preguntas, la correspondencia con los tres arquetipos y los desempates. Acordar qué mostrar si hay menos de tres estancias pertinentes. **Se acepta cuando** se puede empezar desde la portada o el Journal, obtener tres fichas publicadas distintas en los casos con oferta suficiente y pedir el resultado por email en EN/IT. Comprobar la recepción con un buzón de prueba y que solicitar el perfil mantiene independiente la suscripción al boletín. Las preguntas y los arquetipos están en el [recorrido del miembro](heart-circle.md#el-recorrido-del-miembro).

## Piloto Heart Circle

- [ ] **Probar un lugar y una temporada con la fundadora.** Confirmar casa, temporada, fecha de la velada y grupo privado. Cerdeña y la casa de la fundadora son la propuesta inicial. El piloto puede avanzar en paralelo a la tarea 14. **Se acepta cuando** se ha probado el recorrido con el grupo de 20 a 30 miembros fundadores y se documentan las presentaciones aceptadas, la asistencia, los relatos autorizados y la participación en el primer círculo de regreso. La fundadora escoge qué incorporar a la plataforma a partir de esas observaciones. [Guía para el primer círculo](heart-circle.md#el-primer-círculo)

## Fase 3 · Comunidad privada

Los diez pasos, las audiencias y los casos de prueba de Heart Circle están en la [guía del recorrido](heart-circle.md). El piloto orienta el orden de las siguientes entregas.

- [ ] **15 · Abrir cuentas y perfiles de miembros.** Acordar con la fundadora los permisos, preferencias de notificación y plazos de conservación por tipo de dato. Conectar con el resultado de la 14. **Se acepta cuando** un miembro recibe la carta de bienvenida, recupera su arquetipo, las estancias sugeridas y las preferencias en otro dispositivo y solo las personas autorizadas acceden al panel administrativo. Los correos de perfil, bienvenida y actividad requieren entrega al destinatario elegido. El proceso de avisos de formularios entrega al buzón de la fundadora.

- [ ] **16 · Guardar y compartir planes desde el mapa personal.** Depende de la 15. Incluir estancias, retiros y encuentros, con los estados «sueño con ir» y «voy». **Se acepta cuando** el miembro elige quién ve el lugar y quién ve sus fechas, puede modificar el plan y, al retirar el acceso, la otra persona deja de verlo incluso desde un enlace guardado.

- [ ] **17 · Presentar a viajeros afines.** Depende de la 16. Usar los planes que cada persona ha elegido compartir para buscar coincidencias de lugar o temporada, fechas compatibles y afinidad del Soul Profile. **Se acepta cuando** dos personas pueden pedir compañía para cenar, compartir habitación o repartir gastos, y la conexión se abre tras la aceptación de ambas. Una tercera cuenta conserva únicamente el acceso que le concedieron.

- [ ] **18 · Conversar en privado y moderar los círculos de lugar.** Depende de las tareas 15 y 17. Acordar con la fundadora cómo se reporta un mensaje y qué contenido recibe para revisarlo. **Se acepta cuando** los participantes autorizados reciben mensajes y avisos, la fundadora puede actuar sobre un reporte y una cuenta ajena al hilo carece de acceso también por URL directa.

- [ ] **19 · Llevar al perfil las reservas afiliadas y propias.** Depende de las tareas 04, 06, 13 y 16. Acordar cómo se confirma una estancia reservada con una casa y cómo se acredita el pago de retiros y consultas de Alchimie. **Se acepta cuando** un clic afiliado consentido se registra como clic, el estado «voy» recoge la declaración del miembro o una confirmación identificable, y reintentar un pago confirmado de una oferta propia conserva una sola reserva. Una cancelación del pago deja la solicitud pendiente.

- [ ] **20 · Coordinar las casas anfitrionas y las veladas.** Partir del piloto, de los acuerdos de la 13 y de las cuentas de la 15. Acordar con cada casa la tarifa de miembro cuando la ofrezca, la fecha, el aforo y qué datos necesita. **Se acepta cuando** una persona puede apuntarse y cancelar, la casa y la fundadora reciben la información acordada y los inscritos reciben los detalles prácticos de la cena, práctica o ceremonia.

- [ ] **21 · Publicar reseñas y fotos después de la estancia.** Depende de las tareas 13, 16 y 19. Invitar al viajero unos días después y clasificar su experiencia como Nourish, Restore o Awaken. **Se acepta cuando** una reseña revisada por la fundadora aparece en los destinos autorizados por su autor y puede seleccionarse para el Journal con su permiso. Guardar originales privados con control de acceso. Subir a `web-media` únicamente las copias autorizadas para publicación pública, ya que el contenido de ese contenedor se distribuye a Firebase.

- [ ] **22 · Dar continuidad con el círculo mensual Earth to Heart.** El encuentro online se prueba en el piloto. Para integrarlo en la plataforma, reutilizar la inscripción de la 20 y las experiencias de la 21. **Se acepta cuando** el miembro puede apuntarse al siguiente círculo, revisar cómo su experiencia actualiza el Soul Profile y consultar las siguientes estancias y encuentros sugeridos.

- [ ] **23 · Invitar a miembros a ser embajadores.** Depende de la 21. La fundadora define con el piloto cuándo invitar a quienes comparten sus vivencias de forma habitual. **Se acepta cuando** la persona puede aceptar o declinar la invitación y elegir qué historia y fotos comparte en su perfil, en el círculo o en una publicación editorial.

## Orden de trabajo

Mantener las prioridades de lanzamiento de las tareas 01–12. La preparación del catálogo y los acuerdos con las casas pueden avanzar en paralelo al piloto. Abrir la recomendación de tres estancias al disponer de catálogo suficiente. Tras el piloto, empezar la comunidad con cuentas y visibilidad de los planes (15–16). Las conexiones y la conversación (17–18), las reservas (19) y las veladas (20) avanzan según sus dependencias. Los relatos posteriores alimentan las recomendaciones, los encuentros de regreso y las invitaciones a embajadores (21–23).
