# Revisión de Instagram — Basic + Content Publish

> Esta guía corresponde a la revisión de publicación de fotografías. Para la
> nueva solicitud de automatización multicliente, utilizar
> [instagram-messaging-review.md](instagram-messaging-review.md).

No enviar hasta desplegar y probar el flujo real. Esta solicitud debe incluir
únicamente:

- `instagram_business_basic`
- `instagram_business_content_publish`

No incluir mensajes, comentarios, eliminación, anuncios, permisos de páginas ni
los permisos heredados de Facebook Login. La publicación de revisión usa Instagram
Business Login y el token OAuth de la cuenta profesional conectada al portal; no
usa un token de usuario del sistema ni las variables de publicación del bot.

## Texto general para App Review

> SmartBrew is a private web application that allows businesses to prepare and
> publish product recommendation photos to their own Instagram professional
> account. The business user connects the account through Instagram Login,
> reviews the destination account, image, caption and hashtags, explicitly
> confirms the action, and clicks Publish. SmartBrew never publishes
> automatically. This submission does not request messaging, comments, ads, or
> content deletion permissions.

## `instagram_business_basic`

> SmartBrew uses instagram_business_basic to retrieve the connected Instagram
> professional account's user ID and username after the account owner completes
> Instagram OAuth. SmartBrew displays both values so the user can verify the
> exact destination account before publishing and can refresh the profile
> information. SmartBrew never asks for or receives the user's Instagram
> password.

## `instagram_business_content_publish`

> SmartBrew uses instagram_business_content_publish to publish an organic feed
> photo that the connected business user previews and explicitly approves inside
> SmartBrew. After confirmation, our backend sends POST /{IG_USER_ID}/media with
> the public HTTPS image URL and the displayed caption and hashtags, waits for
> the media container to finish processing, and sends POST
> /{IG_USER_ID}/media_publish. SmartBrew displays the returned media ID, and the
> published post can then be verified in the user's native Instagram feed. The
> API calls are performed server-side, but the access token is obtained through
> the account owner's Instagram OAuth flow; it is not a Meta Business Manager
> system-user token.

## Instrucciones privadas para el revisor

> 1. Open the private review URL supplied below and select “Enter the review
> portal.”
> 2. Select “Connect Instagram” and authorize a professional Instagram account
> using the official Instagram Login screen.
> 3. Grant instagram_business_basic and instagram_business_content_publish.
> 4. Back in SmartBrew, verify the displayed username and Instagram user ID.
> 5. Review the test image, caption, hashtags and destination account.
> 6. Check the explicit confirmation box and select “Publish test photo to my
> Instagram.”
> 7. Wait for the PUBLISHED result and Media ID.
> 8. Open the connected Instagram profile and verify the new post.
> The review access permits one publishing attempt to prevent duplicate posts.

Para credenciales de SmartBrew:

> No username or password is required. The private review URL is the temporary
> isolated SmartBrew credential. The reviewer signs into their own Instagram
> professional account only through Instagram's official authorization screen.
> SmartBrew never receives those Instagram credentials.

El enlace privado se entrega solo en el campo privado de revisión de Meta. No
ponerlo en notas públicas, capturas, repositorios ni correos.

## Guion de grabación (2–3 minutos)

1. Placa: “SmartBrew — instagram_business_basic and
   instagram_business_content_publish App Review”.
2. Abrir un acceso temporal distinto del que se entregará al revisor y entrar al
   portal.
3. Mostrar el estado desconectado y pulsar “Conectar Instagram”.
4. Mostrar el flujo oficial completo de Instagram Login y el consentimiento de
   ambos permisos. Ocultar contraseña y 2FA, sin cortar la autorización.
5. De regreso en SmartBrew, mostrar `username` e ID y pulsar “Actualizar perfil”.
6. Mostrar cuenta de destino, imagen, caption, hashtags y confirmación explícita.
7. Marcar la casilla y publicar una sola vez.
8. Mostrar estado `PUBLISHED` e ID de contenido multimedia.
9. Abrir el perfil conectado en Instagram y mostrar la nueva publicación.

Si la interfaz de SmartBrew está en español, agregar subtítulos en inglés. No
mostrar el fragmento del enlace privado, códigos OAuth, tokens, contraseñas ni 2FA.

## Lista previa al envío

- Confirmar que el despliegue ejecutó la migración Prisma
  `20261113163000_instagram_callback_safety` antes de activar el código. El
  `vercel-build` del repositorio respeta ese orden y aborta sin borrar si detecta
  conexiones o publicaciones de revisión legacy.
- Desplegar los callbacks y configurar en Meta:
  - `https://www.smartbrew.tech/api/instagram/callback`
  - `https://www.smartbrew.tech/api/instagram/deauthorize`
  - `https://www.smartbrew.tech/api/instagram/data-deletion`
- Confirmar las migraciones de acceso, publicación de revisión, sujeto
  app-scoped y comprobantes de eliminación.
- Probar con una cuenta profesional propia y un acceso temporal de prueba.
- Confirmar en una prueba real y temporal que el callback app-scoped desconecta
  la misma cuenta que `/me` mostró, sin registrar ni exponer ninguno de los dos
  IDs. Probar también que el enlace de eliminación muestra “Solicitud
  completada”.
- Confirmar que `/logo.jpg` es público por HTTPS y que el resultado aparece en el
  feed nativo.
- Generar un segundo enlace intacto para Meta después de completar la prueba.
- Subir el video completo y revisar personalmente texto, términos y declaración
  de tratamiento de datos antes de enviar.

Referencias oficiales: [Business Login for Instagram](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login),
[Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing)
y [Data Deletion Request Callback](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback).
