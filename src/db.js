import mysql2 from "mysql2";
import {
  DB_HOST,
  DB_USER,
  DB_DATABASE,
  DB_PASSWORD,
  DB_PORT
} from "./config.js";

export const conection = mysql2.createConnection({
  host: DB_HOST,
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_DATABASE,
  port: DB_PORT
});

export const queryAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    conection.query(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });

export const conectarBaseDeDatos = (onReady) => {
  conection.connect(async (err) => {
    if (err) {
      console.error("Error de conexión a MySQL:", err);
      process.exit(1);
    }
    console.log("La conexión a la base de datos es exitosa");
    if (typeof onReady === "function") {
      await onReady();
    }
  });
};