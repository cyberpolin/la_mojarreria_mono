// Mirrors taku-backend's ConnectionHealth (services/liveAccountStatus.ts).
export type ConnectionHealth = "ok" | "service_unreachable" | "session_failing";

export type ConnectionHealthFields = {
  connectionHealth?: ConnectionHealth;
  recentDecryptFailures?: number;
};

export type ConnectionHealthNotice = {
  badge: string;
  detail: string;
  // Linking again by QR fixes it. Not for a service outage: regenerating the
  // QR deletes the session, which may be fine.
  relink: boolean;
};

export function connectionHealthNotice(
  number: ConnectionHealthFields,
): ConnectionHealthNotice | null {
  if (number.connectionHealth === "service_unreachable") {
    return {
      badge: "Servicio sin respuesta",
      detail:
        "El servidor de WhatsApp no respondio. Es un problema del servicio, no del telefono: no regeneres el QR, porque borraria la sesion. Si sigue asi, hay que reiniciar el servicio.",
      relink: false,
    };
  }
  if (number.connectionHealth === "session_failing") {
    const failures = number.recentDecryptFailures ?? 0;
    return {
      badge: "Sesion danada",
      detail: `${failures} mensajes no se pudieron descifrar en los ultimos 10 minutos. El servicio funciona, pero la sesion de este numero esta danada: vuelve a vincularlo con el QR.`,
      relink: true,
    };
  }
  return null;
}
