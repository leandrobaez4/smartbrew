# SmartBrew Flow — MVP de automatización de Instagram

## Alcance

El dashboard de clientes está en `https://flow.smartbrew.tech`. El registro
público está en `/portal/signup` y el inicio de sesión en `/portal/login`.
Cada negocio confirma su correo mediante un enlace de 30 minutos, elige su contraseña y crea un espacio independiente. Las invitaciones
de equipo y el acceso temporal de revisión siguen sus propios recorridos.
La conexión de una cuenta profesional y las automatizaciones de Instagram
dependen de los permisos de Meta. Para cuentas habilitadas, el negocio autoriza
su cuenta, habilita la recepción de eventos y
configura reglas independientes por palabra clave o frase. La automatización
responde cuando alguien envía un DM o comenta una publicación propia con una
coincidencia exacta o una variante reconocida de la regla. Por ejemplo, `info`
reconoce `Info por favor`, abreviaturas como `inf` e `infs`, variantes con
letras repetidas como `infooooo`, errores de escritura como `ifno` y consultas
como `quiero saber más` o `¿cómo funciona?`.
Las coincidencias exactas tienen prioridad, incluso cuando su regla está
pausada. Las menciones incidentales y las solicitudes negativas no activan una
regla por variante. El reconocimiento se realiza localmente, con un diccionario
de expresiones frecuentes.
El negocio puede pausar las reglas y responder manualmente a DMs entrantes
elegibles desde la actividad del portal. El historial identifica la cuenta,
estado y resultado de cada envío.

Para ofrecerlo a terceros se requiere acceso avanzado de Instagram Login:

- `instagram_business_basic`
- `instagram_business_manage_messages`
- `instagram_business_manage_comments`

La revisión anterior también tenía `instagram_business_content_publish`. La
prueba de publicación sigue disponible por separado para uso de revisión, pero
si el objetivo de esta entrega es exclusivamente automatización de mensajes y
comentarios, retirar ese permiso del borrador antes de enviar. No solicitar los
permisos heredados de Facebook Login para esta integración.

## Configuración y despliegue

Antes de publicar, verificar en una base de pruebas las migraciones pendientes
y realizar un backup de producción. La migración previa
`20261113163000_instagram_callback_safety` tiene una barrera ante registros
legacy: si existen conexiones o publicaciones de revisión previas, resolver el
backfill de los sujetos app-scoped sin eliminar datos por sorpresa. El build de
Vercel ejecuta las migraciones antes de activar el código.

Si Prisma devuelve P3015 en un checkout local, comprobar si quedaron directorios
de migraciones históricas vacíos que no existen en Git. La prueba del MVP debe
hacerse sobre los archivos SQL registrados, sin inventar migraciones previas o
alterar el historial de la base de producción.

Completar en Meta Business Login for Instagram los ajustes siguientes:

- OAuth redirects: `https://www.smartbrew.tech/api/instagram/callback` y
  `https://flow.smartbrew.tech/api/instagram/callback`
- Deauthorization callback: `https://www.smartbrew.tech/api/instagram/deauthorize`
- Data deletion callback: `https://www.smartbrew.tech/api/instagram/data-deletion`
- Webhook Instagram: `https://www.smartbrew.tech/api/webhooks/instagram`
  con los campos `messages` y `comments`.

Configurar `INSTAGRAM_OAUTH_CLIENT_ID`, `INSTAGRAM_OAUTH_CLIENT_SECRET`,
`INSTAGRAM_PORTAL_ORIGIN`, `INSTAGRAM_FLOW_ORIGIN=https://flow.smartbrew.tech`,
`INSTAGRAM_OAUTH_API_VERSION` (versión soportada),
`INSTAGRAM_TOKEN_ENCRYPTION_KEY`, `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`,
`INSTAGRAM_WEBHOOK_APP_SECRET` (secreto con que Meta firma el webhook),
`QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`,
`APP_URL` (HTTPS) y `CRON_SECRET` para el cron de mantenimiento. Verificar
que `SESSION_SECRET`, `RESEND_API_KEY` y `PORTAL_EMAIL_FROM` ya estén configurados
para las invitaciones y la confirmación del registro público. Los valores secretos se cargan en el gestor de secretos.
No cambiar las credenciales del bot privado sin verificar su integración.
El consumidor anterior del bot también exige las dos claves de firma de QStash,
una URL HTTPS y eventos que identifiquen su cuenta reservada. Dejar que terminen
las tareas de la cola anterior antes del despliegue: los trabajos antiguos sin
identificador de cuenta se rechazan. El simulador administrativo solo valida la
estructura; no envía mensajes ni crea tareas de producción.
El mantenimiento periódico renueva tokens vigentes próximos a vencer, elimina
eventos antiguos (30 días), desactiva conexiones vencidas y recupera eventos
pendientes. Ante un envío sin resultado confirmado, se registra incertidumbre y
no se repite la petición a Meta. Verificar que el cron esté activo tras desplegar.

