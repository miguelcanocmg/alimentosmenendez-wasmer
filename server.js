import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import catalogHandler from "./netlify/functions/catalog.mjs";
import loginHandler from "./netlify/functions/login.mjs";
import usersHandler from "./netlify/functions/users.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const app = express();
app.disable("x-powered-by");

// Parse raw body so we can pass it straight into standard Web Request objects
app.use(
  "/.netlify/functions",
  express.raw({ type: () => true, limit: "5mb" })
);

function mountNetlifyFunction(routePath, handler) {
  app.all(routePath, async (req, res) => {
    try {
      const protocol = req.protocol || "http";
      const host = req.get("host") || `localhost:${PORT}`;
      const url = `${protocol}://${host}${req.originalUrl}`;

      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) {
          for (const item of value) headers.append(key, item);
        } else {
          headers.set(key, String(value));
        }
      }

      const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
      const body =
        hasBody && Buffer.isBuffer(req.body) && req.body.length > 0
          ? req.body
          : undefined;

      const webReq = new Request(url, {
        method: req.method,
        headers,
        body,
      });

      const webRes = await handler(webReq);
      res.status(webRes.status);
      webRes.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.send(buf);
    } catch (err) {
      console.error(`[function ${routePath}]`, err);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  });
}

mountNetlifyFunction("/.netlify/functions/catalog", catalogHandler);
mountNetlifyFunction("/.netlify/functions/login", loginHandler);
mountNetlifyFunction("/.netlify/functions/users", usersHandler);

// Mirror cache headers from public/_headers
const noStorePaths = new Set(["/", "/index.html", "/sw.js"]);
const noCachePaths = new Set(["/config.js", "/manifest.json"]);

app.use((req, res, next) => {
  if (noStorePaths.has(req.path)) {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  } else if (noCachePaths.has(req.path)) {
    res.setHeader("Cache-Control", "no-cache, must-revalidate");
  }
  next();
});

app.get("/alimentosmenendez-netlify.zip", (req, res) => {
  const zipPath = path.join(__dirname, "netlify-deploy", "alimentosmenendez-netlify.zip");
  res.setHeader("Cache-Control", "no-store");
  res.download(zipPath, "alimentosmenendez-netlify.zip");
});

app.get("/alimentosmenendez-wasmer.zip", (req, res) => {
  const zipPath = path.join(__dirname, "wasmer-deploy", "alimentosmenendez-wasmer.zip");
  res.setHeader("Cache-Control", "no-store");
  res.download(zipPath, "alimentosmenendez-wasmer.zip");
});

app.use(express.static(publicDir, { index: "index.html" }));

app.get("*", (req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`Alimentos Menéndez running on http://${HOST}:${PORT}`);
});
