import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const UPLOADS_ROOT = path.resolve(__dirname, "..", "uploads");
export const MENU_UPLOADS_DIR = path.join(UPLOADS_ROOT, "menu");
fs.mkdirSync(MENU_UPLOADS_DIR, { recursive: true });

const MIME_A_EXTENSION = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};

export const guardarImagenMenuEnDisco = (inputImagen, categoria, idProducto) => {
  if (!inputImagen || typeof inputImagen !== "string") {
    return { error: null, ruta: null };
  }

  const trimmed = inputImagen.trim();
  if (trimmed.startsWith("/uploads/menu/")) {
    return { error: null, ruta: trimmed };
  }

  let mimeType = "image/webp";
  let base64Limpio = trimmed;

  const dataUrlMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    base64Limpio = dataUrlMatch[2];
  } else if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return { error: null, ruta: trimmed };
  }

  const extension = MIME_A_EXTENSION[mimeType];
  if (!extension) {
    return {
      error: "Formato de imagen no permitido. Usá JPG, PNG o WEBP.",
      ruta: null
    };
  }

  const buffer = Buffer.from(base64Limpio, "base64");
  const maxBytes = 2.5 * 1024 * 1024;
  if (!buffer.length || buffer.length > maxBytes) {
    return {
      error: "La imagen supera el tamaño máximo permitido (2.5 MB).",
      ruta: null
    };
  }

  const nombreArchivo = `${categoria}-${idProducto}-${Date.now()}-${crypto
    .randomBytes(3)
    .toString("hex")}${extension}`;
  const rutaAbsoluta = path.join(MENU_UPLOADS_DIR, nombreArchivo);
  fs.writeFileSync(rutaAbsoluta, buffer);

  return {
    error: null,
    ruta: `/uploads/menu/${nombreArchivo}`
  };
};

export const eliminarArchivoMenuSiExiste = (rutaRelativa) => {
  if (!rutaRelativa || typeof rutaRelativa !== "string") return;
  if (!rutaRelativa.startsWith("/uploads/menu/")) return;

  const nombreSeguro = path.basename(rutaRelativa);
  const rutaAbsoluta = path.join(MENU_UPLOADS_DIR, nombreSeguro);
  if (rutaAbsoluta.startsWith(MENU_UPLOADS_DIR) && fs.existsSync(rutaAbsoluta)) {
    try {
      fs.unlinkSync(rutaAbsoluta);
    } catch (err) {
      console.error("No se pudo eliminar imagen anterior:", err);
    }
  }
};