La cuenta propia de SmartBrew se administra desde `/admin/instagram`. Una
autorización inicial de Instagram Login habilita mensajes, comentarios y
publicaciones para el ID reservado en `INSTAGRAM_ACCOUNT_ID`. El token se guarda
cifrado y el cron diario lo renueva cuando quedan 14 días de vigencia. El bot y
las publicaciones consultan esa credencial; la cuenta sigue reservada para el
administrador. Si vence o se revoca, el panel indica que hay que autorizarla
otra vez. La firma de imágenes tiene su propia clave estable, independiente de
las renovaciones del token.

Crear dos cuentas independientes mediante el registro público o las invitaciones
administradas desde `/admin/instagram`. Completar el alta y conectar dos cuentas
profesionales propias diferentes de la cuenta reservada del bot. Para pruebas
antes de Advanced Access, asignar los roles de prueba correspondientes en Meta
a las cuentas que autoricen la aplicación.

## Evidencia y pruebas antes de enviar

1. En Configuración, conectar ambas cuentas, comprobar el nombre de usuario y
   el ID de la cuenta. En Automatizaciones, habilitar la recepción de mensajes
   y comentarios.
2. Configurar una regla de DM con la palabra clave `info` en los dos negocios y
   respuestas distintas. Desde una tercera cuenta, enviar `Info por favor` como
   DM a cada uno; cotejar el texto recibido en Instagram y el ID de mensaje en
   cada portal. Comprobar también la prioridad de una regla exacta frente a una
   variante y que una solicitud negativa o incidental no dispare el envío.
3. Configurar una regla de comentarios con `info`, una respuesta privada y,
   si se activa, una confirmación pública. Comentar `Info por favor` en una publicación
   propia de la cuenta de prueba. Abrir el DM (puede estar en Solicitudes) y la
   publicación para verificar el resultado. Un comentario debe recibir solo una
   respuesta privada. Los comentarios sin coincidencia no disparan envíos.
4. Enviar un DM sin coincidencia y responderlo manualmente desde el portal;
   mostrar la acción de enviar y el mismo mensaje en Instagram, de acuerdo con
   la observación explícita del revisor anterior.
5. Pausar la automatización y comprobar que el DM nuevo no genera una respuesta
   automática. Probar mensajes repetidos/anulados, cuenta desconectada, token
   vencido, qué pasa si se cambia la cuenta y que ningún cliente vea mensajes ni
   reglas de otro. Validar revocación y eliminación de datos con una cuenta de
   prueba y comprobar que sus reglas y eventos desaparecen.
6. Confirmar que los filtros de firma Meta y QStash están operativos, que los
   mensajes de prueba no contienen secretos, y que el bot propio de SmartBrew
   continúa recibiendo únicamente los eventos de su cuenta.

La prueba de integración del repositorio puede ejecutarse en una base PostgreSQL
local descartable cuyo nombre termine en `_test`, con el esquema ya migrado.
Ejecutar `INSTAGRAM_MVP_TEST_DATABASE_URL=... npm test -- src/lib/instagram-automation.integration.test.ts`.
Usa dos clientes ficticios, verifica aislamiento y concurrencia, y simula los
envíos a Meta y QStash. La prueba automatizada no reemplaza la verificación de
entrega real en Instagram.

Para el screencast, mostrar el login del portal, la conexión OAuth y el
consentimiento, el nombre de cuenta, el estado de suscripción, la creación y
activación de cada regla, la interacción entrante en el Instagram nativo y su
respuesta, la actividad y el ID devuelto. Mostrar por separado la respuesta
manual desde el portal. Agregar subtítulos en inglés, ocultar credenciales,
URLs privadas y tokens. Usar un acceso de prueba diferente al del revisor.

## Borrador de descripción en inglés por permiso

Completar estas descripciones con las acciones reales y el video verificado
antes de enviarlas. Declarar el tratamiento de datos conforme al despliegue.

**Basic:** SmartBrew allows businesses to connect their professional
Instagram account through Instagram Login. We use the authorized account ID
and username to show the business which account they connected and to identify
the correct account for rules, incoming events and replies. Each business sees
its own account and manages its own automation.

**Manage Messages:** SmartBrew allows a connected business to configure keyword
replies to incoming Instagram direct messages, including recognized variants of
common requests, and to respond manually to an
eligible incoming direct message from the portal. The business enables or pauses
automation and can see the status of the reply. The integration responds to
user-initiated interactions within the applicable messaging window. The portal
does not initiate unsolicited conversations or send bulk messages.

**Manage Comments:** SmartBrew lets the business set a comment keyword and a
private reply for its own Instagram posts. When a person's comment matches the
configured keyword or a recognized request variant, the service sends one private
response to that comment and
optionally acknowledges it publicly, as enabled by the business. A subsequent
direct message is possible only after the person initiates or continues the
conversation within the applicable messaging window.

## Acceso al revisor

Crear desde el administrador un enlace temporal exclusivo después de probar el
flujo real. Compartirlo únicamente en las instrucciones privadas de Meta junto
con los pasos del video. Comprobar que el acceso reproduzca los pasos y permita
autorizar una cuenta de prueba elegible; no compartir contraseñas de Instagram
ni credenciales de producción.

Referencias oficiales: [App Review](https://developers.facebook.com/documentation/instagram-platform/app-review),
[Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login),
[Send Messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api),
[Private Replies](https://developers.facebook.com/documentation/instagram-platform/private-replies).
