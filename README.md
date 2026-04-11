# Markdown Rendering Engine

> **Origin:** Selected code from shipped production software

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?style=flat&logo=react&logoColor=black)
![Puppeteer](https://img.shields.io/badge/Puppeteer-40B5A4?style=flat&logo=puppeteer&logoColor=white)

Selected code from a markdown-to-slide-deck platform with live preview, 28+ chart types, hybrid editing, and pixel-perfect PDF export via Puppeteer.

## Tech Stack

TypeScript, React, Puppeteer, pdf-lib, Recharts

## What's Inside

| Folder                                                 | What It Shows                                                                   |
| :----------------------------------------------------- | :------------------------------------------------------------------------------ |
| [markdown-to-pdf-pipeline](./markdown-to-pdf-pipeline) | Hand-rolled parser + Puppeteer slide rendering + pdf-lib merging                |
| [browser-markdown-parser](./browser-markdown-parser)   | Zero-dependency tokenizer with layout recognition and discriminated union types |
| [chart-hydration-system](./chart-hydration-system)     | Dual-context lazy loading: React.lazy for browser, DOM hydration for PDF        |
| [hybrid-markdown-editor](./hybrid-markdown-editor)     | Segment-aware editing with line-accurate source splicing                        |
| [slide-renderer](./slide-renderer)                     | Token-to-React pipeline with widget detection and theme-aware rendering         |

Each folder has its own README with problem, solution, and design decisions.