# Despliegue de Alchimie desde GitHub Actions

El flujo [Validate and deploy Alchimie](../.github/workflows/deploy.yml) comprueba los formularios y la navegación pública, y prepara el mismo directorio `dist/hosting/` que se publica en Firebase. GitHub utiliza una base PostgreSQL 17 temporal para comprobar las migraciones, los permisos y los reintentos de envío.

| Evento | Resultado |
| --- | --- |
| Pull request hacia `main` | Tests y compilación con datos ficticios. |
| Push a `main` (incluido un merge) | Validación, migraciones de Supabase y publicación del sitio en Firebase Hosting. |
| **Actions → Validate and deploy Alchimie → Run workflow**, rama `main` | Ejecuta el mismo proceso de producción. En otra rama solo se ejecuta la validación. |
| **Sync Supabase photos to Firebase**, cada media hora o mediante **Run workflow** | Compara los metadatos de `web-media` con `/media-release.json`. Si cambiaron, solicita el despliegue de `main` con `sync_media=true`. |

La comprobación programada usa la clave publicable existente y el token temporal de GitHub con permiso para iniciar el workflow de producción. Ese workflow mantiene la validación, las migraciones, la serialización y la autenticación OIDC de Firebase. Cuando el código de `main` ya está publicado, la sincronización de fotos despliega solo `hosting:public`. Cada compilación de producción incorpora las fotos actuales; un error de descarga detiene el despliegue. [Subir fotos desde el panel](administracion.md#subir-una-foto)

## Verificación de las rutas

En **Validate site and database**, el paso **Verify public routes, navigation and historical links** examina las páginas compiladas, la cabecera y los enlaces históricos. Puedes reproducirlo desde la raíz con estos comandos.

```sh
node scripts/build-hosting.mjs
node --test tests/navigation.integration.cjs
```

Después de publicar, **Check published files against this release** descarga la portada, las cuatro secciones, los artículos EN/IT, los documentos de compatibilidad y los recursos de navegación desde Firebase. Compara los bytes con `dist/hosting/`. Un fallo identifica el archivo y el sitio que deben investigarse.

## Configuración de GitHub

GitHub habilita **Run workflow** cuando `.github/workflows/deploy.yml` está en la rama predeterminada. Durante la primera pull request, consulta su pestaña **Checks** para ver si se inició la validación.

En `marcellalai79/Alchimie-Platform-01`, crea el entorno **production** en **Settings → Environments**. En sus reglas de despliegue selecciona únicamente la rama `main`. Añade estos valores al entorno antes de integrar la rama por primera vez.

| Tipo | Nombre | Valor |
| --- | --- | --- |
| Secret | `SUPABASE_DB_URL` | URI PostgreSQL del **Session pooler** de `gloldwwmnxfxmuarhwvf` (puerto 5432). En el panel de Supabase abre **Connect → Session pooler**, sustituye el marcador por la contraseña de la base codificada para URL y añade `sslmode=require`. |
| Variable | `SUPABASE_PUBLISHABLE_KEY` | Clave pública del mismo proyecto que comienza por `sb_publishable_`. Aparece en **Connect** y en la compilación del sitio. |
| Variable opcional | `BOOK_AMAZON_URL` | En cuanto la fundadora confirme la edición, copia la URL HTTPS de la ficha del libro en Amazon, con su identificador de producto. Hasta entonces, deja la variable vacía. |

El siguiente despliegue incorpora el enlace a la página del libro. Para comprobar un cambio antes de publicarlo, proporciona `BOOK_AMAZON_URL` al ejecutar `node scripts/build-hosting.mjs` en local.

La contraseña de la base solo se usa en el paso de migración. El trabajo de Hosting obtiene credenciales temporales de Google mediante OIDC. [Entornos en GitHub Actions](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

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

La migración `20261202000000` ya se aplicó en el editor SQL de Alchimie. En una base sin historial, el script comprueba la definición y los permisos existentes antes de registrar esa versión como aplicada. En una base vacía, la CLI crea el esquema desde las migraciones del repositorio. Si hay diferencias en la base existente, consulta el error del trabajo **Apply Supabase migrations** y compara el esquema con el SQL versionado antes de continuar.

Añade los siguientes cambios de esquema como nuevos archivos en `supabase/migrations/`. Cada despliegue publica primero los cambios de base de datos. Diseña las migraciones para que la versión anterior de la web siga funcionando si falla el paso de Firebase. Un nuevo despliegue retoma las migraciones pendientes y comprueba el contenido servido por Hosting. [Migraciones de Supabase](https://supabase.com/docs/guides/deployment/managing-environments)
