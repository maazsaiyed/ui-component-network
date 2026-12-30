// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

import { getComponents } from './component';
import { getComponentConnections } from './componentConnections';
import { getRoutes } from './routes';
import type { Component } from './dataclass';

interface WebviewComponentData {
	name: string;
	routes: string[];
	routeLinks: string[];
	connected: string[];
}

/** Checks whether the current workspace contains an Angular package. */
export async function isAngularProject(): Promise<boolean> {
	// Require an open workspace before searching for project metadata.
	if (!vscode.workspace.workspaceFolders) return false;
	// Find the workspace package manifest while excluding installed dependencies.
	const files = await vscode.workspace.findFiles('**/package.json', '**/node_modules/**', 1);
	// A workspace without a package manifest cannot be confirmed as Angular.
	if (!files.length) return false;
	try {
		// Read and parse the project's package manifest.
		const rawData = await vscode.workspace.fs.readFile(files[0]);
		const packageJson = JSON.parse(rawData.toString());
		// Angular can be listed in either regular or development dependencies.
		const dependencies = { ...(packageJson.dependencies || {}), ...(packageJson.devDependencies || {}) };
		// Recognize the project by its Angular core or CLI dependency.
		return Boolean(dependencies['@angular/core'] || dependencies['@angular/cli']);
	} catch (error) {
		// Report malformed package metadata and treat it as a non-Angular project.
		vscode.window.showErrorMessage(`Failed to parse package.json: ${error}`);
		return false;
	}
}


async function getWebviewContent(webview: vscode.Webview, extensionUri: vscode.Uri): Promise<string> {
	try {
		// Create the nonce used to authorize webview scripts in the CSP.
		const nonce = getNonce();
		// Resolve the directory that contains the HTML, stylesheet, and renderer.
		const htmlDirectory = vscode.Uri.joinPath(extensionUri, 'src', 'html');
		// Build the path for reading the HTML template from disk.
		const htmlPath = path.join(htmlDirectory.fsPath, 'index.html');
		// Map extension asset files to URIs that the webview can load.
		const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(htmlDirectory, 'css', 'webview.css'));
		const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(htmlDirectory, 'js', 'webview.js'));
		// Read the source HTML before filling in its placeholders.
		const template = await fs.promises.readFile(htmlPath, 'utf8');

		// Fill the CSP source, asset URIs, and nonce in the HTML template.
		const html = template
			.replace(/{{cspSource}}/g, webview.cspSource)
			.replace(/{{styleUri}}/g, styleUri.toString())
			.replace(/{{scriptUri}}/g, scriptUri.toString())
			.replace(/{{nonce}}/g, nonce);
		// Return the completed document for the webview panel.
		return html;

	} catch (error) {
		// Show preparation failures in VS Code and provide details in the panel.
		vscode.window.showErrorMessage(`Failed to prepare UI Component Network webview: ${error}`);
		return `<!DOCTYPE html><html><body><h1>Could not load UI Component Network</h1><pre>${escapeHtml(String(error))}</pre></body></html>`;
	}
}

function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function getNonce(): string {
	// Build the nonce from characters accepted by a CSP nonce value.
	let value = '';
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	// Append 32 random characters so each generated panel uses its own nonce.
	for (let index = 0; index < 32; index++) {
		value += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
	}
	return value;
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	// Register the command that opens the Angular component roadmap.
	const disposable = vscode.commands.registerCommand('ui-component-network.generateRoadmap', () => {

		// Validate the workspace before creating a webview.
		isAngularProject().then(async (status: boolean) => {
			if (!status) {
				// Stop when the workspace does not declare Angular dependencies.
				vscode.window.showErrorMessage('The current workspace does not appear to be an Angular project.');
				return;
			}

			// Create the panel and grant access to the extension's webview assets.
			const panel = vscode.window.createWebviewPanel(
				'roadmap',
				'UI Component Network',
				vscode.ViewColumn.One,
				{ enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'src', 'html')] }
			);

			// Track page readiness so data is never posted before its listener exists.
			let webviewReady = false;
			// Hold the discovered graph data until the page is ready to receive it.
			let projectData: WebviewComponentData[] | undefined;
			// Retain discovery failures that occur before the webview is ready.
			let loadError: string | undefined;
			// Listen for the webview's handshake before assigning its HTML.
			panel.webview.onDidReceiveMessage(message => {
				if (message?.command === 'ready') {
					// Mark the page ready and send any data already collected.
					webviewReady = true;
					sendProjectData();
					// Send any earlier failure after the page can receive messages.
					if (loadError) void panel.webview.postMessage({ command: 'loadError', payload: loadError });
				}
			});
			// Display the loading page while component and route discovery runs.
			panel.webview.html = await getWebviewContent(panel.webview, context.extensionUri);

			/** Posts discovered data after both data and the page are ready. */
			function sendProjectData(): void {
				if (webviewReady && projectData) {
					// Send a serializable payload to the webview renderer.
					void panel.webview.postMessage({ command: 'updateData', payload: projectData });
				}
			}

			try {
				// Find components and identify template nesting and routerLink paths.
				const components: Component[] = getComponentConnections(await getComponents());
				// Attach route URLs to the components declared by route configuration.
				await getRoutes(components);
				// Convert component references to names for message serialization.
				projectData = components.map(component => ({
					name: component.name,
					routes: component.routes,
					routeLinks: component.routeLinks,
					connected: component.connected.map(connected => connected.name)
				}));
				// Send the result now if the webview handshake already completed.
				sendProjectData();
			} catch (error) {
				// Keep the error for the page and notify the user in VS Code.
				loadError = String(error);
				if (webviewReady) void panel.webview.postMessage({ command: 'loadError', payload: loadError });
				vscode.window.showErrorMessage(`Failed to collect Angular component data: ${error}`);
			}
		});
	});

	context.subscriptions.push(disposable);
}

// This method is called when your extension is deactivated
export function deactivate() { }
