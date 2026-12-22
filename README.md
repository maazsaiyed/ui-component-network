# Angular Roadmap

Angular Roadmap is a Visual Studio Code extension that scans an Angular workspace and displays a left-to-right component dependency map.

## Features

- Discovers Angular component classes from `*.component.ts` files.
- Detects component references in inline templates and `templateUrl` HTML files by matching Angular selectors.
- Reads route declarations and associates route paths with components.
- Shows route nodes, component nodes, and their connections in a webview.
- Includes zoom controls and debug lists for discovered components, connections, and routes.

The graph uses a dark `rgb(30, 30, 30)` background. Route nodes are green (`rgb(92, 184, 0)`), component nodes are teal (`rgb(0, 148, 182)`), and node labels and edges are white.

## Usage

1. Open an Angular project folder in VS Code.
2. Run **Angular Roadmap: Generate Roadmap** from the Command Palette.
3. View the component map in the opened webview.

## Requirements

The workspace must contain a `package.json` that declares `@angular/core` or `@angular/cli`.

## Current limitations

- Component connections are detected from selectors referenced in templates. Navigation triggered by click handlers or router code is not currently analyzed.
- Route parsing supports common static route arrays, including nested `children`, `component`, and `loadComponent` declarations. Dynamic route configurations may not be detected.
- The graph is a directed graph and may contain cycles.

## Development

Run `npm install`, then press **F5** in VS Code to launch the Extension Development Host. The extension build command is `npm run compile`.
