// Pruebas de los endpoints con Supertest.
// Necesitan MySQL corriendo y los datos cargados con: npm run db:seed
import { afterAll, beforeAll, describe, expect, it } from "vitest";
require("dotenv").config();

const request = require("supertest");
const app = require("../src/app");
const { pool, consultarUna } = require("../src/config/database");
const { firmarToken } = require("../src/middlewares/auth");

// La contraseña que usa la semilla para los cuatro usuarios
const CLAVE = process.env.CLAVE_PRUEBAS || "Cenfotec2026!";

// Tokens de cada rol. Se firman directamente para no tener que pasar
// por el código de verificación en cada prueba.
const tokens = {};

beforeAll(async () => {
  const roles = ["admin", "coordinador", "docente", "estudiante"];

  for (const rol of roles) {
    const usuario = await consultarUna("SELECT id, rol FROM usuarios WHERE rol = ? LIMIT 1", [rol]);
    if (!usuario) {
      throw new Error("Falta el usuario con rol " + rol + ". Ejecute: npm run db:seed");
    }
    tokens[rol] = firmarToken(usuario);
  }
});

// Al terminar se cierra el pool para que el proceso no quede colgado
afterAll(async () => {
  await pool.end();
});

// Atajo para enviar el token
function como(rol) {
  return { Authorization: "Bearer " + tokens[rol] };
}

// Cuerpo válido para crear una producción
function nuevaProduccion(extra) {
  return Object.assign(
    {
      titulo: "Producción de prueba " + Date.now(),
      resumen: "Resumen escrito por las pruebas automatizadas.",
      palabrasClave: "pruebas, vitest",
      anio: 2024,
      estado: "borrador",
      tipoId: 1,
      categoriaId: 1,
      areaId: 1,
      carreraId: 1,
      lineaId: 1,
      tipoInvestigacionId: 1,
      autores: ["Autor De Prueba"],
      tecnologiasIds: [1, 2],
    },
    extra || {}
  );
}

describe("GET /api/salud", () => {
  it("responde sin necesitar token", async () => {
    const r = await request(app).get("/api/salud");
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe("ok");
  });
});

