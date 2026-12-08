# NEON SWARM SURVIVOR

Juego arcade vertical de supervivencia roguelite en HTML5 Canvas con joystick flotante, disparo automático, oleadas escalonadas, evoluciones, hangar 3D por software, colonia orbital y audio procedural Web Audio API, preparado para **YouTube Playables**.

## Comandos principales

```bash
# Instalar dependencias de desarrollo (esbuild, vite, typescript, @types/node)
npm install

# Servidor local de desarrollo (http://127.0.0.1:8000)
npm run dev

# Ejecutar tests unitarios y de cumplimiento de YouTube Playables
npm test

# Comprobación de tipos TypeScript
npm run lint

# Generar build minificado en dist/ (index.html, styles.css, logic.js, engine.js)
npm run build

# Generar build minificado + paquete listo para subir en release/neon-swarm-survivor-playables.zip
npm run package
```

## Validación con YouTube Playables SDK Test Suite

1. Ejecuta `npm run build` y sirve `dist/` (por ejemplo `npm run preview`, o `npm run dev` en `http://127.0.0.1:8000`). Si necesitas HTTPS para dispositivos remotos, expón ese puerto con un túnel HTTPS.
2. Abre el **YouTube Playables SDK Test Suite** e introduce la URL directa de tu servidor local en **Game URL**.
3. Verifica los 5 requisitos **MUST** y los 2 **SHOULD**, además de probar *Show Preroll Ad*, *Reply to all messages with Error* y *Reply to all messages with rejected*.
4. Para subir al **Playables Developer Portal**, usa el archivo `release/neon-swarm-survivor-playables.zip` generado por `npm run package` (contiene `index.html`, `styles.css`, `logic.js` y `engine.js` directamente en la raíz).
