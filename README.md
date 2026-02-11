# Reading Eye Trainer

A speed reading app that uses your webcam to track where you're looking and auto-scrolls the text to match. WebGazer-powered eye tracking, three-line focus window, and celebratory particle effects when you hit reading milestones.

## Features

- **Webcam eye tracking** via WebGazer.js (~160ms smoothing)
- **9-point calibration** with skip option for returning users
- **Three-line reader** — highlights the active line, dims the rest
- **Auto-scroll** — text advances when your gaze reaches the end of a line
- **Progress bar** with escalating milestone goals
- **Particle celebrations** when you hit reading targets
- **Built-in text** — comes loaded with Pride & Prejudice

## Tech Stack

- Vanilla JavaScript
- WebGazer.js (eye tracking)
- HTML5 Canvas (particles)
- CSS transitions (line highlighting)

## Getting Started

```bash
git clone https://github.com/sebastiandoyle/reading-eye-trainer.git
cd reading-eye-trainer
python3 -m http.server 5500
open http://localhost:5500
```

Allow camera access when prompted. Click the calibration dots while looking at them, or press Skip.

## Deploy

```bash
vercel --prod
```

Static site — no build step required.

## How It Works

WebGazer runs a face-tracking model in the browser to estimate gaze position. The reader highlights the middle of three visible lines. When the eye tracker detects your gaze moving to the start of the next line, the text shifts up. It's not perfect — but it's surprisingly usable after calibration.

## License

MIT