describe("Autenticación", () => {
  it("el login pide el código de verificación en lugar de dar el token", async () => {
    const r = await request(app)
      .post("/api/auth/login")
      .send({ correo: "admin@example.com", contrasena: CLAVE });

    expect(r.status).toBe(200);
    expect(r.body.requiereVerificacion).toBe(true);
    // el token NO se entrega en este paso
    expect(r.body.token).toBeUndefined();
  });

  it("rechaza una contraseña incorrecta", async () => {
    const r = await request(app)
      .post("/api/auth/login")
      .send({ correo: "admin@example.com", contrasena: "equivocada" });

    expect(r.status).toBe(401);
  });

  it("responde igual si el correo no existe (no revela cuentas)", async () => {
    const r = await request(app)
      .post("/api/auth/login")
      .send({ correo: "nadie@example.com", contrasena: "Cualquiera1" });

    expect(r.status).toBe(401);
  });

  it("el código de verificación incorrecto no da acceso", async () => {
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "docente@example.com", contrasena: CLAVE });

    const r = await request(app)
      .post("/api/auth/verificar")
      .send({ correo: "docente@example.com", codigo: "000000" });

    // puede fallar por código incorrecto (401); nunca debe dar token
    expect(r.status).toBe(401);
    expect(r.body.token).toBeUndefined();
  });

  it("el código correcto entrega el token y los permisos", async () => {
    await request(app)
      .post("/api/auth/login")
      .send({ correo: "estudiante@example.com", contrasena: CLAVE });

    // Se lee el código de la base, tal como lo recibiria el usuario por correo
    const usuario = await consultarUna("SELECT id FROM usuarios WHERE correo = ?", [
      "estudiante@example.com",
    ]);
    const registro = await consultarUna(
      "SELECT codigo FROM codigos_verificacion WHERE usuario_id = ? AND usado = 0 ORDER BY id DESC LIMIT 1",
      [usuario.id]
    );

    const r = await request(app)
      .post("/api/auth/verificar")
      .send({ correo: "estudiante@example.com", codigo: registro.codigo });

    expect(r.status).toBe(200);
    expect(typeof r.body.token).toBe("string");
    expect(r.body.usuario.rol).toBe("estudiante");
    expect(r.body.usuario.permisos).toContain("produccion.consultar");
    // la contraseña nunca sale en la respuesta
    expect(JSON.stringify(r.body)).not.toContain("hash");
  });

  it("el registro tampoco entrega el token sin el código", async () => {
    const correo = "nueva" + Date.now() + "@example.com";
    const respuesta = await request(app)
      .post("/api/auth/registro")
      .send({ nombre: "Persona Nueva", correo, contrasena: CLAVE });

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.token).toBeUndefined();

    const cuenta = await consultarUna("SELECT id FROM usuarios WHERE correo = ?", [correo]);
    await pool.query("DELETE FROM codigos_verificacion WHERE usuario_id = ?", [cuenta.id]);
    await pool.query("DELETE FROM usuarios WHERE id = ?", [cuenta.id]);
  });

  it("los intentos de código no pasan de 3 aunque lleguen juntos", async () => {
    const correo = "coordinador@example.com";
    await request(app).post("/api/auth/login").send({ correo, contrasena: CLAVE });

    const intentos = Array.from({ length: 8 }, () =>
      request(app).post("/api/auth/verificar").send({ correo, codigo: "abc" })
    );
    const respuestas = await Promise.all(intentos);
    const revisados = respuestas.filter((r) => r.body.error.startsWith("Código incorrecto"));

    expect(revisados.length).toBeLessThanOrEqual(3);
  });

  it("el perfil devuelve el usuario conectado", async () => {
    const r = await request(app).get("/api/auth/perfil").set(como("docente"));

    expect(r.status).toBe(200);
    expect(r.body.usuario.rol).toBe("docente");
  });

  it("sin token no se puede consultar", async () => {
    const r = await request(app).get("/api/producciones");
    expect(r.status).toBe(401);
  });

  it("un token inválido se rechaza", async () => {
    const r = await request(app)
      .get("/api/producciones")
      .set({ Authorization: "Bearer token.falso.aqui" });

    expect(r.status).toBe(401);
  });
});

describe("Consulta de producciones", () => {
  it("devuelve datos y datos de paginación", async () => {
    const r = await request(app).get("/api/producciones").set(como("admin"));

    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.datos)).toBe(true);
    expect(r.body.paginacion.total).toBeGreaterThan(0);
  });

  it("la página 2 trae registros distintos a la 1", async () => {
    const p1 = await request(app)
      .get("/api/producciones?pagina=1&porPagina=5&ordenarPor=titulo&direccion=asc")
      .set(como("admin"));
    const p2 = await request(app)
      .get("/api/producciones?pagina=2&porPagina=5&ordenarPor=titulo&direccion=asc")
      .set(como("admin"));

    const ids1 = p1.body.datos.map((d) => d.id);
    const ids2 = p2.body.datos.map((d) => d.id);

    expect(ids1).toHaveLength(5);
    expect(ids2).toHaveLength(5);
    expect(ids1.some((id) => ids2.includes(id))).toBe(false);
  });

  it("ordena por año de forma ascendente", async () => {
    const r = await request(app)
      .get("/api/producciones?ordenarPor=anio&direccion=asc&porPagina=30")
      .set(como("admin"));

    const anios = r.body.datos.map((d) => d.anio);
    expect(anios).toEqual([...anios].sort((a, b) => a - b));
  });

  it("busca por texto en el título y el resumen", async () => {
    const r = await request(app)
      .get("/api/producciones?busqueda=microservicios")
      .set(como("admin"));

    expect(r.status).toBe(200);
    expect(r.body.paginacion.total).toBeGreaterThan(0);
  });

  it("busca por autor", async () => {
    const r = await request(app).get("/api/producciones?autor=Solano").set(como("admin"));

    expect(r.status).toBe(200);
    for (const p of r.body.datos) {
      expect(p.autores.some((a) => a.includes("Solano"))).toBe(true);
    }
  });

  it("combina filtro de año y tipo en una sola consulta", async () => {
    const r = await request(app)
      .get("/api/producciones?anio=2023&tipo=1&porPagina=30")
      .set(como("admin"));

    expect(r.status).toBe(200);
    for (const p of r.body.datos) {
      expect(p.anio).toBe(2023);
      expect(p.tipo_id).toBe(1);
    }
  });

  it("filtra por tecnología", async () => {
    const r = await request(app)
      .get("/api/producciones?tecnologia=1&porPagina=30")
      .set(como("admin"));

    expect(r.status).toBe(200);
    for (const p of r.body.datos) {
      expect(p.tecnologias.some((t) => t.id === 1)).toBe(true);
    }
  });

  it("no falla cuando la búsqueda no encuentra nada", async () => {
    const r = await request(app)
      .get("/api/producciones?busqueda=zzzznoexistezzzz")
      .set(como("admin"));

    expect(r.status).toBe(200);
    expect(r.body.datos).toEqual([]);
    expect(r.body.paginacion.total).toBe(0);
  });

  it("devuelve 404 si el id no existe", async () => {
    const r = await request(app).get("/api/producciones/999999").set(como("admin"));
    expect(r.status).toBe(404);
  });
});

