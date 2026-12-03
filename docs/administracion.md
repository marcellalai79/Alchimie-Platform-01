# Administración de Alchimie

Abre [el panel privado](https://back.alchimiejourney.com/) y entra con tu cuenta de administración. Para el primer acceso, abre el correo de invitación y elige una contraseña. Si el enlace ya se usó o caducó, selecciona **Set or reset your password / Imposta o reimposta la password** en el panel para solicitar otro. Puedes cambiar entre inglés e italiano. Al recargar el panel tendrás que volver a iniciar sesión.

## Peticiones y catálogo

En **Form submissions / Richieste dai moduli**, las peticiones de los formularios aparecen por fecha, con las más recientes primero. Abre una petición para ver su contenido, oferta, idioma y consentimiento. La bandeja se alimenta directamente de los envíos guardados en Supabase y funciona aunque el servicio de avisos por correo esté pendiente de configuración.

En **Catalogue / Catalogo**, crea una ficha como borrador y complétala con la ubicación, la descripción y la nota de la fundadora en inglés e italiano. Para publicarla, indica el enlace HTTPS de la propiedad y confirma su acuerdo. Puedes editarla después, volverla a borrador o eliminarla con confirmación. Si otra persona ha editado la ficha, vuelve a cargar la versión actual antes de aplicar tus cambios.

Las fichas publicadas aparecen en [el catálogo de la web](https://alchimiejourney.com/catalog/) sin un despliegue. La cabecera de las páginas públicas muestra el enlace al catálogo cuando hay al menos una ficha publicada.

### Subir una foto

En la ficha, selecciona **Upload a public photo / Carica una foto pubblica**. Elige un JPG, PNG o WebP de hasta 5 MiB. El panel lo sube a Supabase Storage y rellena la URL que tendrá en la web. Puedes guardar el borrador inmediatamente. Para publicarlo con esa foto, espera a que el panel compruebe que la imagen ya abre en Firebase.

El contenedor `web-media` está dedicado a fotos destinadas al público. Subir una foto la hace accesible por enlace, incluso si su ficha sigue como borrador. También puedes añadir fotos desde **Supabase → Storage → Files → web-media**. Cada ruta corresponde a `https://alchimiejourney.com/media/<ruta>`. Eliminar un archivo desde Supabase lo retirará de la web en la siguiente sincronización; cambia antes las fichas que lo utilicen.

GitHub comprueba si hay cambios dos veces por hora. Para adelantar la comprobación, abre [Sync Supabase photos to Firebase](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/sync-web-media.yml) y pulsa **Run workflow** en `main`. Si hay cambios, sigue la publicación en [Validate and deploy Alchimie](https://github.com/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml).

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

Ejecuta `node scripts/build-hosting.mjs` para generar la web y el panel. Para abrir solo el panel local, usa `python3 -m http.server 8081 --bind 127.0.0.1 --directory dist/admin`. Para probar el acceso y los datos proporciona al proceso de compilación la URL y la clave publicable de un proyecto de pruebas con las migraciones aplicadas.

GitHub Actions aplica primero las migraciones y después despliega ambos sitios de Firebase. El destino `public` usa `dist/hosting` y el destino `admin` usa `dist/admin`. El DNS de GoDaddy tiene un CNAME de `back` a `alchimie-platform-back.web.app`.
