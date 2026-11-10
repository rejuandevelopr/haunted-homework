# Requirements: Look Test (Vertical Slice 0)

## Goal
Prove the art direction before building any features. One small haunted street that looks like a finished game in a screenshot. If this does not look great, nothing else matters.

## Scope
- In: one walkable street, toon rendering, outlines, painted sky, fog, lighting, props, one animated skeleton, a first person camera, a static HUD mockup.
- Out: shooting, enemy AI, damage, menus, audio, the level builder, the portal.

## User stories and acceptance criteria

### 1. Walk the street
As a player, I want to walk a short haunted street in first person so I can judge the mood.
- WHEN the page loads THEN the player SHALL spawn at the start of a street about 40 m long and 10 m wide.
- WHEN the player uses WASD and the mouse (pointer lock) THEN the camera SHALL move and look smoothly.
- WHEN the player walks into a wall or prop THEN the player SHALL be blocked and SHALL NOT pass through.
- The player SHALL NOT be able to leave the street bounds.

### 2. Cel shaded look
As a judge, I want the game to look hand inked so it feels like a designed product.
- Every mesh in the scene SHALL use the shared toon material from `art-style.md` (3 step ramp).
- Every mesh SHALL show a black ink outline from the screen space edge pass.
- Colors SHALL come only from the palette tokens in `art-style.md`.

### 3. Halloween night atmosphere
As a player, I want the street to feel like a cursed town at night.
- The sky SHALL be a shader dome with drifting noise clouds and a moon.
- Height fog SHALL fade distant buildings into night-purple.
- There SHALL be a light pool (lantern or candle cluster) every 8 to 12 m.
- Floating particles (embers or leaves) SHALL drift through the air.
- Bloom SHALL make lanterns and candles glow.

### 4. Dense, dressed environment
As a player, I want the street to feel lived in and spooky, not empty.
- Both sides of the street SHALL be lined with buildings from KayKit City Builder Bits.
- Props from KayKit Halloween Bits and Kenney Graveyard Kit SHALL fill the street.
- No empty floor area larger than 4 by 4 m SHALL exist.
- Repeated props SHALL be instanced.

### 5. A living enemy
As a player, I want to see an enemy so I can judge if characters fit the world.
- One KayKit skeleton SHALL stand in the street playing its idle animation.
- The skeleton SHALL read clearly against the background (silhouette test).

### 6. HUD mockup
As a judge, I want to see the HUD style early.
- A static HUD SHALL show: orders box top left, health badge and bar bottom left, ability icons bottom center, ammo bottom right.
- Orders text SHALL use Special Elite.
- The health bar SHALL show a funny state label.

### 7. Performance
- The scene SHALL run at 60 fps on a mid range laptop at 1080p.
- Draw calls SHALL stay under 300.
- A debug overlay (toggle with F3) SHALL show fps and draw calls.

### 8. Screenshot mode
As the developer, I want clean screenshots to judge the look and use in posts.
- WHEN the player presses P THEN the HUD SHALL hide and a PNG of the frame SHALL download.
