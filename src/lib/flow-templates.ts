import { newFlowGraph, type FlowGraph } from './flow-engine-graph';
import type { QuickCampaign } from './flow-quick-campaign';

export type TemplateCategory = 'comments' | 'stories' | 'messages' | 'ai' | 'sales' | 'live';
export type TemplateGoal = 'audience' | 'engagement' | 'traffic' | 'sales';
export type TemplateSource = 'comment' | 'dm' | 'story' | 'live';
export type GuidedTemplatePreset = {
  title?: string;
  matching?: QuickCampaign['matching'];
  keyword?: string;
  text?: string;
  publicReply?: string;
  buttonTitle?: string;
  capture?: boolean;
  opening?: boolean;
  followUp?: boolean;
};
type GuidedTemplate = { mode: 'guided'; guided: { template: QuickCampaign['template']; preset: GuidedTemplatePreset } };
type AdvancedTemplate = { mode: 'advanced'; guided?: never };
export type FlowTemplate = {
  id: string;
  title: string;
  description: string;
  category: TemplateCategory;
  goals: readonly TemplateGoal[];
  source: TemplateSource;
  setup: string;
  graph: FlowGraph;
} & (GuidedTemplate | AdvancedTemplate);
const dm = (keyword: string, mode: FlowGraph['trigger']['mode'] = 'smart', storyReply = false): FlowGraph['trigger'] => ({ ...newFlowGraph().trigger, keyword, mode, storyReply });
const comment = (keyword: string, publicReply?: string): FlowGraph['trigger'] => ({ ...newFlowGraph('COMMENT').trigger, keyword, publicReply: publicReply ?? null });

