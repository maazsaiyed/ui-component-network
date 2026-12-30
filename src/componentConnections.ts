import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import type { Component } from './dataclass';

/**
 * Finds component references in a component's template. Angular component
 * selectors are represented as element names or attribute selectors.
 */
function templateReferencesSelector(template: string, selector: string): boolean {
	// Trim whitespace so selector checks operate on the actual CSS selector.
	const normalizedSelector = selector.trim();
	if (!normalizedSelector) {
		return false;
	}

	// Match the element-name form, such as `app-header` in the template.
	const elementMatch = normalizedSelector.match(/^[a-zA-Z][\w-]*/);
	if (elementMatch) {
		// Escape selector text before embedding it in a regular expression.
		const escaped = elementMatch[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		// Require an HTML opening tag with the matching selector name.
		if (new RegExp(`<\\s*${escaped}(?=[\\s>/])`, 'i').test(template)) {
			return true;
		}
	}

	// Match Angular attribute selectors such as `[appAction]`.
	const attributeMatch = normalizedSelector.match(/^\[([^\]]+)\]/);
	if (attributeMatch) {
		// Escape the attribute name before checking template attributes.
		const escaped = attributeMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		// Accept an attribute with or without an assigned value.
		if (new RegExp(`(?:\\s|\\[)${escaped}(?:\\s|=|\\]|\\])`, 'i').test(template)) {
			return true;
		}
	}

	// Match class selectors used in a literal HTML class attribute.
	const classMatch = normalizedSelector.match(/^\.([\w-]+)/);
	if (classMatch) {
		// Escape the class name before searching the class attribute value.
		const escaped = classMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		// Require the selector class to appear as a complete class token.
		if (new RegExp(`class\\s*=\\s*["'][^"']*(?:^|\\s)${escaped}(?:\\s|$)[^"']*["']`, 'i').test(template)) {
			return true;
		}
	}

	return false;
}

interface ComponentMetadata {
	selectors: string[];
	template: string;
}

/** Reads component selectors and template content in one filesystem/AST pass. */
function getComponentMetadata(componentFilePath: string): ComponentMetadata {
	try {
		// Read and parse the source once for both selector and template discovery.
		const source = fs.readFileSync(componentFilePath, 'utf8');
		const sourceFile = ts.createSourceFile(componentFilePath, source, ts.ScriptTarget.Latest, true);
		// Collect all selectors and template markup from Angular component metadata.
		const selectors: string[] = [];
		let template = '';

		// Traverse the AST and inspect each Angular Component metadata object.
		function visit(node: ts.Node): void {
			if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === 'Component') {
				const metadata = node.arguments[0];
				if (metadata && ts.isObjectLiteralExpression(metadata)) {
					// Process the metadata object's static properties.
					for (const property of metadata.properties) {
						if (!ts.isPropertyAssignment(property)) {
							continue;
						}
						const propertyName = property.name.getText(sourceFile).replace(/["']/g, '');
						// Keep literal selectors and inline templates that can be resolved statically.
						if (propertyName === 'selector' && ts.isStringLiteralLike(property.initializer)) {
							selectors.push(property.initializer.text);
						} else if (propertyName === 'template' && ts.isStringLiteralLike(property.initializer)) {
							template += property.initializer.text;
						} else if (propertyName === 'templateUrl' && ts.isStringLiteralLike(property.initializer)) {
							// Resolve external template paths from the component's directory.
							const templatePath = path.resolve(path.dirname(componentFilePath), property.initializer.text);
							try {
								template += fs.readFileSync(templatePath, 'utf8');
								// Continue scanning metadata if an external template is unavailable.
							} catch (error) {
								console.warn(`Could not read Angular template ${templatePath}:`, error);
							}
						}
					}
				}
			}
			// Continue traversal to find additional metadata in the same source file.
			ts.forEachChild(node, visit);
		}

		// Begin traversal at the TypeScript source-file root.
		visit(sourceFile);
		// Return the static metadata needed by both relationship discovery passes.
		return { selectors, template };
	} catch (error) {
		// Treat unreadable components as having no statically detectable metadata.
		console.warn(`Could not read Angular component ${componentFilePath}:`, error);
		return { selectors: [], template: '' };
	}
}

/**
 * Populates each component's `connected` list from Angular component selectors
 * referenced in its inline or external template.
 */
export function getComponentConnections(components: Component[]): Component[] {
	// Read each component's source and template once for all relationship checks.
	const metadataByComponent = new Map<Component, ComponentMetadata>();
	for (const component of components) {
		metadataByComponent.set(component, getComponentMetadata(component.filePath));
	}

	// Compare each component template with the metadata cached for all components.
	for (const component of components) {
		const template = metadataByComponent.get(component)?.template ?? '';
		// Find child component selectors referenced by this component's template.
		component.connected = components.filter(candidate =>
			candidate !== component && (metadataByComponent.get(candidate)?.selectors ?? []).some(selector => templateReferencesSelector(template, selector))
		);
		// Extract routerLink paths from the same cached template text.
		component.routeLinks = extractRouteLinks(template);
	}

	// Return the mutated component collection for convenient call chaining.
	return components;
}

/** Extracts unique static routerLink paths from a component template. */
function extractRouteLinks(template: string): string[] {
	// Keep only one copy of each normalized route path.
	const routeLinks = new Set<string>();
	// Match both plain routerLink and property-bound [routerLink] attributes.
	const routerLinkPattern = /(?:\[routerLink\]|routerLink)\s*=\s*(["'])(.*?)\1/gs;
	for (const match of template.matchAll(routerLinkPattern)) {
		// Read the attribute expression without its outer HTML quotes.
		const value = match[2].trim();
		// Extract quoted path segments from array-style bindings.
		const parts = [...value.matchAll(/["'`]([^"'`]+)["'`]/g)].map(part => part[1]);
		// Join static array segments or use a plain link value as-is.
		const route = parts.length ? parts.join('/') : value;
		// Ignore empty or interpolated values that cannot be resolved statically.
		if (!route || route.includes('${') || route.includes('{{')) continue;
		// Normalize leading and trailing slashes to match route declarations.
		routeLinks.add(route.replace(/^\/+|\/+$/g, ''));
	}
	// Return the normalized paths as component metadata.
	return [...routeLinks];
}
