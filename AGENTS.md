# Guía para trabajar en Alchimie

## Producto y prioridades

- Alchimie expresa el criterio personal de su fundadora, curadora de bienestar y profesora de yoga y movimiento somático. Conserva «a soulful journey» en el hero y explica cómo aplica su método Earth to Heart a los retiros. Cada lugar publicado lleva una nota personal de la fundadora. La selección editorial es independiente de las comisiones de afiliación.
- En la primera fase, da prioridad a Alchimie Offers (retiro y viaje, lista de espera y reserva), la página del libro, The Conversation a 90 € y el Journal. Cada página editorial debe conducir a una acción disponible. Activa la compra del libro cuando esté disponible su enlace oficial de Amazon.
- Publica el catálogo y Soul Profile tras los acuerdos con los alojamientos. La comunidad privada corresponde a la tercera fase. Mantén ocultos los planes de pago y retira los testimonios y encuentros de muestra de todas las entradas públicas.
- Usa el [listado de tareas por fase](docs/tareas-plataforma.md) para consultar el orden de trabajo, las dependencias y los criterios de aceptación.

## Páginas y contenido

- Edita la portada en `index.html`. La compilación también publica ese documento en la URL histórica `Alchimie Platform v2.dc.html`. La portada y las páginas `*.dc.html` contienen las plantillas y su lógica en `script[data-dc-script]`. Sigue las convenciones del motor DC para eventos, estados y atributos. `support.js` es un archivo generado.
- Mantén en paralelo los textos en inglés e italiano, incluidos los errores, las confirmaciones y los nombres accesibles. Comprueba que `document.documentElement.lang` coincide con el idioma visible tras cambiarlo y al recargar la página.
- Usa los identificadores y nombres de `alchimie-offers.js` para las tarjetas, los enlaces a secciones y los envíos. Conserva los enlaces existentes al modificar un título.

## Formularios

- Centraliza la entrega en `alchimie-submissions.js`. Cada consulta, inscripción en la lista de espera y suscripción es un envío independiente, aunque se repita el correo.
- Verifica que cada formulario público de contacto, inscripción o reserva genere un aviso al buzón de la fundadora. Comprueba por separado la aceptación del envío, la recepción del correo y, cuando corresponda, la confirmación de plaza o cita.
- Exige consentimiento expreso para contactar sobre el viaje. Envía las preferencias que ve el visitante, incluidos sus valores iniciales, y únicamente los campos del modo seleccionado. La suscripción al boletín requiere una acción propia.
- Muestra la confirmación después de que el destinatario acepte el envío. Ante un error de red, de configuración o de servidor, conserva el borrador y permite reintentar o escribir por correo. Evita un segundo envío mientras el primero sigue en curso.

## Verificación local

Desde la raíz, genera la misma carpeta que publica Firebase y ábrela con un servidor local.

```sh
node --test tests/submissions.test.cjs
node scripts/build-hosting.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/hosting
```

Abre `http://127.0.0.1:8080/`. Sigue los enlaces de ambas tarjetas, comprueba el regreso desde el logotipo y prueba el formulario en inglés e italiano. Usa datos ficticios y un receptor local para comprobar tanto la aceptación como el fallo. Con el teclado, verifica que el foco se ve, queda dentro del diálogo y vuelve al botón que lo abrió al pulsar Escape. Comprueba en móvil las fotos responsivas, la cabecera fija y el hero con movimiento reducido.

## Alojamiento y base de datos

- El sitio estático se publica en Firebase Hosting con el plan Spark. Usa Supabase Free para los registros de los formularios. Mantén en Git el código, las migraciones y ejemplos con valores ficticios.
- Proporciona `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` (o `SUPABASE_ANON_KEY`) al proceso de generación. Todo valor incluido en la web es público. Mantén fuera de Git las claves reales, los archivos de entorno con credenciales, las exportaciones y los datos personales. Guarda las claves secretas, incluida `service_role`, únicamente en entornos de confianza.
- Versiona los cambios de esquema en `supabase/migrations/`. En el proyecto previsto, aplica las migraciones con la CLI de Supabase o desde el SQL Editor. El navegador usa la función `public.submit_enquiry`; los registros quedan en `alchimie_private.form_submissions`. Comprueba que el rol anónimo solo pueda invocar el envío y que repetir la misma petición con el mismo identificador produzca una sola fila.
- El flujo de GitHub valida las PR a `main` y despliega desde `main` en orden (migraciones de Supabase y luego Firebase Hosting). Configuración y reintentos en [la guía de GitHub Actions](docs/github-actions.md).
- Para un despliegue manual con la CLI, verifica el proyecto de destino y usa `firebase deploy --only hosting --project <project-id>`. El paso previo configurado prepara la carpeta pública. Comprueba la portada y los enlaces a las ofertas en la URL publicada.

## Panel de administración y catálogo

- El panel de `back.alchimiejourney.com` se edita en `admin/`. Usa las RPC administrativas de Supabase y el UUID autorizado para leer peticiones y modificar fichas. Para cambiar el modelo de acceso, prueba usuario anónimo, usuario autenticado sin permisos y administrador.
- El catálogo público en `catalog/` y la portada llaman a `list_published_catalogue`. Comprueba que retirar la última ficha o guardarla como borrador también retira el enlace de portada al recargar.
- La compilación genera `dist/admin` y `dist/hosting`. La invitación, la gestión diaria y los destinos de publicación están en [la guía de administración](docs/administracion.md).
