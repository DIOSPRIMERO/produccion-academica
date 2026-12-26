// Freno a los intentos repetidos de adivinar una contraseña o un código.
const { rateLimit } = require("express-rate-limit");

// Solo cuenta las respuestas fallidas, por dirección de origen.
function limitarFallos(maximo) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maximo,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Demasiados intentos. Espere 15 minutos" },
  });
}

module.exports = { limitarFallos };
