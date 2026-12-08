import { queryAsync } from "../db.js";

export const ZONA_HORARIA = "America/Argentina/Tucuman";

export const pedidosPorIP = new Map();
export const pedidosPorTelefono = new Map();

export const limpiarTelefono = (tel = "") => String(tel).replace(/\D/g, "");

export const esTelefonoValido = (tel = "") => {
  const limpio = limpiarTelefono(tel);
  if (limpio.length < 8 || limpio.length > 13) return false;
  if (/^(.)\1+$/.test(limpio)) return false;
  if (["12345678", "123456789", "1234567890", "0987654321"].includes(limpio)) {
    return false;
  }
  return true;
};

export const registrarIntento = (mapa, clave, ventanaMs = 15 * 60 * 1000) => {
  const ahora = Date.now();
  const previos = (mapa.get(clave) || []).filter((ts) => ahora - ts < ventanaMs);
  previos.push(ahora);
  mapa.set(clave, previos);
  return previos.length;
};

export const parseIdsPausados = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const obtenerHoraMinutoZona = (timeZone = ZONA_HORARIA) => {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date());

  return {
    hora: Number(partes.find((p) => p.type === "hour")?.value || 0),
    minuto: Number(partes.find((p) => p.type === "minute")?.value || 0)
  };
};

export const esHoraCorteExacta = (timeZone = ZONA_HORARIA) => {
  const { hora, minuto } = obtenerHoraMinutoZona(timeZone);
  return hora === 0 && minuto === 30;
};

export const verificarCorteAutomaticoWeb = async () => {
  if (!esHoraCorteExacta()) return;

  const rows = await queryAsync(
    "SELECT id, tienda_abierta FROM configuracion_web WHERE id = 1 LIMIT 1"
  );

  if (rows.length && Boolean(rows[0].tienda_abierta)) {
    await queryAsync(
      "UPDATE configuracion_web SET tienda_abierta = 0 WHERE id = 1"
    );
    console.log("[Auto-Cierre] Tienda web deshabilitada a las 00:30 (tokens de mesa conservados).");
  }
};