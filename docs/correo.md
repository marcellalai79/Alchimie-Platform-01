# Correo del panel de Alchimie

Las respuestas salen con la dirección `info@alchimiejourney.com`. Una contestación de la persona destinataria llega a ese mismo buzón de Microsoft 365 en GoDaddy. La fundadora puede consultar en el panel el historial de los mensajes que ha redactado allí. [Instrucciones para responder y preparar campañas](administracion.md#campañas-y-listas-de-distribución)

## Configuración de producción

En **GitHub → Settings → Environments → production → Environment secrets** configura lo siguiente.

| Secreto | Valor |
| --- | --- |
| `SUPABASE_DB_URL` | La conexión privada a PostgreSQL con TLS que ya usa el despliegue. |
| `RESEND_API_KEY` | Clave de Resend de tipo **Sending access** autorizada para `alchimiejourney.com`. Se usa en las respuestas individuales. |
| `RESEND_MARKETING_API_KEY` | Clave del mismo equipo de Resend con **Full access** para contactos, segmentos y campañas. Si se usa una sola clave con acceso completo, basta con guardarla en `RESEND_API_KEY`. |

Verifica el dominio remitente en **Resend → Domains**. La recepción de respuestas sigue a cargo de los registros MX actuales de GoDaddy. El navegador recibe únicamente la configuración pública de Supabase. [Claves y permisos de Resend](https://resend.com/docs/dashboard/api-keys/introduction)

## Envío y seguimiento

**Send replies and newsletter campaigns** procesa hasta 25 mensajes confirmados por ejecución en `main`. GitHub programa el workflow cada 15 minutos. Para adelantar un envío ya confirmado, selecciona **Run workflow**. Para comprobar solo la configuración y los permisos de la base, marca **Check production configuration without processing the queue**. [Abrir el workflow](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/outbound-mail.yml)

- **Respuesta individual.** El worker lee la dirección del formulario y envía el mensaje a Resend con una clave de idempotencia estable. Un corte de red permite reintentar el mismo envío. Al agotarse el margen de 23 horas, un resultado incierto pasa a revisión.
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
