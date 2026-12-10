# Despliegue de Alchimie desde GitHub Actions

El flujo [Validate and deploy Alchimie](../.github/workflows/deploy.yml) comprueba los formularios y la navegación pública, y prepara el mismo directorio `dist/hosting/` que se publica en Firebase. GitHub utiliza una base PostgreSQL 17 temporal para comprobar las migraciones, los permisos y los reintentos de envío.

| Evento | Resultado |
| --- | --- |
| Pull request hacia `main` | Pruebas SQL y de cliente con datos de prueba. La compilación offline usa la edición editorial inicial. |
| Push a `main` (incluido un merge) | Validación, migraciones de Supabase y publicación del sitio en Firebase Hosting. |
| **Actions → Validate and deploy Alchimie → Run workflow**, rama `main` | Ejecuta el mismo proceso de producción. En otra rama solo se ejecuta la validación. |
| `sync-web-media.yml`, cada 30 minutos o mediante **Run workflow** | Compara las revisiones del CMS publicado y de las fotos de `web-media` con `/media-release.json`. Si cambia cualquiera de ellas, solicita el despliegue de `main` con `sync_media=true`. |
| Cambios en la función de correo, sus migraciones o su configuración, o **Run workflow** con `deploy_mail=true` | Despliega la Edge Function y verifica el programador de Supabase antes de publicar el panel. Así, cuando el editor empieza a guardar un formato nuevo, el proceso de correo ya puede enviarlo. [Secretos y seguimiento](correo.md) |

