import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Política de privacidad | SmartBrew",
  description:
    "Información sobre cómo SmartBrew recopila, utiliza y protege los datos personales.",
  alternates: { canonical: "/politica-de-privacidad" },
};

const sections = [
  {
    id: "datos-que-tratamos",
    title: "1. Datos que tratamos",
    content: (
      <>
        <p>
          Cuando interactuás con SmartBrew a través de Instagram, podemos recibir
          datos que Meta pone a disposición de la aplicación, como tu identificador
          de usuario, nombre de usuario, comentarios, mensajes, identificadores de
          publicaciones y la fecha y hora de la interacción.
        </p>
        <p>
          También podemos registrar información técnica necesaria para operar y
          proteger el servicio, como el estado de entrega de los eventos, códigos de
          error y registros de actividad. No solicitamos contraseñas de Instagram ni
          datos de pago.
        </p>
        <p>
          Los negocios que se registran en el portal proporcionan su correo electrónico,
          el nombre de su espacio de trabajo y una contraseña protegida mediante hash,
          además de los datos de la cuenta profesional
          que autorizan en Instagram. Guardamos cifrado el token de autorización
          de esa cuenta. También guardamos las reglas de respuesta que configura
          el negocio.
        </p>
        <p>
          En SmartBrew Flow los negocios pueden organizar sus espacios de trabajo,
          invitar colaboradores y administrar conversaciones y fichas de contactos.
          Estas fichas pueden incluir identificadores de Instagram, etiquetas, notas
          y datos que el contacto haya proporcionado, como correo o teléfono.
          Cuando el negocio activa la medición de enlaces de sus automatizaciones,
          Flow contabiliza las solicitudes de apertura de cada enlace. Esta métrica
          es agregada y no guarda la identidad del contacto ni su dirección IP.
        </p>
      </>
    ),
  },
  {
    id: "finalidades",
    title: "2. Para qué usamos los datos",
    content: (
      <>
        <p>Utilizamos la información únicamente para:</p>
        <ul>
          <li>confirmar el correo y habilitar el acceso al portal;</li>
          <li>detectar comentarios o mensajes que soliciten información;</li>
          <li>identificar el producto relacionado con una publicación;</li>
          <li>responder por Instagram con información y enlaces solicitados;</li>
          <li>ejecutar las respuestas que cada negocio configura para su propia cuenta profesional;</li>
          <li>permitir al negocio atender manualmente mensajes entrantes y consultar el resultado de sus respuestas;</li>
          <li>administrar publicaciones y moderar interacciones;</li>
          <li>diagnosticar errores, prevenir abusos y mantener la seguridad.</li>
        </ul>
        <p>
          No vendemos datos personales ni los utilizamos para elaborar perfiles de
          publicidad basada en información sensible.
        </p>
      </>
    ),
  },
  {
    id: "meta",
    title: "3. Integración con Meta e Instagram",
    content: (
      <p>
        SmartBrew utiliza la API oficial de Instagram para publicar contenido,
        recibir eventos de comentarios y mensajes y responder a esas interacciones.
        El negocio que conecta una cuenta elige y autoriza las funciones utilizadas.
        Las reglas automatizadas responden a mensajes o comentarios iniciados por
        usuarios de Instagram; el negocio puede pausarlas y atender mensajes entrantes
        personalmente. Cada negocio tiene acceso únicamente a la actividad de su
        propia conexión. El uso de Instagram también está sujeto a las condiciones
        y políticas de privacidad de Meta.
      </p>
    ),
  },
  {
    id: "proveedores",
    title: "4. Proveedores y transferencias",
    content: (
      <>
      <p>
        Para operar el servicio podemos utilizar proveedores de infraestructura,
        alojamiento, base de datos y procesamiento de tareas, incluidos Meta,
        Vercel, Upstash/QStash y Resend para el envío de correos de acceso. Estos proveedores pueden procesar información en
        otros países y actúan bajo sus propias condiciones de seguridad y
        privacidad. Solo compartimos los datos necesarios para prestar el servicio
        o cumplir una obligación legal.
      </p>
      <p>
        Si el negocio habilita la inteligencia artificial, Flow puede enviar el texto
        de la consulta a OpenAI para clasificar su intención y seleccionar una respuesta
        aprobada. Se omiten los identificadores de la cuenta y se filtran direcciones de
        correo y teléfonos detectables en el texto. El negocio puede desactivar la función.
      </p>
      </>
    ),
  },
  {
    id: "afiliados",
    title: "5. Enlaces de afiliados",
    content: (
      <p>
        Algunos mensajes y páginas contienen enlaces de afiliados de terceros, como
        Mercado Libre. Si realizás una compra mediante esos enlaces, SmartBrew puede
        recibir una comisión sin costo adicional para vos. Al abrir un enlace,
        pasás al sitio del tercero y se aplican sus propias políticas. SmartBrew no
        recibe ni almacena los datos de pago de esas compras.
      </p>
    ),
  },
  {
    id: "conservacion",
    title: "6. Conservación y seguridad",
    content: (
      <>
        <p>
          Conservamos los datos y registros durante el tiempo necesario para operar,
          solucionar incidentes y cumplir obligaciones aplicables. Aplicamos medidas
          técnicas y organizativas razonables para limitar el acceso, proteger las
          credenciales y reducir el riesgo de pérdida, uso indebido o acceso no
          autorizado. Ningún sistema conectado a internet puede garantizar seguridad
          absoluta.
        </p>
        <p>
          Los enlaces de confirmación del registro vencen a los 30 minutos. Los
          datos de registros pendientes y los contadores de intentos de registro
          se eliminan mediante el proceso diario una vez vencidos. Los contadores
          utilizan una huella de la dirección IP, sin guardar la dirección original.
        </p>
        <p>
          Para el portal de automatización, conservamos los últimos 30 días de
          actividad de mensajes, comentarios y resultados necesarios para que el
          negocio consulte sus respuestas. Un proceso diario elimina los registros
          vencidos. Los mensajes anulados dejan de estar disponibles para responder;
          los datos de automatización vinculados a la conexión se eliminan al
          desconectar o revocar el acceso. Los datos de cuenta y reglas se conservan
          mientras la conexión siga vinculada al portal.
        </p>
        <p>
          Las fichas de contactos, etiquetas y datos aportados por el negocio se conservan
          mientras la autorización vigente lo permita o hasta que el negocio elimine el
          contacto. Los mensajes del Inbox se eliminan con el mismo plazo de 30 días.
        </p>
      </>
    ),
  },
  {
    id: "derechos",
    title: "7. Tus derechos",
    content: (
      <p>
        Podés solicitar información, acceso, corrección o eliminación de tus datos,
        así como oponerte a su tratamiento cuando corresponda. Para proteger tu
        cuenta, podemos pedirte información razonable para verificar tu identidad.
      </p>
    ),
  },
  {
    id: "eliminacion-de-datos",
    title: "8. Eliminación de datos",
    content: (
      <>
        <p>
          Para solicitar la eliminación de datos asociados a Instagram, enviá un
          mensaje directo a la cuenta oficial de SmartBrew con el texto
          <strong> “ELIMINAR DATOS”</strong> e indicá el nombre de usuario afectado.
          Confirmaremos la recepción y, una vez validada la identidad, eliminaremos
          los datos que deban suprimirse de nuestros sistemas activos.
        </p>
        <p>
          También podés retirar desde Instagram el acceso concedido a aplicaciones
          y sitios web. La revocación detiene el acceso futuro, pero no sustituye una
          solicitud de eliminación de información previamente almacenada.
        </p>
        <p>
          Cuando solicitás la eliminación desde las opciones de Apps y sitios web de
          Meta, SmartBrew procesa automáticamente los datos vinculados a esa conexión
          y devuelve a Meta un código y un enlace para consultar el estado de la
          solicitud. Se eliminan el token cifrado, las sesiones y los datos de prueba
          vinculados a esa autorización, así como las reglas y la actividad de
          automatización de la conexión eliminada. Conservamos únicamente registros técnicos
          mínimos sin el identificador de Instagram en claro: un hash para impedir
          que un callback antiguo afecte una autorización nueva y el comprobante
          necesario para que el enlace de estado siga funcionando.
        </p>
      </>
    ),
  },
  {
    id: "menores",
    title: "9. Menores de edad",
    content: (
      <p>
        El servicio no está dirigido intencionalmente a menores de 13 años. Si
        advertimos que recibimos datos de un menor sin autorización válida,
        adoptaremos medidas razonables para eliminarlos.
      </p>
    ),
  },
  {
    id: "cambios",
    title: "10. Cambios y contacto",
    content: (
      <p>
        Podemos actualizar esta política para reflejar cambios legales, técnicos o
        funcionales. Publicaremos aquí la versión vigente y su fecha de
        actualización. Para consultas de privacidad, escribinos por mensaje directo
        a la cuenta oficial de SmartBrew en Instagram.
      </p>
    ),
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="legal-page">
      <header className="legal-header">
        <Link href="/" className="brand" aria-label="Volver a SmartBrew">
          <Image
            src="/smartbrew-logo.png"
            alt=""
            width={44}
            height={44}
            className="brand-mark"
            priority
          />
          <span className="brand-name">
            <strong>Smart</strong>Brew
          </span>
        </Link>
        <Link href="/" className="legal-back-link">
          <ArrowLeft aria-hidden="true" size={16} /> Volver al inicio
        </Link>
      </header>

      <main className="legal-main">
        <div className="legal-hero">
          <span className="section-kicker">
            <ShieldCheck aria-hidden="true" size={16} /> Privacidad y datos
          </span>
          <h1>Política de privacidad</h1>
          <p className="legal-intro">
            Esta política explica cómo SmartBrew recopila, utiliza, comparte y
            protege información cuando usás nuestro sitio o interactuás con nuestras
            funciones conectadas a Instagram.
          </p>
          <p className="legal-updated">Última actualización: 13 de noviembre de 2026</p>
        </div>

        <div className="legal-layout">
          <aside className="legal-index" aria-label="Contenido de la política">
            <span>Contenido</span>
            <nav>
              {sections.map((section) => (
                <a href={`#${section.id}`} key={section.id}>
                  {section.title}
                </a>
              ))}
            </nav>
          </aside>

          <article className="legal-content">
            <section className="legal-summary">
              <h2>Responsable</h2>
              <p>
                SmartBrew es el responsable del tratamiento descrito en esta
                política. El servicio se opera desde Argentina y ofrece selección
                de productos, contenidos y un portal de automatización de mensajes
                y comentarios de Instagram para negocios registrados.
              </p>
            </section>

            {sections.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                {section.content}
              </section>
            ))}
          </article>
        </div>
      </main>

      <footer className="legal-footer">
        <span>© {new Date().getFullYear()} SmartBrew</span>
        <Link href="/productos">Ver productos</Link>
      </footer>
    </div>
  );
}
