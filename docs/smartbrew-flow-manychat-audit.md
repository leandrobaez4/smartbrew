# SmartBrew Flow — relevamiento funcional de Manychat

## Alcance

Relevamiento del espacio SmartBrew en Manychat realizado el 22 de diciembre de 2026. Se recorrieron Inicio, galería de plantillas, automatizaciones básicas, secuencias, editor de una automatización existente, contactos, Inbox, IA, Insights y Configuración, con especial atención al canal Instagram. Algunas funciones eran visibles con restricciones del plan o del canal y se contrastaron con el centro de ayuda y la documentación de Meta. El levantamiento incluyó únicamente navegación e inspección del editor.

El objetivo de Flow es ofrecer recorridos equivalentes mediante una aplicación propia. La prioridad sigue siendo Instagram, con varios negocios aislados y administración por equipo. La revisión de Meta y el modelo comercial permanecen como etapas posteriores.

## Recorrido de creación de una automatización

1. En Inicio o Automatizaciones, el negocio elige una plantilla rápida, un flujo preparado por objetivo o un lienzo nuevo. Puede buscar y organizar automatizaciones en carpetas.
2. Define el disparador y alcance. Para Instagram puede ser un comentario, mensaje directo, respuesta a historia u otros eventos según disponibilidad del canal. El comentario puede corresponder a contenido específico, cualquiera o el próximo post/reel publicado.
3. Configura palabras/frases o intención. En el caso de comentarios puede agregar una respuesta pública. El primer mensaje privado puede entregar información directamente o invitar al usuario a comenzar una conversación.
4. En una conversación abierta, puede enviar texto, multimedia, enlaces y opciones, solicitar datos, evaluar condiciones y programar demoras. Las acciones incluyen etiquetas, campos, derivación, integración y otras automatizaciones. Un aleatorizador permite probar alternativas.
5. Simula el recorrido, revisa los pasos, publica o pausa. Las versiones y los resultados ayudan a corregir y optimizar la automatización.
6. Observa ejecuciones, mensajes, captación de contactos, interacciones con enlaces y desempeño por contenido. El Inbox permite atención personal y el CRM reúne los datos capturados.