La comprobación programada usa la clave publicable existente y el token temporal de GitHub con permiso para iniciar el workflow de producción. Ese workflow mantiene la validación, las migraciones, la serialización y la autenticación OIDC de Firebase. Cuando el código de `main` ya está publicado, la sincronización editorial despliega solo `hosting:public`. La compilación pública usa `--sync-cms --sync-media` para leer el contenido y las fotos de Supabase. Si falla la lectura, el despliegue se detiene y Firebase conserva la última versión. [Subir fotos desde el panel](administracion.md#subir-una-foto)

## Mantenimiento del sitio público

Para ocultar el sitio, establece `"maintenance": true` en [site-visibility.json](../site-visibility.json) y despliega `main`. Hosting sirve el aviso de mantenimiento en la portada y en las antiguas rutas editoriales. El panel de administración sigue disponible para editar. Guardar o publicar desde el CMS durante el mantenimiento conserva el trabajo en Supabase. El sincronizador comprueba que Hosting siga en mantenimiento y el workflow verifica el aviso tanto en el dominio público como en Firebase.

Para reabrir el sitio, revisa las versiones marcadas como publicadas en el CMS, establece `"maintenance": false` y despliega `main`. La compilación incorpora la edición publicada vigente en cada idioma. Los borradores siguen en el panel.

## Fuente de contenido y fotos

La migración `20261203000006_cms_initial_content.sql` establece la primera edición del CMS. Las compilaciones locales sin `--sync-cms` y la validación de las pull requests leen esa semilla. Con `--sync-cms`, el compilador llama una vez a `public_cms_content()` con la clave publicable. La misma respuesta alimenta la portada, Offers, las ofertas, el libro y el Journal completo en inglés e italiano. Las revisiones de borrador quedan en el panel.

Después de publicar, `/media-release.json` registra `release` para el commit de GitHub, `revision` para las fotos y `contentRevision` para el contenido editorial. En **Versions / Versioni**, el panel compara la edición publicada de cada documento con su entrada en `cmsVersions`. Para el libro usa `cmsVersions["book/book"]` y reconoce los manifiestos anteriores que sólo incluyen `bookRevision`. Un mismo commit puede servir sucesivas ediciones del CMS. [Workflow de sincronización](../.github/workflows/sync-web-media.yml) · [Edición de contenido](administracion.md#contenido-editorial)

## Verificación de las rutas

En **Validate site and database**, el paso **Verify public routes, navigation and historical links** examina las páginas compiladas, la cabecera y los enlaces históricos. Puedes reproducirlo desde la raíz con estos comandos.

```sh
node scripts/build-hosting.mjs --editorial-preview
node --test tests/navigation.integration.cjs tests/hosting-layout.integration.cjs
```

Después de publicar, **Check published files against this release** descarga la portada, las cuatro secciones, los documentos de compatibilidad y los recursos de navegación desde Firebase. Encuentra las traducciones del Journal en los directorios de la compilación, por lo que comprueba todos los artículos vigentes aunque se haya retirado el inicial. Compara los bytes con `dist/hosting/`. Cuando se despliega el panel, también compara sus archivos, incluidos `cms/cms.js` y `cms/cms-fields.js`, con `dist/admin/`. Un fallo identifica el archivo y el sitio que deben investigarse.

## Configuración de GitHub

GitHub habilita **Run workflow** cuando `.github/workflows/deploy.yml` está en la rama predeterminada. Durante la primera pull request, consulta su pestaña **Checks** para ver si se inició la validación.

En `marcellalai79/Alchimie-Platform-01`, crea el entorno **production** en **Settings → Environments**. En sus reglas de despliegue selecciona únicamente la rama `main`. Añade estos valores al entorno antes de integrar la rama por primera vez.

| Tipo | Nombre | Valor |
| --- | --- | --- |
| Secret | `SUPABASE_DB_URL` | URI PostgreSQL del **Session pooler** de `gloldwwmnxfxmuarhwvf` (puerto 5432). En el panel de Supabase abre **Connect → Session pooler**, sustituye el marcador por la contraseña de la base codificada para URL y añade `sslmode=require`. |
| Variable | `SUPABASE_PUBLISHABLE_KEY` | Clave pública del mismo proyecto que comienza por `sb_publishable_`. Aparece en **Connect** y en la compilación del sitio. |
| Variable opcional | `BOOK_AMAZON_URL` | En cuanto la fundadora confirme la edición, copia la URL HTTPS de la ficha del libro en Amazon, con su identificador de producto. Hasta entonces, deja la variable vacía. |

El siguiente despliegue incorpora el enlace a la página del libro. Para comprobar un cambio antes de publicarlo, proporciona `BOOK_AMAZON_URL` al ejecutar `node scripts/build-hosting.mjs` en local.

Los trabajos de migración y de despliegue de la función de correo usan la conexión privada a la base. El trabajo de Hosting obtiene credenciales temporales de Google mediante OIDC. [Entornos en GitHub Actions](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

## Google Analytics en el portal público

La etiqueta directa de GA4 usa el identificador público `G-6T7BZBXNNL` de `https://alchimiejourney.com`. El despliegue de Hosting incorpora ese identificador desde el código. Las visitas al panel, las vistas previas y las pruebas locales quedan fuera de ese flujo.

La web cuenta sus propias vistas y acciones. Después de aceptar las cookies, carga la etiqueta en una página auxiliar del mismo sitio. La etiqueta recibe la ruta canónica y los nombres de evento de la tabla. Los formularios y los enlaces editoriales se mantienen fuera del documento en el que Google detecta interacciones automáticas. Los ajustes del flujo se consultan en **Administrar → Recogida y modificación de datos → Flujos de datos → Web**. [Configurar la medición mejorada](https://support.google.com/analytics/answer/9216061?hl=es)

| Acción en el portal | Evento que recibe GA4 |
| --- | --- |
| Visitar una página con consentimiento | `page_view` |
| Ir a Offers desde la portada o abrir los detalles de una oferta | `offers_click`, `offer_details_click`, respectivamente |
| Abrir el formulario de solicitud de plaza o de lista de espera | `offer_request_open`, `offer_waitlist_open`, respectivamente |
| Supabase acepta una solicitud de plaza o de lista de espera | `offer_request_submitted`, `offer_waitlist_submitted`, respectivamente |
| Seguir el enlace a The Conversation o enviar su formulario con éxito | `consultation_click`, `consultation_submitted`, respectivamente |
| Completar el alta en el boletín | `newsletter_subscribed` |
| Seguir un enlace de la página del libro a Amazon o al retiro | `book_amazon_click`, `book_retreat_click`, respectivamente |
| Abrir un artículo desde la portada o el Journal, o seguir su enlace editorial final | `journal_article_click`, `journal_cta_click`, respectivamente |

Las solicitudes aceptadas cuentan contactos con la fundadora. La reserva de una plaza, el pago de una consulta y la venta en Amazon requieren confirmación del proveedor correspondiente.

Después de publicar, verifica el consentimiento y la llegada de eventos.

1. Abre el portal en una ventana privada, con la pestaña **Red** de las herramientas del navegador abierta. Antes de decidir, después de rechazar y al recargar tras el rechazo, comprueba que no hay peticiones a `googletagmanager.com` ni a `google-analytics.com`, ni cookies `_ga`.
2. Abre **Cookie preferences** en el pie, acepta y navega desde el Journal a un artículo. Comprueba en **Red** el ID de destino, una vista por página y un único clic de artículo. Las URL enviadas deben omitir consultas y fragmentos. Revisa que los eventos carecen de correos, nombres, referencias de solicitud o contenido de los formularios.
3. En **Informes → En tiempo real** de la misma propiedad, busca esos nombres en la tarjeta de eventos. Registra la hora de la prueba y los eventos observados. El informe muestra los últimos 30 minutos. Una respuesta HTTP de Google demuestra el envío desde el navegador. La aparición del evento en el informe confirma su recepción en la propiedad. [Verificar la recogida de datos en GA4](https://support.google.com/analytics/answer/9333790?hl=es)
4. Cambia a italiano, abre **Preferenze cookie** y retira el consentimiento. Comprueba que desaparecen las cookies de Analytics y que las siguientes acciones y recargas ya no generan envíos.

## Identidad de Firebase Hosting

El workflow utiliza el proveedor `alchimie-github/providers/github` del proyecto `526121545135` y la cuenta `alchimie-hosting@alchimie-platform-01.iam.gserviceaccount.com`. Los identificadores son públicos y están en el workflow. Los comandos de aprovisionamiento que siguen sirven para reconstruir esa configuración desde Google Cloud Shell con permisos administrativos.

```bash
PROJECT=alchimie-platform-01
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
POOL=alchimie-github
PROVIDER=github
ACCOUNT=alchimie-hosting
EMAIL="$ACCOUNT@$PROJECT.iam.gserviceaccount.com"

gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  firebasehosting.googleapis.com --project="$PROJECT"
gcloud iam service-accounts create "$ACCOUNT" --project="$PROJECT" \
  --display-name="Alchimie GitHub Hosting deploy"

for role in roles/firebasehosting.admin roles/serviceusage.apiKeysViewer; do
  gcloud projects add-iam-policy-binding "$PROJECT" \
    --member="serviceAccount:$EMAIL" --role="$role"
done

gcloud iam workload-identity-pools create "$POOL" --project="$PROJECT" --location=global \
  --display-name="Alchimie GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
  --project="$PROJECT" --location=global --workload-identity-pool="$POOL" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
  --attribute-condition="assertion.repository_id=='1475851291' && assertion.repository_owner_id=='288021426' && assertion.ref=='refs/heads/main' && assertion.environment=='production' && (assertion.event_name=='push' || assertion.event_name=='workflow_dispatch')"

gcloud iam service-accounts add-iam-policy-binding "$EMAIL" --project="$PROJECT" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/1475851291"

```

La condición de confianza identifica al repositorio y a su propietario mediante sus IDs numéricos. El permiso para solicitar tokens OIDC se concede únicamente al trabajo de Hosting. [Autenticación de Google Cloud en Actions](https://github.com/google-github-actions/auth) · [Roles de Firebase Hosting](https://firebase.google.com/docs/projects/iam/roles-predefined-product#hosting)

## Primera migración y reintentos

La migración `20261202000000` ya se aplicó en el editor SQL de Alchimie. En una base sin historial, `supabase/deploy.sh` utiliza `supabase/baseline-signature.sql` para comprobar la definición y los permisos existentes antes de registrar esa versión como aplicada. En una base vacía, la CLI crea el esquema desde las migraciones del repositorio. Si hay diferencias en la base existente, consulta el error del trabajo **Apply Supabase migrations** y compara el esquema con el SQL versionado antes de continuar.

Añade los siguientes cambios de esquema como nuevos archivos en `supabase/migrations/`. Cada despliegue publica primero los cambios de base de datos. Diseña las migraciones para que la versión anterior de la web siga funcionando si falla el paso de Firebase. Un nuevo despliegue retoma las migraciones pendientes y comprueba el contenido servido por Hosting. [Migraciones de Supabase](https://supabase.com/docs/guides/deployment/managing-environments)

## Publicación desde el CMS

Una edición publicada o retirada genera una solicitud en Supabase. Los cambios recibidos mientras GitHub prepara la web se agrupan. Si una edición llega después de empezar la compilación, queda pendiente de la siguiente. El panel registra la hora de verificación cuando Hosting sirve los archivos compilados. Guardar un borrador no inicia el despliegue.

En **Settings → Environments → production → Environment secrets**, guarda `CMS_PUBLISH_DISPATCH_TOKEN`. Usa un token de GitHub limitado al repositorio `marcellalai79/Alchimie-Platform-01` con **Actions → Read and write**. Al añadirlo o renovarlo, ejecuta **Validate and deploy Alchimie → Run workflow → configure_cms_publish** en `main`. El workflow instala la función `cms-publish` y guarda la credencial en su entorno privado. Para retirarla, revócala también en GitHub.

Si Hosting sigue sirviendo la edición anterior, comprueba primero en **Content → Versions** que el CMS haya guardado la publicación solicitada. Si figura **Retry publication / Riprova pubblicazione**, ese botón vuelve a solicitar la entrega. Si el intento falla otra vez, una persona con acceso a Actions puede ejecutar **Sync CMS content and photos to Firebase → Run workflow** en `main`. Si detecta diferencias, inicia **Validate and deploy Alchimie**. Sigue esta segunda ejecución hasta la verificación de Firebase y abre las dos traducciones en el sitio público. El mismo control está programado para los minutos 11 y 41 de cada hora y puede sufrir retrasos. [Comprobar cambios](../.github/workflows/sync-web-media.yml) · [Seguir el despliegue](../.github/workflows/deploy.yml)
