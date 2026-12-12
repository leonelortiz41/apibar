import { Router } from "express";
import nodemailer from "nodemailer";
import { queryAsync } from "../db.js";
import {
  obtenerMapaTokensMesa,
  esTokenMesaValido,
  rotarTokensMesa
} from "../helpers/mesas.js";
import { parseIdsPausados } from "../helpers/validaciones.js";

const router = Router();

const TURNOS_ACTIVOS_VALIDOS = new Set(["MEDIODIA", "NOCHE"]);

const normalizarTurnoActivo = (turno, fallback = "NOCHE") => {
  const limpio = String(turno ?? "").trim().toUpperCase();
  return TURNOS_ACTIVOS_VALIDOS.has(limpio) ? limpio : fallback;
};

// --- ENVÍO DE REPORTE ---
router.post("/enviar-reporte", async (req, res) => {
  const { pdfBase64, fecha } = req.body;

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: "c.leonelortiz10@gmail.com",
      pass: "weqr xjfb lyzn upiq"
    }
  });

  const mailOptions = {
    from: "Bar Los Primos <c.leonelortiz10@gmail.com>",
    to: "zulmalugones21@gmail.com, carlitoleonel@gmail.com",
    subject: `Cierre de Caja - ${fecha}`,
    text: "Se adjunta el reporte de cierre de caja en formato PDF.",
    attachments: [
      {
        filename: `CIERRE_${fecha}.pdf`,
        content: pdfBase64,
        encoding: "base64"
      }
    ]
  };

  try {
    await transporter.sendMail(mailOptions);
    res.status(200).send("Correo enviado");
  } catch (error) {
    console.error("Error al enviar correo:", error);
    res.status(500).send(error.message);
  }
});

// --- VALIDACIÓN DE MESA AL CARGAR ---
router.get("/validar-mesa", async (req, res) => {
  try {
    const numeroMesa = Number.parseInt(String(req.query?.mesa ?? ""), 10);
    const tokenRecibido = String(req.query?.token ?? "").trim();

    if (
      !Number.isInteger(numeroMesa) ||
      numeroMesa <= 0 ||
      numeroMesa > 200 ||
      !tokenRecibido
    ) {
      return res.json({ valida: false });
    }

    const mapaTokens = await obtenerMapaTokensMesa();
    const registroMesa = mapaTokens.get(numeroMesa);
    const valida = Boolean(
      registroMesa &&
      registroMesa.activa &&
      esTokenMesaValido(tokenRecibido, registroMesa.token)
    );

    res.json({ valida });
  } catch (err) {
    console.error("Error en GET /validar-mesa:", err);
    res.status(500).json({ valida: false });
  }
});

// --- CONFIGURACIÓN APP DE CLIENTES ---
router.get("/configuracion-web", async (req, res) => {
  try {
    const rows = await queryAsync("SELECT * FROM configuracion_web WHERE id = 1 LIMIT 1");

    if (!rows.length) {
      return res.json({
        tiendaAbierta: false,
        turno: "NOCHE",
        envioActivo: true,
        retiroActivo: true,
        mensajeCierre: "Estamos cerrados por el momento. Volvé a intentar más tarde.",
        idsPausadosWeb: []
      });
    }
    const row = rows[0];
    res.json({
      tiendaAbierta: Boolean(row.tienda_abierta),
      turno: normalizarTurnoActivo(row.turno, "NOCHE"),
      envioActivo: Boolean(row.envio_activo),
      retiroActivo: Boolean(row.retiro_activo),
      mensajeCierre: row.mensaje_cierre || "",
      idsPausadosWeb: parseIdsPausados(row.ids_pausados_web)
    });
  } catch (err) {
    console.error("Error en GET /configuracion-web:", err);
    res.status(500).json({ error: "Error al leer configuración web" });
  }
});

