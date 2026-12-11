import type { Metadata } from "next";
import {
  LegalList,
  LegalPage,
  LegalSection,
} from "../../components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Eliminacion de datos | TAKU",
  description:
    "Como pedir que TAKU elimine tus datos de WhatsApp, Messenger e Instagram.",
};

export default function DataDeletionPage() {
  return (
    <LegalPage
      title="Eliminacion de datos"
      intro="Si escribiste a un negocio que usa TAKU por WhatsApp, Facebook Messenger o Instagram, puedes pedir que eliminemos tus datos en cualquier momento."
    >
      <LegalSection title="Como pedirlo">
        <LegalList
          items={[
            'Escribe "Eliminar mis datos" en la misma conversacion que tuviste con el negocio (WhatsApp, Messenger o Instagram).',
            "El negocio recibe tu solicitud en TAKU y te confirma por ese mismo chat.",
            "En un plazo maximo de 30 dias borramos tus mensajes, tu nombre, tu identificador de la plataforma y los datos de tus pedidos.",
          ]}
        />
        <p>
          Algunos datos de pedidos pueden conservarse de forma anonima cuando el
          negocio los necesite para su contabilidad; en ese caso ya no estaran
          ligados a tu nombre ni a tu cuenta.
        </p>
      </LegalSection>

      <LegalSection title="Si quitas la app desde Facebook">
        <p>
          Quitar a TAKU de la configuracion de tu cuenta de Facebook no borra
          por si solo los mensajes que ya enviaste al negocio. Para eso, haz la
          solicitud como se indica arriba.
        </p>
      </LegalSection>

      <LegalSection title="Si eres un negocio">
        <p>
          Puedes desconectar tu pagina de Facebook o tu cuenta de Instagram en
          cualquier momento desde la tarjeta &quot;Facebook e Instagram&quot; de
          tu panel. Al desconectarla borramos el token de acceso de esa pagina y
          dejamos de recibir sus mensajes. Para eliminar tambien el historial de
          conversaciones o tu cuenta completa, pidelo a TAKU desde tu cuenta.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