export const flowTemplateGallery: FlowTemplate[] = [
  { id: 'comment-links', title: 'Enviá un enlace por comentario', description: 'Compartí una promoción, recurso o página de compra cuando alguien comenta tu publicación.', category: 'comments', source: 'comment', goals: ['engagement', 'traffic', 'sales'], mode: 'guided', guided: { template: 'comment-links', preset: {} }, setup: 'Elegí la publicación y agregá tu enlace antes de guardar o publicar.', graph: {
    trigger: comment('link', '¡Te escribimos por privado!'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias por tu interés! Acá tenés el enlace que pediste: [AGREGÁ TU ENLACE]', next: null }],
  } },
  { id: 'story-links', title: 'Respondé historias con enlaces', description: 'Cuando alguien responda una historia, compartí el recurso y seguí la conversación.', category: 'stories', source: 'story', goals: ['engagement', 'traffic'], mode: 'guided', guided: { template: 'story-links', preset: {} }, setup: 'Seleccioná una historia si querés limitar el alcance y agregá tu enlace antes de guardar o publicar.', graph: {
    trigger: dm('', 'any', true), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias por responder nuestra historia! Acá podés conocer más:', next: null, urlButtons: [{ title: 'Ver más', url: '' }] }],
  } },
  { id: 'default-dm', title: 'Respuesta de bienvenida', description: 'Prepará un saludo automático y compartí información cuando alguien te escribe.', category: 'messages', source: 'dm', goals: ['audience', 'engagement'], mode: 'guided', guided: { template: 'default-dm', preset: {} }, setup: 'Personalizá el saludo. Con el editor visual también podés agregar preguntas y opciones para orientar la conversación.', graph: {
    trigger: dm('', 'any'), start: 'welcome', nodes: [{ id: 'welcome', type: 'message', text: '¡Hola! Gracias por escribirnos. ¿Querés información o atención personalizada?', quickReplies: ['Info', 'Asesor'], next: 'wait' }, { id: 'wait', type: 'wait', field: 'consulta', next: 'condition' }, { id: 'condition', type: 'condition', value: 'info', yes: 'info', no: 'human' }, { id: 'info', type: 'message', text: 'Contanos qué información necesitás y nuestro equipo te va a ayudar.', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'ai-faq', title: 'Preguntas frecuentes con IA', description: 'Respondé dudas a partir del conocimiento aprobado de tu negocio.', category: 'ai', source: 'dm', goals: ['engagement', 'sales'], mode: 'advanced', setup: 'Cargá preguntas y respuestas en la sección IA. Cuando falte información adecuada, el flujo termina.', graph: {
    trigger: dm('pregunta sobre el negocio, sus productos o servicios', 'intent'), start: 'answer', nodes: [{ id: 'answer', type: 'ai', next: null }],
  } },
  { id: 'capture-email', title: 'Capturá el email de un interesado', description: 'Solicitá consentimiento, guardá el correo y etiquetá al contacto para seguimiento.', category: 'sales', source: 'dm', goals: ['audience', 'sales'], mode: 'advanced', setup: 'Adaptá la finalidad y el texto de consentimiento al uso que harás del correo.', graph: {
    trigger: dm('novedades'), start: 'consent', nodes: [{ id: 'consent', type: 'message', text: '¿Querés recibir información sobre nuestras novedades por email?', quickReplies: ['Sí', 'No'], next: 'answer' }, { id: 'answer', type: 'wait', next: 'consented' }, { id: 'consented', type: 'condition', value: 'sí', yes: 'ask', no: 'decline' }, { id: 'ask', type: 'message', text: '¡Genial! Escribí tu dirección de correo electrónico.', next: 'capture' }, { id: 'capture', type: 'wait', field: 'email', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'email-capturado', next: 'done' }, { id: 'done', type: 'message', text: '¡Gracias! Guardamos tu email para enviarte las novedades que solicitaste.', next: null }, { id: 'decline', type: 'message', text: '¡De acuerdo! Si necesitás algo podés escribirnos por acá.', next: null }],
  } },
  { id: 'qualify-lead', title: 'Calificá consultas comerciales', description: 'Identificá si necesita precio o asesoría y guardá su interés.', category: 'sales', source: 'dm', goals: ['engagement', 'sales'], mode: 'advanced', setup: 'Editá la palabra clave y las respuestas de acuerdo con tus servicios.', graph: {
    trigger: dm('info'), start: 'ask', nodes: [{ id: 'ask', type: 'message', text: '¡Hola! ¿Te interesa conocer el precio o recibir asesoramiento?', quickReplies: ['Precio', 'Asesoramiento'], next: 'wait' }, { id: 'wait', type: 'wait', field: 'interes', next: 'route' }, { id: 'route', type: 'condition', value: 'precio', yes: 'priceTag', no: 'helpTag' }, { id: 'priceTag', type: 'tag', tag: 'consulta-precio', next: 'price' }, { id: 'price', type: 'message', text: '¡Perfecto! Vamos a revisar tu consulta para compartirte la información correcta.', next: 'human' }, { id: 'helpTag', type: 'tag', tag: 'asesoramiento', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'affiliate-products', title: 'Productos vinculados al catálogo', description: 'Envía información y el enlace del producto asociado a la publicación comentada.', category: 'comments', source: 'comment', goals: ['traffic', 'sales'], mode: 'advanced', setup: 'Vinculá el ID de publicación y el enlace autorizado del producto en Catálogo. Si falta el producto, no se envía la respuesta.', graph: {
    trigger: comment('info'), start: 'product', nodes: [{ id: 'product', type: 'product', next: null }],
  } },
  { id: 'ask-price', title: 'Registrá solicitudes de presupuesto', description: 'Preguntá qué producto o servicio busca la persona y derivá la consulta.', category: 'sales', source: 'dm', goals: ['sales'], mode: 'advanced', setup: 'Configurá la palabra clave y el tipo de consulta que querés recibir.', graph: {
    trigger: dm('precio'), start: 'ask', nodes: [{ id: 'ask', type: 'message', text: '¡Gracias por tu interés! ¿Qué producto o servicio necesitás cotizar?', next: 'capture' }, { id: 'capture', type: 'wait', field: 'producto_consultado', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'presupuesto', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'handoff', title: 'Derivá a una persona', description: 'Confirma la solicitud de asistencia, etiqueta y pausa la automatización del contacto.', category: 'messages', source: 'dm', goals: ['engagement', 'sales'], mode: 'advanced', setup: 'Adaptá el mensaje de bienvenida al horario de atención de tu negocio.', graph: {
    trigger: dm('asesor'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Claro! Nuestro equipo va a continuar la conversación por acá.', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'atencion-humana', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'story-coupon', title: 'Compartí un cupón desde una historia', description: 'Respondé a quien pida una promoción con el enlace donde puede consultar la oferta.', category: 'stories', source: 'story', goals: ['engagement', 'traffic', 'sales'], mode: 'guided', guided: { template: 'story-links', preset: { title: 'Cupón por historias', matching: 'smart', keyword: 'cupón', text: '¡Gracias por responder! Consultá los detalles de nuestra promoción en este enlace.', buttonTitle: 'Ver promoción' } }, setup: 'Elegí la historia, editá la palabra clave y cargá el enlace HTTPS de la promoción vigente.', graph: {
    trigger: dm('cupón', 'smart', true), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias por responder! Consultá los detalles de nuestra promoción en este enlace.', next: null, urlButtons: [{ title: 'Ver promoción', url: '' }] }],
  } },
  { id: 'story-questions', title: 'Conversá sobre las preguntas de una historia', description: 'Invitá a la persona a contar su duda y registrá el tema para que lo atienda tu equipo.', category: 'stories', source: 'story', goals: ['engagement'], mode: 'advanced', setup: 'Personalizá el mensaje para una historia y asegurate de que el equipo atienda las consultas derivadas.', graph: {
    trigger: dm('pregunta', 'smart', true), start: 'ask', nodes: [{ id: 'ask', type: 'message', text: '¡Gracias por participar! ¿Qué te gustaría saber de lo que mostramos en nuestra historia?', next: 'capture' }, { id: 'capture', type: 'wait', field: 'pregunta_historia', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'pregunta-historia', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'story-partnership', title: 'Recibí propuestas de colaboración', description: 'Registrá el interés de posibles colaboradores que responden tu historia.', category: 'stories', source: 'story', goals: ['audience', 'engagement'], mode: 'advanced', setup: 'Adaptá las preguntas y la palabra clave a tu convocatoria de colaboración.', graph: {
    trigger: dm('colaboración', 'smart', true), start: 'ask', nodes: [{ id: 'ask', type: 'message', text: '¡Nos alegra tu interés en colaborar! Contanos brevemente qué propuesta tenés en mente.', next: 'capture' }, { id: 'capture', type: 'wait', field: 'propuesta_colaboracion', next: 'label' }, { id: 'label', type: 'tag', tag: 'colaboracion', next: 'reply' }, { id: 'reply', type: 'message', text: '¡Gracias por compartir tu idea! Nuestro equipo podrá revisar la propuesta.', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'comment-event', title: 'Invitá a inscribirse a un evento', description: 'Enviá el enlace de inscripción por DM a quienes comenten tu publicación o reel.', category: 'comments', source: 'comment', goals: ['audience', 'engagement', 'traffic'], mode: 'guided', guided: { template: 'comment-links', preset: { title: 'Invitación a evento', matching: 'smart', keyword: 'evento', text: '¡Qué bueno que te interese participar! Te compartimos la página para consultar los detalles e inscribirte.', publicReply: '¡Te enviamos los detalles por privado!', buttonTitle: 'Ver inscripción' } }, setup: 'Elegí la publicación del evento y completá el enlace de inscripción. La automatización comparte el enlace; la inscripción se realiza en tu página.', graph: {
    trigger: comment('evento', '¡Te enviamos los detalles por privado!'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Qué bueno que te interese participar! Te compartimos la página para consultar los detalles e inscribirte: [AGREGÁ TU ENLACE]', next: null }],
  } },
  { id: 'comment-lead-magnet', title: 'Compartí una guía o recurso descargable', description: 'Ofrecé contenido útil a quienes lo soliciten en comentarios y compartí la descarga en privado.', category: 'comments', source: 'comment', goals: ['audience', 'engagement', 'traffic'], mode: 'guided', guided: { template: 'comment-links', preset: { title: 'Guía por comentario', matching: 'smart', keyword: 'guía', text: '¡Gracias por pedir nuestro recurso! Acá tenés la guía que solicitaste.', publicReply: '¡Ya te enviamos el recurso por privado!', buttonTitle: 'Descargar guía' } }, setup: 'Agregá la URL de una guía propia que pueda abrirse desde Instagram y configurá el comentario de activación.', graph: {
    trigger: comment('guía', '¡Ya te enviamos el recurso por privado!'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias por pedir nuestro recurso! Acá tenés la guía que solicitaste: [AGREGÁ TU ENLACE]', next: null }],
  } },
  { id: 'dm-link', title: 'Mandá el enlace de tu tienda por DM', description: 'Compartí un acceso directo a la tienda en respuesta a una palabra clave en mensajes privados.', category: 'messages', source: 'dm', goals: ['traffic', 'sales'], mode: 'guided', guided: { template: 'default-dm', preset: { title: 'Enlace por mensaje directo', matching: 'smart', keyword: 'tienda', text: '¡Hola! Podés explorar nuestros productos desde la tienda online.', buttonTitle: 'Ir a la tienda' } }, setup: 'Agregá el enlace HTTPS de tu tienda antes de guardar o publicar.', graph: {
    trigger: dm('tienda'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Hola! Podés explorar nuestros productos desde la tienda online.', next: null, urlButtons: [{ title: 'Ir a la tienda', url: '' }] }],
  } },
  { id: 'dm-whatsapp-link', title: 'Compartí tu enlace de WhatsApp', description: 'Respondé desde Instagram con un enlace de contacto para que la persona decida iniciar una conversación por WhatsApp.', category: 'messages', source: 'dm', goals: ['traffic', 'sales'], mode: 'guided', guided: { template: 'default-dm', preset: { title: 'Enlace de contacto por WhatsApp', matching: 'smart', keyword: 'whatsapp', text: '¡Hola! Si preferís, podés continuar la consulta en nuestro WhatsApp.', buttonTitle: 'Abrir WhatsApp' } }, setup: 'Ingresá el enlace HTTPS de WhatsApp de tu negocio (por ejemplo, un enlace wa.me propio). Flow responde por Instagram; abrís WhatsApp al tocar el enlace.', graph: {
    trigger: dm('whatsapp'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Hola! Si preferís, podés continuar la consulta en nuestro WhatsApp.', next: null, urlButtons: [{ title: 'Abrir WhatsApp', url: '' }] }],
  } },
  { id: 'reel-catalog', title: 'Ofrecé un producto destacado en reels', description: 'Respondé en privado a los comentarios sobre un producto con el detalle vinculado al catálogo.', category: 'comments', source: 'comment', goals: ['engagement', 'traffic', 'sales'], mode: 'advanced', setup: 'Seleccioná un reel que tenga un producto asociado en Catálogo y adaptá la palabra clave.', graph: {
    trigger: comment('producto'), start: 'product', nodes: [{ id: 'product', type: 'product', next: null }],
  } },
  { id: 'live-reply', title: 'Respuesta durante un vivo', description: 'Mandá información o un enlace por privado a las personas que comentan mientras estás transmitiendo.', category: 'live', source: 'live', goals: ['engagement', 'traffic', 'sales'], mode: 'guided', guided: { template: 'live-reply', preset: { title: 'Responder durante un vivo', matching: 'smart', keyword: 'info', text: '¡Gracias por participar del vivo! Acá te compartimos la información que pediste.' } }, setup: 'Elegí una palabra clave o todos los comentarios. Instagram permite enviar una única respuesta privada durante el vivo; podés agregar enlaces en el texto.', graph: {
    trigger: { ...newFlowGraph('LIVE_COMMENT').trigger, keyword: 'info' }, start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias por participar del vivo! Acá te compartimos la información que pediste.', next: null }],
  } },
  { id: 'dm-follow-up', title: 'Enviá un seguimiento de una consulta', description: 'Respondé una solicitud de seguimiento y programá un recordatorio breve si continúa habilitada la ventana de mensajería.', category: 'messages', source: 'dm', goals: ['engagement', 'sales'], mode: 'advanced', setup: 'Adaptá los mensajes y la demora. Se verificará la elegibilidad de Instagram antes de enviar el recordatorio.', graph: {
    trigger: dm('seguimiento', 'exact'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias! Te escribiremos nuevamente en un rato para saber si necesitás más ayuda.', next: 'delay' }, { id: 'delay', type: 'delay', minutes: 60, next: 'reminder' }, { id: 'reminder', type: 'message', text: '¿Pudiste resolver tu consulta? Si tenés más dudas, escribinos por acá.', next: null }],
  } },
];