router.put("/configuracion-web", async (req, res) => {
  try {
    const {
      tiendaAbierta = false,
      turno = "NOCHE",
      envioActivo = true,
      retiroActivo = true,
      mensajeCierre = "Estamos cerrados por el momento. Volvé a intentar más tarde.",
      idsPausadosWeb = []
    } = req.body || {};

    const turnoLimpio = normalizarTurnoActivo(turno, "NOCHE");
    const pausadosLimpios = Array.isArray(idsPausadosWeb) ? idsPausadosWeb : [];

    await queryAsync(
      `INSERT INTO configuracion_web
        (id, tienda_abierta, turno, envio_activo, retiro_activo, mensaje_cierre, ids_pausados_web)
       VALUES (1, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
        tienda_abierta = VALUES(tienda_abierta),
        turno = VALUES(turno),
        envio_activo = VALUES(envio_activo),
        retiro_activo = VALUES(retiro_activo),
        mensaje_cierre = VALUES(mensaje_cierre),
        ids_pausados_web = VALUES(ids_pausados_web)`,
      [
        tiendaAbierta ? 1 : 0,
        turnoLimpio,
        envioActivo ? 1 : 0,
        retiroActivo ? 1 : 0,
        String(mensajeCierre).trim(),
        JSON.stringify(pausadosLimpios)
      ]
    );

    res.json({
      ok: true,
      tiendaAbierta: Boolean(tiendaAbierta),
      turno: turnoLimpio,
      envioActivo: Boolean(envioActivo),
      retiroActivo: Boolean(retiroActivo),
      mensajeCierre: String(mensajeCierre).trim(),
      idsPausadosWeb: pausadosLimpios
    });
  } catch (err) {
    console.error("Error en PUT /configuracion-web:", err);
    res.status(500).json({ error: "Error al guardar configuración web" });
  }
});

router.post("/configuracion-web/rotar-tokens", async (req, res) => {
  try {
    const mesaPuntual = req.body?.mesa ?? null;
    const tokensActualizados = await rotarTokensMesa(mesaPuntual);
    res.json({
      ok: true,
      tokensActualizados,
      actualizadoEn: Date.now()
    });
  } catch (err) {
    console.error("Error en POST /configuracion-web/rotar-tokens:", err);
    res.status(500).json({ error: "Error al rotar tokens de mesa" });
  }
});

// --- REPARTIDORES ---
router.get("/repartidores", async (req, res) => {
  try {
    const rows = await queryAsync("SELECT * FROM repartidores");
    res.json(rows);
  } catch (err) {
    console.error("Error en GET /repartidores:", err);
    res.status(500).send("Error de servidor");
  }
});

router.post("/repartidores", async (req, res) => {
  try {
    const { nombre } = req.body || {};
    if (!nombre) return res.status(400).send("Falta el nombre");
    const result = await queryAsync("INSERT INTO repartidores (nombre) VALUES (?)", [
      String(nombre).trim()
    ]);
    res.status(201).json({ id: result.insertId, nombre: String(nombre).trim() });
  } catch (err) {
    console.error("Error en POST /repartidores:", err);
    res.status(500).send("Error de DB");
  }
});

router.put("/repartidores/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre } = req.body || {};
    if (!nombre) return res.status(400).send("Falta el nombre");
    await queryAsync("UPDATE repartidores SET nombre = ? WHERE id = ?", [
      String(nombre).trim().toUpperCase(),
      id
    ]);
    res.status(200).send("Repartidor actualizado");
  } catch (err) {
    console.error("Error en PUT /repartidores/:id:", err);
    res.status(500).send("Error al actualizar");
  }
});

router.delete("/repartidores/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await queryAsync("DELETE FROM repartidores WHERE id = ?", [id]);
    res.status(200).send("Repartidor eliminado");
  } catch (err) {
    console.error("Error en DELETE /repartidores/:id:", err);
    res.status(500).send("Error al eliminar repartidor");
  }
});

// --- CONFIGURACIÓN GENERAL ---
router.get("/configuracion", async (req, res) => {
  try {
    const rows = await queryAsync("SELECT * FROM configuracion");
    res.json(rows);
  } catch (err) {
    console.error("Error en GET /configuracion:", err);
    res.status(500).send("Error de servidor");
  }
});

router.post("/configuracion", async (req, res) => {
  try {
    const { atributo, valor, tipo } = req.body || {};
    if (!atributo || valor === undefined || !tipo) {
      return res.status(400).send("Faltan datos: atributo, valor y tipo son obligatorios");
    }

    const atr = String(atributo).trim().toUpperCase();
    const tip = String(tipo).trim().toLowerCase();
    const val = String(valor);

    const result = await queryAsync(
      `INSERT INTO configuracion (atributo, valor, tipo)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE valor = VALUES(valor), tipo = VALUES(tipo)`,
      [atr, val, tip]
    );

    const status = result.affectedRows === 1 ? 201 : 200;
    res.status(status).json({
      id: result.insertId || null,
      atributo: atr,
      valor: val,
      tipo: tip
    });
  } catch (err) {
    console.error("Error en POST /configuracion:", err);
    res.status(500).send("Error de base de datos");
  }
});

router.delete("/configuracion/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await queryAsync("DELETE FROM configuracion WHERE id = ?", [id]);
    res.status(200).send("Configuración eliminada");
  } catch (err) {
    console.error("Error en DELETE /configuracion/:id:", err);
    res.status(500).send("Error al eliminar");
  }
});

export default router;