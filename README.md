# Reading Trainer (WebGazer + Three-Line Reader)

## Run locally

1. Start a local server:
   ```bash
   python3 -m http.server 5500
   ```
2. Open in your browser:
   - http://localhost:5500/
3. Allow camera access when prompted.
4. Click the red calibration dots while looking at them, or press Skip.

## Deploy to Vercel

This is a static site. You can deploy the folder directly.

- Using CLI:
  ```bash
  vercel --prod
  ```

## Notes

- Eye tracking uses WebGazer (webgazer.cs.brown.edu).
- Gaze is smoothed over ~160ms; calibration overlay provides 9-point clicks.
- Middle line highlights progressively; when finished and gaze moves to the start of the next line, lines shift up. A progress bar increments with escalating goals and triggers celebratory particles.
