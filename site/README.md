# LeadPilot showcase

A single static page that presents LeadPilot: a Three.js hero, the five-step
loop, a preview of the app, the model metrics and the run commands.

Serve it from the project root:

```bash
python -m http.server 3000 --directory site
```

No build step. The page loads Three.js 0.160.1 from unpkg, so the 3D hero needs
a network connection. The LeadPilot app itself stays fully offline.
