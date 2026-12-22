import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowDown, ArrowRight, ArrowUpRight, BrainCircuit, Camera,
  Check, ChevronDown, CircleCheck, Headphones, LayoutDashboard, Link2,
  MessageCircle, MessagesSquare, Plus, Send, ShieldCheck, ShoppingBag,
  SlidersHorizontal, Store, UsersRound, Workflow, Zap,
} from 'lucide-react';
import styles from './page.module.css';

const portal = '/portal/login';
const signup = '/portal/signup';
const privacy = 'https://www.smartbrew.tech/politica-de-privacidad';

function Brand() {
  return <Link href="/" className={styles.brand} aria-label="SmartBrew Flow, inicio">
    <span className={styles.brandMark}><Workflow size={22} strokeWidth={2.25} aria-hidden="true" /></span>
    <span>SmartBrew <b>Flow</b></span>
  </Link>;
}

function InstagramMark() {
  return <span className={styles.instagramMark}><Camera size={18} aria-hidden="true" /></span>;
}

function Example() {
  return <figure className={styles.demo} aria-label="Ejemplo de automatización de un comentario de Instagram">
    <div className={styles.demoTop}><InstagramMark /><span>Instagram</span><span className={styles.demoLabel}>Ejemplo de automatización</span></div>
    <div className={styles.demoContent}>
      <div className={styles.comment}>
        <span className={styles.avatar}>M</span>
        <div><p className={styles.smallLabel}>Comentario recibido</p><p className={styles.demoText}>¡Info por favor! 🙌</p></div>
        <MessageCircle size={19} className={styles.commentIcon} aria-hidden="true" />
      </div>
      <div className={styles.connector} aria-hidden="true"><ArrowDown size={16} /></div>
      <div className={styles.rule}>
        <div className={styles.ruleHeader}>
          <span className={styles.ruleIcon}><Workflow size={19} aria-hidden="true" /></span>
          <div><p className={styles.smallLabel}>SmartBrew Flow</p><p className={styles.ruleTitle}>Regla de información</p></div>
          <span className={styles.active}><span /> Activa</span>
        </div>
        <div className={styles.ruleBody}><span>Palabra clave</span><span className={styles.keyword}>info</span><CircleCheck size={17} aria-hidden="true" /></div>
      </div>
      <div className={styles.connector} aria-hidden="true"><ArrowDown size={16} /></div>
      <div className={styles.reply}>
        <div className={styles.replyTop}><Send size={15} aria-hidden="true" /><span>Respuesta privada automática</span></div>
        <p>¡Hola! Gracias por tu interés. Acá podés encontrar toda la información de nuestros productos. ✨</p>
        <span className={styles.sent}><Check size={13} aria-hidden="true" /> Ejemplo de respuesta</span>
      </div>
    </div>
    <figcaption className={styles.demoBottom}><Zap size={14} aria-hidden="true" /> Una interacción, una respuesta en automático.</figcaption>
  </figure>;
}

const featureCards = [
  {
    icon: MessageCircle,
    title: 'Comentarios que se convierten en DMs',
    copy: 'Cuando alguien comenta tu publicación con una palabra clave, Flow puede enviarle una respuesta privada y una confirmación pública.',
  },
  {
    icon: MessagesSquare,
    title: 'Mensajes atendidos en automático',
    copy: 'Definí tus propias reglas. El reconocimiento de expresiones frecuentes y errores de escritura ayuda a detectar lo que te están pidiendo.',
  },
  {
    icon: Camera,
    title: 'Historias que generan oportunidades',
    copy: 'Respondé a reacciones o palabras de tus historias y compartí enlaces con botones desde el DM.',
  },
  {
    icon: Workflow,
    title: 'Conversaciones a tu medida',
    copy: 'Empezá con una plantilla o creá un flujo con preguntas, condiciones, etiquetas y demoras programadas.',
  },
  {
    icon: BrainCircuit,
    title: 'Respuestas con IA',
    copy: 'Prepará el conocimiento de tu negocio y activá el reconocimiento inteligente de consultas para encontrar una respuesta aprobada.',
  },
  {
    icon: UsersRound,
    title: 'Equipo, contactos e Inbox',
    copy: 'Organizá los datos de tus contactos, asigná conversaciones y respondé personalmente cuando haga falta.',
  },
];