describe("Registro y edición de producciones", () => {
  it("crea, consulta, edita y borra un registro", async () => {
    const creada = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion());

    expect(creada.status).toBe(201);
    expect(creada.body.autores).toEqual(["Autor De Prueba"]);
    expect(creada.body.tecnologias).toHaveLength(2);

    const id = creada.body.id;

    const detalle = await request(app).get("/api/producciones/" + id).set(como("admin"));
    expect(detalle.status).toBe(200);

    const editada = await request(app)
      .put("/api/producciones/" + id)
      .set(como("admin"))
      .send(nuevaProduccion({ titulo: "Título corregido en la prueba", estado: "publicado" }));

    expect(editada.status).toBe(200);
    expect(editada.body.titulo).toBe("Título corregido en la prueba");
    expect(editada.body.estado).toBe("publicado");

    const borrada = await request(app).delete("/api/producciones/" + id).set(como("admin"));
    expect(borrada.status).toBe(204);

    const despues = await request(app).get("/api/producciones/" + id).set(como("admin"));
    expect(despues.status).toBe(404);
  });

  it("rechaza un título demasiado corto", async () => {
    const r = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion({ titulo: "abc" }));

    expect(r.status).toBe(400);
  });

  it("rechaza un registro sin autores", async () => {
    const r = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion({ autores: [] }));

    expect(r.status).toBe(400);
  });

  it("rechaza un año fuera de rango", async () => {
    const r = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion({ anio: 1800 }));

    expect(r.status).toBe(400);
  });
});

describe("Permisos por rol (RBAC)", () => {
  it("el estudiante puede consultar", async () => {
    const r = await request(app).get("/api/producciones").set(como("estudiante"));
    expect(r.status).toBe(200);
  });

  it("el estudiante NO entra al dashboard", async () => {
    const r = await request(app).get("/api/dashboard").set(como("estudiante"));
    expect(r.status).toBe(403);
  });

  it("el estudiante NO puede eliminar", async () => {
    const creada = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion());

    const r = await request(app)
      .delete("/api/producciones/" + creada.body.id)
      .set(como("estudiante"));

    expect(r.status).toBe(403);

    await request(app).delete("/api/producciones/" + creada.body.id).set(como("admin"));
  });

  it("el docente NO puede editar la producción de otro", async () => {
    const ajena = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion());

    const r = await request(app)
      .put("/api/producciones/" + ajena.body.id)
      .set(como("docente"))
      .send(nuevaProduccion({ titulo: "Intento de edición no permitida" }));

    expect(r.status).toBe(403);

    await request(app).delete("/api/producciones/" + ajena.body.id).set(como("admin"));
  });

  it("el docente SI puede editar la suya", async () => {
    const propia = await request(app)
      .post("/api/producciones")
      .set(como("docente"))
      .send(nuevaProduccion());

    expect(propia.status).toBe(201);

    const r = await request(app)
      .put("/api/producciones/" + propia.body.id)
      .set(como("docente"))
      .send(nuevaProduccion({ titulo: "Edición valida de producción propia" }));

    expect(r.status).toBe(200);

    await request(app).delete("/api/producciones/" + propia.body.id).set(como("admin"));
  });

  it("el docente NO administra catálogos, el coordinador SI", async () => {
    const negado = await request(app)
      .post("/api/catalogos/categorias")
      .set(como("docente"))
      .send({ nombre: "Categoría no permitida" });
    expect(negado.status).toBe(403);

    const nombre = "Categoría de prueba " + Date.now();
    const permitido = await request(app)
      .post("/api/catalogos/categorias")
      .set(como("coordinador"))
      .send({ nombre: nombre });
    expect(permitido.status).toBe(201);

    await request(app)
      .delete("/api/catalogos/categorias/" + permitido.body.id)
      .set(como("coordinador"));
  });

  it("solo el admin gestiona usuarios", async () => {
    const permitido = await request(app).get("/api/usuarios").set(como("admin"));
    expect(permitido.status).toBe(200);

    const negado = await request(app).get("/api/usuarios").set(como("coordinador"));
    expect(negado.status).toBe(403);
  });
});

