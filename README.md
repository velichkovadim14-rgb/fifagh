# Strike Zone 26

A 3D football game that runs in the browser. It's built with Three.js, with no build step and nothing to install.

## Play
Serve the folder with any static web server, then open it in your browser:

```bash
python3 -m http.server 8000
```

Then go to http://localhost:8000. You can also turn on GitHub Pages for this repo.

## Features
- **11v11 3D matches**: a night stadium under floodlights, with 20,000 animated fans, LED ad boards, nets, shadows, bloom and ACES tone mapping.
- **10 teams to choose from**: each has its own kit and its own pace, shooting, passing and defending ratings.
- **Ball Shop with 10 balls**: they range from Classic to Diamond Elite. Better balls add shot power, curve and control. Some glow, and some leave fire or neon trails.
- **Coins**: you earn coins for wins, with bonuses for winning margin, goals scored and difficulty. Draws pay a little, and losses give a small consolation prize.
- **Settings menu**: difficulty, match length, camera (Broadcast/Close/Tactical/Stadium), auto-switch, radar, graphics quality (Low to Ultra), bloom, FPS counter, volume sliders, touch controls and a progress reset. You can also open it from the in-match pause menu.
- **Controls**: keyboard, gamepad and on-screen touch controls.
- **Saving**: your progress is saved in localStorage.

## Controls
You can change every keyboard key in Settings › Controls. Touch buttons can be made smaller or larger and switched to a left-handed layout.

| Action | Keyboard | Gamepad |
|---|---|---|
| Move | WASD / Arrows | Left stick |
| Sprint | Shift | RT / RB |
| Shoot (hold for power) / Tackle | Space / K | B |
| Pass | E / J | A |
| Lob / Cross | R / L | Y |
| Switch player | Q / U | X / LB |
| Pause | Esc / P | Start |
