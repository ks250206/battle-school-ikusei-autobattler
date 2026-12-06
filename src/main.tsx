import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { loadSettings } from "./app/settings";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root がありません");

void loadSettings().finally(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
