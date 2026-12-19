import { createPlatformApp } from "./platform-app";

const app = createPlatformApp();
const port = Number(process.env.FOCUSCODE_PROXY_PORT ?? 8787);

app.listen(port, "127.0.0.1", () => {
  console.log(`FocusCode platform proxy listening on http://127.0.0.1:${port}`);
});