describe("Mantenimientos de catálogos", () => {
  it("devuelve los siete catálogos de una sola vez", async () => {
    const r = await request(app).get("/api/catalogos").set(como("admin"));

    expect(r.status).toBe(200);
    expect(Object.keys(r.body)).toHaveLength(7);
    expect(r.body.tecnologias.length).toBeGreaterThan(0);
  });

  it("crea, edita y borra un registro", async () => {
    const nombre = "Tecnología de prueba " + Date.now();

    const creada = await request(app)
      .post("/api/catalogos/tecnologias")
      .set(como("admin"))
      .send({ nombre: nombre });
    expect(creada.status).toBe(201);

    const editada = await request(app)
      .put("/api/catalogos/tecnologias/" + creada.body.id)
      .set(como("admin"))
      .send({ nombre: nombre + " editada" });
    expect(editada.status).toBe(200);

    const borrada = await request(app)
      .delete("/api/catalogos/tecnologias/" + creada.body.id)
      .set(como("admin"));
    expect(borrada.status).toBe(204);
  });

  it("no permite borrar un catálogo que está en uso", async () => {
    // el tipo 1 lo usan las producciones cargadas por la semilla
    const r = await request(app).delete("/api/catalogos/tipos-produccion/1").set(como("admin"));
    expect(r.status).toBe(409);
  });

  it("rechaza un nombre muy corto", async () => {
    const r = await request(app)
      .post("/api/catalogos/areas")
      .set(como("admin"))
      .send({ nombre: "a" });

    expect(r.status).toBe(400);
  });

  it("devuelve 404 para un catálogo inexistente", async () => {
    const r = await request(app).get("/api/catalogos/inventado").set(como("admin"));
    expect(r.status).toBe(404);
  });
});

