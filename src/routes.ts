import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import * as vscode from 'vscode';
import type { Component } from './dataclass';

interface RouteDeclaration {
	path: string;
	componentReferences: string[];
}

function readRouteDeclarations(filePath: string): RouteDeclaration[] {
	try {
		// Read the route file and create a TypeScript AST for static inspection.
		const sourceText = fs.readFileSync(filePath, 'utf8');
		const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);
		// Collect route objects discovered in candidate route arrays.
		const declarations: RouteDeclaration[] = [];

		// Visit declarations and select arrays likely to contain Angular Routes.
		function visit(node: ts.Node): void {
			// Collect named route arrays such as `const routes: Routes = [...]`.
			if (ts.isVariableDeclaration(node) && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
				const declarationName = node.name.getText(sourceFile).toLowerCase();
				const hasRoutesType = node.type?.getText(sourceFile).includes('Routes') ?? false;
				// Accept an explicit Routes type or a variable name containing "routes".
				if (hasRoutesType || declarationName.includes('routes')) {
					// Extract route objects, including nested child route arrays.
					collectRouteObjects(node.initializer, declarations, sourceFile);
				}
			}
			// Also collect inline arrays passed directly to RouterModule.forRoot/forChild.
			if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
				const methodName = node.expression.name.text;
				const receiverName = node.expression.expression.getText(sourceFile);
				if (receiverName === 'RouterModule' && (methodName === 'forRoot' || methodName === 'forChild')) {
					const routeArray = node.arguments.find(ts.isArrayLiteralExpression);
					if (routeArray) {
						collectRouteObjects(routeArray, declarations, sourceFile);
					}
				}
			}
			// Continue through all nested syntax nodes in the file.
			ts.forEachChild(node, visit);
		}

		// Start route-array discovery at the source-file root.
		visit(sourceFile);
		// Return all route declarations found in this file.
		return declarations;
	} catch (error) {
		// Skip unreadable route files while allowing other files to be scanned.
		console.warn(`Could not read Angular routes file ${filePath}:`, error);
		return [];
	}
}

function collectRouteObjects(array: ts.ArrayLiteralExpression, declarations: RouteDeclaration[], sourceFile: ts.SourceFile): void {
	// Process each object entry in the routes array.
	for (const element of array.elements) {
		if (!ts.isObjectLiteralExpression(element)) {
			continue;
		}
		// Store the path and component references found on this route object.
		let routePath: string | undefined;
		const componentReferences: string[] = [];
		// Inspect static route properties and recurse into static children arrays.
		for (const property of element.properties) {
			if (!ts.isPropertyAssignment(property)) {
				continue;
			}
			// Normalize quoted property names for comparison.
			const key = property.name.getText(sourceFile).replace(/["']/g, '');
			// Read a literal route path.
			if (key === 'path' && ts.isStringLiteralLike(property.initializer)) {
				routePath = property.initializer.text;
			// Collect identifiers referenced by component and loadComponent values.
			} else if (key === 'component' || key === 'loadComponent') {
				componentReferences.push(...getReferencedNames(property.initializer));
			// Recurse into child route arrays so nested components are included.
			} else if (key === 'children' && ts.isArrayLiteralExpression(property.initializer)) {
				collectRouteObjects(property.initializer, declarations, sourceFile);
			}
		}
		// Keep route objects that declare a path, even if no component was resolved.
		if (routePath !== undefined) {
			declarations.push({ path: routePath, componentReferences });
		}
	}
}

function getReferencedNames(node: ts.Node): string[] {
	// Use a set so an identifier is included only once.
	const names = new Set<string>();
	// Traverse an expression and record each identifier token.
	function visit(current: ts.Node): void {
		if (ts.isIdentifier(current)) {
			names.add(current.text);
		}
		// Continue traversal through child AST nodes.
		ts.forEachChild(current, visit);
	}
	// Start at the component or lazy-loader expression root.
	visit(node);
	// Return the unique identifier references as an array.
	return [...names];
}

function resolveComponentReference(reference: string, routeFilePath: string, components: Component[]): Component | undefined {
	// Remove a namespace prefix before comparing the identifier to class names.
	const normalizedReference = reference.split('.').pop() ?? reference;
	// Prefer an exact exported class-name match.
	const byName = components.find(component => component.name === normalizedReference);
	if (byName) {
		return byName;
	}

	// Resolve a fallback by comparing the route reference with component filenames.
	const routeFileDirectory = path.dirname(routeFilePath);
	return components.find(component => {
		// Derive the component basename and route-relative import stem.
		const fileBaseName = path.basename(component.filePath, '.ts').replace(/\.component$/, '');
		const relativeImportStem = path.relative(routeFileDirectory, component.filePath).replace(/\\/g, '/').replace(/\.ts$/, '').replace(/\.component$/, '');
		return reference === fileBaseName || reference.endsWith(`/${fileBaseName}`) || reference.endsWith(`/${relativeImportStem}`);
	});
}

/** Finds route declarations and stores each route URL on its matched component. */
export async function getRoutes(components: Component[]): Promise<Component[]> {
	// Clear previous route assignments before scanning current workspace files.
	for (const component of components) {
		component.routes = [];
	}

	// Find route configuration files throughout the workspace.
	const [routeFiles, routingFiles] = await Promise.all([
		vscode.workspace.findFiles('**/*routes*.ts', '**/node_modules/**'),
		vscode.workspace.findFiles('**/*routing*.ts', '**/node_modules/**')
	]);
	const files = [...new Map([...routeFiles, ...routingFiles].map(file => [file.fsPath, file])).values()];
	// Resolve each declared component reference against discovered components.
	for (const uri of files) {
		// Parse all route declarations in the current file.
		const declarations = readRouteDeclarations(uri.fsPath);
		// Associate each route path with every component reference it contains.
		for (const declaration of declarations) {
			for (const reference of declaration.componentReferences) {
				const component = resolveComponentReference(reference, uri.fsPath, components);
				// Avoid duplicate route paths on a component.
				if (component && !component.routes.includes(declaration.path)) {
					component.routes.push(declaration.path);
				}
			}
		}
	}

	// Return the updated component collection.
	return components;
}
