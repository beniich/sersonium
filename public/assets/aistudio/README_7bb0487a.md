# Ice Orbit — React + CSS

## Prérequis
- Node.js 20+
- npm

## Installation
```bash
npm install
npm run dev
```
Ouvrir l'adresse affichée par Vite (généralement http://localhost:5173).

## Production
```bash
npm run build
npm run preview
```

## Structure
- `src/IceOrbit.jsx` : composant React, canvas animé, contrôles et état de l'interface.
- `src/styles.css` : glassmorphism, mise en page responsive et styles des contrôles.
- `src/main.jsx` : point d'entrée.
- `index.html` : document HTML Vite.

Les personnages et effets sont dessinés directement dans Canvas 2D : aucune image externe ou sprite sheet n'est nécessaire. Le champ de saisie est fonctionnel côté interface (il affiche une confirmation locale ; il n'est pas relié à un modèle IA ou à une API).
