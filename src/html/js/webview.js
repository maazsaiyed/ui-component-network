(() => {
	let components = [];
	const svg = document.getElementById('graph');
	const ns = 'http://www.w3.org/2000/svg';
	const cardW = 190, cardH = 34, gapX = 100, gapY = 32, pad = 42;
	let scale = 1;
	const el = (name, attrs = {}) => {
		const node = document.createElementNS(ns, name);
		for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
		return node;
	};
	
	function appendItem(list, text) {
		const item = document.createElement('li');
		item.textContent = text;
		list.appendChild(item);
	}

	function fillDebugLists() {
		for (const id of ['component-list', 'connection-list', 'route-list']) document.getElementById(id).replaceChildren();
		for (const component of components) {
			appendItem(document.getElementById('component-list'), component.name);
			appendItem(document.getElementById('connection-list'), `${component.name} → ${component.connected.length ? component.connected.join(', ') : 'no detected components'}`);
			appendItem(document.getElementById('route-list'), `${component.name}: ${component.routes.length ? component.routes.map(route => `/${route}`).join(', ') : 'no detected route'}`);
		}
	}

	function draw() {
		svg.replaceChildren();
		if (!components.length) {
			document.getElementById('summary').textContent = 'No components found';
			return;
		}
		const byName = new Map(components.map(component => [component.name, component]));
		const routes = components.flatMap(component => component.routes.map(route => ({ key: `${component.name}|${route}`, route, component })));
		const ids = [...routes.map(item => item.key), ...components.map(component => component.name)];
		const pairs = [];
		for (const item of routes) pairs.push([item.key, item.component.name]);
		for (const component of components) for (const target of component.connected) if (byName.has(target)) pairs.push([component.name, target]);
		const layers = new Map(ids.map(id => [id, 0]));
		for (let pass = 0; pass < ids.length; pass++) {
			let changed = false;
			for (const [from, to] of pairs) {
				const candidate = layers.get(from) + 1;
				if (candidate > layers.get(to)) { layers.set(to, candidate); changed = true; }
			}
			if (!changed) break;
		}
		if (Math.max(0, ...layers.values()) >= ids.length) for (const id of ids) layers.set(id, Math.min(layers.get(id), ids.length - 1));
		const buckets = new Map();
		for (const id of ids) { const layer = layers.get(id); if (!buckets.has(layer)) buckets.set(layer, []); buckets.get(layer).push(id); }
		for (const group of buckets.values()) group.sort((a, b) => a.localeCompare(b));
		const pos = new Map();
		for (const [layer, group] of buckets) group.forEach((id, row) => pos.set(id, { x: pad + layer * (cardW + gapX), y: pad + row * (cardH + gapY) }));
		const maxColumn = Math.max(...buckets.keys());
		const width = pad * 2 + (maxColumn + 1) * cardW + maxColumn * gapX;
		const height = pad * 2 + Math.max(...[...buckets.values()].map(group => group.length)) * (cardH + gapY);
		svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height)); svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
		const defs = el('defs');
		const marker = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
		marker.appendChild(el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: 'context-stroke' })); defs.appendChild(marker); svg.appendChild(defs);
		for (const [from, to] of pairs) {
			const a = pos.get(from), b = pos.get(to), forward = b.x > a.x + cardW;
			const x1 = forward ? a.x + cardW : a.x + cardW / 2, y1 = a.y + cardH / 2;
			const x2 = forward ? b.x : b.x + cardW / 2, y2 = b.y + cardH / 2;
			const bend = Math.max(32, Math.abs(x2 - x1) / 2);
			const d = forward ? `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}` : `M ${x1} ${y1} C ${x1 + bend} ${y1 - 32}, ${x2 + bend} ${y2 - 32}, ${x2} ${y2}`;
			svg.appendChild(el('path', { class: 'edge', d, 'marker-end': 'url(#arrow)' }));
		}
		drawRoutes(routes, pos);
		drawComponents(pos);
		document.getElementById('summary').textContent = `${components.length} components · ${routes.length} route entries · ${pairs.length} connections`;
	}

	function drawRoutes(routes, positions) {
		for (const route of routes) {
			const point = positions.get(route.key);
			const group = el('g');
			group.appendChild(el('rect', { x: point.x, y: point.y, width: cardW, height: cardH, rx: 7, class: 'route-node' }));
			const label = el('text', { x: point.x + cardW / 2, y: point.y + cardH / 2 + 4, class: 'node-label' });
			label.setAttribute('text-anchor', 'middle');
			label.textContent = route.route ? `/${route.route}` : '/';
			group.appendChild(label);
			svg.appendChild(group);
		}
	}

	function drawComponents(positions) {
		for (const component of components) {
			const point = positions.get(component.name);
			const group = el('g');
			group.appendChild(el('rect', { x: point.x, y: point.y, width: cardW, height: cardH, rx: 7, class: 'component-node' }));
			const label = el('text', { x: point.x + cardW / 2, y: point.y + cardH / 2 + 4, class: 'node-label' });
			label.setAttribute('text-anchor', 'middle');
			label.textContent = component.name;
			group.appendChild(label);
			svg.appendChild(group);
		}
	}

	window.addEventListener('message', event => {
		if (event.data?.command === 'loadError') {
			const loadingScreen = document.getElementById('loading-screen');
			loadingScreen.replaceChildren();
			const message = document.createElement('strong');
			message.textContent = 'Could not build the component map';
			const details = document.createElement('span');
			details.textContent = String(event.data.payload);
			loadingScreen.append(message, details);
			return;
		}
		if (event.data?.command === 'updateData') {
			components = Array.isArray(event.data.payload) ? event.data.payload : [];
			draw();
			fillDebugLists();
			document.getElementById('loading-screen').hidden = true;
			document.getElementById('app-content').hidden = false;
		}
	});
	const vscode = acquireVsCodeApi();
	vscode.postMessage({ command: 'ready' });
	document.getElementById('zoom-in').addEventListener('click', () => { scale = Math.min(2, scale + .15); svg.style.zoom = String(scale); });
	document.getElementById('zoom-out').addEventListener('click', () => { scale = Math.max(.45, scale - .15); svg.style.zoom = String(scale); });
	document.getElementById('fit').addEventListener('click', () => { scale = 1; svg.style.zoom = '1'; });
})();