const steps = [
  { icon: UsersRound, title: 'Creá tu cuenta', copy: 'Confirmá tu email, elegí tu contraseña y accedé al espacio de trabajo de tu negocio.' },
  { icon: SlidersHorizontal, title: 'Explorá las automatizaciones', copy: 'Conocé el editor de flujos y las plantillas que podés usar para tu negocio.' },
  { icon: Camera, title: 'Conectá y activá Instagram', copy: 'Cuando Meta habilite los permisos para tu cuenta profesional, vinculala y activá tus automatizaciones.' },
];

const cases = [
  { icon: ShoppingBag, title: 'Tiendas online', copy: 'Respondé consultas de precios, enviá enlaces de compra y compartí información de tus productos.' },
  { icon: Store, title: 'Emprendimientos', copy: 'Atendé las preguntas frecuentes sobre tus servicios, horarios o formas de contacto.' },
  { icon: Headphones, title: 'Negocios y creadores', copy: 'Compartí recursos o contenido con las personas que expresan interés en tus publicaciones.' },
];

const questions = [
  { question: '¿Cómo puedo acceder a SmartBrew Flow?', answer: 'Registrate con tu email, confirmalo mediante el enlace que recibís y elegí tu contraseña para acceder al dashboard. Si ya tenés una cuenta, iniciá sesión. Para sumarte al espacio de un equipo existente, podés aceptar la invitación que recibiste por email.' },
  { question: '¿Qué cuenta de Instagram necesito?', answer: 'Una cuenta profesional de Instagram (empresa o creador). La conexión y el envío de mensajes a través de Flow requieren los permisos correspondientes de Meta, cuya habilitación general para terceros está pendiente.' },
  { question: '¿Necesito saber programar?', answer: 'Creá una automatización con el asistente de plantillas o conectá pasos en el editor visual. Con tu cuenta de Instagram habilitada, podés probar el recorrido, guardar un borrador, publicar y pausar el flujo.' },
  { question: '¿Puedo responder personalmente?', answer: 'Sí. Desde Inbox podés consultar una conversación, asignarla a tu equipo, pausar las respuestas automáticas y responder dentro de la ventana habilitada por Instagram.' },
  { question: '¿Cómo se protege mi cuenta?', answer: 'La autorización se realiza en Instagram. Las credenciales de conexión se guardan cifradas y podés desvincular tu cuenta desde la configuración de Flow.' },
];

function ActivityPreview() {
  return <div className={styles.activityPreview} aria-label="Ejemplo del resumen de actividad del dashboard">
    <aside className={styles.previewNav} aria-hidden="true">
      <span className={styles.previewBrand}><Workflow size={19} /></span><LayoutDashboard size={18} /><Workflow size={18} /><MessagesSquare size={18} /><SlidersHorizontal size={18} />
    </aside>
    <div className={styles.previewBody}>
      <div className={styles.previewHeading}><div><span>Instagram / Resumen</span><h3>Tu actividad</h3></div><span className={styles.connected}><span /> Conectado</span></div>
      <div className={styles.previewMetrics}><div><span>Interacciones</span><strong>24</strong></div><div><span>Respuestas aceptadas</span><strong>19</strong></div><div><span>Reglas activas</span><strong>3</strong></div></div>
      <div className={styles.previewList}>
        <div><span className={styles.previewIcon}><MessageCircle size={15} /></span><span>¿Dónde puedo comprar?</span><span className={styles.previewStatus}>Aceptada</span></div>
        <div><span className={styles.previewIcon}><MessageCircle size={15} /></span><span>Info por favor</span><span className={styles.previewStatus}>Aceptada</span></div>
        <div><span className={styles.previewIcon}><MessagesSquare size={15} /></span><span>Hola, tengo una consulta</span><span className={styles.previewPending}>Pendiente</span></div>
      </div>
      <p className={styles.previewCaption}>Vista ilustrativa con datos de ejemplo</p>
    </div>
  </div>;
}

