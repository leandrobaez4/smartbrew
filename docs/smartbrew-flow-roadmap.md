# SmartBrew Flow — Roadmap de producto

## Objetivo

Construir una plataforma propia de automatización de conversaciones para negocios y creadores, empezando por Instagram. El producto tendrá un sitio institucional en [flow.smartbrew.tech](https://flow.smartbrew.tech), un dashboard de clientes y un motor de flujos con CRM, atención humana e inteligencia artificial. La experiencia funcional de Manychat sirve como referencia para priorizar capacidades.

El desarrollo se organiza por etapas. El sitio institucional está publicado; los espacios de trabajo, contactos e Inbox son el siguiente bloque de desarrollo. La aprobación de Meta avanza en paralelo con el producto. El modelo de negocio, los precios y las modalidades de contratación se definirán en una etapa posterior.

## Cómo seguir el checklist

- `[x]` significa que la capacidad existe en el código. Las comprobaciones en producción, con cuentas reales o por parte de Meta tienen sus propios ítems.
- `[ ]` significa que queda trabajo de implementación, validación o decisión.
- **P0** identifica las capacidades esenciales para lanzar el producto de Instagram; **P1**, las que amplían el producto; **P2**, las expansiones a evaluar posteriormente.
- Para cerrar una etapa, comprobar el recorrido completo desde la interfaz, las pruebas correspondientes, el aislamiento entre negocios y, cuando corresponda, el funcionamiento desplegado.

## Base disponible

Estado inicial confirmado sobre el commit `e40c0a1`, publicado en Vercel.

- [x] Dashboard de clientes con identidad SmartBrew Flow y subdominio HTTPS.
- [x] Acceso de clientes por invitación, activación de cuenta y sesión independiente.
- [x] Conexión OAuth oficial de Instagram Business/Creator, token cifrado, desvinculación y renovación automática de credenciales vigentes.
- [x] URL OAuth de Flow registrada en Meta junto con la URL existente de SmartBrew; configuración de Production en Vercel.
- [x] Configuración por cliente y una cuenta profesional por miembro, con aislamiento de credenciales, reglas y eventos.
- [x] Reglas de DM por palabras o frases, con activación, pausa, edición y eliminación.
- [x] Comentario en una publicación propia que dispara un DM; respuesta pública opcional.
- [x] Reconocimiento local de solicitudes frecuentes y variantes como `Info por favor`, `inf`, `infs` e `infooooo`.
- [x] Respuesta manual a un DM elegible desde Actividad.
- [x] Registro de eventos, filtros y métricas agregadas de los últimos 30 días.
- [x] Procesamiento de webhooks firmados, deduplicación, cola QStash y recuperación de trabajos pendientes; renovación y limpieza periódica mediante cron.
- [x] Revocación y eliminación de datos, acceso temporal aislado para el revisor de Meta.
- [x] Bot propio de SmartBrew separado de los clientes, con identificación del producto y envío de su enlace. La generalización a cada negocio forma parte del roadmap.
- [x] Build de producción del dashboard verificado. Pruebas de TypeScript y 963 pruebas automatizadas aprobadas en la entrega inicial; revisión de las pantallas autenticadas con datos sintéticos.
- [ ] Validar el recorrido íntegro de cada cliente con cuentas profesionales reales: invitación, OAuth, recepción, respuesta automática, respuesta manual, renovación, revocación y eliminación.
- [ ] Confirmar el acceso avanzado y la elegibilidad comercial de terceros en Meta (etapa 2).

## 1. Sitio institucional y entrada al producto · P0 · Completado

- [x] Implementar la portada institucional en la raíz de `https://flow.smartbrew.tech/`, con identidad visual propia coherente con el dashboard.
- [x] Comunicar el beneficio, el funcionamiento de comentario a DM y las automatizaciones de mensajes privados con ejemplos claros.
- [x] Incorporar navegación, casos de uso, preguntas frecuentes, política de privacidad y llamada a iniciar sesión.
- [x] Mantener la activación por invitación, el acceso de clientes y el acceso temporal del revisor desde sus rutas existentes.
- [x] Definir metadatos propios del sitio público y evitar indexación del dashboard y el acceso privado.
- [x] Verificar diseño adaptable y navegación en escritorio y móvil (390 px), y el formulario de invitación en un entorno local aislado.
- [x] Validar el subdominio, la portada, el acceso al login y el regreso al sitio en producción. Vercel confirmó el despliegue `2fa8c07`; seis pruebas de routing cubren el host de Flow, el dominio principal y las rutas de acceso y callback.

**Criterio de aceptación.** Una persona sin sesión entiende qué ofrece Flow desde la portada, un cliente existente accede al dashboard y un cliente invitado activa su cuenta. Las rutas OAuth funcionan desde el mismo dominio en el que se inició la sesión.

## 2. Revisión y habilitación de Meta · P0 · En paralelo

- [x] Verificar en el panel de Meta el estado actual de cada permiso: los tres (`instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`) figuran rechazados en la revisión anterior. Existe una solicitud sin enviar con Basic, Messages y Content Publish; falta incluir Comments para este caso de uso.
- [x] Comprobar la verificación empresarial: el panel muestra SmartBrew como negocio verificado.
- [ ] Confirmar los requisitos y estado de acceso de proveedor tecnológico que correspondan a SmartBrew.
- [ ] Confirmar que las URLs de redirección, webhooks de mensajes/comentarios, desautorización y eliminación de datos siguen configuradas y operativas.
- [ ] Crear dos accesos de prueba independientes; conectar dos cuentas profesionales distintas con los roles de prueba correspondientes y configurar respuestas diferentes.
- [ ] Demostrar en ambas cuentas los DMs automáticos, las respuestas privadas a comentarios, las respuestas públicas (si se habilitan) y una respuesta manual desde Flow.
- [ ] Probar errores de escritura, solicitudes negativas, pausa, duplicados, mensajes anulados, revocación, caducidad de token y eliminación de datos; verificar aislamiento entre clientes.
- [ ] Preparar evidencias reales de las funciones solicitadas y el video de revisión siguiendo la guía de grabación de Meta. La devolución anterior cuestionó la necesidad de Basic; para Messages y Comments, indicó que la grabación no mostraba el caso completo. En Messages pidió mostrar cuenta seleccionada, envío manual desde la interfaz y el mismo mensaje recibido en Instagram. Mostrar también OAuth, creación de regla y comentario→DM en el cliente nativo.
- [ ] Generar un enlace exclusivo para el revisor, verificar su acceso y documentar los pasos de prueba.
- [ ] Ajustar el borrador de revisión al alcance de automatización (Basic, Messages, Comments), completar las declaraciones sobre tratamiento de datos y enviar cuando estén verificadas todas las evidencias.
- [ ] Comprobar la aprobación de los permisos y probar la conexión de una cuenta real sin rol de prueba en la app.

**Criterio de aceptación.** Dos negocios independientes pueden automatizar su cuenta con los permisos habilitados para terceros. La aprobación se registra por permiso y se comprueba con una cuenta externa.

Procedimiento de revisión existente: [instagram-messaging-review.md](instagram-messaging-review.md). Referencias oficiales: [Meta App Review](https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction/) y [Tech Providers](https://developers.facebook.com/docs/development/release/tech-providers/).

## 3. Espacios de trabajo y equipos · P0

- [ ] Separar la identidad del usuario, el negocio y sus conexiones con un modelo de espacio de trabajo y membresías.
- [ ] Migrar cada acceso actual, incluidos los accesos de revisión, a su propio negocio, manteniendo cuentas de Instagram, reglas, datos vigentes e invitaciones. Conservar el identificador `memberId` original como dato asociado autenticado (AAD) de cada token cifrado o realizar una migración explícita de su cifrado; la identidad del operador que usa la conexión no debe determinar ese AAD.
- [ ] Dividir la migración en ampliación, backfill, adopción del nuevo modelo y retirada de columnas antiguas cuando dejen de utilizarse (expand/contract). Vercel aplica migraciones antes de activar el código nuevo, por lo que cada paso debe ser compatible con la versión aún activa.
- [ ] Incorporar propietario, administrador y agente con permisos por acción; agregar editor y lector según necesidades de los equipos.
- [ ] Invitar, revocar y administrar miembros de cada negocio desde Configuración, sin invalidar la conexión de Instagram al gestionar colaboradores.
- [ ] Permitir seleccionar el espacio de trabajo cuando un usuario participe en varios negocios.
- [ ] Aplicar autorización por espacio de trabajo en consultas, acciones, callbacks, colas y tareas programadas.
- [ ] Probar migración de datos, invitaciones, concurrencia, revocación de acceso, transferencias autorizadas y aislamiento entre negocios y roles.

**Criterio de aceptación.** El propietario puede invitar a un colaborador y gestionar un negocio desde varias sesiones; cada miembro accede únicamente a los negocios y acciones que tiene autorizados.

## 4. Contactos e Inbox · P0

- [ ] Crear un contacto persistente por identidad de Instagram dentro de cada cuenta profesional y negocio, con unicidad por conexión e identificador scoped de Instagram. Asociar eventos históricos solo cuando haya un identificador disponible; comprobar la equivalencia de las identidades de comentario y DM antes de fusionarlas.
- [ ] Crear conversaciones y mensajes de entrada/salida, con marcas de tiempo, canal, estado del envío y origen (automatización u operador).
- [ ] Relacionar comentarios de publicaciones y sus respuestas privadas con la conversación que corresponda. Registrar el momento en que el usuario inicia o continúa una conversación mediante una interacción válida; el comentario por sí solo no habilita el envío de la secuencia de DMs.
- [ ] Registrar la última interacción elegible y el estado de la ventana de mensajería, con consentimiento por canal cuando aplique.
- [ ] Implementar un Inbox con lista paginada de conversaciones, historial, búsqueda, estados abierta/cerrada, sin leer y filtros.
- [ ] Implementar respuestas manuales en la conversación, actualización de mensajes entrantes y estados de entrega según lo que informe la API.
- [ ] Agregar etiquetas, campos personalizados, variables y notas; gestionar segmentos y búsquedas de contactos por atributos.
- [ ] Incorporar asignación de conversaciones y pausa/reanudación de automatizaciones por contacto para atención humana.
- [ ] Agregar descarga, eliminación y baja de contactos; extender la revocación y eliminación de datos de Meta a los nuevos modelos.
- [ ] Preservar la idempotencia de mensajes, el tratamiento de generaciones de autorización y la retención actual de 30 días de los eventos. Definir la retención de los nuevos datos de mensajes/contactos conforme al uso documentado, sin intentar recuperar eventos ya eliminados.

**Criterio de aceptación.** Cuando una persona envía varios DMs, el cliente ve una conversación con historial, ficha del contacto y ventana de respuesta; un agente puede tomar control sin que el flujo envíe mensajes simultáneos.

## 5. Motor de flujos conversacionales · P0

- [ ] Diseñar modelos de automatización, disparador, versión publicada, ejecución y paso, asociados al espacio de trabajo.
- [ ] Migrar las reglas actuales a automatizaciones de un paso conservando su respuesta, prioridad, estado y comportamiento de coincidencias.
- [ ] Implementar un ejecutor persistente que procese nodos de manera ordenada, se detenga ante la espera de una respuesta y reanude con el evento adecuado.
- [ ] Agregar nodos de mensaje de texto, enlaces, botones y respuestas rápidas, respetando los formatos disponibles de Instagram.
- [ ] Agregar captura de respuesta, validación de email/teléfono y almacenamiento en campos del contacto.
- [ ] Agregar condiciones, ramas y acciones sobre etiquetas, campos, variables, asignación y cierre de conversaciones.
- [ ] Incorporar esperas y reanudaciones con QStash, verificando vigencia, consentimiento, control humano y ventana de mensajería antes de cada envío.
- [ ] Versionar flujos publicados y separar borrador/activo/pausado; conservar la versión utilizada por las ejecuciones en curso.
- [ ] Validar el grafo al publicar, incluyendo nodos inaccesibles, conexiones faltantes y ciclos sin límite.
- [ ] Verificar deduplicación, concurrencia, reintentos y recuperación, evitando envíos repetidos cuando Meta no confirma el resultado.
- [ ] Registrar errores, contexto de ejecución y resultado por paso para investigar problemas desde el dashboard.

**Criterio de aceptación.** Un contacto comenta `info`, recibe una respuesta privada, interactúa para abrir la conversación, selecciona una opción y continúa por la rama correspondiente hasta recibir un enlace o ser derivado a un operador. Una recarga, un reintento de la cola o una edición posterior del flujo no generan duplicados ni alteran indebidamente la ejecución en curso.

## 6. Constructor y automatizaciones de Instagram · P0/P1

- [ ] Crear pantalla de automatizaciones con nombre, búsqueda, estado, última modificación, edición, duplicación y archivado.
- [ ] Crear asistente rápido para configurar comentario a DM y respuestas frecuentes a mensajes privados (P0).
- [ ] Incorporar un editor visual propio para añadir, conectar, editar y eliminar nodos; mostrar configuración del paso seleccionado, errores de validación y vista previa (P0).
- [ ] Incluir gestión de borradores y publicación, pausa, pruebas con datos simulados y pruebas controladas en Instagram (P0).
- [ ] Permitir seleccionar post/reel propio específico, todos o el próximo publicado para el disparador de comentarios (P0).
- [ ] Agregar coincidencia exacta, contiene, palabra completa, exclusiones, prioridad y respuesta de respaldo sin coincidencias (P0).
- [ ] Incorporar plantillas reutilizables para consultas de precio, envío de links, captación de leads, preguntas frecuentes y derivación humana (P0).
- [ ] Agregar disparadores de historias, menciones y enlaces de campaña; validar individualmente contrato API, tipos de webhook y disponibilidad (P1).
- [ ] Evaluar comentarios de Live, interacciones con anuncios, mensajes iniciales y menú de conversaciones (P1).
- [ ] Evaluar Follow-to-DM y Share-to-DM si Meta ofrece las capacidades y el onboarding necesario para Flow (P2).
- [ ] Incorporar multimedia, ejecución de subflujos, reglas globales, secuencias de seguimiento y variaciones de mensajes (P1).

**Criterio de aceptación.** Un negocio puede crear y publicar una automatización completa desde el dashboard sin programar. La vista previa reproduce el recorrido definido y los disparadores respetan las capacidades aprobadas de Instagram.

Referencia funcional: [Manychat Flow Builder](https://help.manychat.com/en/articles/17741989-how-to-build-a-manychat-automation), [tipos de contenido](https://help.manychat.com/en/articles/17741952-content-block-types) y [disparador de comentarios](https://help.manychat.com/en/articles/17741897-instagram-post-and-reel-comments-trigger).

## 7. Inteligencia artificial y comercio conversacional · P1

- [ ] Implementar reconocimiento de intención con un LLM cuando las reglas explícitas y el diccionario sean insuficientes, con contexto y decisión limitada a las intenciones permitidas.
- [ ] Añadir configuración por negocio de intenciones, umbral de confianza, tono y respuesta de respaldo.
- [ ] Crear base de conocimiento por espacio de trabajo para preguntas frecuentes, horarios, envíos, catálogo y contenido aportado por el negocio.
- [ ] Incorporar actualización y prueba de la base de conocimiento desde el dashboard.
- [ ] Crear nodo de IA con objetivo definido, variables de contexto, consulta de información, captura de datos y derivación humana.
- [ ] Generalizar la identificación de producto por publicación y envío de enlaces, disponible actualmente para el bot propio de SmartBrew.
- [ ] Consultar precio, stock y enlaces de fuentes autorizadas por cada negocio; enviar la información disponible y derivar cuando falten datos verificables.
- [ ] Registrar resultado, latencia, consumo y errores de IA; validar que cada consulta y respuesta pertenezcan al negocio correcto.
- [ ] Evaluar un asistente de creación de flujos a partir de instrucciones del cliente, con validación y publicación explícita.

**Criterio de aceptación.** Una pregunta escrita de distintas maneras encuentra su automatización o recibe información respaldada por el conocimiento del negocio. Si la herramienta carece de información suficiente, solicita una aclaración o deriva la conversación.

Referencia funcional: [Manychat AI](https://help.manychat.com/en/articles/17742091-power-up-your-chat-marketing-with-manychat-ai) y [reconocimiento de intenciones](https://help.manychat.com/en/articles/17742162-manychat-ai-intention-recognition).

## 8. Métricas, captación y seguimiento comercial · P1

- [ ] Registrar ejecución, origen, publicación, disparador, rama, contacto y resultados de cada automatización.
- [ ] Mostrar ejecuciones, mensajes aceptados por Meta, estados de envío confirmados, fallos, tiempos de respuesta y contactos únicos.
- [ ] Incorporar estadísticas por flujo, publicación y período, con filtros y comparación de fechas.
- [ ] Medir respuestas al mensaje inicial, captación de email/teléfono y derivación a un agente.
- [ ] Registrar enlaces de campaña y clics de forma trazable; calcular CTR con denominadores claros y reportar conversiones verificadas cuando exista fuente.
- [ ] Añadir estados comerciales y métricas de Inbox, como tiempo de primera respuesta, resolución y volumen por agente.
- [ ] Habilitar exportación de reportes de cada negocio y comprobar exactitud con un conjunto de eventos de prueba conocido.

**Criterio de aceptación.** El negocio puede determinar qué automatización genera interacciones, leads y clics, y distinguir esos datos de ventas o entregas que aún carecen de confirmación.

## 9. Integraciones y nuevos canales · P1/P2

- [ ] Crear configuración de integraciones por negocio y almacenar sus credenciales cifradas con permisos apropiados.
- [ ] Implementar un conector de catálogo de productos y pedidos como base para comercio conversacional.
- [ ] Habilitar exportación e integración de contactos con Google Sheets; evaluar HubSpot, Zapier/Make y otras plataformas de uso de los clientes.
- [ ] Diseñar webhooks/API de Flow, y una acción de solicitud HTTP con límites, autenticación y trazabilidad.
- [ ] Evaluar captura de conversiones y Meta Conversions API según permisos y disponibilidad.
- [ ] Evaluar WhatsApp y Messenger como siguientes canales, con reglas propias de consentimiento, plantillas, ventanas, credenciales, review y métricas.
- [ ] Evaluar otros canales y broadcasts según la demanda y las capacidades aprobadas de cada canal.

**Criterio de aceptación.** Una integración conectada por un cliente realiza la acción configurada únicamente con los datos de ese negocio. Los errores quedan registrados y los reintentos no duplican la operación.

## 10. Modelo de negocio y contratación · Diferido

- [ ] Definir la propuesta comercial propia de SmartBrew Flow, público objetivo y formas de contratación con el usuario.
- [ ] Decidir el modelo de monetización, niveles de servicio, límites de uso y criterios de medición cuando se acuerde la estrategia.
- [ ] Definir alta autoservicio, invitaciones y atención de clientes en función del modelo elegido y de la habilitación de Meta.
- [ ] Implementar contratación, acceso por plan y facturación únicamente cuando se definan las condiciones comerciales.

**Criterio de aceptación.** Existe una estrategia comercial acordada, con costos y mediciones verificables, antes de implementar su modalidad de cobro.

## Controles transversales

- [ ] Validar migraciones aditivas sobre datos existentes y preparar recuperación/backup antes de aplicar cada cambio de esquema en producción.
- [ ] Mantener pruebas de integración de dos negocios independientes, aislamiento de permisos, revocación y eliminación de datos a medida que se incorporen nuevas entidades.
- [ ] Controlar las ventanas de mensajería antes de cada envío, incluyendo la respuesta privada inicial a un comentario y la interacción necesaria para proseguir por DM. Verificar condiciones especiales de Meta para cada disparador.
- [ ] Verificar estado del webhook, cola QStash, tareas programadas, tokens y alertas de reconexión en Vercel.
- [ ] Ejecutar comprobaciones de tipos, pruebas unitarias e integración, build y pruebas del recorrido afectado en móvil y escritorio antes de cerrar cada entrega.
- [ ] Registrar la implementación, las verificaciones reales y los bloqueos de Meta en este checklist conforme avance cada etapa.
