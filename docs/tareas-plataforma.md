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

- [ ] **13 · Publicar un catálogo pequeño de lugares elegidos por la fundadora.** La fundadora puede crear borradores, publicar, editar, retirar y eliminar fichas bilingües desde el [panel de administración](administracion.md). Queda elegir y aprobar los primeros alojamientos. Para cada alta, verificar el acuerdo e incorporar su nota personal en EN/IT y el enlace afiliado facilitado por la propiedad. **Se acepta cuando** cada ficha publicada enlaza a la web del alojamiento, se ha comprobado el destino y se informa de la posible comisión. La inclusión y el orden responden al criterio de la fundadora.

- [ ] **14 · Entregar tres recomendaciones con Soul Profile.** Revisar las preguntas de los prototipos históricos de portada y Journey App en el historial de Git. Acordar cómo se relacionan las respuestas sobre lugar, práctica y ritmo con los alojamientos aprobados en la tarea 13. **Se acepta cuando** los perfiles de prueba reciben tres lugares distintos y pertinentes con su nota y enlace, accesibles sin contratar una membresía. Antes de abrirlo, comprobar que el catálogo permite sostener esa promesa para las respuestas admitidas.

## Fase 3 · Comunidad privada

- [ ] **15 · Dar a cada miembro una cuenta y un perfil holístico persistente.** Sustituir el estado local del prototipo por acceso autenticado y datos asociados a cada miembro. **Se acepta cuando** la persona recupera sus preferencias, estancias guardadas y ofertas al entrar desde otro dispositivo, y puede actualizarlas.

- [ ] **16 · Permitir que los miembros se inspiren en otros perfiles.** Depende de la tarea 15. Acordar qué partes del perfil se pueden compartir y dar al titular control sobre su visibilidad dentro de la comunidad. **Se acepta cuando** un segundo miembro puede descubrir una estancia que el primero ha compartido, deja de verla al retirarla y los visitantes sin sesión no pueden acceder a los perfiles.

## Orden de trabajo

Empezar en paralelo la portada y Offers (01–02), el buzón (03) y el libro (05). La reserva (04) depende de las condiciones y cupos que facilite la fundadora. La URL de Amazon condiciona únicamente la activación del botón de compra. El Journal puede empezar en cuanto tenga una pieza aprobada y un destino disponible. Las tareas 08–12 se completan para el lanzamiento de la primera fase. El catálogo requiere acuerdos con las propiedades y alimenta tanto las recomendaciones como las estancias que se podrán compartir.
