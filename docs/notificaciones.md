# Avisos opcionales de formularios por correo

La fundadora atiende los formularios en la bandeja del panel. Esta guía describe el servicio opcional para recibir también una copia por correo. [Bandeja de solicitudes](administracion.md)

Cada nueva solicitud que acepta `public.submit_enquiry` guarda una entrada en `alchimie_private.form_notifications` dentro de la misma transacción. La clave es el identificador de la acción del visitante. Incluye la consulta de The Conversation, las solicitudes de Offers, las listas de espera y las suscripciones. Un envío a un receptor personalizado configurado fuera de Supabase requiere que ese receptor gestione su propia entrega. Los registros anteriores a la migración quedan disponibles en Supabase para que la fundadora decida cuáles requieren seguimiento.

## Activación

1. El buzón de destino es `info@alchimiejourney.com`. Verificar el dominio del remitente en Resend y generar una clave con permiso de envío para ese dominio.
2. En **GitHub → Settings → Environments → production** configurar los siguientes valores. El sitio público solo necesita su conexión pública de Supabase.

   | Tipo | Nombre | Origen |
   | --- | --- | --- |
   | Secret | `SUPABASE_DB_URL` | URI del Session pooler de producción con TLS. Se reutiliza el secreto de migraciones. |
   | Secret | `RESEND_API_KEY` | Clave de envío del dominio verificado en Resend. |
   | Secret | `FOUNDER_INBOX` | Opcional. Sustituye el destino predeterminado `info@alchimiejourney.com` si la fundadora indica otro buzón. |
   | Variable | `FORM_NOTIFICATION_FROM` | Dirección remitente del dominio verificado en Resend. |

3. Una vez desplegadas las migraciones, crear **Settings → Secrets and variables → Actions → Variables → New repository variable**, `FORM_NOTIFICATIONS_ENABLED` con valor `true`. La condición que inicia el trabajo lee esta variable del **repositorio**. Al activarla se procesarán todas las solicitudes pendientes creadas después de aplicar la migración.
4. Enviar una solicitud ficticia desde cada formulario público, incluidas las dos ubicaciones del boletín. Seleccionar **Actions → Notify founder of form submissions → Run workflow → main** o esperar la ejecución programada. Verificar con la fundadora la referencia, los campos y el idioma en el mensaje recibido. Comprobar la carpeta de correo no deseado si el proveedor registra la entrega y el mensaje no aparece.

El workflow `.github/workflows/form-notifications.yml` ejecuta `services/notifications/notify-founder.cjs` dos veces por hora y procesa hasta 25 avisos por ejecución. GitHub puede demorar el inicio. La frecuencia y las cuotas de Actions y Resend determinan el volumen disponible. El primer fallo interrumpe el lote y la siguiente ejecución retoma los pendientes. El estado `accepted_at` registra la aceptación de Resend. El seguimiento de entrega o rebote se consulta en Resend mediante `provider_id`. La recepción real se verifica en el buzón.

## Recuperar una notificación pendiente

Consultar las referencias afectadas en el SQL Editor de Supabase con acceso administrativo.

```sql
select request_id, first_attempt_at, last_attempt_at
from alchimie_private.form_notifications
where accepted_at is null
order by first_attempt_at nulls first;
```

Ante un fallo temporal, corregir la causa y volver a ejecutar el workflow. El proceso reserva una solicitud durante diez minutos y conserva la misma clave en cada intento. Mantener el remitente, el destino y el formato del mensaje estables mientras haya envíos de resultado incierto. El asunto incluye el identificador para conciliar cada intento. Tras 23 horas desde el primer intento, el sistema conserva el aviso pendiente y pide revisión en Actions. Resend conserva las claves de idempotencia durante 24 horas. [Idempotencia en Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)

Para conciliar una referencia caducada, buscarla en los mensajes del proveedor y del buzón. Si Resend la aceptó, registrar su identificador de mensaje y fecha de aceptación en `provider_id` y `accepted_at` de esa fila. Si se confirma que el proveedor nunca aceptó el mensaje, poner `first_attempt_at` y `last_attempt_at` a `NULL` solo en esa fila pendiente y ejecutar de nuevo. Si el resultado sigue siendo incierto, conservar la fila pendiente. Un rebote requiere corregir el problema de entrega antes de acordar el reenvío.

## Prueba sin envío de correo

En una base de pruebas vacía con los roles y las migraciones del proyecto, ejecutar el siguiente comando. La prueba crea registros ficticios y usa un receptor simulado en el proceso. El workflow de validación la ejecuta contra su PostgreSQL temporal.

```sh
NOTIFICATION_TEST_DATABASE="$TEST_DATABASE_URL" node --test tests/notifications.integration.cjs
```
