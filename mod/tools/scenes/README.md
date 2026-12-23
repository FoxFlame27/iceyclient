# The backgrounds of the scene menu

Each one is a view of a real Minecraft world, rendered ahead of time with a small path tracer
(`render.cpp`): soft sun, bounced light, water reflections, haze, clouds.

1. `WorldRecorder.java.txt`: a temporary class for a dev client. It makes a new world, loads 12 chunks
   round a village or biome and writes every visible block face to `<place>.quads` and `<place>.tex`.
   `PLACES=plains:v_plains,cherry:cherry_grove` says which, `SEED` which world, `S` where to.
2. `pack.py <folder> <minecraft jar> <place>...` adds the textures: `<place>.bin`.
3. `g++ -O3 -march=native -ffast-math -fopenmp -o render render.cpp`
   - `./render <place>.bin find=6 d=4.9 tilt=0` lists good spots for the player and the camera
   - `./render <place>.bin <spot> d=4.9 tilt=0 <line of looks.txt> w=2560 h=1440 spp=16 out=x.ppm`
4. Save it as JPEG in `src/main/resources/assets/iceymod/scenes` and add it to `scenes.json`.

The player's shadow is part of the picture. With `d=4.9 tilt=0` the feet are at 0.5822 / 0.8854 of its
width and height and the head at 0.387; `scenes.json` can say otherwise per place (feetX, feetY, headY).