export default function FlowInstitutionalPage() {
  return <div className={styles.page}>
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Brand />
        <nav className={styles.nav} aria-label="Navegación del sitio">
          <a href="#producto">Producto</a><a href="#como-funciona">Cómo funciona</a><a href="#casos">Para quién</a><a href="#preguntas">Preguntas frecuentes</a>
        </nav>
        <div className={styles.headerActions}>
          <details className={styles.mobileNav}><summary aria-label="Abrir menú"><ChevronDown size={20} /></summary><nav aria-label="Navegación móvil"><a href="#producto">Producto</a><a href="#como-funciona">Cómo funciona</a><a href="#casos">Para quién</a><a href="#preguntas">Preguntas frecuentes</a></nav></details>
          <Link href={portal} className={styles.headerButton}>Iniciar sesión <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </header>
    <main>
      <section className={styles.heroSection}>
        <div className={styles.hero}>
          <div className={styles.heroCopy}>
            <div className={styles.heroChannel}><InstagramMark /> Automatización de Instagram</div>
            <h1>Transformá tus<br className={styles.desktopBreak} /> interacciones en <em>conversaciones.</em></h1>
            <p>Respondé mensajes y comentarios en automático, compartí información de tu negocio y atendé más consultas desde una sola plataforma.</p>
            <div className={styles.heroActions}>
              <Link href={signup} className={styles.primaryButton}>Crear cuenta <ArrowRight size={19} aria-hidden="true" /></Link>
              <a href="#como-funciona" className={styles.secondaryButton}>Ver cómo funciona <ArrowDown size={17} aria-hidden="true" /></a>
            </div>
            <p className={styles.heroFootnote}><ShieldCheck size={16} aria-hidden="true" /> Registro abierto · Conexión y automatización sujetas a los permisos de Meta</p>
          </div>
          <Example />
        </div>
      </section>
      <section id="producto" className={styles.section}>
        <div className={styles.sectionIntro}>
          <span className={styles.sectionLabel}>El producto</span>
          <h2>Las conversaciones de tu negocio,<br className={styles.desktopBreak} /> bajo tu control.</h2>
          <p>Configurá qué querés responder, cuándo responder y revisá el resultado de cada interacción.</p>
        </div>
        <div className={styles.featureGrid}>
          {featureCards.map(({ icon: Icon, title, copy }, index) => <article key={title} className={styles.feature}>
            <span className={`${styles.featureIcon} ${styles[`featureIcon${index}`]}`}><Icon size={26} strokeWidth={1.9} aria-hidden="true" /></span><h3>{title}</h3><p>{copy}</p>
          </article>)}
        </div>
        <div className={styles.dashboardFeature}>
          <div className={styles.dashboardCopy}>
            <span className={styles.sectionLabel}>Tu espacio de trabajo</span>
            <h3>Conocé qué está pasando en tu Instagram.</h3>
            <p>Identificá qué flujos están activos, consultá las respuestas aceptadas por Meta y seguí las conversaciones, captación y aperturas de enlaces.</p>
            <ul>{['Estado de tu conexión y automatizaciones', 'Contactos, equipo e Inbox de conversaciones', 'Actividad, resultados y clics de enlaces con seguimiento'].map(item => <li key={item}><CircleCheck size={18} aria-hidden="true" />{item}</li>)}</ul>
            <Link href={signup} className={styles.textLink}>Crear cuenta <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
          <ActivityPreview />
        </div>
      </section>
      <section id="como-funciona" className={styles.stepsSection}>
        <div className={styles.section}>
          <div className={styles.sectionIntro}>
            <span className={styles.sectionLabel}>Cómo funciona</span><h2>Empezá en tres pasos.</h2><p>Registrate y prepará tus automatizaciones desde la aplicación.</p>
          </div>
          <ol className={styles.stepsGrid}>
            {steps.map(({ icon: Icon, title, copy }) => <li key={title}><div className={styles.stepTop}><span className={styles.stepIcon}><Icon size={24} aria-hidden="true" /></span></div><h3>{title}</h3><p>{copy}</p></li>)}
          </ol>
          <div className={styles.stepsCta}><Link href={signup} className={styles.primaryButton}>Crear cuenta <ArrowRight size={19} aria-hidden="true" /></Link></div>
        </div>
      </section>
      <section id="casos" className={`${styles.section} ${styles.casesSection}`}>
        <div className={styles.caseVisual} aria-label="Ejemplos de consultas de clientes">
          <Image src="/flow/emprendedora.webp" alt="Emprendedora consultando su teléfono mientras trabaja en su negocio" fill sizes="(max-width: 780px) 100vw, 50vw" className={styles.caseImage} />
          <div className={styles.caseMessages}>
            <div className={styles.caseBubble}><MessageCircle size={21} aria-hidden="true" /><span>¿Me pasás el precio?</span></div>
            <div className={styles.caseBubble}><Link2 size={21} aria-hidden="true" /><span>¿Dónde lo compro?</span></div>
            <div className={styles.caseBubble}><MessagesSquare size={21} aria-hidden="true" /><span>¡Quiero saber más!</span></div>
          </div>
        </div>
        <div className={styles.caseCopy}>
          <span className={styles.sectionLabel}>Para tu negocio</span><h2>Más tiempo para lo que hacés mejor.</h2>
          <p>Flow te ayuda a organizar las consultas que llegan por Instagram para que puedas concentrarte en tu negocio.</p>
          <div className={styles.caseList}>{cases.map(({ icon: Icon, title, copy }) => <article key={title}><span><Icon size={21} aria-hidden="true" /></span><div><h3>{title}</h3><p>{copy}</p></div></article>)}</div>
        </div>
      </section>
      <section id="preguntas" className={`${styles.section} ${styles.faqSection}`}>
        <div className={styles.faqIntro}><span className={styles.sectionLabel}>Preguntas frecuentes</span><h2>Todo lo que necesitás saber.</h2><p>Conocé cómo empezar y gestionar tu cuenta de Instagram desde Flow.</p></div>
        <div className={styles.questions}>{questions.map(({ question, answer }) => <details key={question}><summary>{question}<Plus size={22} aria-hidden="true" /></summary><p>{answer}</p></details>)}</div>
      </section>
      <section className={styles.ctaSection}>
        <div className={styles.ctaInner}>
          <Workflow size={37} strokeWidth={1.75} aria-hidden="true" />
          <h2>Tu próximo mensaje,<br className={styles.desktopBreak} /> en automático.</h2>
          <p>Creá tu cuenta y conocé las herramientas de automatización de tu negocio.</p>
          <Link href={signup} className={styles.ctaButton}>Crear cuenta <ArrowRight size={19} aria-hidden="true" /></Link>
        </div>
      </section>
    </main>
    <footer className={styles.footer}>
      <div className={styles.footerInner}><Brand /><span>Automatización de Instagram, un producto de SmartBrew.</span><nav aria-label="Enlaces del pie de página"><a href="https://www.smartbrew.tech/">SmartBrew <ArrowUpRight size={13} aria-hidden="true" /></a><a href={privacy}>Privacidad</a><Link href={portal}>Iniciar sesión</Link><Link href={signup}>Crear cuenta</Link></nav></div>
    </footer>
  </div>;
}
