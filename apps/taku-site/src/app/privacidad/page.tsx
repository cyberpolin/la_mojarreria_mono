import type { Metadata } from "next";
import {
  LegalList,
  LegalPage,
  LegalSection,
} from "../../components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Politica de privacidad | TAKU",
  description:
    "Como TAKU trata los datos de los mensajes de WhatsApp, Messenger e Instagram que recibe por cuenta de los negocios.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Politica de privacidad"
      intro="TAKU es una plataforma para negocios de comida que reune en una sola bandeja los mensajes que sus clientes envian por WhatsApp, Facebook Messenger e Instagram, y les ayuda a tomar y entregar pedidos. Esta politica explica que datos tratamos, para que y como pedir que se eliminen."
    >
      <LegalSection title="Quien es responsable">
        <p>
          Cada negocio que usa TAKU decide conectar sus canales y es responsable
          de la relacion con sus clientes. TAKU trata los datos por cuenta de
          ese negocio, solo para prestarle el servicio.
        </p>
      </LegalSection>

      <LegalSection title="Que datos tratamos">
        <p>
          Cuando una persona escribe a un negocio conectado a TAKU, recibimos y
          guardamos:
        </p>
        <LegalList
          items={[
            "El identificador que Facebook, Instagram o WhatsApp asigna a la persona para ese negocio, y su numero de telefono en el caso de WhatsApp.",
            "El nombre que se muestra en la conversacion.",
            "El texto de los mensajes enviados y recibidos, con su fecha y hora.",
            "Los datos de pedidos que la persona comparte, como direccion de entrega, productos y forma de pago.",
          ]}
        />
        <p>
          De los negocios guardamos los datos de su cuenta (nombre, correo,
          usuarios) y el token de acceso de las paginas que conectan. Los tokens
          se guardan solo en nuestros servidores y no se muestran despues de
          conectarlos.
        </p>
      </LegalSection>

      <LegalSection title="Para que los usamos">
        <LegalList
          items={[
            "Mostrar las conversaciones al negocio y permitirle responder desde TAKU.",
            "Registrar y dar seguimiento a pedidos y entregas.",
            "Enviar avisos operativos al negocio, por ejemplo cuando un pedido va retrasado.",
          ]}
        />
        <p>
          No vendemos datos, no los usamos para publicidad y no los compartimos
          con terceros, salvo con los proveedores necesarios para operar el
          servicio (alojamiento de servidores y las plataformas de Meta para
          entregar los mensajes) o cuando la ley lo exija.
        </p>
      </LegalSection>

      <LegalSection title="Datos de Facebook e Instagram">
        <p>
          TAKU usa la plataforma de Meta solo para recibir los mensajes que las
          personas envian a la pagina o cuenta de Instagram del negocio y para
          enviar las respuestas que el negocio escribe. No accedemos a otros
          datos del perfil de la persona, ni a sus contactos o publicaciones.
        </p>
      </LegalSection>

      <LegalSection title="Cuanto tiempo los conservamos">
        <p>
          Conservamos las conversaciones y pedidos mientras el negocio mantenga
          su cuenta activa, para que pueda consultar su historial. Si el negocio
          desconecta un canal o cierra su cuenta, o si una persona pide que se
          eliminen sus datos, los borramos como se explica en la pagina de{" "}
          <a
            href="/eliminacion-de-datos"
            className="font-semibold text-slate-950 underline underline-offset-2"
          >
            eliminacion de datos
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="Seguridad">
        <p>
          Las conexiones con TAKU usan cifrado HTTPS. El acceso a las
          conversaciones esta limitado a los usuarios que el negocio autoriza, y
          los mensajes entre nuestros servicios se firman para evitar que
          terceros los alteren.
        </p>
      </LegalSection>

      <LegalSection title="Tus derechos">
        <p>
          Puedes pedir acceso a tus datos, que se corrijan o que se eliminen.
          Escribe tu solicitud en la misma conversacion de WhatsApp, Messenger o
          Instagram que usaste con el negocio; el negocio la recibe en TAKU y la
          atendemos juntos.
        </p>
      </LegalSection>

      <LegalSection title="Cambios a esta politica">
        <p>
          Si cambiamos esta politica publicaremos la nueva version en esta misma
          pagina con su fecha de actualizacion.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
