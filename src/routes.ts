import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import * as vscode from 'vscode';
import { Component } from './dataclass';

interface RouteDeclaration {
	path: string;
	componentReferences: string[];
}

function readRouteDeclarations(filePath: string): RouteDeclaration[] {
	try {
		const sourceText = fs.readFileSync(filePath, 'utf8');
		const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);
		const declarations: RouteDeclaration[] = [];

		function visit(node: ts.Node): void {
			if (ts.isVariableDeclaration(node) && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
				const declarationName = node.name.getText(sourceFile).toLowerCase();
				const hasRoutesType = node.type?.getText(sourceFile).includes('Routes') ?? false;
				if (hasRoutesType || declarationName.includes('routes')) {
					collectRouteObjects(node.initializer, declarations, sourceFile);
				}
			}
			ts.forEachChild(node, visit);
		}

		visit(sourceFile);
		return declarations;
	} catch (error) {
		console.warn(`Could not read Angular routes file ${filePath}:`, error);
		return [];
	}
}

function collectRouteObjects(array: ts.ArrayLiteralExpression, declarations: RouteDeclaration[], sourceFile: ts.SourceFile): void {
	for (const element of array.elements) {
		if (!ts.isObjectLiteralExpression(element)) {
			continue;
		}
		let routePath: string | undefined;
		const componentReferences: string[] = [];
		for (const property of element.properties) {
			if (!ts.isPropertyAssignment(property)) {
				continue;
			}
			const key = property.name.getText(sourceFile).replace(/["']/g, '');
			if (key === 'path' && ts.isStringLiteralLike(property.initializer)) {
				routePath = property.initializer.text;
			} else if (key === 'component' || key === 'loadComponent') {
				componentReferences.push(...getReferencedNames(property.initializer));
			} else if (key === 'children' && ts.isArrayLiteralExpression(property.initializer)) {
				collectRouteObjects(property.initializer, declarations, sourceFile);
			}
		}
		if (routePath !== undefined) {
			declarations.push({ path: routePath, componentReferences });
		}
	}
}

function getReferencedNames(node: ts.Node): string[] {
	const names = new Set<string>();
	function visit(current: ts.Node): void {
		if (ts.isIdentifier(current)) {
			names.add(current.text);
		}
		ts.forEachChild(current, visit);
	}
	visit(node);
	return [...names];
}

function resolveComponentReference(reference: string, routeFilePath: string, components: Component[]): Component | undefined {
	const normalizedReference = reference.split('.').pop() ?? reference;
	const byName = components.find(component => component.name === normalizedReference);
	if (byName) {
		return byName;
	}

	const routeFileDirectory = path.dirname(routeFilePath);
	return components.find(component => {
		const fileBaseName = path.basename(component.filePath, '.ts').replace(/\.component$/, '');
		const relativeImportStem = path.relative(routeFileDirectory, component.filePath).replace(/\\/g, '/').replace(/\.ts$/, '').replace(/\.component$/, '');
		return reference === fileBaseName || reference.endsWith(`/${fileBaseName}`) || reference.endsWith(`/${relativeImportStem}`);
	});
}

/** Finds route declarations and stores each route URL on its matched component. */
export async function getRoutes(components: Component[]): Promise<Component[]> {
	for (const component of components) {
		component.routes = [];
	}

	const files = await vscode.workspace.findFiles('**/*routes*.ts', '**/node_modules/**');
	for (const uri of files) {
		const declarations = readRouteDeclarations(uri.fsPath);
		for (const declaration of declarations) {
			for (const reference of declaration.componentReferences) {
				const component = resolveComponentReference(reference, uri.fsPath, components);
				if (component && !component.routes.includes(declaration.path)) {
					component.routes.push(declaration.path);
				}
			}
		}
	}

	return components;
}
