// Browser entry bundled by scripts/build-avatar.mjs into a content-hashed
// standalone widget asset. Exposed as window.BotlerAvatar for the loader.
import { mountAvatar } from "./engine";

const api = {
  version: "1.0.0",
  mount: mountAvatar,
};

(globalThis as any).BotlerAvatar = api;
