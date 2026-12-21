import * as vscode from 'vscode';
import * as fs from 'fs';
import { Component } from './dataclass';


/**
 * Extract component name from the component.ts file
 * @param filePath Path to the component.ts file
 * @returns String - Component name else null
 */
function extractComponentName(filePath: string): string | null {
	const content = fs.readFileSync(filePath, 'utf-8');
	// Match: export class MyComponent { ... }
	const match = content.match(/export\s+class\s+([a-zA-Z0-9_]+)/);
	return match ? match[1] : null;
}


/**
 * List of components available in the workspace.
 * @returns List of components
 */
export async function getComponents(): Promise<Component[]> {
	// Search for components.ts files in the workspace
	const files = await vscode.workspace.findFiles('**/*.component.ts', '**/node_modules/**');

	// extract component names from the files
	const components: Component[] = [];

	files.forEach((value: vscode.Uri) => {
		const componentName: string | null = extractComponentName(value.fsPath);
		if (componentName !== null) {
			components.push({
				name: componentName,
				filePath: value.fsPath,
				connected: [],
				routes: []
			} as Component)
		}
	});

	// filter components where name was not extracted
	return components
}
