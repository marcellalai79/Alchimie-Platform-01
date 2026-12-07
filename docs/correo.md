# Correo del panel de Alchimie

Las respuestas salen con la dirección `info@alchimiejourney.com`. Una contestación de la persona destinataria llega a ese mismo buzón de Microsoft 365 en GoDaddy. La fundadora puede consultar en el panel el historial de los mensajes que ha redactado allí. [Instrucciones para responder y preparar campañas](administracion.md#campañas-y-listas-de-distribución)

## Configuración de producción

El proceso de envío se ejecuta en Supabase. Para actualizarlo desde GitHub, configura los siguientes secretos en **Settings → Environments → production → Environment secrets**.

| Secreto | Valor |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Token de Supabase para el proyecto `gloldwwmnxfxmuarhwvf` con **Read and write** en **Edge Functions** y **Edge function secrets**. Renueva el token al caducar para poder desplegar nuevas versiones. |
| `SUPABASE_DB_URL` | La conexión privada a PostgreSQL con TLS que ya usa el despliegue. |
| `RESEND_API_KEY` | Clave de Resend de tipo **Sending access** autorizada para `alchimiejourney.com`. Se usa en las respuestas individuales. |
| `RESEND_MARKETING_API_KEY` | Clave del mismo equipo de Resend con **Full access** para contactos, segmentos y campañas. Si se usa una sola clave con acceso completo, basta con guardarla en `RESEND_API_KEY`. |

Verifica el dominio remitente en **Resend → Domains**. La recepción de respuestas sigue a cargo de los registros MX actuales de GoDaddy. El navegador recibe únicamente la configuración pública de Supabase. [Claves y permisos de Resend](https://resend.com/docs/dashboard/api-keys/introduction)

Mantén el esquema `net` fuera de los esquemas expuestos en **Supabase → Data API**. La cola de `pg_net` conserva la cabecera de autorización mientras la petición HTTP espera su envío. El despliegue comprueba que los roles `anon` y `authenticated` tengan deshabilitado el acceso SQL directo (`NOLOGIN`). [Permisos de pg_net en Supabase](https://supabase.com/kb/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16)

## Envío y seguimiento

Al confirmar un mensaje, Supabase solicita por HTTP una ejecución de `outbound-mail` después de que la transacción quede guardada. PostgreSQL revisa cada tres minutos si hay trabajo disponible mediante el job `alchimie-outbound-mail` (`*/3 * * * *`). Con la cola vacía la comprobación termina en la base de datos. El job también recupera reintentos y campañas que deben continuar en otro lote.

Para comprobar el horario y sus ejecuciones, abre **Supabase → Integrations → Cron → Jobs**. Para consultar invocaciones y errores HTTP, abre **Edge Functions → outbound-mail**. El historial de cada mensaje sigue en el panel de Alchimie. [Supabase Cron](https://supabase.com/docs/guides/cron)

El despliegue prepara el token privado del programador en Vault, provisiona su verificador SHA-256 y las claves de Resend en la Edge Function y comprueba el recorrido con un diagnóstico que no reclama mensajes. Para repetir el despliegue, usa **Validate and deploy Alchimie → Run workflow → main** con `deploy_mail=true`. Para activar y verificar una función que ya desplegaste en el mismo proyecto, usa `verify_predeployed_mail=true`. [Abrir el workflow](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml)

- **Respuesta individual.** El proceso de envío usa la dirección guardada al confirmar la respuesta y una clave de idempotencia estable de Resend. Un corte de red permite reintentar el mismo envío. Al agotarse el margen de 23 horas, un resultado incierto pasa a revisión.
- **Bienvenida y cortesía.** El formulario público prepara el mensaje en la misma transacción que registra el alta o la solicitud. Supabase lo envía por la cola de respuestas individuales. El texto y el idioma se fijan en ese momento. La fundadora puede activar y editar los modelos desde el panel. [Respuestas automáticas por formulario](administracion.md#respuestas-automáticas-por-formulario)
- **Módulos de petición.** Cada módulo publicado elige la plantilla para EN y para IT. Si tiene una plantilla para el idioma de la petición, Supabase encola una cortesía. El identificador del envío evita duplicaciones al reintentar. [Módulos de petición en el CMS](administracion.md#módulos-de-petición-en-el-cms)
- **Imágenes del dominio remitente.** En respuestas, firmas, cortesías y campañas, la URL de cada imagen de `web-media` apunta a la copia pública en `https://alchimiejourney.com/media/`. Cuando falta esa copia, el mensaje queda en cola con `media_pending`. El proceso vuelve a comprobarla antes de enviar a Resend. Para una espera prolongada, comprueba el archivo en Storage y el último despliegue de Firebase. [Publicación de fotos](administracion.md#subir-una-foto)
- **Campaña.** El worker sincroniza un segmento dedicado a cada lista usada con las suscripciones confirmadas que siguen vigentes. Comprueba las bajas en Resend y añade el enlace de cancelación antes de enviar. La cuota de contactos y segmentos depende del plan de la cuenta. Gestiona las listas desde el panel de Alchimie. [Campañas de Resend](https://resend.com/docs/api-reference/broadcasts/create-broadcast) · [Cuotas de la cuenta](https://resend.com/changelog/account-usage-api)
- **Seguimiento.** El panel registra borrador, en cola, en proceso, aceptado por Resend, fallo o revisión. Los límites temporales o errores de permisos pueden mantener el mensaje en cola para reintentarlo. La aceptación tiene un identificador de proveedor. Los datos de entrega o rebote se consultan en Resend.
- **Conciliación.** En caso de revisión, localiza el mensaje en **Emails** o el identificador de campaña en **Broadcasts** antes de iniciar otro envío. Una campaña con resultado incierto bloquea el uso de su mismo segmento hasta aclararlo. Para contactar con el soporte del proyecto, usa el identificador del mensaje y el estado. Evita copiar las direcciones o el contenido.

Una persona autorizada puede localizar los identificadores para la conciliación desde el SQL Editor de Supabase.

```sql
select id, status, outcome_detail, provider_id, broadcast_id, updated_at
from alchimie_private.mail_messages
where status in ('review', 'failed', 'processing', 'queued')
order by updated_at desc;
```

La retirada de suscripciones y la supresión de datos se atienden tanto en Supabase como en Resend. [Procedimiento de conservación](administracion.md#conservación-de-formularios)
