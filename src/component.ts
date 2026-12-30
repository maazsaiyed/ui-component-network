import * as vscode from 'vscode';
import type { Component } from './dataclass';


/**
 * Extract component name from the component.ts file
 * @param filePath Path to the component.ts file
 * @returns String - Component name else null
 */
function extractComponentName(content: string): string | null {
	// Match the class name in a standard exported component declaration.
	const match = content.match(/export\s+class\s+([a-zA-Z0-9_]+)/);
	// Return null for files that do not contain a recognizable exported class.
	return match ? match[1] : null;
}


/**
 * List of components available in the workspace.
 * @returns List of components
 */
export async function getComponents(): Promise<Component[]> {
	// Search for Angular component source files, excluding installed packages.
	const files = await vscode.workspace.findFiles('**/*.component.ts', '**/node_modules/**');

	// Accumulate only files where an exported class name was found.
	const components: Component[] = [];

	// Read component files concurrently through the workspace filesystem API.
	const componentResults: Array<Component | undefined> = await Promise.all(files.map(async (file: vscode.Uri): Promise<Component | undefined> => {
		const content = Buffer.from(await vscode.workspace.fs.readFile(file)).toString('utf8');
		const componentName = extractComponentName(content);
		if (!componentName) return undefined;

		// Initialize relationship collections for the later graph-analysis passes.
		return {
			name: componentName,
			filePath: file.fsPath,
			connected: [],
			routes: [],
			routeLinks: []
		};
	}));

	// Drop unrecognized files and return only component nodes.
	return componentResults.filter((component): component is Component => component !== undefined);
}
