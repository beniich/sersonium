import React from "react";
import { createRoot } from "react-dom/client";
import IceOrbit from "./IceOrbit.jsx";
import "./styles.css";

function App() {
  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand-mark">✳</div>
        <div>
          <p className="eyebrow">INTERACTIVE UI EXPERIMENT</p>
          <h1>Ice Orbit</h1>
        </div>
        <span className="header-pill">CANVAS · PIXEL ART</span>
      </header>
      <IceOrbit />
      <footer className="app-footer">
        <span>Une surface de saisie vivante, inspirée de la glace.</span>
        <span>React · Canvas 2D · CSS</span>
      </footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);