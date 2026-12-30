export interface Component {
    /** Exported class name for this Angular component. */
    name: string;
    /** Filesystem path to the component TypeScript source. */
    filePath: string;
    /** Components referenced by this component's template. */
    connected: Component[];
    /** Route paths that render this component. */
    routes: string[];
    /** Static route paths linked from this component's template. */
    routeLinks: string[];
}
