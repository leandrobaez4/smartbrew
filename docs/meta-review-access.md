# Acceso temporal para la revisión de Meta

> Este documento describe el acceso temporal original y la prueba de publicación.
> La nueva revisión de automatización se prepara con
> [instagram-messaging-review.md](instagram-messaging-review.md), utilizando el
> mismo mecanismo de acceso temporal.

## Despliegue

1. Confirmar que los prerrequisitos históricos `prisma/manual/20260916_meta_review_access.sql` y `prisma/manual/20260916_review_publication.sql` ya estén aplicados. La página de revisión productiva depende de ellos.
2. Desplegar con `npm run vercel-build`. Ese comando regenera Prisma Client y ejecuta `prisma migrate deploy`; la migración registrada `20261113163000_instagram_callback_safety` se aplica durante el build, antes de que Vercel active el código nuevo. La migración bloquea y comprueba que no haya conexiones ni publicaciones de revisión legacy: si aparece alguna, aborta sin borrar nada para que se migre o elimine de forma explícita. No publicar el código por un camino que omita esa migración: OAuth y ambos callbacks dependen de sus columnas y tablas.
3. En Business Login de Instagram configurar:
   - OAuth redirect: `https://www.smartbrew.tech/api/instagram/callback`
   - Deauthorization callback: `https://www.smartbrew.tech/api/instagram/deauthorize`
   - Data deletion request: `https://www.smartbrew.tech/api/instagram/data-deletion`
   Los dos callbacks validan `signed_request` con el secreto de Instagram y no
   aceptan IDs enviados sin firma. El ID app-scoped del callback se guarda como
   HMAC separado del ID profesional usado para publicar. El HMAC deriva de
   `INSTAGRAM_TOKEN_ENCRYPTION_KEY`, no del secreto rotatorio de Meta.
4. Entrar como administrador a `/admin/instagram`, sección «Acceso exclusivo para revisión de Meta». Confirmar el destino y generar un enlace. Cada generación crea una cuenta aislada nueva; no renueva ni revoca las anteriores.
5. Copiar el enlace completo mostrado una sola vez y compartirlo exclusivamente en las instrucciones privadas de revisión de Meta. No enviarlo a logs, capturas públicas, repositorios o correo de soporte. Si se pierde, revocar ese acceso y generar otro.
6. Probar el enlace en una ventana privada. Pulsar «Entrar al portal de revisión», conectar una cuenta profesional distinta de la cuenta reservada del bot y comprobar el perfil. El hash del fragmento se quita del historial del navegador; para volver a entrar, abrir otra vez el enlace original.
7. Revocar el acceso desde «Todos los accesos» al terminar la revisión. La revocación deshabilita la cuenta, elimina el hash del enlace, las sesiones y la conexión guardada del portal. No revoca por sí misma los permisos de la app dentro de Instagram.

## Alcance y límites

El enlace es una credencial portadora aleatoria de 256 bits, reutilizable por 60 días. La base almacena únicamente SHA-256 del token. Las sesiones del portal duran como máximo 24 horas y nunca superan el vencimiento del acceso. En cada solicitud autenticada se vuelve a comprobar el vencimiento, el hash de revisión y la deshabilitación del miembro. Los accesos de revisión no pueden iniciar sesión por contraseña y no pasan por el flujo de invitación de correo de un solo uso.

«Para Meta» expresa el destino, no una comprobación de identidad: cualquiera con el enlace puede usarlo. No hay roles de administrador, bypass de permisos de Meta, ni acceso a productos, publicaciones, mensajes o eliminaciones de producción. Para accesos de revisión, OAuth solicita `instagram_business_basic` e `instagram_business_content_publish`; las invitaciones normales siguen solicitando solo Basic. Quien ya conectó la cuenta debe volver a autorizarla antes de probar publicación. La eliminación y las verificaciones de Facebook siguen fuera del alcance de este portal.

## Prueba de publicación

El revisor abre su enlace vigente y, desde «Revisión de Meta» en el dashboard, conecta/reautoriza una cuenta profesional propia para la prueba de publicación. La pantalla muestra la imagen fija `/logo.jpg` (JPEG 1024 × 1024), el texto fijo y la cuenta de destino. Al marcar la confirmación y pulsar «Publicar foto de prueba en mi Instagram», se publica contenido real en esa cuenta usando exclusivamente su token cifrado del portal. La imagen debe estar disponible públicamente por HTTPS en `INSTAGRAM_PORTAL_ORIGIN`; verificarlo después del despliegue. No se permiten URLs ni cuentas arbitrarias recibidas del cliente.

Una tabla separada, ReviewPublication, conserva un único intento por acceso: PROCESSING, PUBLISHED, FAILED o UNCERTAIN, con IDs del contenedor/media y cuenta. La clave única bloquea doble clic, solicitudes paralelas y reintentos tras timeout. El intento permanece bloqueado aunque se desconecte y reconecte la cuenta. Una prueba fallida requiere revisión del administrador; no hay botón para repetir ni desbloqueo automático. Un nuevo enlace solo debe emitirse tras comprobar el resultado externo cuando haya incertidumbre. No generar otro enlace para reintentar a ciegas.

Se valida el perfil real del token y se bloquean los IDs de producción configurados y el usuario smartbrewmrl. Se espera FINISHED y se vuelve a comprobar sesión y conexión antes de solicitar media_publish. No se mantiene una transacción abierta durante las llamadas de red. Una revocación no puede deshacer una petición externa que ya está en curso. El resultado incierto conserva el bloqueo y el ID publicado si llegó a recibirse. Revocar el portal no elimina la foto remota; el revisor puede retirarla manualmente desde Instagram.

Para verificar el despliegue, usar un acceso de revisión distinto del enlace entregado a Meta, así no se consume su único intento. Confirmar en una cuenta de prueba propia el resultado publicado y conservar el enlace de Meta sin usar para esa prueba.

La solicitud de App Review debe incluir solamente `instagram_business_basic` e
`instagram_business_content_publish`. No incluir mensajes, comentarios,
eliminación, permisos de páginas ni los permisos heredados de Facebook Login en
esta entrega. El video debe mostrar el OAuth completo, la cuenta conectada, la
confirmación explícita, el ID devuelto y la publicación visible en Instagram.

Una cuenta de revisión tiene una conexión compartida entre sus sesiones. No repartir un mismo enlace a organizaciones diferentes. Los datos de una conexión vencida se conservan hasta desconectar o revocar; el vencimiento bloquea acceso pero no es un proceso automático de borrado.

Los callbacks usan el `issued_at` firmado y una marca monotónica para que un
reintento antiguo no borre una autorización posterior. La eliminación conserva
solo un HMAC del sujeto app-scoped y un comprobante técnico sin ID de Instagram
en claro; el comprobante mantiene accesible el estado aun si rota el secreto de
Meta. No se registra el código de confirmación completo.

No se generan tokens de producción ni se envían invitaciones a Meta al desplegar.
La migración registrada se aplica durante el build, antes de activar el código.
La creación del enlace se hace después del despliegue desde el administrador
autenticado.
