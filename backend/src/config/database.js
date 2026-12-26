// Pool de conexiones a MySQL.
// Se usa un pool y no conexiones sueltas porque el API atiende
// varias peticiones a la vez.
const mysql = require("mysql2/promise");

const host = process.env.DB_HOST || "localhost";

const pool = mysql.createPool({
  host: host,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_DATABASE || "produccion_academica",
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  // un objeto que venga en la petición se trata como texto, nunca como SQL
  stringifyObjects: true,
  // MySQL 8 pide su llave pública en la primera conexión; solo se acepta en la propia máquina
  allowPublicKeyRetrieval: ["localhost", "127.0.0.1"].includes(host),
});

// Devuelve directamente el arreglo de filas, para no repetir
// la desestructuracion [filas] en cada consulta.
async function consultar(sql, parametros = []) {
  const [filas] = await pool.query(sql, parametros);
  return filas;
}

// Igual que consultar, pero devuelve la primera fila o null.
async function consultarUna(sql, parametros = []) {
  const filas = await consultar(sql, parametros);
  return filas.length > 0 ? filas[0] : null;
}

// Para INSERT, UPDATE y DELETE. Devuelve insertId y affectedRows.
async function ejecutar(sql, parametros = []) {
  const [resultado] = await pool.query(sql, parametros);
  return resultado;
}

// Ejecuta varias consultas como una sola: o se guardan todas o ninguna.
// El trabajo recibe una función igual a "ejecutar", pero dentro de la transacción.
async function enTransaccion(trabajo) {
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const resultado = await trabajo(async function (sql, parametros = []) {
      const [respuesta] = await conexion.query(sql, parametros);
      return respuesta;
    });
    await conexion.commit();
    return resultado;
  } catch (error) {
    await conexion.rollback();
    throw error;
  } finally {
    conexion.release();
  }
}

// Comprueba que la base responda antes de que el servidor escuche.
async function probarConexion() {
  const conexion = await pool.getConnection();
  await conexion.ping();
  conexion.release();
}

module.exports = { pool, consultar, consultarUna, ejecutar, enTransaccion, probarConexion };
