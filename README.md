# UI Component Network

See how the components in your Angular project fit together. UI Component Network opens a visual map in VS Code so you can follow routes into components and see which components use other components.

## Get started

1. Open your Angular project in VS Code.
2. Open the Command Palette with **Cmd+Shift+P** on macOS or **Ctrl+Shift+P** on Windows and Linux.
3. Run **UI Component Network: Generate Map**.
4. Explore the map in the UI Component Network tab.

## Example

Illustrative preview using sample project data:

![UI Component Network example graph using sample data](images/roadmap-example.png)

## Reading the map

- Green nodes represent routes.
- Teal nodes represent components.
- Arrows show the direction between routes and components.
- Use **+** and **−** to zoom, or choose **Fit** to reset the view.

The map fills the available view. Scroll within it to explore larger projects.

## Requirements

Open an Angular project that includes Angular in its project dependencies.

## Notes

The map is built from the project files. Some navigation created dynamically by application code may not appear.
