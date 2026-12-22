# SmartBrew Flow — Roadmap de producto

## Objetivo

Construir una plataforma propia de automatización de conversaciones para negocios y creadores, empezando por Instagram. El producto tendrá un sitio institucional en [flow.smartbrew.tech](https://flow.smartbrew.tech), un dashboard de clientes y un motor de flujos con CRM, atención humana e inteligencia artificial. La experiencia funcional de Manychat sirve como referencia para priorizar capacidades.

El desarrollo se organiza por etapas. El sitio institucional está publicado. La segunda entrega incorpora espacios de trabajo, contactos, Inbox, flujos persistentes, IA, catálogo y analítica. La tercera entrega amplía el recorrido de automatización a partir del [relevamiento completo de Manychat](smartbrew-flow-manychat-audit.md). La aprobación de Meta se realizará al final, una vez que el producto esté completo y probado. El modelo de negocio, los precios y las modalidades de contratación se definirán en una etapa posterior.

## Cómo seguir el checklist

- `[x]` significa que la capacidad existe en el código. Las comprobaciones en producción, con cuentas reales o por parte de Meta tienen sus propios ítems.
- `[ ]` significa que queda trabajo de implementación, validación o decisión.
- **P0** identifica las capacidades esenciales para lanzar el producto de Instagram; **P1**, las que amplían el producto; **P2**, las expansiones a evaluar posteriormente.
- Para cerrar una etapa, comprobar el recorrido completo desde la interfaz, las pruebas correspondientes, el aislamiento entre negocios y, cuando corresponda, el funcionamiento desplegado.

## Base disponible

Estado inicial confirmado sobre el commit `e40c0a1`, publicado en Vercel.

- [x] Dashboard de clientes con identidad SmartBrew Flow y subdominio HTTPS.
- [x] Acceso inicial de clientes por invitación, activación de cuenta y sesión independiente.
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
- [ ] Validar el recorrido íntegro de cada cliente con cuentas profesionales reales: registro, OAuth, recepción, respuesta automática, respuesta manual, renovación, revocación y eliminación.
- [ ] Confirmar el acceso avanzado y la elegibilidad comercial de terceros en Meta (revisión final).

## 1. Sitio institucional y entrada al producto · P0 · Completado

- [x] Implementar la portada institucional en la raíz de `https://flow.smartbrew.tech/`, con identidad visual propia coherente con el dashboard.
- [x] Comunicar el beneficio, el funcionamiento de comentario a DM y las automatizaciones de mensajes privados con ejemplos claros.
- [x] Incorporar navegación, casos de uso, preguntas frecuentes, política de privacidad y llamadas separadas a crear cuenta e iniciar sesión.
- [x] Actualizar la portada para dirigir el registro público a `/portal/signup`, mantener el inicio de sesión y explicar la habilitación pendiente de los permisos de Meta.
- [x] Mantener las invitaciones de equipo y la activación de invitados existentes, junto con el acceso temporal del revisor desde sus rutas correspondientes.
- [x] Definir metadatos propios del sitio público y evitar indexación del dashboard y el acceso privado.
- [x] Verificar diseño adaptable y navegación en escritorio y móvil (390 px), y el formulario de invitación en un entorno local aislado.
- [x] Validar el subdominio, la portada, el acceso al login y el regreso al sitio en producción. Vercel confirmó el despliegue inicial `2fa8c07`; seis pruebas de routing cubren el host de Flow, el dominio principal y las rutas de acceso y callback.
- [ ] Verificar el recorrido público de registro y alta de cuenta en producción, con validación del email y acceso al dashboard.

**Criterio de aceptación.** Una persona sin sesión entiende qué ofrece Flow y puede registrarse desde la portada, un cliente existente inicia sesión y los colaboradores invitados pueden sumarse al espacio de su equipo. La conexión y las automatizaciones de Instagram dependen de los permisos habilitados por Meta. Las rutas OAuth funcionan desde el mismo dominio en el que se inició la sesión.

## 2. Espacios de trabajo y equipos · P0

- [x] Separar identidades, espacios de trabajo y membresías. Conservar el propietario técnico de cada conexión para mantener el cifrado de los tokens existentes.
- [x] Migración aditiva con backfill de miembros anteriores e inicialización de espacios para accesos existentes. Mantener reglas, conexiones y accesos de revisión.
- [x] Roles de propietario, administrador, editor, agente y lector con permisos por acción.
- [x] Invitaciones por email con vencimiento, activación de nuevas cuentas, administración de integrantes y revocación sin desconectar Instagram.
- [x] Selección de espacio para usuarios que participan en varios negocios.
- [x] Autorización por espacio en acciones del dashboard; conexión OAuth y credenciales reservadas al propietario.
- [x] Pruebas locales de migraciones, permisos, invitaciones y concurrencia.
- [ ] Transferencia de propiedad y administración de varias cuentas profesionales dentro de un mismo espacio.
- [ ] Prueba integral del aislamiento con cuentas profesionales reales.

## 3. Contactos e Inbox · P0

- [x] Contacto persistente por identidad scoped de DM, conexión y generación de autorización; backfill atribuible de los últimos 30 días.
- [x] Inbox con historial de entrada/salida, paginación, búsqueda, estados abierta/cerrada, no leído, y filtros.
- [x] Respuesta manual desde el Inbox, validación de la ventana de mensajería y registro de aceptación, rechazo o incertidumbre.
- [x] Etiquetas, campos personalizados, notas y segmentación por etiqueta o valor de campo.
- [x] Asignación a integrantes del equipo, pausa y reanudación de automatizaciones por contacto, y control humano.
- [x] Exportación CSV (hasta 10.000 contactos), eliminación de contactos, limpieza de mensajes y eliminación de datos al revocar una conexión.
- [x] Deduplicación y retención móvil de mensajes/eventos durante 30 días; los contactos permanecen hasta que se eliminen o se desvincule la cuenta.
- [x] Comandos de baja/reactivación para DMs, preferencias por contacto y generación de autorización; cancelación de trabajos pendientes al darse de baja.
- [ ] Relación verificada de identidades de comentarios y DMs cuando Meta lo permita; confirmación de entrega y lectura si la API provee esos eventos.
- [x] Segmentos guardados con filtros AND, operaciones masivas sobre contactos seleccionados, respuestas guardadas y recordatorios.
- [x] Actualización periódica opcional del Inbox y búsqueda por mensajes.
- [ ] Actualización push, grupos de condiciones OR, asignación automática, alertas y operaciones sobre todos los resultados de segmentos.

## 4. Motor de flujos conversacionales · P0

- [x] Modelos persistentes de automatización, versión publicada, ejecución y paso, asociados a la conexión del negocio.
- [x] Convivencia con las reglas rápidas existentes, conservando su prioridad y comportamiento.
- [x] Ejecutor que procesa pasos ordenados y continúa tras la respuesta válida del usuario.
- [x] Texto, enlaces en mensajes, hasta tres botones URL en DMs y hasta cuatro respuestas rápidas seguidas por un nodo de espera.
- [x] Captura de respuestas y campos personalizados, con validación sintáctica de email y teléfono.
- [x] Condiciones de texto, etiquetas y campos personalizados; ramas, alta/baja de etiquetas, cierre de conversación y derivación humana.
- [x] Esperas programadas mediante QStash; verificación de vigencia, ventana de mensajes, pausa y elegibilidad al enviar.
- [x] Borrador, publicación versionada e inmutable, pausa y validación de grafo (conectividad, ciclos y formatos).
- [x] Claims persistentes e idempotencia, manejo de incertidumbre y recuperación de pasos pendientes.
- [x] Historial reciente de ejecuciones, estados y errores por paso desde el editor.
- [x] Pruebas de PostgreSQL sobre concurrencia, espera, reanudación con versión anterior y cancelación por intervención humana.
- [ ] Asignación a agentes desde nodos, variables dinámicas y condiciones compuestas sobre múltiples atributos del contacto.
- [x] Asistente rápido con primera respuesta a comentario y frase de continuación explícita, captación voluntaria de correo, mensaje principal y seguimiento por demora. Los dos flujos se crean juntos en una carpeta y conservan la ventana elegible.
- [x] Aleatorizador de rutas ponderado con agrupación estable por contacto opcional.
- [ ] Migración opcional de reglas rápidas al editor, botón nativo de aceptación y pruebas reales de secuencias comentario → respuesta del contacto → DM.

## 5. Constructor y automatizaciones de Instagram · P0/P1

- [x] Lista de flujos con búsqueda, nombre, estado, última modificación, edición y duplicación como borrador.
- [x] Galería de 18 plantillas propias con búsqueda, recomendaciones, filtros por objetivo, evento de Instagram y nivel de configuración (asistente o editor visual).
- [x] Acceso directo desde Resumen a los asistentes de comentario a enlace, respuesta a historias con enlaces y respuesta general a DMs. Cada asistente incluye disparador, configuración y vista previa.
- [x] Editor de pasos con conexiones, ramas, configuración y validación de publicación.
- [x] Simulador interactivo local de recorrido con respuestas de prueba; efectos de IA, producto y espera simulados.
- [x] Disparadores de DM, comentario de cualquier publicación propia o ID específico y respuesta a historias por texto o emoji. Las coincidencias inteligentes aceptan listas de palabras y frases en cualquiera de los tres disparadores.
- [x] Selector de publicaciones recientes/reels e historias activas mediante consulta autenticada al perfil profesional; alternativa por ID manual.
- [x] Coincidencias exacta, inteligente, contiene, palabra completa, empieza con y cualquier consulta; intención mediante IA opcional para DM.
- [x] Lienzo arrastrable con conexiones reales, etiquetas de rama, zoom y organización automática.
- [x] Carpetas, filtros por estado/disparador, ordenamiento, vista de lista o cuadrícula, archivado y restauración pausada.
- [x] Deshacer/rehacer, historial de versiones publicadas y duplicación de una versión en un nuevo borrador.
- [x] Vista del dispositivo persistente en el asistente y editor, con simulación de respuestas interactivas.
- [x] Dashboard claro con navegación principal compacta, configuración agrupada y controles avanzados contextuales.
- [x] Plantillas de enlaces para eventos, cupones, colaboraciones, recursos, catálogo, derivación a WhatsApp y seguimiento dentro de la ventana de mensajería.
- [x] Respuestas esenciales y vista de secuencias de varios pasos, con ejecuciones y esperas reales.
- [ ] Concursos con selección de ganadores, confirmaciones externas de asistencia y comprobación de seguimiento de perfiles.
- [x] Disparador de próxima publicación o reel propio visible mediante consulta de Instagram posterior a la activación, con enlace persistente y una campaña pendiente por cuenta.
- [ ] Exclusiones y ajustes avanzados de prioridad; verificación de la selección de próxima publicación con la API real.
- [ ] Pruebas reales de cada disparador, menciones, enlaces de campaña, interacciones con anuncios y Live, menús y mensajes iniciales según capacidades de Instagram.
- [ ] Evaluar Follow-to-DM y Share-to-DM según disponibilidad de Meta (P2).
- [ ] Multimedia y tarjetas de producto con imágenes, subflujos, reglas globales y variaciones de mensajes.

Referencias funcionales: [Inicio de Manychat](https://app.manychat.com/fb6184599/dashboard), [asistente de historias](https://app.manychat.com/fb6184599/cms/easy-builder?campaign_type=easy_builder_story_reply_multi_links), [Manychat Flow Builder](https://help.manychat.com/en/articles/17741989-how-to-build-a-manychat-automation), [tipos de contenido](https://help.manychat.com/en/articles/17741952-content-block-types) y [disparador de comentarios](https://help.manychat.com/en/articles/17741897-instagram-post-and-reel-comments-trigger).

## 6. Inteligencia artificial y comercio conversacional · P1

- [x] Reconocimiento opcional de intención con LLM para disparadores DM cuando no hay coincidencia directa, limitado a las intenciones configuradas.
- [x] Configuración de activación por negocio y base de conocimiento de preguntas y respuestas aprobadas, editable desde el dashboard.
- [x] Formulario de prueba de consulta contra la base aprobada, sin envío a Instagram.
- [x] Nodo de IA que decide qué respuesta aprobada corresponde a la consulta; ruta de respaldo configurable si no hay una respuesta disponible. Requiere `OPENAI_API_KEY` y activación por el negocio.
- [x] Catálogo por negocio con descripción, precio, disponibilidad, enlace y asociación de ID de publicación, con nodo que verifica la publicación de origen de un comentario.
- [ ] Prueba de IA con proveedor real, configuración de confianza/tono, contexto conversacional, ajustes de confianza y evaluación de la derivación cuando no hay certeza.
- [ ] Importación / actualización automática de fuentes de conocimiento, precios, stock y pedidos de tiendas.
- [x] Asistente de IA para proponer un borrador editable con objetivo, origen y textos sugeridos (enlaces, captación, calificación, FAQ y derivación).
- [ ] Métricas de consumo, errores y latencia de IA, y creación iterativa de grafos personalizados.

Referencia funcional: [Manychat AI](https://help.manychat.com/en/articles/17742091-power-up-your-chat-marketing-with-manychat-ai) y [reconocimiento de intenciones](https://help.manychat.com/en/articles/17742162-manychat-ai-intention-recognition).

## 7. Métricas, captación y seguimiento comercial · P1

- [x] Registro de origen, publicación, estado de ejecuciones y sus pasos.
- [x] Métricas de eventos, mensajes aceptados por Meta, fallos, incertidumbre, contactos actuales, conversaciones abiertas y pausadas.
- [x] Períodos de 7, 14 y 30 días, ejecuciones por flujo, actividad por publicación, contactos con email/teléfono válido y envíos manuales.
- [x] Exportación CSV por período desde el dashboard, con permisos de administración.
- [x] Comparación con período anterior de 7 o 14 días si hay cobertura, mensajes de flujo aceptados, contactos nuevos, tiempo estimado de primera respuesta y ranking de actividad de publicaciones.
- [ ] Atribución por rama, alcance de publicaciones, tiempos de resolución y métricas por agente.
- [x] Medición opcional y agregada de solicitudes de apertura de botones URL en DM por enlace y flujo.
- [ ] Enlaces de campaña adicionales, CTR con denominador de exposición, deduplicación/análisis de visitas y conversiones verificadas.

## 8. Integraciones y nuevos canales · P1/P2

- [x] Sección de integraciones y descarga CSV de contactos, catálogo y analítica, compatible con Google Sheets y CRM.
- [x] Catálogo administrado por negocio y conexión oficial de Instagram con credenciales cifradas.
- [ ] Credenciales y conectores nativos con Google Sheets, tiendas/pedidos, HubSpot, Zapier y Make.
- [x] API de Flow v1 de lectura (contactos, catálogo y métricas), claves hash con alcance, vigencia y revocación, límite y paginación ([documentación](smartbrew-flow-api.md)).
- [ ] Webhooks salientes y acción HTTP autenticada con trazabilidad y reintentos.
- [ ] Captura de conversiones y Meta Conversions API según disponibilidad.
- [ ] WhatsApp y Messenger, con sus ventanas, plantillas, consentimiento, credenciales y permisos correspondientes.
- [ ] Otros canales y broadcasts según la demanda y capacidades autorizadas.

## 9. Revisión y habilitación de Meta · P0 · Diferida hasta completar el producto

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

## 10. Modelo de negocio y contratación · Diferido

- [ ] Definir la propuesta comercial propia de SmartBrew Flow, público objetivo y formas de contratación con el usuario.
- [ ] Decidir el modelo de monetización, niveles de servicio, límites de uso y criterios de medición cuando se acuerde la estrategia.
- [ ] Definir los límites y condiciones comerciales del alta autoservicio y la atención de clientes en función del modelo elegido y de la habilitación de Meta.
- [ ] Implementar contratación, acceso por plan y facturación únicamente cuando se definan las condiciones comerciales.

**Criterio de aceptación.** Existe una estrategia comercial acordada, con costos y mediciones verificables, antes de implementar su modalidad de cobro.

## Controles transversales

- [x] Validar las migraciones aditivas en PostgreSQL de prueba, con datos preexistentes y conservación del propietario de la conexión.
- [ ] Comprobar recuperación/backup de producción y aplicación de las migraciones en Vercel.
- [ ] Mantener pruebas de integración de dos negocios independientes, aislamiento de permisos, revocación y eliminación de datos a medida que se incorporen nuevas entidades.
- [ ] Controlar las ventanas de mensajería antes de cada envío, incluyendo la respuesta privada inicial a un comentario y la interacción necesaria para proseguir por DM. Verificar condiciones especiales de Meta para cada disparador.
- [ ] Verificar estado del webhook, cola QStash, tareas programadas, tokens y alertas de reconexión en Vercel.
- [ ] Ejecutar comprobaciones de tipos, pruebas unitarias e integración, build y pruebas del recorrido afectado en móvil y escritorio antes de cerrar cada entrega.
- [x] Registrar la implementación de las entregas de producto y las comprobaciones locales en este checklist.
- [ ] Confirmar los recorridos de extremo a extremo de las nuevas funciones en producción, con Instagram y QStash reales.
