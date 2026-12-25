# Anotador de dardos

Para anotar partidas sobre una réplica en 3D de la diana Canaveral «Club 500». Dos bares para elegir: uno nocturno, y el de fútbol del anotador de truco.

```bash
npm install
```
```bash
npm run dev
```

Abre en <http://localhost:5360>. La diana en 3D usa WebGPU (Chrome, Edge o Safari 26 para arriba). Donde no hay, aparece una versión plana que anota igual; `?plana` la fuerza.

## Qué hace

- **Juegos:** 301, 501 y 701 (con entrada y salida a elegir, y por piernas), cricket, vuelta al reloj y puntaje.
- **Anotar:** clic o toque en el sector. Rueda, trackpad o pellizco para acercar. Con teclado: `T20`, `D16` o `5` y Enter, `B` centro, `F` fuera, `Z` deshacer, `←` `→` cambiar de jugador, `C` cámara, `+` `−` `0` para el acercamiento.
- **Fuera de orden:** si alguien tira antes, se toca su nombre y se le anota a él. Después vuelve quien estaba, con los dardos que ya tenía, y a quien se adelantó no le toca de nuevo hasta que los demás lo alcancen.
- **Ayudas:** con qué cerrar (marcado en la diana), promedios, mejores manos, cantar los puntos en voz alta, corregir cualquier dardo de la mano.
- **Podio e historial:** las partidas terminadas quedan guardadas en este navegador, con todos sus tiros. Borrar los datos del sitio las borra.
- **Ambiente:** lámpara, luz del salón, neón o globos, color de la luz y grano de película.

## La cámara

Hay dos maneras: la cámara fija, que reconoce cada dardo cuando se clava, y una foto al final de la mano. Todo corre en el navegador (`src/vision/`): las imágenes no salen del equipo.

1. Se encuentra la diana probando su dibujo sobre la imagen, y se la endereza. Supone que el 20 está arriba.
2. Se compara con la diana vacía, separando las sombras.
3. Sobre lo que cambió se calza un dardo entero, y de ahí sale la punta.

Medido con 25 escenas **simuladas** a partir de la foto real (75 dardos, ángulos y luces al azar), acertó el puntaje exacto:

| | Puntaje exacto |
|---|---|
| Cámara fija | 88 % |
| Cámara fija, de costado o desde abajo | 94 % |
| Foto, con la diana vacía ya mostrada otro día | 77 % |
| Foto, sin haberle mostrado nunca la diana vacía | 64 % |

Todavía no se probó con dardos y cámara de verdad. Por eso siempre muestra lo que reconoció y deja arrastrar los puntos antes de anotar.

## En el celular

```bash
npm run celular
```

Lo sirve por https a la red de casa, en el puerto 5362: la cámara y WebGPU lo necesitan. En la terminal aparece la dirección; entrando a `/instalar` están los pasos para agregarlo a la pantalla de inicio.

## Pruebas

```bash
npm test
```

`test/simulada.ts` arma las fotos de mentira para la cámara.

## Antes de publicarlo

Las marcas (Canaveral, Club 500), los escudos de los clubes y las fotos de jugadores son de sus dueños. Para uso propio no molesta; para publicarlo o venderlo, hay que revisarlo.
