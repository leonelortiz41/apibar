import express from "express";
import cors from "cors";
import { PORT } from "./config.js";
import { conectarBaseDeDatos } from "./db.js";
import { UPLOADS_ROOT } from "./helpers/imagenes.js";
import { cargarMapaTokensMesa } from "./helpers/mesas.js";
import { verificarCorteAutomaticoWeb } from "./helpers/validaciones.js";
import pedidosRoutes from "./routes/pedidos.routes.js";
import configuracionRoutes from "./routes/configuracion.routes.js";
import productosRoutes from "./routes/productos.routes.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use("/uploads", express.static(UPLOADS_ROOT, { maxAge: "7d" }));

app.get("/", (req, res) => {
  res.send("welcome");
});

app.use(pedidosRoutes);
app.use(configuracionRoutes);
app.use(productosRoutes);

app.use((req, res) => {
  res.status(404).json({
    message: "no se obtuvo respuesta..."
  });
});

setInterval(async () => {
  try {
    await verificarCorteAutomaticoWeb();
  } catch (err) {
    console.error("[Auto-Cierre] Error al verificar horario de corte:", err);
  }
}, 60 * 1000);

conectarBaseDeDatos(async () => {
  try {
    await cargarMapaTokensMesa();
  } catch (loadErr) {
    console.error("Error al cargar mesas_tokens:", loadErr);
  }
});

app.listen(PORT, () => {
  console.log(`funcionando en el puerto ${PORT}`);
});