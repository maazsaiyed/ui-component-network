// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { getComponents } from './component';
import { getComponentConnections } from './componentConnections';
import { getRoutes } from './routes';
import { Component } from './dataclass';

/** Checks whether the current workspace contains an Angular package. */
export async function isAngularProject(): Promise<boolean> {
	if (!vscode.workspace.workspaceFolders) return false;
	const files = await vscode.workspace.findFiles('**/package.json', '**/node_modules/**', 1);
	if (!files.length) return false;
	try {
		const rawData = await vscode.workspace.fs.readFile(files[0]);
		const packageJson = JSON.parse(rawData.toString());
		const dependencies = { ...(packageJson.dependencies || {}), ...(packageJson.devDependencies || {}) };
		return Boolean(dependencies['@angular/core'] || dependencies['@angular/cli']);
	} catch (error) {
		vscode.window.showErrorMessage(`Failed to parse package.json: ${error}`);
		return false;
	}
}


async function getWebviewContent(webview: vscode.Webview, extensionUri: vscode.Uri): Promise<string> {
	try {
		const nonce = getNonce();
		const htmlDirectory = vscode.Uri.joinPath(extensionUri, 'src', 'html');
		const htmlPath = path.join(htmlDirectory.fsPath, 'index.html');
		const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(htmlDirectory, 'css', 'webview.css'));
		const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(htmlDirectory, 'js', 'webview.js'));
		const template = fs.readFileSync(htmlPath, 'utf8');

		const html = template
			.replace(/{{cspSource}}/g, webview.cspSource)
			.replace(/{{styleUri}}/g, styleUri.toString())
			.replace(/{{scriptUri}}/g, scriptUri.toString())
			.replace(/{{nonce}}/g, nonce);
		return html;

	} catch (error) {
		vscode.window.showErrorMessage(`Failed to prepare Angular Roadmap webview: ${error}`);
		return `<!DOCTYPE html><html><body><h1>Could not load Angular Roadmap</h1><pre>${escapeHtml(String(error))}</pre></body></html>`;
	}
}

function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function getNonce(): string {
	let value = '';
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	for (let index = 0; index < 32; index++) {
		value += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
	}
	return value;
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	const disposable = vscode.commands.registerCommand('angular-roadmap.generateRoadmap', () => {

		isAngularProject().then(async (status: boolean) => {
			if (!status) {
				vscode.window.showErrorMessage('The current workspace does not appear to be an Angular project.');
				return;
			}

			const panel = vscode.window.createWebviewPanel(
				'roadmap',
				'Angular Roadmap',
				vscode.ViewColumn.One,
				{ enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'src', 'html')] }
			);

			let webviewReady = false;
			let projectData: Array<{ name: string; routes: string[]; connected: string[] }> | undefined;
			let loadError: string | undefined;
			panel.webview.onDidReceiveMessage(message => {
				if (message?.command === 'ready') {
					webviewReady = true;
					sendProjectData();
					if (loadError) void panel.webview.postMessage({ command: 'loadError', payload: loadError });
				}
			});
			panel.webview.html = await getWebviewContent(panel.webview, context.extensionUri);

			function sendProjectData(): void {
				if (webviewReady && projectData) {
					void panel.webview.postMessage({ command: 'updateData', payload: projectData });
				}
			}

			try {
				const components: Component[] = getComponentConnections(await getComponents());
				await getRoutes(components);
				projectData = components.map(component => ({
					name: component.name,
					routes: component.routes,
					connected: component.connected.map(connected => connected.name)
				}));
				sendProjectData();
			} catch (error) {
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
