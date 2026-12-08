import { Router } from "express";
import { queryAsync } from "../db.js";
import {
  obtenerMapaTokensMesa,
  esTokenMesaValido
} from "../helpers/mesas.js";
import {
  limpiarTelefono,
  esTelefonoValido,
  registrarIntento,
  pedidosPorIP,
  pedidosPorTelefono
} from "../helpers/validaciones.js";

const router = Router();

// --- PEDIDOS ---
router.get("/pedidos", async (req, res) => {
  try {
    const rows = await queryAsync("SELECT * FROM pedidos");
    res.json(rows);
  } catch (err) {
    console.error("Error en GET /pedidos:", err);
    res.status(500).send("Error de servidor");
  }
});

router.post("/pedidos", async (req, res) => {
  try {
    const body = req.body || {};

    // 1. Honeypot anti-bots
    if (body.honeypot && String(body.honeypot).trim() !== "") {
      return res.status(200).json({ ok: true, ignorado: true });
    }

    const esPedidoMesa =
      String(body.tipoEntrega || "").toUpperCase() === "MESA" ||
      String(body.origen || "").toUpperCase() === "MESA_QR" ||
      body.mesa != null;

    const ip =
      req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
      req.ip ||
      "sin-ip";

    if (esPedidoMesa) {
      const numeroMesa = Number.parseInt(String(body.mesa ?? ""), 10);
      const tokenRecibido = body.token;

      if (!Number.isInteger(numeroMesa) || numeroMesa <= 0 || numeroMesa > 200) {
        return res.status(400).json({ error: "Número de mesa inválido." });
      }

      const mapaTokens = await obtenerMapaTokensMesa();
      const registroMesa = mapaTokens.get(numeroMesa);
      if (
        !registroMesa ||
        !registroMesa.activa ||
        !esTokenMesaValido(tokenRecibido, registroMesa.token)
      ) {
        return res.status(403).json({
          error: "El código de mesa venció o no es válido. Escaneá el QR de la mesa nuevamente."
        });
      }

      if (registrarIntento(pedidosPorIP, `mesa:${ip}`) > 10) {
        return res.status(429).json({
          error: "Se alcanzó el límite de pedidos desde esta mesa. Consultá en caja."
        });
      }
    } else {
      // 2. Si viene desde la tienda web (envío o retiro), validar teléfono y rate limit
      const esPedidoWeb = body.origen === "WEB" || body.telefono !== undefined;
      if (esPedidoWeb) {
        if (!esTelefonoValido(body.telefono)) {
          return res.status(400).json({
            error: "Ingresá un número de teléfono válido con código de área."
          });
        }

        const telLimpio = limpiarTelefono(body.telefono);

        if (
          registrarIntento(pedidosPorIP, ip) > 3 ||
          registrarIntento(pedidosPorTelefono, telLimpio) > 3
        ) {
          return res.status(429).json({
            error: "Se alcanzó el límite de pedidos recientes. Esperá unos minutos o llamá al local."
          });
        }
      }
    }

    const items = Array.isArray(body.pedido) ? body.pedido : [];
    const detalle = items.map((item) => JSON.stringify(item)).join(",");

    await queryAsync(
      `INSERT INTO pedidos
        (cantidad, cliente, detalle, importe, detalleTicket, statu, pagado, pj)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        body.cantidad ?? 0,
        body.cliente ?? "",
        detalle,
        body.importe ?? 0,
        body.detalleTicket ?? "",
        body.statu ?? "0",
        body.pagado ?? "0",
        body.pj ?? ""
      ]
    );

    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Error en POST /pedidos:", err);
    res.status(500).json({ error: "Error al guardar el pedido" });
  }
});

router.put("/pedidos/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const items = Array.isArray(body.pedido) ? body.pedido : [];
    const detalle = items.map((item) => JSON.stringify(item)).join(",");

    await queryAsync(
      `UPDATE pedidos
       SET cliente = ?, detalle = ?, importe = ?, detalleTicket = ?, cantidad = ?
       WHERE id = ?`,
      [
        body.cliente ?? "",
        detalle,
        body.importe ?? 0,
        body.detalleTicket ?? "",
        body.cantidad ?? 0,
        id
      ]
    );

    res.json({ ok: true });
  } catch (err) {
    console.error("Error en PUT /pedidos/:id:", err);
    res.status(500).send("Error al actualizar el pedido");
  }
});

router.delete("/pedidos/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await queryAsync("DELETE FROM pedidos WHERE id = ?", [id]);
    res.json({ mensaje: "Pedido eliminado", id });
  } catch (err) {
    console.error("Error al borrar de la DB:", err);
    res.status(500).json({ error: "Error al borrar el pedido" });
  }
});

router.delete("/pedidos", async (req, res) => {
  try {
    await queryAsync("TRUNCATE TABLE pedidos");
    res.send("se borraron los registros");
  } catch (err) {
    console.error("Error al truncar pedidos:", err);
    res.status(500).send("Error al borrar pedidos");
  }
});

router.put("/pj/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await queryAsync("UPDATE pedidos SET pj = ? WHERE id = ?", [req.body?.pj ?? "", id]);
    res.json(req.body);
  } catch (err) {
    console.error("Error en PUT /pj/:id:", err);
    res.status(500).send("Error al actualizar pj");
  }
});

router.put("/statu/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await queryAsync("UPDATE pedidos SET statu = ? WHERE id = ?", [req.body?.statu ?? "", id]);
    res.json(req.body);
  } catch (err) {
    console.error("Error en PUT /statu/:id:", err);
    res.status(500).send("Error al actualizar statu");
  }
});

router.put("/pagado/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await queryAsync("UPDATE pedidos SET pagado = ? WHERE id = ?", [req.body?.pagado ?? "", id]);
    res.json(req.body);
  } catch (err) {
    console.error("Error en PUT /pagado/:id:", err);
    res.status(500).send("Error al actualizar pagado");
  }
});

// --- FECHA ---
router.get("/date", async (req, res) => {
  try {
    const rows = await queryAsync("SELECT * FROM date");
    res.json(rows || "sin fecha");
  } catch (err) {
    console.error("Error en GET /date:", err);
    res.status(500).send("Error al obtener fecha");
  }
});

router.post("/date", async (req, res) => {
  try {
    const { fecha } = req.body || {};
    await queryAsync("INSERT INTO date (fecha) VALUES (?)", [fecha]);
    res.json(req.body);
  } catch (err) {
    console.error("Error en POST /date:", err);
    res.status(500).send("Error al guardar fecha");
  }
});

router.delete("/date", async (req, res) => {
  try {
    await queryAsync("DELETE FROM date");
    res.send("se borro la fecha");
  } catch (err) {
    console.error("Error en DELETE /date:", err);
    res.status(500).send("Error al borrar fecha");
  }
});

export default router;