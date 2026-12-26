// Freno a los intentos repetidos. Va aparte para no gastar el límite de las otras pruebas.
import { describe, expect, it } from "vitest";

const express = require("express");
const request = require("supertest");
const { limitarFallos } = require("../src/middlewares/limite");

function servidor() {
  const app = express();
  app.use(limitarFallos(3));
  app.get("/:estado", (req, res) => res.status(Number(req.params.estado)).end());
  return app;
}

describe("limitarFallos", () => {
  it("bloquea después del máximo de respuestas fallidas", async () => {
    const app = servidor();
    for (let i = 0; i < 3; i++) expect((await request(app).get("/401")).status).toBe(401);
    expect((await request(app).get("/401")).status).toBe(429);
  });

  it("no cuenta las respuestas correctas", async () => {
    const app = servidor();
    for (let i = 0; i < 6; i++) expect((await request(app).get("/200")).status).toBe(200);
  });
});
