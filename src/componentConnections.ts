import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { Component } from './dataclass';

/**
 * Finds component references in a component's template. Angular component
 * selectors are represented as element names or attribute selectors.
 */
function templateReferencesSelector(template: string, selector: string): boolean {
	const normalizedSelector = selector.trim();
	if (!normalizedSelector) {
		return false;
	}

	// Angular selectors commonly include element, attribute, and class forms.
	const elementMatch = normalizedSelector.match(/^[a-zA-Z][\w-]*/);
	if (elementMatch) {
		const escaped = elementMatch[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		if (new RegExp(`<\\s*${escaped}(?=[\\s>/])`, 'i').test(template)) {
			return true;
		}
	}

	const attributeMatch = normalizedSelector.match(/^\[([^\]]+)\]/);
	if (attributeMatch) {
		const escaped = attributeMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		if (new RegExp(`(?:\\s|\\[)${escaped}(?:\\s|=|\\]|\\])`, 'i').test(template)) {
			return true;
		}
	}

	const classMatch = normalizedSelector.match(/^\.([\w-]+)/);
	if (classMatch) {
		const escaped = classMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		if (new RegExp(`class\\s*=\\s*["'][^"']*(?:^|\\s)${escaped}(?:\\s|$)[^"']*["']`, 'i').test(template)) {
			return true;
		}
	}

	return false;
}

function getComponentTemplate(componentFilePath: string): string {
	try {
		const source = fs.readFileSync(componentFilePath, 'utf8');
		const sourceFile = ts.createSourceFile(componentFilePath, source, ts.ScriptTarget.Latest, true);
		let template = '';

		function visit(node: ts.Node): void {
			if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === 'Component') {
				const metadata = node.arguments[0];
				if (metadata && ts.isObjectLiteralExpression(metadata)) {
					for (const property of metadata.properties) {
						if (!ts.isPropertyAssignment(property)) {
							continue;
						}
						const propertyName = property.name.getText(sourceFile).replace(/["']/g, '');
						if (propertyName === 'template' && ts.isStringLiteralLike(property.initializer)) {
							template += property.initializer.text;
						} else if (propertyName === 'templateUrl' && ts.isStringLiteralLike(property.initializer)) {
							const templatePath = path.resolve(path.dirname(componentFilePath), property.initializer.text);
							try {
								template += fs.readFileSync(templatePath, 'utf8');
							} catch (error) {
								console.warn(`Could not read Angular template ${templatePath}:`, error);
							}
						}
					}
				}
			}
			ts.forEachChild(node, visit);
		}

		visit(sourceFile);
		return template;
	} catch (error) {
		console.warn(`Could not read Angular component ${componentFilePath}:`, error);
		return '';
	}
}

/**
 * Populates each component's `connected` list from Angular component selectors
 * referenced in its inline or external template.
 */
export function getComponentConnections(components: Component[]): Component[] {
	const selectorByComponent = new Map<Component, string[]>();
	for (const component of components) {
		try {
			const source = fs.readFileSync(component.filePath, 'utf8');
			const sourceFile = ts.createSourceFile(component.filePath, source, ts.ScriptTarget.Latest, true);
			const selectors: string[] = [];
			function visit(node: ts.Node): void {
				if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === 'Component') {
					const metadata = node.arguments[0];
					if (metadata && ts.isObjectLiteralExpression(metadata)) {
						for (const property of metadata.properties) {
							if (ts.isPropertyAssignment(property) && property.name.getText(sourceFile) === 'selector' && ts.isStringLiteralLike(property.initializer)) {
								selectors.push(property.initializer.text);
							}
						}
					}
				}
				ts.forEachChild(node, visit);
			}
			visit(sourceFile);
			selectorByComponent.set(component, selectors);
		} catch (error) {
			console.warn(`Could not read Angular component ${component.filePath}:`, error);
			selectorByComponent.set(component, []);
		}
	}

	for (const component of components) {
		const template = getComponentTemplate(component.filePath);
		component.connected = components.filter(candidate =>
			candidate !== component && (selectorByComponent.get(candidate) ?? []).some(selector => templateReferencesSelector(template, selector))
		);
	}

	return components;
}
