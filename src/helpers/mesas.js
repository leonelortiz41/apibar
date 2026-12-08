import crypto from "crypto";
import { queryAsync } from "../db.js";

// Mapa en memoria sincronizado con la tabla `mesas_tokens` (no se expone en GET /configuracion-web)
let mapaTokensMesa = new Map();

export function generarTokenCorto() {
  return crypto.randomInt(100000, 999999).toString();
}

export const esTokenMesaValido = (tokenRecibido, tokenVigente) => {
  const recibido = String(tokenRecibido || "").trim();
  const vigente = String(tokenVigente || "").trim();
  if (!recibido || !vigente) return false;

  const bufRecibido = Buffer.from(recibido, "utf8");
  const bufVigente = Buffer.from(vigente, "utf8");
  if (bufRecibido.length !== bufVigente.length) return false;

  return crypto.timingSafeEqual(bufRecibido, bufVigente);
};

export const cargarMapaTokensMesa = async () => {
  const rows = await queryAsync(
    "SELECT numero_mesa, token, activa FROM mesas_tokens"
  );
  const nuevoMapa = new Map();
  for (const row of rows) {
    const num = Number(row.numero_mesa);
    if (Number.isInteger(num) && num > 0) {
      nuevoMapa.set(num, {
        token: String(row.token || "").trim(),
        activa: Boolean(row.activa)
      });
    }
  }
  mapaTokensMesa = nuevoMapa;
  return mapaTokensMesa;
};

export const obtenerMapaTokensMesa = async () => {
  if (mapaTokensMesa.size === 0) {
    await cargarMapaTokensMesa();
  }
  return mapaTokensMesa;
};

export const rotarTokensMesa = async (numeroMesa = null) => {
  const mesaPuntual =
    numeroMesa != null && Number.isInteger(Number(numeroMesa)) && Number(numeroMesa) > 0
      ? Number(numeroMesa)
      : null;

  if (mesaPuntual !== null) {
    const nuevoToken = generarTokenCorto();
    await queryAsync(
      "UPDATE mesas_tokens SET token = ? WHERE numero_mesa = ?",
      [nuevoToken, mesaPuntual]
    );
    await cargarMapaTokensMesa();
    return { [String(mesaPuntual)]: nuevoToken };
  }

  const rows = await queryAsync("SELECT numero_mesa FROM mesas_tokens");
  const actualizados = {};
  for (const row of rows) {
    const num = Number(row.numero_mesa);
    const nuevoToken = generarTokenCorto();
    await queryAsync(
      "UPDATE mesas_tokens SET token = ? WHERE numero_mesa = ?",
      [nuevoToken, num]
    );
    actualizados[String(num)] = nuevoToken;
  }
  await cargarMapaTokensMesa();
  return actualizados;
};