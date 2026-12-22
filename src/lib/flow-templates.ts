import { newFlowGraph, type FlowGraph } from './flow-engine-graph';

export type TemplateCategory = 'comments' | 'stories' | 'messages' | 'ai' | 'sales';
export type FlowTemplate = {
  id: string;
  title: string;
  description: string;
  category: TemplateCategory;
  setup: string;
  graph: FlowGraph;
};
const dm = (keyword: string, mode: FlowGraph['trigger']['mode'] = 'smart', storyReply = false): FlowGraph['trigger'] => ({ ...newFlowGraph().trigger, keyword, mode, storyReply });
const comment = (keyword: string, publicReply?: string): FlowGraph['trigger'] => ({ ...newFlowGraph('COMMENT').trigger, keyword, publicReply: publicReply ?? null });

export const flowTemplateGallery: FlowTemplate[] = [
  { id: 'comment-links', title: 'Enviá un enlace por comentario', description: 'Compartí una promoción, recurso o página de compra cuando alguien comenta tu publicación.', category: 'comments', setup: 'Elegí la publicación y agregá tu enlace antes de guardar o publicar.', graph: {
    trigger: comment('link', '¡Te escribimos por privado!'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias por tu interés! Acá tenés el enlace que pediste: [AGREGÁ TU ENLACE]', next: null }],
  } },
  { id: 'story-links', title: 'Respondé historias con enlaces', description: 'Cuando alguien responda una historia, compartí el recurso y seguí la conversación.', category: 'stories', setup: 'Seleccioná una historia si querés limitar el alcance y agregá tu enlace antes de guardar o publicar.', graph: {
    trigger: dm('', 'any', true), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Gracias por responder nuestra historia! Acá podés conocer más:', next: null, urlButtons: [{ title: 'Ver más', url: '' }] }],
  } },
  { id: 'default-dm', title: 'Respuesta de bienvenida', description: 'Recibí consultas generales e invitá a elegir el motivo del mensaje.', category: 'messages', setup: 'Personalizá el saludo y las opciones. Este flujo se activa ante cualquier DM sin otra regla coincidente.', graph: {
    trigger: dm('', 'any'), start: 'welcome', nodes: [{ id: 'welcome', type: 'message', text: '¡Hola! Gracias por escribirnos. ¿Querés información o atención personalizada?', quickReplies: ['Info', 'Asesor'], next: 'wait' }, { id: 'wait', type: 'wait', field: 'consulta', next: 'condition' }, { id: 'condition', type: 'condition', value: 'info', yes: 'info', no: 'human' }, { id: 'info', type: 'message', text: 'Contanos qué información necesitás y nuestro equipo te va a ayudar.', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'ai-faq', title: 'Preguntas frecuentes con IA', description: 'Respondé dudas a partir del conocimiento aprobado de tu negocio.', category: 'ai', setup: 'Cargá preguntas y respuestas en la sección IA. Cuando falte información adecuada, el flujo termina.', graph: {
    trigger: dm('pregunta sobre el negocio, sus productos o servicios', 'intent'), start: 'answer', nodes: [{ id: 'answer', type: 'ai', next: null }],
  } },
  { id: 'capture-email', title: 'Capturá el email de un interesado', description: 'Solicitá consentimiento, guardá el correo y etiquetá al contacto para seguimiento.', category: 'sales', setup: 'Adaptá la finalidad y el texto de consentimiento al uso que harás del correo.', graph: {
    trigger: dm('novedades'), start: 'consent', nodes: [{ id: 'consent', type: 'message', text: '¿Querés recibir información sobre nuestras novedades por email?', quickReplies: ['Sí', 'No'], next: 'answer' }, { id: 'answer', type: 'wait', next: 'consented' }, { id: 'consented', type: 'condition', value: 'sí', yes: 'ask', no: 'decline' }, { id: 'ask', type: 'message', text: '¡Genial! Escribí tu dirección de correo electrónico.', next: 'capture' }, { id: 'capture', type: 'wait', field: 'email', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'email-capturado', next: 'done' }, { id: 'done', type: 'message', text: '¡Gracias! Guardamos tu email para enviarte las novedades que solicitaste.', next: null }, { id: 'decline', type: 'message', text: '¡De acuerdo! Si necesitás algo podés escribirnos por acá.', next: null }],
  } },
  { id: 'qualify-lead', title: 'Calificá consultas comerciales', description: 'Identificá si necesita precio o asesoría y guardá su interés.', category: 'sales', setup: 'Editá la palabra clave y las respuestas de acuerdo con tus servicios.', graph: {
    trigger: dm('info'), start: 'ask', nodes: [{ id: 'ask', type: 'message', text: '¡Hola! ¿Te interesa conocer el precio o recibir asesoramiento?', quickReplies: ['Precio', 'Asesoramiento'], next: 'wait' }, { id: 'wait', type: 'wait', field: 'interes', next: 'route' }, { id: 'route', type: 'condition', value: 'precio', yes: 'priceTag', no: 'helpTag' }, { id: 'priceTag', type: 'tag', tag: 'consulta-precio', next: 'price' }, { id: 'price', type: 'message', text: '¡Perfecto! Vamos a revisar tu consulta para compartirte la información correcta.', next: 'human' }, { id: 'helpTag', type: 'tag', tag: 'asesoramiento', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'affiliate-products', title: 'Productos vinculados al catálogo', description: 'Envía información y el enlace del producto asociado a la publicación comentada.', category: 'comments', setup: 'Vinculá el ID de publicación y el enlace autorizado del producto en Catálogo. Si falta el producto, no se envía la respuesta.', graph: {
    trigger: comment('info'), start: 'product', nodes: [{ id: 'product', type: 'product', next: null }],
  } },
  { id: 'ask-price', title: 'Registrá solicitudes de presupuesto', description: 'Preguntá qué producto o servicio busca la persona y derivá la consulta.', category: 'sales', setup: 'Configurá la palabra clave y el tipo de consulta que querés recibir.', graph: {
    trigger: dm('precio'), start: 'ask', nodes: [{ id: 'ask', type: 'message', text: '¡Gracias por tu interés! ¿Qué producto o servicio necesitás cotizar?', next: 'capture' }, { id: 'capture', type: 'wait', field: 'producto_consultado', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'presupuesto', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
  { id: 'handoff', title: 'Derivá a una persona', description: 'Confirma la solicitud de asistencia, etiqueta y pausa la automatización del contacto.', category: 'messages', setup: 'Adaptá el mensaje de bienvenida al horario de atención de tu negocio.', graph: {
    trigger: dm('asesor'), start: 'reply', nodes: [{ id: 'reply', type: 'message', text: '¡Claro! Nuestro equipo va a continuar la conversación por acá.', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'atencion-humana', next: 'human' }, { id: 'human', type: 'handoff' }],
  } },
];
