import { Router } from "express";
import { queryAsync } from "../db.js";
import {
  guardarImagenMenuEnDisco,
  eliminarArchivoMenuSiExiste
} from "../helpers/imagenes.js";

const router = Router();

const CATEGORIAS_PERMITIDAS = new Set([
  "menus",
  "milanesas",
  "hamburguesas",
  "lomitos",
  "pizzas",
  "empanadas",
  "papas",
  "platos",
  "bebidas"
]);

const TURNOS_PERMITIDOS = new Set(["AMBOS", "MEDIODIA", "NOCHE"]);

const turnoDefaultPorCategoria = (categoria) =>
  String(categoria || "").trim().toLowerCase() === "menus" ? "MEDIODIA" : "AMBOS";

const normalizarTurno = (turno, fallback = "AMBOS") => {
  const limpio = String(turno ?? "").trim().toUpperCase();
  return TURNOS_PERMITIDOS.has(limpio) ? limpio : fallback;
};

router.get("/:product", async (req, res) => {
  const { product } = req.params;
  if (!CATEGORIAS_PERMITIDAS.has(product)) {
    return res.status(404).json({ message: "no se obtuvo respuesta..." });
  }
  try {
    const rows = await queryAsync(`SELECT * FROM ${product}`);
    res.json(rows);
  } catch (err) {
    console.error(`Error en GET /${product}:`, err);
    res.status(500).send("Error de servidor");
  }
});

router.post("/:product", async (req, res) => {
  const { product } = req.params;
  if (!CATEGORIAS_PERMITIDAS.has(product)) {
    return res.status(404).json({ message: "Categoría no válida" });
  }
  const { nombre, precio, descripcion, turno, imagenBase64, imagen } = req.body || {};
  const nombreLimpio = String(nombre || "").trim();
  if (!nombreLimpio || precio === undefined) {
    return res.status(400).send("Faltan datos");
  }
  const descripcionLimpia =
    descripcion !== undefined && String(descripcion).trim() !== ""
      ? String(descripcion).trim()
      : null;
  const turnoLimpio = normalizarTurno(turno, turnoDefaultPorCategoria(product));

  try {
    const result = await queryAsync(
      `INSERT INTO ${product} (nombre, precio, descripcion, turno, imagen) VALUES (?, ?, ?, ?, NULL)`,
      [nombreLimpio, precio, descripcionLimpia, turnoLimpio]
    );
    const nuevoId = result.insertId;

    const entradaImagen = imagenBase64 ?? imagen ?? null;
    let rutaImagenFinal = null;

    if (entradaImagen) {
      const guardada = guardarImagenMenuEnDisco(entradaImagen, product, nuevoId);
      if (guardada.error) {
        await queryAsync(`DELETE FROM ${product} WHERE id = ?`, [nuevoId]);
        return res.status(400).json({ error: guardada.error });
      }
      rutaImagenFinal = guardada.ruta;
      if (rutaImagenFinal) {
        await queryAsync(
          `UPDATE ${product} SET imagen = ? WHERE id = ?`,
          [rutaImagenFinal, nuevoId]
        );
      }
    }

    res.status(201).json({
      id: nuevoId,
      nombre: nombreLimpio,
      precio,
      descripcion: descripcionLimpia,
      turno: turnoLimpio,
      imagen: rutaImagenFinal
    });
  } catch (err) {
    console.error(`Error en POST /${product}:`, err);
    res.status(500).send("Error al insertar");
  }
});

router.put("/:product/:id", async (req, res) => {
  const { product, id } = req.params;
  if (!CATEGORIAS_PERMITIDAS.has(product)) {
    return res.status(404).json({ message: "Categoría no válida" });
  }

  try {
    const rows = await queryAsync(
      `SELECT id, nombre, precio, descripcion, turno, imagen FROM ${product} WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "Producto no encontrado" });
    }
    const actual = rows[0];
    const body = req.body || {};

    const nuevoNombre =
      body.nombre !== undefined ? String(body.nombre).trim() : actual.nombre;
    const nuevoPrecio =
      body.precio !== undefined ? body.precio : actual.precio;
    const nuevaDescripcion =
      body.descripcion !== undefined
        ? (String(body.descripcion).trim() || null)
        : actual.descripcion;
    const turnoFallback = turnoDefaultPorCategoria(product);
    const nuevoTurno =
      body.turno !== undefined
        ? normalizarTurno(body.turno, normalizarTurno(actual.turno, turnoFallback))
        : normalizarTurno(actual.turno, turnoFallback);

    let nuevaImagen = actual.imagen;
    const entradaImagen = body.imagenBase64 ?? body.imagen;

    if (body.quitarImagen === true || body.imagen === null || entradaImagen === "") {
      eliminarArchivoMenuSiExiste(actual.imagen);
      nuevaImagen = null;
    } else if (typeof entradaImagen === "string" && entradaImagen.trim() !== "") {
      if (entradaImagen.trim() !== actual.imagen) {
        const guardada = guardarImagenMenuEnDisco(entradaImagen, product, id);
        if (guardada.error) {
          return res.status(400).json({ error: guardada.error });
        }
        if (guardada.ruta && guardada.ruta !== actual.imagen) {
          eliminarArchivoMenuSiExiste(actual.imagen);
          nuevaImagen = guardada.ruta;
        }
      }
    }

    await queryAsync(
      `UPDATE ${product} SET nombre = ?, precio = ?, descripcion = ?, turno = ?, imagen = ? WHERE id = ?`,
      [nuevoNombre, nuevoPrecio, nuevaDescripcion, nuevoTurno, nuevaImagen, id]
    );

    res.json({
      ...body,
      id: Number(id) || id,
      nombre: nuevoNombre,
      precio: nuevoPrecio,
      descripcion: nuevaDescripcion,
      turno: nuevoTurno,
      imagen: nuevaImagen
    });
  } catch (err) {
    console.error(`Error en PUT /${product}/${id}:`, err);
    res.status(500).send("Error al actualizar producto");
  }
});

router.delete("/:product/:id", async (req, res) => {
  const { product, id } = req.params;
  if (!CATEGORIAS_PERMITIDAS.has(product)) {
    return res.status(404).json({ message: "Categoría no válida" });
  }
  try {
    const rows = await queryAsync(
      `SELECT imagen FROM ${product} WHERE id = ? LIMIT 1`,
      [id]
    );
    await queryAsync(`DELETE FROM ${product} WHERE id = ?`, [id]);
    if (rows.length && rows[0].imagen) {
      eliminarArchivoMenuSiExiste(rows[0].imagen);
    }
    res.status(200).send("Eliminado correctamente");
  } catch (err) {
    console.error(`Error en DELETE /${product}/${id}:`, err);
    res.status(500).send("Error al eliminar");
  }
});

export default router;