Fuentes: [Constructor de Manychat](https://help.manychat.com/en/articles/17741989-how-to-build-a-manychat-automation), [sección Automatización](https://help.manychat.com/en/articles/17741978-automation-tab-overview), [automatización de comentarios](https://help.manychat.com/en/articles/17742037-quick-automation-auto-dm-links-from-comments), [automatización de historias](https://help.manychat.com/en/articles/17742040-quick-automation-generate-leads-with-stories).

## Matriz funcional

**Implementado** corresponde a capacidad desarrollada en Flow, con pruebas locales cuando se especifica. **Parcial** indica que la función tiene un recorrido útil con alguna diferencia de alcance. **Pendiente** requiere más desarrollo o una capacidad del proveedor. La matriz no certifica aprobación de Meta ni disponibilidad en producción de los módulos nuevos.

| Área | Capacidad observada o documentada en Manychat | Estado en Flow | Trabajo pendiente / alcance |
|---|---|---|---|
| Inicio | Estado de canales, acceso a plantillas, próximos pasos, métricas e Insights | Implementado | Navegación principal compacta y configuración agrupada, tema claro con identidad Flow. Series históricas y estimación validada de tiempo ahorrado pendientes |
| Plantillas | Galería por objetivo y disparador | Implementado | 18 plantillas propias, categorías por objetivos y origen, búsqueda y acceso antes de conectar Instagram. Intercambio entre negocios pendiente |
| Asistentes | Comentario→DM, historia→DM, respuesta general | Implementado | Ocho asistentes guiados, pasos contextuales y vista del dispositivo por origen. Edición posterior en el mismo asistente y métricas por etapa pendientes |
| Comentarios | Publicación específica, cualquiera o próxima | Implementado | Próxima publicación se vincula con la primera propia visible y posterior a la activación; requiere consulta completa, elegibilidad y prueba con Instagram real |
| Comentarios | Filtro por palabras, coincidencias y respuesta pública | Parcial | Listas de palabras alternativas con coincidencia inteligente. Variantes rotativas, exclusiones y ajustes de prioridad por flujo pendientes |
| Comentarios | Primer DM y aceptación de conversación | Parcial | Flow ofrece respuesta textual específica que activa un segundo flujo; botón nativo de aceptación en mensaje privado de comentario pendiente de verificar su contrato en Meta |
| Historias | Cualquier historia o una activa, palabras y reacciones | Implementado | Validación de entrega real y eventos especiales de mención |
| Conversación | Captación voluntaria de email, link principal y seguimiento | Implementado | Seguimiento condicionado a que un destinatario no haya abierto un enlace; las aperturas actuales son agregadas |
| DMs | Respuesta predeterminada, palabra exacta/inteligente/contiene/completa/inicio, intención IA | Implementado | Lista de palabras alternativas en coincidencia inteligente; varios orígenes en un mismo flujo y prioridad avanzada pendientes |
| DMs | Saludo a nuevos seguidores | Pendiente | La cuenta SmartBrew en Manychat muestra indisponibilidad. La función beta depende de elegibilidad y conexión de Meta |
| DMs | Iniciadores de conversación, menú persistente, mención de historia, identificación de anuncios y enlaces de referencia | Pendiente | Configuración del canal, webhooks y prueba de la interacción real |
| DMs | Aceptación y cancelación de automatizaciones por palabras del sistema | Implementado | La aceptación reanuda elegibilidad de automatización; el consentimiento para campañas en otros canales se deberá gestionar independientemente |
| Directos y otros eventos | Comentario durante Live, compartir post/reel en historia, Ads y QR/ref | Pendiente | Evento de webhook específico, validaciones API, elegibilidad de conexión y manejo de ventanas |
| Editor | Lienzo, disparador, nodos conectados, ramas, arrastre, zoom, organización automática | Implementado | Vista de teléfono con mensaje actual y simulador interactivo. Atajos, edición múltiple, conexiones por arrastre y anotaciones libres pendientes |
| Editor y gestión | Búsqueda, carpetas, estados, duplicación, papelera/restauración | Implementado | Carpetas anidadas, operaciones masivas de flujos, intercambio entre cuentas y exportación/importación |
| Editor | Borrador, versiones, deshacer/rehacer y simulación | Implementado | Historial de 50 versiones publicadas con copia como borrador, y últimos 50 cambios del grafo; prueba desde Instagram nativo y métricas interactivas por nodo pendientes |
| Mensajes | Texto con enlaces, botones y opciones rápidas | Implementado | Imágenes, video, audio, archivos y plantillas de tarjetas; botones de acción postback en mensajes compatibles |
| Datos | Captura de respuesta, email/teléfono y campos personalizados | Implementado | Tipos de campo, catálogo global de definiciones y validaciones configurables |
| Lógica | Condición por respuesta/etiqueta/campo, añadir/quitar etiqueta, cierre y atención humana | Implementado | Grupos de condiciones AND/OR, actualización arbitraria de datos, asignación como nodo, acción externa y evento global |
| Lógica | Aleatorizador de rutas | Implementado | Distribución ponderada entre 2 a 5 rutas, con agrupación estable por contacto opcional |
| Lógica | Pausa inteligente, secuencia | Parcial | Vista de secuencias existentes con varios pasos y ejecuciones en espera. Demora relativa QStash dentro de ventana elegible. Quedan suscripciones independientes, calendario y zonas horarias |
| Lógica | Iniciar otra automatización y reglas globales | Pendiente | Subflujos sin ciclos y reglas por cambios de campos/etiquetas/fecha |
| CRM | Ficha, búsqueda, etiquetas/campos, notas, exportación y borrado | Implementado | Perfil de Instagram enriquecido solo cuando API autoriza y datos públicos de identidad disponibles |
| CRM | Segmentos guardados | Implementado | Filtros AND por etiquetas, campos, estado, pausa, lectura, asignación y actividad. Quedan OR, condiciones anidadas y definición de campos tipados |
| CRM | Acciones masivas sobre selección | Implementado | Selección por página para cambios internos. Importación de contactos y operaciones sobre todos los resultados requieren modelo de identidad/consentimiento |
| Inbox | Historial, búsqueda, estado, lectura, asignación, etiquetas, recordatorios | Implementado | Ordenamiento avanzado, canales adicionales y notificaciones push |
| Inbox | Respuestas guardadas y pausa de bot | Implementado | Pausa manual por contacto y snippets. Configuración de pausa por tiempo, prioridades y asignación automática al agente disponible quedan pendientes |
| Inbox | Actualización | Parcial | Actualización automática opcional con consulta periódica; faltan push y sincronización de cambios de lectura/entrega que informe Meta |
| Equipos | Cuenta, propietario, roles, invitaciones y cambio de negocio | Implementado | Grupos de agentes, reglas de reparto, capacidad individual, transferencia de propiedad y varias cuentas propias en un negocio |
| IA | Conocimientos del negocio, consulta de prueba y clasificación de intención | Implementado | Respuestas generativas con contexto ampliado, tono, métricas de consumo y carga de fuentes |
| IA | Paso IA con salida alternativa y objetivos | Parcial | Selección de respuesta aprobada con derivación y recetas de captación. Quedan objetivos autónomos de conversación, tareas iterativas y comentarios de IA |
| IA | Asistente de creación, descripción del negocio y objetivo | Implementado | Genera textos y una receta editable validada de 5 tipos de automatización. Queda diálogo iterativo y generación libre validada de grafos más complejos |
| Insights | Actividad 7/14/30 días, envíos y contactos, por automatización | Implementado | Comparación anterior de 7/14 días donde existe retención completa; no extrapolar el período anterior de 30 días |
| Insights | Rendimiento por publicación y tiempo de respuesta | Parcial | Clasificación de publicaciones por comentarios/aceptaciones y estimación de primera respuesta registrada. Quedan reach, engagement, impresiones, métricas de resolución y agentes |
| Enlaces | Acortador, clics, CTR | Parcial | Seguimiento opcional de apertura agregada, destinos principales por flujo. No equivale a persona única, CTR o conversión; falta vinculación por entrega y visitas verificadas |
| Integraciones | API y credenciales de acceso | Implementado | API v1 de lectura por negocio y recurso, hash, caducidad, revocación y límite. Ver [API de Flow](smartbrew-flow-api.md) |
| Integraciones | Google Sheets, Hotmart, Flodesk, Mailchimp, HubSpot, Kit, Klaviyo, ActiveCampaign, Zapier/Make | Parcial | CSV y API para consumir los datos de Flow. Conectores nativos, mapeo de campos, sincronizaciones y acciones HTTP autenticadas pendientes |
| Integraciones | ChatGPT, Claude, DeepSeek y App Store | Parcial | OpenAI con habilitación por negocio. Quedan proveedores alternativos, extensiones y credenciales específicas por proveedor |
| Integraciones | Meta Conversions API, TikTok Ads, pagos por mensaje | Pendiente | Cuentas, permisos, contrato, eventos y atribución; pagos y comercialización se decidirán con el modelo de negocio |
| Canales | Instagram, Messenger, WhatsApp, TikTok, Telegram, SMS y correo | Parcial | Instagram está integrado; demás canales requieren conexión, consentimiento, envío/recepción, ventanas y reglas operativas específicas |
| Configuración | Estado OAuth, reconexión/desconexión, renovación, recepción, privacidad | Implementado | Conectores adicionales, preferencias de cuenta y configuración de zona horaria |
| Configuración | Notificaciones, registros, display, clonación de cuenta/plantilla, facturación | Parcial | Historial de actividad y ejecución. Quedan notificaciones, branding configurable, clonación/transferencias; facturación diferida |

## Dependencias de Meta y diseño operativo

- Las respuestas a comentarios son un caso de mensajería privada inicial. Las secuencias posteriores requieren una interacción válida del destinatario. Flow usa una frase de continuación explícita cuando se habilita ese escenario, agrupando ambos flujos en una carpeta. El flujo DM conserva la validación de la ventana de mensajería y respeta la pausa/opt-out del contacto.
- Las demoras utilizan QStash con el motor persistente. Antes de despachar un mensaje se comprueba el estado de la cuenta, autorización, pausa y ventana elegible. El archivado cancela ejecuciones pendientes y conserva las versiones y los datos sujetos a la retención definida.
- Follow-to-DM y Share-to-DM tienen requisitos especiales de conexión y disponibilidad. Se deberán verificar con la cuenta real cuando se trabaje sobre Meta; el comportamiento interno de Manychat no establece por sí solo que el contrato esté disponible para Flow.
- Para la próxima publicación, el flujo solo vincula un resultado completo, verificable y posterior a la fecha de publicación del flujo. Si Instagram no devuelve el post, hay ambigüedad o paginación incompleta, la automatización espera. No se garantiza identificar publicaciones eliminadas antes de la consulta.

Fuentes: [Private Replies de Meta](https://developers.facebook.com/documentation/instagram-platform/private-replies), [IG User Media](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media), [Follow-to-DM](https://help.manychat.com/en/articles/17741911-follow-to-dm-on-instagram-say-hi-to-new-followers-beta), [Share-to-DM](https://help.manychat.com/en/articles/17741919-share-to-dm-trigger), [changelog de mensajería de Instagram](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/changelog).

## Documentación complementaria

- [Coincidencias de palabras clave](https://help.manychat.com/en/articles/17742064-how-to-use-keywords-trigger-in-manychat), [opciones rápidas](https://help.manychat.com/en/articles/17742023-quick-reply-buttons), [condiciones](https://help.manychat.com/en/articles/17741964-condition-block), [aleatorizador](https://help.manychat.com/en/articles/17741918-randomizer), [demoras](https://help.manychat.com/en/articles/17741928-smart-delay) y [reglas globales](https://help.manychat.com/en/articles/17742070-how-to-set-custom-rules-with-triggers-conditions-and-actions).
- [Contactos y segmentos](https://help.manychat.com/en/articles/17741966-contacts-tab-overview), [Inbox](https://help.manychat.com/en/articles/17742012-manychat-inbox), [asignación automática](https://help.manychat.com/en/articles/17742307-conversations-auto-assignment) y [roles de equipo](https://help.manychat.com/en/articles/17741890-user-roles-and-team-management).
- [IA de Manychat](https://help.manychat.com/en/articles/17742091-power-up-your-chat-marketing-with-manychat-ai), [paso de IA](https://help.manychat.com/en/articles/17742168-manychat-ai-step), [objetivos](https://help.manychat.com/en/articles/17742114-manychat-ai-goals), [asistente de creación](https://help.manychat.com/en/articles/17742146-manychat-ai-flow-builder-assistant).
- [Analytics](https://help.manychat.com/en/articles/17741992-analytics), [API](https://help.manychat.com/en/articles/17742089-how-to-generate-a-token-for-the-manychat-api-and-where-to-get-parameters), [solicitudes externas](https://help.manychat.com/en/articles/17742126-dev-tools-external-request), [Google Sheets](https://help.manychat.com/en/articles/17741902-google-sheets-integration) y [canales](https://help.manychat.com/en/collections/19797082-channels).

## Prioridad restante antes de revisión

1. Validar la experiencia integrada con una cuenta de Instagram de prueba, especialmente las automatizaciones de comentario, historia, siguiente publicación, captación, pausa y reanudación mediante QStash.
2. Ampliar scripts y eventos del canal: menús, iniciadores, menciones, anuncios, Live, y formatos multimedia compatibles. Incluir seguimiento por entrega, métricas por nodo y secuencias independientes.
3. Incorporar integración de salida y mapeo de campos con servicios de comercio y CRM. Resolver la configuración de equipos, notificaciones y asignación automática, y los objetivos adicionales de IA.
4. Incorporar otros canales con flujos de autenticación, consentimiento y mensajería propios. Completar revisión de Meta cuando el alcance de Instagram esté preparado, junto con la evidencia de uso para cuentas de terceros.

Checklist de implementación: [Roadmap SmartBrew Flow](smartbrew-flow-roadmap.md).
