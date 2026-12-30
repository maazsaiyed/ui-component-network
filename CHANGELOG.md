# Change Log

All notable changes to the "ui-component-network" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [1.0.1]

### Fixed

- Ensure the extension runtime includes TypeScript and activates the Generate Map command.

## [1.0.0]

### Added

- Angular workspace detection and component discovery.
- Component template connection detection for inline and external templates.
- Static route parsing and static `routerLink` connection detection.
- Route discovery from common route and routing files, including inline `RouterModule.forRoot()` and `forChild()` arrays.
- Left-to-right webview graph with route and component nodes, directional edges, and zoom controls.
- Loading and error states while project data is collected.
- Graph summary and route/component legend, with a dark canvas and distinct node colors.
- Full-height graph view and an illustrative graph preview in the README.
