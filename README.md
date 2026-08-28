# Asteroids

Clon del clásico arcade **Asteroids** implementado en canvas HTML5 puro, sin dependencias ni bundler.

## Descripción

Nave espacial en un campo de asteroides con envolvimiento de bordes (el espacio es toroidal). Destruye asteroides para sumar puntos: los grandes se parten en medianos, los medianos en pequeños. Incluye power-ups especiales y tipos de asteroides únicos como la estrella fugaz.

## Tecnologías

- **HTML5 Canvas** — renderizado 2D
- **JavaScript (ES6+)** — lógica del juego en un solo archivo `game.js`
- Sin frameworks, sin bundler, sin dependencias

## Cómo correr

Abre `index.html` directamente en el navegador (doble clic), o usa un servidor local:

```bash
npx serve .
```

Luego visita `http://localhost:3000`.

## Controles

| Tecla     | Acción                |
| --------- | --------------------- |
| `←` `→`   | Rotar nave            |
| `↑`       | Propulsar             |
| `Espacio` | Disparar              |
| `S`       | Cambiar skin de nave  |

## Puntuación

| Asteroide | Puntos |
| --------- | ------ |
| Grande    | 20     |
| Mediano   | 50     |
| Pequeño   | 100    |

## Características

- 3 vidas con invencibilidad temporal al reaparecer (parpadeo)
- Asteroides se parten en fragmentos más pequeños al ser destruidos
- Partículas de explosión al destruir asteroides
- Estrella fugaz: asteroide especial turquesa de aparición ocasional que cruza la pantalla a gran velocidad (200 puntos)
- Power-ups que sueltan los asteroides al destruirse:
  - **Velocity** (cian): duplica el empuje durante unos segundos
  - **Shield** (verde): otorga 3 cargas de escudo que absorben impactos y destruyen el asteroide causante
  - **Triple-Shot** (amarillo): dispara tres balas en fila durante unos segundos
- Skins de nave intercambiables con `S` (5 diseños), con persistencia en `localStorage`
