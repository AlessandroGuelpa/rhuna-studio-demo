# Rhuna Studio — Demo

[Live demo](https://rhuna-studio-demo.vercel.app/)

An editorial workspace for planning, reviewing and scheduling social media content. This public portfolio edition mirrors the original interface while isolating all external integrations.

## Architecture

- Vanilla JavaScript, HTML and CSS: archive, caption editor, scheduling calendar, planner, analytics and scheduler monitor.
- Node.js Vercel Function: `POST /api/demo` implements simulated media CRUD, review, approval, scheduling, publication and insights operations.
- A client adapter maintains isolated temporary state per page and sends it to the stateless backend. Uploaded media stays in the browser via object URLs; no remote image storage.
- Synthetic example records and illustrations; simulated AI and publishing responses.

## Local development

```sh
npx vercel dev
```

No environment variables are required. Deploy as a Vercel project using the included configuration.

## Limitations

No real Supabase, Meta, OpenAI or scheduled publishing integrations. Reloading resets the demo. Sample illustrations are not real photos; automated reviews are illustrative, not model-generated. No production secrets or account data are included.
