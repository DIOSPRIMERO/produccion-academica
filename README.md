# Producción Académica

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

Repositorio web para registrar, consultar y administrar la producción académica de una universidad: tesis, artículos, ponencias y proyectos de investigación. React en el frontend, API REST con Express y MySQL.

![Panel de indicadores](docs/capturas/panel.png)

| Listado con filtros | Ficha de una producción |
|---|---|
| ![Listado](docs/capturas/listado.png) | ![Detalle](docs/capturas/detalle.png) |

## Qué hace

- **Producciones:** registro con varios autores y tecnologías, clasificación por siete catálogos y un PDF adjunto con vista previa.
- **Consulta:** búsqueda por título, resumen, palabras clave, autor o tecnología, con filtros combinables, orden y paginación en el servidor.
- **Roles:** administrador, coordinador, docente y estudiante, cada uno con sus permisos. Un docente o estudiante solo edita lo suyo, y los borradores ajenos no los ve.
- **Inicio de sesión en dos pasos:** contraseña y un código de 6 dígitos que vence a los 10 minutos y permite 3 intentos. Las cuentas nuevas también entran con el código.
- **Importación desde OpenAlex:** busca publicaciones y las agrega en estado "En revisión".
- **Panel:** indicadores por año, carrera, área, línea de investigación y tecnología.

## Tecnologías

| Capa | Se usó |
|---|---|
| Frontend | React 18, React Router, Vite, Bootstrap 5 |
| Backend | Node.js, Express, JWT, bcrypt, Multer |
| Base de datos | MySQL 8 |
| Servicios externos | OpenAlex (publicaciones), Resend (correo) |
| Pruebas | Vitest, Supertest, Testing Library |

El modelo de datos, la matriz de permisos y las decisiones están en [docs/arquitectura.md](docs/arquitectura.md).

## Cómo correrlo

Requisitos: Node.js 22.12 o superior y Docker.

```bash
docker compose up -d          # MySQL en el puerto 3306

cd backend
cp .env.example .env          # cambie JWT_SECRETO
npm install
npm run db:seed               # tablas y datos de demostración
npm run dev                   # http://localhost:4000/api
```

En otra terminal:

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

Las cuatro cuentas de demostración usan la clave `Cenfotec2026!`:

| Rol | Correo |
|---|---|
| Administrador | admin@example.com |
| Coordinador | coordinador@example.com |
| Docente | docente@example.com |
| Estudiante | estudiante@example.com |

El código del segundo paso sale en la terminal del backend. Para recibirlo por correo, complete `RESEND_API_KEY` y `CORREO_PRUEBAS` en `backend/.env`: todos los códigos llegan a esa única dirección, así se puede entrar con los cuatro roles.

## Pruebas

```bash
cd backend && npm test        # 63 pruebas; necesita MySQL con los datos cargados
cd frontend && npm test       # 12 pruebas
```

GitHub Actions corre el linter, las pruebas y la compilación en cada cambio.

## Autor

Steven Méndez Jiménez. Proyecto individual del curso Programación Web Avanzada, Universidad Cenfotec, 2026.