describe("Gestión documental", () => {
  // PDF mínimo válido, suficiente para que Multer lo acepte
  const PDF = Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
    "utf8"
  );

  it("sube, consulta, descarga y borra el PDF", async () => {
    const creada = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion());
    const id = creada.body.id;

    const subida = await request(app)
      .post("/api/documentos/" + id)
      .set(como("admin"))
      .attach("documento", PDF, { filename: "tesis.pdf", contentType: "application/pdf" });

    expect(subida.status).toBe(201);
    expect(subida.body.nombre_original).toBe("tesis.pdf");

    // el detalle debe reportar el documento
    const detalle = await request(app).get("/api/producciones/" + id).set(como("admin"));
    expect(detalle.body.documento_id).not.toBe(null);

    const descarga = await request(app).get("/api/documentos/" + id).set(como("admin"));
    expect(descarga.status).toBe(200);
    expect(descarga.headers["content-disposition"]).toContain("attachment");

    const vista = await request(app).get("/api/documentos/" + id + "/ver").set(como("admin"));
    expect(vista.status).toBe(200);
    expect(vista.headers["content-disposition"]).toContain("inline");

    const borrado = await request(app).delete("/api/documentos/" + id).set(como("admin"));
    expect(borrado.status).toBe(204);

    await request(app).delete("/api/producciones/" + id).set(como("admin"));
  });

  it("rechaza un archivo que no es PDF", async () => {
    const creada = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion());

    const r = await request(app)
      .post("/api/documentos/" + creada.body.id)
      .set(como("admin"))
      .attach("documento", Buffer.from("no soy pdf"), {
        filename: "notas.txt",
        contentType: "text/plain",
      });

    expect(r.status).toBe(400);
    expect(r.body.error).toContain("PDF");

    await request(app).delete("/api/producciones/" + creada.body.id).set(como("admin"));
  });

  it("devuelve 404 si la producción no tiene documento", async () => {
    const creada = await request(app)
      .post("/api/producciones")
      .set(como("admin"))
      .send(nuevaProduccion());

    const r = await request(app).get("/api/documentos/" + creada.body.id).set(como("admin"));
    expect(r.status).toBe(404);

    await request(app).delete("/api/producciones/" + creada.body.id).set(como("admin"));
  });
});

describe("Borradores", () => {
  it("solo los ve su dueño o quien puede editar cualquiera", async () => {
    const creada = await request(app)
      .post("/api/producciones")
      .set(como("docente"))
      .send(nuevaProduccion({ estado: "borrador" }));
    const ruta = "/api/producciones/" + creada.body.id;

    expect((await request(app).get(ruta).set(como("estudiante"))).status).toBe(404);
    expect((await request(app).get(ruta).set(como("docente"))).status).toBe(200);
    expect((await request(app).get(ruta).set(como("coordinador"))).status).toBe(200);

    const lista = await request(app).get("/api/producciones?estado=borrador&porPagina=50").set(como("estudiante"));
    expect(lista.body.datos.some((p) => p.id === creada.body.id)).toBe(false);

    await request(app).delete(ruta).set(como("admin"));
  });
});

describe("Datos inválidos", () => {
  it("si falla una parte no se guarda nada", async () => {
    const titulo = "Producción incompleta " + Date.now();
    const respuesta = await request(app)
      .post("/api/producciones")
      .set(como("docente"))
      .send(nuevaProduccion({ titulo, tecnologiasIds: [999999] }));

    expect(respuesta.status).toBe(400);
    expect(await consultarUna("SELECT id FROM producciones WHERE titulo = ?", [titulo])).toBeNull();
  });

  it("rechaza un archivo que solo dice ser PDF", async () => {
    const creada = await request(app).post("/api/producciones").set(como("docente")).send(nuevaProduccion());
    const respuesta = await request(app)
      .post("/api/documentos/" + creada.body.id)
      .set(como("docente"))
      .attach("documento", Buffer.from("no es un pdf"), { filename: "falso.pdf", contentType: "application/pdf" });

    expect(respuesta.status).toBe(400);
    await request(app).delete("/api/producciones/" + creada.body.id).set(como("admin"));
  });

  it("un administrador no puede quitarse su propio rol", async () => {
    const admin = await consultarUna("SELECT id, nombre, correo FROM usuarios WHERE rol = 'admin' LIMIT 1");
    const respuesta = await request(app)
      .put("/api/usuarios/" + admin.id)
      .set(como("admin"))
      .send({ nombre: admin.nombre, correo: admin.correo, rol: "estudiante" });

    expect(respuesta.status).toBe(400);
  });
});

describe("Dashboard", () => {
  it("devuelve indicadores calculados de la base de datos", async () => {
    const r = await request(app).get("/api/dashboard").set(como("admin"));

    expect(r.status).toBe(200);
    expect(r.body.totales.producciones).toBeGreaterThan(0);
    expect(r.body.porAnio.length).toBeGreaterThan(0);
    expect(r.body.porCarrera.length).toBeGreaterThan(0);
    expect(r.body.porArea.length).toBeGreaterThan(0);
    expect(r.body.porLinea.length).toBeGreaterThan(0);
    expect(r.body.tecnologias.length).toBeGreaterThan(0);
  });
});
