# SpritePoser (MVP v1, web)

Editor web para posar maniquíes y exportarlos como sprites pixel art.

## Puesta en marcha

1. `npm install`
2. Copia `.env.example` a `.env.local` y rellena:
   - `DATABASE_URL`: cadena de conexión de tu proyecto en [Neon](https://neon.tech).
   - `AUTH_SECRET`: secreto largo y aleatorio para firmar las sesiones.
3. `npm run db:init` crea la tabla `users` en Neon.
4. `npm run dev` y abre http://localhost:3000

## Qué incluye

- **Registro / login** (email o usuario + contraseña con bcrypt), sesión con JWT en cookie httpOnly, rutas protegidas con middleware.
- **Canvas**, con las herramientas a la derecha:
  - Articular: arrastra las articulaciones (IK en muñecas y tobillos). Se mueve en el eje que más mira a la cámara; con Shift, en el otro.
  - Rotar en 3D: arrastrar en horizontal gira, en vertical inclina; con Shift rota en el plano. 8 direcciones rápidas (frente, 3/4, perfil, espalda…).
  - Cámara y personaje separados: arrastrar en zona vacía, flechas, Q/E y F mueven la **cámara** (gira toda la escena alrededor del centro del marco); la herramienta Rotar, las direcciones y los deslizadores de Pose giran al **personaje**. La luz está fija en el mundo, así que girar al personaje cambia qué lado suyo se ilumina.
  - Mover y Vista.
  - Zoom con la rueda, `+`/`-`, `0` para ajustar la vista. Pan con botón central, Alt+arrastrar o la herramienta Vista.
  - Deshacer/rehacer (Ctrl+Z / Ctrl+Y), voltear la pose, reiniciar la pose.
- **Maniquíes**: Hombre, Mujer y Niño. Cada uno guarda sus propios ajustes: altura, anchura, tamaño de cada parte del cuerpo y busto (solo Mujer).
- **Estilos pixel art**: sombreado, contorno, silueta y solo línea, con 5 paletas. Resoluciones de 16 a 256 px.
- **Panel izquierdo**: 12 poses básicas y 12 de lucha en grupos desplegables (guardias de karate, kung-fu, boxeo, luchador, sumo, bestia, muay thai; bola de energía, gancho, patada alta, barrido, bloqueo) (con transición suave y pies en el suelo), dirección de la luz con contraluz, y material por parte del cuerpo (mate, plástico, metal, cristal translúcido). Luz y materiales se aplican en el estilo Sombreado.
- **Equipo** (panel izquierdo): gorra; gabardina (abierta), túnica, chaqueta, chaleco o armadura medieval con gran yelmo; pantalón baggy con pliegues; capa o mochila; cartuchera y bolso; y un arma en la mano derecha (katana, pistola, rifle, bate, mandoble). Cada hueco admite una pieza; los accesorios se combinan. Cada objeto tiene su color (o la paleta del maniquí). Cada arma añade su grupo de poses.
- **Tela con física**: capa, gabardina y túnica son mallas de tela (sujetas al torso, el resto cuelga y choca con el cuerpo). Mantén el **botón derecho** y arrastra el maniquí (o pulsa el derecho mientras arrastras una articulación) para simular la inercia; al soltar, la tela se queda así. "Dejar caer la tela" vuelve a la caída en reposo. La vista se desplaza con el botón central, Espacio o Alt.
- **Exportar PNG** a escala 1x–16x, con opción de recortar al contenido.

## Estructura

- `lib/mannequin/model.ts`: esqueleto 3D, presets, cinemática directa y proyección ortográfica.
- `lib/mannequin/render.ts`: rasterizador píxel a píxel con z-buffer (sin antialiasing), contornos y sombreado.
- `components/Editor.tsx`: el editor (canvas e interacción).
- `components/LeftPanel.tsx`: poses, equipo, luz y materiales.
- `lib/mannequin/equipment.ts`: catálogo de ropa y armas, construidos con las mismas primitivas que el cuerpo.
- `lib/mannequin/cloth.ts`: tela (Verlet con restricciones y colisiones con el cuerpo).
- `app/api/auth/*`: API de autenticación.
